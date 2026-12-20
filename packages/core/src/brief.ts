import type { NoticeState, OwnerState } from "./contracts.js";

export type ClauseClass = "REASON" | "ACTION";

export interface ApprovedClause {
  id: string;
  clauseClass: ClauseClass;
  text: string;
}

export interface DutyBriefFacts {
  coachRunLabel: string;
  limitingAreaName: string;
  limitingVisibilityM: number | null;
  ownerState: OwnerState;
  noticeState: NoticeState;
  recordVersion: number;
  validUntilIst: string;
}

export interface DutyBriefInventory {
  facts: DutyBriefFacts;
  reasons: readonly ApprovedClause[];
  actions: readonly ApprovedClause[];
  defaultReasonId: string;
  defaultActionId: string;
}

export type DutyBriefStatus =
  | "VERIFIED_SELECTION"
  | "TEMPLATE_TIMEOUT"
  | "TEMPLATE_INVALID"
  | "TEMPLATE_DISABLED";

export interface DutyBriefResult {
  status: DutyBriefStatus;
  text: string;
  reasonClauseId: string;
  actionClauseId: string;
  recordVersion: number;
  elapsedMs: number;
  detail: string;
}

export function buildDutyBriefInventory(facts: DutyBriefFacts): DutyBriefInventory {
  const visText =
    facts.limitingVisibilityM !== null ? `${facts.limitingVisibilityM} m` : "unknown visibility";

  const reasons: ApprovedClause[] = [
    {
      id: "REASON_DRIVER_UNANSWERED",
      clauseClass: "REASON",
      text: `Driver has not acknowledged the hold (${facts.limitingAreaName} ${visText}).`,
    },
    {
      id: "REASON_NOTICE_EXPIRED_OPEN",
      clauseClass: "REASON",
      text: `Original ${facts.validUntilIst} notice expired while the hold remains open.`,
    },
    {
      id: "REASON_HOLD_STILL_ACTIVE",
      clauseClass: "REASON",
      text: `Hold near ${facts.limitingAreaName} (${visText}) remains active pending later evidence.`,
    },
  ];

  const actions: ApprovedClause[] = [
    {
      id: "ACTION_SUPERVISOR_REVIEW",
      clauseClass: "ACTION",
      text: `Supervisor review needed for ${facts.coachRunLabel} before any closure.`,
    },
    {
      id: "ACTION_TAKE_OWNERSHIP",
      clauseClass: "ACTION",
      text: `Claim ownership of ${facts.coachRunLabel} and wait for a verified later recheck.`,
    },
    {
      id: "ACTION_KEEP_AT_DEPOT",
      clauseClass: "ACTION",
      text: `Keep ${facts.coachRunLabel} at the depot until local conditions are confirmed.`,
    },
  ];

  const defaultReasonId =
    facts.noticeState === "EXPIRED"
      ? "REASON_NOTICE_EXPIRED_OPEN"
      : facts.ownerState === "SUPERVISOR_DUE"
        ? "REASON_DRIVER_UNANSWERED"
        : "REASON_HOLD_STILL_ACTIVE";

  const defaultActionId =
    facts.ownerState === "SUPERVISOR_DUE"
      ? "ACTION_SUPERVISOR_REVIEW"
      : "ACTION_KEEP_AT_DEPOT";

  return {
    facts,
    reasons,
    actions,
    defaultReasonId,
    defaultActionId,
  };
}

export function buildFallbackDutyBrief(
  inventory: DutyBriefInventory,
  status: Exclude<DutyBriefStatus, "VERIFIED_SELECTION">,
  elapsedMs: number,
  detail: string,
): DutyBriefResult {
  const reason =
    inventory.reasons.find((r) => r.id === inventory.defaultReasonId) ?? inventory.reasons[0]!;
  const action =
    inventory.actions.find((a) => a.id === inventory.defaultActionId) ?? inventory.actions[0]!;

  return {
    status,
    text: `${reason.text} ${action.text}`,
    reasonClauseId: reason.id,
    actionClauseId: action.id,
    recordVersion: inventory.facts.recordVersion,
    elapsedMs,
    detail,
  };
}

/**
 * Strictly validates an LLM clause-selection payload.
 * Rejects extra prose, extra JSON keys, invented clause IDs, same-class duplicates,
 * or stale record versions. Never lets model prose override code-bound facts.
 */
export function verifyClauseSelection(
  rawModelOutput: string,
  inventory: DutyBriefInventory,
  expectedVersion: number,
  elapsedMs: number,
): DutyBriefResult {
  const trimmed = rawModelOutput.trim();
  if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) {
    return buildFallbackDutyBrief(
      inventory,
      "TEMPLATE_INVALID",
      elapsedMs,
      "Rejected non-JSON or surrounding prose in model output",
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return buildFallbackDutyBrief(
      inventory,
      "TEMPLATE_INVALID",
      elapsedMs,
      "Model output failed strict JSON parsing",
    );
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return buildFallbackDutyBrief(
      inventory,
      "TEMPLATE_INVALID",
      elapsedMs,
      "Model output must be a JSON object",
    );
  }

  const keys = Object.keys(parsed as Record<string, unknown>);
  const allowedKeys = new Set(["reasonClauseId", "actionClauseId", "recordVersion"]);
  if (keys.length !== 3 || keys.some((k) => !allowedKeys.has(k))) {
    return buildFallbackDutyBrief(
      inventory,
      "TEMPLATE_INVALID",
      elapsedMs,
      `Rejected unexpected or missing keys: ${keys.join(", ")}`,
    );
  }

  const obj = parsed as {
    reasonClauseId: unknown;
    actionClauseId: unknown;
    recordVersion: unknown;
  };

  if (obj.recordVersion !== expectedVersion) {
    return buildFallbackDutyBrief(
      inventory,
      "TEMPLATE_INVALID",
      elapsedMs,
      `Stale recordVersion (${String(obj.recordVersion)} !== ${expectedVersion})`,
    );
  }

  if (typeof obj.reasonClauseId !== "string" || typeof obj.actionClauseId !== "string") {
    return buildFallbackDutyBrief(
      inventory,
      "TEMPLATE_INVALID",
      elapsedMs,
      "Clause IDs must be strings",
    );
  }

  const reason = inventory.reasons.find((r) => r.id === obj.reasonClauseId);
  const action = inventory.actions.find((a) => a.id === obj.actionClauseId);
  if (!reason || !action) {
    return buildFallbackDutyBrief(
      inventory,
      "TEMPLATE_INVALID",
      elapsedMs,
      "Rejected invented or wrong-class clause ID",
    );
  }

  return {
    status: "VERIFIED_SELECTION",
    text: `${reason.text} ${action.text}`,
    reasonClauseId: reason.id,
    actionClauseId: action.id,
    recordVersion: expectedVersion,
    elapsedMs,
    detail: "Verified strict (reason, action) pair bound to code facts",
  };
}
