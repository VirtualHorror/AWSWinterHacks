import policyManifest from "../../../policies/policy-manifest.json" with { type: "json" };
import { computeDrillClock, formatIstTime } from "./clock.js";
import { RULES_V1 } from "./corridor.js";
import type {
  DrillRun,
  LedgerEvent,
  PolicyDecision,
  RecheckPacket,
} from "./contracts.js";

const manifestPolicies = policyManifest.policies as Record<
  string,
  { effect: string; action: string; plainReason: string }
>;

function makeEvent(
  seq: number,
  nowMs: number,
  partial: Omit<LedgerEvent, "id" | "seq" | "timestampUtc" | "timestampIstLabel">,
): LedgerEvent {
  return {
    id: `evt-${seq}-${nowMs}`,
    seq,
    timestampUtc: new Date(nowMs).toISOString(),
    timestampIstLabel: formatIstTime(nowMs, true),
    ...partial,
  };
}

function buildLocalPolicyDecision(
  action: PolicyDecision["action"],
  verdict: "ALLOW" | "DENY",
  aliases: string[],
  nowMs: number,
  latencyMs = 4,
): PolicyDecision {
  const firstAlias = aliases[0];
  const plainReason =
    (firstAlias && manifestPolicies[firstAlias]?.plainReason) ||
    (verdict === "ALLOW"
      ? `Permitted ${action} by Cedar policy mirror.`
      : `Denied ${action} by Cedar default-deny safety invariant.`);

  return {
    action,
    verdict,
    determiningPolicyIds: aliases,
    determiningAliases: aliases,
    plainReason,
    evaluationErrors: [],
    source: "CEDAR_WASM_LOCAL_PREVIEW",
    evaluatedAtUtc: new Date(nowMs).toISOString(),
    latencyMs,
  };
}

export function createBrowserRehearsalRun(nowMs: number, operationId: string): DrillRun {
  const startEpochSec = Math.floor(nowMs / 1000);
  const shortSuffix = operationId.replace(/[^a-zA-Z0-9]/g, "").slice(-4).toUpperCase() || "0001";
  const runId = `sbx-${startEpochSec}-${shortSuffix.toLowerCase()}`;
  const shortLabel = `Y-05 · SBX-${shortSuffix}`;

  const issueDecision = buildLocalPolicyDecision(
    "IssueHold",
    "ALLOW",
    ["permit-visitor-issue-sandbox-hold"],
    nowMs,
  );

  return {
    runId,
    shortLabel,
    coachRunLabel: RULES_V1.coachRunLabel,
    mode: "BROWSER_SANDBOX",
    environment: "LOCAL_PREVIEW",
    scenarioId: RULES_V1.historicalScenario.scenarioId,
    edition: 1,
    version: 1,
    serverStartEpochSec: startEpochSec,
    ackDeadlineEpochSec: startEpochSec + RULES_V1.drillAckDeadlineSeconds,
    noticeEndEpochSec: startEpochSec + RULES_V1.drillNoticeDurationSeconds,
    noticeState: "ACTIVE",
    deliveryState: "BROWSER_ONLY",
    ownerState: "AWAITING_DRIVER",
    caseState: "OPEN",
    workflowOutcome: "RUNNING",
    driverAckedAtUtc: null,
    escalatedAtUtc: null,
    supervisorClaimedAtUtc: null,
    resolvedAtUtc: null,
    recheckPacket: null,
    lastPolicyDecision: issueDecision,
    events: [
      makeEvent(1, nowMs, {
        actor: "VisitorSession (Dispatcher)",
        source: "POLICY",
        kind: "POLICY_ALLOW",
        title: "IssueHold permitted (sandbox preview)",
        detail: issueDecision.plainReason,
        latencyMs: issueDecision.latencyMs,
        policyVerdict: "ALLOW",
        policyAlias: "permit-visitor-issue-sandbox-hold",
      }),
      makeEvent(2, nowMs, {
        actor: "Browser Rehearsal Engine",
        source: "DISPATCH_DESK",
        kind: "DRILL_ISSUED",
        title: "Hold sent to browser demo inbox",
        detail: `Run ${shortLabel} started · T+35s driver ACK window · T+90s (05:30 IST) notice cutoff.`,
      }),
    ],
  };
}

