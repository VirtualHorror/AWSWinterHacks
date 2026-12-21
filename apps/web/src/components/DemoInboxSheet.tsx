import { displayMessage } from "@/lib/display-copy";
import { useState, type RefObject } from "react";
import {
  computeDrillClock,
  formatIstTime,
  type BilingualNotice,
  type DrillRun,
  type DutyBriefResult,
  type PolicyDecision,
} from "@kohraguard/core";
import {
  CheckCircle2,
  Clock,
  FastForward,
  History,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  UserCheck,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { WorkflowEntry } from "@/lib/api-client";
import { cn } from "@/lib/utils";

interface DemoInboxSheetProps {
  run: DrillRun;
  nowMs: number;
  notice: BilingualNotice;
  lang: "en" | "hi";
  activeRole: "driver" | "supervisor";
  onChangeRole: (role: "driver" | "supervisor") => void;
  audioPlaying: boolean;
  onToggleAudio: () => void;
  onDriverAck: () => void;
  onSupervisorTake: () => void;
  onLoadRecheck: () => void;
  onResolve: (localChecked: boolean) => void;
  onFastForwardSec: (targetElapsedSec: number) => void;
  onResetRun: () => void;
  lastError: string | null;
  disabled: boolean;
  supervisorDesk?: boolean;
  policyDecision?: PolicyDecision | null;
  policyRef?: RefObject<HTMLDivElement | null>;
  dutyBrief?: DutyBriefResult | null;
  workflowHistory?: WorkflowEntry[];
  readingEvidence?: boolean;
  evidenceError?: string;
  onSummarizeShift?: () => void;
  onReadHistory?: () => void;
}

export function DemoInboxSheet({
  run,
  nowMs,
  notice,
  lang,
  activeRole,
  onChangeRole,
  audioPlaying,
  onToggleAudio,
  onDriverAck,
  onSupervisorTake,
  onLoadRecheck,
  onResolve,
  onFastForwardSec,
  onResetRun,
  lastError,
  disabled,
  supervisorDesk = false,
  policyDecision = null,
  policyRef,
  dutyBrief = null,
  workflowHistory,
  readingEvidence = false,
  evidenceError,
  onSummarizeShift,
  onReadHistory,
}: DemoInboxSheetProps) {
  const [localChecked, setLocalChecked] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const clock = computeDrillClock(run.serverStartEpochSec, nowMs, {
    superseded: run.noticeState === "SUPERSEDED",
  });
  const isExpired = run.noticeState === "EXPIRED" || clock.noticeState === "EXPIRED";
  const isResolved = run.caseState === "DRILL_RESOLVED";
  const packetRemainingSec = run.recheckPacket
    ? Math.max(0, Math.ceil((Date.parse(run.recheckPacket.expiresAtUtc) - nowMs) / 1000))
    : 0;

  const local = run.environment === "LOCAL_PREVIEW";
  const team = run.mode === "TEAM_PHONE";
  const owned = run.ownerState === "SUPERVISOR_CLAIMED" || run.ownerState === "DRIVER_ACKNOWLEDGED";
  const fresh = packetRemainingSec > 0 && run.recheckPacket?.boundVersion === run.version;
  const showAck =
    clock.canAcceptDriverAck &&
    run.noticeState === "ACTIVE" &&
    run.deliveryState === "BROWSER_ONLY" &&
    run.ownerState === "AWAITING_DRIVER";
  const supervisorReviewActive =
    run.ownerState === "SUPERVISOR_DUE" ||
    run.ownerState === "SUPERVISOR_CLAIMED" ||
    run.caseState === "NEEDS_REVIEW";
  const canSummarize =
    !isResolved &&
    Boolean(onSummarizeShift) &&
    (supervisorDesk
      ? run.ownerState === "SUPERVISOR_DUE" || run.ownerState === "SUPERVISOR_CLAIMED"
      : supervisorReviewActive);
  const resolveRefusal =
    policyDecision && policyDecision.action === "ResolveDrill" && policyDecision.verdict !== "ALLOW"
      ? policyDecision
      : null;
  const redundantDenyAlert = Boolean(resolveRefusal && lastError === resolveRefusal.plainReason);

  const handleToggleHistory = () => {
    const next = !historyOpen;
    setHistoryOpen(next);
    if (next && supervisorDesk && onReadHistory) {
      onReadHistory();
    }
  };

  return (
    <section
      aria-label={team ? "Team supervisor inbox" : "Browser rehearsal inbox and supervisor desk"}
      className="mt-3 border-y bg-card px-3 py-4 sm:px-5"
    >
      {!team && !isResolved && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#33414C] pb-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Simulated rehearsal role"
              className="inline-flex flex-wrap rounded border border-[#33414C] bg-[#0B1015] p-0.5"
            >
              <button
                type="button"
                aria-pressed={activeRole === "driver"}
                onClick={() => onChangeRole("driver")}
                className={cn(
                  "flex min-h-11 items-center gap-2 rounded px-3 text-xs font-semibold transition-colors",
                  activeRole === "driver"
                    ? "bg-[#F6F7F4] text-[#0B1015]"
                    : "text-[#ACBFCC] hover:text-[#F6F7F4]",
                )}
              >
                <Smartphone className="size-3.5" aria-hidden="true" />
                {lang === "hi" ? "ड्राइवर डेमो इनबॉक्स" : "Driver demo inbox"}
              </button>
              <button
                type="button"
                aria-pressed={activeRole === "supervisor"}
                onClick={() => onChangeRole("supervisor")}
                className={cn(
                  "flex min-h-11 items-center gap-2 rounded px-3 text-xs font-semibold transition-colors",
                  activeRole === "supervisor"
                    ? "bg-[#FF4D8B] text-[#0B1015]"
                    : "text-[#ACBFCC] hover:text-[#F6F7F4]",
                )}
              >
                <UserCheck className="size-3.5" aria-hidden="true" />
                {lang === "hi" ? "सुपरवाइज़र व्यू" : "Supervisor view"}
                {run.ownerState === "SUPERVISOR_DUE" && (
                  <span className="tabular-mono rounded bg-[#0B1015] px-1.5 py-0.5 text-[10px] text-[#FF4D8B]">
                    1 DUE
                  </span>
                )}
              </button>
            </div>

            <span className="text-sm text-muted-foreground">Browser rehearsal · no phone message</span>
          </div>

          {local && (
            <div className="flex flex-wrap items-center gap-2">
              {!isResolved && clock.elapsedRealSec < 35 && (
                <button
                  type="button"
                  onClick={() => onFastForwardSec(35)}
                  className="tabular-mono flex min-h-11 items-center gap-1.5 rounded border border-[#33414C] bg-[#0B1015] px-2.5 text-xs text-[#80BDFF] hover:border-[#80BDFF]"
                >
                  <FastForward className="size-3.5" aria-hidden="true" />
                  Jump T+35s (Escalate)
                </button>
              )}
              {!isResolved && !isExpired && (
                <button
                  type="button"
                  onClick={() => onFastForwardSec(90)}
                  className="tabular-mono flex min-h-11 items-center gap-1.5 rounded border border-[#33414C] bg-[#0B1015] px-2.5 text-xs text-[#FF4D8B] hover:border-[#FF4D8B]"
                >
                  <Clock className="size-3.5" aria-hidden="true" />
                  Jump T+90s (05:30 Expire)
                </button>
              )}
              <button
                type="button"
                onClick={onResetRun}
                className="tabular-mono min-h-11 rounded border border-[#33414C] px-2.5 text-xs text-[#ACBFCC] hover:border-[#F6F7F4] hover:text-[#F6F7F4]"
              >
                New drill
              </button>
            </div>
          )}
        </div>
      )}

      {lastError && !redundantDenyAlert && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {displayMessage(lastError)}
        </p>
      )}
      {!team && !isResolved && activeRole === "driver" ? (
        <div className="mt-4 flex flex-col gap-4">
          {isExpired ? (
            <div className="kg-expired-pattern rounded-md border-2 border-dashed border-[#FF4D8B] bg-[#0B1015] p-4">
              <div className="flex items-center gap-2 text-[#FF4D8B]">
                <Clock className="size-5 shrink-0" aria-hidden="true" />
                <span className="tabular-mono text-sm font-bold uppercase tracking-wider">
                  EXPIRED AT 05:30 IST · 15 DEC 2025
                </span>
              </div>
              <p className="mt-2 text-sm text-[#F6F7F4]">
                {isResolved
                  ? "Drill resolved · no departure authorized."
                  : "Actionable driver copy, audio playback, and acknowledgement are removed. The hold is still open - ask the duty supervisor."}
              </p>
              {run.driverAckedAtUtc && (
                <p className="tabular-mono mt-2 text-xs text-[#6EE750]">
                  Recorded history: Driver acknowledged prior to cutoff ({run.driverAckedAtUtc}).
                </p>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onChangeRole("supervisor")}
                  className="min-h-[44px] rounded bg-[#FF4D8B] px-4 text-sm font-semibold text-[#0B1015] hover:opacity-95"
                >
                  Open supervisor view →
                </button>
                <a
                  href="https://mausam.imd.gov.in/responsive/districtWiseWarningGIS.php"
                  target="_blank"
                  rel="noreferrer"
                  className="min-h-[44px] inline-flex items-center text-sm text-[#80BDFF] underline-offset-4 hover:underline"
                >
                  Current IMD warnings ↗
                </a>
              </div>
            </div>
          ) : (
            <>
              <div className="rounded-md border border-[#33414C] bg-[#0B1015] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="tabular-mono text-xs font-semibold text-[#FF6200]">
                    {run.shortLabel} · EDITION {run.edition}
                  </span>
                  <span className="tabular-mono text-xs text-[#ACBFCC]">
                    {clock.canAcceptDriverAck
                      ? `Driver ACK window: ${clock.ackRemainingRealSec} s left`
                      : "35 s ACK deadline passed"}
                  </span>
                </div>

                <p className="mt-2 text-sm leading-relaxed text-[#F6F7F4]">
                  {lang === "hi" ? notice.hi.caption : notice.en.caption}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {run.ownerState === "DRIVER_ACKNOWLEDGED" ? (
                  <div className="flex items-center gap-2 rounded-md border border-[#6EE750]/60 bg-[#6EE750]/10 px-4 py-2.5 text-sm font-semibold text-[#6EE750]">
                    <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                    Driver acknowledged while parked · HOLD stays active until supervisor review
                  </div>
                ) : showAck ? (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={onDriverAck}
                    className="min-h-12 rounded bg-primary px-5 text-sm font-bold text-primary-foreground hover:brightness-110"
                  >
                    {lang === "hi" ? notice.hi.ackButtonLabel : notice.en.ackButtonLabel}
                  </button>
                ) : (
                  <p className="text-sm text-muted-foreground" role="status">
                    {run.deliveryState === "PENDING" && clock.canAcceptDriverAck
                      ? "Waiting for browser delivery…"
                      : "Driver acknowledgement closed."}
                  </p>
                )}

                <button
                  type="button"
                  onClick={() => onChangeRole("supervisor")}
                  className="min-h-[48px] rounded border border-[#33414C] bg-transparent px-4 text-sm font-medium text-[#F6F7F4] hover:border-[#80BDFF]"
                >
                  Open supervisor view →
                </button>
              </div>

              <div className="mt-1 rounded border border-[#33414C] bg-[#111820] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="tabular-mono text-[11px] uppercase text-[#ACBFCC]">
                    {local ? "Browser speech preview" : "Cached Polly sample · 15 Dec 2025"}
                  </span>
                  <button
                    type="button"
                    disabled={disabled && !audioPlaying}
                    onClick={onToggleAudio}
                    className="flex min-h-11 items-center gap-1.5 rounded border border-[#33414C] bg-[#0B1015] px-3 text-xs font-medium text-[#F6F7F4] hover:border-[#80BDFF]"
                  >
                    {audioPlaying ? (
                      <>
                        <VolumeX className="size-3.5 text-[#FF6200]" aria-hidden="true" />
                        Stop preview
                      </>
                    ) : (
                      <>
                        <Volume2 className="size-3.5 text-[#80BDFF]" aria-hidden="true" />
                        Play Hindi + English
                      </>
                    )}
                  </button>
                </div>
                <p lang="hi" className="font-hi-text mt-2 text-sm text-[#F6F7F4]">
                  “{notice.hi.voiceScript}”
                </p>
                <p className="mt-1.5 text-xs text-[#ACBFCC]">“{displayMessage(notice.en.voiceScript)}”</p>
              </div>
            </>
          )}
        </div>
      ) : (
        /* Supervisor View */
        <div className={cn("flex flex-col gap-4", !team && "mt-4")}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="tabular-mono text-xs uppercase tracking-wider text-[#FF4D8B]">
                DUTY SUPERVISOR INBOX · BUS {run.shortLabel}
              </p>
              <h3 className="mt-1 text-xl font-bold text-[#F6F7F4]">
                {isResolved
                  ? "Drill resolved · no departure authorized"
                  : run.ownerState === "SUPERVISOR_DUE" || (run.caseState === "NEEDS_REVIEW" && !owned)
                    ? "Y-05 needs you"
                    : run.ownerState === "SUPERVISOR_CLAIMED"
                      ? "Y-05 claimed · ready for verified recheck"
                      : run.ownerState === "DRIVER_ACKNOWLEDGED"
                        ? "Driver acknowledged · review the later evidence"
                        : "Awaiting driver acknowledgement"}
              </h3>
              <p className="mt-1 text-xs text-[#ACBFCC]">
                Notice: <strong className="text-[#F6F7F4]">{isExpired ? "EXPIRED" : run.noticeState}</strong>{" "}
                · Owner: <strong className="text-[#F6F7F4]">{run.ownerState}</strong> · Case:{" "}
                <strong className="text-[#F6F7F4]">{run.caseState}</strong> · Original cutoff 05:30 IST
              </p>
            </div>

            {!isResolved &&
              (run.ownerState === "SUPERVISOR_DUE" || (run.caseState === "NEEDS_REVIEW" && !owned)) && (
                <button
                  type="button"
                  onClick={onSupervisorTake}
                  disabled={disabled}
                  className="min-h-[48px] rounded bg-[#FF4D8B] px-5 text-sm font-bold text-[#0B1015] hover:opacity-95"
                >
                  Take responsibility
                </button>
              )}
          </div>

          {supervisorReviewActive && (
            <div className="flex flex-col gap-3 border-t border-[#33414C] pt-3">
              <div className="flex flex-wrap items-center gap-2.5">
                {!isResolved && onSummarizeShift && (
                  <button
                    type="button"
                    disabled={!canSummarize || readingEvidence}
                    onClick={onSummarizeShift}
                    className="inline-flex min-h-11 items-center gap-2 rounded border border-[#33414C] bg-[#0B1015] px-3.5 text-xs font-semibold text-[#F6F7F4] transition-colors hover:border-[#D49AFF] hover:text-[#D49AFF] disabled:opacity-50"
                  >
                    <Sparkles className="size-3.5 text-[#D49AFF]" aria-hidden="true" />
                    Summarize for next shift
                  </button>
                )}

                <button
                  type="button"
                  aria-expanded={historyOpen}
                  disabled={readingEvidence && supervisorDesk}
                  onClick={handleToggleHistory}
                  className="inline-flex min-h-11 items-center gap-2 rounded border border-[#33414C] bg-[#0B1015] px-3.5 text-xs font-semibold text-[#80BDFF] transition-colors hover:border-[#80BDFF] disabled:opacity-50"
                >
                  <History className="size-3.5" aria-hidden="true" />
                  {historyOpen ? "Hide Step Functions history" : "Read Step Functions history"}
                </button>

                {readingEvidence && (
                  <span role="status" className="tabular-mono text-xs text-[#ACBFCC]">
                    Reading AWS evidence…
                  </span>
                )}
              </div>

              {evidenceError && (
                <p role="alert" className="text-xs font-medium text-[#FF4D8B]">
                  {evidenceError}
                </p>
              )}

              {dutyBrief && (
                <div
                  role="status"
                  aria-live="polite"
                  className="rounded-md border border-[#D49AFF]/55 bg-[#0B1015] p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="tabular-mono inline-flex items-center gap-1.5 rounded border border-[#D49AFF]/45 bg-[#D49AFF]/10 px-2 py-0.5 text-[11px] font-semibold text-[#D49AFF]">
                      <Sparkles className="size-3" aria-hidden="true" />
                      {supervisorDesk
                        ? `${dutyBrief.status} · ${dutyBrief.elapsedMs} ms`
                        : `${dutyBrief.status} · local clause preview`}
                    </span>
                    <span className="tabular-mono text-[11px] text-[#ACBFCC]">
                      v{dutyBrief.recordVersion} ·{" "}
                      {supervisorDesk
                        ? dutyBrief.status === "VERIFIED_SELECTION"
                          ? "Strands + Nova Lite"
                          : "Deterministic template"
                        : "Live Bedrock is IAM-only on /supervisor (private operator desk with a local IAM bridge to Mumbai Lambda)"}
                    </span>
                  </div>
                  <p className="mt-2 text-sm font-medium text-[#F6F7F4]">{dutyBrief.text}</p>
                  <p className="mt-1 text-xs text-[#ACBFCC]">{dutyBrief.detail}</p>
                </div>
              )}

              {historyOpen && (
                <div className="rounded-md border border-[#33414C] bg-[#0B1015] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#33414C] pb-2">
                    <span className="tabular-mono text-[11px] font-semibold uppercase tracking-wider text-[#80BDFF]">
                      {supervisorDesk
                        ? `Step Functions Execution History (${workflowHistory?.length ?? 0})`
                        : `Recorded Workflow Events (${run.events.length})`}
                    </span>
                    {supervisorDesk && onReadHistory ? (
                      <button
                        type="button"
                        disabled={readingEvidence}
                        onClick={onReadHistory}
                        className="tabular-mono min-h-9 rounded border border-[#33414C] px-2.5 text-[11px] text-[#80BDFF] hover:border-[#80BDFF]"
                      >
                        Refresh history
                      </button>
                    ) : (
                      <span className="tabular-mono text-[11px] text-[#ACBFCC]">
                        GetExecutionHistory is IAM-only on /supervisor (private operator desk). This view shows recorded case events.
                      </span>
                    )}
                  </div>

                  {supervisorDesk ? (
                    workflowHistory && workflowHistory.length > 0 ? (
                      <ol className="mt-2 max-h-56 divide-y divide-[#33414C]/70 overflow-auto text-xs">
                        {workflowHistory.map((entry, idx) => (
                          <li key={idx} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
                            <time className="tabular-mono text-[#ACBFCC]">
                              {formatIstTime(Date.parse(entry.timestampUtc), true)}
                            </time>
                            <span className="tabular-mono font-semibold text-[#F6F7F4]">{entry.type}</span>
                            {entry.state && <span className="tabular-mono text-[#80BDFF]">{entry.state}</span>}
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p className="mt-2 text-xs text-[#ACBFCC]">
                        {readingEvidence ? "Loading redacted Step Functions timeline…" : "No workflow history recorded yet."}
                      </p>
                    )
                  ) : (
                    <ol className="mt-2 max-h-56 divide-y divide-[#33414C]/70 overflow-auto text-xs">
                      {run.events.map((evt) => (
                        <li key={evt.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-1.5">
                          <div className="flex flex-wrap items-center gap-x-2.5">
                            <time className="tabular-mono text-[#ACBFCC]">{evt.timestampIstLabel}</time>
                            <span className="font-semibold text-[#F6F7F4]">{displayMessage(evt.title)}</span>
                          </div>
                          <span className="tabular-mono text-[11px] text-[#80BDFF]">{evt.actor}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              )}
            </div>
          )}

          {!isResolved && !owned && resolveRefusal && (
            <div
              ref={policyRef}
              role="status"
              aria-live="polite"
              className="rounded-md border border-[#FF4D8B]/80 bg-[#FF4D8B]/12 p-3.5 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="tabular-mono inline-flex items-center gap-1.5 font-bold text-[#F6F7F4]">
                  <ShieldAlert className="size-4 shrink-0 text-[#FF4D8B]" aria-hidden="true" />
                  {resolveRefusal.source === "AVP" ? "Amazon Verified Permissions (Cedar)" : "Preview"} · {resolveRefusal.action} →{" "}
                  <span className="text-[#FF4D8B]">{resolveRefusal.verdict}</span>
                </span>
                {resolveRefusal.determiningAliases.length > 0 && (
                  <span className="tabular-mono break-words text-[11px] text-[#F6F7F4]/90">
                    {resolveRefusal.determiningAliases.join(", ")}
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-sm font-medium text-[#F6F7F4]">{displayMessage(resolveRefusal.plainReason)}</p>
              <p className="tabular-mono mt-1 text-[11px] text-[#ACBFCC]">
                {resolveRefusal.source === "AVP"
                  ? `Amazon Verified Permissions · ${resolveRefusal.latencyMs} ms · ${formatIstTime(Date.parse(resolveRefusal.evaluatedAtUtc), true)}`
                  : "Local Cedar policy simulation"}
              </p>
            </div>
          )}

          {!isResolved && owned && (
            <div className="rounded-md border border-[#33414C] bg-[#0B1015] p-4">
              <p className="tabular-mono text-xs uppercase tracking-wider text-[#ACBFCC]">
                Supervised Recovery Gate (Cedar ResolveDrill)
              </p>
              <div className="mt-3 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-[#ACBFCC]">
                    {fresh && run.recheckPacket ? (
                      <span className="text-[#6EE750]">
                        Loaded archive pair: {run.recheckPacket.firstSliceLabel} &amp;{" "}
                        {run.recheckPacket.secondSliceLabel} · valid {packetRemainingSec} s
                      </span>
                    ) : (
                      <span>
                        {run.recheckPacket
                          ? "Evidence is stale. Reload and confirm the recheck again."
                          : "Load the later archive evidence to review the Mathura hold. Both hours passed the weather checks at all four stops."}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={onLoadRecheck}
                    disabled={disabled}
                    className="min-h-11 rounded border border-[#0578FF] bg-[#0578FF]/15 px-3.5 text-xs font-semibold text-[#80BDFF] hover:bg-[#0578FF]/25"
                  >
                    Load two later cleared weather hours (11:30 &amp; 12:30 IST)
                  </button>
                </div>

                <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-xs text-[#F6F7F4]">
                  <input
                    type="checkbox"
                    disabled={disabled || !fresh}
                    checked={fresh && localChecked}
                    onChange={(e) => setLocalChecked(e.target.checked)}
                    className="size-4 accent-[#FF6200]"
                  />
                  Confirm simulated local corridor recheck before resolving this training drill
                </label>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onResolve(fresh && localChecked)}
                    disabled={disabled}
                    className="min-h-[48px] rounded bg-[#FF6200] px-5 text-sm font-bold text-[#0B1015] hover:bg-[#ff741f] disabled:opacity-50"
                  >
                    Request Cedar ResolveDrill
                  </button>
                  <span className="text-xs text-[#ACBFCC]">
                    {fresh && localChecked
                      ? local
                        ? "Ready to simulate the Cedar ResolveDrill evaluation."
                        : "Ready to submit live Cedar ResolveDrill evaluation."
                      : local
                        ? "Clickable anytime. Early attempts simulate a Cedar ResolveDrill check and return DENY."
                        : "Clickable anytime. Early attempts invoke Amazon Verified Permissions (Cedar) for ResolveDrill and return DENY."}
                  </span>
                </div>

                {resolveRefusal && (
                  <div
                    ref={policyRef}
                    role="status"
                    aria-live="polite"
                    className="mt-1 rounded-md border border-[#FF4D8B]/80 bg-[#FF4D8B]/12 p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="tabular-mono inline-flex items-center gap-1.5 font-bold text-[#F6F7F4]">
                        <ShieldAlert className="size-4 shrink-0 text-[#FF4D8B]" aria-hidden="true" />
                        {resolveRefusal.source === "AVP" ? "Amazon Verified Permissions (Cedar)" : "Preview"} · {resolveRefusal.action} →{" "}
                        <span className="text-[#FF4D8B]">{resolveRefusal.verdict}</span>
                      </span>
                      {resolveRefusal.determiningAliases.length > 0 && (
                        <span className="tabular-mono break-words text-[11px] text-[#F6F7F4]/90">
                          {resolveRefusal.determiningAliases.join(", ")}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-sm font-medium text-[#F6F7F4]">{displayMessage(resolveRefusal.plainReason)}</p>
                    <p className="tabular-mono mt-1 text-[11px] text-[#ACBFCC]">
                      {resolveRefusal.source === "AVP"
                        ? `Amazon Verified Permissions · ${resolveRefusal.latencyMs} ms · ${formatIstTime(Date.parse(resolveRefusal.evaluatedAtUtc), true)}`
                        : "Local Cedar policy simulation"}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {isResolved && (
            <div className="flex items-center gap-2.5 rounded-md border border-[#6EE750]/60 bg-[#6EE750]/10 px-4 py-3 text-sm font-semibold text-[#6EE750]">
              <ShieldCheck className="size-5 shrink-0" aria-hidden="true" />
              The original training notice is closed.
            </div>
          )}
        </div>
      )}
    </section>
  );
}
