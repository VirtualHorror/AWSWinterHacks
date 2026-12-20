import type { IncomingHttpHeaders } from 'node:http'
import { commandSchema } from '../services/backend/src/operatorContract.js'

export const host='127.0.0.1:4785'
export const origin='http://'+host
export function permitsRequest(headers:IncomingHttpHeaders,method:string) {
  if(headers.host!==host || (headers.origin!==undefined && headers.origin!==origin)) return false
  if(headers['sec-fetch-site'] && !['same-origin','none'].includes(headers['sec-fetch-site'])) return false
  return method==='GET' || (method==='POST' && headers.origin===origin && headers['content-type']==='application/json')
}
export function validateCommand(body:unknown) {
  const parsed=commandSchema.safeParse(body)
  return parsed.success?parsed.data:undefined
}
