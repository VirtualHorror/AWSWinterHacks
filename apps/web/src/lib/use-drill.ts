import { useCallback, useEffect, useRef, useState } from "react";
import { type DrillRun, type DutyBriefResult, type PolicyDecision } from "@kohraguard/core";
import {
  createDrillClient,
  fetchHistoricalCorridor,
  getHistoricalPreview,
  isNewerSnapshot,
  RequestError,
  runBoundedDutyBriefPreview,
  runDriverAck,
  runLoadRecheckPacket,
  runResolveDrill,
  runSupervisorTakeReview,
  runTryEarlyClose,
  startBrowserDrill,
  syncDrillClock,
  type BoardRoute,
  type DrillAction,
  type Snapshot,
  type WorkflowEntry,
} from "./api-client";

type Command = DrillAction | "START" | "TRY_CLOSE";
type BriefMode = Parameters<typeof runBoundedDutyBriefPreview>[1];

function rehearse(command: Command, now: number, run: DrillRun | null, checked: boolean) {
  if (command === "START") return { run: startBrowserDrill(now) };
  if (command === "TRY_CLOSE") return runTryEarlyClose(run, now);
  if (!run) throw new Error("No drill.");
  switch (command) {
    case "ACKNOWLEDGE":
      return runDriverAck(run, now);
    case "TAKE_REVIEW":
      return runSupervisorTakeReview(run, now);
    case "LOAD_RECHECK":
      return { run: runLoadRecheckPacket(run, now) };
    case "RESOLVE":
      return runResolveDrill(run, now, checked);
  }
}

function failureMessage(error: unknown) {
  return error instanceof RequestError ? error.message : "No response confirmed. Check the current status.";
}

