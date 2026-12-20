import { CORRIDOR_ANCHORS, RULES_V1 } from "./corridor.js";
import { formatIstTime, getIstParts } from "./clock.js";
import { normalizeArchiveSlice } from "./weather.js";
import type {
  AreaEvaluation,
  CandidateReviewWindow,
  CorridorAssessment,
  GateDecision,
  NormalizedAreaSample,
  NormalizedCorridorSlice,
  ReasonCode,
} from "./contracts.js";

function isWithinMorningMoistureBand(epochMs: number): boolean {
  const { minutesSinceMidnight } = getIstParts(epochMs);
  return (
    minutesSinceMidnight >= RULES_V1.moistureBandStartIstMinutes &&
    minutesSinceMidnight < RULES_V1.moistureBandEndIstMinutes
  );
}

function areaHasMoistureCaution(area: NormalizedAreaSample, sliceEpochMs: number): boolean {
  if (area.status !== "OK") return false;
  if (area.visibilityM === null || area.visibilityM < RULES_V1.lowVisibilityMaxExclusiveM) {
    return false;
  }
  if (!isWithinMorningMoistureBand(sliceEpochMs)) return false;
  if (
    area.spreadTenthsC === null ||
    area.relativeHumidityPct === null ||
    area.windSpeedMs === null
  ) {
    return false;
  }
  return (
    area.spreadTenthsC <= RULES_V1.moistureMaxSpreadTenthsC &&
    area.relativeHumidityPct >= RULES_V1.moistureMinRhPercent &&
    area.windSpeedMs <= RULES_V1.moistureMaxWindMs
  );
}

export function formatVisibilityShort(meters: number | null): string {
  if (meters === null) return "Unknown";
  if (meters >= 1000) {
    const km = meters / 1000;
    return `${km.toFixed(1)} km`;
  }
  return `${Math.round(meters)} m`;
}

export interface GateOptions {
  hasUnresolvedHold?: boolean;
}