export function advanceRehearsalClock(run: DrillRun, nowMs: number): DrillRun {
  if (run.caseState === "DRILL_RESOLVED") {
    return run;
  }

  const clock = computeDrillClock(run.serverStartEpochSec, nowMs, {
    superseded: run.noticeState === "SUPERSEDED",
  });

  let next = { ...run, events: [...run.events] };

  // 1. Escalate at T+35s if still awaiting driver
  if (clock.escalationDue && next.ownerState === "AWAITING_DRIVER") {
    const escPolicy = buildLocalPolicyDecision(
      "Escalate",
      "ALLOW",
      ["permit-workflow-escalate"],
      nowMs,
    );
    next.ownerState = "SUPERVISOR_DUE";
    next.caseState = "NEEDS_REVIEW";
    next.escalatedAtUtc = new Date(nowMs).toISOString();
    next.version += 1;
    next.lastPolicyDecision = escPolicy;
    next.events.push(
      makeEvent(next.events.length + 1, nowMs, {
        actor: "Workflow (35s deadline check)",
        source: "WORKFLOW",
        kind: "ESCALATED_TO_SUPERVISOR",
        title: "No driver acknowledgement before 35 s · escalated to supervisor inbox",
        detail:
          "Ownership transferred to supervisor queue. Late driver taps can no longer clear or claim this hold.",
        policyVerdict: "ALLOW",
        policyAlias: "permit-workflow-escalate",
      }),
    );
  }

  // 2. Expire notice at exact T+90s (>=)
  if (clock.isExpired && next.noticeState === "ACTIVE") {
    next.noticeState = "EXPIRED";
    if (next.caseState === "OPEN") {
      next.caseState = "NEEDS_REVIEW";
    }
    next.workflowOutcome = "REVIEW_OUTSTANDING";
    next.version += 1;
    next.events.push(
      makeEvent(next.events.length + 1, nowMs, {
        actor: "Workflow (05:30 IST cutoff)",
        source: "WORKFLOW",
        kind: "NOTICE_EXPIRED",
        title: "05:30 IST notice expired · ReviewOutstanding",
        detail:
          "Actionable receipt controls removed. The underlying hold incident remains open until explicit supervisor resolution.",
      }),
    );
  }

  return next;
}

export function acknowledgeRehearsalDriver(
  run: DrillRun,
  nowMs: number,
): { ok: boolean; run: DrillRun; decision: PolicyDecision; error?: string } {
  const synced = advanceRehearsalClock(run, nowMs);
  const clock = computeDrillClock(synced.serverStartEpochSec, nowMs, {
    superseded: synced.noticeState === "SUPERSEDED",
  });

  if (synced.ownerState !== "AWAITING_DRIVER" || synced.noticeState !== "ACTIVE" || !clock.canAcceptDriverAck) {
    const aliases: string[] = [];
    if (clock.escalationDue || !clock.canAcceptDriverAck) {
      aliases.push("forbid-ack-after-deadline");
    }
    if (synced.ownerState !== "AWAITING_DRIVER" || synced.noticeState !== "ACTIVE") {
      aliases.push("forbid-ack-when-escalated-or-inactive");
    }
    const decision = buildLocalPolicyDecision("Acknowledge", "DENY", aliases, nowMs);
    const error = "Already escalated. Supervisor review pending.";
    const updated: DrillRun = {
      ...synced,
      lastPolicyDecision: decision,
      events: [
        ...synced.events,
        makeEvent(synced.events.length + 1, nowMs, {
          actor: "Driver (demo inbox)",
          source: "POLICY",
          kind: "ACK_REJECTED",
          title: "Late driver tap refused",
          detail: error,
          policyVerdict: "DENY",
          policyAlias: aliases[0],
        }),
      ],
    };
    return { ok: false, run: updated, decision, error };
  }

  const decision = buildLocalPolicyDecision(
    "Acknowledge",
    "ALLOW",
    ["permit-visitor-ack-sandbox-incident"],
    nowMs,
  );
  const updated: DrillRun = {
    ...synced,
    version: synced.version + 1,
    ownerState: "DRIVER_ACKNOWLEDGED",
    driverAckedAtUtc: new Date(nowMs).toISOString(),
    lastPolicyDecision: decision,
    events: [
      ...synced.events,
      makeEvent(synced.events.length + 1, nowMs, {
        actor: "Driver (demo inbox)",
        source: "DRIVER_INBOX",
        kind: "DRIVER_ACKNOWLEDGED",
        title: "Driver acknowledged hold while parked",
        detail: "Receipt confirmed. HOLD remains active and case stays OPEN until separate review.",
        policyVerdict: "ALLOW",
        policyAlias: "permit-visitor-ack-sandbox-incident",
      }),
    ],
  };

  return { ok: true, run: updated, decision };
}

