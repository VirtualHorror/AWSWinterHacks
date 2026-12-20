// No Telegram message is sent by this script. Secret values stay in memory.
import { SSMClient,GetParametersCommand } from '@aws-sdk/client-ssm'
import { config,outputs,safeMain } from './aws.js'

await safeMain(async()=>{
  const stack=await outputs()
  const api=new URL(stack.api)
  if(!/^https:\/\/[a-z0-9]+\.execute-api\.ap-south-1\.amazonaws\.com$/.test(api.origin)) throw new Error()
  const url=api.origin+'/v1/telegram'
  const Names=['/kohraguard/telegram/bot-token','/kohraguard/telegram/webhook-secret']
  const {Parameters}=await new SSMClient(config).send(new GetParametersCommand({Names,WithDecryption:true}))
  const [token,secret]=Names.map(name=>Parameters?.find(p=>p.Name===name)?.Value)
  if(!token||!secret) throw new Error()
  async function call(method:'setWebhook'|'getWebhookInfo',data:object) {
    const res=await fetch('https://api.telegram.org/bot'+token+'/'+method,{
      method:'POST',redirect:'error',headers:{'content-type':'application/json'},
      body:JSON.stringify(data),signal:AbortSignal.timeout(10000)})
    const info=await res.json() as {ok:boolean,result?:{url?:string,allowed_updates?:string[],pending_update_count?:number,last_error_message?:string}}
    if(!res.ok||!info.ok) throw new Error()
    return info.result
  }
  await call('setWebhook',{url,secret_token:secret,allowed_updates:['callback_query'],max_connections:2})
  const info=await call('getWebhookInfo',{})
  if(info?.url!==url||info.allowed_updates?.join()!=='callback_query'||info.last_error_message) throw new Error()
  console.log('Telegram callback-only webhook registered and URL verified.',JSON.stringify({
    path:new URL(info.url).pathname,allowedUpdates:info.allowed_updates,
    pendingUpdates:info.pending_update_count??0,lastError:info.last_error_message??null
  }))
})
