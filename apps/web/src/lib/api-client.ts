import {
  acknowledgeRehearsalDriver,
  ApiErrorSchema,
  CandidateReviewWindowSchema,
  CorridorAssessmentSchema,
  CreateDrillRequestSchema,
  DrillActionRequestSchema,
  DrillRunSchema,
  NormalizedCorridorSliceSchema,
  PolicyDecisionSchema,
  advanceRehearsalClock,
  buildBilingualNotice,
  buildDutyBriefInventory,
  buildFallbackDutyBrief,
  buildOpenMeteoLiveUrl,
  computeLiveValidity,
  createBrowserRehearsalRun,
  evaluateArchiveHindsight,
  evaluateCorridorGate,
  evaluateCandidateReviewWindow,
  loadBundledDec15Fixture,
  loadRehearsalRecheckPacket,
  normalizeArchiveSlice,
  normalizeLiveResponse,
  resolveRehearsalDrill,
  RULES_V1,
  takeRehearsalSupervisorReview,
  tryEarlyCloseRehearsal,
  verifyClauseSelection,
  type ArchiveHindsightBundle,
  type BilingualNotice,
  type CandidateReviewWindow,
  type CorridorAssessment,
  type DrillRun,
  type DutyBriefResult,
  type FixtureMetadata,
  type LiveValidityWindow,
  type NormalizedCorridorSlice,
  type PolicyDecision,
} from "@kohraguard/core";

export interface HistoricalCorridorPayload {
  environment: "LOCAL_PREVIEW" | "AWS_SANDBOX";
  slice: NormalizedCorridorSlice;
  assessment: CorridorAssessment;
  notice: BilingualNotice;
  hindsight: ArchiveHindsightBundle;
  fixtureMeta: FixtureMetadata;
}

export interface LiveCorridorPayload {
  serverNowMs: number;
  environment: "LOCAL_PREVIEW" | "AWS_SANDBOX";
  slice: NormalizedCorridorSlice;
  assessment: CorridorAssessment;
  notice: BilingualNotice;
  reviewWindow: CandidateReviewWindow;
  validity: LiveValidityWindow;
  fetchedAtUtcIso: string;
  latencyMs: number;
  cacheAgeMs?: number;
}

export function getHistoricalPreview(): HistoricalCorridorPayload {
  const { raw, meta } = loadBundledDec15Fixture();
  const slice = normalizeArchiveSlice(
    raw,
    RULES_V1.historicalScenario.weatherSliceGmtKey,
    meta.retrievedAtUtc,
    "ARCHIVED_MODEL",
  );
  const assessment = evaluateCorridorGate(slice, { hasUnresolvedHold: false });
  const notice = buildBilingualNotice({
    coachRunLabel: RULES_V1.coachRunLabel,
    assessment,
    scenarioDateLabel: RULES_V1.historicalScenario.scenarioDateLabel,
    validUntilTimeLabel: RULES_V1.historicalScenario.validUntilTimeLabel,
    isDrill: true,
  });
  const hindsight = evaluateArchiveHindsight(raw, meta.retrievedAtUtc);

  return {
    environment: "LOCAL_PREVIEW",
    slice,
    assessment,
    notice,
    hindsight,
    fixtureMeta: meta,
  };
}

