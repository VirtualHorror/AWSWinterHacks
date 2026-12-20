import { PollyClient,SynthesizeSpeechCommand } from '@aws-sdk/client-polly'
import { historical } from './domain.js'

// The same fixed drill script is used at publication and by the private notifier.
export async function synthesize(client:PollyClient) {
  const {hi,en}=historical.notice
  const speech='<speak>'+hi.voiceScript+'<break time="250ms"/><lang xml:lang="en-IN">'+en.voiceScript+'</lang></speak>'
  const {AudioStream}=await client.send(new SynthesizeSpeechCommand({
    Engine:'neural',VoiceId:'Kajal',LanguageCode:'hi-IN',TextType:'ssml',Text:speech,OutputFormat:'mp3'
  }),{abortSignal:AbortSignal.timeout(3000)})
  if(!AudioStream) throw new Error('No audio')
  const bytes=await AudioStream.transformToByteArray()
  if(!bytes.length) throw new Error('Empty audio')
  return bytes
}
