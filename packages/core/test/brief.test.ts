import { describe, expect, it } from "vitest";
import {
  buildDutyBriefInventory,
  buildFallbackDutyBrief,
  verifyClauseSelection,
} from "../src/index.js";

describe("Bounded AI-assisted clause-selection verifier & fallback", () => {
  const facts = {
    coachRunLabel: "Y-05",
    limitingAreaName: "Mathura",
    limitingVisibilityM: 80,
    ownerState: "SUPERVISOR_DUE" as const,
    noticeState: "ACTIVE" as const,
    recordVersion: 3,
    validUntilIst: "05:30 IST",
  };
  const inventory = buildDutyBriefInventory(facts);

  it("accepts a strict valid (reason, action) pair matching the record version", () => {
    const res = verifyClauseSelection(
      JSON.stringify({
        reasonClauseId: "REASON_DRIVER_UNANSWERED",
        actionClauseId: "ACTION_SUPERVISOR_REVIEW",
        recordVersion: 3,
      }),
      inventory,
      3,
      412,
    );

    expect(res.status).toBe("VERIFIED_SELECTION");
    expect(res.text).toContain("Y-05");
    expect(res.text).toContain("Driver has not acknowledged");
    expect(res.text).toContain("Supervisor review needed");
    expect(res.elapsedMs).toBe(412);
  });

  it("rejects extra prose, extra fields, invented clause IDs, same-class duplicates, and version mismatch", () => {
    // Extra prose around JSON
    const prose = verifyClauseSelection(
      'Sure! Here is your brief: {"reasonClauseId":"REASON_DRIVER_UNANSWERED","actionClauseId":"ACTION_SUPERVISOR_REVIEW","recordVersion":3}',
      inventory,
      3,
      200,
    );
    expect(prose.status).toBe("TEMPLATE_INVALID");

    // Extra field
    const extraField = verifyClauseSelection(
      JSON.stringify({
        reasonClauseId: "REASON_DRIVER_UNANSWERED",
        actionClauseId: "ACTION_SUPERVISOR_REVIEW",
        recordVersion: 3,
        note: "Road looks clear!",
      }),
      inventory,
      3,
      200,
    );
    expect(extraField.status).toBe("TEMPLATE_INVALID");

    // Invented clause ID
    const invented = verifyClauseSelection(
      JSON.stringify({
        reasonClauseId: "REASON_FOG_CLEARED_GO_NOW",
        actionClauseId: "ACTION_SUPERVISOR_REVIEW",
        recordVersion: 3,
      }),
      inventory,
      3,
      200,
    );
    expect(invented.status).toBe("TEMPLATE_INVALID");

    // Same-class duplicate (two reasons, no action)
    const dup = verifyClauseSelection(
      JSON.stringify({
        reasonClauseId: "REASON_DRIVER_UNANSWERED",
        actionClauseId: "REASON_HOLD_STILL_ACTIVE",
        recordVersion: 3,
      }),
      inventory,
      3,
      200,
    );
    expect(dup.status).toBe("TEMPLATE_INVALID");

    // Changed record version
    const staleVer = verifyClauseSelection(
      JSON.stringify({
        reasonClauseId: "REASON_DRIVER_UNANSWERED",
        actionClauseId: "ACTION_SUPERVISOR_REVIEW",
        recordVersion: 2,
      }),
      inventory,
      3,
      200,
    );
    expect(staleVer.status).toBe("TEMPLATE_INVALID");
  });

  it("returns explicit TEMPLATE_DISABLED and TEMPLATE_TIMEOUT statuses with deterministic facts", () => {
    const disabled = buildFallbackDutyBrief(inventory, "TEMPLATE_DISABLED", 0, "SSM /kohraguard/ai-enabled=false");
    expect(disabled.status).toBe("TEMPLATE_DISABLED");
    expect(disabled.text).toContain("Y-05");

    const timedOut = buildFallbackDutyBrief(inventory, "TEMPLATE_TIMEOUT", 3001, "Exceeded 3000 ms budget");
    expect(timedOut.status).toBe("TEMPLATE_TIMEOUT");
    expect(timedOut.elapsedMs).toBe(3001);
  });
});
