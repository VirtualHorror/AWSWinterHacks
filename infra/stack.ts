import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ArnFormat, CfnOutput, CfnResource, CustomResourceProviderBase, Duration, RemovalPolicy, Stack, type StackProps,
  aws_apigatewayv2 as gateway,
  aws_cloudfront as cf, aws_cloudfront_origins as origins, aws_cloudwatch as cw,
  aws_dynamodb as ddb, aws_iam as iam, aws_lambda as lambda, aws_logs as logs,
  aws_s3 as s3, aws_verifiedpermissions as avp,
} from "aws-cdk-lib";
import type { Construct } from "constructs";
import { createWorkflow } from "./workflow.js";

const root = join(import.meta.dirname, "..");
const retention = logs.RetentionDays.THREE_DAYS;
const removalPolicy = RemovalPolicy.DESTROY;
const runtime = lambda.Runtime.NODEJS_22_X;
const modelId = "apac.amazon.nova-lite-v1:0";

interface KohraGuardStackProps extends StackProps {
  readonly assetRoot?: string;
}

export class KohraGuardStack extends Stack {
  constructor(scope: Construct, id: string, props: KohraGuardStackProps = {}) {
    super(scope, id, props);
    const cases = this.table("PublicCases");
    const bindings = this.table("PrivateBindings");
    const { store, aliases } = this.policies();

    const api = new gateway.HttpApi(this, "Api", { createDefaultStage: false });
    const { site, bucket } = this.edge(api);
    const siteUrl = `https://${site.distributionDomainName}`;
    const assetRoot = props.assetRoot ?? join(root, "services/backend/dist");
    const handler = (name: string, seconds: number) => this.handler(assetRoot, name, seconds);
    const publicApi = handler("publicApi", 10);
    const operator = handler("operatorApi", 15);
    const webhook = handler("telegramWebhook", 5);
    const composer = handler("briefComposer", 6);
    const workers = {
      notify: handler("sfnNotify", 10),
      checkOwnership: handler("sfnCheckOwnership", 5),
      escalate: handler("sfnEscalate", 5),
      checkReview: handler("sfnCheckReview", 5),
      recordFault: handler("recordFault", 5),
    };
    const { notify, checkOwnership, escalate, checkReview, recordFault } = workers;
    const workflow = createWorkflow(this, workers);
    this.routes(api, publicApi, webhook);

    const incidentHandlers = [publicApi, operator, webhook, ...Object.values(workers)];
    for (const fn of incidentHandlers) fn.addEnvironment("PUBLIC_TABLE", cases.tableName);
    for (const fn of [operator, webhook, notify]) fn.addEnvironment("PRIVATE_TABLE", bindings.tableName);
    for (const fn of [publicApi, operator, webhook, notify, escalate]) {
      fn.addEnvironment("POLICY_STORE_ID", store.attrPolicyStoreId);
      fn.addEnvironment("POLICY_ALIASES", aliases);
      allow(fn, ["verifiedpermissions:IsAuthorized"], [store.attrArn]);
    }

    // DynamoDB authorizes each transaction item by operation and partition key.
    const sandbox = ["S#*", "OP#S#*", "CACHE#*"];
    const team = ["T#*", "OP#TEAM#*"];
    items(publicApi, cases, [...sandbox, "T#*"], ["GetItem"]);
    items(publicApi, cases, sandbox, ["PutItem"]);
    items(publicApi, cases, ["COUNT#S#*", "CACHE#*"], ["UpdateItem"]);
    items(publicApi, cases, ["S#LOCK#*"], ["DeleteItem"]);
    items(operator, cases, [...team, "S#*"], ["GetItem"]);
    items(operator, cases, team, ["PutItem"]);
    items(operator, cases, ["COUNT#TEAM#*", "COUNT#BRIEF#*"], ["UpdateItem"]);
    items(operator, bindings, ["ACTIVE"], ["GetItem", "PutItem", "DeleteItem"]);
    items(webhook, cases, ["T#*"], ["GetItem", "PutItem"]);
    items(webhook, bindings, ["ACTIVE"], ["GetItem", "ConditionCheckItem"]);
    items(webhook, bindings, ["BIND#*"], ["GetItem"]);
    items(webhook, bindings, ["UPDATE#*"], ["GetItem", "PutItem"]);
    items(notify, bindings, ["ACTIVE"], ["GetItem", "ConditionCheckItem"]);
    items(notify, bindings, ["ATTEMPT#*"], ["GetItem", "PutItem"]);
    items(notify, bindings, ["BIND#*"], ["PutItem"]);
    items(checkOwnership, cases, ["S#*", "T#*"], ["GetItem"]);
    for (const fn of [notify, escalate, checkReview, recordFault]) {
      items(fn, cases, ["S#*", "T#*"], ["GetItem", "PutItem"]);
    }

    for (const fn of [publicApi, operator]) {
      fn.addEnvironment("STATE_MACHINE_ARN", workflow.attrArn);
      fn.addEnvironment("DRILLS_ENABLED", "true");
      allow(fn, ["states:StartExecution"], [workflow.attrArn]);
    }
    allow(operator, ["states:GetExecutionHistory"], [this.formatArn({
      service: "states", resource: "execution", resourceName: `${workflow.attrName}:*`,
      arnFormat: ArnFormat.COLON_RESOURCE_NAME,
    })]);
    operator.addEnvironment("BRIEF_FUNCTION", composer.functionName);
    allow(operator, ["lambda:InvokeFunction"], [composer.functionArn]);
    notify.addEnvironment("PUBLIC_ORIGIN", siteUrl);
    allow(notify, ["polly:SynthesizeSpeech"], ["*"]);
    this.settings(operator, ["team-send-armed"]);
    this.settings(notify, ["team-send-armed", "telegram/bot-token", "telegram/chat-id"]);
    this.settings(webhook, ["telegram/webhook-secret", "telegram/bot-token", "telegram/chat-id"]);
    this.composerAccess(composer);

    this.alarms([...incidentHandlers, composer], api, workflow.attrArn);
    const outputs = {
      SiteUrl: siteUrl, BucketName: bucket.bucketName, DistributionId: site.distributionId,
      ApiUrl: api.apiEndpoint, OperatorName: operator.functionName,
      ComposerName: composer.functionName, WorkflowName: workflow.attrName,
    };
    for (const [name, value] of Object.entries(outputs)) new CfnOutput(this, name, { value });
  }

