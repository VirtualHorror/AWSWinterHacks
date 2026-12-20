import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { App } from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import { afterAll, describe, expect, it } from "vitest";
import { KohraGuardStack } from "../stack.js";

const work = mkdtempSync(join(tmpdir(), "kohraguard-test-"));
afterAll(() => rmSync(work, { recursive: true, force: true }));

// No bundle, credentials or Docker daemon required for these synth tests.
const handlers = [
  "publicApi", "operatorApi", "telegramWebhook", "sfnNotify", "sfnCheckOwnership",
  "sfnEscalate", "sfnCheckReview", "recordFault", "briefComposer",
];
for (const name of handlers) {
  mkdirSync(join(work, name));
  writeFileSync(join(work, name, "index.mjs"), "export const handler = async () => {};");
}
const app = new App({ outdir: join(work, "out"), context: { "@aws-cdk/core:validateAgainstDefaultRules": true } });
const stack = new KohraGuardStack(app, "KohraGuard", { assetRoot: work, env: { region: "ap-south-1" } });
const template = Template.fromStack(stack);
const resources = (type: string) => Object.values(template.findResources(type));
const functions = resources("AWS::Lambda::Function");

function fn(name: string) {
  const entry = functions.find((f) => f.Properties.Environment?.Variables.POWERTOOLS_SERVICE_NAME === name);
  expect(entry, name).toBeDefined();
  return entry!.Properties;
}

function grants(name: string) {
  const role = fn(name).Role["Fn::GetAtt"][0];
  return resources("AWS::IAM::Policy")
    .filter((policy) => policy.Properties.Roles.some((ref: { Ref: string }) => ref.Ref === role))
    .flatMap((policy) => policy.Properties.PolicyDocument.Statement);
}

