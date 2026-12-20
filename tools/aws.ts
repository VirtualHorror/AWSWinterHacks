import { fromIni } from '@aws-sdk/credential-providers'
import { CloudFormationClient, DescribeStacksCommand } from '@aws-sdk/client-cloudformation'
import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda'

export const config={region:'ap-south-1',credentials:fromIni({profile:'winterhacks'}),maxAttempts:2}
const lambda=new LambdaClient({...config,maxAttempts:1})
export async function outputs(){
  const stack=await new CloudFormationClient(config).send(new DescribeStacksCommand({StackName:'KohraGuard'}))
  const fields=Object.fromEntries((stack.Stacks?.[0]?.Outputs??[]).map(o=>[o.OutputKey!,o.OutputValue!]))
  const site=new URL(fields.SiteUrl!)
  if(site.protocol!=='https:'||!site.hostname.endsWith('.cloudfront.net')||!fields.OperatorName) throw new Error('Unexpected stack')
  return {site:site.origin,operator:fields.OperatorName,bucket:fields.BucketName!,
    distribution:fields.DistributionId!,api:fields.ApiUrl!,workflow:fields.WorkflowName!}
}
export async function invokeOperator(name:string,cmd:object) {
  const result=await lambda.send(new InvokeCommand({FunctionName:name,Payload:Buffer.from(JSON.stringify(cmd))}),
    {abortSignal:AbortSignal.timeout(18000)})
  if(!result.Payload||result.FunctionError) throw new Error('Operator unavailable')
  return JSON.parse(Buffer.from(result.Payload).toString()) as {statusCode:number,data:Record<string,unknown>}
}
export async function safeMain(run:()=>Promise<void>) {
  try {await run()} catch (e) {
    const code=e instanceof Error && /^[A-Za-z]{2,50}$/.test(e.name)?e.name:'Error'
    console.error('Operation failed ('+code+'). No provider payloads displayed.')
    process.exitCode=1
  }
}
