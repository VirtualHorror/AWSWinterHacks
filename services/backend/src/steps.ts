import type { DrillRun } from '@kohraguard/core'
import { authorize, requireAllow } from './avp.js'
import { check, closed, due, iso, Problem, schedules, transition } from './domain.js'
import { read, save, type Row } from './storage.js'

type Input={runId:string}
async function update(id:string,apply:(row:Row)=>Promise<DrillRun>) {
  // A competing handler may have committed between AVP and the conditional write.
  for(let attempt=0;;attempt++) {
    const row=await read(id)
    try { return await apply(row) }
    catch(e) { if(!(e instanceof Problem && e.code==='CONFLICT') || attempt>=2) throw e }
  }
}
export async function checkOwnership({runId}:Input) {
  const {run}=await read(runId)
  check(Date.now()>=run.ackDeadlineEpochSec*1000,409,'EARLY','Ownership check not due.')
  return schedules(run)
}
export async function escalate({runId}:Input) {
  return schedules(await update(runId,async row=>{
    const {run}=row
    if(!due(run,Date.now())) return run
    const auth=await authorize('Escalate',run)
    requireAllow(auth)
    const now=Date.now()
    check(due(run,now),409,'EARLY','Escalation not due.')
    return save(row,transition(run,now,{ownerState:'SUPERVISOR_DUE',escalatedAtUtc:iso(now)},
      'ESCALATED','Supervisor inbox entry recorded',auth))
  }))
}
export async function review({runId}:Input) {
  const run=await update(runId,async row=>{
    const {run}=row
    if(run.workflowOutcome!=='RUNNING') return run
    const now=Date.now()
    check(now>=run.noticeEndEpochSec*1000,409,'EARLY','Review not due.')
    const done=closed(run)
    return save(row,transition(run,now,done?{workflowOutcome:'RESOLVED'}:
      {caseState:'NEEDS_REVIEW',workflowOutcome:'REVIEW_OUTSTANDING'},'CHECK_REVIEW',
      done?'Workflow finished with a resolved drill':'Notice expired. Supervisor review remains open.'))
  })
  return {runId,outstanding:run.workflowOutcome==='REVIEW_OUTSTANDING'}
}
export async function fault({runId}:Input) {
  await update(runId,async row=>{
    const {run}=row
    if(closed(run)||run.workflowOutcome==='FAULT') return run
    return save(row,transition(run,Date.now(),{caseState:'NEEDS_REVIEW',workflowOutcome:'FAULT',
      deliveryState:run.deliveryState==='PENDING'?'UNCERTAIN':run.deliveryState},
      'FAULT','Automation interrupted. Manual review needed.'))
  })
  return {runId}
}
