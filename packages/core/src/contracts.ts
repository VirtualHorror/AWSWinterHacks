import { z } from "zod";

export const AreaIdSchema = z.enum(["greater-noida", "jewar", "mathura", "agra"]);
export const ProvenanceModeSchema = z.enum([
  "LIVE_MODEL",
  "ARCHIVED_MODEL",
  "SIMULATED_DRILL",
  "TEST_FIXTURE",
]);
export const GateDecisionSchema = z.enum(["HOLD", "CHECK_LOCALLY"]);
export const ReasonCodeSchema = z.enum([
  "VERY_LOW_VISIBILITY",
  "LOW_VISIBILITY",
  "COVERAGE_INCOMPLETE",
  "COVERAGE_STALE",
  "COVERAGE_INCONSISTENT",
  "SIGNALS_DISAGREE_MOISTURE_LIGHT_WIND",
  "ALL_AREAS_PASS",
]);

export const AreaSampleStatusSchema = z.enum(["OK", "MISSING", "STALE", "INCONSISTENT"]);

// Orthogonal state-machine fields (no generic "success" field)
export const NoticeStateSchema = z.enum(["PREVIEW", "ACTIVE", "EXPIRED", "SUPERSEDED"]);
export const DeliveryStateSchema = z.enum([
  "PENDING",
  "ACCEPTED",
  "UNCERTAIN",
  "FAILED",
  "BROWSER_ONLY",
]);
export const OwnerStateSchema = z.enum([
  "AWAITING_DRIVER",
  "DRIVER_ACKNOWLEDGED",
  "SUPERVISOR_DUE",
  "SUPERVISOR_CLAIMED",
]);
export const CaseStateSchema = z.enum(["OPEN", "NEEDS_REVIEW", "DRILL_RESOLVED"]);

export const ExecutionEnvironmentSchema = z.enum([
  "LOCAL_PREVIEW",
  "AWS_SANDBOX",
  "AWS_TEAM_DRILL",
]);

export const PolicyVerdictSchema = z.enum(["ALLOW", "DENY", "UNAVAILABLE"]);
export const PolicyDecisionSchema = z.object({
  action: z.enum([
    "IssueHold",
    "SendPhone",
    "Acknowledge",
    "Escalate",
    "TakeReview",
    "ResolveDrill",
  ]),
  verdict: PolicyVerdictSchema,
  determiningPolicyIds: z.array(z.string()),
  determiningAliases: z.array(z.string()),
  plainReason: z.string(),
  evaluationErrors: z.array(z.string()),
  source: z.enum(["AVP", "CEDAR_WASM_LOCAL_PREVIEW"]),
  evaluatedAtUtc: z.string(),
  latencyMs: z.number().nonnegative(),
});

export const NormalizedAreaSampleSchema = z.object({
  areaId: AreaIdSchema,
  areaName: z.string(),
  status: AreaSampleStatusSchema,
  requestedLat: z.number(),
  requestedLon: z.number(),
  returnedLat: z.number().nullable(),
  returnedLon: z.number().nullable(),
  offsetKm: z.number().nullable(),
  visibilityM: z.number().nullable(),
  temperatureC: z.number().nullable(),
  dewPointC: z.number().nullable(),
  temperatureTenthsC: z.number().int().nullable(),
  dewPointTenthsC: z.number().int().nullable(),
  spreadTenthsC: z.number().int().nullable(),
  windSpeedMs: z.number().nullable(),
  relativeHumidityPct: z.number().nullable(),
  notes: z.array(z.string()),
  issues: z.array(z.string()),
});

export const NormalizedCorridorSliceSchema = z.object({
  provenance: ProvenanceModeSchema,
  sliceUtcIso: z.string(),
  sliceEpochMs: z.number(),
  sliceIstDateLabel: z.string(),
  sliceIstTimeLabel: z.string(),
  retrievedAtUtcIso: z.string(),
  valid: z.boolean(),
  globalIssues: z.array(z.string()),
  areas: z.array(NormalizedAreaSampleSchema),
});

export const AreaEvaluationSchema = z.object({
  areaId: AreaIdSchema,
  areaName: z.string(),
  status: AreaSampleStatusSchema,
  visibilityM: z.number().nullable(),
  passedScreen: z.boolean(),
  reasons: z.array(ReasonCodeSchema),
  moistureCaution: z.boolean(),
});

export const CorridorAssessmentSchema = z.object({
  ruleVersion: z.string(),
  corridorId: z.string(),
  coachRunLabel: z.string(),
  provenance: ProvenanceModeSchema,
  sliceUtcIso: z.string(),
  sliceIstDateLabel: z.string(),
  sliceIstTimeLabel: z.string(),
  decision: GateDecisionSchema,
  primaryReason: ReasonCodeSchema,
  allReasons: z.array(ReasonCodeSchema),
  supervisorUrgent: z.boolean(),
  requiresExplicitReview: z.boolean(),
  limitingAreaId: AreaIdSchema,
  limitingAreaName: z.string(),
  limitingVisibilityM: z.number().nullable(),
  meanVisibilityM: z.number().nullable(),
  depotPassedScreen: z.boolean(),
  missingAreas: z.array(z.string()),
  areaEvaluations: z.array(AreaEvaluationSchema),
  summaryEn: z.string(),
  summaryHi: z.string(),
});

