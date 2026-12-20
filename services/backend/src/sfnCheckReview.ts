import { review } from './steps.js'
import { instrument } from './telemetry.js'
export const handler=instrument('sfnCheckReview',review)
