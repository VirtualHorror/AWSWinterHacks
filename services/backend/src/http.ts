import type { APIGatewayProxyEventV2 } from 'aws-lambda'
import type { DrillRun,PolicyDecision } from '@kohraguard/core'
import { check, Problem, project } from './domain.js'

export type Request=APIGatewayProxyEventV2
export function json(statusCode:number,data:unknown) {
  return {statusCode,headers:{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'},
    body:JSON.stringify(data)}
}
export function parseBody(req:Request,maxBytes=2048):unknown {
  check(/^application\/json(?:;|$)/i.test(req.headers['content-type']??'') && !req.isBase64Encoded,
    415,'TYPE','JSON required.')
  check(req.body && Buffer.byteLength(req.body)<=maxBytes,400,'BODY','Invalid request size.')
  try{return JSON.parse(req.body)}catch{throw new Problem(400,'JSON','Invalid JSON.')}
}
export function snapshot(run:DrillRun|null,decision?:PolicyDecision) {
  const serverNowMs=Date.now()
  return {run:run?project(run,serverNowMs):null,serverNowMs,decision}
}
