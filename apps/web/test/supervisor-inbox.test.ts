import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  createBrowserRehearsalRun,
  type DrillRun,
  type DutyBriefResult,
  type PolicyDecision,
} from "@kohraguard/core";
import { getHistoricalPreview } from "../src/lib/api-client";
import { DemoInboxSheet } from "../src/components/DemoInboxSheet";

const nowMs = Date.parse("2026-12-20T06:30:00Z");
const { notice } = getHistoricalPreview();
const noop = () => {};

function baseRun(overrides: Partial<DrillRun> = {}): DrillRun {
  return {
    ...createBrowserRehearsalRun(nowMs - 40_000, "testop1"),
    runId: "t" + "a".repeat(22),
    shortLabel: "Y-05 · TEAM-TEST1",
    mode: "TEAM_PHONE",
    environment: "AWS_TEAM_DRILL",
    deliveryState: "ACCEPTED",
    ownerState: "SUPERVISOR_DUE",
    caseState: "NEEDS_REVIEW",
    ...overrides,
  };
}

describe("Supervisor Inbox inline brief, history, and early ResolveDrill AVP DENY", () => {
  it("surfaces Summarize for next shift and Read Step Functions history directly in escalated team and sandbox supervisor inboxes", () => {
    const verifiedBrief: DutyBriefResult = {
      status: "VERIFIED_SELECTION",
      text: "Driver has not acknowledged the hold (Mathura 80 m). Supervisor review needed for Y-05 before any closure.",
      reasonClauseId: "REASON_DRIVER_UNANSWERED",
      actionClauseId: "ACTION_SUPERVISOR_REVIEW",
      recordVersion: 4,
      elapsedMs: 785,
      detail: "Verified strict (reason, action) pair bound to code facts",
    };

    const teamHtml = renderToStaticMarkup(
      createElement(DemoInboxSheet, {
        run: baseRun({ version: 4, ownerState: "SUPERVISOR_DUE" }),
        nowMs,
        notice,
        lang: "en",
        activeRole: "supervisor",
        onChangeRole: noop,
        audioPlaying: false,
        onToggleAudio: noop,
        onDriverAck: noop,
        onSupervisorTake: noop,
        onLoadRecheck: noop,
        onResolve: noop,
        onFastForwardSec: noop,
        onResetRun: noop,
        lastError: null,
        disabled: false,
        supervisorDesk: true,
        dutyBrief: verifiedBrief,
        onSummarizeShift: noop,
        onReadHistory: noop,
      }),
    );

    expect(teamHtml).toContain("DUTY SUPERVISOR INBOX · BUS Y-05 · TEAM-TEST1");
    expect(teamHtml).toContain("Summarize for next shift");
    expect(teamHtml).toContain("Read Step Functions history");
    expect(teamHtml).toContain("VERIFIED_SELECTION · 785 ms");
    expect(teamHtml).toContain("Strands + Nova Lite");
    expect(teamHtml).toContain(verifiedBrief.text);

    const disabledBrief: DutyBriefResult = {
      ...verifiedBrief,
      status: "TEMPLATE_DISABLED",
      elapsedMs: 24,
      detail: "AI selection is disabled.",
    };
    const disabledHtml = renderToStaticMarkup(
      createElement(DemoInboxSheet, {
        run: baseRun({ version: 4, ownerState: "SUPERVISOR_DUE" }),
        nowMs,
        notice,
        lang: "en",
        activeRole: "supervisor",
        onChangeRole: noop,
        audioPlaying: false,
        onToggleAudio: noop,
        onDriverAck: noop,
        onSupervisorTake: noop,
        onLoadRecheck: noop,
        onResolve: noop,
        onFastForwardSec: noop,
        onResetRun: noop,
        lastError: null,
        disabled: false,
        supervisorDesk: true,
        dutyBrief: disabledBrief,
        onSummarizeShift: noop,
        onReadHistory: noop,
      }),
    );
    expect(disabledHtml).toContain("TEMPLATE_DISABLED · 24 ms");
    expect(disabledHtml).toContain("Deterministic template");

    const sandboxHtml = renderToStaticMarkup(
      createElement(DemoInboxSheet, {
        run: baseRun({
          runId: "s" + "b".repeat(22),
          mode: "BROWSER_SANDBOX",
          environment: "AWS_SANDBOX",
          deliveryState: "BROWSER_ONLY",
          ownerState: "SUPERVISOR_DUE",
          caseState: "NEEDS_REVIEW",
        }),
        nowMs,
        notice,
        lang: "en",
        activeRole: "supervisor",
        onChangeRole: noop,
        audioPlaying: false,
        onToggleAudio: noop,
        onDriverAck: noop,
        onSupervisorTake: noop,
        onLoadRecheck: noop,
        onResolve: noop,
        onFastForwardSec: noop,
        onResetRun: noop,
        lastError: null,
        disabled: false,
        supervisorDesk: false,
        dutyBrief: verifiedBrief,
        onSummarizeShift: noop,
        onReadHistory: noop,
      }),
    );
    expect(sandboxHtml).toContain("Summarize for next shift");
    expect(sandboxHtml).toContain("Read Step Functions history");
    expect(sandboxHtml).toContain("VERIFIED_SELECTION · local clause preview");
  });

  it("keeps Request Cedar ResolveDrill clickable before loading recheck evidence and renders AVP DENY inline inside the recovery gate", () => {
    const denyDecision: PolicyDecision = {
      action: "ResolveDrill",
      verdict: "DENY",
      determiningPolicyIds: [],
      determiningAliases: [
        "forbid-resolve-hold-still-present",
        "forbid-resolve-missing-or-stale-recheck",
        "forbid-resolve-missing-local-confirmation",
      ],
      plainReason: "The latest check still shows a hold near Mathura.",
      evaluationErrors: [],
      source: "AVP",
      evaluatedAtUtc: new Date(nowMs).toISOString(),
      latencyMs: 42,
    };

    const html = renderToStaticMarkup(
      createElement(DemoInboxSheet, {
        run: baseRun({
          ownerState: "SUPERVISOR_CLAIMED",
          recheckPacket: null,
        }),
        nowMs,
        notice,
        lang: "en",
        activeRole: "supervisor",
        onChangeRole: noop,
        audioPlaying: false,
        onToggleAudio: noop,
        onDriverAck: noop,
        onSupervisorTake: noop,
        onLoadRecheck: noop,
        onResolve: noop,
        onFastForwardSec: noop,
        onResetRun: noop,
        lastError: denyDecision.plainReason,
        disabled: false,
        supervisorDesk: true,
        policyDecision: denyDecision,
        onSummarizeShift: noop,
        onReadHistory: noop,
      }),
    );

    const resolveButtonMatch = html.match(/<button[^>]*>Request Cedar ResolveDrill<\/button>/);
    expect(resolveButtonMatch).not.toBeNull();
    expect(resolveButtonMatch![0]).not.toMatch(/\sdisabled(?:=|>|\s)/);

    // Inline AVP DENY card appears inside the Supervised Recovery Gate without duplicating a raw alert
    expect(html).toContain("Supervised Recovery Gate (Cedar ResolveDrill)");
    expect(html).toContain("Amazon Verified Permissions (Cedar) · ResolveDrill → ");
    expect(html).toContain("DENY");
    expect(html).toContain("forbid-resolve-hold-still-present");
    expect(html).toContain("The latest check still shows a hold near Mathura.");
    expect(html).toContain("Amazon Verified Permissions · 42 ms");
    expect(html).not.toContain('role="alert"');
  });
});
