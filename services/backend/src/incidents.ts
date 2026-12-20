import { SFNClient, StartExecutionCommand } from '@aws-sdk/client-sfn'
import { DrillActionRequestSchema, type DrillRun } from '@kohraguard/core'
import { authorize, requireAllow } from './avp.js'
import { at, canAck, check, closed, evidenceFor, hash, historical, iso, isTeam, makeRun, owned,
  packetFor, Problem, transition } from './domain.js'
import { atomic, bindings, cases, counter, day, get, pointer, read, rowFor, save, seconds, unique, type Item } from './storage.js'

const sfn=new SFNClient({maxAttempts:2})
export async function ownerRun(runId:string,session?:string) {
  const row=await read(runId)
  check(session ? !isTeam(row.run) && session===row.session : isTeam(row.run),
    403,'OWNER','Only the issuing desk can update this drill.')
  return row
}
async function start(run:DrillRun) {
  if(run.version!==1 || seconds()>=run.noticeEndEpochSec) return run
  const {runId}=run
  try {
    await sfn.send(new StartExecutionCommand({stateMachineArn:process.env.STATE_MACHINE_ARN!,
      name:runId,input:JSON.stringify({runId})}),{abortSignal:AbortSignal.timeout(2500)})
  } catch(e) {
    if(!(e instanceof Error && e.name==='ExecutionAlreadyExists'))
      throw new Problem(503,'PENDING_START','Start unconfirmed. Retry with the same operation.')
  }
  return run
}
export async function issue(operation:string,session?:string,armed=false) {
  const team=!session
  const group=team?'TEAM':'S'
  const opKey='OP#'+group+'#'+hash(operation)
  const replay=async()=>{
    const op=await get<{runId:string,session?:string}>(opKey)
    if(!op) return
    check(op.session===session,409,'OPERATION_CONFLICT','Operation already used.')
    return start((await ownerRun(op.runId,session)).run)
  }
  const previous=await replay()
  if(previous) return previous
  check(process.env.DRILLS_ENABLED==='true',503,'PAUSED','New drills are paused.')
  check(!team||armed,403,'UNARMED','Team sending is disabled.')
  check(historical.slice.valid && historical.assessment.decision==='HOLD',409,'PREVIEW','Hold preview unavailable.')
  const mode=team?'TEAM_PHONE':'BROWSER_SANDBOX'
  const decision=await authorize('IssueHold',makeRun(mode,Date.now()),{session,armed})
  requireAllow(decision)
  const now=Date.now()
  const draft=makeRun(mode,now)
  const run=transition({...draft,version:0},now,{},'ISSUED','Hold reserved. Delivery pending.',decision,'DISPATCH_DESK')
  const {runId}=run
  const row=rowFor(run,session)
  const lock:Item=team ? unique(bindings(),'ACTIVE',{runId}) : {
    Put:{TableName:cases(),Item:{pk:'S#LOCK#'+session,runId,ttl:run.noticeEndEpochSec},
      ConditionExpression:'attribute_not_exists(pk) OR #ttl <= :now',
      ExpressionAttributeNames:{'#ttl':'ttl'},ExpressionAttributeValues:{':now':seconds()}}
  }
  try {
    await atomic([unique(cases(),row.pk,row),unique(cases(),opKey,{runId,session,ttl:seconds()+(team?7:1)*day}),
      lock,counter(group,day,team?15:100),...team?[]:[counter(group,60,3)]])
  } catch(e) {
    if(!(e instanceof Problem)) throw e
    const existing=await replay()
    if(existing) return existing
    const active=await get(team?'ACTIVE':'S#LOCK#'+session,team?bindings():cases())
    if(active) throw new Problem(409,'ACTIVE','An active drill already exists.')
    throw new Problem(429,'LIMIT','Drill limit reached. Try later.')
  }
  return start(run)
}
export async function tryClose(id?:string,session?:string) {
  const run=id?(await ownerRun(id,session)).run:null
  const decision=await authorize('ResolveDrill',run??makeRun(session?'BROWSER_SANDBOX':'TEAM_PHONE',Date.now()),{session})
  if(decision.verdict==='UNAVAILABLE') requireAllow(decision)
  return {run,decision}
}

