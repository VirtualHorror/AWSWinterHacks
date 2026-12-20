import { randomBytes, createHash } from 'node:crypto'
import {
  RULES_V1 as rules, DrillRunSchema, computeDrillClock, formatIstTime, buildBilingualNotice,
  loadBundledDec15Fixture, normalizeArchiveSlice, evaluateCorridorGate, evaluateArchiveHindsight,
  type DrillRun, type LedgerEvent, type RecheckPacket, type PolicyDecision,
} from '@kohraguard/core'

export const iso = (ms:number) => new Date(ms).toISOString()
export const hash = (text:string) => createHash('sha256').update(text).digest('hex')
export const randomId = () => randomBytes(16).toString('base64url')
export const idPattern = /^[st][A-Za-z0-9_-]{22}$/
export const scenario = rules.historicalScenario
export const isTeam = (run:DrillRun) => run.mode === 'TEAM_PHONE'
export const closed = (run:DrillRun) => run.caseState === 'DRILL_RESOLVED'
export const owned = (run:DrillRun) => ['DRIVER_ACKNOWLEDGED','SUPERVISOR_CLAIMED'].includes(run.ownerState)
const { raw, meta } = loadBundledDec15Fixture()
const slice = normalizeArchiveSlice(raw,scenario.weatherSliceGmtKey,meta.retrievedAtUtc,'ARCHIVED_MODEL')
const assessment = evaluateCorridorGate(slice,{hasUnresolvedHold:false})
export const noticeFor = (receiptUrl?:string) => buildBilingualNotice({
  ...scenario, assessment, coachRunLabel:rules.coachRunLabel, isDrill:true, receiptUrl
})
export const historical = {
  environment:'AWS_SANDBOX', slice, assessment, notice:noticeFor(),
  hindsight:evaluateArchiveHindsight(raw,meta.retrievedAtUtc), fixtureMeta:meta
}

export class Problem extends Error {
  constructor(readonly status:number, readonly code:string, message:string, readonly decision?:PolicyDecision) {
    super(message)
  }
}
export function check(condition:unknown,status:number,code:string,message:string): asserts condition {
  if (!condition) throw new Problem(status,code,message)
}
export function errorResult(e:unknown) {
  const problem=e instanceof Problem ? e : new Problem(503,'UNAVAILABLE','Service unavailable. Refresh the case before retrying.')
  const {status,code,message,decision}=problem
  return {statusCode:status, data:{code,message,retrySafe:status>=500||status===429,decision}}
}

export function makeRun(mode:DrillRun['mode'],now:number):DrillRun {
  const team=mode==='TEAM_PHONE'
  const runId=(team?'t':'s')+randomId()
  const serverStartEpochSec=Math.floor(now/1000)
  const {ackDeadlineEpochSec,noticeEndEpochSec}=computeDrillClock(serverStartEpochSec,now)
  return {
    runId,shortLabel:'Y-05 · '+(team?'TEAM':'SBX')+'-'+runId.slice(-5).toUpperCase(),
    mode,coachRunLabel:rules.coachRunLabel,scenarioId:scenario.scenarioId,
    environment:team?'AWS_TEAM_DRILL':'AWS_SANDBOX',edition:1,version:1,
    serverStartEpochSec,ackDeadlineEpochSec,noticeEndEpochSec,
    noticeState:'ACTIVE',deliveryState:'PENDING',ownerState:'AWAITING_DRIVER',caseState:'OPEN',
    workflowOutcome:'RUNNING',driverAckedAtUtc:null,escalatedAtUtc:null,supervisorClaimedAtUtc:null,
    resolvedAtUtc:null,recheckPacket:null,lastPolicyDecision:null,events:[]
  }
}

export function at(run:DrillRun,now:number):DrillRun {
  const {noticeState}=computeDrillClock(run.serverStartEpochSec,now,{superseded:run.noticeState==='SUPERSEDED'})
  return {...run,noticeState}
}
export function project(run:DrillRun,now:number):DrillRun {
  // Zod strips every unknown field recursively, including storage-only attributes.
  const view=DrillRunSchema.parse(at(run,now))
  if(view.lastPolicyDecision) view.lastPolicyDecision.determiningPolicyIds=[]
  return view
}
export function canAck(run:DrillRun,now:number) {
  return !closed(run) && run.ownerState==='AWAITING_DRIVER' &&
    run.deliveryState===(isTeam(run)?'ACCEPTED':'BROWSER_ONLY') &&
    at(run,now).noticeState==='ACTIVE' && now < run.ackDeadlineEpochSec*1000
}
export const failed=(run:DrillRun)=>['UNCERTAIN','FAILED'].includes(run.deliveryState)
export function due(run:DrillRun,now:number) {
  return run.ownerState==='AWAITING_DRIVER' && !closed(run) &&
    (failed(run)||now>=run.ackDeadlineEpochSec*1000)
}
export function schedules(run:DrillRun,now=Date.now()) {
  return {runId:run.runId,ackAt:iso(run.ackDeadlineEpochSec*1000),endAt:iso(run.noticeEndEpochSec*1000),escalate:due(run,now)}
}
export function packetFor(run:DrillRun,now:number):RecheckPacket {
  const {firstSlice,secondSlice,qualifiedAtSecondSlice}=historical.hindsight.recoveryPair
  return {
    packetId:randomId(),runId:run.runId,boundVersion:run.version+1,
    loadedAtUtc:iso(now),expiresAtUtc:iso(now+rules.recheckPacketTtlSeconds*1000),
    firstSliceLabel:firstSlice.sliceIstLabel,secondSliceLabel:secondSlice.sliceIstLabel,
    minVisibilityM:Math.min(...[firstSlice,secondSlice].flatMap(s=>s.slice.areas.map(a=>a.visibilityM??0))),
    holdPresent:!qualifiedAtSecondSlice,coverageComplete:firstSlice.slice.valid && secondSlice.slice.valid,
    localConfirmationChecked:false
  }
}
export function evidenceFor(run:DrillRun,packetId:string|undefined,now:number) {
  const packet=run.recheckPacket
  const valid=!!packet && packet.packetId===packetId && packet.runId===run.runId && packet.boundVersion===run.version
  return {
    hasRecheckEvidence:valid,
    recheckIsFresh:valid && now>=Date.parse(packet.loadedAtUtc) && now<Date.parse(packet.expiresAtUtc),
    coverageComplete:valid?packet.coverageComplete:slice.valid,
    holdStillPresent:valid?packet.holdPresent:assessment.decision==='HOLD'
  }
}

export function transition(run:DrillRun,now:number,changes:Partial<DrillRun>,kind:string,title:string,
  decision?:PolicyDecision,source:LedgerEvent['source']='WORKFLOW',detail?:string):DrillRun {
  const seq=run.version+1
  const event:LedgerEvent={
    id:'evt-'+seq,seq,timestampUtc:iso(now),timestampIstLabel:formatIstTime(now,true),
    actor:source==='WORKFLOW'?'Step Functions':source.replaceAll('_',' '),source,kind,title,
    detail:detail??decision?.plainReason??title,
    ...(decision?{latencyMs:decision.latencyMs,policyVerdict:decision.verdict,policyAlias:decision.determiningAliases[0]}:{})
  }
  return {...at(run,now),...changes,version:seq,lastPolicyDecision:decision??run.lastPolicyDecision,
    events:[...run.events,event]}
}
