# Turn 3 → Turn 4 Handoff Note

> Historical snapshot from 20 December. See the [current handoff](../HANDOFF.md) for the submission status and local review instructions. The 25-second reply window here predates the phone test. [Turn 4A](turn-4a-to-turn-4b.md) records the change to 35 seconds and the shorter recording.

- **Timestamp (IST):** 2026-12-20 11:40 IST
- **Branch:** `main` (uncommitted local repo; `origin` → `https://github.com/VirtualHorror/AWSWinterHacks.git`; do not push until final review/cleanup)
- **Owner:** Antigravity (Turn 3 finish & live deploy) → User / Turn 4 (Live Physical Phone Telegram Drill + Submission Recording & Repo Commit)
- **Full Technical Handoff:** See root [HANDOFF.md](../HANDOFF.md).

## Live Deployment Summary

- **Public CloudFront HTTPS URL:** `https://d2l5k41kdjatjt.cloudfront.net`
- **AWS Region / Profile:** `ap-south-1` (Mumbai) / `--profile winterhacks`
- **CloudFormation Stack:** `KohraGuard` (`UPDATE_COMPLETE`, 98 resources, zero Docker, zero `ReservedConcurrentExecutions`, 3-day CloudWatch log retention)
- **Published Static Assets & Polly Audio:** `apps/web/dist/` + bilingual **Amazon Polly neural `Kajal`** preview MP3 (`/audio/dec15-y05-kajal.mp3`, `150,236 bytes`) uploaded to private S3 behind CloudFront OAC + `/*` invalidation completed.
- **Telegram Webhook:** Registered against `<api-origin>/v1/telegram` (`allowed_updates: ["callback_query"]`, `pendingUpdates: 0`, `lastError: null`); tokens and secrets read strictly in memory from SSM `SecureString` and never logged.

## Completed in Turn 3 (Finishing Codex's Mid-Turn Work)

- **Stalled workflow-start recovery edge case (`services/backend/src/incidents.ts`, `services/backend/src/operatorApi.ts`, `apps/web/src/components/DemoInboxSheet.tsx`, `services/backend/test/incidents.test.ts`):**
  - Guarded `start(run)` so replaying the same `operationId` at or after notice expiry (`T+90s`) never calls `StartExecution` or retries phone delivery.
  - Reconciled expired `pendingStart` reservations in `operatorStatus()` (and late `start` replays) to `caseState: "NEEDS_REVIEW"`, `workflowOutcome: "FAULT"`, `deliveryState: "UNCERTAIN"` without removing the `ACTIVE` pointer, allowing supervisor `TAKE_REVIEW` → `LOAD_RECHECK` → `RESOLVE` to complete cleanly.
  - Updated `DemoInboxSheet` heading so faulted `NEEDS_REVIEW` cases display `"Y-05 needs you"` instead of `"Awaiting driver acknowledgement"`.
  - Expanded the offline unit test to verify the full `StartExecution` failure → late replay no-op → post-expiry `FAULT`/`NEEDS_REVIEW` → `TAKE_REVIEW` → `LOAD_RECHECK` → `RESOLVE` → `ACTIVE` pointer cleanup flow.
- **Live Strands + Bedrock Nova Lite raw JSON compliance (`services/backend/src/briefComposer.ts`):**
  - Live smoke revealed `apac.amazon.nova-lite-v1:0` wrapped its JSON inside markdown code fences (` ```json ... ``` `), which our fail-closed verifier correctly caught and fell back to `TEMPLATE_INVALID`.
  - Tightened the `briefComposer` system prompt to require a raw single-line JSON object starting with `{` and ending with `}` without backticks or fences, while keeping `verifyClauseSelection()` 100% strict.
  - Redeployed `briefComposer` and verified live `VERIFIED_SELECTION` (`785 ms`) + live SSM kill switch `TEMPLATE_DISABLED` (`24 ms`) and restored `/kohraguard/ai-enabled` to `"true"`.
