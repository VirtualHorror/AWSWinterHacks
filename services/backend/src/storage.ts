import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, TransactWriteCommand, type TransactWriteCommandInput } from '@aws-sdk/lib-dynamodb'
import type { DrillRun } from '@kohraguard/core'
import { check, closed, historical, idPattern, isTeam, Problem } from './domain.js'

export const db=DynamoDBDocumentClient.from(new DynamoDBClient({maxAttempts:2}),{
  marshallOptions:{removeUndefinedValues:true}
})
export const cases=()=>process.env.PUBLIC_TABLE!
export const bindings=()=>process.env.PRIVATE_TABLE!
export type Item=NonNullable<TransactWriteCommandInput['TransactItems']>[number]
export const day=86400
export const seconds=()=>Math.floor(Date.now()/1000)
export const pkOf=(id:string)=>(id.startsWith('t')?'T#':'S#')+id
export function rowFor(run:DrillRun,session?:string) {
  const ttl=!isTeam(run)?run.serverStartEpochSec+day:closed(run)?Math.floor(Date.parse(run.resolvedAtUtc!)/1000)+7*day:undefined
  return {pk:pkOf(run.runId),session,version:run.version,run,ttl,
    rule:historical.assessment.ruleVersion,source:historical.slice.sliceUtcIso,
    pendingStart:run.version===1}
}
export type Row=ReturnType<typeof rowFor>
export async function get<T>(pk:string,table=cases()):Promise<T|undefined> {
  const {Item}=await db.send(new GetCommand({TableName:table,Key:{pk},ConsistentRead:true}))
  return Item && (Item.ttl==null || Item.ttl>seconds()) ? Item as T:undefined
}
export async function read(runId:string):Promise<Row> {
  check(idPattern.test(runId),404,'UNKNOWN','Receipt not found.')
  const record=await get<Row>(pkOf(runId))
  check(record?.run.runId===runId,404,'UNKNOWN','Receipt not found.')
  return record
}
export async function atomic(items:Item[]) {
  try {
    await db.send(new TransactWriteCommand({TransactItems:items}))
  } catch(e) {
    if(e instanceof Error && e.name==='TransactionCanceledException')
      throw new Problem(409,'CONFLICT','The record changed. Refresh before retrying.')
    throw e
  }
}
export function unique(table:string,pk:string,extra:Record<string,unknown>):Item {
  return {Put:{TableName:table,Item:{pk,...extra},ConditionExpression:'attribute_not_exists(pk)'}}
}
export function counter(group:string,period:number,limit:number):Item {
  const window=Math.floor(seconds()/period)
  return {Update:{TableName:cases(),Key:{pk:'COUNT#'+group+'#'+period+'#'+window},
    ConditionExpression:'attribute_not_exists(n) OR n < :cap',
    UpdateExpression:'SET #ttl = :expires ADD n :one',
    ExpressionAttributeNames:{'#ttl':'ttl'},ExpressionAttributeValues:{':cap':limit,':one':1,':expires':(window+2)*period}}}
}
export function pointer(runId:string,remove=false):Item {
  const op={TableName:bindings(),Key:{pk:'ACTIVE'},ConditionExpression:'runId = :runId',ExpressionAttributeValues:{':runId':runId}}
  return remove?{Delete:op}:{ConditionCheck:op}
}
export async function save(prev:Row,next:DrillRun,extras:Item[]=[]):Promise<DrillRun> {
  check(prev.run.runId===next.runId && prev.version+1===next.version,409,'VERSION','Refresh this case.')
  // The version covers all actor, edition, ownership and evidence fields, including the ledger.
  // Replace them together, conditional on precisely the strongly read version.
  await atomic([{Put:{TableName:cases(),Item:rowFor(next,prev.session),
    ConditionExpression:'#version = :version',ExpressionAttributeNames:{'#version':'version'},
    ExpressionAttributeValues:{':version':prev.version}}},...extras])
  return next
}