// This hook is mounted once per route. A receipt never inherits an owner's browser session.
export function useDrill(route: BoardRoute) {
  const [client] = useState(() => createDrillClient(route));
  const desk = route.view === "dispatch" || route.view === "supervisor";
  const receipt = route.view === "receipt";
  const [historical, setHistorical] = useState(getHistoricalPreview);
  const [connecting, setConnecting] = useState(true);
  const [local, setLocal] = useState(false);
  const [run, setRun] = useState<DrillRun | null>(null);
  const [stalled, setStalled] = useState(false);
  const [armed, setArmed] = useState<boolean>();
  const [evidenceError, setEvidenceError] = useState<string>();
  const [lastRead, setLastRead] = useState<number>();
  const [statusError, setStatusError] = useState<string>();
  const [error, setError] = useState<string>();
  const [limitReached, setLimitReached] = useState(false);
  const [busy, setBusy] = useState(false);
  const [policy, setPolicy] = useState<PolicyDecision | null>(null);
  const [brief, setBrief] = useState<DutyBriefResult | null>(null);
  const [history, setHistory] = useState<WorkflowEntry[]>();
  const [now, setNow] = useState(Date.now);
  const [refresh, setRefresh] = useState(0);

  const latest = useRef<Snapshot | null>(null);
  const busyRef = useRef(false);
  const generation = useRef(0);
  const clock = useRef({ epoch: Date.now(), monotonic: performance.now(), wall: Date.now() });
  const anchorClock = (ms: number) => {
    clock.current = { epoch: ms, monotonic: performance.now(), wall: Date.now() };
    setNow(ms);
  };
  const time = () => {
    const c = clock.current;
    return c.epoch + Math.max(performance.now() - c.monotonic, Date.now() - c.wall);
  };

  useEffect(() => {
    let ignore = false;
    fetchHistoricalCorridor()
      .then(
        (data) => {
          if (!ignore) setHistorical(data);
        },
        () => {
          if (!ignore && !desk && !receipt) setLocal(true);
        },
      )
      .finally(() => {
        if (!ignore) setConnecting(false);
      });
    return () => {
      ignore = true;
    };
  }, [desk, receipt]);

  const accept = useCallback((data: Snapshot) => {
    const prev = latest.current;
    if (!isNewerSnapshot(prev, data)) return;
    const otherRun = data.run?.runId !== prev?.run?.runId;
    if (data.run?.noticeState !== prev?.run?.noticeState) setBrief(null);
    if (otherRun) {
      setHistory(undefined);
      setBrief(null);
      setError(undefined);
      setEvidenceError(undefined);
    }
    if (otherRun || data.run?.version !== prev?.run?.version) setPolicy(null);
    latest.current = data;
    // A slow read must not reopen a cutoff between polls.
    anchorClock(prev && !otherRun ? Math.max(time(), data.serverNowMs) : data.serverNowMs);
    if (typeof data.stalled === "boolean") setStalled(data.stalled);
    if (typeof data.armed === "boolean") setArmed(data.armed);
    setLastRead(Date.now());
    setStatusError(undefined);
    setRun(data.run);
  }, []);

  const runId = run?.runId;
  const resolved = run?.caseState === "DRILL_RESOLVED";
  const settled = resolved && run.workflowOutcome !== "RUNNING";
  const quiet = !run || resolved || run.noticeState === "EXPIRED";

  useEffect(() => {
    if (local || (!desk && (settled || (!runId && !receipt)))) return;
    let disposed = false;
    let pending = false;
    let timeout = 0;
    const poll = async () => {
      if (disposed || pending || document.hidden) return;
      window.clearTimeout(timeout);
      pending = true;
      const token = generation.current;
      const stale = () => disposed || token !== generation.current;
      let wait = quiet ? 5000 : 2000;
      try {
        if (busyRef.current) return;
        let data = await client.status(desk ? undefined : runId);
        if (stale()) return;
        // Once the active pointer clears, read the last run by ID to show its final outcome.
        if (desk && !data.run && runId) {
          if (settled) {
            data = { ...data, run: latest.current?.run ?? null };
          } else {
            const result = await client.status(runId);
            data = { ...result, armed: data.armed };
          }
        }
        if (!stale()) accept(data);
      } catch (e) {
        if (stale()) return;
        setStatusError(failureMessage(e));
        setArmed(undefined);
        wait = e instanceof RequestError && e.status === 404 && receipt ? 0 : 5000;
      } finally {
        pending = false;
        if (!disposed && wait) timeout = window.setTimeout(poll, wait);
      }
    };
    void poll();
    document.addEventListener("visibilitychange", poll);
    window.addEventListener("focus", poll);
    return () => {
      disposed = true;
      window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", poll);
      window.removeEventListener("focus", poll);
    };
  }, [accept, client, desk, local, quiet, receipt, refresh, runId, settled]);

  useEffect(() => {
    if (!runId || resolved) return;
    const tick = () => {
      const current = time();
      setNow(current);
      // Never synthesize ownership, workflow events or policies for a server run.
      if (local) setRun((prev) => prev && syncDrillClock(prev, current));
    };
    const interval = window.setInterval(tick, 250);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [local, runId, resolved]);

  const disabled = connecting || busy || receipt || !!statusError || (desk && !lastRead);
  async function command(cmd: Command, checked = false) {
    if (disabled || busyRef.current || (cmd === "START" && desk && armed !== true)) return false;
    setError(undefined);
    setLimitReached(false);
    setPolicy(null);
    if (local) {
      const ms = cmd === "START" ? Date.now() : time();
      const result = rehearse(cmd, ms, run, checked);
      anchorClock(ms);
      setRun(result.run);
      if ("decision" in result && result.decision) setPolicy(result.decision);
      if (cmd === "START") setBrief(null);
      return true;
    }

    busyRef.current = true;
    generation.current++;
    setBusy(true);
    try {
      const result =
        cmd === "START"
          ? await client.start()
          : cmd === "TRY_CLOSE"
            ? await client.tryClose(runId)
            : run
              ? await client.act(run, cmd, checked)
              : null;
      if (!result) return false;
      accept(result);
      setPolicy(result.decision ?? null);
      return true;
    } catch (e) {
      setError(failureMessage(e));
      if (e instanceof RequestError && e.status === 429 && cmd === "START" && !desk && !run) {
        setLimitReached(true);
      }
      if (e instanceof RequestError) setPolicy(e.decision ?? null);
      setRefresh((n) => n + 1);
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function jump(seconds: number) {
    if (!local || !run) return;
    const ms = Math.max(time(), (run.serverStartEpochSec + seconds) * 1000);
    anchorClock(ms);
    setRun(syncDrillClock(run, ms));
  }

  const [readingEvidence, setReadingEvidence] = useState(false);
  async function loadEvidence(kind: "brief" | "history", preview: BriefMode = "VERIFIED") {
    if (!run || readingEvidence || receipt) return;
    setReadingEvidence(true);
    setEvidenceError(undefined);
    try {
      if (kind === "history") {
        const entries = await client.history(run.runId);
        if (latest.current?.run?.runId === run.runId) setHistory(entries);
      } else if (local || route.view !== "supervisor") {
        setBrief(runBoundedDutyBriefPreview(run, preview));
      } else {
        const result = await client.brief(run.runId);
        if (latest.current?.run?.runId === run.runId && result.recordVersion === latest.current.run.version) {
          setBrief(result);
        } else setEvidenceError("The drill changed. Request an updated summary.");
      }
    } catch (e) {
      setEvidenceError(failureMessage(e));
    } finally {
      setReadingEvidence(false);
    }
  }

  return {
    historical,
    connecting,
    local,
    desk,
    receipt,
    run,
    now,
    armed,
    stalled,
    lastRead,
    statusError,
    error,
    fallback: limitReached
      ? () => {
          setLocal(true);
          setPolicy(null);
          setLimitReached(false);
          setError(undefined);
        }
      : undefined,
    disabled,
    busy,
    command,
    jump,
    policy: policy ?? run?.lastPolicyDecision ?? null,
    receiptUrl: runId && !local && !receipt ? client.receiptUrl(runId) : undefined,
    brief: brief?.recordVersion === run?.version ? brief : null,
    history,
    readingEvidence,
    loadEvidence,
    evidenceError,
  };
}
