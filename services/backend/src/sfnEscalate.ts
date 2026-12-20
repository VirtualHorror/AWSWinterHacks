import { escalate } from './steps.js'
import { instrument } from './telemetry.js'
export const handler=instrument('sfnEscalate',escalate)
