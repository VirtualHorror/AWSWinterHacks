// Run after a successful CDK deployment. Upload only the built site and fixed preview.
import { readFile,readdir } from 'node:fs/promises'
import { extname,join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CloudFrontClient, CreateInvalidationCommand } from '@aws-sdk/client-cloudfront'
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3'
import { PollyClient } from '@aws-sdk/client-polly'
import { synthesize } from '../services/backend/src/voice.js'
import { config,outputs,safeMain } from './aws.js'

const types:Record<string,string>={'.js':'application/javascript','.css':'text/css','.woff':'font/woff',
  '.woff2':'font/woff2','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.mp3':'audio/mpeg'}
await safeMain(async()=>{
  const stack=await outputs()
  const s3=new S3Client(config)
  const dist=fileURLToPath(new URL('../apps/web/dist/',import.meta.url))
  async function upload(Key:string,Body:Uint8Array){
    const ContentType=types[extname(Key)]
    if(!ContentType) throw new Error('Unknown asset')
    await s3.send(new PutObjectCommand({Bucket:stack.bucket,Key,Body,ContentType,
      CacheControl:Key.startsWith('assets/')?'public,max-age=31536000,immutable':Key.endsWith('.mp3')?'public,max-age=3600':'no-cache'}))
  }
  if(!process.argv.includes('--web-only')){
    const audio=await synthesize(new PollyClient(config))
    await upload('audio/dec15-y05-kajal.mp3',audio)
    console.log('Uploaded bilingual Kajal MP3',audio.length,'bytes')
  }
  const files=(await readdir(dist,{recursive:true,withFileTypes:true})).filter(f=>f.isFile() && f.name!=='index.html')
  await Promise.all(Array.from({length:6},async()=>{
    while(files.length){
      const f=files.pop()!
      const path=join(f.parentPath,f.name)
      await upload(path.slice(dist.length),await readFile(path))
    }
  }))
  await upload('index.html',await readFile(join(dist,'index.html')))
  const response=await new CloudFrontClient(config).send(new CreateInvalidationCommand({
    DistributionId:stack.distribution,InvalidationBatch:{CallerReference:crypto.randomUUID(),Paths:{Quantity:1,Items:['/*']}}
  }))
  console.log('Published',stack.site,'invalidation',response.Invalidation?.Status)
})
