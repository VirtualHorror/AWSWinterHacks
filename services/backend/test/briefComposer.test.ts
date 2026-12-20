import { BedrockRuntimeClient, ConverseCommand } from '@aws-sdk/client-bedrock-runtime'
import { SSMClient } from '@aws-sdk/client-ssm'
import type { DutyBriefFacts } from '@kohraguard/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { handler } from '../src/briefComposer.js'

const facts: DutyBriefFacts = {
  coachRunLabel: 'Y-05',
  limitingAreaName: 'Mathura',
  limitingVisibilityM: 80,
  ownerState: 'SUPERVISOR_DUE',
  noticeState: 'ACTIVE',
  recordVersion: 3,
  validUntilIst: '05:30 IST',
}
const choice = {
  reasonClauseId: 'REASON_DRIVER_UNANSWERED',
  actionClauseId: 'ACTION_TAKE_OWNERSHIP',
  recordVersion: 3,
}
const reply = (text: string, stopReason = 'end_turn') => ({
  output: { message: { role: 'assistant', content: [{ text }] } },
  stopReason,
  usage: { inputTokens: 120, outputTokens: 42, totalTokens: 162 },
})
const enabled = { Parameter: { Value: 'true' } }
const getFlag = vi.fn()
const converse = vi.fn()

