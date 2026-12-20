// Browser-only smoke. The only private commands are history and brief via the running desk.
// --test-switch temporarily disables an enabled AI switch, then restores its original value.
import { randomBytes } from 'node:crypto'
import { GetParameterCommand,PutParameterCommand,SSMClient } from '@aws-sdk/client-ssm'
import { setTimeout as sleep } from 'node:timers/promises'
import { DrillRunSchema,PolicyDecisionSchema,type DrillRun,type DutyBriefResult } from '@kohraguard/core'
import { config,outputs,safeMain } from './aws.js'
import { origin } from './desk-security.js'

const proof=randomBytes(32).toString('hex')
function ensure(value:unknown,reason:string):asserts value {
  if(!value){console.error('Check failed',reason);throw new Error()}
}
async function request(url:string,body?:object,extra?:Record<string,string>) {
  const response=await fetch(url,{signal:AbortSignal.timeout(16000),...(body?{
    method:'POST',headers:{'content-type':'application/json',...extra},body:JSON.stringify(body)
  }:{})})
  const data=await response.json().catch(()=>null)
  if(!response.ok||!data){
    const message=String(data?.code??'').match(/^[A-Z_]{1,40}$/)?.[0]??'UNEXPECTED_RESPONSE'
    console.error('HTTP',response.status,message)
    throw new Error()
  }
  return data
}
async function switches(brief:()=>Promise<DutyBriefResult>) {
  const ssm=new SSMClient(config)
  const Name='/kohraguard/ai-enabled'
  const current=async()=>(await ssm.send(new GetParameterCommand({Name}))).Parameter?.Value
  const original=await current()
  ensure(original==='true','AI disabled before test, left unchanged')
  const set=(Value:string)=>ssm.send(new PutParameterCommand({Name,Value,Type:'String',Overwrite:true}))
  try {
    await set('false')
    ensure((await brief()).status==='TEMPLATE_DISABLED','SSM switch did not disable composition')
  } finally {
    await set(original)
    ensure(await current()===original,'Restore AI switch')
    console.log('AI switch restored and verified')
  }
}
await safeMain(async()=>{
  const {site}=await outputs()
  console.log('Testing',site)
  const base=site+'/v1/'
  const call=(path:string,body?:object)=>request(base+path,body,{'x-kg-session':proof})
  const {nonce}=await request(origin+'/desk/session')
  const desk=(command:'brief'|'history',runId:string)=>request(origin+'/desk',{command,runId},{origin,'x-kg-desk':nonce})
  for(const mode of ['historical','live']){
    const weather=await call('corridor?mode='+mode)
    ensure(weather.environment==='AWS_SANDBOX' && weather.slice?.valid && weather.slice.areas.length===4,'Weather '+mode)
    ensure(weather.slice.provenance===(mode==='live'?'LIVE_MODEL':'ARCHIVED_MODEL'),'Provenance')
    console.log(mode,weather.slice.sliceIstDateLabel,weather.slice.sliceIstTimeLabel,weather.assessment.decision,
      weather.slice.areas.map((a:{visibilityM:number})=>a.visibilityM),'m',weather.latencyMs??0,'ms')
  }
  console.log('Early close')
  const avp=PolicyDecisionSchema.parse((await call('try-close',{})).decision)
  ensure(avp.source==='AVP' && avp.verdict==='DENY' && avp.determiningAliases.includes('forbid-resolve-hold-still-present'),'AVP veto')
  console.log('AVP',avp.verdict,avp.determiningAliases,avp.latencyMs,'ms')
  const redirect=await fetch(base+'voice',{redirect:'manual'})
  ensure(redirect.status===302&&redirect.headers.get('location')==='/audio/dec15-y05-kajal.mp3','Voice redirect')
  const voice=await fetch(base+'voice')
  const bytes=new Uint8Array(await voice.arrayBuffer())
  ensure(voice.status===200&&voice.headers.get('content-type')?.startsWith('audio/mpeg')&&bytes.length>5000,'Audio')
  console.log('Polly',redirect.status,voice.status,bytes.length,'bytes')
  const invalid=await fetch(base+'telegram',{method:'POST',body:'{}'})
  ensure(invalid.status===403,'Unverified webhook rejection')
  console.log('Unsigned callback blocked',invalid.status)
  if(process.argv.includes('--reads-only')) return
  console.log('Creating browser-only drill')
  const body={operationId:crypto.randomUUID(),scenarioId:'dec15-2025-0515'}
  const run=DrillRunSchema.parse((await call('drills',body)).run)
  ensure(run.mode==='BROWSER_SANDBOX' && run.environment==='AWS_SANDBOX','Sandbox boundary')
  const {runId}=run
  const receipt=async()=>DrillRunSchema.parse((await call('receipts/'+runId)).run)
  const act=async(r:DrillRun,action:string,rest:object={})=>DrillRunSchema.parse((await call('drills/'+runId+'/actions',
    {action,expectedVersion:r.version,...rest})).run)
  const waitFor=async(predicate:(r:DrillRun)=>boolean,deadline:number)=>{
    for(let i=0;i<65;i++){
      const r=await receipt()
      if(predicate(r)) return r
      ensure(r.workflowOutcome!=='FAULT','Workflow fault')
      ensure(Date.now()<deadline,'Workflow deadline')
      await sleep(2000)
    }
    throw new Error()
  }
  const t=run.serverStartEpochSec*1000
  const notified=await waitFor(r=>r.deliveryState==='BROWSER_ONLY',t+20000)
  console.log('Recorded browser delivery v'+notified.version)
  const escalated=await waitFor(r=>r.ownerState==='SUPERVISOR_DUE',t+55000)
  console.log('Escalated at T+'+((Date.parse(escalated.escalatedAtUtc!)-t)/1000)+'s')
  const brief=async()=>{
    const {brief}=await desk('brief',runId)
    console.log('Supervisor brief',brief.status,brief.elapsedMs,'ms')
    return brief as DutyBriefResult
  }
  let ai=await brief()
  if(ai.status!=='VERIFIED_SELECTION') ai=await brief()
  if(process.argv.includes('--test-switch')) await switches(brief)
  const expired=await waitFor(r=>r.workflowOutcome==='REVIEW_OUTSTANDING',t+120000)
  ensure(expired.caseState==='NEEDS_REVIEW' && expired.noticeState==='EXPIRED','Durable review')
  const history=(await desk('history',runId)).history as {type:string,state?:string}[]
  ensure(history.some(e=>e.type==='ExecutionSucceeded')&&history.some(e=>e.state==='ReviewOutstanding'),'Standard execution history')
  console.log('Workflow',history.filter(e=>e.type.endsWith('StateEntered')).map(e=>e.state).join(' > '),'ExecutionSucceeded')
  const claimed=await act(expired,'TAKE_REVIEW')
  const loaded=await act(claimed,'LOAD_RECHECK')
  const resolved=await act(loaded,'RESOLVE',{localConfirmationChecked:true,recheckPacketId:loaded.recheckPacket!.packetId})
  ensure(resolved.lastPolicyDecision?.verdict==='ALLOW'&&resolved.caseState==='DRILL_RESOLVED','Recovery decision')
  console.log('Resolved',resolved.noticeState,resolved.lastPolicyDecision.determiningAliases)
  ensure(ai.status==='VERIFIED_SELECTION','Model clause selection')
})
