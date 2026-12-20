import { build } from 'esbuild'
import { mkdtemp,copyFile,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'

const handlers=['publicApi','operatorApi','telegramWebhook','briefComposer','sfnNotify',
  'sfnCheckOwnership','sfnEscalate','sfnCheckReview','recordFault']
const scratch=await mkdtemp(join(tmpdir(),'kg-import-'))
try {
  await build({
    entryPoints:Object.fromEntries(handlers.map(name=>[name+'/index','src/'+name+'.ts'])),
    outdir:'dist',outExtension:{'.js':'.mjs'},platform:'node',target:'node22',bundle:true,
    format:'esm',minify:true,legalComments:'eof',logLevel:'warning',
    banner:{js:"import { createRequire as __kgRequire } from 'node:module';const require=__kgRequire(import.meta.url);"}
  })
  for(const name of handlers){
    const module=join(scratch,name+'.mjs')
    await copyFile('dist/'+name+'/index.mjs',module)
    try{
      execFileSync(process.execPath,['--input-type=module','-e',
        'const m=await import('+JSON.stringify(pathToFileURL(module).href)+'); if(typeof m.handler!=="function")process.exit(1)'],
        {cwd:scratch,stdio:'pipe',env:{AWS_REGION:'ap-south-1',AWS_EC2_METADATA_DISABLED:'true'}})
    } catch {throw new Error('Standalone import failed for '+name)}
  }
  console.log(handlers.length+' independent Lambda ESM imports passed.')
}finally{await rm(scratch,{recursive:true,force:true})}
