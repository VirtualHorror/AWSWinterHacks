import { describe, expect, it } from 'vitest'
import { makeRun, project, canAck, packetFor, evidenceFor, due, transition, schedules } from '../src/domain.js'
import { callbackData, parseUpdate, matchesBinding } from '../src/callback.js'
import { mapDecision, requestFor } from '../src/avp.js'

const now = Date.parse('2026-12-20T00:00:00Z')
const demo = makeRun('BROWSER_SANDBOX', now)
const team = {...makeRun('TEAM_PHONE', now), deliveryState:'ACCEPTED' as const}
describe('server boundaries',()=>{
  it('samples the exclusive ACK deadline and complementary escalation',()=>{
    for (const [ms, ack, escalate] of [[-1,false,false],[0,true,false],[34999,true,false],[35000,false,true],[90000,false,true]] as const){
      expect(canAck(team,now+ms)).toBe(ack)
      expect(due(team,now+ms)).toBe(escalate)
    }
    expect(due({...team,deliveryState:'UNCERTAIN'},now)).toBe(true)
    expect(due({...team,ownerState:'DRIVER_ACKNOWLEDGED'},now+90000)).toBe(false)
  })
  it('uses absolute waits, and expires while preserving ownership',()=>{
    expect(schedules(demo,now)).toMatchObject({ackAt:new Date(now+35000).toISOString(),endAt:new Date(now+90000).toISOString()})
    const run = {...demo,ownerState:'SUPERVISOR_DUE' as const}
    expect(project(run,now+90000)).toMatchObject({noticeState:'EXPIRED',ownerState:'SUPERVISOR_DUE'})
  })
  it('strips extra keys and provider ids from public records',()=>{
    const extra={...demo, hidden:true, lastPolicyDecision:mapDecision('IssueHold',{decision:'ALLOW',determiningPolicies:[{policyId:'opaque'}]},{opaque:'permit-visitor-issue-sandbox-hold'},now)}
    expect(project(extra,now)).not.toHaveProperty('hidden')
    expect(JSON.stringify(project(extra,now))).not.toContain('opaque')
  })
  it('binds fresh qualifying recovery to packet, version and run',()=>{
    const packet=packetFor(team,now)
    const run={...team,version:team.version+1,recheckPacket:packet}
    expect(packet.minVisibilityM).toBe(5260)
    expect(evidenceFor(run,packet.packetId,now+59999).recheckIsFresh).toBe(true)
    expect(evidenceFor(run,packet.packetId,now+60000).recheckIsFresh).toBe(false)
    expect(evidenceFor(run,'old',now).hasRecheckEvidence).toBe(false)
    expect(evidenceFor({...run,version:run.version+1},packet.packetId,now).hasRecheckEvidence).toBe(false)
    expect(evidenceFor({...run,runId:demo.runId},packet.packetId,now).hasRecheckEvidence).toBe(false)
  })
  it('appends events with strictly increasing versions without mutating the old view',()=>{
    const next=transition(team,now,{},'NOTIFIED','Notified')
    expect(next.version).toBe(team.version+1)
    expect(next.events).toHaveLength(team.events.length+1)
    expect(next.events.at(-1)?.seq).toBe(next.version)
  })
})
describe('AVP response contract',()=>{
  it('maps real ids, prefers the hold veto, and rejects unmapped ids or diagnostics',()=>{
    const input={decision:'DENY' as const,determiningPolicies:[{policyId:'a'},{policyId:'b'}]}
    const aliases={a:'forbid-resolve-without-owner',b:'forbid-resolve-hold-still-present'}
    expect(mapDecision('ResolveDrill',input,aliases,now).plainReason).toMatch(/Mathura/)
    expect(mapDecision('ResolveDrill',input,{},now).verdict).toBe('UNAVAILABLE')
    expect(mapDecision('ResolveDrill',{decision:'ALLOW',errors:[{errorDescription:'omit'}]},aliases,now).verdict).toBe('UNAVAILABLE')
    expect(mapDecision('ResolveDrill',{decision:'ALLOW'},aliases,now).verdict).toBe('UNAVAILABLE')
  })
  it('uses server-derived incident facts at the cutoff',()=>{
    const question=requestFor('Acknowledge',demo,{session:'owner'},now+35000)
    expect(question.context).toMatchObject({contextMap:{deadlineReached:{boolean:true}}})
    expect(question.principal?.entityType).toBe('KohraGuard::VisitorSession')
  })
})
describe('private callback',()=>{
  const data=callbackData(team)
  const update={update_id:1,callback_query:{id:'q',data,from:{id:9},message:{message_id:4,chat:{type:'private',id:9}}}}
  const parsed=parseUpdate(update)!
  const binding={version:team.version,messageId:'4',edition:1,runId:team.runId,ttl:now/1000+100}
  it('uses compact callback data and accepts the exact bound message only',()=>{
    expect(Buffer.byteLength(data)).toBeLessThanOrEqual(64)
    expect(matchesBinding(parsed,team,binding,'9',now)).toBe(true)
    expect(matchesBinding(parsed,team,binding,'8',now)).toBe(false)
    expect(matchesBinding(parsed,team,binding,'9',now+35000)).toBe(false)
    expect(parseUpdate({...update,callback_query:{...update.callback_query,data:'ack:other'}})).toBeNull()
  })
  it.each([{messageId:'5'},{edition:2},{version:9},{actor:'8'},{chat:'8'},{runId:demo.runId}])('refuses mismatches %j',patch=>{
    expect(matchesBinding({...parsed,...patch},team,binding,'9',now)).toBe(false)
  })
})
