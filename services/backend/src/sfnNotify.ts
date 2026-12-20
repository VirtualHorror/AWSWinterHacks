import { PollyClient } from '@aws-sdk/client-polly'
import type { DrillRun } from '@kohraguard/core'
import { authorize,requireAllow } from './avp.js'
import { callbackData } from './callback.js'
import { at,closed,isTeam,noticeFor,schedules,transition } from './domain.js'
import { settings } from './settings.js'
import { bindings,day,get,pointer,read,save,seconds,unique,type Item } from './storage.js'
import { instrument } from './telemetry.js'
import { synthesize } from './voice.js'

const polly=new PollyClient({maxAttempts:1})
function eligible(run:DrillRun,now:number) {
  return !closed(run) && run.ownerState==='AWAITING_DRIVER' && run.deliveryState==='PENDING'
    && now<run.ackDeadlineEpochSec*1000 && at(run,now).noticeState==='ACTIVE'
}
async function post(run:DrillRun,chat:string,token:string,voice?:Uint8Array) {
  const origin=process.env.PUBLIC_ORIGIN!
  if(!origin?.startsWith('https://')) throw new Error('Public origin unavailable')
  const receiptUrl=origin+'/#/receipt/'+run.runId
  const notice=noticeFor()
  const text=(voice?'':'Text only · ')+notice.hi.caption+'\n'+notice.en.caption+'\n10× drill clock · Receipt: '+receiptUrl
  const form=new FormData()
  form.set('chat_id',chat)
  form.set('reply_markup',JSON.stringify({inline_keyboard:[[
    {text:'Acknowledge hold',callback_data:callbackData(run)}
  ]]}))
  form.set(voice?'caption':'text',text)
  if(voice) form.set('voice',new Blob([new Uint8Array(voice)],{type:'audio/mpeg'}),'hold.mp3')
  const method=voice?'sendVoice':'sendMessage'
  const res=await fetch('https://api.telegram.org/bot'+token+'/'+method,
    {method:'POST',body:form,redirect:'error',signal:AbortSignal.timeout(4000)})
  const body=await res.json() as {ok?:boolean,result?:{message_id?:number}}
  if(body.ok===false) return null
  const id=body.result?.message_id
  if(!res.ok||!id||!Number.isSafeInteger(id)) throw new Error('Provider response unknown')
  return String(id)
}

export async function notify({runId}:{runId:string}) {
  const row=await read(runId)
  const {run}=row
  if(run.deliveryState!=='PENDING'||closed(run)) return schedules(run)
  if(!isTeam(run)) {
    return schedules(await save(row,transition(run,Date.now(),{deliveryState:'BROWSER_ONLY'},
      'BROWSER_INBOX','Hold delivered to browser inbox')))
  }

  const fail=async(state:'FAILED'|'UNCERTAIN')=>schedules(await save(row,transition(run,Date.now(),
    {deliveryState:state},'DELIVERY_'+state,state==='FAILED'?'Phone delivery failed':'Delivery unconfirmed. No resend.')))
  if(!eligible(run,Date.now())) return fail('FAILED')
  const attempt='ATTEMPT#'+runId
  const [active,prior]=await Promise.all([get<{runId:string}>('ACTIVE',bindings()),get(attempt,bindings())])
  if(active?.runId!==runId) return fail('FAILED')
  if(prior) return fail('UNCERTAIN')
  const voice=await synthesize(polly).catch(()=>undefined)
  const {armed,chat,token}=await settings('team-send-armed','telegram/chat-id','telegram/bot-token')
  if(!armed || !/^[1-9]\d+$/.test(chat)) return fail('FAILED')
  const auth=await authorize('SendPhone',run,{armed,attempted:false})
  requireAllow(auth)
  if(!eligible(run,Date.now())) return fail('FAILED')
  // Claim the single attempt and check the active team pointer atomically before crossing the network.
  const claimed=await save(row,transition(run,Date.now(),{},'ATTEMPT','Phone delivery reserved',auth),
    [pointer(runId),unique(bindings(),attempt,{ttl:seconds()+day})])
  const fresh=await read(runId)
  if(fresh.version!==claimed.version||!eligible(fresh.run,Date.now())) {
    if(fresh.version!==claimed.version) return schedules(fresh.run)
    return schedules(await save(fresh,transition(claimed,Date.now(),{deliveryState:'FAILED'},'STALE','Stale send suppressed')))
  }
  const version=claimed.version+1
  let messageId:string|null|undefined
  try{messageId=await post({...claimed,version},chat,token,voice)}catch{messageId=undefined}
  const deliveryState=messageId?'ACCEPTED':messageId===null?'FAILED':'UNCERTAIN'
  const extras:Item[]=messageId?[pointer(runId),unique(bindings(),'BIND#'+runId,
    {runId,messageId,version,edition:run.edition,ttl:seconds()+day})]:[]
  const title=messageId?'Telegram accepted '+(voice?'the Polly voice note':'the text-only fallback'):
    deliveryState==='FAILED'?'Telegram rejected delivery':'Delivery uncertain. No resend.'
  return schedules(await save(fresh,transition(claimed,Date.now(),{deliveryState},'DELIVERY_'+deliveryState,title),extras))
}
export const handler=instrument('sfnNotify',notify)