- **Webhook verification safety (`tools/webhook.ts`):**
  - Asserted `!info.last_error_message` on `getWebhookInfo` and printed only scrubbed non-secret metadata (`path`, `allowedUpdates`, `pendingUpdates`, `lastError`).

## Verified Checks & Live AWS Evidence

| Check | Result |
|---|---|
| `npm run verify` (offline Vitest) | **16 test files, 123/123 tests passed** (`5.30 s`) |
| `npm run typecheck` (all workspaces + `tools`) | Exit `0` (`0` errors) |
| `npm run build` (`core` + `web` + 9 Node 22 ESM Lambdas) | Exit `0` (`9 independent Lambda ESM imports passed`) |
| `npx cdk synth --profile winterhacks --quiet` | Exit `0` |
| `GET /v1/corridor?mode=historical` | `HOLD`, `[6400, 8400, 80, 100] m`, `15 Dec 2025 04:30 IST`, `AWS_SANDBOX` |
| `GET /v1/corridor?mode=live` | `CHECK_LOCALLY`, `[7420, 7340, 7120, 7340] m` (`20 Dec 2026 11:15 IST`), `834 ms` cold / `20 ms` warm cache |
| `POST /v1/try-close` (live Amazon Verified Permissions (Cedar), abbreviated AVP below) | `DENY` (`41 ms` warm / `134 ms` cold), `forbid-resolve-hold-still-present` (+ 3 companion forbids) |
| `GET /v1/voice` → `/audio/dec15-y05-kajal.mp3` | `302` → `200`/`206` `audio/mpeg` (`150,236 bytes`) |
| `POST /v1/telegram` (unsigned probe) | Blocked `403` |
| `POST /v1/drills` + Step Functions Standard | `Notify > DeliveryFailed > WaitForDriverDeadline > CheckOwnership > EscalationDue > Escalate > WaitForNoticeEnd > CheckReview > ReviewStatus > ReviewOutstanding ExecutionSucceeded`; escalated at `T+25.869s`; resolved `EXPIRED` with live AVP `ALLOW` (`permit-visitor-resolve-sandbox-drill`) |
| Live Strands + Bedrock Nova Lite brief | `VERIFIED_SELECTION` (`785 ms`); SSM `/kohraguard/ai-enabled=false` → `TEMPLATE_DISABLED` (`24 ms`, restored to `"true"`); earlier fence mismatch proved `TEMPLATE_INVALID` fallback (`530-838 ms`) |
| Telegram `getWebhookInfo` | `/v1/telegram`, `allowedUpdates: ["callback_query"]`, `pendingUpdates: 0`, `lastError: null` |
| Headless Chrome live CloudFront audit (`1440×900`, `1280×720`, `390×844`) | `0` console errors, `0` page errors, `0` failed network responses, `0` horizontal overflow, `AWS-BACKED SANDBOX` badge verified, 6-tile Koto pipeline strip populated, Polly audio played (`206`), escalation + `EXPIRED` + `DRILL_RESOLVED` + read-only receipt `#/receipt/{id}` verified |
| `impeccable detect https://d2l5k41kdjatjt.cloudfront.net/ --json` | `[]` (`0` errors, `0` warnings) |

## Next Concrete Steps (Turn 4)

1. **Run the live physical phone Telegram drill** using the private operator desk (local IAM bridge to Mumbai Lambda) (`npm run desk`) - confirm both `/dispatch` and `/supervisor` windows open cleanly, trigger **Send to team phone**, verify Polly neural `Kajal` voice note arrives on phone, test both driver ACK before `T+25s` and unanswered escalation + live supervisor brief + `TAKE_REVIEW` → `LOAD_RECHECK` → `RESOLVE`.
2. **After live phone testing**, optionally toggle `/kohraguard/team-send-armed` back to `"false"` when not actively demoing.
3. **Final repo polish & commit/push**: add README / demo evidence, verify secret scan clean, commit in logical units, and submit before 21:00 IST (hard deadline 23:59 IST).