export const CandidateReviewWindowSchema = z.object({
  qualified: z.boolean(),
  startUtcIso: z.string().nullable(),
  secondUtcIso: z.string().nullable(),
  startIstLabel: z.string().nullable(),
  secondIstLabel: z.string().nullable(),
  coverageHorizonIst: z.string().nullable(),
  reason: z.string(),
  summary: z.string(),
});

export const LedgerEventSchema = z.object({
  id: z.string(),
  seq: z.number().int().nonnegative(),
  timestampUtc: z.string(),
  timestampIstLabel: z.string(),
  actor: z.string(),
  source: z.enum(["DISPATCH_DESK", "DRIVER_INBOX", "SUPERVISOR_DESK", "WORKFLOW", "POLICY", "VOICE", "AI_BRIEF"]),
  kind: z.string(),
  title: z.string(),
  detail: z.string(),
  latencyMs: z.number().nonnegative().optional(),
  policyVerdict: PolicyVerdictSchema.optional(),
  policyAlias: z.string().optional(),
});

export const RecheckPacketSchema = z.object({
  packetId: z.string(),
  runId: z.string(),
  boundVersion: z.number().int().positive(),
  loadedAtUtc: z.string(),
  expiresAtUtc: z.string(),
  firstSliceLabel: z.string(),
  secondSliceLabel: z.string(),
  minVisibilityM: z.number(),
  holdPresent: z.boolean(),
  coverageComplete: z.boolean(),
  localConfirmationChecked: z.boolean(),
});

export const DrillRunSchema = z.object({
  runId: z.string(),
  shortLabel: z.string(),
  coachRunLabel: z.string(),
  mode: z.enum(["BROWSER_SANDBOX", "TEAM_PHONE"]),
  environment: ExecutionEnvironmentSchema,
  scenarioId: z.string(),
  edition: z.number().int().positive(),
  version: z.number().int().positive(),
  serverStartEpochSec: z.number().int(),
  ackDeadlineEpochSec: z.number().int(),
  noticeEndEpochSec: z.number().int(),
  noticeState: NoticeStateSchema,
  deliveryState: DeliveryStateSchema,
  ownerState: OwnerStateSchema,
  caseState: CaseStateSchema,
  workflowOutcome: z.enum(["RUNNING", "DRIVER_ACKED", "REVIEW_OUTSTANDING", "RESOLVED", "FAULT"]).nullable(),
  driverAckedAtUtc: z.string().nullable(),
  escalatedAtUtc: z.string().nullable(),
  supervisorClaimedAtUtc: z.string().nullable(),
  resolvedAtUtc: z.string().nullable(),
  recheckPacket: RecheckPacketSchema.nullable(),
  lastPolicyDecision: PolicyDecisionSchema.nullable(),
  events: z.array(LedgerEventSchema),
});

export const CreateDrillRequestSchema = z.object({
  scenarioId: z.literal("dec15-2025-0515"),
  operationId: z.string().min(8).max(64),
});

export const DrillActionRequestSchema = z.object({
  action: z.enum(["ACKNOWLEDGE", "TAKE_REVIEW", "LOAD_RECHECK", "RESOLVE"]),
  expectedVersion: z.number().int().positive(),
  recheckPacketId: z.string().optional(),
  localConfirmationChecked: z.boolean().optional(),
});

export const ApiErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
  retrySafe: z.boolean(),
  policyAlias: z.string().optional(),
});

export type AreaIdType = z.infer<typeof AreaIdSchema>;
export type ProvenanceMode = z.infer<typeof ProvenanceModeSchema>;
export type GateDecision = z.infer<typeof GateDecisionSchema>;
export type ReasonCode = z.infer<typeof ReasonCodeSchema>;
export type AreaSampleStatus = z.infer<typeof AreaSampleStatusSchema>;
export type NoticeState = z.infer<typeof NoticeStateSchema>;
export type DeliveryState = z.infer<typeof DeliveryStateSchema>;
export type OwnerState = z.infer<typeof OwnerStateSchema>;
export type CaseState = z.infer<typeof CaseStateSchema>;
export type ExecutionEnvironment = z.infer<typeof ExecutionEnvironmentSchema>;
export type PolicyVerdict = z.infer<typeof PolicyVerdictSchema>;
export type PolicyDecision = z.infer<typeof PolicyDecisionSchema>;
export type NormalizedAreaSample = z.infer<typeof NormalizedAreaSampleSchema>;
export type NormalizedCorridorSlice = z.infer<typeof NormalizedCorridorSliceSchema>;
export type AreaEvaluation = z.infer<typeof AreaEvaluationSchema>;
export type CorridorAssessment = z.infer<typeof CorridorAssessmentSchema>;
export type CandidateReviewWindow = z.infer<typeof CandidateReviewWindowSchema>;
export type LedgerEvent = z.infer<typeof LedgerEventSchema>;
export type RecheckPacket = z.infer<typeof RecheckPacketSchema>;
export type DrillRun = z.infer<typeof DrillRunSchema>;
