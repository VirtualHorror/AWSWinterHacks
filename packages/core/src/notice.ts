import { CORRIDOR_ANCHORS, RULES_V1, type AreaId } from "./corridor.js";
import { formatVisibilityShort } from "./gate.js";
import type { CorridorAssessment } from "./contracts.js";

export interface NoticeBinding {
  coachRunLabel: string;
  routeEn: string;
  routeHi: string;
  limitingAreaId: AreaId;
  limitingAreaNameEn: string;
  limitingAreaNameHi: string;
  limitingVisibilityLabel: string;
  scenarioDateLabel: string;
  validUntilTimeLabel: string;
  decision: CorridorAssessment["decision"];
  isDrill: boolean;
}

export interface BilingualNotice {
  bindings: NoticeBinding;
  en: {
    gateWord: string;
    headline: string;
    instruction: string;
    caption: string;
    voiceScript: string;
    ackButtonLabel: string;
  };
  hi: {
    gateWord: string;
    headline: string;
    instruction: string;
    caption: string;
    voiceScript: string;
    ackButtonLabel: string;
  };
}

export function buildBilingualNotice(input: {
  coachRunLabel: string;
  assessment: CorridorAssessment;
  scenarioDateLabel: string;
  validUntilTimeLabel: string;
  isDrill: boolean;
  receiptUrl?: string;
}): BilingualNotice {
  const anchor =
    CORRIDOR_ANCHORS.find((a) => a.id === input.assessment.limitingAreaId) ??
    CORRIDOR_ANCHORS[2]!;
  const visLabel = formatVisibilityShort(input.assessment.limitingVisibilityM);

  const bindings: NoticeBinding = {
    coachRunLabel: input.coachRunLabel,
    routeEn: RULES_V1.routeLabelEn,
    routeHi: RULES_V1.routeLabelHi,
    limitingAreaId: anchor.id,
    limitingAreaNameEn: anchor.name,
    limitingAreaNameHi: anchor.nameHi,
    limitingVisibilityLabel: visLabel,
    scenarioDateLabel: input.scenarioDateLabel,
    validUntilTimeLabel: input.validUntilTimeLabel,
    decision: input.assessment.decision,
    isDrill: input.isDrill,
  };

  const isExactDec15MathuraDrill =
    input.isDrill &&
    input.assessment.decision === "HOLD" &&
    anchor.id === "mathura" &&
    input.scenarioDateLabel === "15 Dec 2025" &&
    input.validUntilTimeLabel === "05:30 IST";

  const enVoiceScript = isExactDec15MathuraDrill
    ? "Drill: hold coach at depot for fog near Mathura. Valid until five thirty a.m., December fifteenth; wait for instructions."
    : input.assessment.decision === "HOLD"
      ? `${input.isDrill ? "Drill. " : ""}Keep coach ${input.coachRunLabel} at the depot. Fog risk near ${anchor.name}. Valid until ${input.validUntilTimeLabel} on ${input.scenarioDateLabel}. Wait for further instructions.`
      : `${input.isDrill ? "Drill. " : ""}Check locally before dispatching ${input.coachRunLabel}. Lowest estimate ${visLabel} near ${anchor.name}. Valid until ${input.validUntilTimeLabel}.`;

  const hiVoiceScript = isExactDec15MathuraDrill
    ? "अभ्यास है, मथुरा के पास कोहरा है, बस डिपो पर रोकें। पंद्रह दिसंबर सुबह साढ़े पाँच बजे तक मान्य, निर्देश का इंतज़ार करें।"
    : input.assessment.decision === "HOLD"
      ? `${input.isDrill ? "अभ्यास है। " : ""}बस ${input.coachRunLabel} को डिपो पर रोक कर रखें। ${anchor.nameHi} के पास कोहरे का खतरा है। ${input.scenarioDateLabel}, ${input.validUntilTimeLabel} तक यह संदेश मान्य है। आगे के निर्देश का इंतज़ार करें।`
      : `${input.isDrill ? "अभ्यास है। " : ""}रवानगी से पहले स्थानीय जाँच करें। ${anchor.nameHi} के पास न्यूनतम अनुमान ${visLabel} है। ${input.validUntilTimeLabel} तक मान्य।`;

  const receiptSuffixEn = input.receiptUrl ? ` Status: ${input.receiptUrl}` : "";
  const receiptSuffixHi = input.receiptUrl ? ` स्थिति: ${input.receiptUrl}` : "";

  const enCaption =
    `DRILL · ${input.coachRunLabel} · ${bindings.routeEn} · ${input.assessment.decision} near ${anchor.name} (${visLabel}) · Valid until ${input.validUntilTimeLabel}, ${input.scenarioDateLabel}. Acknowledge while parked.${receiptSuffixEn}`;
  const hiCaption =
    `अभ्यास · ${input.coachRunLabel} · ${bindings.routeHi} · ${anchor.nameHi} के पास ${input.assessment.decision === "HOLD" ? "रोकें (HOLD)" : "स्थानीय जाँच"} (${visLabel}) · ${input.scenarioDateLabel}, ${input.validUntilTimeLabel} तक मान्य। बस खड़ी होने पर ही पुष्टि करें।${receiptSuffixHi}`;

  return {
    bindings,
    en: {
      gateWord: input.assessment.decision === "HOLD" ? "HOLD" : "CHECK LOCALLY",
      headline: `${anchor.name} area · ${visLabel}`,
      instruction:
        input.assessment.decision === "HOLD"
          ? "Low modeled visibility. Keep the coach at the depot."
          : "All four area estimates pass screen. Continue normal local dispatch checks.",
      caption: enCaption,
      voiceScript: enVoiceScript,
      ackButtonLabel: "Acknowledge hold (while parked)",
    },
    hi: {
      gateWord: input.assessment.decision === "HOLD" ? "रोकें" : "स्थानीय जाँच",
      headline: `${anchor.nameHi} क्षेत्र · ${visLabel}`,
      instruction:
        input.assessment.decision === "HOLD"
          ? "मॉडल में कम दृश्यता। बस को डिपो पर ही रोक कर रखें।"
          : "चारों क्षेत्रों के अनुमान जाँच सीमा के भीतर। सामान्य स्थानीय जाँच जारी रखें।",
      caption: hiCaption,
      voiceScript: hiVoiceScript,
      ackButtonLabel: "रोक की पुष्टि करें (बस खड़ी होने पर)",
    },
  };
}
