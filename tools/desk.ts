import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { extname } from 'node:path'
import { invokeOperator,outputs,safeMain } from './aws.js'
import { origin,permitsRequest,validateCommand } from './desk-security.js'

const types:Record<string,string>={'.js':'application/javascript','.css':'text/css','.woff':'font/woff',
  '.woff2':'font/woff2','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon'}
const sessions=new Map<string,number>()
async function main() {
  const {site,operator}=await outputs()
  const dist=new URL('../apps/web/dist/',import.meta.url)
  const index=await readFile(new URL('index.html',dist))
  const server=createServer(async(req,res)=>{
    res.setHeader('cache-control','no-store')
    res.setHeader('x-frame-options','DENY')
    res.setHeader('x-content-type-options','nosniff')
    res.setHeader('cross-origin-resource-policy','same-origin')
    res.setHeader('content-security-policy',"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
    const json=(code:number,data:unknown)=>{res.writeHead(code,{'content-type':'application/json'});res.end(JSON.stringify(data))}
    const refuse=(code=403)=>json(code,{code:'DESK',message:'Request unavailable.',retrySafe:false})
    const path=req.url??''
    if(!permitsRequest(req.headers,req.method??'')) return refuse()
    try {
      if(req.method==='POST'){
        const nonce=req.headers['x-kg-desk']
        if(path!=='/desk'||typeof nonce!=='string'||(sessions.get(nonce)??0)<=Date.now()) return refuse()
        const buffers:Buffer[]=[]
        let size=0
        for await(const chunk of req) {
          size+=chunk.length
          if(size>2048) return refuse(413)
          buffers.push(chunk)
        }
        let cmd
        try {cmd=validateCommand(JSON.parse(Buffer.concat(buffers).toString()))} catch {return refuse(400)}
        if(!cmd) return refuse(400)
        const result=await invokeOperator(operator,cmd)
        return json(result.statusCode,result.data)
      }
      if(path==="/desk/session") {
        const nonce=randomBytes(32).toString('base64url')
        for(const [key,expiry] of sessions) if(expiry<=Date.now()) sessions.delete(key)
        sessions.set(nonce,Date.now()+8*3600000)
        return json(200,{nonce,publicOrigin:site})
      }
      if(['/dispatch','/supervisor','/'].includes(path)){
        res.writeHead(200,{'content-type':types['.html']});res.end(index);return
      }
      if(path==='/favicon.svg'||/^\/assets\/[\w.-]+$/.test(path)&&types[extname(path)]){
        const content=await readFile(new URL(path.slice(1),dist))
        res.writeHead(200,{'content-type':types[extname(path)]});res.end(content);return
      }
      if(['/v1/corridor?mode=historical','/v1/corridor?mode=live','/v1/voice'].includes(path)){
        const audio=path==='/v1/voice'
        const response=await fetch(site+(audio?'/audio/dec15-y05-kajal.mp3':path),{redirect:'error',signal:AbortSignal.timeout(9000)})
        if(!response.ok) return refuse(503)
        const bytes=Buffer.from(await response.arrayBuffer())
        res.writeHead(200,{'content-type':audio?'audio/mpeg':'application/json','content-length':bytes.length})
        res.end(bytes);return
      }
      return refuse(404)
    }catch {if(!res.headersSent) refuse(503);else res.end()}
  })
  server.on('error',()=>{console.error('Unable to bind operator desk on loopback.');process.exitCode=1})
  server.listen(4785,'127.0.0.1',()=>{
    const urls=['dispatch','supervisor'].map(view=>origin+'/'+view)
    console.log('KohraGuard operator desk. Only the dispatch Send control starts a phone drill.')
    console.log('  Dispatch:   '+urls[0])
    console.log('  Supervisor: '+urls[1])
    if(!process.argv.includes('--no-open') && (process.env.DISPLAY||process.env.WAYLAND_DISPLAY)){
      const browser=spawn('google-chrome',['--new-window',...urls],{detached:true,stdio:'ignore'})
      browser.on('error',()=>console.error('Open the loopback URLs above manually.'))
      browser.unref()
    }
  })
}
await safeMain(main)
