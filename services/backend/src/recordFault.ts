import { fault } from './steps.js'
import { instrument } from './telemetry.js'
export const handler=instrument('recordFault',fault)
