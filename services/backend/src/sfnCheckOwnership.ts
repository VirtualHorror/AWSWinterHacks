import { checkOwnership } from './steps.js'
import { instrument } from './telemetry.js'
export const handler=instrument('sfnCheckOwnership',checkOwnership)
