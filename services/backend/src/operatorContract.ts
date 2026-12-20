import { z } from 'zod'
const runId=z.string().regex(/^[st][A-Za-z0-9_-]{22}$/)
const teamId=z.string().regex(/^t[A-Za-z0-9_-]{22}$/)
export const commandSchema=z.discriminatedUnion('command',[
  z.strictObject({command:z.literal('start'),operationId:z.string().regex(/^[0-9a-f]{32}$/)}),
  z.strictObject({command:z.literal('status'),runId:teamId.optional()}),
  z.strictObject({command:z.literal('tryClose'),runId:teamId.optional()}),
  z.strictObject({command:z.literal('history'),runId}),
  z.strictObject({command:z.literal('brief'),runId}),
  z.strictObject({command:z.literal('act'),runId:teamId,expectedVersion:z.int().positive(),
    action:z.enum(['TAKE_REVIEW','LOAD_RECHECK','RESOLVE']),recheckPacketId:z.string().max(64).optional(),
    localConfirmationChecked:z.boolean().optional()})
])
