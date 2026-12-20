import { Logger } from '@aws-lambda-powertools/logger'
import { Tracer } from '@aws-lambda-powertools/tracer'

// Never capture event, Lambda context, provider exceptions, response bodies or outbound URLs.
export function instrument<I,O>(serviceName: string, fn: (event:I)=>Promise<O>) {
  const logger = new Logger({ serviceName })
  const tracer = new Tracer({ serviceName, captureHTTPsRequests: false })
  return async (event:I):Promise<O> => {
    const start = Date.now()
    const parent = tracer.getSegment()
    const segment = parent?.addNewSubsegment(serviceName)
    let ok = false
    try {
      const result = await fn(event)
      ok = true
      return result
    } catch {
      // Only workflow tasks should propagate failures to the platform.
      throw new Error('Task unavailable')
    } finally {
      segment?.addAnnotation('completed',ok)
      segment?.close()
      logger.info('Invocation', {ok, elapsedMs:Date.now()-start})
    }
  }
}