export async function fetchLiveCorridor(aws: boolean): Promise<LiveCorridorPayload> {
  if (aws) {
    const data = await request<LiveCorridorPayload>("/v1/corridor?mode=live");
    checkCorridor(data, "LIVE_MODEL");
    CandidateReviewWindowSchema.parse(data.reviewWindow);
    if (
      !Number.isFinite(data.validity?.validUntilEpochMs) ||
      !Number.isFinite(Date.parse(data.fetchedAtUtcIso))
    ) {
      throw new Error("Missing live model validity window.");
    }
    return data;
  }
  const started = performance.now();
  const fetchedAtUtcIso = new Date().toISOString();

  const res = await fetch(buildOpenMeteoLiveUrl(), { signal: AbortSignal.timeout(6500) });
  if (!res.ok) {
    throw new Error(`Open-Meteo returned HTTP ${res.status}`);
  }
  const raw = await res.json();
  const nowUtcIso = new Date().toISOString();
  const latencyMs = Math.round(performance.now() - started);
  const live = normalizeLiveResponse(raw, fetchedAtUtcIso, nowUtcIso);
  const assessment = evaluateCorridorGate(live.currentSlice, { hasUnresolvedHold: false });
  const validity = computeLiveValidity(
    Date.parse(fetchedAtUtcIso),
    live.currentSlice.sliceEpochMs,
    Date.parse(nowUtcIso),
  );
  const reviewWindow = evaluateCandidateReviewWindow(nowUtcIso, live.currentSlice.valid, live.hourlySlices);
  const notice = buildBilingualNotice({
    coachRunLabel: RULES_V1.coachRunLabel,
    assessment,
    scenarioDateLabel: live.currentSlice.sliceIstDateLabel,
    validUntilTimeLabel: validity.validUntilIstLabel,
    isDrill: false,
  });

  return {
    environment: "LOCAL_PREVIEW",
    slice: live.currentSlice,
    assessment,
    notice,
    reviewWindow,
    validity,
    fetchedAtUtcIso,
    latencyMs,
    serverNowMs: Date.parse(nowUtcIso),
  };
}

export function startBrowserDrill(nowMs: number): DrillRun {
  return createBrowserRehearsalRun(nowMs, randomHex(6));
}

export function syncDrillClock(run: DrillRun, nowMs: number): DrillRun {
  return advanceRehearsalClock(run, nowMs);
}

export function runTryEarlyClose(
  run: DrillRun | null,
  nowMs: number,
): { run: DrillRun | null; decision: PolicyDecision } {
  return tryEarlyCloseRehearsal(run, nowMs);
}

export function runDriverAck(run: DrillRun, nowMs: number) {
  return acknowledgeRehearsalDriver(run, nowMs);
}

export function runSupervisorTakeReview(run: DrillRun, nowMs: number) {
  return takeRehearsalSupervisorReview(run, nowMs);
}

export function runLoadRecheckPacket(run: DrillRun, nowMs: number): DrillRun {
  return loadRehearsalRecheckPacket(run, nowMs);
}

export function runResolveDrill(run: DrillRun, nowMs: number, localConfirmationChecked: boolean) {
  return resolveRehearsalDrill(run, nowMs, localConfirmationChecked);
}

export function runBoundedDutyBriefPreview(
  run: DrillRun,
  mode: "VERIFIED" | "SSM_DISABLED" | "MALFORMED_FALLBACK",
): DutyBriefResult {
  const inventory = buildDutyBriefInventory({
    coachRunLabel: run.coachRunLabel,
    limitingAreaName: "Mathura",
    limitingVisibilityM: 80,
    ownerState: run.ownerState,
    noticeState: run.noticeState,
    recordVersion: run.version,
    validUntilIst: "05:30 IST",
  });

  if (mode === "SSM_DISABLED") {
    return buildFallbackDutyBrief(inventory, "TEMPLATE_DISABLED", 2, "Local simulation with AI disabled.");
  }
  if (mode === "MALFORMED_FALLBACK") {
    return verifyClauseSelection(
      '{"reasonClauseId":"INVENTED_CLEAR_ROAD","actionClauseId":"ACTION_SUPERVISOR_REVIEW","recordVersion":999,"extra":"prose"}',
      inventory,
      run.version,
      384,
    );
  }
  return verifyClauseSelection(
    JSON.stringify({
      reasonClauseId: inventory.defaultReasonId,
      actionClauseId: inventory.defaultActionId,
      recordVersion: run.version,
    }),
    inventory,
    run.version,
    412,
  );
}

export type BoardRoute =
  | { view: "public" | "dispatch" | "supervisor" }
  | { view: "receipt"; receiptId: string };

const validId = /^[st][A-Za-z0-9_-]{22}$/;

