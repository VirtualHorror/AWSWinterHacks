import { beforeEach,afterEach,expect,it,vi } from 'vitest'
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb'
import { SFNClient } from '@aws-sdk/client-sfn'
import { VerifiedPermissionsClient } from '@aws-sdk/client-verifiedpermissions'
import { issue,act,ownerRun } from '../src/incidents.js'
import { escalate,review } from '../src/steps.js'
import { makeRun,iso } from '../src/domain.js'
import { save, rowFor, type Row } from '../src/storage.js'

const now=Date.parse('2026-12-20T00:00:00Z')
const session='session-verifier'
const sandbox={...makeRun('BROWSER_SANDBOX',now),deliveryState:'BROWSER_ONLY' as const}
const team={...makeRun('TEAM_PHONE',now),deliveryState:'ACCEPTED' as const}
const row=(run:ReturnType<typeof makeRun>=sandbox)=>rowFor(run,session)
const data=new Map<string,Row>()
const start=vi.fn()
const write=vi.fn()
const decision=vi.fn()
const denied={decision:'DENY',determiningPolicies:[{policyId:'deny'}]}
const allow={decision:'ALLOW',determiningPolicies:[{policyId:'allow'}]}
beforeEach(()=>{
  vi.useFakeTimers({toFake:['Date']})
  vi.setSystemTime(now)
  vi.stubEnv('POLICY_ALIASES',JSON.stringify({allow:'permit-visitor-issue-sandbox-hold',deny:'forbid-resolve-hold-still-present'}))
  vi.stubEnv('PUBLIC_TABLE','cases')
  vi.stubEnv('PRIVATE_TABLE','bindings')
  vi.stubEnv('DRILLS_ENABLED','true')
  data.clear()
  write.mockReset()
  decision.mockReset().mockResolvedValue(allow)
  start.mockReset().mockResolvedValue({})
  vi.spyOn(SFNClient.prototype,'send').mockImplementation(start)
  vi.spyOn(VerifiedPermissionsClient.prototype,'send').mockImplementation(decision)
  vi.spyOn(DynamoDBDocumentClient.prototype,'send').mockImplementation(async({input}:any)=>{
    if(input.Key) return {Item:data.get(input.Key.pk)}
    write(input)
    for(const op of input.TransactItems) {
      if(op.Put) data.set(op.Put.Item.pk,op.Put.Item)
      if(op.Delete) data.delete(op.Delete.Key.pk)
    }
    return {}
  })
})
afterEach(()=>{vi.restoreAllMocks();vi.useRealTimers();vi.unstubAllEnvs()})