  private table(id: string) {
    return new ddb.Table(this, id, {
      partitionKey: { name: "pk", type: ddb.AttributeType.STRING },
      billingMode: ddb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: "ttl",
      removalPolicy,
    });
  }

  private policies() {
    const load = (file: string) => readFileSync(join(root, "policies", file), "utf8");
    const store = new avp.CfnPolicyStore(this, "PolicyStore", {
      schema: { cedarJson: load("schema.cedarschema.json") },
      validationSettings: { mode: "STRICT" },
    });
    const remaining = new Set(Object.keys(JSON.parse(load("policy-manifest.json")).policies));
    const aliases: Record<string, string> = {};
    for (const file of ["actions.cedar", "close.cedar"]) {
      for (const block of load(file).split(/(?=@id\(")/)) {
        const statement = block.trim();
        if (!statement) continue;
        const alias = statement.match(/^@id\("([^"]+)"\)/)?.[1];
        if (!alias || !remaining.delete(alias)) throw new Error(`Unknown or repeated Cedar ID in ${file}`);
        const policy = new avp.CfnPolicy(this, alias, {
          definition: { static: { statement, description: alias } },
          policyStoreId: store.attrPolicyStoreId,
        });
        aliases[policy.attrPolicyId] = alias;
      }
    }
    if (remaining.size) throw new Error("Cedar policy manifest has missing statements");
    return { store, aliases: JSON.stringify(aliases) };
  }

  private handler(assetRoot: string, name: string, seconds: number) {
    const path = join(assetRoot, name);
    if (!existsSync(join(path, "index.mjs"))) {
      throw new Error(`Missing bundle for ${name}. Run npm run build -w @kohraguard/backend before synth.`);
    }
    const role = new iam.Role(this, name + "Role", {
      assumedBy: new iam.ServicePrincipal("lambda.amazonaws.com"),
    });
    const logGroup = new logs.LogGroup(this, name + "Logs", { retention, removalPolicy });
    logGroup.grantWrite(role);
    return new lambda.Function(this, name, {
      role, runtime, logGroup, handler: "index.handler", code: lambda.Code.fromAsset(path),
      timeout: Duration.seconds(seconds), memorySize: 512, tracing: lambda.Tracing.ACTIVE,
      environment: {
        POWERTOOLS_SERVICE_NAME: name,
        POWERTOOLS_TRACER_CAPTURE_HTTPS_REQUESTS: "false",
        POWERTOOLS_TRACER_CAPTURE_RESPONSE: "false",
        POWERTOOLS_TRACER_CAPTURE_ERROR: "false",
      },
    });
  }

  private settings(fn: lambda.Function, paths: string[], batch = true) {
    const resources = paths.map((path) => this.formatArn({
      service: "ssm", resource: "parameter", resourceName: "kohraguard/" + path,
      arnFormat: ArnFormat.SLASH_RESOURCE_NAME,
    }));
    allow(fn, batch ? ["ssm:GetParameter", "ssm:GetParameters"] : ["ssm:GetParameter"], resources);
  }

  private composerAccess(composer: lambda.Function) {
    composer.addEnvironment("NOVA_MODEL_ID", modelId);
    this.settings(composer, ["ai-enabled"], false);
    const profile = this.formatArn({
      service: "bedrock", resource: "inference-profile", resourceName: modelId,
      arnFormat: ArnFormat.SLASH_RESOURCE_NAME,
    });
    allow(composer, ["bedrock:InvokeModel"], [profile]);
    // Mumbai source destinations from the Nova Lite APAC model card.
    const destinations = [
      "ap-northeast-1", "ap-northeast-2", "ap-northeast-3", "ap-south-1", "ap-southeast-1", "ap-southeast-2",
    ];
    composer.addToRolePolicy(new iam.PolicyStatement({
      actions: ["bedrock:InvokeModel"],
      resources: destinations.map((region) => this.formatArn({
        service: "bedrock", region, account: "", resource: "foundation-model",
        resourceName: "amazon.nova-lite-v1:0", arnFormat: ArnFormat.SLASH_RESOURCE_NAME,
      })),
      conditions: { StringEquals: { "bedrock:InferenceProfileArn": profile } },
    }));
  }

  private edge(api: gateway.HttpApi) {
    const bucket = new s3.Bucket(this, "SiteBucket", {
      enforceSSL: true, blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      objectOwnership: s3.ObjectOwnership.BUCKET_OWNER_ENFORCED,
      autoDeleteObjects: true, removalPolicy,
    });
    // The auto-delete provider uses raw CloudFormation resources, outside the
    // scope of CDK's normal Lambda function and log retention settings.
    const provider = this.node.children.find((child) => child instanceof CustomResourceProviderBase);
    const cleanup = provider?.node.findChild("Handler");
    const cleanupRole = provider?.node.findChild("Role");
    if (!provider || !CfnResource.isCfnResource(cleanup) || !CfnResource.isCfnResource(cleanupRole)) {
      throw new Error("S3 cleanup provider missing");
    }
    const cleanupLogs = new logs.LogGroup(this, "CleanupLogs", { retention, removalPolicy });
    cleanup.addPropertyOverride("Runtime", runtime.name);
    cleanup.addPropertyOverride("LoggingConfig", {
      LogGroup: cleanupLogs.logGroupName, LogFormat: "JSON", ApplicationLogLevel: "FATAL", SystemLogLevel: "WARN",
    });
    cleanupRole.addPropertyDeletionOverride("ManagedPolicyArns");
    provider.addToRolePolicy({
      Effect: "Allow", Action: ["logs:CreateLogStream", "logs:PutLogEvents"], Resource: cleanupLogs.logGroupArn,
    });
    const content = {
      origin: origins.S3BucketOrigin.withOriginAccessControl(bucket),
      viewerProtocolPolicy: cf.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      responseHeadersPolicy: cf.ResponseHeadersPolicy.SECURITY_HEADERS,
    };
    // Depend only on the API ID. The workflow notifier needs the distribution URL.
    const host = `${api.httpApiId}.execute-api.${this.region}.${this.urlSuffix}`;
    const site = new cf.Distribution(this, "Site", {
      defaultRootObject: "index.html",
      defaultBehavior: content,
      additionalBehaviors: {
        "audio/*": content,
        "v1/*": {
          origin: new origins.HttpOrigin(host, { protocolPolicy: cf.OriginProtocolPolicy.HTTPS_ONLY }),
          viewerProtocolPolicy: cf.ViewerProtocolPolicy.HTTPS_ONLY,
          allowedMethods: cf.AllowedMethods.ALLOW_ALL,
          originRequestPolicy: cf.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
          cachePolicy: cf.CachePolicy.CACHING_DISABLED,
        },
      },
    });
    return { bucket, site };
  }

  private routes(api: gateway.HttpApi, publicApi: lambda.Function, webhook: lambda.Function) {
    const apiId = api.httpApiId;
    const stageName = "$default";
    const stage = new gateway.CfnStage(this, "DefaultStage", {
      apiId, stageName, autoDeploy: true,
      defaultRouteSettings: { throttlingRateLimit: 8, throttlingBurstLimit: 12 },
      routeSettings: {
        "POST /v1/drills": { ThrottlingRateLimit: 1, ThrottlingBurstLimit: 2 },
        "POST /v1/drills/{id}/actions": { ThrottlingRateLimit: 3, ThrottlingBurstLimit: 4 },
        "POST /v1/try-close": { ThrottlingRateLimit: 1, ThrottlingBurstLimit: 2 },
        "GET /v1/voice": { ThrottlingRateLimit: 2, ThrottlingBurstLimit: 3 },
      },
    });
    const connect = (fn: lambda.Function, keys: string[]) => {
      const integration = new gateway.CfnIntegration(api, fn.node.id + "Integration", {
        apiId, integrationType: "AWS_PROXY", integrationUri: fn.functionArn, payloadFormatVersion: "2.0",
      });
      for (const routeKey of keys) {
        const route = new gateway.CfnRoute(api, routeKey, {
          apiId, routeKey, target: "integrations/" + integration.ref,
        });
        stage.addResourceDependency(route);
        // API Gateway invokes with a concrete ID. Preserve the method and stage.
        const [method, path] = routeKey.split(" ");
        fn.addPermission(route.node.id + "Invoke", {
          principal: new iam.ServicePrincipal("apigateway.amazonaws.com"),
          sourceArn: api.arnForExecuteApi(method, path!.replace("{id}", "*"), stageName),
        });
      }
    };
    connect(publicApi, [
      "GET /v1/corridor", "GET /v1/receipts/{id}", "GET /v1/voice",
      "POST /v1/drills", "POST /v1/drills/{id}/actions", "POST /v1/try-close",
    ]);
    connect(webhook, ["POST /v1/telegram"]);
  }

  private alarms(handlers: lambda.Function[], api: gateway.HttpApi, workflowArn: string) {
    const period = Duration.minutes(1);
    const watch = (id: string, metric: cw.IMetric, threshold = 1) => new cw.Alarm(this, id, {
      metric, threshold, evaluationPeriods: 1, treatMissingData: cw.TreatMissingData.NOT_BREACHING,
      comparisonOperator: cw.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
    });
    for (const metric of ["Errors", "Throttles"]) {
      const usingMetrics = Object.fromEntries(handlers.map((fn, i) => [
        "fn" + i, fn.metric(metric, { period, statistic: "Sum" }),
      ]));
      watch("Lambda" + metric, new cw.MathExpression({ expression: "SUM(METRICS())", usingMetrics, period }));
    }
    watch("ApiFailures", api.metricServerError({ period }));
    for (const metricName of ["ExecutionsFailed", "ExecutionsTimedOut"]) {
      watch(metricName, new cw.Metric({
        namespace: "AWS/States", metricName, dimensionsMap: { StateMachineArn: workflowArn },
        statistic: "Sum", period,
      }));
    }
    watch("Unresolved", new cw.Metric({
      namespace: "KohraGuard", metricName: "UnresolvedAgeSeconds", statistic: "Maximum", period,
    }), 180);
  }
}

function allow(fn: lambda.Function, actions: string[], resources: string[]) {
  fn.addToRolePolicy(new iam.PolicyStatement({ actions, resources }));
}

function items(fn: lambda.Function, table: ddb.Table, keys: string[], operations: string[]) {
  fn.addToRolePolicy(new iam.PolicyStatement({
    actions: operations.map((action) => "dynamodb:" + action),
    resources: [table.tableArn],
    conditions: {
      "ForAllValues:StringLike": { "dynamodb:LeadingKeys": keys },
      Null: { "dynamodb:LeadingKeys": "false" },
    },
  }));
}
