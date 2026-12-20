import { VerifiedPermissionsClient, IsAuthorizedCommand, type AttributeValue,
  type IsAuthorizedInput, type IsAuthorizedOutput } from '@aws-sdk/client-verifiedpermissions'
import type { DrillRun, PolicyDecision } from '@kohraguard/core'
import manifest from '../../../policies/policy-manifest.json' with {type:'json'}
import { at, evidenceFor, failed, historical, iso, isTeam, Problem } from './domain.js'

type Action=PolicyDecision['action']
type Facts={
  session?:string, armed?:boolean, attempted?:boolean, packetId?:string, confirmed?:boolean,
  binding?:{messageId:string,edition:number,runId:string}
}
const client=new VerifiedPermissionsClient({maxAttempts:1})
const rules:Record<string,{effect:string,plainReason:string}>=manifest.policies

function attrs(values:Record<string,string|boolean|number>):Record<string,AttributeValue> {
  return Object.fromEntries(Object.entries(values).map(([key,v])=>[key,
    typeof v==='string'?{string:v}:typeof v==='boolean'?{boolean:v}:{long:v}]))
}

export function requestFor(action:Action,input:DrillRun,facts:Facts,now:number):IsAuthorizedInput {
  const run=at(input,now)
  const {mode,runId,ownerState,caseState,noticeState,deliveryState,edition}=run
  const team=isTeam(run)
  const armed=facts.armed===true
  const ownerSessionId=facts.session??'operator'
  const {binding}=facts
  const role=action==='Acknowledge'?'Driver':action==='IssueHold'?'Dispatcher':'Supervisor'
  const [kind,principalAttrs]=action==='SendPhone'||action==='Escalate'
    ? ['Workflow',attrs({workflowName:'Hold',channel:mode})]
    : team && binding
      ? ['BoundDriver',attrs({driverChatHash:'bound',boundRunId:binding.runId,
          boundEdition:binding.edition,boundMessageId:binding.messageId})]
      : team
        ? ['TeamOperator',attrs({operatorId:'desk',dutyRole:role,consentActive:armed})]
        : ['VisitorSession',attrs({sessionId:ownerSessionId,simulatedRole:role})]
  const issue=action==='IssueHold'
  const resourceAttrs=issue
    ? attrs({mode,ownerSessionId,previewDecision:historical.assessment.decision,isStale:!historical.slice.valid,approvedRecipient:team&&armed})
    : attrs({mode,ownerSessionId,runId,ownerState,caseState,noticeState,deliveryState,armed,
        approvedRecipient:team&&armed,boundEdition:edition,boundMessageId:binding?.messageId??'browser'})
  const principal={entityType:'KohraGuard::'+kind,entityId:'actor'}
  const resource={entityType:'KohraGuard::'+(issue?'TrialSnapshot':'Incident'),entityId:runId}
  const late=now>=run.ackDeadlineEpochSec*1000
  const contexts={
    IssueHold:{requestedMode:mode,consentActive:armed},
    SendPhone:{isExpired:noticeState!=='ACTIVE',alreadyAttempted:facts.attempted===true},
    Acknowledge:{deadlineReached:late,edition:binding?.edition??edition,messageId:binding?.messageId??'browser'},
    Escalate:{overdueUnanswered:late&&ownerState==='AWAITING_DRIVER',deliveryFailed:failed(run)},
    TakeReview:{requestedMode:mode},
    ResolveDrill:{requestedMode:mode,...evidenceFor(run,facts.packetId,now),localConfirmationChecked:facts.confirmed===true}
  }
  return {policyStoreId:process.env.POLICY_STORE_ID!,principal,resource,
    action:{actionType:'KohraGuard::Action',actionId:action},context:{contextMap:attrs(contexts[action])},
    entities:{entityList:[{identifier:principal,attributes:principalAttrs,parents:[]},
      {identifier:resource,attributes:resourceAttrs,parents:[]}]}}
}

export function mapDecision(action:Action,response:Partial<IsAuthorizedOutput>,aliases:Record<string,string>,start:number):PolicyDecision {
  const ids=(response.determiningPolicies??[]).map(p=>p.policyId??'')
  const mapped=ids.map(id=>aliases[id]??'')
  const valid=!response.errors?.length && (response.decision==='ALLOW'||response.decision==='DENY') &&
    (response.decision==='DENY'||mapped.length>0) &&
    mapped.every(a=>rules[a]?.effect===(response.decision==='ALLOW'?'permit':'forbid'))
  const verdict=valid ? response.decision! : 'UNAVAILABLE'
  const first='forbid-resolve-hold-still-present'
  const determiningAliases=valid?mapped.sort((a,b)=>Number(b===first)-Number(a===first)):[]
  const plainReason=!valid?'Authorization unavailable. No action taken.':
    rules[determiningAliases[0]??'']?.plainReason??'No matching permission for this action.'
  return {action,verdict,source:'AVP',determiningAliases,determiningPolicyIds:[],plainReason,
    evaluationErrors:valid?[]:['AUTHORIZATION_UNAVAILABLE'],evaluatedAtUtc:iso(start),latencyMs:Math.max(0,Date.now()-start)}
}
export async function authorize(action:Action,run:DrillRun,facts:Facts={}):Promise<PolicyDecision> {
  const start=Date.now()
  try {
    const aliases=JSON.parse(process.env.POLICY_ALIASES!)
    const result=await client.send(new IsAuthorizedCommand(requestFor(action,run,facts,start)),
      {abortSignal:AbortSignal.timeout(1800)})
    return mapDecision(action,result,aliases,start)
  } catch {
    return mapDecision(action,{}, {},start)
  }
}
export function requireAllow(d:PolicyDecision) {
  if (d.verdict!=='ALLOW') throw new Problem(d.verdict==='DENY'?403:503,d.verdict,d.plainReason,d)
}
