import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  computeDrillClock,
  formatIstTime,
  formatVisibilityShort,
  type AreaId,
  type DrillRun,
} from "@kohraguard/core";
import {
  ArrowRight,
  ArrowUpRight,
  Clock,
  Command as CommandIcon,
  Info,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Square,
} from "lucide-react";
import { boardRoute, fetchLiveCorridor, type BoardRoute, type LiveCorridorPayload } from "@/lib/api-client";
import { playCachedSample, speakBilingualPreview, type AudioPlaybackState } from "@/lib/audio";
import { useDrill } from "@/lib/use-drill";
import { TeamSend } from "@/components/TeamSend";
import { KohraGuardBrandMark, type PipelineTileState } from "@/components/koto/KotoGlyphs";
import { RouteSchematic, type HindsightStep } from "@/components/RouteSchematic";
import { DemoInboxSheet } from "@/components/DemoInboxSheet";
import { ActivityDrawer } from "@/components/ActivityDrawer";
import { CommandMenu } from "@/components/CommandMenu";
import { BackgroundBeams } from "@/components/ui/background-beams";
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { displayMessage } from "@/lib/display-copy";
import { cn } from "@/lib/utils";

const CorridorDiagram = memo(RouteSchematic);

export default function App() {
  const [route, setRoute] = useState(() => boardRoute(new URL(window.location.href)));
  useEffect(() => {
    const navigate = () => setRoute(boardRoute(new URL(window.location.href)));
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);
  return <Board key={route.view === "receipt" ? "receipt-" + route.receiptId : route.view} route={route} />;
}

function deliveryLabel(state: DrillRun["deliveryState"]) {
  switch (state) {
    case "ACCEPTED":
      return "Accepted by Telegram · driver receipt unconfirmed";
    case "UNCERTAIN":
      return "Delivery uncertain · do not resend";
    case "FAILED":
      return "Delivery failed";
    case "PENDING":
      return "Delivery pending";
    case "BROWSER_ONLY":
      return "Demo inbox · no phone message";
  }
}

function Board({ route }: { route: BoardRoute }) {
  const drill = useDrill(route);
  const {
    historical,
    run,
    now: effectiveNowMs,
    policy: anchoredPolicy,
    brief: dutyBrief,
    disabled,
    receipt,
    desk,
    local,
    lastRead,
    connecting,
  } = drill;
  const awsConfigured = !local && (desk || receipt ? !!lastRead : historical.environment === "AWS_SANDBOX");
  const supervisor = route.view === "supervisor";
  const dispatch = route.view === "dispatch";
  const team = desk || run?.mode === "TEAM_PHONE";
  const inboxRef = useRef<HTMLDivElement>(null);
  const policyBannerRef = useRef<HTMLDivElement>(null);
  const inboxPolicyRef = useRef<HTMLDivElement>(null);

  const [mode, setMode] = useState<"replay" | "live">("replay");
  const [lang, setLang] = useState<"en" | "hi">("en");
  const [hindsightStep, setHindsightStep] = useState<HindsightStep>("0430");
  const [selectedAreaId, setSelectedAreaId] = useState<AreaId | null>(null);

  // Live Open-Meteo state
  const [liveData, setLiveData] = useState<LiveCorridorPayload | null>(null);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);

  const [activeRole, setActiveRole] = useState<"driver" | "supervisor">(supervisor ? "supervisor" : "driver");
  const [activityOpen, setActivityOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioStatusNote, setAudioStatusNote] = useState<string | null>(null);
  const [beamTraceKey, setBeamTraceKey] = useState(0);
  const [beamColor, setBeamColor] = useState("#FF6200");

  const stopAudioRef = useRef<(() => void) | null>(null);

  // Keep <html lang> accurate for assistive tech & Devanagari shaping
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    if (!run) return;
    setBeamColor(
      run.caseState === "DRILL_RESOLVED"
        ? "#6EE750"
        : run.ownerState === "SUPERVISOR_DUE" || run.noticeState === "EXPIRED"
          ? "#FF4D8B"
          : "#FF6200",
    );
    setBeamTraceKey((k) => k + 1);
  }, [run?.runId, run?.version]);

  const drillClock = useMemo(() => {
    if (!run) return null;
    return computeDrillClock(run.serverStartEpochSec, effectiveNowMs, {
      superseded: run.noticeState === "SUPERSEDED",
    });
  }, [run, effectiveNowMs]);

  const isExpiredReceipt =
    mode === "replay" &&
    run !== null &&
    (run.noticeState === "EXPIRED" || drillClock?.noticeState === "EXPIRED");
  const isResolved = mode === "replay" && run?.caseState === "DRILL_RESOLVED";
  const canHear =
    mode === "replay" &&
    !connecting &&
    (local || awsConfigured) &&
    !isExpiredReceipt &&
    !isResolved &&
    (!receipt || !!run) &&
    run?.noticeState !== "SUPERSEDED" &&
    !drill.statusError;

  useEffect(() => {
    setAudioStatusNote(null);
    return () => {
      stopAudioRef.current?.();
      stopAudioRef.current = null;
    };
  }, [canHear, run?.runId]);

  const loadLiveFeed = useCallback(async () => {
    setLiveLoading(true);
    setLiveData(null);
    setLiveError(null);
    try {
      const data = await fetchLiveCorridor(!local);
      setLiveData(data);
      setBeamColor("#0578FF");
      setBeamTraceKey((k) => k + 1);
    } catch {
      setLiveError("Refresh to retry when the service is available.");
    } finally {
      setLiveLoading(false);
    }
  }, [local]);

  useEffect(() => {
    if (!liveData) return;
    const waitMs = liveData.validity.validUntilEpochMs - liveData.serverNowMs;
    const expires = window.setTimeout(
      () => {
        setLiveData(null);
        setLiveError("These readings expired. Refresh for a current evaluation.");
      },
      Math.max(0, waitMs),
    );
    return () => window.clearTimeout(expires);
  }, [liveData]);

  const handleSelectMode = useCallback(
    (nextMode: "replay" | "live") => {
      setMode(nextMode);
      setSelectedAreaId(null);
      if (nextMode === "live" && !liveData && !liveLoading) {
        void loadLiveFeed();
      }
    },
    [liveData, liveLoading, loadLiveFeed],
  );

  // Active corridor slice & assessment rendered on the right schematic
  const activeRouteSlice = useMemo(() => {
    if (mode === "live" && liveData) {
      return { slice: liveData.slice, assessment: liveData.assessment };
    }
    if (hindsightStep === "0930") {
      return {
        slice: historical.hindsight.midMorning0930.slice,
        assessment: historical.hindsight.midMorning0930.assessment,
      };
    }
    if (hindsightStep === "1230") {
      return {
        slice: historical.hindsight.recoveryPair.secondSlice.slice,
        assessment: historical.hindsight.recoveryPair.secondSlice.assessment,
      };
    }
    return { slice: historical.slice, assessment: historical.assessment };
  }, [mode, liveData, hindsightStep, historical]);

  // Decision displayed on the left column NEVER mutates from archive hindsight!
  const dispatchAssessment = mode === "live" && liveData ? liveData.assessment : historical.assessment;
  const dispatchNotice = mode === "live" && liveData ? liveData.notice : historical.notice;

  function handleToggleAudio() {
    if (!canHear) return;
    stopAudioRef.current?.();
    if (audioPlaying) return;
    setAudioStatusNote(null);
    const onState = (state: AudioPlaybackState) => {
      setAudioPlaying(state === "PLAYING");
      if (state === "UNSUPPORTED")
        setAudioStatusNote("Audio unavailable. Read the bilingual transcript below.");
    };
    stopAudioRef.current = local
      ? speakBilingualPreview(dispatchNotice.hi.voiceScript, dispatchNotice.en.voiceScript, onState)
      : playCachedSample(onState);
  }

  function focusInbox() {
    requestAnimationFrame(() => {
      inboxRef.current?.focus({ preventScroll: true });
      inboxRef.current?.scrollIntoView({ block: "start" });
    });
  }

  async function handleStartDrill() {
    if (await drill.command("START")) {
      setMode("replay");
      setHindsightStep("0430");
      setActiveRole("driver");
      if (!desk) focusInbox();
    }
  }

  const scrollPolicyIntoView = useCallback(() => {
    requestAnimationFrame(() => {
      const target = inboxPolicyRef.current ?? policyBannerRef.current;
      target?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }, []);

  async function handleTryEarlyClose() {
    await drill.command("TRY_CLOSE");
    scrollPolicyIntoView();
  }
  const canProbe = mode === "replay" && !receipt && !isResolved;
  const canStartSandbox = mode === "replay" && !desk && !receipt && (!run || isResolved || local);
  const publicInbox = !desk && !receipt;
  const delivery =
    run?.driverAckedAtUtc && team
      ? "Driver acknowledged via Telegram"
      : run
        ? deliveryLabel(run.deliveryState)
        : "";

  // Compute the 6-tile Koto Live AWS Pipeline Strip state cleanly from real execution state
  const pipelineTiles = useMemo<PipelineTileState[]>(() => {
    const policy = mode === "live" ? null : anchoredPolicy;
    const weatherStatus = mode === "live" && !liveData ? (liveError ? "UNAVAILABLE" : "ACTIVE") : "PASS";
    const rulesStatus = mode === "live" && !liveData ? "IDLE" : "ACTIVE";
    const cedarStatus = !policy ? "IDLE" : policy.verdict === "ALLOW" ? "PASS" : policy.verdict;
    const pollyStatus = audioPlaying ? "ACTIVE" : audioStatusNote ? "UNAVAILABLE" : "IDLE";
    const sfnStatus = !run?.workflowOutcome
      ? "IDLE"
      : run.workflowOutcome === "RUNNING"
        ? "ACTIVE"
        : run.workflowOutcome === "FAULT"
          ? "UNAVAILABLE"
          : run.workflowOutcome === "REVIEW_OUTSTANDING"
            ? "REVIEW"
            : "PASS";
    const novaStatus: PipelineTileState["status"] = !dutyBrief
      ? "IDLE"
      : dutyBrief.status === "VERIFIED_SELECTION"
        ? "PASS"
        : "FALLBACK";

    return [
      {
        id: "weather",
        label: "Open-Meteo",
        service: mode === "live" ? "Live 4-area batch" : "Dec 15 SHA-256 fixture",
        status: weatherStatus,
        detail:
          mode === "live"
            ? liveData
              ? `4 areas @ ${liveData.slice.sliceIstTimeLabel}`
              : (liveError ?? "Fetching live grid...")
            : `Digest ${historical.fixtureMeta.sha256.slice(0, 8)}… verified`,
        latencyLabel:
          mode === "live"
            ? liveData
              ? `${liveData.latencyMs} ms · age ${Math.round((liveData.cacheAgeMs ?? 0) / 1000)} s at fetch`
              : undefined
            : "15 Dec 2025 archive",
      },
      {
        id: "rules",
        label: "Rules v1",
        service: "@kohraguard/core",
        status: rulesStatus,
        detail:
          rulesStatus === "IDLE"
            ? "No current reading"
            : `${dispatchAssessment.decision} · ${dispatchAssessment.limitingAreaName} (${formatVisibilityShort(dispatchAssessment.limitingVisibilityM)})`,
        latencyLabel: dispatchAssessment.ruleVersion,
      },
      {
        id: "cedar",
        label: awsConfigured ? "Cedar" : "Policy preview",
        service: awsConfigured ? "Amazon Verified Permissions (Cedar)" : "Cedar policy mirror",
        status: cedarStatus,
        detail: policy
          ? [policy.action, policy.verdict, ...policy.determiningAliases].join(" · ")
          : "No policy check recorded",
        latencyLabel: policy?.source === "AVP" ? `${policy.latencyMs} ms` : undefined,
      },
      {
        id: "polly",
        label: local ? "Browser speech" : "Polly Kajal",
        service: local ? "Bilingual script preview" : "Cached drill MP3",
        status: pollyStatus,
        detail: !canHear
          ? "Playback unavailable"
          : audioPlaying
            ? "Playing Hindi + English alert"
            : (audioStatusNote ?? "Fixed historical preview"),
      },
      {
        id: "sfn",
        label: local ? "Drill clock" : "Step Functions",
        service: awsConfigured ? "Standard workflow" : "Rehearsal clock engine",
        status: sfnStatus,
        detail: run
          ? `${run.workflowOutcome ?? "Pending"} · ${run.caseState}`
          : "T+35s ACK wait · T+90s cutoff",
        latencyLabel: drillClock ? `T+${drillClock.elapsedRealSec}s` : undefined,
      },
      {
        id: "nova",
        label: local ? "Brief preview" : "Shift brief",
        service: local ? "Simulated selection" : "Optional clause selection",
        status: novaStatus,
        detail: dutyBrief ? `${dutyBrief.status}` : "No summary requested here",
        latencyLabel: dutyBrief && !local ? `${dutyBrief.elapsedMs} ms` : undefined,
      },
    ];
  }, [
    mode,
    liveError,
    liveData,
    historical.fixtureMeta.sha256,
    dispatchAssessment,
    anchoredPolicy,
    run,
    awsConfigured,
    audioPlaying,
    local,
    audioStatusNote,
    canHear,
    drillClock,
    dutyBrief,
  ]);

  // Status bar copy
  const statusSummary = useMemo(() => {
    if (mode === "live") {
      if (liveLoading) {
        return { primary: "Fetching live model", secondary: "4 areas from Open-Meteo", color: "#0578FF" };
      }
      if (liveError) {
        return { primary: "Live feed unavailable", secondary: liveError, color: "#FF4D8B" };
      }
      if (liveData) {
        return {
          primary: `${liveData.assessment.decision === "HOLD" ? "Live HOLD" : "CHECK LOCALLY"}`,
          secondary: `Refreshed ${formatIstTime(Date.parse(liveData.fetchedAtUtcIso))} · ${liveData.reviewWindow.summary}`,
          color: liveData.assessment.decision === "HOLD" ? "#FF6200" : "#F6F7F4",
        };
      }
    }
    if (receipt && !run) {
      return {
        primary: drill.statusError ? "Receipt unavailable" : "Reading receipt",
        secondary: "Read-only",
        color: "#ACBFCC",
      };
    }
    if (desk && !run) {
      return {
        primary: lastRead ? "No open team drill" : "Waiting for operator status",
        secondary: supervisor ? "Supervisor inbox" : "Team dispatch",
        color: "#ACBFCC",
      };
    }
    if (!run) {
      return {
        primary: lang === "hi" ? "शुरू करने की प्रतीक्षा" : "Awaiting start",
        secondary: lang === "hi" ? "कोई संदेश नहीं भेजा गया" : "No message sent",
        color: "#ACBFCC",
      };
    }
    if (isResolved) {
      return {
        primary: "Drill resolved · no departure authorized",
        secondary: `${run.shortLabel} · Review complete`,
        color: "#6EE750",
      };
    }
    if (isExpiredReceipt) {
      return {
        primary: "EXPIRED at 05:30 IST",
        secondary: "Hold still open · Supervisor review required",
        color: "#FF4D8B",
      };
    }
    if (run.ownerState === "SUPERVISOR_CLAIMED") {
      return {
        primary: "Supervisor claimed ownership",
        secondary: `${run.shortLabel} · Load both cleared weather hours (11:30 & 12:30 IST) to evaluate closure`,
        color: "#0578FF",
      };
    }
    if (run.ownerState === "SUPERVISOR_DUE") {
      return {
        primary: "Escalated · Supervisor review pending",
        secondary: "Duty inbox awaiting pickup",
        color: "#FF4D8B",
      };
    }
    if (run.ownerState === "DRIVER_ACKNOWLEDGED") {
      return {
        primary: "Driver acknowledged hold",
        secondary: "Receipt confirmed · HOLD stays open until review",
        color: "#6EE750",
      };
    }
    return {
      primary: delivery,
      secondary: drillClock
        ? `Driver ACK window: ${drillClock.ackRemainingRealSec} s left · Notice ends in ${drillClock.remainingRealSec} s`
        : "Browser-only rehearsal running",
      color: "#FF6200",
    };
  }, [
    mode,
    liveLoading,
    liveError,
    liveData,
    run,
    lang,
    isResolved,
    isExpiredReceipt,
    drillClock,
    delivery,
    desk,
    receipt,
    drill.statusError,
    lastRead,
    supervisor,
  ]);

  const spotlightKey = `${mode}-${hindsightStep}-${liveData?.fetchedAtUtcIso ?? "init"}`;
  const isHold = dispatchAssessment.decision === "HOLD";
  const environmentBadge =
    mode === "live"
      ? liveData?.environment === "AWS_SANDBOX"
        ? "AWS · LIVE MODEL"
        : local
          ? "LOCAL PREVIEW"
          : "READ-ONLY"
      : local
        ? "LOCAL PREVIEW · BROWSER REHEARSAL"
        : awsConfigured
          ? team
            ? "AWS TEAM DRILL"
            : "AWS-BACKED SANDBOX"
          : drill.statusError
            ? "STATUS UNAVAILABLE"
            : "CONNECTING…";

  const inlineResolveRefusalShown =
    mode === "replay" &&
    run !== null &&
    !isResolved &&
    (publicInbox || supervisor) &&
    (team || activeRole === "supervisor") &&
    anchoredPolicy?.action === "ResolveDrill" &&
    anchoredPolicy.verdict !== "ALLOW";

  const inbox = mode === "replay" && run && (publicInbox || supervisor) && (
    <div ref={inboxRef} tabIndex={-1}>
      <DemoInboxSheet
        key={run.runId + "-" + (run.recheckPacket?.packetId ?? "")}
        run={run}
        nowMs={effectiveNowMs}
        notice={historical.notice}
        lang={lang}
        activeRole={activeRole}
        onChangeRole={setActiveRole}
        audioPlaying={audioPlaying}
        onToggleAudio={handleToggleAudio}
        onDriverAck={() => void drill.command("ACKNOWLEDGE")}
        onSupervisorTake={() => void drill.command("TAKE_REVIEW")}
        onLoadRecheck={async () => {
          if (await drill.command("LOAD_RECHECK")) setHindsightStep("1230");
        }}
        onResolve={async (checked) => {
          const ok = await drill.command("RESOLVE", checked);
          if (!ok) scrollPolicyIntoView();
        }}
        onFastForwardSec={drill.jump}
        onResetRun={handleStartDrill}
        disabled={disabled}
        lastError={drill.error ?? null}
        supervisorDesk={supervisor}
        policyDecision={anchoredPolicy}
        policyRef={inboxPolicyRef}
        dutyBrief={dutyBrief}
        workflowHistory={drill.history}
        readingEvidence={drill.readingEvidence}
        evidenceError={drill.evidenceError}
        onSummarizeShift={() => void drill.loadEvidence("brief", "VERIFIED")}
        onReadHistory={() => void drill.loadEvidence("history")}
      />
    </div>
  );

  return (
    <div className="min-h-screen bg-[#0B1015] text-[#F6F7F4]">
      <a
        href="#main-stage"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("main-stage")?.focus();
        }}
        className="pointer-events-none fixed -top-16 left-4 z-50 rounded bg-[#FF6200] px-4 py-2 text-sm font-semibold text-[#0B1015] opacity-0 transition-transform focus:pointer-events-auto focus:translate-y-20 focus:opacity-100"
      >
        Skip to dispatch board
      </a>

      {/* Pure untouched #0B1015 ink ground everywhere under text; localized wash stays strictly inside the route SVG */}
      <div className="min-h-screen">
        <div className="mx-auto flex min-h-screen max-w-[1380px] flex-col px-4 sm:px-8 lg:px-12">
          {/* Top Navigation Bar (64px) */}
          <header className="flex min-h-[64px] flex-wrap items-center justify-between gap-3 border-b border-[#33414C] py-2.5">
            <div className="flex items-center gap-3 sm:gap-5">
              <div className="flex items-center gap-3">
                <KohraGuardBrandMark className="size-10 shrink-0" />
                <span className="text-2xl font-bold tracking-tight text-[#F6F7F4]">KohraGuard</span>
              </div>
              <span
                className={cn(
                  "hidden text-[18px] text-[#F6F7F4]/95 sm:inline",
                  lang === "hi" && "font-hi-text",
                )}
              >
                {lang === "hi" ? "ग्रेटर नोएडा → आगरा" : "Greater Noida → Agra"}
              </span>
            </div>

            <nav
              aria-label="Mode and language controls"
              className="flex flex-wrap items-center gap-2 sm:gap-4"
            >
              <div role="group" aria-label="Weather source mode" className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleSelectMode("replay")}
                  aria-pressed={mode === "replay"}
                  className={cn(
                    "min-h-[44px] rounded-[5px] px-4 text-[15px] font-semibold transition-colors",
                    mode === "replay" ? "bg-[#F6F7F4] text-[#0B1015]" : "text-[#F6F7F4] hover:bg-[#151E28]",
                  )}
                >
                  {lang === "hi" ? "05:15 रीप्ले" : "05:15 replay"}
                </button>
                <button
                  type="button"
                  disabled={connecting}
                  onClick={() => handleSelectMode("live")}
                  aria-pressed={mode === "live"}
                  className={cn(
                    "min-h-[44px] rounded-[5px] px-4 text-[15px] font-semibold transition-colors",
                    mode === "live" ? "bg-[#F6F7F4] text-[#0B1015]" : "text-[#F6F7F4] hover:bg-[#151E28]",
                  )}
                >
                  {lang === "hi" ? "लाइव मॉडल" : "Live model"}
                </button>
              </div>

              <button
                type="button"
                onClick={() => setLang((prev) => (prev === "en" ? "hi" : "en"))}
                aria-label="Switch language between English and Hindi"
                className="min-h-[44px] rounded-[5px] px-3 text-[15px] font-medium text-[#F6F7F4] transition-colors hover:bg-[#151E28]"
              >
                <span className={cn(lang === "en" ? "font-bold text-[#F6F7F4]" : "text-[#ACBFCC]")}>EN</span>
                <span className="mx-1.5 text-[#33414C]">/</span>
                <span
                  className={cn(
                    "font-hi-text",
                    lang === "hi" ? "font-bold text-[#F6F7F4]" : "text-[#ACBFCC]",
                  )}
                >
                  हिन्दी
                </span>
              </button>

              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                aria-label="Open command palette"
                className="tabular-mono hidden min-h-[40px] items-center gap-1.5 rounded border border-[#33414C] bg-[#0B1015] px-2.5 text-xs text-[#ACBFCC] hover:border-[#80BDFF] hover:text-[#F6F7F4] lg:inline-flex"
              >
                <CommandIcon className="size-3.5" aria-hidden="true" />K
              </button>
            </nav>
          </header>

          {/* Slim Provenance Line (matching DEPARTURE-BOARD.svg y=156) */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3.5 pb-2 text-xs sm:text-[14px]">
            <div className="tabular-mono flex flex-wrap items-center gap-x-2.5 gap-y-1 tracking-wider text-[#ACBFCC]">
              <span className="font-semibold text-[#F6F7F4]">INTERCITY BUS Y-05</span>
              <span aria-hidden="true">/</span>
              <span>
                {receipt
                  ? "READ-ONLY RECEIPT"
                  : dispatch
                    ? "TEAM DISPATCH"
                    : supervisor
                      ? "SUPERVISOR INBOX"
                      : mode === "replay"
                        ? lang === "hi"
                          ? "अभ्यास प्रेषण (SIMULATED DISPATCH)"
                          : "SIMULATED DISPATCH"
                        : lang === "hi"
                          ? "केवल पठन मूल्यांकन"
                          : "READ-ONLY SCREEN"}
              </span>
              <span className="rounded border border-[#33414C] bg-[#111820] px-2 py-0.5 text-[11px] font-medium tracking-normal text-[#80BDFF]">
                {environmentBadge}
              </span>
            </div>

            <div className="tabular-mono flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[#ACBFCC]">
              {mode === "replay" ? (
                <>
                  <span>ARCHIVED MODEL</span>
                  <span aria-hidden="true">/</span>
                  <span>15 DEC 2025</span>
                  <span className="font-semibold text-[#F6F7F4]">04:30 IST</span>
                </>
              ) : liveData ? (
                <>
                  <span className="text-[#80BDFF]">LIVE MODEL</span>
                  <span aria-hidden="true">/</span>
                  <span>Refreshed {formatIstTime(Date.parse(liveData.fetchedAtUtcIso))}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-[#F6F7F4]">
                    Valid {liveData.slice.sliceIstDateLabel} {liveData.slice.sliceIstTimeLabel}
                  </span>
                </>
              ) : (
                <span>{liveLoading ? "FETCHING LIVE MODEL…" : "LIVE MODEL UNAVAILABLE"}</span>
              )}
            </div>
          </div>

          {/* Mobile route subtitle */}
          <p className={cn("pb-2 text-sm text-[#ACBFCC] sm:hidden", lang === "hi" && "font-hi-text")}>
            {lang === "hi" ? "ग्रेटर नोएडा → आगरा" : "Greater Noida → Agra"}
          </p>

          {/* Main Asymmetrical Departure Stage (5/12 Decision + 7/12 Route) */}
          <main id="main-stage" tabIndex={-1} className="flex flex-1 flex-col justify-between pb-4">
            {(desk || receipt || (run && !local)) && mode === "replay" && (
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-y py-2 text-sm">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  {desk && (
                    <>
                      <strong className={drill.armed ? "text-primary" : "text-muted-foreground"}>
                        {drill.armed === undefined
                          ? "Checking phone status"
                          : drill.armed
                            ? "Phone sending armed"
                            : "Phone sending off"}
                      </strong>
                      <a
                        className="py-2 text-ring hover:underline"
                        href={supervisor ? "/dispatch" : "/supervisor"}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {supervisor ? "Open dispatch" : "Open supervisor inbox"} ↗
                      </a>
                    </>
                  )}
                  {run ? (
                    <>
                      <strong>{run.shortLabel}</strong>
                      <span>{delivery}</span>
                      <span className="tabular-mono text-xs text-muted-foreground">
                        {run.ownerState} · {run.caseState}
                      </span>
                    </>
                  ) : (
                    desk && lastRead && <span>No open team drill</span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-4">
                  {lastRead && (
                    <span className="tabular-mono text-xs text-muted-foreground">
                      Last read {formatIstTime(lastRead, true)}
                    </span>
                  )}
                  {drill.receiptUrl && (
                    <a
                      href={drill.receiptUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="py-2 font-medium text-ring hover:underline"
                    >
                      Read-only receipt ↗
                    </a>
                  )}
                </div>
              </div>
            )}
            {mode === "replay" && drill.stalled && (
              <p role="alert" className="my-2 text-sm font-semibold text-destructive">
                Automation delayed. Check workflow history before taking further action.
              </p>
            )}
            {mode === "replay" &&
              (drill.statusError ||
                (drill.error &&
                  !(anchoredPolicy?.verdict === "DENY" && drill.error === anchoredPolicy.plainReason))) && (
                <p role="alert" className="my-2 text-sm font-semibold text-destructive">
                  {displayMessage(drill.statusError ?? drill.error ?? "")}{" "}
                  {drill.statusError && run && "Showing the last recorded state."}
                </p>
              )}
            {mode === "replay" && drill.fallback && (
              <button
                type="button"
                className="min-h-11 self-start text-ring hover:underline"
                onClick={drill.fallback}
              >
                Continue with a local rehearsal
              </button>
            )}
            {supervisor && inbox}
            {mode === "replay" && receipt && !run ? (
              <h1 className="py-8 text-3xl font-bold">
                {drill.statusError ? "Receipt unavailable" : "Loading receipt…"}
              </h1>
            ) : mode === "live" && !liveData && !liveError ? (
              <h1 role="status" className="py-8 text-3xl font-bold">
                Fetching current area readings…
              </h1>
            ) : mode === "live" && liveError ? (
              <div role="alert" className="my-6 rounded-md border border-[#FF4D8B] bg-[#111820] p-6">
                <h1 className="font-display-gate text-5xl text-[#FF4D8B] sm:text-7xl">
                  LIVE FEED UNAVAILABLE
                </h1>
                <p className="mt-3 max-w-2xl text-base text-[#F6F7F4]">
                  {liveError} No current Open-Meteo assessment is available.
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void loadLiveFeed()}
                    className="flex min-h-[48px] items-center gap-2 rounded bg-[#FF6200] px-5 text-sm font-bold text-[#0B1015] hover:bg-[#ff741f]"
                  >
                    <RefreshCw className="size-4" aria-hidden="true" />
                    Retry live model
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectMode("replay")}
                    className="min-h-[48px] rounded border border-[#33414C] px-5 text-sm font-semibold text-[#F6F7F4] hover:border-[#80BDFF]"
                  >
                    Return to 05:15 Dec 15 replay
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 items-start gap-8 pt-2 lg:grid-cols-12 lg:gap-6">
                {/* LEFT COLUMN (~5/12): Decision, Limiting Place, Cutoff & Primary Controls */}
                <div className="flex flex-col bg-[#0B1015]/85 lg:col-span-5 lg:bg-transparent">
                  {isResolved && !isExpiredReceipt ? (
                    <div className="py-6">
                      <h1 className="font-display-gate text-[66px] text-[#6EE750] sm:text-[96px]">
                        {lang === "hi" ? (
                          <span className="font-hi-text text-5xl">अभ्यास पूरा</span>
                        ) : (
                          "RESOLVED"
                        )}
                      </h1>
                      <p className="mt-3 text-lg font-semibold">
                        {lang === "hi"
                          ? "अभ्यास समाप्त हुआ। रवानगी की अनुमति नहीं है।"
                          : "Training drill closed. No departure authorized."}
                      </p>
                      <p className="mt-2 text-muted-foreground">
                        {lang === "hi"
                          ? "मूल सूचना अब मान्य नहीं है।"
                          : "The original notice was superseded."}
                      </p>
                    </div>
                  ) : isExpiredReceipt ? (
                    /* Distinct EXPIRED Receipt State */
                    <div className="kg-expired-pattern rounded-md border-2 border-dashed border-[#FF4D8B] bg-[#0B1015] p-5">
                      <div className="flex items-center gap-2 text-[#FF4D8B]">
                        <Clock className="size-5 shrink-0" aria-hidden="true" />
                        <span className="tabular-mono text-xs font-bold uppercase tracking-widest">
                          {isResolved ? "EXPIRED RECEIPT · CASE RESOLVED" : "RECEIPT CUTOFF REACHED"}
                        </span>
                      </div>
                      <h1 className="font-display-gate mt-2 text-[76px] text-[#FF4D8B] sm:text-[112px]">
                        EXPIRED
                      </h1>
                      {isResolved ? (
                        <p className="mt-3 flex items-center gap-2 text-lg font-bold text-[#6EE750]">
                          <ShieldCheck className="size-5 shrink-0" aria-hidden="true" />
                          <span>Drill resolved · no departure authorized</span>
                        </p>
                      ) : (
                        <p className="mt-3 text-xl font-bold text-[#F6F7F4]">
                          {supervisor
                            ? "The hold remains open for your review."
                            : "The hold is still open. Ask the duty supervisor."}
                        </p>
                      )}
                      <p className="mt-1.5 text-sm text-[#ACBFCC]">
                        Y-05 · Greater Noida → Agra · Original notice ended at{" "}
                        <strong className="text-[#F6F7F4]">05:30 IST · 15 Dec 2025</strong>. Audio and driver
                        acknowledgement controls have been removed.
                      </p>
                      <div className="mt-4 flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          disabled={connecting}
                          onClick={() => handleSelectMode("live")}
                          className="min-h-[44px] rounded bg-[#F6F7F4] px-4 text-sm font-bold text-[#0B1015] hover:opacity-95"
                        >
                          Check current model
                        </button>
                        <a
                          href="https://mausam.imd.gov.in/responsive/districtWiseWarningGIS.php"
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-[44px] items-center gap-1 text-sm font-medium text-[#80BDFF] underline-offset-4 hover:underline"
                        >
                          Current IMD warnings
                          <ArrowUpRight className="size-4" aria-hidden="true" />
                        </a>
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Giant Blunt Condensed Gate Word */}
                      <h1
                        className={cn(
                          lang === "hi"
                            ? "font-hi-text text-[68px] font-extrabold leading-[1.08] sm:text-[92px]"
                            : isHold
                              ? "font-display-gate text-[104px] sm:text-[148px] xl:text-[168px]"
                              : "font-display-gate text-[74px] sm:text-[96px] xl:text-[108px]",
                          isHold ? "text-[#FF6200]" : "text-[#F6F7F4]",
                        )}
                      >
                        {lang === "hi" ? dispatchNotice.hi.gateWord : dispatchNotice.en.gateWord}
                      </h1>

                      {/* Headline + Calm Instruction */}
                      <p
                        className={cn(
                          "mt-4 text-[24px] font-bold leading-tight text-[#F6F7F4] sm:text-[30px]",
                          lang === "hi" && "font-hi-text text-[22px] sm:text-[26px]",
                        )}
                      >
                        {lang === "hi" ? dispatchNotice.hi.headline : dispatchNotice.en.headline}
                      </p>
                      <p
                        className={cn(
                          "mt-2 max-w-[42ch] text-[17px] leading-relaxed text-[#ACBFCC] sm:text-[20px]",
                          lang === "hi" && "font-hi-text text-[17px]",
                        )}
                      >
                        {lang === "hi" ? dispatchNotice.hi.instruction : displayMessage(dispatchNotice.en.instruction)}
                      </p>

                      {/* Unboxed Vertical Rule Deadline Block (matches DEPARTURE-BOARD.svg y=479..553) */}
                      <div className="mt-5 flex items-stretch gap-4" aria-label="Notice validity window">
                        <div
                          aria-hidden="true"
                          className="w-1 shrink-0"
                          style={{ backgroundColor: isHold ? "#FF6200" : "#0578FF" }}
                        />
                        <div className="flex flex-col">
                          <span className="tabular-mono text-xs tracking-wider text-[#ACBFCC] sm:text-[13px]">
                            {mode === "replay"
                              ? lang === "hi"
                                ? "मान्य समय  /  अभ्यास घड़ी"
                                : "VALID UNTIL  /  DRILL CLOCK"
                              : lang === "hi"
                                ? "मान्य समय  /  लाइव मॉडल"
                                : "VALID UNTIL  /  LIVE SCREEN"}
                          </span>
                          <div className="mt-1 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                            <span className="tabular-mono text-[32px] font-bold leading-none text-[#F6F7F4] sm:text-[38px]">
                              {dispatchNotice.bindings.validUntilTimeLabel}
                            </span>
                            <span className="text-[18px] text-[#ACBFCC] sm:text-[21px]">
                              {dispatchNotice.bindings.scenarioDateLabel}
                            </span>
                          </div>
                          {mode === "replay" && drillClock && (
                            <span className="tabular-mono mt-1.5 text-xs text-[#FF6200]">
                              Simulated 90-second drill (05:15-05:30 IST) · {drillClock.scenarioTimeIstLabel} ·{" "}
                              {drillClock.remainingRealSec} s left
                            </span>
                          )}
                          {mode === "live" && liveData && (
                            <span className="mt-1.5 text-xs text-[#ACBFCC]">
                              {liveData.reviewWindow.summary}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Primary Action + Optional Audio Control */}
                      <div className="mt-6 flex flex-wrap items-center gap-4">
                        {mode === "replay" ? (
                          dispatch && !run ? (
                            <TeamSend disabled={disabled || !drill.armed} onConfirm={handleStartDrill} />
                          ) : publicInbox || (supervisor && run) ? (
                            <button
                              type="button"
                              disabled={!run && disabled}
                              onClick={() => {
                                if (!run) return void handleStartDrill();
                                if (!supervisor)
                                  setActiveRole((r) => (r === "driver" ? "supervisor" : "driver"));
                                focusInbox();
                              }}
                              className="inline-flex min-h-14 items-center gap-3 rounded-[5px] bg-primary px-6 text-[18px] font-bold text-primary-foreground transition-colors hover:brightness-110"
                            >
                              {supervisor
                                ? "Review team drill"
                                : run
                                  ? activeRole === "driver"
                                    ? lang === "hi"
                                      ? "सुपरवाइज़र व्यू खोलें"
                                      : "Open supervisor view"
                                    : lang === "hi"
                                      ? "ड्राइवर इनबॉक्स खोलें"
                                      : "Open driver inbox"
                                  : drill.busy
                                    ? "Starting drill…"
                                    : lang === "hi"
                                      ? "डेमो इनबॉक्स में भेजें"
                                      : "Send to demo inbox"}
                              <ArrowRight className="size-5 shrink-0" aria-hidden="true" />
                            </button>
                          ) : null
                        ) : (
                          <button
                            type="button"
                            onClick={() => void loadLiveFeed()}
                            disabled={liveLoading}
                            className="inline-flex min-h-[56px] items-center gap-2.5 rounded-[5px] bg-[#F6F7F4] px-6 text-[17px] font-bold text-[#0B1015] transition-opacity hover:opacity-90 disabled:opacity-60"
                          >
                            <RefreshCw
                              className={cn("size-4", liveLoading && "animate-spin")}
                              aria-hidden="true"
                            />
                            <span>
                              {liveLoading
                                ? "Refreshing…"
                                : lang === "hi"
                                  ? "लाइव मॉडल रीफ़्रेश करें"
                                  : "Refresh live model"}
                            </span>
                          </button>
                        )}

                        {canHear && (
                          <button
                            type="button"
                            onClick={handleToggleAudio}
                            className="inline-flex min-h-[52px] items-center gap-2.5 rounded-[5px] px-3 text-[17px] font-medium text-[#F6F7F4] transition-colors hover:bg-[#151E28]"
                          >
                            {audioPlaying ? (
                              <Square className="size-4 fill-[#FF6200] text-[#FF6200]" aria-hidden="true" />
                            ) : (
                              <Play className="size-4 fill-[#F6F7F4] text-[#F6F7F4]" aria-hidden="true" />
                            )}
                            <span>
                              {audioPlaying
                                ? lang === "hi"
                                  ? "रोकें"
                                  : "Stop audio"
                                : lang === "hi"
                                  ? "अलर्ट सुनें"
                                  : "Hear alert"}
                            </span>
                          </button>
                        )}
                      </div>

                      <p className="mt-3 text-sm text-muted-foreground">
                        {mode === "live"
                          ? lang === "hi"
                            ? "लाइव स्क्रीन केवल पठन हेतु है"
                            : "Read-only model screen"
                          : receipt
                            ? "Read-only receipt · training drill"
                            : supervisor
                              ? "Private operator desk (local IAM bridge to Mumbai Lambda) · Simulated supervisor · same trusted operator as dispatch"
                              : dispatch
                                ? run
                                  ? "Private operator desk (local IAM bridge to Mumbai Lambda) · Watch for a driver response or a supervisor alert."
                                  : "Private operator desk (local IAM bridge to Mumbai Lambda) · One registered driver · 35 s to acknowledge · 90 s notice"
                                : run
                                  ? lang === "hi"
                                    ? "केवल ब्राउज़र अभ्यास"
                                    : "Browser rehearsal · keep this tab open to act"
                                  : local
                                    ? lang === "hi"
                                      ? "90 सेकंड का स्थानीय अभ्यास · ड्राइवर व सुपरवाइज़र इनबॉक्स खुलेगा (05:15 से 05:30 IST के 15 मिनट, 90 सेकंड में)"
                                      : "Simulated 90-second drill (05:15-05:30 IST compressed to 90 s) · Local browser rehearsal with driver and supervisor inboxes."
                                    : lang === "hi"
                                      ? "90 सेकंड का AWS Step Functions अभ्यास · ड्राइवर व सुपरवाइज़र इनबॉक्स खुलेगा (05:15 से 05:30 IST के 15 मिनट, 90 सेकंड में)"
                                      : "Simulated 90-second drill (05:15-05:30 IST compressed to 90 s) · AWS Step Functions keeps time. Both the driver and supervisor inboxes open here."}
                      </p>
                      {canHear && (
                        <details
                          className="mt-1 text-sm text-muted-foreground"
                          open={!!audioStatusNote || undefined}
                        >
                          <summary className="cursor-pointer py-2 hover:text-foreground">
                            {local ? "Browser speech" : "Cached Polly sample"} · Hindi and English transcript
                          </summary>
                          {audioStatusNote && (
                            <p role="status" className="mb-2 text-ring">
                              {audioStatusNote}
                            </p>
                          )}
                          <p lang="hi" className="font-hi-text text-foreground">
                            {dispatchNotice.hi.voiceScript}
                          </p>
                          <p lang="en" className="mt-2">
                            {displayMessage(dispatchNotice.en.voiceScript)}
                          </p>
                        </details>
                      )}
                    </>
                  )}

                  {dispatch && isResolved && (
                    <div className="mt-4">
                      <TeamSend disabled={disabled || !drill.armed} onConfirm={handleStartDrill} />
                    </div>
                  )}
                  {isResolved && publicInbox && (
                    <button
                      type="button"
                      disabled={disabled}
                      className="mt-4 min-h-12 self-start rounded bg-primary px-5 font-bold text-primary-foreground hover:brightness-110"
                      onClick={handleStartDrill}
                    >
                      New drill
                    </button>
                  )}
                  {mode === "replay" && anchoredPolicy && !inlineResolveRefusalShown && (
                    <div
                      ref={policyBannerRef}
                      role="status"
                      aria-live="polite"
                      className={cn(
                        "mt-5 rounded-md border p-3.5 text-xs",
                        anchoredPolicy.verdict === "ALLOW"
                          ? "border-[#6EE750]/65 bg-[#6EE750]/10"
                          : "border-[#FF4D8B]/75 bg-[#FF4D8B]/10",
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="tabular-mono flex flex-wrap items-center gap-1.5 font-bold text-foreground">
                          {anchoredPolicy.verdict === "ALLOW" ? (
                            <ShieldCheck className="size-4 text-[#6EE750]" aria-hidden="true" />
                          ) : (
                            <ShieldAlert className="size-4 text-[#FF4D8B]" aria-hidden="true" />
                          )}
                          {anchoredPolicy.source === "AVP" ? "Amazon Verified Permissions (Cedar)" : "Preview"} · {anchoredPolicy.action} →{" "}
                          <span
                            style={{
                              color: anchoredPolicy.verdict === "ALLOW" ? "#6EE750" : "#FF4D8B",
                            }}
                          >
                            {anchoredPolicy.verdict}
                          </span>
                        </span>
                        <span className="tabular-mono text-[11px] text-[#ACBFCC]">
                          {anchoredPolicy.determiningAliases.join(", ")}
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm text-[#F6F7F4]">{displayMessage(anchoredPolicy.plainReason)}</p>
                      <p className="mt-1 text-[11px] text-[#ACBFCC]">
                        {anchoredPolicy.verdict === "UNAVAILABLE"
                          ? "Authorization unavailable. No permission granted."
                          : anchoredPolicy.source === "AVP"
                            ? `Verified Permissions · ${formatIstTime(Date.parse(anchoredPolicy.evaluatedAtUtc), true)}`
                            : "Local policy simulation"}
                      </p>
                    </div>
                  )}
                </div>

                {/* RIGHT COLUMN (~7/12): Receding Road + ASCII Fog Bank + Interactive Waypoints */}
                <div className="lg:col-span-7">
                  <CorridorDiagram
                    slice={activeRouteSlice.slice}
                    assessment={activeRouteSlice.assessment}
                    lang={lang}
                    selectedAreaId={selectedAreaId}
                    onSelectArea={setSelectedAreaId}
                    mode={mode}
                    hindsightStep={hindsightStep}
                    onStepHindsight={setHindsightStep}
                    spotlightKey={spotlightKey}
                  />
                </div>
              </div>
            )}

            {!supervisor && inbox}

            {/* Bottom Status Strip (exact DEPARTURE-BOARD.svg bar + bounded Aceternity BackgroundBeams) */}
            <div className="mt-5">
              <div className="relative overflow-hidden border-y border-[#33414C] py-3.5">
                <BackgroundBeams traceKey={beamTraceKey} accentColor={beamColor} />
                <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
                  <div aria-live="off" className="flex flex-wrap items-center gap-x-5 gap-y-1">
                    <div className="flex items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="inline-block size-3 rounded-full border-2"
                        style={{
                          borderColor: statusSummary.color,
                          backgroundColor: run ? statusSummary.color : "transparent",
                        }}
                      />
                      <span role="status" className="text-[18px] font-bold text-[#F6F7F4]">
                        {statusSummary.primary}
                      </span>
                    </div>
                    <span className="text-[15px] text-[#ACBFCC]">{statusSummary.secondary}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-5">
                    {canProbe && (
                      <button
                        disabled={disabled}
                        type="button"
                        onClick={handleTryEarlyClose}
                        className="min-h-[44px] rounded px-2 text-[16px] font-medium text-[#F6F7F4] underline-offset-4 hover:text-[#FF4D8B] hover:underline"
                      >
                        {lang === "hi" ? "जल्दी बंद करें (Cedar)" : "Try early close (Cedar)"}
                      </button>
                    )}

                    <button
                      type="button"
                      aria-expanded={activityOpen}
                      aria-controls="aws-activity-drawer"
                      onClick={() => setActivityOpen((o) => !o)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded px-2 text-[16px] font-medium text-[#80BDFF] underline-offset-4 hover:underline"
                    >
                      <span>{lang === "hi" ? "AWS गतिविधि" : "AWS activity"}</span>
                      <ArrowUpRight className="size-4" aria-hidden="true" />
                      {mode === "replay" && run && (
                        <span className="tabular-mono rounded bg-[#151E28] px-1.5 py-0.5 text-xs text-[#F6F7F4]">
                          {run.events.length}
                        </span>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Expandable AWS Activity Drawer (Upgrade #3 6-Tile Koto Strip + Ledger) */}
              <ActivityDrawer
                open={activityOpen}
                onClose={() => setActivityOpen(false)}
                live={mode === "live"}
                tiles={mode === "live" ? pipelineTiles.slice(0, 2) : pipelineTiles}
                environmentLabel={environmentBadge}
                run={
                  mode === "replay" && run
                    ? isExpiredReceipt
                      ? { ...run, noticeState: "EXPIRED" }
                      : run
                    : null
                }
                lastPolicyDecision={mode === "replay" ? anchoredPolicy : null}
                dutyBrief={dutyBrief}
                local={local}
                supervisor={supervisor}
                history={drill.history}
                showHistory={desk}
                loading={drill.readingEvidence}
                error={drill.evidenceError}
                onHistory={() => void drill.loadEvidence("history")}
                onRunDutyBrief={(preview) => void drill.loadEvidence("brief", preview)}
              />

              {/* Footer Attribution & Method/Limitations Popover */}
              <footer className="flex flex-wrap items-center justify-between gap-3 py-5 text-[14px] text-[#ACBFCC]">
                <p>
                  Weather data by{" "}
                  <a
                    href="https://open-meteo.com/"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#80BDFF] underline-offset-4 hover:underline"
                  >
                    Open-Meteo
                  </a>{" "}
                  ·{" "}
                  <a
                    href="https://creativecommons.org/licenses/by/4.0/"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#80BDFF] underline-offset-4 hover:underline"
                  >
                    CC BY 4.0
                  </a>{" "}
                  · Area samples &amp; screening rules by KohraGuard · No roadside sensors · Training drill
                </p>

                <div className="flex flex-wrap items-center gap-5">
                  <a
                    href="https://mausam.imd.gov.in/responsive/districtWiseWarningGIS.php"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[40px] items-center gap-1 text-[#80BDFF] underline-offset-4 hover:underline"
                  >
                    IMD warnings
                    <ArrowUpRight className="size-3.5" aria-hidden="true" />
                  </a>

                  <Popover>
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        className="inline-flex min-h-[40px] items-center gap-1.5 text-[#80BDFF] underline-offset-4 hover:underline"
                      >
                        <Info className="size-3.5" aria-hidden="true" />
                        Method / Limitations
                      </button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="end"
                      className="max-h-[80vh] max-w-[calc(100vw-2rem)] overflow-y-auto w-[340px] border-[#33414C] bg-[#111820] text-[#F6F7F4] sm:w-[400px]"
                    >
                      <PopoverHeader>
                        <PopoverTitle className="text-sm font-bold text-[#F6F7F4]">
                          Method, Evidence Ladder &amp; Limitations
                        </PopoverTitle>
                      </PopoverHeader>
                      <div className="mt-2.5 flex flex-col gap-2 text-xs leading-relaxed text-[#ACBFCC]">
                        <p>
                          <strong className="text-[#F6F7F4]">Area model only:</strong> Readings come from
                          Open-Meteo gridded forecasts (offsets 3.8-4.3 km from corridor anchors), not
                          roadside visibility sensors.
                        </p>
                        <p>
                          <strong className="text-[#F6F7F4]">Conservative gate:</strong> KohraGuard outputs{" "}
                          <span className="text-[#FF6200]">HOLD</span> or{" "}
                          <span className="text-[#F6F7F4]">CHECK LOCALLY</span>. It never auto-authorizes
                          departure or directs vehicles in motion.
                        </p>
                        <p>
                          <strong className="text-[#F6F7F4]">Fixture integrity:</strong> Dec 15, 2025 04:30
                          IST slice SHA-256{" "}
                          <code className="tabular-mono text-[#80BDFF]">
                            {historical.fixtureMeta.sha256.slice(0, 16)}…
                          </code>{" "}
                          verified offline in <code className="tabular-mono">npm run verify</code>.
                        </p>
                        <p>
                          {desk
                            ? "Only a confirmed team dispatch can contact the registered driver."
                            : "The public browser cannot send a phone message."}{" "}
                          Official IMD warnings and operator procedures always take precedence.
                        </p>
                      </div>
                    </PopoverContent>
                  </Popover>

                  <span className="tabular-mono hidden text-xs text-[#ACBFCC] sm:inline">
                    KOHRAGUARD / Y-05
                  </span>
                </div>
              </footer>
            </div>
          </main>
        </div>
      </div>

      {/* Accessible Command Dialog (⌘K - every action also directly visible on screen) */}
      <CommandMenu
        open={commandOpen}
        onOpenChange={setCommandOpen}
        onSelectReplay={() => handleSelectMode("replay")}
        onSelectLive={() => {
          if (!connecting) handleSelectMode("live");
        }}
        onToggleLanguage={() => setLang((prev) => (prev === "en" ? "hi" : "en"))}
        onSendDrill={canStartSandbox && !disabled ? handleStartDrill : undefined}
        onTryEarlyClose={canProbe && !disabled ? handleTryEarlyClose : undefined}
        onToggleActivity={() => setActivityOpen((o) => !o)}
        onInspectMathura={() => setSelectedAreaId("mathura")}
        onStep0930={() => {
          setMode("replay");
          setHindsightStep("0930");
        }}
      />
    </div>
  );
}
