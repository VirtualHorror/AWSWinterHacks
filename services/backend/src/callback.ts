import { z } from 'zod'
import { type DrillRun } from '@kohraguard/core'
import { canAck, isTeam } from './domain.js'

export type Binding = {runId:string,edition:number,version:number,messageId:string,ttl:number}
export function callbackData(run:DrillRun) {
  const data = ['ack',run.runId,run.edition,run.version].join(':')
  if (Buffer.byteLength(data)>64) throw new Error('Invalid callback')
  return data
}
const updateSchema=z.object({
  update_id:z.int().nonnegative(),
  callback_query:z.object({
    id:z.string().min(1).max(128), data:z.string().max(64), from:z.object({id:z.int().positive()}),
    message:z.object({message_id:z.int().positive(),chat:z.object({type:z.literal('private'),id:z.int().positive()})})
  })
})
export function parseUpdate(input:unknown) {
  const result=updateSchema.safeParse(input)
  if (!result.success) return null
  const {callback_query:q,update_id}=result.data
  const parts=/^ack:(t[A-Za-z0-9_-]{22}):([1-9]\d{0,8}):([1-9]\d{0,8})$/.exec(q.data)
  if(!parts) return null
  return {updateId:update_id,queryId:q.id,actor:String(q.from.id),chat:String(q.message.chat.id),
    messageId:String(q.message.message_id),runId:parts[1]!,edition:Number(parts[2]),version:Number(parts[3])}
}
export type Callback=NonNullable<ReturnType<typeof parseUpdate>>
export function matchesBinding(q:Callback,run:DrillRun,b:Binding,chat:string,now:number) {
  return isTeam(run) && q.actor===chat && q.chat===chat && q.messageId===b.messageId &&
    q.runId===b.runId && q.runId===run.runId && q.edition===b.edition && q.edition===run.edition &&
    q.version===b.version && q.version===run.version && now<b.ttl*1000 && canAck(run,now)
}
