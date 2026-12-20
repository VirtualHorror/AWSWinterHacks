import { describe, expect, it } from "vitest";
import {
  acknowledgeRehearsalDriver,
  advanceRehearsalClock,
  createBrowserRehearsalRun,
  loadRehearsalRecheckPacket,
  resolveRehearsalDrill,
  takeRehearsalSupervisorReview,
  tryEarlyCloseRehearsal,
} from "../src/index.js";

describe("Browser rehearsal orthogonal state machine & race invariants", () => {
  const startMs = 1_766_200_000_000;

  it("issues a browser-only hold drill with orthogonal states and T+35s / T+90s cutoffs", () => {
    const run = createBrowserRehearsalRun(startMs, "op-1");
    expect(run.mode).toBe("BROWSER_SANDBOX");
    expect(run.environment).toBe("LOCAL_PREVIEW");
    expect(run.noticeState).toBe("ACTIVE");
    expect(run.deliveryState).toBe("BROWSER_ONLY");
    expect(run.ownerState).toBe("AWAITING_DRIVER");
    expect(run.caseState).toBe("OPEN");
    expect(run.ackDeadlineEpochSec - run.serverStartEpochSec).toBe(35);
    expect(run.noticeEndEpochSec - run.serverStartEpochSec).toBe(90);
  });

  it("allows driver ACK before T+35s while keeping case OPEN, and blocks Try early close", () => {
    const run = createBrowserRehearsalRun(startMs, "op-2");
    const acked = acknowledgeRehearsalDriver(run, startMs + 12_000);
    expect(acked.ok).toBe(true);
    expect(acked.run.ownerState).toBe("DRIVER_ACKNOWLEDGED");
    expect(acked.run.caseState).toBe("OPEN"); // ACK records receipt, does NOT resolve!

    const earlyClose = tryEarlyCloseRehearsal(acked.run, startMs + 15_000);
    expect(earlyClose.decision.verdict).toBe("DENY");
    expect(earlyClose.decision.determiningAliases).toContain("forbid-resolve-hold-still-present");
    expect(earlyClose.run?.caseState).toBe("OPEN");
  });

  it("escalates at T+35s when unanswered, rejects late driver ACK, expires at T+90s, and permits post-expiry supervisor recovery", () => {
    const run = createBrowserRehearsalRun(startMs, "op-3");

    // Advance to T+35s -> automatic escalation
    const escalated = advanceRehearsalClock(run, startMs + 35_000);
    expect(escalated.ownerState).toBe("SUPERVISOR_DUE");
    expect(escalated.caseState).toBe("NEEDS_REVIEW");
    expect(escalated.escalatedAtUtc).not.toBeNull();

    // Late driver tap at T+36s -> rejected!
    const lateAck = acknowledgeRehearsalDriver(escalated, startMs + 36_000);
    expect(lateAck.ok).toBe(false);
    expect(lateAck.error).toMatch(/Already escalated/i);
    expect(lateAck.run.ownerState).toBe("SUPERVISOR_DUE");

    // Advance to T+90s -> notice EXPIRED, workflow REVIEW_OUTSTANDING, case stays NEEDS_REVIEW
    const expired = advanceRehearsalClock(escalated, startMs + 90_000);
    expect(expired.noticeState).toBe("EXPIRED");
    expect(expired.workflowOutcome).toBe("REVIEW_OUTSTANDING");
    expect(expired.caseState).toBe("NEEDS_REVIEW");

    // Supervisor takes ownership AFTER notice expiry
    const claimed = takeRehearsalSupervisorReview(expired, startMs + 95_000);
    expect(claimed.ok).toBe(true);
    expect(claimed.run.ownerState).toBe("SUPERVISOR_CLAIMED");

    // Load 11:30+12:30 later evidence packet (valid 60s)
    const withPacket = loadRehearsalRecheckPacket(claimed.run, startMs + 98_000);
    expect(withPacket.recheckPacket).not.toBeNull();
    expect(withPacket.recheckPacket?.holdPresent).toBe(false);

    // Without local confirmation checkbox -> DENY!
    const deniedNoLocal = resolveRehearsalDrill(withPacket, startMs + 100_000, false);
    expect(deniedNoLocal.ok).toBe(false);
    expect(deniedNoLocal.decision.verdict).toBe("DENY");
    expect(deniedNoLocal.decision.determiningAliases).toContain(
      "forbid-resolve-missing-local-confirmation",
    );

    // Stale packet (> 60s after load) -> DENY!
    const deniedStale = resolveRehearsalDrill(withPacket, startMs + 159_000, true);
    expect(deniedStale.ok).toBe(false);
    expect(deniedStale.decision.determiningAliases).toContain(
      "forbid-resolve-missing-or-stale-recheck",
    );

    // Valid packet + local confirmation -> ALLOW & DRILL_RESOLVED!
    const resolved = resolveRehearsalDrill(withPacket, startMs + 102_000, true);
    expect(resolved.ok).toBe(true);
    expect(resolved.decision.verdict).toBe("ALLOW");
    expect(resolved.run.caseState).toBe("DRILL_RESOLVED");
    expect(resolved.run.resolvedAtUtc).not.toBeNull();
  });
});