export function evaluateCorridorGate(
  slice: NormalizedCorridorSlice,
  options: GateOptions = {},
): CorridorAssessment {
  const hasUnresolvedHold = options.hasUnresolvedHold === true;

  const areaEvaluations: AreaEvaluation[] = slice.areas.map((area) => {
    const reasons: ReasonCode[] = [];
    let moistureCaution = false;

    if (area.status === "MISSING") {
      reasons.push("COVERAGE_INCOMPLETE");
    } else if (area.status === "STALE") {
      reasons.push("COVERAGE_STALE");
    } else if (area.status === "INCONSISTENT") {
      reasons.push("COVERAGE_INCONSISTENT");
    } else if (area.visibilityM !== null) {
      if (area.visibilityM < RULES_V1.veryLowVisibilityMaxExclusiveM) {
        reasons.push("VERY_LOW_VISIBILITY");
      } else if (area.visibilityM < RULES_V1.lowVisibilityMaxExclusiveM) {
        reasons.push("LOW_VISIBILITY");
      } else if (areaHasMoistureCaution(area, slice.sliceEpochMs)) {
        moistureCaution = true;
        reasons.push("SIGNALS_DISAGREE_MOISTURE_LIGHT_WIND");
      }
    }

    return {
      areaId: area.areaId,
      areaName: area.areaName,
      status: area.status,
      visibilityM: area.visibilityM,
      passedScreen: reasons.length === 0,
      reasons,
      moistureCaution,
    };
  });

  const validAreas = slice.areas.filter(
    (a): a is NormalizedAreaSample & { visibilityM: number } =>
      a.status === "OK" && a.visibilityM !== null,
  );
  const lowVisAreas = validAreas.filter(
    (a) => a.visibilityM < RULES_V1.lowVisibilityMaxExclusiveM,
  );
  const veryLowVisAreas = validAreas.filter(
    (a) => a.visibilityM < RULES_V1.veryLowVisibilityMaxExclusiveM,
  );
  const coverageGapAreas = slice.areas.filter((a) => a.status !== "OK");
  const moistureCautionAreas = areaEvaluations.filter((a) => a.moistureCaution);

  // Collect all unique reasons in priority order
  const reasonSet = new Set<ReasonCode>();
  if (veryLowVisAreas.length > 0) reasonSet.add("VERY_LOW_VISIBILITY");
  if (lowVisAreas.some((a) => a.visibilityM >= RULES_V1.veryLowVisibilityMaxExclusiveM)) {
    reasonSet.add("LOW_VISIBILITY");
  }
  for (const a of coverageGapAreas) {
    if (a.status === "MISSING") reasonSet.add("COVERAGE_INCOMPLETE");
    if (a.status === "STALE") reasonSet.add("COVERAGE_STALE");
    if (a.status === "INCONSISTENT") reasonSet.add("COVERAGE_INCONSISTENT");
  }
  if (moistureCautionAreas.length > 0) {
    reasonSet.add("SIGNALS_DISAGREE_MOISTURE_LIGHT_WIND");
  }

  let primaryReason: ReasonCode;
  let decision: GateDecision;

  if (veryLowVisAreas.length > 0) {
    primaryReason = "VERY_LOW_VISIBILITY";
    decision = "HOLD";
  } else if (lowVisAreas.length > 0) {
    primaryReason = "LOW_VISIBILITY";
    decision = "HOLD";
  } else if (coverageGapAreas.length > 0) {
    const firstGap = coverageGapAreas[0]!;
    primaryReason =
      firstGap.status === "STALE"
        ? "COVERAGE_STALE"
        : firstGap.status === "INCONSISTENT"
          ? "COVERAGE_INCONSISTENT"
          : "COVERAGE_INCOMPLETE";
    decision = "HOLD";
  } else if (moistureCautionAreas.length > 0) {
    primaryReason = "SIGNALS_DISAGREE_MOISTURE_LIGHT_WIND";
    decision = "HOLD";
  } else {
    primaryReason = "ALL_AREAS_PASS";
    reasonSet.add("ALL_AREAS_PASS");
    decision = hasUnresolvedHold ? "HOLD" : "CHECK_LOCALLY";
  }

  // Limiting area selection per DECISION.md:
  // Among valid low-visibility places choose minimum visibility, then route order.
  // With no low reading, name first missing/stale/inconsistent point or first caution, else lowest valid visibility.
  let limitingArea: NormalizedAreaSample = slice.areas[0]!;
  if (lowVisAreas.length > 0) {
    limitingArea = lowVisAreas.reduce((worst, cur) =>
      cur.visibilityM < worst.visibilityM ? cur : worst,
    );
  } else if (coverageGapAreas.length > 0) {
    limitingArea = coverageGapAreas[0]!;
  } else if (moistureCautionAreas.length > 0) {
    const firstCautionId = moistureCautionAreas[0]!.areaId;
    limitingArea = slice.areas.find((a) => a.areaId === firstCautionId) ?? slice.areas[0]!;
  } else if (validAreas.length > 0) {
    limitingArea = validAreas.reduce((worst, cur) =>
      cur.visibilityM < worst.visibilityM ? cur : worst,
    );
  }

  // Mean visibility only when all 4 areas have valid readings
  const meanVisibilityM =
    validAreas.length === CORRIDOR_ANCHORS.length
      ? Math.round(
          validAreas.reduce((acc, a) => acc + a.visibilityM, 0) / CORRIDOR_ANCHORS.length,
        )
      : null;

  const depotEval = areaEvaluations.find((a) => a.areaId === "greater-noida");
  const depotPassedScreen = depotEval?.passedScreen ?? false;
  const limitingAnchor = CORRIDOR_ANCHORS.find((a) => a.id === limitingArea.areaId)!;
  const missingAreas = coverageGapAreas.map((a) => a.areaName);

  let summaryEn: string;
  let summaryHi: string;
  if (decision === "CHECK_LOCALLY") {
    summaryEn = `Lowest modeled visibility is ${formatVisibilityShort(limitingArea.visibilityM)} near ${limitingArea.areaName}. Continue normal local dispatch checks.`;
    summaryHi = `${limitingAnchor.nameHi} के पास न्यूनतम अनुमानित दृश्यता ${formatVisibilityShort(limitingArea.visibilityM)} है। सामान्य स्थानीय जाँच जारी रखें।`;
  } else if (primaryReason === "VERY_LOW_VISIBILITY" || primaryReason === "LOW_VISIBILITY") {
    summaryEn = `Low modeled visibility (${formatVisibilityShort(limitingArea.visibilityM)} near ${limitingArea.areaName}). Keep the coach at the depot.`;
    summaryHi = `${limitingAnchor.nameHi} के पास कम अनुमानित दृश्यता (${formatVisibilityShort(limitingArea.visibilityM)})। बस को डिपो पर ही रोक कर रखें।`;
  } else if (
    primaryReason === "COVERAGE_INCOMPLETE" ||
    primaryReason === "COVERAGE_STALE" ||
    primaryReason === "COVERAGE_INCONSISTENT"
  ) {
    summaryEn = `Coverage gap at ${missingAreas.join(", ")}. Verify local conditions before dispatch.`;
    summaryHi = `${missingAreas.join(", ")} का डेटा अधूरा या पुराना है। रवानगी से पहले स्थानीय स्थिति की जाँच करें।`;
  } else if (primaryReason === "SIGNALS_DISAGREE_MOISTURE_LIGHT_WIND") {
    summaryEn = `Signals disagree near ${limitingArea.areaName}: high moisture and light wind warrant a local check despite ${formatVisibilityShort(limitingArea.visibilityM)} visibility estimate.`;
    summaryHi = `${limitingAnchor.nameHi} के पास संकेत मेल नहीं खाते: अधिक नमी और हल्की हवा के कारण स्थानीय जाँच आवश्यक है।`;
  } else {
    summaryEn = `Prior hold remains unresolved. Complete explicit supervisor review before closing.`;
    summaryHi = `पिछला होल्ड अभी खुला है। बंद करने से पहले सुपरवाइज़र की समीक्षा आवश्यक है।`;
  }

  return {
    ruleVersion: RULES_V1.ruleVersion,
    corridorId: RULES_V1.corridorId,
    coachRunLabel: RULES_V1.coachRunLabel,
    provenance: slice.provenance,
    sliceUtcIso: slice.sliceUtcIso,
    sliceIstDateLabel: slice.sliceIstDateLabel,
    sliceIstTimeLabel: slice.sliceIstTimeLabel,
    decision,
    primaryReason,
    allReasons: Array.from(reasonSet),
    supervisorUrgent: veryLowVisAreas.length > 0,
    requiresExplicitReview: hasUnresolvedHold,
    limitingAreaId: limitingArea.areaId,
    limitingAreaName: limitingArea.areaName,
    limitingVisibilityM: limitingArea.visibilityM,
    meanVisibilityM,
    depotPassedScreen,
    missingAreas,
    areaEvaluations,
    summaryEn,
    summaryHi,
  };
}