describe('IAM shift brief', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    getFlag.mockReset().mockResolvedValue(enabled)
    converse.mockReset().mockResolvedValue(reply(JSON.stringify(choice)))
    // Exercise the real Strands loop, Bedrock adapter, shared verifier and templates offline.
    vi.spyOn(SSMClient.prototype, 'send').mockImplementation(getFlag)
    vi.spyOn(BedrockRuntimeClient.prototype, 'send').mockImplementation(converse)
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('sends only abstract state and applicable IDs, then binds the chosen pair locally', async () => {
    const result = await handler(facts)
    expect(result).toMatchObject({ ...choice, status: 'VERIFIED_SELECTION' })
    expect(result.text).toContain('Mathura 80 m')
    expect(result.text).toContain('Claim ownership of Y-05')
    expect(getFlag.mock.calls[0]![0].input).toEqual({ Name: '/kohraguard/ai-enabled' })
    expect(converse).toHaveBeenCalledTimes(1)
    const command = converse.mock.calls[0]![0]
    expect(command).toBeInstanceOf(ConverseCommand)
    expect(command.input).toMatchObject({
      modelId: 'apac.amazon.nova-lite-v1:0',
      inferenceConfig: { maxTokens: 96, temperature: 0 },
    })
    expect(command.input.toolConfig).toBeUndefined()
    const prompt = JSON.stringify(command.input)
    expect(prompt).toContain('REASON_DRIVER_UNANSWERED')
    expect(prompt).toContain('ACTION_TAKE_OWNERSHIP')
    expect(prompt).not.toMatch(/Mathura|Y-05|05:30|REASON_NOTICE_EXPIRED_OPEN/)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('checks the switch afresh and fails closed for an unreadable or malformed value', async () => {
    await handler(facts)
    getFlag.mockResolvedValueOnce({ Parameter: { Value: 'false' } })
      .mockResolvedValueOnce({ Parameter: { Value: 'TRUE' } })
      .mockRejectedValueOnce(new Error('private-error'))
    for (let i = 0; i < 3; i++) {
      const result = await handler(facts)
      expect(result.status).toBe('TEMPLATE_DISABLED')
      expect(result.text).toContain('Supervisor review needed for Y-05')
      expect(result.detail).not.toContain('private-error')
    }
    expect(getFlag).toHaveBeenCalledTimes(4)
    expect(converse).toHaveBeenCalledTimes(1)
  })

  it('skips inference before escalation and after supersession', async () => {
    expect((await handler({ ...facts, ownerState: 'AWAITING_DRIVER' })).status).toBe('TEMPLATE_DISABLED')
    expect((await handler({ ...facts, noticeState: 'SUPERSEDED' })).status).toBe('TEMPLATE_DISABLED')
    expect(converse).not.toHaveBeenCalled()
  })

  it('filters inapplicable IDs in the prompt and verifier after ownership changes', async () => {
    const result = await handler({ ...facts, ownerState: 'SUPERVISOR_CLAIMED', noticeState: 'EXPIRED' })
    expect(result.status).toBe('TEMPLATE_INVALID')
    expect(result.text).toContain('05:30 IST notice expired')
    expect(result.text).not.toMatch(/Driver has not acknowledged|Claim ownership/)
    const prompt = JSON.stringify(converse.mock.calls[0]![0].input)
    expect(prompt).toContain('REASON_NOTICE_EXPIRED_OPEN')
    expect(prompt).not.toMatch(/REASON_DRIVER_UNANSWERED|ACTION_TAKE_OWNERSHIP/)
  })

  it('starts a fresh turn and binds an expired notice to local time after a claim', async () => {
    await handler(facts)
    converse.mockResolvedValueOnce(reply(JSON.stringify({
      reasonClauseId: 'REASON_NOTICE_EXPIRED_OPEN',
      actionClauseId: 'ACTION_KEEP_AT_DEPOT',
      recordVersion: 4,
    })))
    const result = await handler({ ...facts, ownerState: 'SUPERVISOR_CLAIMED', noticeState: 'EXPIRED', recordVersion: 4 })
    expect(result.status).toBe('VERIFIED_SELECTION')
    expect(result.text).toContain('05:30 IST notice expired')
    expect(result.text).toContain('Keep Y-05 at the depot')
    expect(converse.mock.calls[1]![0].input.messages).toHaveLength(1)
  })

  it.each([
    ['surrounding prose', 'unsafe-output ' + JSON.stringify(choice)],
    ['unexpected field name', JSON.stringify({ ...choice, 'unsafe-output': 1 })],
    ['stale version', JSON.stringify({ ...choice, recordVersion: 'unsafe-output' })],
    ['duplicate key hiding a stale version', '{"recordVersion":2,' + JSON.stringify(choice).slice(1)],
    ['expired reason on an active notice', JSON.stringify({ ...choice, reasonClauseId: 'REASON_NOTICE_EXPIRED_OPEN' })],
  ])('rejects %s without reflecting model data', async (_, text) => {
    converse.mockResolvedValueOnce(reply(text))
    const result = await handler(facts)
    expect(result.status).toBe('TEMPLATE_INVALID')
    expect(result.actionClauseId).toBe('ACTION_SUPERVISOR_REVIEW')
    expect(JSON.stringify(result)).not.toContain('unsafe-output')
  })

  it('suppresses model printing, SDK warnings and provider errors', async () => {
    const out = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    converse.mockResolvedValueOnce(reply('unsafe-output', 'unsafe-output'))
      .mockRejectedValueOnce(Object.assign(new Error('unsafe-output'), { name: 'ThrottlingException' }))
    const results = await Promise.all([handler(facts), handler(facts)])
    expect(results.map(r => r.status)).toEqual(['TEMPLATE_INVALID', 'TEMPLATE_INVALID'])
    expect(converse).toHaveBeenCalledTimes(2)
    expect(JSON.stringify([results, out.mock.calls, warn.mock.calls, error.mock.calls])).not.toContain('unsafe-output')
  })

  it('rejects a truncated turn even if the partial text parses', async () => {
    converse.mockResolvedValueOnce(reply(JSON.stringify(choice), 'max_tokens'))
    expect((await handler(facts)).status).toBe('TEMPLATE_INVALID')
  })

  it('aborts a stalled switch read and never starts a late model call', async () => {
    getFlag.mockImplementationOnce(() => new Promise(resolve => setTimeout(() => resolve(enabled), 3100)))
    const result = handler(facts)
    await vi.advanceTimersByTimeAsync(3000)
    await expect(result).resolves.toMatchObject({ status: 'TEMPLATE_TIMEOUT', elapsedMs: 3000 })
    expect(getFlag.mock.calls[0]![1].abortSignal.aborted).toBe(true)
    await vi.advanceTimersByTimeAsync(100)
    expect(converse).not.toHaveBeenCalled()
  })

  it('shares a hard three-second deadline even when transport ignores cancellation', async () => {
    getFlag.mockImplementationOnce(() => new Promise(resolve => setTimeout(() => resolve(enabled), 700)))
    converse.mockImplementationOnce(() => new Promise(() => {}))
    const result = handler(facts)
    await vi.advanceTimersByTimeAsync(2999)
    const signal = converse.mock.calls[0]![1].abortSignal
    expect(signal.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await expect(result).resolves.toMatchObject({ status: 'TEMPLATE_TIMEOUT', elapsedMs: 3000 })
    expect(signal.aborted).toBe(true)
  })
})