export function acknowledgement(run:DrillRun,now:number,decision:Awaited<ReturnType<typeof authorize>>) {
  check(canAck(run,now),410,'CUTOFF','Driver acknowledgement is no longer available.')
  return transition(run,now,{ownerState:'DRIVER_ACKNOWLEDGED',driverAckedAtUtc:iso(now)},
    'DRIVER_ACK','Driver acknowledged hold',decision,'DRIVER_INBOX')
}
export async function act(runId:string,input:unknown,session?:string) {
  const parsed=DrillActionRequestSchema.strict().safeParse(input)
  check(parsed.success,400,'ACTION','Invalid action.')
  const {action,expectedVersion,recheckPacketId,localConfirmationChecked}=parsed.data
  const row=await ownerRun(runId,session)
  const run=row.run
  check(expectedVersion===row.version && !closed(run),409,'VERSION','The case changed. Refresh before retrying.')
  switch(action){
    case 'ACKNOWLEDGE':{
      check(!!session,403,'DRIVER_ONLY','Only the bound driver can acknowledge.')
      check(canAck(run,Date.now()),410,'CUTOFF','Driver acknowledgement is unavailable.')
      const auth=await authorize('Acknowledge',run,{session})
      requireAllow(auth)
      return save(row,acknowledgement(run,Date.now(),auth))
    }
    case 'TAKE_REVIEW':{
      const auth=await authorize('TakeReview',run,{session})
      requireAllow(auth)
      check(run.ownerState==='SUPERVISOR_DUE'||(run.caseState==='NEEDS_REVIEW'&&!owned(run)),409,'OWNER','No pending handover.')
      const now=Date.now()
      return save(row,transition(run,now,{ownerState:'SUPERVISOR_CLAIMED',supervisorClaimedAtUtc:iso(now)},
        'CLAIMED','Supervisor took responsibility',auth,'SUPERVISOR_DESK'))
    }
    case 'LOAD_RECHECK':{
      check(owned(run),409,'OWNER','Acknowledge or take responsibility first.')
      const now=Date.now()
      if(run.recheckPacket?.boundVersion===run.version && now<Date.parse(run.recheckPacket.expiresAtUtc)) return run
      const packet=packetFor(run,now)
      return save(row,transition(run,now,{recheckPacket:packet},'RECHECK','Later archive loaded for 60 seconds',
        undefined,'SUPERVISOR_DESK','11:30 and 12:30 IST archive samples from 15 Dec 2025.'))
    }
    case 'RESOLVE':{
      const auth=await authorize('ResolveDrill',run,{session,packetId:recheckPacketId,confirmed:localConfirmationChecked})
      requireAllow(auth)
      const now=Date.now()
      const ev=evidenceFor(run,recheckPacketId,now)
      check(owned(run)&&ev.recheckIsFresh&&ev.coverageComplete&&!ev.holdStillPresent&&localConfirmationChecked,
        409,'RECHECK','Fresh evidence and a local confirmation are required.')
      const next=transition(run,now,{caseState:'DRILL_RESOLVED',resolvedAtUtc:iso(now),
        recheckPacket:{...run.recheckPacket!,localConfirmationChecked:true},
        noticeState:at(run,now).noticeState==='ACTIVE'?'SUPERSEDED':'EXPIRED'},
        'RESOLVED','Drill resolved. No departure authorized.',auth,'SUPERVISOR_DESK')
      const release:Item[]=isTeam(run)?[pointer(runId,true)]:
        now<run.noticeEndEpochSec*1000?[{Delete:{TableName:cases(),Key:{pk:'S#LOCK#'+session},
          ConditionExpression:'runId = :id',ExpressionAttributeValues:{':id':runId}}}]:[]
      return save(row,next,release)
    }
  }
}
