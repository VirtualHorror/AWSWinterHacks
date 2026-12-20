import { expect,it,vi,afterEach } from 'vitest'
import type { APIGatewayProxyEventV2 } from 'aws-lambda'
import { publicApi } from '../src/publicApi.js'
import { telegramWebhook } from '../src/telegramWebhook.js'
import { SSMClient } from '@aws-sdk/client-ssm'
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb'
import { VerifiedPermissionsClient } from '@aws-sdk/client-verifiedpermissions'
import { randomBytes } from 'node:crypto'
import { makeRun } from '../src/domain.js'
import { callbackData } from '../src/callback.js'
import { rowFor } from '../src/storage.js'
import { notify } from '../src/sfnNotify.js'

function event(path:string,body?:unknown,headers:Record<string,string>={}) {
  return {rawPath:'/v1/'+path,headers:{'content-type':'application/json',...headers},
    requestContext:{http:{method:body?'POST':'GET'}},body:JSON.stringify(body)} as unknown as APIGatewayProxyEventV2
}
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs()})
it('serves fixed historical evidence and redirects only to the cached preview',async()=>{
  const history=await publicApi(event('corridor'))
  expect(JSON.parse(history.body)).toMatchObject({environment:'AWS_SANDBOX',assessment:{decision:'HOLD',limitingVisibilityM:80}})
  expect(await publicApi(event('voice'))).toMatchObject({statusCode:302,headers:{location:'/audio/dec15-y05-kajal.mp3'}})
})
it('rejects extra destination fields, missing proof and all public operator commands',async()=>{
  const spy=vi.spyOn(DynamoDBDocumentClient.prototype,'send').mockRejectedValue(new Error())
  const body={scenarioId:'dec15-2025-0515',operationId:'operation1'}
  expect((await publicApi(event('drills',{...body,mode:'TEAM_PHONE'},{'x-kg-session':randomBytes(32).toString('hex')}))).statusCode).toBe(400)
  expect((await publicApi(event('drills',body))).statusCode).toBe(403)
  expect((await publicApi(event('desk',{command:'start'}))).statusCode).toBe(404)
  expect(spy).not.toHaveBeenCalled()
})
it('runs browser Notify without SSM, Telegram or any private table lookup',async()=>{
  const run=makeRun('BROWSER_SANDBOX',Date.now())
  const ssm=vi.spyOn(SSMClient.prototype,'send').mockRejectedValue(new Error())
  const ddb=vi.spyOn(DynamoDBDocumentClient.prototype,'send').mockResolvedValue({Item:rowFor(run)} as never)
  await notify(run)
  expect(ssm).not.toHaveBeenCalled()
  expect(ddb).toHaveBeenCalledTimes(2)
  expect(JSON.stringify(ddb.mock.calls[1]![0].input)).toContain('BROWSER_ONLY')
})
it('rejects unauthenticated requests before reading a case',async()=>{
  const ddb=vi.spyOn(DynamoDBDocumentClient.prototype,'send').mockRejectedValue(new Error())
  expect((await telegramWebhook(event('telegram',{}))).statusCode).toBe(403)
  expect(ddb).not.toHaveBeenCalled()
})
it('commits update dedupe and ACK together and never repeats an effect',async()=>{
  const run={...makeRun('TEAM_PHONE',Date.now()),deliveryState:'ACCEPTED' as const}
  const hook=randomBytes(32).toString('hex')
  const input=event('telegram',{update_id:42,callback_query:{id:'query',data:callbackData(run),from:{id:5},message:{message_id:6,chat:{id:5,type:'private'}}}},
    {'x-telegram-bot-api-secret-token':hook})
  vi.spyOn(SSMClient.prototype,'send').mockImplementation(async({input}:any)=>({
    Parameters:input.Names.map((Name:string)=>({Name,Value:Name.endsWith('chat-id')?'5':hook}))
  }))
  vi.stubEnv('POLICY_ALIASES',JSON.stringify({p:'permit-driver-ack-team-incident'}))
  vi.spyOn(VerifiedPermissionsClient.prototype,'send').mockResolvedValue({decision:'ALLOW',determiningPolicies:[{policyId:'p'}]} as never)
  const fetchMock=vi.fn().mockResolvedValue({ok:true})
  vi.stubGlobal('fetch',fetchMock)
  const write=vi.fn()
  vi.spyOn(DynamoDBDocumentClient.prototype,'send').mockImplementation(async({input}:any)=>{
    if(input.TransactItems){write(input.TransactItems);return {}}
    const pk=input.Key.pk
    if(pk.startsWith('UPDATE#')) return write.mock.calls.length?{Item:{done:true}}:{}
    if(pk.startsWith('BIND#')) return {Item:{runId:run.runId,messageId:'6',edition:1,version:1,ttl:Date.now()/1000+30}}
    return {Item:pk==='ACTIVE'?{runId:run.runId}:rowFor(run)}
  })
  expect((await telegramWebhook(input)).statusCode).toBe(200)
  expect((await telegramWebhook(input)).statusCode).toBe(200)
  expect(write).toHaveBeenCalledTimes(1)
  expect(JSON.stringify(write.mock.calls[0])).toContain('UPDATE#')
  expect(JSON.stringify(write.mock.calls[0])).toContain('DRIVER_ACKNOWLEDGED')
  expect(fetchMock).toHaveBeenCalledTimes(1)
})
it('sends one clean receipt URL in Telegram voice caption and accepts callback ACK before T+35s but rejects at T+35s',async()=>{
  const { PollyClient } = await import('@aws-sdk/client-polly')
  vi.useFakeTimers({toFake:['Date']})
  try {
    const start=Date.parse('2026-12-20T06:00:00Z')
    vi.setSystemTime(start)
    const run=makeRun('TEAM_PHONE',start)
    const hook=randomBytes(32).toString('hex')
    vi.stubEnv('PUBLIC_ORIGIN','https://example.cloudfront.net')
    vi.stubEnv('PUBLIC_TABLE','cases')
    vi.stubEnv('PRIVATE_TABLE','bindings')
    vi.stubEnv('POLICY_ALIASES',JSON.stringify({send:'permit-workflow-send-phone',ack:'permit-driver-ack-team-incident'}))
    const store=new Map<string,any>([['T#'+run.runId,rowFor(run)],['ACTIVE',{pk:'ACTIVE',runId:run.runId}]])
    vi.spyOn(PollyClient.prototype,'send').mockResolvedValue({
      AudioStream:{transformToByteArray:async()=>new Uint8Array([1,2,3,4])}
    } as never)
    vi.spyOn(SSMClient.prototype,'send').mockImplementation(async({input}:any)=>({
      Parameters:input.Names.map((Name:string)=>({Name,Value:Name.endsWith('team-send-armed')?'true':Name.endsWith('chat-id')?'55':hook}))
    }))
    vi.spyOn(VerifiedPermissionsClient.prototype,'send').mockImplementation(async({input}:any)=>({
      decision:'ALLOW',
      determiningPolicies:[{policyId:input.action?.actionId==='SendPhone'?'send':'ack'}]
    }) as never)
    vi.spyOn(DynamoDBDocumentClient.prototype,'send').mockImplementation(async({input}:any)=>{
      if(input.Key) return {Item:store.get(input.Key.pk)}
      for(const op of input.TransactItems){
        if(op.Put) store.set(op.Put.Item.pk,op.Put.Item)
      }
      return {}
    })
    let sentCaption=''
    let sentCallback=''
    const answers:string[]=[]
    vi.stubGlobal('fetch',vi.fn(async(url:string,init?:RequestInit)=>{
      if(url.endsWith('/sendVoice')){
        const form=init?.body as FormData
        sentCaption=String(form.get('caption')??'')
        sentCallback=JSON.parse(String(form.get('reply_markup'))).inline_keyboard[0][0].callback_data
        return new Response(JSON.stringify({ok:true,result:{message_id:77}}),{status:200})
      }
      if(url.endsWith('/answerCallbackQuery')){
        answers.push(JSON.parse(String(init?.body)).text)
        return new Response(JSON.stringify({ok:true}),{status:200})
      }
      throw new Error('Unexpected fetch '+url)
    }))

    await notify({runId:run.runId})
    const expectedReceipt='https://example.cloudfront.net/#/receipt/'+run.runId
    expect(sentCaption.split(expectedReceipt).length-1).toBe(1)
    expect(sentCaption.endsWith('10× drill clock · Receipt: '+expectedReceipt)).toBe(true)
    expect(store.get('BIND#'+run.runId)).toMatchObject({runId:run.runId,messageId:'77',edition:1,version:3})

    // Late tap at exact T+35.000s is rejected cleanly with inactive toast
    vi.setSystemTime(start+35000)
    const lateTap=event('telegram',{update_id:101,callback_query:{id:'q-late',data:sentCallback,
      from:{id:55},message:{message_id:77,chat:{id:55,type:'private'}}}},{'x-telegram-bot-api-secret-token':hook})
    expect((await telegramWebhook(lateTap)).statusCode).toBe(200)
    expect(answers.at(-1)).toBe('This button is no longer active. Check the receipt.')
    expect(store.get('T#'+run.runId).run.ownerState).toBe('AWAITING_DRIVER')

    // In-time tap at T+34.999s succeeds and commits DRIVER_ACKNOWLEDGED
    vi.setSystemTime(start+34999)
    const onTimeTap=event('telegram',{update_id:102,callback_query:{id:'q-ok',data:sentCallback,
      from:{id:55},message:{message_id:77,chat:{id:55,type:'private'}}}},{'x-telegram-bot-api-secret-token':hook})
    expect((await telegramWebhook(onTimeTap)).statusCode).toBe(200)
    expect(answers.at(-1)).toBe('Hold acknowledged. Remain parked.')
    expect(store.get('T#'+run.runId).run.ownerState).toBe('DRIVER_ACKNOWLEDGED')
  } finally {
    vi.useRealTimers()
  }
})
