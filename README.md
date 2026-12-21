[![KohraGuard departure board. Intercity bus Y-05 is on HOLD. Mathura has 80 m modelled visibility. The notice expires at 05:30 IST.](docs/showcase/hero-departure-board.png)](https://d2l5k41kdjatjt.cloudfront.net/)

**[Live Demo](https://d2l5k41kdjatjt.cloudfront.net/)** · [Architecture](#architecture) · [Verified Claim Ledger](#claim-to-evidence-verification-matrix) · [Local Verify](#local-verify) · [AWS Builder Center Blog](docs/builder-center-blog.md)

![127/127 offline tests](https://img.shields.io/badge/offline_tests-127%2F127-207045?style=flat-square)
![98 AWS CDK resources · ap-south-1](https://img.shields.io/badge/98_AWS_CDK_resources-ap--south--1-0059B3?style=flat-square)
![25 Managed Cedar policies](https://img.shields.io/badge/Managed_Cedar_policies-25-9D1C59?style=flat-square)
![Zero-Docker Node 22 ESM](https://img.shields.io/badge/Zero--Docker-Node_22_ESM-35485A?style=flat-square)
![Impeccable Audit: 0 findings](https://img.shields.io/badge/Impeccable_Audit-0_findings-207045?style=flat-square)

# KohraGuard · Should the 05:15 intercity bus leave?

**6,400 m at Greater Noida. 80 m near Mathura.** A route average of 3,745 m hides the two lowest estimates. KohraGuard replays a winter morning (15 December 2025, intercity bus Y-05) on the Yamuna Expressway and asks who still owns the decision when the fog alert expires.

At **05:30 IST**, the notice expires. **The hold stays open.** A driver can acknowledge it, a supervisor can take responsibility, and only a reviewed case can close. Nothing in this training drill authorizes departure.

**Try it in 90 seconds** · This is a simulated 90-second drill (05:15-05:30 IST compressed to 90 s). Open the [no-login sandbox](https://d2l5k41kdjatjt.cloudfront.net/), choose **Try early close (Cedar)**, then **Send to demo inbox**. Leave the driver unanswered. At 35 seconds watch **Supervisor view**. After 90 seconds, open **AWS activity**. No phone message is sent.

## What We Tested on AWS → What Happened

| Test | What the service returned | Open the full capture |
|:---|:---|:---:|
| **Close without evidence** | Amazon Verified Permissions (Cedar) returned **`ResolveDrill → DENY`**. Four Cedar rules applied, including `forbid-resolve-hold-still-present`. The preview changed no case. | [![Magenta Amazon Verified Permissions refusal with four determining policy aliases](docs/showcase/avp-cedar-deny.png)](docs/showcase/avp-cedar-deny.png) |
| **Miss the deadline** | Step Functions reached **`ReviewOutstanding`** and succeeded. DynamoDB still showed **`EXPIRED` · `SUPERVISOR_DUE` · `NEEDS_REVIEW`**. The six tiles and four events are from the same sandbox drill. | [![AWS activity after expiry, including the recorded Step Functions events](docs/showcase/expired-and-activity.png)](docs/showcase/expired-and-activity.png) |
| **Switch to Live model** | At **17:30 IST, 20 Dec 2026**, the Mumbai Lambda returned **`CHECK_LOCALLY`**. Mathura was lowest at 5,980 m, displayed as 6.0 km. This read-only check cannot change the replay. | [![Live Open-Meteo screen for all four areas](docs/showcase/live-model-check.png)](docs/showcase/live-model-check.png) |

**Finish the drill** · In **Supervisor view**, choose **Take responsibility** if unowned, **Load two later cleared weather hours (11:30 & 12:30 IST)**, confirm the simulated local check, then **Request Cedar ResolveDrill**. These checks are tied to the run and version for 60 seconds. Reload them if the case changes or the checks go stale. A valid request returns `ALLOW` and `DRILL_RESOLVED`.

### What the average hides

| Area · archive grid offset | 04:30 IST | 09:30 IST | 11:30 IST | 12:30 IST | Live · 17:30 IST |
|:---|---:|---:|---:|---:|---:|
| Greater Noida · 4.02 km | 6,400 m | 10,080 m | 13,340 m | 14,080 m | 7,580 m |
| Jewar · 4.29 km | 8,400 m | 8,400 m | 11,900 m | 12,720 m | 6,820 m |
| Mathura · 4.18 km | **80 m** | **120 m** | 7,580 m | 9,580 m | **5,980 m** |
| Agra · 3.78 km | **100 m** | **100 m** | 5,260 m | 10,520 m | 6,940 m |

The grid offset is the distance from each route marker to the point returned by the forecast model. The first four time columns cover **15 Dec 2025**. Only 04:30 feeds the 05:15 decision. At 09:30 the depot improves while both southern estimates remain below 200 m. The later pair qualifies for review because both hours have complete coverage, at least 2,000 m at all four points and no moisture caution. The final column is a separate **20 Dec 2026** observation of the live model.

[Rules v1](packages/core/src/rules.json) hold on any visibility below 1,000 m, missing, stale or inconsistent coverage, or a morning moisture caution. Between 04:00 and 09:00 IST, even a high estimate needs scrutiny if the temperature and dew point are within 1°C, humidity is at least 95% and wind is at most 2 m/s. A failed fetch with no usable backup shows **Live feed unavailable**.

<details>
<summary><strong>Compare the live checks and timings</strong></summary>

| Operation | Recorded sample |
|:---|:---|
| Open-Meteo via Lambda, 20 Dec, 11:15 IST | 7,420 / 7,340 / 7,120 / 7,340 m. The [earlier smoke run](handoffs/turn-3-to-turn-4.md) reported 834 ms on fetch and 20 ms on a cache hit. |
| Open-Meteo via Lambda, 17:30 IST | The first attempt returned 503. A retry returned four valid cells. A follow-up cache read reported 4 ms. |
| Amazon Verified Permissions (AVP) early-close preview | 134 ms cold and 41 ms warm in the earlier smoke run. A [separate rejected mutation](handoffs/turn-4a-to-turn-4b.md) took 46 ms. |
| Telegram webhook | The earlier check confirmed callback-only registration and rejected an unsigned POST with 403. |

These are individual observations. The weather timing covers acquisition inside Lambda, and AVP timing covers the authorization call. Neither measures browser round-trip time.

</details>

## Claim-to-Evidence Verification Matrix

Each row links the implementation to a check. Offline tests exercise code and service contracts. Live measurements come from the [audit record](handoffs/turn-6-audit-and-docs.md) and earlier runs. The 22:41 weather check, 24 ms refusal and 619 ms shift brief below came from a separate demonstration. The linked screenshots and smoke tests show other runs, so their readings and timings differ.

| Claim | Implementation | Verification |
|:---|:---|:---|
| The 04:30 archive yields `HOLD` at 80 m (09:30 is shown separately as hindsight) | [Raw data](fixtures/dec15-2025.raw.json) · [Digest](fixtures/dec15-2025.meta.json) · [evaluateCorridorGate](packages/core/src/gate.ts) | [Fixture integrity](packages/core/test/fixture.test.ts) · [Gate tests](packages/core/test/gate.test.ts) |
| The live screen checks all four cells, units and timestamps (`CHECK LOCALLY 4.5 km`, `22:41 IST`) | [publicApi](services/backend/src/publicApi.ts) · [liveCorridor](services/backend/src/weather.ts) · [normalizeLiveResponse](packages/core/src/weather.ts) | [Weather tests](packages/core/test/weather.test.ts) · [Live capture](docs/showcase/live-model-check.png) |
| Run A delivered bilingual Polly `Kajal` audio and accepted the bound `<35 s` phone ACK | [Script](packages/core/src/notice.ts) · [synthesize](services/backend/src/voice.ts) · [notify](services/backend/src/sfnNotify.ts) · [matchesBinding](services/backend/src/callback.ts) · [telegramWebhook](services/backend/src/telegramWebhook.ts) | [Notice](packages/core/test/notice.test.ts) · [Send and callback regression](services/backend/test/api.test.ts) · [Phone trials](handoffs/turn-4a-to-turn-4b.md) |
| A matching Cedar forbid overrides a permit (live `AVP DENY`, `24 ms` in a separate preview, `TEAM-F4CFH`) | [Schema](policies/schema.cedarschema.json) · [Permits](policies/actions.cedar) · [Forbids](policies/close.cedar) · [Aliases](policies/policy-manifest.json) · [mapDecision](services/backend/src/avp.ts) | [Cedar WASM matrix](policies/test/policy.test.ts) · [Live denial](docs/showcase/avp-cedar-deny.png) |
| Run B missed the 35 s ACK cutoff (`Y-05 needs you`), Step Functions green graph, and `EXPIRED` at 90 s | [computeDrillClock](packages/core/src/clock.ts) · [Absolute waits](infra/workflow.ts) · [escalate and review](services/backend/src/steps.ts) | [Boundary tests](packages/core/test/clock.test.ts) · [Expired sandbox](docs/showcase/expired-and-activity.png) |
| Closure needs ownership, fresh checks for the two later cleared weather hours (11:30 & 12:30 IST), local confirmation and live `AVP ALLOW` to reach `DRILL_RESOLVED` | [act](services/backend/src/incidents.ts) · [evidenceFor](services/backend/src/domain.ts) · [Conditional save](services/backend/src/storage.ts) · [Inbox](apps/web/src/components/DemoInboxSheet.tsx) | [Races and recovery](services/backend/test/incidents.test.ts) · [Supervisor](apps/web/test/supervisor-inbox.test.ts) · [Client](apps/web/test/client.test.ts) |
| The optional shift brief selects two approved clauses (`VERIFIED_SELECTION · 619 ms`, Strands + Nova Lite) or returns a template | [briefComposer](services/backend/src/briefComposer.ts) · [verifyClauseSelection](packages/core/src/brief.ts) · [operatorApi](services/backend/src/operatorApi.ts) | [Verifier](packages/core/test/brief.test.ts) · [Composer](services/backend/test/briefComposer.test.ts) · [Live results](handoffs/turn-3-to-turn-4.md) |
| Public, callback and operator traffic have different permissions (architecture PNG, `127/127` tests, public CloudFront sandbox) | [CDK stack](infra/stack.ts) · [Desk](tools/desk.ts) · [Request checks](tools/desk-security.ts) | [10 CDK tests](infra/test/stack.test.ts) · [Desk tests](tools/test/desk.test.ts) · [Smoke harness](tools/smoke.ts) |

## Architecture

The two original Eraser exports are [`docs/architecture.png`](docs/architecture.png) (overview) and [`docs/architecture-detailed.png`](docs/architecture-detailed.png) (individual entry paths). Both retain the Eraser watermark.

[![KohraGuard on AWS Mumbai. Browser, private operator desk (local IAM bridge to Mumbai Lambda), weather feed, workflow and phone.](docs/architecture.png)](docs/architecture.png)

**One public URL, three ways in.** CloudFront serves the site and preview audio from private S3 using Origin Access Control. It forwards uncached `/v1/*` requests to the HTTP API. The Telegram webhook registers directly with API Gateway. The private operator desk (local IAM bridge to Mumbai Lambda) invokes a separate function through AWS Identity and Access Management (IAM).

[![Detailed ingress paths for CloudFront, the Telegram callback and the private operator desk](docs/architecture-detailed.png)](docs/architecture-detailed.png)

*Open either Eraser export at full size. Arrows group related services. The notifier calls Telegram after Polly synthesis. The private composer calls Bedrock through an APAC inference profile. See the [editable topology](docs/architecture.eraser) and [stack definition](infra/stack.ts) for individual calls.*

| Entry point | What it can do |
|:---|:---|
| **Public browser** | Six API routes for weather, the cached audio redirect, receipts, sandbox creation, actions and early-close preview. The public role can read a team receipt by ID. It cannot write team cases or access `PrivateBindings`. |
| **Telegram callback** | `POST /v1/telegram` verifies the secret, private chat, actor, message, run, edition, version and deadline. A successful ACK and its update deduplication record commit together. |
| **Private operator desk** | `127.0.0.1:4785` checks host, origin, JSON, nonce and command shape. Only the IAM path starts a team drill, requests a live shift brief or reads filtered execution history. Public users see recorded case events and a local clause preview. |

<details>
<summary><strong>Follow one missed acknowledgement through AWS</strong></summary>

```mermaid
sequenceDiagram
    participant D as Private operator desk
    participant L as Application Lambdas
    participant V as Verified Permissions
    participant DB as DynamoDB
    participant S as Step Functions Standard
    participant T as Telegram
    D->>L: Start armed team drill
    L->>V: IssueHold
    V-->>L: ALLOW
    L->>DB: Reserve case, operation and ACTIVE in one transaction
    L->>S: StartExecution with run ID
    S->>L: Notify
    L->>V: SendPhone
    L->>DB: Reserve single attempt after ALLOW
    L->>T: sendVoice with ACK button
    T-->>L: Provider accepted
    L->>DB: Record delivery and bind message
    Note over S: WaitForDriverDeadline at T+35 s
    S->>L: CheckOwnership, then Escalate if unanswered
    L->>V: Escalate
    L->>DB: SUPERVISOR_DUE after ALLOW
    Note over S: WaitForNoticeEnd at T+90 s
    S->>L: CheckReview
    L->>DB: NEEDS_REVIEW if unresolved
    Note over S: ReviewOutstanding succeeds
    D->>L: Claim, load later evidence, confirm simulated check
    L->>V: ResolveDrill
    V-->>L: ALLOW
    L->>DB: Conditionally resolve and remove matching ACTIVE
```

The server floors issue time to a whole second. A driver ACK must arrive and pass validation **before** T+35 s. An active notice expires **at or after** T+90 s. These are policy boundaries. A workflow task can commit slightly later. Delivery failure or uncertainty can bypass the first wait. The workflow has a 180 s timeout. Caught task failures go to `RecordFault` without retrying phone delivery.

A timely ACK also establishes ownership. A reviewed case can close **before** expiry, superseding the active notice. A later resolution leaves an expired notice expired. The workflow outcome records what the workflow saw at its final check.

</details>

<details>
<summary><strong>Inside the 98-resource stack and the open-source tools</strong></summary>

- **Runtime** · [esbuild](services/backend/build.ts) bundles nine Node.js 22 ESM application handlers. They are `publicApi`, `operatorApi`, `telegramWebhook`, `briefComposer`, `sfnNotify`, `sfnCheckOwnership`, `sfnEscalate`, `sfnCheckReview` and `recordFault`. CloudFormation counts ten Lambda functions including the CDK S3 cleanup provider.
- **Storage** · Two on-demand DynamoDB tables separate versioned cases, counters and weather cache in `PublicCases` from the active team pointer, send attempts, message bindings and callback deduplication in `PrivateBindings`. IAM restricts operations by table and `dynamodb:LeadingKeys`.
- **Policy** · A `STRICT` Amazon Verified Permissions store holds 10 permits and 15 forbids across six actions. Errors and unmapped policy IDs produce `UNAVAILABLE` and block the change. The preview can return HTTP 200 with a `DENY` verdict. A refused mutation returns 403.
- **Delivery** · Neural Kajal reads Hindi and Indian English. The public site plays a cached MP3. An armed team send synthesizes its own audio and can use text if synthesis fails. SSM Parameter Store supplies switches and Telegram credentials outside the stack.
- **Operations** · [Powertools for AWS Lambda](https://github.com/aws-powertools/powertools-lambda-typescript) (MIT-0) instruments [application handlers](services/backend/src/telemetry.ts) with structured logs and X-Ray subsegments. Six CloudWatch alarms cover Lambda errors and throttles, API 5xx, workflow failures and timeouts, and unresolved age. The age metric is emitted on operator status reads.
- **Open source** · [AWS CDK v2](https://github.com/aws/aws-cdk) defines infrastructure, [Cedar](https://github.com/cedar-policy/cedar) runs offline policy checks, and [Strands Agents](https://github.com/strands-agents/sdk-typescript) runs the private model turn. All three use Apache-2.0.

</details>

## Two failures we reproduced on AWS

The short labels below identify separate drill receipts. The [phone trial notes](handoffs/turn-4a-to-turn-4b.md) and [timing audit](handoffs/turn-6-audit-and-docs.md) distinguish the server events from what we could observe on the handset.

### The voice note consumed the entire ACK window

On `TEAM-CH3VA`, the case was issued at **06:26:29.386Z** and Telegram accepted the message at **06:26:35.040Z**. That took 5.654 s before a **25.0 s** clip could play. The old cutoff was **25 s**. Step Functions recorded escalation at **06:26:55.938Z**. The late tap returned “This button is no longer active. Check the receipt.” The webhook finished at **06:27:09.545Z**, about **40.2 s** after issue. We measured server completion. The exact tap time is unknown.

We shortened both language segments and changed **25 s → 35 s**. [The preview](https://d2l5k41kdjatjt.cloudfront.net/v1/voice) measured **17.304 s · 103,868 bytes** with `ffprobe`. At the same 5.654 s acceptance delay, the new window leaves about **12 seconds** to reply after playback. We also kept one receipt link, extended the callback toast timeout to 2,000 ms and tested the exact cutoff.

| Physical phone run · 20 Dec 2026 | What the receipt recorded (UTC) |
|:---|:---|
| **A · TEAM-WNUTA** | Issued 06:51:16.238, driver ACK allowed 06:51:23.373, no escalation. The case closed at 06:58:44.147 after review. |
| **B · TEAM-OEVJQ** | Issued 07:03:29.152, escalated 07:04:05.946, review outstanding 07:04:59.817. The supervisor claimed, rechecked and resolved at 07:19:27.914. |

Run A’s acknowledgement came **7.135 s** after issue, too soon to infer full playback. In Run B the workflow succeeded with review outstanding. The supervisor finished that review **14 minutes and 28 seconds** later.

### Nova Lite returned the right fields inside a Markdown fence

Amazon Nova Lite wrapped the JSON in Markdown backticks even when we asked for no extra keys, prose or Markdown. The first live `apac.amazon.nova-lite-v1:0` responses produced **`TEMPLATE_INVALID` in 530-838 ms**. We kept the strict verifier and requested a raw single-line JSON object starting with `{` and ending with `}` without backticks. We recorded **`VERIFIED_SELECTION` in 785-879 ms** and **`TEMPLATE_DISABLED` in 24 ms** with the SSM switch off.

The [CloudWatch timestamps](handoffs/turn-6-audit-and-docs.md) on **20 December 2026 (UTC)** tell the story. The two invalid calls completed at **05:57:07.569Z** and **05:57:08.235Z**. The verified retry completed at **06:01:34.264Z**, the disabled test at **06:01:34.439Z** and a later invocation at **07:17:20.462Z**. The timings in milliseconds come from the composer. The CloudWatch entries also include the time taken by the surrounding Lambda code.

Only state, version and permitted clause IDs reach the model. One tool-free Strands turn selects a reason and an action. Code checks the keys, IDs and version, then renders approved text. A timeout or malformed answer falls back to a template. The composer has no permission to change cases.

## Local Verify

Use Node.js 22.12+ or a compatible newer release and npm. The clean-copy check used Node 24.22.0. Install dependencies with network access once. The tests then run offline without AWS credentials or Docker.

```bash
npm ci
npm run verify
npm run typecheck
npm run build
```

Expected results are **17 test files · 127/127 passed**, a clean typecheck, a Vite build and **9 independent Lambda ESM imports passed**. The Impeccable badge reports the live landing-page detector result, `[]`, on 20 Dec 2026.

<details>
<summary><strong>Optional AWS deployment and teardown in a separate account</strong></summary>

Use a bootstrapped Mumbai account you control. The [helper scripts](tools/aws.ts) explicitly load the named profile `winterhacks` in `ap-south-1`. Verify its target privately before use. A CDK profile flag alone does not change the publisher or desk. Build first. Set the SSM strings `/kohraguard/ai-enabled` and `/kohraguard/team-send-armed` to `false` initially.

```bash
npx cdk synth --profile winterhacks --quiet
npx cdk deploy --profile winterhacks
npx tsx tools/publish.ts
```

The [publisher](tools/publish.ts) synthesizes the preview, uploads the site and audio and invalidates CloudFront. For a private, opted-in phone trial, provision `bot-token`, `chat-id` and `webhook-secret` as SecureStrings under `/kohraguard/telegram/`. Register the callback-only webhook with `npx tsx tools/webhook.ts`. Run `npm run desk` for the loopback dispatch and supervisor views. Arm sending only during a consented test. The brief switch is independent.

Before teardown, stop sends, close open reviews, remove the Telegram webhook and preserve any evidence. **`npx cdk destroy --profile winterhacks` deletes the stack, including the tables, site objects and log groups.** Separately managed SSM settings and CDK bootstrap resources remain outside it.

</details>

## Mumbai operating costs and guardrails

The pictured sandbox execution entered **10 states**. At the [Mumbai price on 10 Dec 2026](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonStates/20261210175543/ap-south-1/index.json), 10 × USD 0.0000285 = **USD 0.000285** in [Standard workflow transitions](https://aws.amazon.com/step-functions/pricing/) before allowances. This estimate excludes requests, storage, transfer, compute, authorization, logs, audio and inference. Actual spend depends on usage and credits.

| Control | Configured limit |
|:---|:---|
| API Gateway | 8 requests/s, burst 12 by default. Drill creation and early-close preview each use 1/s, burst 2. |
| DynamoDB counters | Sandbox starts share 3/min and 100/day, with one active lock per session. Team starts share 15/day and one active pointer. Brief requests share 4/min and 30/day. |
| Open-Meteo | Four areas per fetch, five-minute reuse, five-second refresh lease. On failure a cached result under ten minutes old may still be used subject to validation. A 429 sets a five-minute backoff. |
| Compute and model | No NAT gateway or reserved/provisioned Lambda concurrency in this stack. Nova uses 96 max output tokens, temperature 0 and a shared 3 s switch-and-selection budget. |
| Retention | Three-day log groups, 24-hour sandbox case TTL and seven days after team resolution. Open team cases have no TTL. Weather rows normally use ten minutes. |

These controls limit individual workloads. They do not cap the AWS bill.

## Honest limits and credits

- **One corridor, one opted-in test phone.** This is a simulated dispatch exercise. Telegram acceptance proves provider acceptance. A tap records acknowledgement. Neither establishes that the entire audio played or the road is safe. Follow [IMD district warnings](https://mausam.imd.gov.in/responsive/districtWiseWarningGIS.php) and local procedures.
- **Area model only.** [Open-Meteo](https://open-meteo.com/) supplies [archived forecasts](https://open-meteo.com/en/docs/historical-forecast-api) and current estimates under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). KohraGuard selects areas, normalizes units and time, and applies its own screening rules. [Exact query and provenance](fixtures/source.md). There are no roadside sensors.
- **Independent context.** [IMD’s 15 Dec bulletin, p. 1](https://mausam.imd.gov.in/Forecast/marquee_data/Press%20Release%2015-12-2025_1765786414.pdf#page=1) reports 20 m at Agra (Taj) during the 24 hours ending 08:30 IST. It is separate from the model inputs.
- **Design.** Team diagrams exported from Eraser. Barlow Condensed, IBM Plex Sans, IBM Plex Mono and Noto Sans Devanagari are self-hosted via Fontsource (OFL-1.1). The UI uses Lucide icons, shadcn/ui and Radix primitives. See the [dependency lockfile](package-lock.json).
- **AI-DLC disclosure.** We used **Antigravity / Gemini** and **Codex** for planning, TypeScript and CDK development, UI refinement, tests and debugging. Codex also assisted with the audit, screenshots and writing. [Engineering notes](handoffs/) document the iterations. The optional deployed Nova selector has a separate, limited role.

**AWSome re:Inventers · WeMakeDevs × AWS Winter Hacks**

| Builder | AWS Builder Center | WeMakeDevs | GitHub |
|:---|:---|:---|:---|
| Nabhanyu B M | [@nabhanyu](https://builder.aws.com/community/@nabhanyu) | [nabhanyu](https://www.wemakedevs.org/nabhanyu) | [VirtualHorror](https://github.com/VirtualHorror) |
| Punya Umashankar | [@punya](https://builder.aws.com/community/@punya) | [punyashree](https://www.wemakedevs.org/punyashree) | [punya0502-creator](https://github.com/punya0502-creator) |