function slicePassesRecoveryThreshold(slice: NormalizedCorridorSlice): boolean {
  if (!slice.valid || slice.areas.length !== CORRIDOR_ANCHORS.length) return false;
  for (const area of slice.areas) {
    if (area.status !== "OK" || area.visibilityM === null) return false;
    if (area.visibilityM < RULES_V1.reviewWindowMinVisibilityM) return false;
    if (areaHasMoistureCaution(area, slice.sliceEpochMs)) return false;
  }
  return true;
}

export function evaluateCandidateReviewWindow(
  nowUtcIso: string,
  currentDataFreshAndComplete: boolean,
  hourlySlices: NormalizedCorridorSlice[],
): CandidateReviewWindow {
  const nowMs = Date.parse(nowUtcIso);
  const futureSlices = hourlySlices
    .filter((s) => s.sliceEpochMs > nowMs)
    .sort((a, b) => a.sliceEpochMs - b.sliceEpochMs)
    .slice(0, RULES_V1.reviewWindowLookaheadHours);

  const horizonSlice = futureSlices[futureSlices.length - 1];
  const coverageHorizonIst = horizonSlice ? formatIstTime(horizonSlice.sliceEpochMs) : null;

  if (!currentDataFreshAndComplete) {
    return {
      qualified: false,
      startUtcIso: null,
      secondUtcIso: null,
      startIstLabel: null,
      secondIstLabel: null,
      coverageHorizonIst,
      reason: "Current corridor coverage is stale or incomplete; cannot project a review window.",
      summary: "No sustained window in available forecast",
    };
  }

  for (let i = 0; i < futureSlices.length - 1; i++) {
    const first = futureSlices[i]!;
    const second = futureSlices[i + 1]!;
    const gapSec = (second.sliceEpochMs - first.sliceEpochMs) / 1000;
    if (gapSec !== RULES_V1.reviewWindowStepSeconds) continue;
    if (slicePassesRecoveryThreshold(first) && slicePassesRecoveryThreshold(second)) {
      const startIstLabel = formatIstTime(first.sliceEpochMs);
      const secondIstLabel = formatIstTime(second.sliceEpochMs);
      const t1 = startIstLabel.replace(" IST", "");
      const t2 = secondIstLabel.replace(" IST", "");
      return {
        qualified: true,
        startUtcIso: first.sliceUtcIso,
        secondUtcIso: second.sliceUtcIso,
        startIstLabel,
        secondIstLabel,
        coverageHorizonIst,
        reason: "First consecutive 2-hour pair >= 2,000 m across all 4 areas without moisture caution.",
        summary: `Recheck around ${startIstLabel} · model improves at ${t1} and ${t2}`,
      };
    }
  }

  return {
    qualified: false,
    startUtcIso: null,
    secondUtcIso: null,
    startIstLabel: null,
    secondIstLabel: null,
    coverageHorizonIst,
    reason: "No consecutive 2-hour pair meets >= 2,000 m across all four areas in the next 8 hours.",
    summary: "No sustained window in available forecast",
  };
}

