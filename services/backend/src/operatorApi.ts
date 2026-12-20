import { GetExecutionHistoryCommand,SFNClient } from '@aws-sdk/client-sfn'
import { LambdaClient,InvokeCommand } from '@aws-sdk/client-lambda'
import { buildDutyBriefInventory,buildFallbackDutyBrief,type DutyBriefResult } from '@kohraguard/core'
import { at,check,closed,errorResult,historical,Problem,scenario } from './domain.js'
import { snapshot } from './http.js'
import { act,issue,ownerRun,tryClose } from './incidents.js'
import { commandSchema } from './operatorContract.js'
import { settings } from './settings.js'
import { atomic,bindings,counter,day,get,read,seconds } from './storage.js'
import { fault } from './steps.js'
import { instrument } from './telemetry.js'

const sfn=new SFNClient({maxAttempts:2})
const lambda=new LambdaClient({maxAttempts:1})
const stateNames=new Set(['Notify','DeliveryFailed','WaitForDriverDeadline','CheckOwnership',
  'EscalationDue','Escalate','WaitForNoticeEnd','CheckReview','ReviewStatus','ReviewOutstanding',
  'Resolved','RecordFault','AutomationFailed'])

export async function history(runId:string) {
  await read(runId)
  const executionArn=process.env.STATE_MACHINE_ARN!.replace(':stateMachine:',':execution:')+':'+runId
  const {events}=await sfn.send(new GetExecutionHistoryCommand({executionArn,
    includeExecutionData:false,reverseOrder:true,maxResults:100}))
  return (events??[]).flatMap(e=>{
    const state=e.stateEnteredEventDetails?.name??e.stateExitedEventDetails?.name
    if(!e.type || !e.timestamp || (state&&!stateNames.has(state))) return []
    return [{type:e.type,state,timestampUtc:e.timestamp.toISOString()}]
  }).reverse()
}
async function brief(runId:string) {
  const run=at((await read(runId)).run,Date.now())
  check(!closed(run)&&run.ownerState.startsWith('SUPERVISOR_'),409,'CASE','No open supervisor review.')
  const facts={
    coachRunLabel:run.coachRunLabel,noticeState:run.noticeState,ownerState:run.ownerState,recordVersion:run.version,
    limitingAreaName:historical.assessment.limitingAreaName,limitingVisibilityM:historical.assessment.limitingVisibilityM,
    validUntilIst:scenario.validUntilTimeLabel
  }
  const start=Date.now()
  let result:DutyBriefResult
  try {
    await atomic([counter('BRIEF',60,4),counter('BRIEF',day,30)])
    const response=await lambda.send(new InvokeCommand({FunctionName:process.env.BRIEF_FUNCTION!,
      Payload:Buffer.from(JSON.stringify(facts))}),{abortSignal:AbortSignal.timeout(6500)})
    if(response.FunctionError || !response.Payload) throw new Error()
    result=JSON.parse(Buffer.from(response.Payload).toString())
  } catch {
    result=buildFallbackDutyBrief(buildDutyBriefInventory(facts),'TEMPLATE_DISABLED',Date.now()-start,'Composer unavailable or rate limited.')
  }
  const current=at((await read(runId)).run,Date.now())
  check(current.version===result.recordVersion&&run.version===current.version&&current.noticeState===run.noticeState,
    409,'STALE','Case changed. Request a fresh brief.')
  return result
}
// A lost StartExecution response can leave a durable pointer even if the workflow
// never ran. Reconcile only after the send window and the relevant timeout.
export async function operatorStatus(runId:string) {
  const row=await ownerRun(runId)
  const age=seconds()-row.run.serverStartEpochSec
  if(!closed(row.run) && row.run.workflowOutcome==='RUNNING' &&
    ((row.pendingStart && seconds()>=row.run.noticeEndEpochSec) || age>=180)) {
    await fault({runId})
    return ownerRun(runId)
  }
  return row
}
async function execute(input:unknown) {
  const parsed=commandSchema.safeParse(input)
  if(!parsed.success) throw new Problem(400,'COMMAND','Unknown operator command.')
  const cmd=parsed.data
  switch(cmd.command){
    case 'start':{
      const {armed}=await settings('team-send-armed')
      const issued=await issue(cmd.operationId,undefined,armed)
      const row=issued.version===1 && seconds()>=issued.noticeEndEpochSec ? await operatorStatus(issued.runId) : null
      return {...snapshot(row?.run??issued),armed}
    }
    case 'status':{
      const [flag,active]=await Promise.all([settings('team-send-armed').catch(()=>({armed:false})),
        get<{runId:string}>('ACTIVE',bindings())])
      const id=cmd.runId??active?.runId
      const row=id?await operatorStatus(id):null
      const age=row&&!closed(row.run)?Math.max(0,seconds()-row.run.serverStartEpochSec):0
      process.stdout.write(JSON.stringify({_aws:{Timestamp:Date.now(),CloudWatchMetrics:[{
        Namespace:'KohraGuard',Dimensions:[[]],Metrics:[{Name:'UnresolvedAgeSeconds',Unit:'Seconds'}]
      }]},UnresolvedAgeSeconds:age})+'\n')
      return {...snapshot(row?.run??null),armed:flag.armed,stalled:!!row&&
        ((row.pendingStart&&age>12)||(row.run.workflowOutcome==='RUNNING'&&age>=180))}
    }
    case 'act':{
      const {runId,command,...action}=cmd
      return snapshot(await act(runId,action))
    }
    case 'tryClose':{
      const result=await tryClose(cmd.runId)
      return snapshot(result.run,result.decision)
    }
    case 'history':return {history:await history(cmd.runId)}
    case 'brief':return {brief:await brief(cmd.runId)}
  }
}
export const handler=instrument('operatorApi',async(input:unknown)=>{
  try{return {statusCode:200,data:await execute(input)}}
  catch(e){return errorResult(e)}
})