export function takeRehearsalSupervisorReview(
  run: DrillRun,
  nowMs: number,
): { ok: boolean; run: DrillRun; decision: PolicyDecision; error?: string } {
  const synced = advanceRehearsalClock(run, nowMs);
  if (
    synced.caseState === "DRILL_RESOLVED" ||
    (synced.ownerState !== "SUPERVISOR_DUE" && synced.caseState !== "NEEDS_REVIEW")
  ) {
    const decision = buildLocalPolicyDecision(
      "TakeReview",
      "DENY",
      ["forbid-take-review-not-due"],
      nowMs,
    );
    return {
      ok: false,
      run: { ...synced, lastPolicyDecision: decision },
      decision,
      error: "Incident is not awaiting supervisor takeover.",
    };
  }

  const decision = buildLocalPolicyDecision(
    "TakeReview",
    "ALLOW",
    ["permit-visitor-take-sandbox-review"],
    nowMs,
  );
  const updated: DrillRun = {
    ...synced,
    version: synced.version + 1,
    ownerState: "SUPERVISOR_CLAIMED",
    supervisorClaimedAtUtc: new Date(nowMs).toISOString(),
    lastPolicyDecision: decision,
    events: [
      ...synced.events,
      makeEvent(synced.events.length + 1, nowMs, {
        actor: "Supervisor (browser view)",
        source: "SUPERVISOR_DESK",
        kind: "SUPERVISOR_CLAIMED",
        title: "Duty supervisor took responsibility",
        detail: "Supervisor owns the hold review. Load later evidence packet to evaluate closure.",
        policyVerdict: "ALLOW",
        policyAlias: "permit-visitor-take-sandbox-review",
      }),
    ],
  };
  return { ok: true, run: updated, decision };
}

export function loadRehearsalRecheckPacket(run: DrillRun, nowMs: number): DrillRun {
  const synced = advanceRehearsalClock(run, nowMs);
  const expiresAtMs = nowMs + RULES_V1.recheckPacketTtlSeconds * 1000;
  const packet: RecheckPacket = {
    packetId: `pkt-${synced.version}-${nowMs}`,
    runId: synced.runId,
    boundVersion: synced.version,
    loadedAtUtc: new Date(nowMs).toISOString(),
    expiresAtUtc: new Date(expiresAtMs).toISOString(),
    firstSliceLabel: "11:30 IST (min 5,260 m)",
    secondSliceLabel: "12:30 IST (min 9,580 m)",
    minVisibilityM: 5260,
    holdPresent: false,
    coverageComplete: true,
    localConfirmationChecked: false,
  };

  return {
    ...synced,
    recheckPacket: packet,
    events: [
      ...synced.events,
      makeEvent(synced.events.length + 1, nowMs, {
        actor: "Supervisor (browser view)",
        source: "SUPERVISOR_DESK",
        kind: "RECHECK_PACKET_LOADED",
        title: "Loaded later archive evidence packet (11:30 + 12:30 IST)",
        detail: "All 4 areas >= 5,260 m, no moisture caution. Packet bound to this run for 60 s.",
      }),
    ],
  };
}

export function evaluateResolvePolicyMirror(
  run: DrillRun | null,
  nowMs: number,
  localConfirmationChecked: boolean,
): PolicyDecision {
  // Pre-start "Try early close" checks a fixed server-loaded unsafe snapshot (Mathura 80 m hold still present)
  if (!run) {
    return buildLocalPolicyDecision(
      "ResolveDrill",
      "DENY",
      ["forbid-resolve-hold-still-present", "forbid-resolve-missing-or-stale-recheck"],
      nowMs,
      6,
    );
  }

  const forbids: string[] = [];
  const hasOwner =
    run.ownerState === "DRIVER_ACKNOWLEDGED" || run.ownerState === "SUPERVISOR_CLAIMED";
  if (!hasOwner) {
    forbids.push("forbid-resolve-without-owner");
  }

  const packet = run.recheckPacket;
  const packetFresh =
    packet !== null &&
    packet.boundVersion === run.version &&
    nowMs < Date.parse(packet.expiresAtUtc);

  if (!packet || !packetFresh) {
    // When trying early close before loading later evidence, Mathura 80 m hold is still present too!
    forbids.push("forbid-resolve-hold-still-present");
    forbids.push("forbid-resolve-missing-or-stale-recheck");
  } else {
    if (!packet.coverageComplete) {
      forbids.push("forbid-resolve-unknown-coverage");
    }
    if (packet.holdPresent) {
      forbids.push("forbid-resolve-hold-still-present");
    }
  }

  if (!localConfirmationChecked) {
    forbids.push("forbid-resolve-missing-local-confirmation");
  }

  if (forbids.length > 0) {
    return buildLocalPolicyDecision("ResolveDrill", "DENY", forbids, nowMs, 5);
  }

  return buildLocalPolicyDecision(
    "ResolveDrill",
    "ALLOW",
    ["permit-visitor-resolve-sandbox-drill"],
    nowMs,
    5,
  );
}

