import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const cedar = require("@cedar-policy/cedar-wasm/nodejs") as any;

const POLICIES_DIR = path.resolve(import.meta.dirname, "..");

function loadStaticPoliciesById(): Record<string, string> {
  const files = ["actions.cedar", "close.cedar"];
  const map: Record<string, string> = {};
  for (const file of files) {
    const text = fs.readFileSync(path.join(POLICIES_DIR, file), "utf8");
    const blocks = text
      .split(/(?=@id\(")/)
      .map((b) => b.trim())
      .filter(Boolean);
    for (const block of blocks) {
      const m = block.match(/^@id\("([^"]+)"\)/);
      if (!m?.[1]) {
        throw new Error(`Policy block in ${file} missing @id("...") annotation`);
      }
      if (map[m[1]]) {
        throw new Error(`Duplicate Cedar policy @id("${m[1]}")`);
      }
      map[m[1]] = block;
    }
  }
  return map;
}

const schema = JSON.parse(
  fs.readFileSync(path.join(POLICIES_DIR, "schema.cedarschema.json"), "utf8"),
);
const manifest = JSON.parse(
  fs.readFileSync(path.join(POLICIES_DIR, "policy-manifest.json"), "utf8"),
) as { policies: Record<string, { effect: string; action: string; plainReason: string }> };
const staticPolicies = loadStaticPoliciesById();

function evalCedar(input: {
  principal: { type: string; id: string };
  action: string;
  resource: { type: string; id: string };
  context: Record<string, unknown>;
  entities: Array<{
    uid: { type: string; id: string };
    attrs: Record<string, unknown>;
    parents: Array<{ type: string; id: string }>;
  }>;
}) {
  return cedar.isAuthorized({
    principal: input.principal,
    action: { type: "KohraGuard::Action", id: input.action },
    resource: input.resource,
    context: input.context,
    schema,
    validateRequest: true,
    policies: { staticPolicies },
    entities: input.entities,
  });
}

const sandboxVisitorEntity = (simulatedRole: "Dispatcher" | "Supervisor" = "Supervisor") => ({
  uid: { type: "KohraGuard::VisitorSession", id: "sess-abc" },
  attrs: { sessionId: "sess-abc", simulatedRole },
  parents: [],
});

const teamSupervisorEntity = {
  uid: { type: "KohraGuard::TeamOperator", id: "op-supervisor" },
  attrs: { operatorId: "op-supervisor", dutyRole: "Supervisor", consentActive: true },
  parents: [],
};

const workflowEntity = {
  uid: { type: "KohraGuard::Workflow", id: "sfn-kohraguard" },
  attrs: { workflowName: "KohraGuardHoldWorkflow", channel: "STEP_FUNCTIONS" },
  parents: [],
};

const boundDriverEntity = {
  uid: { type: "KohraGuard::BoundDriver", id: "driver-1" },
  attrs: {
    driverChatHash: "chat-hash-1",
    boundRunId: "run-team-1",
    boundEdition: 1,
    boundMessageId: "tg-msg-42",
  },
  parents: [],
};

function makeIncidentEntity(overrides: Record<string, unknown> = {}) {
  return {
    uid: { type: "KohraGuard::Incident", id: String(overrides.runId ?? "run-sbx-1") },
    attrs: {
      runId: "run-sbx-1",
      mode: "BROWSER_SANDBOX",
      ownerSessionId: "sess-abc",
      noticeState: "ACTIVE",
      ownerState: "DRIVER_ACKNOWLEDGED",
      caseState: "OPEN",
      deliveryState: "BROWSER_ONLY",
      boundEdition: 1,
      boundMessageId: "demo-msg-1",
      approvedRecipient: false,
      armed: false,
      ...overrides,
    },
    parents: [],
  };
}

describe("Cedar schema validation & offline WASM policy matrix", () => {
  it("validates every static policy strictly against schema.cedarschema.json with 0 errors and 100% manifest coverage", () => {
    const policyIds = Object.keys(staticPolicies);
    expect(policyIds.length).toBeGreaterThanOrEqual(20);

    // Every policy ID matches policy-manifest.json bidirectionally
    expect(new Set(policyIds)).toEqual(new Set(Object.keys(manifest.policies)));

    const validation = cedar.validate({
      validationSettings: { mode: "strict" },
      schema,
      policies: { staticPolicies },
    });
    expect(validation.type).toBe("success");
    expect(validation.validationErrors).toEqual([]);
    expect(validation.validationWarnings).toEqual([]);
  });

  describe("ResolveDrill — forbid beats permit on Try early close, then ALLOW on valid recovery", () => {
    it("DENIES Try early close when hold is still present near Mathura (forbid beats permit)", () => {
      const incident = makeIncidentEntity({ ownerState: "DRIVER_ACKNOWLEDGED" });
      const res = evalCedar({
        principal: { type: "KohraGuard::VisitorSession", id: "sess-abc" },
        action: "ResolveDrill",
        resource: incident.uid,
        context: {
          hasRecheckEvidence: true,
          recheckIsFresh: true,
          coverageComplete: true,
          holdStillPresent: true,
          localConfirmationChecked: true,
          requestedMode: "BROWSER_SANDBOX",
        },
        entities: [sandboxVisitorEntity("Supervisor"), incident],
      });

      expect(res.type).toBe("success");
      expect(res.response.decision).toBe("deny");
      expect(res.response.diagnostics.errors).toEqual([]);
      expect(res.response.diagnostics.reason).toContain("forbid-resolve-hold-still-present");
    });

    it.each([
      [
        "unowned incident",
        { ownerState: "AWAITING_DRIVER" },
        {
          hasRecheckEvidence: true,
          recheckIsFresh: true,
          coverageComplete: true,
          holdStillPresent: false,
          localConfirmationChecked: true,
        },
        "forbid-resolve-without-owner",
      ],
      [
        "missing recheck evidence",
        { ownerState: "SUPERVISOR_CLAIMED" },
        {
          hasRecheckEvidence: false,
          recheckIsFresh: false,
          coverageComplete: true,
          holdStillPresent: false,
          localConfirmationChecked: true,
        },
        "forbid-resolve-missing-or-stale-recheck",
      ],
      [
        "stale recheck (> 60 s)",
        { ownerState: "SUPERVISOR_CLAIMED" },
        {
          hasRecheckEvidence: true,
          recheckIsFresh: false,
          coverageComplete: true,
          holdStillPresent: false,
          localConfirmationChecked: true,
        },
        "forbid-resolve-missing-or-stale-recheck",
      ],
      [
        "incomplete / unknown coverage",
        { ownerState: "SUPERVISOR_CLAIMED" },
        {
          hasRecheckEvidence: true,
          recheckIsFresh: true,
          coverageComplete: false,
          holdStillPresent: false,
          localConfirmationChecked: true,
        },
        "forbid-resolve-unknown-coverage",
      ],
      [
        "missing simulated local confirmation",
        { ownerState: "SUPERVISOR_CLAIMED" },
        {
          hasRecheckEvidence: true,
          recheckIsFresh: true,
          coverageComplete: true,
          holdStillPresent: false,
          localConfirmationChecked: false,
        },
        "forbid-resolve-missing-local-confirmation",
      ],
    ])("DENIES ResolveDrill on %s with explicit forbid rule", (_label, incidentPatch, ctxPatch, expectedForbidId) => {
      const incident = makeIncidentEntity({
        runId: "run-team-1",
        mode: "TEAM_PHONE",
        ...incidentPatch,
      });
      const res = evalCedar({
        principal: teamSupervisorEntity.uid,
        action: "ResolveDrill",
        resource: incident.uid,
        context: { ...ctxPatch, requestedMode: "TEAM_PHONE" },
        entities: [teamSupervisorEntity, incident],
      });

      expect(res.type).toBe("success");
      expect(res.response.decision).toBe("deny");
      expect(res.response.diagnostics.errors).toEqual([]);
      expect(res.response.diagnostics.reason).toContain(expectedForbidId);
    });

    it("ALLOWS the exact same ResolveDrill action once claimed + fresh later evidence + local confirmation exist (even after notice EXPIRED)", () => {
      const incident = makeIncidentEntity({
        runId: "run-team-1",
        mode: "TEAM_PHONE",
        noticeState: "EXPIRED",
        ownerState: "SUPERVISOR_CLAIMED",
        caseState: "NEEDS_REVIEW",
      });
      const res = evalCedar({
        principal: teamSupervisorEntity.uid,
        action: "ResolveDrill",
        resource: incident.uid,
        context: {
          hasRecheckEvidence: true,
          recheckIsFresh: true,
          coverageComplete: true,
          holdStillPresent: false,
          localConfirmationChecked: true,
          requestedMode: "TEAM_PHONE",
        },
        entities: [teamSupervisorEntity, incident],
      });

      expect(res.type).toBe("success");
      expect(res.response.decision).toBe("allow");
      expect(res.response.diagnostics.errors).toEqual([]);
      expect(res.response.diagnostics.reason).toContain("permit-operator-resolve-drill");

      // Same valid recovery in public browser sandbox
      const sbxIncident = makeIncidentEntity({
        noticeState: "EXPIRED",
        ownerState: "SUPERVISOR_CLAIMED",
        caseState: "NEEDS_REVIEW",
      });
      const sbxRes = evalCedar({
        principal: { type: "KohraGuard::VisitorSession", id: "sess-abc" },
        action: "ResolveDrill",
        resource: sbxIncident.uid,
        context: {
          hasRecheckEvidence: true,
          recheckIsFresh: true,
          coverageComplete: true,
          holdStillPresent: false,
          localConfirmationChecked: true,
          requestedMode: "BROWSER_SANDBOX",
        },
        entities: [sandboxVisitorEntity("Supervisor"), sbxIncident],
      });
      expect(sbxRes.type).toBe("success");
      expect(sbxRes.response.decision).toBe("allow");
      expect(sbxRes.response.diagnostics.reason).toContain("permit-visitor-resolve-sandbox-drill");
    });
  });

  describe("Cross-mode isolation & channel boundaries", () => {
    it("blocks public VisitorSession from issuing or mutating any TEAM_PHONE resource", () => {
      const teamSnap = {
        uid: { type: "KohraGuard::TrialSnapshot", id: "snap-team" },
        attrs: {
          mode: "TEAM_PHONE",
          ownerSessionId: "sess-abc",
          previewDecision: "HOLD",
          isStale: false,
          approvedRecipient: true,
        },
        parents: [],
      };
      const issueRes = evalCedar({
        principal: { type: "KohraGuard::VisitorSession", id: "sess-abc" },
        action: "IssueHold",
        resource: teamSnap.uid,
        context: { requestedMode: "TEAM_PHONE", consentActive: true },
        entities: [sandboxVisitorEntity("Supervisor"), teamSnap],
      });
      expect(issueRes.type).toBe("success");
      expect(issueRes.response.decision).toBe("deny");
      expect(issueRes.response.diagnostics.reason).toContain("forbid-cross-mode-sandbox-to-team");

      const teamInc = makeIncidentEntity({ runId: "run-team-1", mode: "TEAM_PHONE" });
      const resolveRes = evalCedar({
        principal: { type: "KohraGuard::VisitorSession", id: "sess-abc" },
        action: "ResolveDrill",
        resource: teamInc.uid,
        context: {
          hasRecheckEvidence: true,
          recheckIsFresh: true,
          coverageComplete: true,
          holdStillPresent: false,
          localConfirmationChecked: true,
          requestedMode: "TEAM_PHONE",
        },
        entities: [sandboxVisitorEntity("Supervisor"), teamInc],
      });
      expect(resolveRes.type).toBe("success");
      expect(resolveRes.response.decision).toBe("deny");
      expect(resolveRes.response.diagnostics.reason).toContain("forbid-cross-mode-visitor-on-team-incident");
    });

    it("blocks SendPhone on sandbox, unarmed, or already attempted incidents; allows armed active team drill", () => {
      const sbxInc = makeIncidentEntity({ mode: "BROWSER_SANDBOX", armed: true, approvedRecipient: true });
      const sbxSend = evalCedar({
        principal: workflowEntity.uid,
        action: "SendPhone",
        resource: sbxInc.uid,
        context: { isExpired: false, alreadyAttempted: false },
        entities: [workflowEntity, sbxInc],
      });
      expect(sbxSend.response.decision).toBe("deny");
      expect(sbxSend.response.diagnostics.reason).toContain("forbid-phone-send-in-sandbox");

      const unarmedTeam = makeIncidentEntity({
        runId: "run-team-1",
        mode: "TEAM_PHONE",
        armed: false,
        approvedRecipient: true,
      });
      const unarmedSend = evalCedar({
        principal: workflowEntity.uid,
        action: "SendPhone",
        resource: unarmedTeam.uid,
        context: { isExpired: false, alreadyAttempted: false },
        entities: [workflowEntity, unarmedTeam],
      });
      expect(unarmedSend.response.decision).toBe("deny");
      expect(unarmedSend.response.diagnostics.reason).toContain("forbid-phone-send-unarmed-or-unapproved");

      const armedTeam = makeIncidentEntity({
        runId: "run-team-1",
        mode: "TEAM_PHONE",
        armed: true,
        approvedRecipient: true,
        noticeState: "ACTIVE",
      });
      const okSend = evalCedar({
        principal: workflowEntity.uid,
        action: "SendPhone",
        resource: armedTeam.uid,
        context: { isExpired: false, alreadyAttempted: false },
        entities: [workflowEntity, armedTeam],
      });
      expect(okSend.response.decision).toBe("allow");
    });
  });

  describe("Acknowledge, Escalate, TakeReview & fail-closed schema check", () => {
    it("allows bound driver ACK before deadline and denies after deadline or wrong edition", () => {
      const teamInc = makeIncidentEntity({
        runId: "run-team-1",
        mode: "TEAM_PHONE",
        noticeState: "ACTIVE",
        ownerState: "AWAITING_DRIVER",
        boundEdition: 1,
        boundMessageId: "tg-msg-42",
      });

      const okAck = evalCedar({
        principal: boundDriverEntity.uid,
        action: "Acknowledge",
        resource: teamInc.uid,
        context: { deadlineReached: false, messageId: "tg-msg-42", edition: 1 },
        entities: [boundDriverEntity, teamInc],
      });
      expect(okAck.response.decision).toBe("allow");

      const lateAck = evalCedar({
        principal: boundDriverEntity.uid,
        action: "Acknowledge",
        resource: teamInc.uid,
        context: { deadlineReached: true, messageId: "tg-msg-42", edition: 1 },
        entities: [boundDriverEntity, teamInc],
      });
      expect(lateAck.response.decision).toBe("deny");
      expect(lateAck.response.diagnostics.reason).toContain("forbid-ack-after-deadline");

      const oldEditionAck = evalCedar({
        principal: boundDriverEntity.uid,
        action: "Acknowledge",
        resource: teamInc.uid,
        context: { deadlineReached: false, messageId: "tg-msg-42", edition: 0 },
        entities: [boundDriverEntity, teamInc],
      });
      expect(oldEditionAck.response.decision).toBe("deny");
      expect(oldEditionAck.response.diagnostics.reason).toContain("forbid-ack-wrong-edition");
    });

    it("permits workflow Escalate even when noticeState is EXPIRED so unresolved cases always surface", () => {
      const expiredUnanswered = makeIncidentEntity({
        runId: "run-team-1",
        mode: "TEAM_PHONE",
        noticeState: "EXPIRED",
        ownerState: "AWAITING_DRIVER",
        caseState: "OPEN",
      });
      const esc = evalCedar({
        principal: workflowEntity.uid,
        action: "Escalate",
        resource: expiredUnanswered.uid,
        context: { overdueUnanswered: true, deliveryFailed: false },
        entities: [workflowEntity, expiredUnanswered],
      });
      expect(esc.response.decision).toBe("allow");

      const alreadyAcked = makeIncidentEntity({
        runId: "run-team-1",
        mode: "TEAM_PHONE",
        ownerState: "DRIVER_ACKNOWLEDGED",
      });
      const noEsc = evalCedar({
        principal: workflowEntity.uid,
        action: "Escalate",
        resource: alreadyAcked.uid,
        context: { overdueUnanswered: true, deliveryFailed: false },
        entities: [workflowEntity, alreadyAcked],
      });
      expect(noEsc.response.decision).toBe("deny");
      expect(noEsc.response.diagnostics.reason).toContain("forbid-escalate-already-owned-or-resolved");
    });

    it("permits supervisor TakeReview on escalated incident and fails closed on missing context", () => {
      const escalated = makeIncidentEntity({
        runId: "run-team-1",
        mode: "TEAM_PHONE",
        noticeState: "EXPIRED",
        ownerState: "SUPERVISOR_DUE",
        caseState: "NEEDS_REVIEW",
      });
      const take = evalCedar({
        principal: teamSupervisorEntity.uid,
        action: "TakeReview",
        resource: escalated.uid,
        context: { requestedMode: "TEAM_PHONE" },
        entities: [teamSupervisorEntity, escalated],
      });
      expect(take.response.decision).toBe("allow");

      // Missing required context attributes -> strict request validation fails closed!
      const malformed = evalCedar({
        principal: teamSupervisorEntity.uid,
        action: "ResolveDrill",
        resource: escalated.uid,
        context: { requestedMode: "TEAM_PHONE" },
        entities: [teamSupervisorEntity, escalated],
      });
      expect(malformed.type).toBe("failure");
    });
  });
});
