import { GetParametersCommand,SSMClient } from '@aws-sdk/client-ssm'

const ssm=new SSMClient({maxAttempts:1})
export async function settings(...paths:string[]) {
  const prefix='/kohraguard/'
  const Names=paths.map(p=>prefix+p)
  const {Parameters}=await ssm.send(new GetParametersCommand({Names,WithDecryption:true}),
    {abortSignal:AbortSignal.timeout(1300)})
  const value=(key:string)=>Parameters?.find(p=>p.Name===prefix+key)?.Value
  if(paths.some(p=>!value(p))) throw new Error('Configuration unavailable')
  return {armed:value('team-send-armed')==='true',chat:value('telegram/chat-id')!,
    token:value('telegram/bot-token')!,hook:value('telegram/webhook-secret')!}
}