it('replays the same named execution without reserving a second case or resetting T',async()=>{
  const a=await issue('operation1',session)
  vi.setSystemTime(now+5000)
  const b=await issue('operation1',session)
  expect(a.runId).toBe(b.runId)
  expect(a.serverStartEpochSec).toBe(b.serverStartEpochSec)
  expect(write).toHaveBeenCalledTimes(1)
  expect(start.mock.calls[0]![0].input.input).toBe(JSON.stringify({runId:a.runId}))
  expect(start.mock.calls.every(([cmd])=>cmd.input.name===a.runId)).toBe(true)
  expect(write.mock.calls[0]![0].TransactItems.filter((t:any)=>t.Update)).toHaveLength(2)
})
it('rejects cross-mode or foreign proof access before mutations',async()=>{
  for (const run of [sandbox,team]) data.set(row(run).pk,row(run))
  await expect(ownerRun(sandbox.runId,'other')).rejects.toMatchObject({status:403})
  await expect(ownerRun(team.runId,session)).rejects.toMatchObject({status:403})
  await expect(ownerRun(sandbox.runId,undefined)).rejects.toMatchObject({status:403})
  expect(write).not.toHaveBeenCalled()
})
it('requires AVP ALLOW and clean diagnostics before issuance',async()=>{
  decision.mockResolvedValueOnce({...allow,errors:[{errorDescription:'diagnostics'}]})
  await expect(issue('operation1',session)).rejects.toMatchObject({status:503})
  expect(start).not.toHaveBeenCalled()
  expect(write).not.toHaveBeenCalled()
})
it('rechecks deadline if authorization crosses T+35',async()=>{
  data.set(row().pk,row())
  decision.mockImplementationOnce(async()=>{vi.setSystemTime(now+35000);return allow})
  await expect(act(sandbox.runId,{action:'ACKNOWLEDGE',expectedVersion:1},session)).rejects.toMatchObject({status:410})
  expect(write).not.toHaveBeenCalled()
})
it('uses conditional version checks and refuses stale user actions',async()=>{
  data.set(row().pk,row())
  const cmd={action:'ACKNOWLEDGE',expectedVersion:1} as const
  await act(sandbox.runId,cmd,session)
  const put=write.mock.calls[0]![0].TransactItems[0].Put
  expect(put.ConditionExpression).toContain('version')
  expect(put.ExpressionAttributeValues[':version']).toBe(1)
  await expect(act(sandbox.runId,cmd,session)).rejects.toMatchObject({status:409})
  vi.setSystemTime(now+36000)
  await escalate({runId:sandbox.runId})
  expect(write).toHaveBeenCalledTimes(1)
})
it('escalates exactly once and retains an expired open case without TTL until resolution',async()=>{
  data.set(row(team).pk,rowFor(team))
  const input={runId:team.runId}
  vi.setSystemTime(now+35000)
  await escalate(input);await escalate(input)
  expect(write).toHaveBeenCalledTimes(1)
  vi.setSystemTime(now+90000)
  expect((await review(input)).outstanding).toBe(true)
  expect(data.get(row(team).pk)?.ttl).toBeUndefined()
  const claimed=await act(team.runId,{action:'TAKE_REVIEW',expectedVersion:3})
  expect(claimed.noticeState).toBe('EXPIRED')
  decision.mockResolvedValueOnce(denied)
  await expect(act(team.runId,{action:'RESOLVE',expectedVersion:4})).rejects.toMatchObject({status:403})
  const loaded=await act(team.runId,{action:'LOAD_RECHECK',expectedVersion:4})
  const command={action:'RESOLVE',expectedVersion:5,recheckPacketId:loaded.recheckPacket!.packetId,localConfirmationChecked:true} as const
  await expect(act(team.runId,{...command,recheckPacketId:'other'})).rejects.toBeDefined()
  const resolved=await act(team.runId,command)
  expect(resolved.caseState).toBe('DRILL_RESOLVED')
  expect(resolved.resolvedAtUtc).toBe(iso(now+90000))
  expect(data.get(row(team).pk)?.ttl).toBeGreaterThan(now/1000)
  expect(write.mock.calls.at(-1)![0].TransactItems[1].Delete).toMatchObject({
    TableName:'bindings',Key:{pk:'ACTIVE'},ExpressionAttributeValues:{':runId':team.runId}})
})
it('never overwrites a new version on a lost race',async()=>{
  write.mockImplementationOnce(()=>{throw Object.assign(new Error(),{name:'TransactionCanceledException'})})
  await expect(save(row(),{...sandbox,version:2})).rejects.toMatchObject({status:409})
  expect(write).toHaveBeenCalledTimes(1)
})

it('recovers a stalled private reservation after expiry without retrying delivery or removing the pointer',async()=>{
  const {operatorStatus}=await import('../src/operatorApi.js')
  start.mockRejectedValueOnce(new Error('network timeout'))
  await expect(issue('stalled-team-op',undefined,true)).rejects.toMatchObject({status:503,code:'PENDING_START'})
  const pending=Array.from(data.values()).find(item=>item.pk.startsWith('T#'))!.run
  expect(start).toHaveBeenCalledTimes(1)
  vi.setSystemTime(now+89999)
  expect((await operatorStatus(pending.runId)).run.caseState).toBe('OPEN')
  vi.setSystemTime(now+90000)
  // Replaying the same operation after expiry must not call StartExecution or retry phone delivery.
  const replayed=await issue('stalled-team-op',undefined,true)
  expect(replayed.runId).toBe(pending.runId)
  expect(start).toHaveBeenCalledTimes(1)
  const result=await operatorStatus(pending.runId)
  expect(result.run).toMatchObject({caseState:'NEEDS_REVIEW',workflowOutcome:'FAULT',deliveryState:'UNCERTAIN'})
  expect(write.mock.calls.at(-1)![0].TransactItems).toHaveLength(1)
  expect(start).toHaveBeenCalledTimes(1)
  // Supervisor can still claim, load recheck, and resolve the recovered case to clear ACTIVE.
  const claimed=await act(pending.runId,{action:'TAKE_REVIEW',expectedVersion:2})
  expect(claimed).toMatchObject({ownerState:'SUPERVISOR_CLAIMED',noticeState:'EXPIRED'})
  const loaded=await act(pending.runId,{action:'LOAD_RECHECK',expectedVersion:3})
  const resolved=await act(pending.runId,{action:'RESOLVE',expectedVersion:4,
    recheckPacketId:loaded.recheckPacket!.packetId,localConfirmationChecked:true})
  expect(resolved.caseState).toBe('DRILL_RESOLVED')
  expect(data.has('ACTIVE')).toBe(false)
})
