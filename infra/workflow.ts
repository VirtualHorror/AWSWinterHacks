import { Stack, aws_iam as iam, aws_stepfunctions as sfn, type aws_lambda as lambda } from "aws-cdk-lib";

interface Workers {
  notify: lambda.Function;
  checkOwnership: lambda.Function;
  escalate: lambda.Function;
  checkReview: lambda.Function;
  recordFault: lambda.Function;
}

// Direct Lambda ARNs keep the result shape identical to the worker's return value.
// Passing only the reference forces every worker to reload authoritative state.
function task(worker: lambda.Function, next: string) {
  return {
    Type: "Task",
    Resource: worker.functionArn,
    Parameters: { "runId.$": "$.runId" },
    Next: next,
  };
}

function guardedTask(worker: lambda.Function, next: string) {
  return {
    ...task(worker, next),
    Catch: [{ ErrorEquals: ["States.ALL"], ResultPath: "$.fault", Next: "RecordFault" }],
  };
}

function choice(path: string, yes: string, no: string) {
  return {
    Type: "Choice",
    Choices: [{ Variable: path, BooleanEquals: true, Next: yes }],
    Default: no,
  };
}

export function createWorkflow(stack: Stack, workers: Workers) {
  const role = new iam.Role(stack, "WorkflowRole", {
    assumedBy: new iam.ServicePrincipal("states.amazonaws.com", {
      conditions: { StringEquals: { "aws:SourceAccount": stack.account } },
    }),
    inlinePolicies: {
      InvokeTasks: new iam.PolicyDocument({
        statements: [new iam.PolicyStatement({
          actions: ["lambda:InvokeFunction"],
          resources: Object.values(workers).map((worker) => worker.functionArn),
        })],
      }),
    },
  });
  return new sfn.CfnStateMachine(stack, "HoldWorkflow", {
    roleArn: role.roleArn,
    stateMachineType: "STANDARD",
    definition: {
      StartAt: "Notify",
      TimeoutSeconds: 180,
      States: {
        Notify: guardedTask(workers.notify, "DeliveryFailed"),
        DeliveryFailed: choice("$.escalate", "Escalate", "WaitForDriverDeadline"),
        WaitForDriverDeadline: { Type: "Wait", TimestampPath: "$.ackAt", Next: "CheckOwnership" },
        CheckOwnership: guardedTask(workers.checkOwnership, "EscalationDue"),
        EscalationDue: choice("$.escalate", "Escalate", "WaitForNoticeEnd"),
        Escalate: guardedTask(workers.escalate, "WaitForNoticeEnd"),
        WaitForNoticeEnd: { Type: "Wait", TimestampPath: "$.endAt", Next: "CheckReview" },
        CheckReview: guardedTask(workers.checkReview, "ReviewStatus"),
        ReviewStatus: choice("$.outstanding", "ReviewOutstanding", "Resolved"),
        ReviewOutstanding: { Type: "Succeed" },
        Resolved: { Type: "Succeed" },
        RecordFault: task(workers.recordFault, "AutomationFailed"),
        AutomationFailed: { Type: "Fail" },
      },
    },
  });
}