export interface ArchiveHindsightBundle {
  label: "ARCHIVE_HINDSIGHT";
  midMorning0930: {
    sliceIstLabel: string;
    slice: NormalizedCorridorSlice;
    assessment: CorridorAssessment;
  };
  recoveryPair: {
    qualifiedAtSecondSlice: boolean;
    firstSlice: {
      sliceIstLabel: string;
      slice: NormalizedCorridorSlice;
      assessment: CorridorAssessment;
    };
    secondSlice: {
      sliceIstLabel: string;
      slice: NormalizedCorridorSlice;
      assessment: CorridorAssessment;
    };
  };
}

export function evaluateArchiveHindsight(
  rawArchivePayload: unknown,
  retrievedAtUtcIso: string,
): ArchiveHindsightBundle {
  const s0930 = normalizeArchiveSlice(
    rawArchivePayload,
    RULES_V1.historicalScenario.hindsight0930GmtKey,
    retrievedAtUtcIso,
    "ARCHIVED_MODEL",
  );
  const s1130 = normalizeArchiveSlice(
    rawArchivePayload,
    RULES_V1.historicalScenario.hindsight1130GmtKey,
    retrievedAtUtcIso,
    "ARCHIVED_MODEL",
  );
  const s1230 = normalizeArchiveSlice(
    rawArchivePayload,
    RULES_V1.historicalScenario.hindsight1230GmtKey,
    retrievedAtUtcIso,
    "ARCHIVED_MODEL",
  );

  const gapSec = (s1230.sliceEpochMs - s1130.sliceEpochMs) / 1000;
  const qualifiedAtSecondSlice =
    gapSec === RULES_V1.reviewWindowStepSeconds &&
    slicePassesRecoveryThreshold(s1130) &&
    slicePassesRecoveryThreshold(s1230);

  return {
    label: "ARCHIVE_HINDSIGHT",
    midMorning0930: {
      sliceIstLabel: s0930.sliceIstTimeLabel,
      slice: s0930,
      assessment: evaluateCorridorGate(s0930, { hasUnresolvedHold: false }),
    },
    recoveryPair: {
      qualifiedAtSecondSlice,
      firstSlice: {
        sliceIstLabel: s1130.sliceIstTimeLabel,
        slice: s1130,
        assessment: evaluateCorridorGate(s1130, { hasUnresolvedHold: false }),
      },
      secondSlice: {
        sliceIstLabel: s1230.sliceIstTimeLabel,
        slice: s1230,
        assessment: evaluateCorridorGate(s1230, { hasUnresolvedHold: false }),
      },
    },
  };
}
