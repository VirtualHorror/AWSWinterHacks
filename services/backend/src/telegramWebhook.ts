import { timingSafeEqual } from 'node:crypto'
import { authorize } from './avp.js'
import { matchesBinding,parseUpdate,type Binding } from './callback.js'
import { hash,Problem } from './domain.js'
import { json,parseBody,type Request } from './http.js'
import { acknowledgement } from './incidents.js'
import { settings } from './settings.js'
import { bindings,day,get,pointer,read,save,seconds,unique } from './storage.js'
import { instrument } from './telemetry.js'

async function answer(token:string,queryId:string,text:string) {
  try {
    await fetch('https://api.telegram.org/bot'+token+'/answerCallbackQuery',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(2000),headers:{'content-type':'application/json'},
      body:JSON.stringify({callback_query_id:queryId,text})
    })
  } catch { /* Never replay a committed acknowledgement for a failed UI toast. */ }
}
const accepted=()=>json(200,{ok:true})
const forbidden=()=>json(403,{ok:false})
export async function telegramWebhook(req:Request) {
  const receivedAt=Date.now()
  const supplied=req.headers['x-telegram-bot-api-secret-token']
  if(!supplied||supplied.length>256) return forbidden()
  try {
    const {hook,chat,token}=await settings('telegram/webhook-secret','telegram/chat-id','telegram/bot-token')
    if(!timingSafeEqual(Buffer.from(hash(supplied)),Buffer.from(hash(hook)))) return forbidden()
    const q=parseUpdate(parseBody(req,16384))
    if(!q || q.chat!==chat || q.actor!==chat) return accepted()
    const key='UPDATE#'+q.updateId
    if(await get(key,bindings())) return accepted()
    const [row,binding,active]=await Promise.all([
      read(q.runId),get<Binding>('BIND#'+q.runId,bindings()),get<{runId:string}>('ACTIVE',bindings())])
    if(!binding||active?.runId!==q.runId||!matchesBinding(q,row.run,binding,chat,Date.now())){
      await answer(token,q.queryId,!binding && row.run.deliveryState==='PENDING'?
        'Confirming delivery. Tap again.':'This button is no longer active. Check the receipt.')
      return accepted()
    }
    const auth=await authorize('Acknowledge',row.run,{binding})
    if(auth.verdict==='UNAVAILABLE') return json(503,{ok:false})
    const now=Date.now()
    if(auth.verdict!=='ALLOW'||!matchesBinding(q,row.run,binding,chat,now)){
      await answer(token,q.queryId,'Acknowledgement no longer available.')
      return accepted()
    }
    await save(row,acknowledgement(row.run,now,auth),[pointer(q.runId),
      unique(bindings(),key,{receivedAt,ttl:seconds()+day})])
    await answer(token,q.queryId,'Hold acknowledged. Remain parked.')
    return accepted()
  } catch(e) {
    if(e instanceof Problem && e.status<500){
      if(e.status===409) return json(503,{ok:false}) // redelivery will read the winning update
      return accepted()
    }
    return json(503,{ok:false})
  }
}
export const handler=instrument('telegramWebhook',telegramWebhook)