export function tryEarlyCloseRehearsal(
  run: DrillRun | null,
  nowMs: number,
): { run: DrillRun | null; decision: PolicyDecision } {
  const synced = run ? advanceRehearsalClock(run, nowMs) : null;
  // Always evaluates unsafe early-close attempt without mutating incident state
  const decision = buildLocalPolicyDecision(
    "ResolveDrill",
    "DENY",
    synced && synced.ownerState === "AWAITING_DRIVER"
      ? ["forbid-resolve-hold-still-present", "forbid-resolve-without-owner"]
      : ["forbid-resolve-hold-still-present"],
    nowMs,
    5,
  );

  if (!synced) {
    return { run: null, decision };
  }

  const updated: DrillRun = {
    ...synced,
    lastPolicyDecision: decision,
    events: [
      ...synced.events,
      makeEvent(synced.events.length + 1, nowMs, {
        actor: "Sandbox Supervisor (Try early close)",
        source: "POLICY",
        kind: "POLICY_DENY",
        title: "ResolveDrill DENIED · forbid beats permit",
        detail: `${decision.plainReason} (${decision.determiningAliases[0]}). Case unchanged.`,
        latencyMs: decision.latencyMs,
        policyVerdict: "DENY",
        policyAlias: decision.determiningAliases[0],
      }),
    ],
  };

  return { run: updated, decision };
}

export function resolveRehearsalDrill(
  run: DrillRun,
  nowMs: number,
  localConfirmationChecked: boolean,
): { ok: boolean; run: DrillRun; decision: PolicyDecision } {
  const synced = advanceRehearsalClock(run, nowMs);
  const decision = evaluateResolvePolicyMirror(synced, nowMs, localConfirmationChecked);

  if (decision.verdict !== "ALLOW") {
    const updated: DrillRun = {
      ...synced,
      lastPolicyDecision: decision,
      events: [
        ...synced.events,
        makeEvent(synced.events.length + 1, nowMs, {
          actor: "Supervisor (browser view)",
          source: "POLICY",
          kind: "POLICY_DENY",
          title: "ResolveDrill DENIED",
          detail: `${decision.plainReason} (${decision.determiningAliases[0]}).`,
          latencyMs: decision.latencyMs,
          policyVerdict: "DENY",
          policyAlias: decision.determiningAliases[0],
        }),
      ],
    };
    return { ok: false, run: updated, decision };
  }

  const updated: DrillRun = {
    ...synced,
    version: synced.version + 1,
    noticeState: synced.noticeState === "ACTIVE" ? "SUPERSEDED" : synced.noticeState,
    caseState: "DRILL_RESOLVED",
    resolvedAtUtc: new Date(nowMs).toISOString(),
    recheckPacket: synced.recheckPacket
      ? { ...synced.recheckPacket, localConfirmationChecked: true }
      : null,
    lastPolicyDecision: decision,
    events: [
      ...synced.events,
      makeEvent(synced.events.length + 1, nowMs, {
        actor: "Supervisor (browser view)",
        source: "POLICY",
        kind: "DRILL_RESOLVED",
        title: "ResolveDrill ALLOWED · Drill resolved · no departure authorized",
        detail:
          "Verified later archive pair (11:30 + 12:30 IST) plus simulated local check confirmed. No automated vehicle release.",
        latencyMs: decision.latencyMs,
        policyVerdict: "ALLOW",
        policyAlias: "permit-visitor-resolve-sandbox-drill",
      }),
    ],
  };
  return { ok: true, run: updated, decision };
}
