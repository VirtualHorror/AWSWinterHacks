import { CreateDrillRequestSchema } from '@kohraguard/core'
import { z } from 'zod'
import { check,errorResult,hash,historical,idPattern,Problem } from './domain.js'
import { json,parseBody,snapshot,type Request } from './http.js'
import { act,issue,tryClose } from './incidents.js'
import { read } from './storage.js'
import { instrument } from './telemetry.js'
import { liveCorridor } from './weather.js'

function proof(req:Request) {
  const value=req.headers['x-kg-session']
  check(value && /^[0-9a-f]{64}$/.test(value),403,'SESSION','A browser session is required.')
  return hash(value)
}
export async function publicApi(req:Request) {
  try {
    const method=req.requestContext.http.method
    const path=req.rawPath
    if(method==='GET') {
      if(path==='/v1/corridor') {
        const query=req.queryStringParameters??{}
        const mode=query.mode??'historical'
        check(Object.keys(query).every(k=>k==='mode') && ['historical','live'].includes(mode),404,'MODE','Unknown scenario.')
        return json(200,mode==='live'?await liveCorridor():{...historical,serverNowMs:Date.now()})
      }
      if(path==='/v1/voice') return {statusCode:302,headers:{location:'/audio/dec15-y05-kajal.mp3','cache-control':'no-store'},body:''}
      const id=/^\/v1\/receipts\/([^/]+)$/.exec(path)?.[1]
      if(id) return json(200,snapshot((await read(id)).run))
    }
    if(method==='POST') {
      if(path==='/v1/drills'){
        const input=CreateDrillRequestSchema.strict().safeParse(parseBody(req))
        check(input.success,400,'SCENARIO','Expected the historical scenario and operation ID only.')
        return json(202,snapshot(await issue(input.data.operationId,proof(req))))
      }
      if(path==='/v1/try-close'){
        const input=z.strictObject({runId:z.string().regex(idPattern).optional()}).safeParse(parseBody(req))
        check(input.success,400,'SNAPSHOT','Invalid preview.')
        const {run,decision}=await tryClose(input.data.runId,input.data.runId?proof(req):'preview')
        return json(200,snapshot(run,decision))
      }
      const id=/^\/v1\/drills\/([^/]+)\/actions$/.exec(path)?.[1]
      if(id) return json(200,snapshot(await act(id,parseBody(req),proof(req))))
    }
    throw new Problem(404,'ROUTE','Unknown request.')
  } catch(e) {
    const {statusCode,data}=errorResult(e)
    return json(statusCode,data)
  }
}
export const handler=instrument('publicApi',publicApi)