export function boardRoute(url: URL): BoardRoute {
  if (url.hash.startsWith("#/receipt")) {
    return {
      view: "receipt",
      receiptId: url.hash.startsWith("#/receipt/") ? url.hash.slice("#/receipt/".length) : "",
    };
  }
  if (url.origin === "http://127.0.0.1:4785") {
    if (url.pathname === "/dispatch") return { view: "dispatch" };
    if (url.pathname === "/supervisor") return { view: "supervisor" };
  }
  return { view: "public" };
}

export interface Snapshot {
  run: DrillRun | null;
  serverNowMs: number;
  armed?: boolean;
  stalled?: boolean;
  decision?: PolicyDecision;
}
export type DrillAction = ReturnType<typeof DrillActionRequestSchema.parse>["action"];
export type WorkflowEntry = { type: string; state?: string; timestampUtc: string };

export class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly decision?: PolicyDecision,
  ) {
    super(message);
  }
}

async function request<T>(path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
  const response = await fetch(path, {
    mode: "same-origin",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
    ...(body === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json", ...headers },
          body: JSON.stringify(body),
        }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = ApiErrorSchema.safeParse(data);
    const policy = PolicyDecisionSchema.safeParse(data?.decision);
    throw new RequestError(
      error.success ? error.data.message : `Request failed (HTTP ${response.status}).`,
      response.status,
      policy.success && policy.data.source === "AVP" ? policy.data : undefined,
    );
  }
  if (!data || typeof data !== "object") throw new Error("Service unavailable.");
  return data;
}

function checkCorridor(
  data: (LiveCorridorPayload | HistoricalCorridorPayload) & { serverNowMs: number },
  provenance: "LIVE_MODEL" | "ARCHIVED_MODEL",
) {
  if (
    data.environment !== "AWS_SANDBOX" ||
    !Number.isFinite(data.serverNowMs) ||
    !data.notice?.bindings ||
    !data.notice?.hi?.voiceScript ||
    !data.notice?.en?.voiceScript
  ) {
    throw new Error("Missing corridor data.");
  }
  const slices =
    "hindsight" in data
      ? [data, data.hindsight.midMorning0930, data.hindsight.recoveryPair.secondSlice]
      : [data];
  for (const item of slices) {
    const slice = NormalizedCorridorSliceSchema.parse(item.slice);
    const assessment = CorridorAssessmentSchema.parse(item.assessment);
    if (
      slice.areas.length !== 4 ||
      slice.provenance !== provenance ||
      assessment.provenance !== provenance ||
      assessment.sliceUtcIso !== slice.sliceUtcIso
    ) {
      throw new Error("Inconsistent corridor readings.");
    }
  }
}

export async function fetchHistoricalCorridor() {
  const data = await request<HistoricalCorridorPayload & { serverNowMs: number }>(
    "/v1/corridor?mode=historical",
  );
  checkCorridor(data, "ARCHIVED_MODEL");
  if (!data.hindsight || data.fixtureMeta?.sha256 !== loadBundledDec15Fixture().meta.sha256) {
    throw new Error("Archive version mismatch.");
  }
  return data;
}

export function isNewerSnapshot(prev: Snapshot | null, next: Snapshot): boolean {
  if (!prev) return true;
  if (prev.run && next.run && prev.run.runId === next.run.runId) {
    if (next.run.version !== prev.run.version) return next.run.version > prev.run.version;
  }
  return next.serverNowMs >= prev.serverNowMs;
}

function randomHex(bytes: number) {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

// A single page owns the proof. Neither the proof nor the desk nonce belongs in a receipt URL.
export function createDrillClient(route: BoardRoute) {
  const desk = route.view === "dispatch" || route.view === "supervisor";
  let proof: string | undefined;
  let operationId: string | undefined;
  let session: { nonce: string; publicOrigin: string } | undefined;

  async function deskCommand<T>(body: object): Promise<T> {
    if (!desk) throw new Error("Operator view required.");
    session ??= await request("/desk/session");
    if (!session?.nonce || !session.publicOrigin?.startsWith("https://")) {
      throw new Error("Unable to connect to the private operator desk (local IAM bridge to Mumbai Lambda).");
    }
    try {
      return await request("/desk", body, { "x-kg-desk": session.nonce });
    } catch (error) {
      if (error instanceof RequestError && error.status === 403) session = undefined;
      throw error;
    }
  }

  async function write(path: string, body: object): Promise<Snapshot> {
    if (route.view !== "public") throw new Error("This receipt is read-only.");
    proof ??= randomHex(32);
    return request(path, body, { "x-kg-session": proof });
  }

  function check(data: Snapshot, expectedId?: string) {
    const run = DrillRunSchema.nullable().parse(data.run);
    const decision = PolicyDecisionSchema.optional().parse(data.decision);
    if (
      !Number.isFinite(data.serverNowMs) ||
      (expectedId && run?.runId !== expectedId) ||
      (decision && decision.source !== "AVP") ||
      (run &&
        (!validId.test(run.runId) ||
          run.environment === "LOCAL_PREVIEW" ||
          (run.lastPolicyDecision && run.lastPolicyDecision.source !== "AVP") ||
          (desk && (run.mode !== "TEAM_PHONE" || run.environment !== "AWS_TEAM_DRILL")) ||
          (route.view === "public" && (run.mode !== "BROWSER_SANDBOX" || run.environment !== "AWS_SANDBOX"))))
    ) {
      throw new Error("Unexpected receipt. Refresh to check the current state.");
    }
    return { run, decision, serverNowMs: data.serverNowMs, armed: data.armed, stalled: data.stalled };
  }

  return {
    receiptUrl(id: string) {
      const origin = desk ? session?.publicOrigin : window.location.origin;
      return origin && validId.test(id) ? `${origin}/#/receipt/${id}` : undefined;
    },
    async status(runId?: string) {
      const id = route.view === "receipt" ? route.receiptId : runId;
      if (desk) {
        return check(await deskCommand({ command: "status", runId: id }), id);
      }
      if (!id || !validId.test(id)) throw new RequestError("Invalid receipt link.", 404);
      return check(await request(`/v1/receipts/${id}`), id);
    },
    async start() {
      if (route.view !== "public" && route.view !== "dispatch") throw new Error("Dispatch required.");
      // Only a new explicit click can retry an ambiguous start, with the same operation ID.
      operationId ??= randomHex(16);
      const data = desk
        ? await deskCommand<Snapshot>({ command: "start", operationId })
        : await write(
            "/v1/drills",
            CreateDrillRequestSchema.parse({ scenarioId: "dec15-2025-0515", operationId }),
          );
      const result = check(data);
      if (!result.run) throw new Error("Missing drill receipt.");
      operationId = undefined;
      return result;
    },
    async tryClose(runId?: string) {
      const data = desk
        ? await deskCommand<Snapshot>({ command: "tryClose", runId })
        : await write("/v1/try-close", { runId });
      return check(data, runId);
    },
    async act(run: DrillRun, action: DrillAction, localConfirmationChecked = false) {
      if (
        route.view === "dispatch" ||
        (desk && action === "ACKNOWLEDGE") ||
        desk !== (run.mode === "TEAM_PHONE") ||
        !validId.test(run.runId)
      ) {
        throw new Error("Action unavailable in this view.");
      }
      const body = DrillActionRequestSchema.parse({
        action,
        expectedVersion: run.version,
        ...(action === "RESOLVE" && {
          recheckPacketId: run.recheckPacket?.packetId,
          localConfirmationChecked,
        }),
      });
      const data = desk
        ? await deskCommand<Snapshot>({ command: "act", runId: run.runId, ...body })
        : await write(`/v1/drills/${run.runId}/actions`, body);
      return check(data, run.runId);
    },
    async brief(runId: string) {
      if (route.view !== "supervisor") throw new Error("Supervisor required.");
      return (await deskCommand<{ brief: DutyBriefResult }>({ command: "brief", runId })).brief;
    },
    async history(runId: string) {
      const { history } = await deskCommand<{ history: WorkflowEntry[] }>({ command: "history", runId });
      return history.map(({ type, state, timestampUtc }) => ({ type, state, timestampUtc }));
    },
  };
}
