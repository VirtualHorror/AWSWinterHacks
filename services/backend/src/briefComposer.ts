import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm'
import { Agent, BedrockModel, configureLogging } from '@strands-agents/sdk'
import {
  buildDutyBriefInventory,
  buildFallbackDutyBrief,
  verifyClauseSelection,
  type DutyBriefFacts,
  type DutyBriefResult,
} from '@kohraguard/core'
import { instrument } from './telemetry.js'

const budgetMs = 3000
const region = 'ap-south-1'
const ssm = new SSMClient({ region, maxAttempts: 1 })
const fallbackDetails = {
  TEMPLATE_DISABLED: 'AI selection is disabled.',
  TEMPLATE_TIMEOUT: 'Selection exceeded the time limit.',
  TEMPLATE_INVALID: 'No valid selection was received.',
}

// This Lambda alone loads Strands. SDK diagnostics can contain provider bodies.
const discard = () => {}
configureLogging({ debug: discard, info: discard, warn: discard, error: discard })
const model = new BedrockModel({
  region,
  modelId: process.env.NOVA_MODEL_ID ?? 'apac.amazon.nova-lite-v1:0',
  temperature: 0,
  maxTokens: 96,
  stream: false,
  clientConfig: { maxAttempts: 1 },
})

function applicableInventory(facts: DutyBriefFacts) {
  const inventory = buildDutyBriefInventory(facts)
  const due = facts.ownerState === 'SUPERVISOR_DUE'
  return {
    ...inventory,
    reasons: inventory.reasons.filter(({ id }) =>
      id === inventory.defaultReasonId ||
      (facts.noticeState === 'ACTIVE' && id === 'REASON_HOLD_STILL_ACTIVE')),
    actions: inventory.actions.filter(({ id }) =>
      id === 'ACTION_SUPERVISOR_REVIEW' ||
      id === (due ? 'ACTION_TAKE_OWNERSHIP' : 'ACTION_KEEP_AT_DEPOT')),
  }
}

export const handler = instrument('briefComposer', async (facts: DutyBriefFacts): Promise<DutyBriefResult> => {
  const start = Date.now()
  const elapsed = () => Date.now() - start
  const inventory = applicableInventory(facts)
  const fallback = (status: keyof typeof fallbackDetails) =>
    buildFallbackDutyBrief(inventory, status, elapsed(), fallbackDetails[status])
  const escalated = facts.ownerState === 'SUPERVISOR_DUE' || facts.ownerState === 'SUPERVISOR_CLAIMED'
  const issued = facts.noticeState === 'ACTIVE' || facts.noticeState === 'EXPIRED'
  if (!escalated || !issued || !Number.isSafeInteger(facts.recordVersion)) return fallback('TEMPLATE_DISABLED')

  // Race both operations against the same deadline, even if a transport ignores abort.
  const controller = new AbortController()
  const { signal } = controller
  const deadline = new Promise<never>((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  })
  const timer = setTimeout(() => controller.abort(), budgetMs - elapsed())
  try {
    const setting = await Promise.race([
      ssm.send(new GetParameterCommand({ Name: '/kohraguard/ai-enabled' }), { abortSignal: signal })
        .catch(() => undefined),
      deadline,
    ])
    if (elapsed() >= budgetMs) return fallback('TEMPLATE_TIMEOUT')
    if (setting?.Parameter?.Value !== 'true') return fallback('TEMPLATE_DISABLED')

    // Fresh agent per request. Keep names, places, measurements and rendered clauses local.
    const agent = new Agent({
      model, tools: [], printer: false, retryStrategy: null,
      systemPrompt: 'Select the most useful reason and next action for a supervisor taking over a hold. ' +
        'Return ONLY a raw single-line JSON object starting with { and ending with }. ' +
        'Never wrap in markdown code fences or backticks. ' +
        'Required keys: reasonClauseId (from reasons), actionClauseId (from actions), ' +
        'recordVersion (unchanged integer). No extra keys or prose.',
    })
    const prompt = JSON.stringify({
      ownerState: facts.ownerState,
      noticeState: facts.noticeState,
      recordVersion: facts.recordVersion,
      reasons: inventory.reasons.map(r => r.id),
      actions: inventory.actions.map(a => a.id),
    })
    const result = await Promise.race([
      agent.invoke(prompt, { cancelSignal: signal, limits: { turns: 1 } }),
      deadline,
    ])
    if (elapsed() >= budgetMs) return fallback('TEMPLATE_TIMEOUT')
    const { content } = result.lastMessage
    if (result.stopReason !== 'endTurn' || content.length !== 1 || content[0]?.type !== 'textBlock') {
      return fallback('TEMPLATE_INVALID')
    }
    // JSON.parse collapses duplicate keys. This flat schema has exactly three field separators.
    if (content[0].text.match(/"\s*:/g)?.length !== 3) return fallback('TEMPLATE_INVALID')
    const verified = verifyClauseSelection(content[0].text, inventory, facts.recordVersion, elapsed())
    // Invalid verifier diagnostics may quote untrusted keys or a stale model version.
    return verified.status === 'VERIFIED_SELECTION' ? verified : fallback('TEMPLATE_INVALID')
  } catch {
    return fallback(signal.aborted || elapsed() >= budgetMs ? 'TEMPLATE_TIMEOUT' : 'TEMPLATE_INVALID')
  } finally {
    clearTimeout(timer)
  }
})
