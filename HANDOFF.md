# KohraGuard | Local review and submission

**Monday, 21 December 2026.** The [public repository](https://github.com/VirtualHorror/AWSWinterHacks) is on `main` at `dd5beed`, committed on 20 December. The [CloudFront demo](https://d2l5k41kdjatjt.cloudfront.net/) is already live. The team submitted once before midnight. WeMakeDevs extended the **form** until **10:00 AM IST**. Use **Show or edit submission** for the existing entry.

These copy and documentation edits are local. Keep the original commit and its date intact. The team will decide separately whether to publish any changes. The [tour rules](https://www.wemakedevs.org/aws/rules) distinguish the build period from submission. The form extension alone does not establish a new build window.

## Publication checklist

- [Final form answers](docs/submission-form-final.md) cover the locked title, links, full project story, AWS tools and services, contributions and both feedback questions. Keep personal details in the existing form.
- [Recording script](docs/video-script-final.md) targets 2:48 at normal speed. Keep the full 17.304-second recording separate from the on-time tap. Use the final public or unlisted link in field 4. Check playback signed out.
- [Builder Center article](docs/builder-center-blog.md) is ready for editorial review. The team plans to add the final recording just before publishing around 09:25 IST, then append the live article URL to field 5. Keep the README free of video links.
- [README](README.md) connects each claim to source and tests. The [Eraser overview](docs/architecture.png), [detailed export](docs/architecture-detailed.png) and four [screen captures](docs/showcase/) are unchanged. The captures document the 20 December interface. Keep the watermarks intact.

## What a reviewer can reproduce

Intercity bus Y-05 is due to leave Greater Noida at 05:15 IST on 15 December 2025. The 04:30 archived forecast gives **6,400 / 8,400 / 80 / 100 m** at Greater Noida, Jewar, Mathura and Agra. The route average hides the two lowest estimates. Only the original hour determines the hold. The current forecast and later hours are separate comparisons.

The **simulated 90-second drill** compresses 05:15 to 05:30 IST into 90 seconds. A driver must acknowledge before 35 seconds. An unanswered message goes to the supervisor. At 90 seconds the active notice expires. An unresolved case stays open. A timely driver reply or a supervisor taking responsibility establishes ownership. Closing the drill requires two later weather hours that passed the checks (11:30 and 12:30 IST), a simulated local check and approval from **Amazon Verified Permissions (Cedar)**. These hours are valid for this case version for 60 seconds. Closure never authorizes departure.

The public site supports browser drills, saved audio, recorded events and a local summary preview. The **private operator desk (local IAM bridge to Mumbai Lambda)** at `127.0.0.1:4785` serves `/dispatch` and `/supervisor`. It uses AWS Identity and Access Management (IAM) credentials on the operator’s computer. Only this path can start a real phone trial, request a live Bedrock summary or retrieve filtered Step Functions execution history. The two private views share one operator identity.

## Local verification

Use the installed dependencies with Node 22.12 or later. The tests, type checks and build need no AWS credentials, Docker or phone.

```bash
npm run verify && npm run typecheck && npm run build
git diff --check
git status --short --branch
```

The expected baseline is 127 tests in 17 files and nine independent Lambda imports. Test the public fallback from a local static server using the built `apps/web/dist` directory. The private desk talks to AWS and is outside local verification. It reads the built HTML once on startup, so a previously running desk needs a restart to pick up revised labels.

Keep reference material, recordings, trials, build output, archives and private settings outside the submission. Scan the proposed files for credentials, account identifiers, private endpoints, receipt links and personal details. Never paste raw cloud output into a handoff.

## Evidence from 20 December

These dated observations describe the 20 December deployment. Current switch settings have not been checked.

| What we checked | Result and where to look |
|---|---|
| Archive and rules | [Turn 2](handoffs/turn-2-to-turn-3.md) records the original fixture digest and the early timing rules. [Current rules](packages/core/src/rules.json) replace the original 25-second cutoff with 35 seconds. |
| AWS deployment | [Turn 3](handoffs/turn-3-to-turn-4.md) records the 98-resource Mumbai stack, the public routes, 25 Cedar policies and the first Nova Lite failure. The 11:15 weather request took 834 ms, then 20 ms from cache. |
| Phone | [Turn 4A](handoffs/turn-4a-to-turn-4b.md) records the failed first trial and both corrected runs. Telegram acceptance took 5.654 seconds on the first trial. The 40.2-second figure measures server completion. |
| UI and tests | [Turn 5](handoffs/turn-5-code-freeze.md) describes the recorded interface. [Turn 6](handoffs/turn-6-audit-and-docs.md) checked the deployed resources, browser, audio, screenshots and test baseline. |
| Later measurements | The 17:30 weather capture followed a failed request. The early-close preview took 41 ms warm and 134 ms cold in a different run. A refused case update took 46 ms. These are samples of different operations. |

---

> **Historical record, 20 December.** The original handoff below preserves the deployment checks, seven debugging notes, API contracts and recording runbook. The branch, switches, deadlines and open tasks describe that day. The 21 December instructions above supersede the original publication steps. The [Turn 6 audit](handoffs/turn-6-audit-and-docs.md) supplies the corrected phone timings.

## 20 December handoff · KohraGuard Live Deployed, Phone-Verified & UI-Polished → Final Packaging, Video & Submission

**Generated**: 2026-12-20 13:14 IST
**Branch**: `main` (local Git initialized; `origin` → `https://github.com/VirtualHorror/AWSWinterHacks.git`; no commits or push yet)
**Status**: Ready for Final Packaging, Demo Recording, Clean Git Commit/Push & Hackathon Submission (WeMakeDevs × AWS Winter Hacks - deadline tonight, 20 Dec 2026 at 23:59 IST; target early submission by 21:00 IST)

## Goal

Ship **KohraGuard** (`Y-05 · Greater Noida → Jewar → Mathura → Agra` 05:15 IST dawn fog hold & accountability drill) - a zero-Docker, full-stack TypeScript monorepo live on AWS `ap-south-1` (`--profile winterhacks`) combining deterministic weather screening, live Amazon Verified Permissions (Cedar), Step Functions Standard, DynamoDB, Amazon Polly neural `Kajal`, opted-in Telegram voice delivery, and an SSM-gated Strands + Bedrock Nova Lite clause-selection shift brief - into a clean public GitHub repo with a judge-ready README, recorded live demo, and verified submission.

## Completed

- [x] **Core pure-TS domain engine & frozen Dec 15 Open-Meteo fixture (`packages/core/`, `fixtures/`):** Rules v1 (`rules.json`), geodesic corridor validator, shared Zod orthogonal state contracts (`notice`, `delivery`, `owner`, `case`), Open-Meteo normalizer, deterministic gate (`HOLD` / `CHECK_LOCALLY`), simulated 90-second drill (05:15-05:30 IST compressed to 90 s) on the integer server clock (`T+35 s` ACK cutoff, `T+90 s` exclusive `>=` expiry), tightened `17.3 s` bilingual EN/हिन्दी voice scripts, strict clause-selection verifier (`brief.ts`), SHA-256 fixture (`4a6839db...`, CC BY 4.0).
- [x] **Versioned Cedar schema & 25 static policies (`policies/`):** Strict schema for Amazon Verified Permissions (Cedar), abbreviated AVP below, and 25 `@id`-mapped static policies verified offline with `@cedar-policy/cedar-wasm` and deployed live to Amazon Verified Permissions (`STRICT` validation) with runtime policy-ID-to-alias mapping.
- [x] **Zero-Docker Node 22 ESM Lambda backend (`services/backend/`):** 9 `esbuild`-bundled Lambdas (`publicApi`, `operatorApi`, `telegramWebhook`, `briefComposer`, `sfnNotify`, `sfnCheckOwnership`, `sfnEscalate`, `sfnCheckReview`, `recordFault`) instrumented with Powertools Logger & Tracer. Includes post-expiry stalled-`StartExecution` recovery without retrying phone delivery, single clean receipt URL in Telegram caption, `2000 ms` `answerCallbackQuery` timeout, and raw single-line JSON system prompt for `apac.amazon.nova-lite-v1:0`.
- [x] **Single AWS CDK v2 stack deployed live in `ap-south-1` (`infra/`):** `KohraGuard` stack (`UPDATE_COMPLETE`, 98 resources, zero Docker, zero `ReservedConcurrentExecutions`, 3-day CloudWatch log retention) with single-origin CloudFront (`https://d2l5k41kdjatjt.cloudfront.net`) + private S3 OAC (`/*`, `/audio/*`, `/v1/*` with `ALL_VIEWER_EXCEPT_HOST_HEADER`), HTTP API throttling, 2 least-privilege DynamoDB on-demand tables (`PublicCases`, `PrivateBindings`), Step Functions Standard (`WaitForDriverDeadline` via `TimestampPath: "$.ackAt"`, `WaitForNoticeEnd` via `TimestampPath: "$.endAt"`), live AVP store + 25 policies, Strands + Bedrock Nova Lite composer, CloudWatch alarms.
- [x] **Live non-phone AWS smoke verified (`tools/smoke.ts --test-switch`):**
  - Historical Dec 15 fixture (`HOLD`, `[6400, 8400, 80, 100] m`) & live Open-Meteo via Mumbai Lambda (`CHECK_LOCALLY`, `834 ms` cold / `20 ms` DynamoDB TTL cache).
  - Live AVP `DENY` (`41 ms` warm / `134 ms` cold, `forbid-resolve-hold-still-present`) & `ALLOW` (`permit-visitor-resolve-sandbox-drill`).
  - Live Polly neural `Kajal` MP3 (`/v1/voice` `302` → `/audio/dec15-y05-kajal.mp3` `200`/`206`, `17.304 s`, `103,868 bytes`).
  - Live Step Functions Standard (`ExecutionSucceeded`), live Strands + Bedrock Nova Lite `VERIFIED_SELECTION` (`785 ms`), live SSM kill switch `TEMPLATE_DISABLED` (`24 ms`, restored to `"true"`).
  - Telegram callback-only webhook registered (`/v1/telegram`, `allowedUpdates: ["callback_query"]`, `pendingUpdates: 0`, `lastError: null`); unsigned `POST /v1/telegram` blocked (`403`).
- [x] **Real physical phone Telegram drills verified end-to-end (Run A & Run B):**
  - **Run A (`TEAM-WNUTA`):** On-time physical phone acknowledgement at `T+7.135 s` (before the `35 s` cutoff, too early to prove full playback of the `17.3 s` Polly `Kajal` voice note) → `AVP Acknowledge → ALLOW` → `DRIVER_ACKNOWLEDGED` → `DRILL_RESOLVED`.
  - **Run B (`TEAM-OEVJQ`):** Missed `35 s` ACK → `T+35 s` escalation (`Y-05 needs you`, `SUPERVISOR_DUE`) → `T+90 s` `EXPIRED` → clean supervisor recovery & resolution.
  - Confirmed `PrivateBindings` `ACTIVE` pointer is currently cleared (`present: false`).
- [x] **Operator UI visibility polish & live CloudFront browser audit (`apps/web/`):**
  - Surfaced **`Summarize for next shift`** and **`Read Step Functions history`** directly inside the Supervisor Inbox (`DemoInboxSheet.tsx`) for both `/supervisor` (live `briefComposer` + `GetExecutionHistory`) and public sandbox (honest local clause preview + recorded Step Functions events).
  - Made **`Request Cedar ResolveDrill`** inside `SUPERVISED RECOVERY GATE` clickable before loading recheck evidence or ticking local confirmation so early clicks fire real live AVP `ResolveDrill` and render bold magenta **`AVP · ResolveDrill → DENY`** inline inside the recovery gate box; smooth-scrolled `Try early close` and early `ResolveDrill` refusals into view.
  - Fixed `tools/desk.ts` to open both `/dispatch` and `/supervisor` in a single `google-chrome --new-window` call.
  - Verified live on `https://d2l5k41kdjatjt.cloudfront.net/`: **`17` test files, `127/127` tests passing**, `typecheck` & `build` exit `0`, headless Chrome audit (`1440×900`, `1280×720`, `390×844`: `0` console/page/unexpected network errors, `0` overflow, inline `AVP 403 DENY` in `46 ms`), and `impeccable detect` = **`[]`**.

## Still open at 13:14 IST on 20 December

- [ ] **Author root `README.md` (and architecture/demo docs if desired):** Concise judge-facing overview, live CloudFront URL (`https://d2l5k41kdjatjt.cloudfront.net`), architecture diagram, AWS service matrix, local verification (`npm run verify`), Open-Meteo CC BY 4.0 & IMD attribution, and honest limitations (area model only, no roadside sensors, training drill).
- [ ] **Record demo video & screenshots:** Film the live CloudFront public sandbox + live physical phone Telegram Run A (on-time ACK) & Run B (escalation → inline `Summarize for next shift` → `Read Step Functions history` → `EXPIRED` → early `AVP DENY` → recheck `AVP ALLOW` → `DRILL_RESOLVED`).
- [ ] **Clean Git commit & push to `origin` (`main`):** Double-check `.gitignore` excludes `Reference_MD_Files/`, `AWS New Branding - Builder Focused/`, `_turn1_trials/`, `_turn1_trials.zip`, `cdk.out/`, and run a full secret/ARN/account-ID scan before committing in clean logical commits and pushing.
- [ ] **Post-filming safety toggle (optional):** Set SSM `/kohraguard/team-send-armed` back to `"false"` once phone demo recording is done so team phone sending stays disarmed between demos.
- [ ] **Hackathon submission:** Submit repo, live CloudFront URL, and demo video before target 21:00 IST (hard deadline 23:59 IST).

## Failed Approaches (Don't Repeat These)

1. **Step Functions Catch with `ResultPath: null`:**
   - CloudFormation change set failed validation on null `ResultPath`.
   - Fix: Use `ResultPath: "$.fault"` in `infra/workflow.ts` (keeps `$.runId` intact for `RecordFault`).
2. **Amazon Nova Lite wrapping JSON inside markdown fences (` ```json ... ``` `):**
   - Original `briefComposer.ts` prompt said `"No extra keys, prose or markdown"`, yet `apac.amazon.nova-lite-v1:0` still returned fenced JSON, causing fail-closed `verifyClauseSelection()` to return `TEMPLATE_INVALID` (`530-838 ms`).
   - Fix: Tightened `briefComposer.ts` system prompt to require `"ONLY a raw single-line JSON object starting with { and ending with }. Never wrap in markdown code fences or backticks."` while keeping `verifyClauseSelection()` 100% strict; live smoke now returns `VERIFIED_SELECTION` in `785 ms`.
3. **25-second bilingual Polly clip colliding with 25-second driver ACK deadline (`TEAM-CH3VA`):**
   - Telegram accepted the message in `5.654 s` (`06:26:29.386Z` → `06:26:35.040Z`). The original `25.0 s` clip already filled the entire `25 s` window. The first callback completed at `06:27:09.545Z` (`T+40.2 s`, `15.2 s` past cutoff). Neither handset arrival nor the exact tap time was measured. The driver received `"This button is no longer active. Check the receipt."`
   - Fix: Raised `drillAckDeadlineSeconds` to `35` in `packages/core/src/rules.json` and tightened the bilingual `Kajal` voice script to `17.304 s` (`103,868 bytes`), leaving about 12 s after playback at the original acceptance delay. The earlier 14 s estimate assumes faster delivery.
4. **Spawning two parallel `google-chrome --new-window` processes in `tools/desk.ts`:**
   - Second spawn raced Chrome's single-instance IPC socket and dropped `/supervisor`.
   - Fix: Launch one `google-chrome --new-window http://127.0.0.1:4785/dispatch http://127.0.0.1:4785/supervisor` process.
5. **Passing `receiptUrl` to `noticeFor()` inside `sfnNotify.ts`:**
   - Appended the receipt URL to both `hi.caption` and `en.caption`, duplicating the link in Telegram.
   - Fix: Call `noticeFor()` without URL and append a single receipt link below the simulated 90-second drill label (05:15-05:30 IST compressed to 90 s) once at the bottom of `sfnNotify.ts`.
6. **Playwright bundled Chromium missing & `impeccable detect` pitfalls:**
   - Always pass `executable_path="/usr/bin/google-chrome"` to Playwright.
   - Never use page-wide radial gradients (keep `.kg-road-wash` inside `RouteSchematic.tsx` SVG `<defs>`) or `sr-only focus:not-sr-only` (triggers `hover-layout-shift`). `impeccable detect` stays `[]`.
7. **Direct `node` import of `.ts` files with `.js` relative paths / `npx tsx` prompts:**
   - Always use installed `vitest`, `esbuild`, `tsx` (`npm run desk`, `npx tsx tools/...`).

## Key Decisions

| Decision | Rationale |
|----------|-----------|
| Single-origin CloudFront + private S3 OAC + `/v1/*` HTTP API (`ALL_VIEWER_EXCEPT_HOST_HEADER`) | Zero CORS fragility, HTTPS-only public demo, cached `/audio/dec15-y05-kajal.mp3`, uncached `/v1/*`. |
| Loopback-only private operator desk (`tools/desk.ts` on `127.0.0.1:4785`) invoking IAM-only `operatorApi` | Strictly isolates real Telegram phone sending, Bedrock Nova Lite (`briefComposer`), and `GetExecutionHistory` from the public internet. |
| `35 s` ACK deadline + `17.3 s` bilingual Polly neural `Kajal` clip + `90 s` (`05:30 IST`) notice cutoff | Leaves about 12 s after the full Hindi and English voice note at the original acceptance delay while keeping Run B escalation brisk for filming. |
| Clickable early `Request Cedar ResolveDrill` + inline `AVP DENY` card inside `SUPERVISED RECOVERY GATE` | Lets judges and demo viewers trigger live Amazon Verified Permissions `forbid`-beats-`permit` refusals directly without hunting or scrolling. |
| Strict fail-closed clause selection (`maxTokens: 96`, `temperature: 0`, 3 s budget, SSM `/kohraguard/ai-enabled`) | Bedrock Nova Lite can only pick two approved clause IDs; never writes prose or touches hold/release decisions. |

## State at 13:14 IST on 20 December

**Working**: Everything - live CloudFront site (`https://d2l5k41kdjatjt.cloudfront.net`), all 9 Node 22 ESM Lambdas, live Open-Meteo fetch + DynamoDB TTL cache, live AVP `STRICT` policy store (25 policies), live Step Functions Standard workflow, live Polly neural `Kajal` `17.3 s` MP3, live Telegram voice delivery & `<35 s` callback ACK (`TEAM-WNUTA`) + `T+35 s` escalation (`TEAM-OEVJQ`), live Strands + Bedrock Nova Lite brief (`785 ms`) + SSM kill switch (`24 ms`), `127/127` offline tests, `impeccable detect` = `[]`, and `PrivateBindings` `ACTIVE` pointer cleared.

**Broken**: Nothing broken.

**Uncommitted Changes**: All files in the local `main` repo are currently untracked (initial repo commit not created yet). Raw reference folders (`Reference_MD_Files/`, `AWS New Branding - Builder Focused/`, `_turn1_trials/`, `_turn1_trials.zip`) and `cdk.out/` are gitignored and stay out of Git.

## Files to Know

| File | Why It Matters |
|------|----------------|
| `packages/core/src/rules.json` | Single source of truth for `drillAckDeadlineSeconds: 35`, `drillNoticeDurationSeconds: 90`, `drillTimeScale: 10`, and Dec 15 scenario constants. |
| `packages/core/src/notice.ts` | Bilingual EN/हिन्दी notice builder + tightened `17.3 s` Dec 15 Mathura `voiceScript`. |
| `packages/core/src/brief.ts` | Strict JSON clause-selection verifier (`VERIFIED_SELECTION`, `TEMPLATE_DISABLED`, `TEMPLATE_TIMEOUT`, `TEMPLATE_INVALID`). |
| `policies/schema.cedarschema.json`, `actions.cedar`, `close.cedar`, `policy-manifest.json` | 25 Cedar policies deployed to live AVP `STRICT` store + plain-language reason manifest. |
| `services/backend/src/incidents.ts` & `operatorApi.ts` | Authoritative DynamoDB optimistic-locking state transitions, post-expiry stalled-start recovery (`operatorStatus`), and IAM-only operator commands. |
| `services/backend/src/sfnNotify.ts` & `telegramWebhook.ts` | Polly `Kajal` synthesis, single-attempt Telegram `sendVoice` (single receipt URL caption), and secret-verified `callback_query` ACK handler (`2000 ms` toast timeout). |
| `services/backend/src/briefComposer.ts` | Strands TypeScript SDK + Bedrock `apac.amazon.nova-lite-v1:0` bounded clause selector gated by SSM `/kohraguard/ai-enabled`. |
| `infra/stack.ts` & `infra/workflow.ts` | Single 98-resource AWS CDK stack (zero Docker, zero `ReservedConcurrentExecutions`, least-privilege `LeadingKeys` DynamoDB IAM). |
| `apps/web/src/components/DemoInboxSheet.tsx` & `apps/web/src/App.tsx` | `DEPARTURE-BOARD` UI, Supervisor Inbox with inline `Summarize for next shift` / `Read Step Functions history`, clickable early `Request Cedar ResolveDrill`, and smooth-scrolling `AVP DENY` verdict cards. |
| `tools/desk.ts`, `tools/publish.ts`, `tools/webhook.ts`, `tools/smoke.ts` | Loopback operator desk launcher (`npm run desk`), S3+CloudFront+Polly publisher, secret-in-memory Telegram webhook registrar, and full non-phone live AWS smoke test. |
| `handoffs/turn-2-to-turn-3.md`, `handoffs/turn-3-to-turn-4.md`, `handoffs/turn-4a-to-turn-4b.md` | Chronological secret-scrubbed turn audit trail. |

## Code Context

**Private operator desk local HTTP contract (`tools/desk.ts` on `127.0.0.1:4785` → `operatorApi` Lambda):**
```typescript
// GET /desk/session -> { nonce: string, publicOrigin: "https://d2l5k41kdjatjt.cloudfront.net" }
// POST /desk (Headers: origin: http://127.0.0.1:4785, x-kg-desk: <nonce>, content-type: application/json)
type OperatorCommand =
  | { command: "start"; operationId: string } // 32 lowercase hex chars
  | { command: "status"; runId?: string }
  | { command: "tryClose"; runId?: string }
  | { command: "history"; runId: string }
  | { command: "brief"; runId: string }
  | {
      command: "act";
      runId: string;
      expectedVersion: number;
      action: "TAKE_REVIEW" | "LOAD_RECHECK" | "RESOLVE";
      recheckPacketId?: string;
      localConfirmationChecked?: boolean;
    };
```

**Public single-origin `/v1/*` API on `https://d2l5k41kdjatjt.cloudfront.net`:**
```typescript
// GET  /v1/corridor?mode=historical|live -> { environment: "AWS_SANDBOX", slice, assessment, notice, ... }
// GET  /v1/voice                         -> 302 Location: /audio/dec15-y05-kajal.mp3 (17.304 s, 103,868 bytes)
// GET  /v1/receipts/{id}                 -> { run: DrillRun, serverNowMs: number }
// POST /v1/drills                        -> 202 (Header: x-kg-session: 64-hex) { scenarioId: "dec15-2025-0515", operationId }
// POST /v1/drills/{id}/actions           -> 200 or 403 { code: "DENY", message, decision: PolicyDecision }
// POST /v1/try-close                     -> 200 { run, serverNowMs, decision: PolicyDecision }
// POST /v1/telegram                      -> 200 (Header: x-telegram-bot-api-secret-token) or 403
```

**Non-obvious behaviors:**
- `tools/desk.ts` reads `apps/web/dist/index.html` into memory at startup - always restart `npm run desk` after rebuilding `apps/web`.
- Early `RESOLVE` clicks deliberately return HTTP `403` carrying `{ decision: PolicyDecision }` (`source: "AVP"`, `verdict: "DENY"`); `useDrill` attaches `e.decision` to `policy` so `DemoInboxSheet` renders the inline magenta `AVP · ResolveDrill → DENY` card directly inside `SUPERVISED RECOVERY GATE` and suppresses duplicate raw alert text.
- The early-close preview can return HTTP `200` with a refusal. On `https://d2l5k41kdjatjt.cloudfront.net` (public sandbox), `Summarize for next shift` runs a local clause preview (clearly labeled `local clause preview` with a note that live Bedrock is IAM-only on `/supervisor`); on `http://127.0.0.1:4785/supervisor`, it invokes live `briefComposer` (Strands + Bedrock Nova Lite).

## Resume Instructions from 20 December (historical only)

The publishing, recording and switch commands below document the previous run. Keep the 21 December review local.

1. **Sanity-check the green baseline:**
   ```bash
   cd /home/nabhanyu/Downloads/AWSWinterHacks
   npm run verify && npm run typecheck && npm run build
   ```
   - Expected: `17 passed (17)`, `127 passed (127)` in `~6 s`, exit `0` on `typecheck` and `build` (`9 independent Lambda ESM imports passed`).
2. **If recording live phone drills (Run A & Run B), start the loopback desk:**
   ```bash
   cd /home/nabhanyu/Downloads/AWSWinterHacks && npm run desk
   ```
   - Expected: Opens Chrome with `http://127.0.0.1:4785/dispatch` and `http://127.0.0.1:4785/supervisor`; both show **Phone sending armed** and **No open team drill**.
   - If `/dispatch` shows an open drill: Resolve it cleanly in `/supervisor` (`Take responsibility` → `Load two later cleared weather hours (11:30 & 12:30 IST)` → tick local confirmation → `Request Cedar ResolveDrill`) to clear `ACTIVE`.
3. **Create root `README.md` and run a final hygiene + secret scan before committing:**
   ```bash
   cd /home/nabhanyu/Downloads/AWSWinterHacks
   grep -rnE '(bot[0-9]{8,}:|AKIA[0-9A-Z]{16}|ASIA[0-9A-Z]{16}|[a]rn:aws:|[e]xecute-api\.ap-south-1|[0-9]{12})' packages/ apps/ services/ infra/ policies/ tools/ handoffs/ HANDOFF.md README.md
   ```
   - Expected: Exit `1` (`0` matches). Never commit `cdk.out/`, `_turn1_trials/`, `Reference_MD_Files/`, or `AWS New Branding - Builder Focused/`.
4. **If any frontend edit is made, republish and re-verify `impeccable detect`:**
   ```bash
   npm run web:build && npx tsx tools/publish.ts --web-only
   /home/nabhanyu/.agents/skills/impeccable/scripts/impeccable detect 'https://d2l5k41kdjatjt.cloudfront.net/' --json
   ```
   - Expected: `[]`.
5. **After filming/testing, optionally disarm phone sending:**
   ```bash
   aws ssm put-parameter --profile winterhacks --region ap-south-1 --name /kohraguard/team-send-armed --type String --value false --overwrite
   ```

## Setup Required

- **AWS CLI profile & region:** `--profile winterhacks` in `ap-south-1` (Mumbai). Never deploy to `default`.
- **SSM Parameter Store (already seeded out-of-band in `ap-south-1`):**
  - `/kohraguard/ai-enabled` (`String` = `"true"`)
  - `/kohraguard/team-send-armed` (`String` = `"true"` while demoing)
  - `/kohraguard/telegram/bot-token`, `/kohraguard/telegram/chat-id`, `/kohraguard/telegram/webhook-secret` (`SecureString`, never printed or committed)
- **System Chrome:** `/usr/bin/google-chrome` (used by `tools/desk.ts` and Playwright).

## Edge Cases & Error Handling

- **Stalled `StartExecution` on team reservation:** Replaying the same `operationId` after `T+90 s` never calls `StartExecution`; `operatorStatus()` transitions the expired pending case to `caseState: "NEEDS_REVIEW"`, `workflowOutcome: "FAULT"`, `deliveryState: "UNCERTAIN"` without deleting `ACTIVE`, allowing supervisor claim & resolution.
- **Click race at exact `T+90.0 s` client cutoff:** Optimistic concurrency (`expectedVersion`) returns HTTP `409` if Step Functions `CheckReview` bumps `v3 → v4` concurrently, and `useDrill` auto-refreshes to `v4`.
- **AVP outage / diagnostic error:** Any non-empty `errors`, unmapped policy ID, or timeout returns `UNAVAILABLE` (HTTP `503`) and refuses mutation; never forges `ALLOW` or `DENY`.
- **Bedrock throttling / kill switch / malformed reply:** Hard 3 s budget + `maxTokens: 96` + `verifyClauseSelection()` falls back cleanly to `TEMPLATE_DISABLED`, `TEMPLATE_TIMEOUT`, or `TEMPLATE_INVALID` without ever blocking or changing a hold decision.

## Warnings

- **Never use `default` AWS profile** - always `--profile winterhacks` in `ap-south-1`.
- **Never print, log, or commit** Telegram bot tokens, webhook secrets, chat IDs, AWS Account IDs, ARNs, internal API IDs, or `cdk.out/`.
- **Do not register Route 53 domains, NAT Gateways, Savings Plans, or paid Marketplace subscriptions** (keep everything strictly PAYG / credit-eligible).
- Use **ASCII hyphens (`-`)** in AWS resource names and CloudFormation/CDK descriptions.
