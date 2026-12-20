import rules from "./rules.json" with { type: "json" };
import type { NoticeState } from "./contracts.js";

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const MONTH_NAMES_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export interface IstParts {
  year: number;
  monthIndex: number; // 0..11
  day: number;
  hour: number;
  minute: number;
  second: number;
  minutesSinceMidnight: number;
}

export function getIstParts(epochMs: number): IstParts {
  const shifted = new Date(epochMs + IST_OFFSET_MS);
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  return {
    year: shifted.getUTCFullYear(),
    monthIndex: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
    hour,
    minute,
    second: shifted.getUTCSeconds(),
    minutesSinceMidnight: hour * 60 + minute,
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatIstDate(epochMs: number): string {
  const p = getIstParts(epochMs);
  return `${pad2(p.day)} ${MONTH_NAMES_SHORT[p.monthIndex]} ${p.year}`;
}

export function formatIstTime(epochMs: number, includeSeconds = false): string {
  const p = getIstParts(epochMs);
  if (includeSeconds) {
    return `${pad2(p.hour)}:${pad2(p.minute)}:${pad2(p.second)} IST`;
  }
  return `${pad2(p.hour)}:${pad2(p.minute)} IST`;
}

export function formatIstDateTime(epochMs: number, includeSeconds = false): string {
  return `${formatIstDate(epochMs)} · ${formatIstTime(epochMs, includeSeconds)}`;
}

export interface DrillClockSnapshot {
  serverStartEpochSec: number;
  ackDeadlineEpochSec: number;
  noticeEndEpochSec: number;
  serverNowMs: number;
  elapsedRealSec: number;
  remainingRealSec: number;
  ackRemainingRealSec: number;
  scenarioNowMs: number;
  scenarioTimeIstLabel: string;
  scenarioShortIstLabel: string;
  beforeStart: boolean;
  canAcceptDriverAck: boolean;
  escalationDue: boolean;
  isExpired: boolean;
  noticeState: NoticeState;
}

const SCENARIO_ISSUE_START_MS = Date.parse(rules.historicalScenario.issueStartUtcIso);

export function computeDrillClock(
  serverStartEpochSec: number,
  serverNowMs: number,
  options?: { superseded?: boolean },
): DrillClockSnapshot {
  const startMs = serverStartEpochSec * 1000;
  const ackDeadlineEpochSec = serverStartEpochSec + rules.drillAckDeadlineSeconds;
  const noticeEndEpochSec = serverStartEpochSec + rules.drillNoticeDurationSeconds;
  const ackDeadlineMs = ackDeadlineEpochSec * 1000;
  const noticeEndMs = noticeEndEpochSec * 1000;

  const beforeStart = serverNowMs < startMs;
  const elapsedRealSec = beforeStart
    ? 0
    : Math.floor((serverNowMs - startMs) / 1000);
  const clampedElapsed = Math.min(rules.drillNoticeDurationSeconds, Math.max(0, elapsedRealSec));
  const scenarioNowMs = SCENARIO_ISSUE_START_MS + clampedElapsed * rules.drillTimeScale * 1000;

  // Exact >= expiry cutoff!
  const isExpired = !beforeStart && serverNowMs >= noticeEndMs;
  const superseded = options?.superseded === true;

  let noticeState: NoticeState;
  if (beforeStart) {
    noticeState = "PREVIEW";
  } else if (superseded) {
    noticeState = "SUPERSEDED";
  } else if (isExpired) {
    noticeState = "EXPIRED";
  } else {
    noticeState = "ACTIVE";
  }

  // Driver ACK strictly in [T, T + 35s) while notice is ACTIVE
  const canAcceptDriverAck =
    noticeState === "ACTIVE" && serverNowMs >= startMs && serverNowMs < ackDeadlineMs;
  const escalationDue = !beforeStart && serverNowMs >= ackDeadlineMs;

  const remainingRealSec = beforeStart
    ? rules.drillNoticeDurationSeconds
    : Math.max(0, Math.ceil((noticeEndMs - serverNowMs) / 1000));
  const ackRemainingRealSec = beforeStart
    ? rules.drillAckDeadlineSeconds
    : Math.max(0, Math.ceil((ackDeadlineMs - serverNowMs) / 1000));

  return {
    serverStartEpochSec,
    ackDeadlineEpochSec,
    noticeEndEpochSec,
    serverNowMs,
    elapsedRealSec,
    remainingRealSec,
    ackRemainingRealSec,
    scenarioNowMs,
    scenarioTimeIstLabel: formatIstTime(scenarioNowMs, true),
    scenarioShortIstLabel: formatIstTime(scenarioNowMs, false),
    beforeStart,
    canAcceptDriverAck,
    escalationDue,
    isExpired,
    noticeState,
  };
}

export interface NoticeEditionRecord {
  edition: number;
  serverStartEpochSec: number;
  noticeEndEpochSec: number;
  superseded: boolean;
}

/**
 * Revising wording or language increments edition while preserving the original
 * noticeEndEpochSec so re-rendering or rewording can NEVER extend expiry.
 */
export function reviseNoticeEdition(prev: NoticeEditionRecord): NoticeEditionRecord {
  return {
    edition: prev.edition + 1,
    serverStartEpochSec: prev.serverStartEpochSec,
    noticeEndEpochSec: prev.noticeEndEpochSec,
    superseded: prev.superseded,
  };
}

export interface LiveValidityWindow {
  validUntilUtcIso: string;
  validUntilEpochMs: number;
  validUntilIstLabel: string;
  clippedToRuleBand: boolean;
  limitingFactor: "FETCH_AGE" | "SAMPLE_AGE" | "EVAL_WINDOW" | "RULE_BAND_BOUNDARY";
}

function nextIstRuleBandBoundaryMs(fromEpochMs: number): number {
  const istMs = fromEpochMs + IST_OFFSET_MS;
  const dayStartIstMs = Math.floor(istMs / 86_400_000) * 86_400_000;
  const candidatesIstMs = [
    dayStartIstMs + rules.moistureBandStartIstMinutes * 60_000, // 04:00 IST today
    dayStartIstMs + rules.moistureBandEndIstMinutes * 60_000, // 09:00 IST today
    dayStartIstMs + 86_400_000 + rules.moistureBandStartIstMinutes * 60_000, // 04:00 IST tomorrow
  ];
  for (const c of candidatesIstMs) {
    if (c > istMs) {
      return c - IST_OFFSET_MS;
    }
  }
  return dayStartIstMs + 86_400_000 + rules.moistureBandStartIstMinutes * 60_000 - IST_OFFSET_MS;
}

export function computeLiveValidity(
  fetchedAtMs: number,
  sampleUtcMs: number,
  evaluatedAtMs: number,
): LiveValidityWindow {
  const fetchEnd = fetchedAtMs + rules.liveMaxFetchAgeSeconds * 1000;
  const sampleEnd = sampleUtcMs + rules.liveMaxSampleAgeSeconds * 1000;
  const evalEnd = evaluatedAtMs + rules.liveMaxEvaluationValiditySeconds * 1000;
  const bandEnd = nextIstRuleBandBoundaryMs(evaluatedAtMs);

  let best = fetchEnd;
  let limitingFactor: LiveValidityWindow["limitingFactor"] = "FETCH_AGE";

  if (sampleEnd < best) {
    best = sampleEnd;
    limitingFactor = "SAMPLE_AGE";
  }
  if (evalEnd < best) {
    best = evalEnd;
    limitingFactor = "EVAL_WINDOW";
  }
  let clippedToRuleBand = false;
  if (bandEnd < best) {
    best = bandEnd;
    limitingFactor = "RULE_BAND_BOUNDARY";
    clippedToRuleBand = true;
  }

  return {
    validUntilUtcIso: new Date(best).toISOString(),
    validUntilEpochMs: best,
    validUntilIstLabel: formatIstTime(best, false),
    clippedToRuleBand,
    limitingFactor,
  };
}
