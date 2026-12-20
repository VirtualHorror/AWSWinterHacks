import { expect,it } from 'vitest'
import { permitsRequest, validateCommand } from '../desk-security.js'
const host='127.0.0.1:4785'
const origin='http://'+host
it('limits desk reads to loopback and same-origin browser contexts',()=>{
  expect(permitsRequest({host},'GET')).toBe(true)
  expect(permitsRequest({host:'localhost:4785'},'GET')).toBe(false)
  expect(permitsRequest({host,'sec-fetch-site':'cross-site'},'GET')).toBe(false)
  expect(permitsRequest({host,origin:'https://example.org'},'GET')).toBe(false)
})
it('requires exact origin and JSON for operator mutations',()=>{
  expect(permitsRequest({host,origin,'content-type':'application/json'},'POST')).toBe(true)
  expect(permitsRequest({host,'content-type':'application/json'},'POST')).toBe(false)
  expect(permitsRequest({host,origin,'content-type':'text/plain'},'POST')).toBe(false)
})
it('does not forward arbitrary fields or a driver ACK, even with the correct desk session',()=>{
  expect(validateCommand({command:'status'})).toBeTruthy()
  expect(validateCommand({command:'start',operationId:'x'.repeat(32),chat:'any'})).toBeUndefined()
  expect(validateCommand({command:'act',runId:'t'+'x'.repeat(22),expectedVersion:2,action:'ACKNOWLEDGE'})).toBeUndefined()
  expect(validateCommand({command:'start',operationId:'a'.repeat(32),recipient:'other'})).toBeUndefined()
})
