import { displayMessage } from "@/lib/display-copy";
import type { WorkflowEntry } from "@/lib/api-client";
import { type DrillRun, type DutyBriefResult, type PolicyDecision } from "@kohraguard/core";
import { KotoPipelineStrip, type PipelineTileState } from "@/components/koto/KotoGlyphs";
import { ShieldAlert, ShieldCheck, Sparkles, X } from "lucide-react";

interface ActivityDrawerProps {
  open: boolean;
  local: boolean;
  live: boolean;
  supervisor: boolean;
  history?: WorkflowEntry[];
  showHistory: boolean;
  loading: boolean;
  error?: string;
  onHistory: () => void;
  onClose: () => void;
  tiles: readonly PipelineTileState[];
  environmentLabel: string;
  run: DrillRun | null;
  lastPolicyDecision: PolicyDecision | null;
  dutyBrief: DutyBriefResult | null;
  onRunDutyBrief: (mode: "VERIFIED" | "SSM_DISABLED" | "MALFORMED_FALLBACK") => void;
}

export function ActivityDrawer({
  open,
  live,
  local,
  supervisor,
  history,
  showHistory,
  loading,
  error,
  onHistory,
  onClose,
  tiles,
  environmentLabel,
  run,
  lastPolicyDecision,
  dutyBrief,
  onRunDutyBrief,
}: ActivityDrawerProps) {
  if (!open) return null;
  const eligible =
    run &&
    run.caseState !== "DRILL_RESOLVED" &&
    (local ||
      (supervisor && (run.ownerState === "SUPERVISOR_DUE" || run.ownerState === "SUPERVISOR_CLAIMED")));

  return (
    <section
      id="aws-activity-drawer"
      aria-label="AWS activity and subsystem evidence"
      className="mt-4 rounded-md border border-[#33414C] bg-[#111820] p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#33414C] pb-4">
        <div>
          <h2 className="text-base font-bold text-[#F6F7F4]">
            {local ? "Preview activity" : "AWS activity"}
          </h2>
          <p className="mt-0.5 text-xs text-[#ACBFCC]">
            {live
              ? "Read-only model and screening results."
              : local
                ? "Local simulation only. No AWS calls or real delivery."
                : "Recorded drill events and authorization results."}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex min-h-[40px] items-center gap-1.5 rounded border border-[#33414C] bg-[#0B1015] px-3 text-xs font-medium text-[#ACBFCC] hover:border-[#80BDFF] hover:text-[#F6F7F4]"
        >
          <X className="size-3.5" aria-hidden="true" />
          Hide activity
        </button>
      </div>

      {/* Upgrade #3: Compact 6-Tile Koto Live AWS Pipeline Strip */}
      <div className="mt-4">
        <KotoPipelineStrip tiles={tiles} environmentLabel={environmentLabel} />
      </div>

      {!live && (
        <>
          <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-md border border-[#33414C] bg-[#0B1015] p-4">
              <h3 className="tabular-mono text-xs uppercase tracking-wider text-[#ACBFCC]">
                Drill status {run && `· ${run.shortLabel} · v${run.version}`}
              </h3>
              <dl className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <div>
                  <dt className="tabular-mono text-[11px] text-[#ACBFCC]">notice</dt>
                  <dd className="tabular-mono mt-0.5 font-semibold text-[#F6F7F4]">
                    {run?.noticeState ?? "PREVIEW"}
                  </dd>
                </div>
                <div>
                  <dt className="tabular-mono text-[11px] text-[#ACBFCC]">delivery</dt>
                  <dd className="tabular-mono mt-0.5 font-semibold text-[#F6F7F4]">
                    {run?.deliveryState ?? "-"}
                  </dd>
                </div>
                <div>
                  <dt className="tabular-mono text-[11px] text-[#ACBFCC]">owner</dt>
                  <dd className="tabular-mono mt-0.5 font-semibold text-[#F6F7F4]">
                    {run?.ownerState ?? "-"}
                  </dd>
                </div>
                <div>
                  <dt className="tabular-mono text-[11px] text-[#ACBFCC]">case</dt>
                  <dd className="tabular-mono mt-0.5 font-semibold text-[#F6F7F4]">
                    {run?.caseState ?? "-"}
                  </dd>
                </div>
                <div>
                  <dt className="tabular-mono text-[11px] text-muted-foreground">workflow outcome</dt>
                  <dd className="tabular-mono mt-0.5 font-semibold">{run?.workflowOutcome ?? "-"}</dd>
                </div>
              </dl>

              {lastPolicyDecision && (
                <div className="mt-4 border-t border-[#33414C] pt-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {lastPolicyDecision.verdict === "ALLOW" ? (
                      <ShieldCheck className="size-4 text-[#6EE750]" aria-hidden="true" />
                    ) : (
                      <ShieldAlert className="size-4 text-[#FF4D8B]" aria-hidden="true" />
                    )}
                    <span className="tabular-mono font-semibold text-[#F6F7F4]">
                      Cedar {lastPolicyDecision.action} → {lastPolicyDecision.verdict}
                    </span>
                    <span className="tabular-mono text-[11px] text-[#ACBFCC]">
                      {lastPolicyDecision.source === "AVP"
                        ? `Amazon Verified Permissions (Cedar) · ${lastPolicyDecision.latencyMs} ms`
                        : "Local simulation"}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#F6F7F4]">{displayMessage(lastPolicyDecision.plainReason)}</p>
                  {lastPolicyDecision.determiningAliases.length > 0 && (
                    <p className="tabular-mono mt-1 text-[11px] text-[#80BDFF]">
                      Determining policy: {lastPolicyDecision.determiningAliases.join(", ")}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="rounded-md border bg-background p-4">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <Sparkles className="size-4" aria-hidden="true" />
                {local ? "Shift brief simulation" : "Optional shift brief"}
              </h3>
              <p className="mt-2 text-sm text-muted-foreground">
                {local
                  ? "Preview the approved clauses and fallback templates without using AI."
                  : !supervisor
                    ? "Only the team supervisor can request a summary after escalation."
                    : "Nova can select two approved clauses after escalation. A template is available if AI is off or unavailable."}
              </p>
              {(local || supervisor) && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!eligible || loading}
                    onClick={() => onRunDutyBrief("VERIFIED")}
                    className="min-h-11 rounded border px-3 text-sm hover:bg-accent"
                  >
                    {local ? "Preview selection" : "Summarize for next shift"}
                  </button>
                  {local && (
                    <>
                      <button
                        type="button"
                        disabled={!eligible}
                        onClick={() => onRunDutyBrief("SSM_DISABLED")}
                        className="min-h-11 rounded border px-3 text-sm hover:bg-accent"
                      >
                        Simulate AI off
                      </button>
                      <button
                        type="button"
                        disabled={!eligible}
                        onClick={() => onRunDutyBrief("MALFORMED_FALLBACK")}
                        className="min-h-11 rounded border px-3 text-sm hover:bg-accent"
                      >
                        Simulate invalid reply
                      </button>
                    </>
                  )}
                </div>
              )}
              {dutyBrief && run && (
                <div className="mt-3 rounded border border-[#33414C] bg-[#111820] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="tabular-mono text-[11px] font-semibold text-[#D49AFF]">
                      {dutyBrief.status} · {local ? "simulation" : `${dutyBrief.elapsedMs} ms`}
                    </span>
                    <span className="tabular-mono text-[11px] text-[#ACBFCC]">
                      v{dutyBrief.recordVersion}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs font-medium text-[#F6F7F4]">{dutyBrief.text}</p>
                  <p className="mt-1 text-[11px] text-[#ACBFCC]">{dutyBrief.detail}</p>
                </div>
              )}
            </div>
          </div>

          {showHistory && run && (
            <div className="mt-4">
              <button
                type="button"
                disabled={loading}
                onClick={onHistory}
                className="min-h-11 rounded border px-4 text-sm text-ring hover:bg-accent"
              >
                {history ? "Refresh" : "Read"} Step Functions history
              </button>
              {history?.length === 0 && <p className="mt-2 text-sm">No workflow history yet.</p>}
              {history && (
                <ol className="mt-2 max-h-72 divide-y overflow-auto">
                  {history.map((entry, i) => (
                    <li key={i} className="flex flex-wrap gap-x-4 py-2 text-sm">
                      <time className="tabular-mono text-muted-foreground">{entry.timestampUtc}</time>
                      {entry.type} {entry.state}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
          {loading && (
            <p role="status" className="mt-2 text-sm">
              Reading the latest evidence…
            </p>
          )}
          {error && (
            <p role="alert" className="mt-2 text-sm text-destructive">
              {error}
            </p>
          )}

          <div className="mt-5">
            <h3 className="tabular-mono text-xs uppercase tracking-wider text-[#ACBFCC]">
              {local ? "Simulated events" : "Recorded workflow events"} ({run?.events.length ?? 0})
            </h3>
            {run && run.events.length > 0 ? (
              <ol className="mt-2 divide-y divide-[#33414C] rounded-md border border-[#33414C] bg-[#0B1015]">
                {[...run.events].reverse().map((evt) => (
                  <li
                    key={evt.id}
                    className="flex flex-col gap-1 px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="tabular-mono text-[#ACBFCC]">{evt.timestampIstLabel}</span>
                        <span className="font-semibold text-[#F6F7F4]">{displayMessage(evt.title)}</span>
                        {evt.policyVerdict && (
                          <span
                            className="tabular-mono rounded px-1.5 py-0.5 text-[10px] font-bold"
                            style={{
                              backgroundColor:
                                evt.policyVerdict === "ALLOW"
                                  ? "rgba(110,231,80,0.16)"
                                  : "rgba(255,77,139,0.16)",
                              color: evt.policyVerdict === "ALLOW" ? "#6EE750" : "#FF4D8B",
                            }}
                          >
                            {evt.policyVerdict}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[#ACBFCC]">{displayMessage(evt.detail)}</p>
                      {evt.policyAlias && (
                        <p className="tabular-mono mt-1 text-xs text-ring">{evt.policyAlias}</p>
                      )}
                    </div>
                    <span className="tabular-mono shrink-0 text-[11px] text-[#ACBFCC]">{evt.actor}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-2 rounded-md border border-[#33414C] bg-[#0B1015] px-3.5 py-3 text-xs text-[#ACBFCC]">
                No workflow events to display.
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