describe("KohraGuard offline synthesis", () => {
  it("uses only on-demand, zip-based Node 22 functions and disposable three-day logs", () => {
    for (const { Properties } of functions) {
      expect(Properties).not.toHaveProperty("ReservedConcurrentExecutions");
      expect(Properties).not.toHaveProperty("ProvisionedConcurrencyConfig");
      expect(Properties).toMatchObject({ Runtime: "nodejs22.x", Code: { S3Key: expect.anything() } });
    }
    template.resourceCountIs("AWS::Lambda::Alias", 0);
    template.resourceCountIs("AWS::Lambda::Version", 0);
    for (const name of handlers) {
      expect(fn(name)).toMatchObject({
        Handler: "index.handler", TracingConfig: { Mode: "Active" },
        Environment: { Variables: { POWERTOOLS_TRACER_CAPTURE_HTTPS_REQUESTS: "false" } },
      });
    }
    template.resourceCountIs("AWS::Logs::LogGroup", functions.length);
    for (const group of resources("AWS::Logs::LogGroup")) {
      expect(group).toMatchObject({ DeletionPolicy: "Delete", Properties: { RetentionInDays: 3 } });
    }
  });

  it("serves static files and audio only through signed S3 reads and never caches the API", () => {
    template.resourceCountIs("AWS::CloudFront::Distribution", 1);
    template.hasResource("AWS::S3::Bucket", {
      DeletionPolicy: "Delete",
      Properties: { PublicAccessBlockConfiguration: {
        BlockPublicAcls: true, BlockPublicPolicy: true, IgnorePublicAcls: true, RestrictPublicBuckets: true,
      } },
    });
    template.resourceCountIs("Custom::S3AutoDeleteObjects", 1);
    template.hasResourceProperties("AWS::CloudFront::OriginAccessControl", {
      OriginAccessControlConfig: { OriginAccessControlOriginType: "s3", SigningBehavior: "always", SigningProtocol: "sigv4" },
    });
    const config = resources("AWS::CloudFront::Distribution")[0]!.Properties.DistributionConfig;
    const behavior = (path: string) => config.CacheBehaviors.find((b: { PathPattern: string }) => b.PathPattern === path);
    expect(behavior("audio/*").TargetOriginId).toEqual(config.DefaultCacheBehavior.TargetOriginId);
    expect(config.Origins).toContainEqual(expect.objectContaining({
      Id: config.DefaultCacheBehavior.TargetOriginId, OriginAccessControlId: expect.anything(),
    }));
    expect(behavior("v1/*")).toMatchObject({
      CachePolicyId: "4135ea2d-6df8-44a3-9df3-4b5a84be39ad",
      OriginRequestPolicyId: "b689b0a8-53d0-40ab-baf2-68738e2966ac",
      AllowedMethods: expect.arrayContaining(["GET", "POST"]), ViewerProtocolPolicy: "https-only",
    });
    expect(config.Origins).toContainEqual(expect.objectContaining({
      Id: behavior("v1/*").TargetOriginId, CustomOriginConfig: expect.objectContaining({ OriginProtocolPolicy: "https-only" }),
    }));
  });

  it("exposes exactly the public routes and webhook with stage throttling", () => {
    expect(resources("AWS::ApiGatewayV2::Route").map((r) => r.Properties.RouteKey).sort()).toEqual([
      "GET /v1/corridor", "GET /v1/receipts/{id}", "GET /v1/voice", "POST /v1/drills",
      "POST /v1/drills/{id}/actions", "POST /v1/telegram", "POST /v1/try-close",
    ]);
    template.hasResourceProperties("AWS::ApiGatewayV2::Stage", {
      DefaultRouteSettings: { ThrottlingRateLimit: 8, ThrottlingBurstLimit: 12 },
      RouteSettings: { "POST /v1/drills": { ThrottlingRateLimit: 1 } },
    });
    const integrations = JSON.stringify(resources("AWS::ApiGatewayV2::Integration"));
    expect(integrations).toMatch(/PublicApi/i);
    expect(integrations).toMatch(/TelegramWebhook/i);
    expect(integrations).not.toMatch(/OperatorApi|briefComposer|sfnNotify/i);
  });

  it("scopes gateway invocation to the method and stage, including concrete receipt and drill IDs", () => {
    const permissions = resources("AWS::Lambda::Permission");
    expect(permissions).toHaveLength(7);
    const paths = permissions.map(({ Properties }) => {
      expect(Properties.Principal).toBe("apigateway.amazonaws.com");
      expect(JSON.stringify(Properties.FunctionName)).toMatch(/publicApi|telegramWebhook/i);
      return Properties.SourceArn["Fn::Join"][1].at(-1);
    });
    expect(paths.sort()).toEqual([
      "/$default/GET/v1/corridor", "/$default/GET/v1/receipts/*", "/$default/GET/v1/voice",
      "/$default/POST/v1/drills", "/$default/POST/v1/drills/*/actions",
      "/$default/POST/v1/telegram", "/$default/POST/v1/try-close",
    ]);
  });

  it("deploys the checked-in Cedar schema, statements and policy ID lookup", () => {
    const policyText = (file: string) => readFileSync(join(import.meta.dirname, "../../policies", file), "utf8");
    const stores = resources("AWS::VerifiedPermissions::PolicyStore");
    expect(stores).toHaveLength(1);
    expect(stores[0]!.Properties.ValidationSettings).toEqual({ Mode: "STRICT" });
    expect(JSON.parse(stores[0]!.Properties.Schema.CedarJson)).toEqual(JSON.parse(policyText("schema.cedarschema.json")));
    const policies = template.findResources("AWS::VerifiedPermissions::Policy");
    expect(Object.keys(policies)).toHaveLength(25);
    const aliases = fn("publicApi").Environment.Variables.POLICY_ALIASES;
    const statements = ["actions.cedar", "close.cedar"].map(policyText).join("\n");
    for (const [key, policy] of Object.entries(policies)) {
      const { Statement, Description } = policy.Properties.Definition.Static;
      expect(statements).toContain(Statement);
      expect(Statement).toContain(`@id("${Description}")`);
      expect(aliases["Fn::Join"][1]).toContainEqual({ "Fn::GetAtt": [key, "PolicyId"] });
      expect(JSON.stringify(aliases)).toContain(Description);
    }
  });

  it("splits disposable on-demand tables and keeps public writes outside team keys", () => {
    template.resourceCountIs("AWS::DynamoDB::Table", 2);
    for (const table of resources("AWS::DynamoDB::Table")) {
      expect(table).toMatchObject({ DeletionPolicy: "Delete", Properties: {
        KeySchema: [{ AttributeName: "pk", KeyType: "HASH" }],
        AttributeDefinitions: [{ AttributeName: "pk", AttributeType: "S" }],
        BillingMode: "PAY_PER_REQUEST", TimeToLiveSpecification: { AttributeName: "ttl", Enabled: true },
      } });
    }
    const publicRole = grants("publicApi");
    expect(JSON.stringify(publicRole)).not.toMatch(/PrivateBindings|ssm:|bedrock:|GetExecutionHistory|polly:|InvokeFunction/);
    const publicTableAccess = (name: string) => {
      const rules = grants(name).filter((s) => JSON.stringify(s.Resource).includes("PublicCases"));
      const access: Record<string, string[]> = {};
      for (const rule of rules) {
        expect(rule.Condition.Null["dynamodb:LeadingKeys"]).toBe("false");
        const keys = rule.Condition["ForAllValues:StringLike"]["dynamodb:LeadingKeys"];
        for (const action of [rule.Action].flat()) {
          access[action] = [...(access[action] ?? []), ...keys].sort();
        }
      }
      return access;
    };
    expect(publicTableAccess("publicApi")).toEqual({
      "dynamodb:GetItem": ["CACHE#*", "OP#S#*", "S#*", "T#*"],
      "dynamodb:PutItem": ["CACHE#*", "OP#S#*", "S#*"],
      "dynamodb:UpdateItem": ["CACHE#*", "COUNT#S#*"],
      "dynamodb:DeleteItem": ["S#LOCK#*"],
    });
    expect(publicTableAccess("operatorApi")).toEqual({
      "dynamodb:GetItem": ["OP#TEAM#*", "S#*", "T#*"],
      "dynamodb:PutItem": ["OP#TEAM#*", "T#*"],
      "dynamodb:UpdateItem": ["COUNT#BRIEF#*", "COUNT#TEAM#*"],
    });
    for (const role of resources("AWS::IAM::Role")) {
      expect(role.Properties.ManagedPolicyArns).toBeUndefined();
    }
  });

  it("reads only existing settings and isolates phone, model, and workflow permissions", () => {
    template.resourceCountIs("AWS::SSM::Parameter", 0);
    for (const name of handlers) {
      const role = JSON.stringify(grants(name));
      expect(role.includes("states:StartExecution")).toBe(["publicApi", "operatorApi"].includes(name));
      expect(role.includes("states:GetExecutionHistory")).toBe(name === "operatorApi");
      expect(role.includes("telegram/bot-token")).toBe(["sfnNotify", "telegramWebhook"].includes(name));
      expect(role.includes("telegram/webhook-secret")).toBe(name === "telegramWebhook");
      expect(role.includes("ai-enabled")).toBe(name === "briefComposer");
      expect(role.includes("team-send-armed")).toBe(["operatorApi", "sfnNotify"].includes(name));
      expect(role).not.toMatch(/ssm:PutParameter|ssm:GetParametersByPath|InvokeModelWithResponseStream/);
      expect(role.includes("polly:SynthesizeSpeech")).toBe(name === "sfnNotify");
      expect(role.includes("bedrock:InvokeModel")).toBe(name === "briefComposer");
      expect(role.includes("PrivateBindings")).toBe(["operatorApi", "sfnNotify", "telegramWebhook"].includes(name));
      expect(role).not.toMatch(/dynamodb:Scan|dynamodb:\*|ssm:\*|verifiedpermissions:\*|iam:PassRole/);
    }
    const composer = JSON.stringify(grants("briefComposer"));
    expect(composer).toContain("bedrock:InferenceProfileArn");
    expect(composer).not.toMatch(/dynamodb:|verifiedpermissions:|states:|telegram/);
    expect(fn("briefComposer").Environment.Variables.NOVA_MODEL_ID).toBe("apac.amazon.nova-lite-v1:0");
  });

  it("uses absolute waits, bypasses the ACK timer on delivery failure and records faults without retrying a send", () => {
    const workflow = resources("AWS::StepFunctions::StateMachine")[0]!.Properties;
    expect(workflow.StateMachineType).toBe("STANDARD");
    const { States, TimeoutSeconds, StartAt } = workflow.Definition;
    expect(TimeoutSeconds).toBe(180);
    expect(StartAt).toBe("Notify");
    expect(States.Notify.Retry).toBeUndefined();
    expect(States[States.Notify.Next]).toMatchObject({
      Choices: [{ Variable: "$.escalate", BooleanEquals: true, Next: "Escalate" }], Default: "WaitForDriverDeadline",
    });
    expect(States.WaitForDriverDeadline).toMatchObject({ Type: "Wait", TimestampPath: "$.ackAt", Next: "CheckOwnership" });
    expect(States[States.CheckOwnership.Next]).toMatchObject({
      Choices: [{ Variable: "$.escalate", BooleanEquals: true, Next: "Escalate" }], Default: "WaitForNoticeEnd",
    });
    expect(States.Escalate.Next).toBe("WaitForNoticeEnd");
    expect(States.WaitForNoticeEnd).toMatchObject({ Type: "Wait", TimestampPath: "$.endAt", Next: "CheckReview" });
    expect(States[States.CheckReview.Next]).toMatchObject({
      Choices: [{ Variable: "$.outstanding", BooleanEquals: true, Next: "ReviewOutstanding" }], Default: "Resolved",
    });
    for (const name of ["Notify", "CheckOwnership", "Escalate", "CheckReview", "RecordFault"]) {
      expect(States[name].Parameters).toEqual({ "runId.$": "$.runId" });
      if (name !== "RecordFault") {
        expect(States[name].Catch).toEqual([{ ErrorEquals: ["States.ALL"], ResultPath: "$.fault", Next: "RecordFault" }]);
      }
    }
    expect(States[States.RecordFault.Next].Type).toBe("Fail");
  });

  it("permits only the five workers in the execution role and limits task writes to conditional case saves", () => {
    const workflowRole = resources("AWS::IAM::Role").find(({ Properties }) =>
      JSON.stringify(Properties.AssumeRolePolicyDocument).includes("states.amazonaws.com"));
    const permissions = workflowRole!.Properties.Policies[0].PolicyDocument.Statement;
    expect(permissions).toHaveLength(1);
    expect(permissions[0].Action).toBe("lambda:InvokeFunction");
    const workerNames = ["sfnNotify", "sfnCheckOwnership", "sfnEscalate", "sfnCheckReview", "recordFault"];
    expect(permissions[0].Resource).toHaveLength(workerNames.length);
    for (const name of workerNames) {
      expect(JSON.stringify(permissions[0].Resource)).toContain(name);
      const cases = grants(name).filter((s) => JSON.stringify(s.Resource).includes("PublicCases"));
      const actions = cases.flatMap((s) => s.Action).sort();
      expect(actions).toEqual(name === "sfnCheckOwnership" ?
        ["dynamodb:GetItem"] : ["dynamodb:GetItem", "dynamodb:PutItem"]);
    }
  });

  it("alarms on operational failures and exposes only the deployment handles", () => {
    const alarms = JSON.stringify(resources("AWS::CloudWatch::Alarm"));
    for (const metric of ["Errors", "Throttles", "5xx", "ExecutionsFailed", "ExecutionsTimedOut", "UnresolvedAgeSeconds"]) {
      expect(alarms).toContain(metric);
    }
    const outputs = template.toJSON().Outputs;
    expect(Object.keys(outputs).sort()).toEqual([
      "ApiUrl", "BucketName", "ComposerName", "DistributionId", "OperatorName", "SiteUrl", "WorkflowName",
    ]);
    expect(JSON.stringify(outputs)).not.toMatch(/arn:|AccountId|secret|token|chat-id/i);
  });
});
