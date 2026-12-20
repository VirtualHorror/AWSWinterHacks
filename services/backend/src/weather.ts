import { buildBilingualNotice,buildOpenMeteoLiveUrl,computeLiveValidity,evaluateCandidateReviewWindow,
  evaluateCorridorGate,normalizeLiveResponse,RULES_V1 } from '@kohraguard/core'
import { PutCommand,UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { cases,db,get,seconds } from './storage.js'
import { check,iso,Problem } from './domain.js'

type Weather={fetched:number,raw:unknown}
const pk='CACHE#CORRIDOR'
async function acquire(now:number):Promise<Weather> {
  const cached=await get<Weather>(pk)
  if(cached?.raw && now-cached.fetched<300000) return cached
  try {
    await db.send(new UpdateCommand({TableName:cases(),Key:{pk},
      ConditionExpression:'attribute_not_exists(leaseEnd) OR leaseEnd < :now',
      UpdateExpression:'SET leaseEnd = :until, #ttl = :expires',
      ExpressionAttributeNames:{'#ttl':'ttl'},
      ExpressionAttributeValues:{':now':now,':until':now+5000,':expires':seconds()+600}}))
    const response=await fetch(buildOpenMeteoLiveUrl(),{redirect:'error',signal:AbortSignal.timeout(3000)})
    if(!response.ok){
      if(response.status===429) await db.send(new PutCommand({TableName:cases(),Item:{pk,leaseEnd:now+300000,ttl:seconds()+300}}))
      throw new Error()
    }
    const raw:unknown=await response.json()
    const weather={raw,fetched:now}
    await db.send(new PutCommand({TableName:cases(),Item:{pk,...weather,leaseEnd:now+300000,ttl:seconds()+600},
      ConditionExpression:'leaseEnd = :mine',ExpressionAttributeValues:{':mine':now+5000}}))
    return weather
  } catch {
    const backup=await get<Weather>(pk)
    if(backup?.raw && Date.now()-backup.fetched<600000) return backup
    throw new Problem(503,'WEATHER','Live weather unavailable. Check locally and retry shortly.')
  }
}
export async function liveCorridor(){
  const start=Date.now()
  const {raw,fetched}=await acquire(start)
  const serverNowMs=Date.now()
  const fetchedAtUtcIso=iso(fetched)
  const live=normalizeLiveResponse(raw,fetchedAtUtcIso,iso(serverNowMs))
  const slice=live.currentSlice
  check(Number.isFinite(slice.sliceEpochMs),503,'WEATHER','Model time unavailable.')
  const assessment=evaluateCorridorGate(slice,{hasUnresolvedHold:false})
  const validity=computeLiveValidity(fetched,slice.sliceEpochMs,serverNowMs)
  const reviewWindow=evaluateCandidateReviewWindow(iso(serverNowMs),slice.valid,live.hourlySlices)
  const notice=buildBilingualNotice({assessment,coachRunLabel:RULES_V1.coachRunLabel,
    scenarioDateLabel:slice.sliceIstDateLabel,validUntilTimeLabel:validity.validUntilIstLabel,isDrill:false})
  return {serverNowMs,environment:'AWS_SANDBOX',slice,assessment,notice,reviewWindow,validity,fetchedAtUtcIso,
    latencyMs:serverNowMs-start,cacheAgeMs:serverNowMs-fetched}
}
