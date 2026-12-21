# The fog alert expired. Why was the intercity bus still on hold?

**Feed description**

A Hindi and English voice note took longer to deliver and play than we gave a driver to respond. One Telegram tap sent us back to CloudWatch, a stopwatch and the question of who owns an unanswered hold.

---

It’s **5:15 AM on 15 December 2025**. Intercity bus Y-05 is due to leave Greater Noida for Agra on the Yamuna Expressway. The visibility estimate near the depot is **6,400 m**. Near Mathura, on the very same route, it’s **80 m**.

Would you send the intercity bus?

Now suppose you’ve asked the driver to wait. Your message says “Valid until 05:30 IST.” It’s 5:30, nobody has replied, and your shift is ending. What exactly did you just hand over?

[Try KohraGuard](https://d2l5k41kdjatjt.cloudfront.net/) · [Watch the demo on YouTube](https://www.youtube.com/watch?v=MVZwaptPpFA) · [Source on GitHub](https://github.com/VirtualHorror/AWSWinterHacks)

<Youtube id="MVZwaptPpFA" />

By **Nabhanyu B M** ([@nabhanyu](https://builder.aws.com/community/@nabhanyu)) and **Punya Umashankar** ([@punya](https://builder.aws.com/community/@punya)) · AWSome re:Inventers

![The 05:15 dispatch board for intercity bus Y-05. Mathura is the limiting area and the notice expires at 05:30 IST.](showcase/hero-departure-board.png)

Hello! I’m Nabhanyu, writing from Bengaluru. Punya and I built **KohraGuard** for WeMakeDevs × AWS Winter Hacks. We could test the handover here with a laptop and one phone while parked. We couldn’t tell anyone how far a driver could actually see on that road. That distinction shaped the whole project.

In the [public sandbox](https://d2l5k41kdjatjt.cloudfront.net/), open **Why Mathura?** before you do anything else. If you were standing at the depot, the first number on the board might feel perfectly reassuring. Now follow the road south.

## The average looked reassuring

I’d encourage you to try this with our [exact Open-Meteo query](https://historical-forecast-api.open-meteo.com/v1/forecast?latitude=28.47,28.12,27.50,27.18&longitude=77.51,77.56,77.67,78.01&start_date=2025-12-14&end_date=2025-12-15&hourly=visibility,temperature_2m,dew_point_2m,wind_speed_10m,relative_humidity_2m&wind_speed_unit=ms&timezone=GMT). Look up 23:00 GMT on 14 December. That’s 04:30 IST the next morning, the archived model hour we used for the 05:15 replay.

| Area | 04:30 IST | 09:30 IST |
|:---|---:|---:|
| Greater Noida | 6,400 m | 10,080 m |
| Jewar | 8,400 m | 8,400 m |
| Mathura | **80 m** | **120 m** |
| Agra | **100 m** | **100 m** |

Average the first column and you get **3,745 m**. You’ve just lost the most interesting part of the journey! Even five hours later, you could look at Greater Noida, see over ten kilometres and miss what was happening farther south.

Our [TypeScript rules](https://github.com/VirtualHorror/AWSWinterHacks/blob/main/packages/core/src/gate.ts) flag any area below 1,000 m. They also check coverage, freshness and morning moisture conditions. From 04:00 to 09:00 IST, we look for three things together. The air temperature is within 1°C of the dew point, humidity is at least 95% and wind is at most 2 m/s. Even a high visibility estimate can trigger a hold under those conditions. A missing, stale or inconsistent reading also means **HOLD**. If all four areas pass, the board says **CHECK LOCALLY**. We keep the later hours separate as hindsight. The [archive](https://open-meteo.com/en/docs/historical-forecast-api) stitches together successive forecasts.

On 20 December 2026 at 17:30 IST, **Live model** returned `CHECK_LOCALLY`. The lowest estimate was 5,980 m. That live result couldn’t clear the December 15 drill.

## Three questions, three different answers

![KohraGuard on AWS Mumbai. The browser, private operator desk (local IAM bridge to Mumbai Lambda) and phone participate in the same drill.](architecture.png)

**Did the driver acknowledge?** Telegram returned a message ID as soon as it accepted the voice note. At that point the phone could still be sitting untouched. The driver has to tap separately. We check the private chat, sender, message, run, edition and version before recording an acknowledgement.

**Is the notice still valid?** AWS Step Functions Standard waits for two absolute timestamps. Closing the laptop doesn’t pause either wait. We use a simulated 90-second drill (05:15-05:30 IST compressed to 90 s). The driver has to acknowledge before the 35-second mark. At 90 seconds, an active notice expires. Here’s the line I’d point you to in `packages/core/src/clock.ts`.

```ts
const isExpired = !beforeStart && serverNowMs >= noticeEndMs;
```

**Has somebody resolved the case?** That takes an owner, two later cleared weather hours (11:30 & 12:30 IST) and a simulated local check. Those hours qualify because the archive covers all four places, visibility is at least 2,000 m everywhere in both hours and there’s no moisture caution. The lowest value across the eight estimates was 5,260 m. The evidence expires after 60 seconds and belongs to one record version. A conditional DynamoDB write rejects a competing update against an older version.

Click **Try early close (Cedar)**. Amazon Verified Permissions (Cedar) evaluates our request against a store of 25 Cedar policies. Even when the supervisor role has permission to request closure, an explicit forbid wins.

![The live ResolveDrill denial names four determining policies, including the hold still present near Mathura.](showcase/avp-cedar-deny.png)

To see how that feels from the next shift, choose **Send to demo inbox**. Leave the message alone and open **Supervisor view** after 35 seconds. When you see **Y-05 needs you**, let the clock run to 05:30. Now compare the three fields in **AWS activity**. The notice says `EXPIRED`, the owner field says `SUPERVISOR_DUE` and the case says `NEEDS_REVIEW`. All three can be true at once.

We deployed in Mumbai, `ap-south-1`. CloudFront serves the public sandbox. Its activity drawer shows recorded events. The private operator desk (local IAM bridge to Mumbai Lambda) runs at `127.0.0.1:4785` on our computer. It uses AWS Identity and Access Management (IAM) to invoke a separate Lambda to read Step Functions history and request a live AI brief. Two DynamoDB tables let us share a read-only receipt from `PublicCases` while keeping Telegram bindings and duplicate-update checks in `PrivateBindings`. The public Lambda has no access to the second table.

![The public API, Telegram callback and private operator desk enter through separate paths. Open the detailed view to follow each one.](architecture-detailed.png)

## AWS Services & Open Source

Here’s how I’d follow one unanswered hold through our [stack](https://github.com/VirtualHorror/AWSWinterHacks/blob/main/infra/stack.ts). Start with the public page, then follow the part only our team could test on the phone.

| AWS service or open-source tool | What it did for intercity bus Y-05 |
|:---|:---|
| **Amazon CloudFront + Amazon S3** | CloudFront serves the React app and the saved Kajal recording from a private S3 bucket using Origin Access Control. Requests for `/v1/*` go to the API without caching. A visitor can listen without sending anyone a message. |
| **Amazon API Gateway + AWS Lambda + AWS SDK for JavaScript v3** | The HTTP API has six public routes and a separate Telegram callback. Nine Node.js 22 application functions use the SDK to read weather and case data, check permissions and run the drill. The private operator function has no public route. |
| **Amazon DynamoDB** | A conditional write checks the case version so two open tabs can’t overwrite each other’s work. A successful phone acknowledgement and the record that stops a duplicate update are written together. The tables also keep public receipts separate from private chat details. |
| **AWS Step Functions Standard** | Two absolute waits use the deadlines calculated at issue. The workflow reads the case again before escalating and at notice expiry. Both `Resolved` and `ReviewOutstanding` are successful outcomes. The second tells the next shift there’s still work to do. |
| **Amazon Verified Permissions + open-source Cedar** | We tested the same 25 policies locally with `@cedar-policy/cedar-wasm`. In Mumbai, the service checks six actions against ten permits and fifteen forbids. A failed check stops the change. The matching policy names help us explain a refusal. |
| **Amazon Polly + AWS Systems Manager Parameter Store** | Kajal reads the Hindi and English message. On a consented phone run, we synthesize a fresh recording and send it once through Telegram. A text message is available if synthesis fails. Parameter Store keeps the Telegram settings private and lets us switch phone sending and AI on or off separately. |
| **Amazon Bedrock + Amazon Nova Lite + open-source Strands Agents SDK for TypeScript** | The supervisor can ask for a handover. One model turn selects a reason and a next action from approved choices. The summary function has no permission to edit a case. |
| **Amazon CloudWatch + AWS X-Ray + open-source Powertools for AWS Lambda** | Powertools Logger and Tracer give us structured logs and traces. Six alarms cover errors, throttling, API failures, failed or timed-out workflows and the age of an unresolved case. Comparing timestamps here with DynamoDB gave us our first real surprise. |
| **Open-source AWS CDK v2 + AWS CloudFormation + AWS IAM** | We defined the 98-resource stack in TypeScript. CDK assertions check the two waits, storage boundaries and permissions. The public function can’t read private driver bindings. The private desk invokes Lambda directly using IAM. |

## My favourite debugging tool turned out to be ffprobe

On our first physical phone trial, `TEAM-CH3VA`, we tapped **Acknowledge hold** and got this back.

> This button is no longer active. Check the receipt.

I wanted to know which callback check had failed. Putting the DynamoDB events beside CloudWatch made the problem embarrassingly obvious.

| 20 December 2026 · UTC | What happened |
|:---|:---|
| 06:26:29.386Z | We issued the hold. |
| 06:26:35.040Z | Telegram accepted the message, **5.7 s** later. |
| 06:26:55.938Z | The workflow recorded escalation. |
| 06:27:09.545Z | The webhook finished handling the rejected tap, **T+40.2 s** from issue. |

It took **5.654 seconds** just to reach Telegram acceptance. That last timestamp is when our server finished handling the rejected response. We didn’t measure the exact arrival on the handset or the instant a finger touched the screen.

Our bilingual Amazon Polly Kajal clip was **25.0 seconds** long. Guess how much time we’d given the driver to respond? **25 seconds**, including delivery!

We shortened the Hindi and English script. I checked the MP3 with `ffprobe` this time. **17.304 s**, down to 103,868 bytes. We moved the cutoff to **35 s**. Allowing the same 5.7 s for delivery leaves roughly 12 seconds to tap after playback. Our regression test accepts a timely callback and rejects one exactly at the cutoff.

We tried it twice more on the same phone while parked. These are two different runs, each with its own receipt.

| Phone trial on 20 December 2026 | What the server recorded, in UTC |
|:---|:---|
| **Run A · `TEAM-WNUTA` · On-time reply** | Issued **06:51:16.238Z**. Amazon Verified Permissions allowed the driver’s acknowledgement at **06:51:23.373Z**. The case reached `DRIVER_ACKNOWLEDGED` with no escalation. After review it reached `DRILL_RESOLVED` at **06:58:44.147Z**. |
| **Run B · `TEAM-OEVJQ` · No reply** | Issued **07:03:29.152Z**. Escalation recorded at **07:04:05.946Z**. Step Functions recorded `ReviewOutstanding` at **07:04:59.817Z**. The supervisor took responsibility, checked the later forecasts and resolved the drill at **07:19:27.914Z**. |

On Run A the driver acknowledged in about seven seconds. To be precise, the server recorded the reply **7.135 seconds** after issue. That’s too soon to have heard the whole recording. We can prove the tap, but we can’t tell how much somebody listened to.

On a separate Run B we left the phone alone. At **12:34:59 IST**, Step Functions recorded an outstanding review. The workflow succeeded. The case still said `NEEDS_REVIEW`.

The supervisor took responsibility, loaded the later pair and confirmed the simulated local check. After Cedar allowed `ResolveDrill`, the case closed at **12:49:27 IST**. That’s the answer to my opening question. The review entry and the resolution landed **14 minutes and 28 seconds apart**.

[UPLOAD IMAGE 1: Run A on the parked phone. Show Kajal’s bilingual voice note and the Acknowledge hold button. Crop out names, chat details, receipt links and notifications.]

[UPLOAD IMAGE 2: Run B in the supervisor inbox. Show the unanswered hold and filtered Step Functions history. Crop out private identifiers and console details.]

![Repeat Run B in the browser. The AWS activity drawer shows EXPIRED, SUPERVISOR_DUE and four recorded events from one sandbox drill.](showcase/expired-and-activity.png)

## Three backticks were enough to break my AI feature

After escalation, the supervisor can request a shift brief. We give a tool-free Strands agent one turn with Amazon Nova Lite on Bedrock, 96 output tokens and a three-second budget including the switch check. It selects one reason ID and one action ID, and echoes the record version. Our code supplies the wording. The APAC inference profile can route outside Mumbai.

The model receives the notice and owner states, the record version and a list of permitted IDs. The [composer](https://github.com/VirtualHorror/AWSWinterHacks/blob/main/services/backend/src/briefComposer.ts) keeps names, places, measurements and the sentences themselves out of that request. The [verifier](https://github.com/VirtualHorror/AWSWinterHacks/blob/main/packages/core/src/brief.ts) checks the keys, the two choices and the version before it looks up the wording.

The offline tests passed. My first live results were `TEMPLATE_INVALID` in **530-838 ms**. The JSON looked fine inside a Markdown code fence. Unfortunately, the fence came along with it.

We kept `verifyClauseSelection()` strict and asked `apac.amazon.nova-lite-v1:0` for a raw single-line object beginning with `{` and ending with `}`. We got `VERIFIED_SELECTION` in **785-879 ms**. Turning the AWS Systems Manager (SSM) switch off returned `TEMPLATE_DISABLED` in **24 ms**. The supervisor still had a usable brief. We use the same fallback if the model takes too long or invents a choice. The public **Summarize for next shift** button previews the approved wording locally. Only the private supervisor view makes the live model request.

If you’re comparing timings, our first two calls with invalid output ended at **05:57:07.569Z** and **05:57:08.235Z** on 20 December. The successful retry ended at **06:01:34.264Z**, followed by the disabled run at **06:01:34.439Z**. We also recorded a later invocation ending at **07:17:20.462Z**. Those are CloudWatch completion times in UTC. The durations above come from the composer itself.

## By the Numbers

| What we counted | Result from the 20 December checks |
|:---|:---|
| Route | One intercity bus drill, four areas, one opted-in phone. The forecast points were 3.78 to 4.29 km from the route markers. |
| Visibility | A 3,745 m average and an 80 m minimum at 04:30 IST. At 09:30, Greater Noida reached 10,080 m while Mathura and Agra stayed below 200 m. |
| Time to respond | The recording fell from 25.0 s to 17.304 s. The response window rose from 25 s to 35 s. An active notice expires at 90 s. |
| Live weather | An earlier request took 834 ms to fetch and 20 ms from cache. At 17:30 IST, the first request returned 503. A retry succeeded, and the next cache read took 4 ms. |
| Permission checks | The early-close preview took 134 ms cold and 41 ms warm. A separate refused case update took 46 ms and returned HTTP 403. |
| Infrastructure and tests | 98 CloudFormation resources, nine application Lambdas, two DynamoDB tables and 25 Cedar policies. Our 17 offline test files include ten CDK tests. |

These are individual measurements. The weather timings cover work inside Lambda. The permission timings cover the authorization call. The time a visitor waits in the browser includes the network trip as well.

### What a desk drill can tell us

All **127 offline tests** passed. One unanswered sandbox run entered ten states. At [Mumbai list prices](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonStates/20261210175543/ap-south-1/index.json), that works out to **$0.000285** for [workflow transitions alone](https://aws.amazon.com/step-functions/pricing/) before allowances. We limit starts to 100 sandbox and 15 team drills a day.

## Honest Limits

A forecast point four kilometres away can’t tell a driver how far they can see on a particular bend. We have no roadside sensors, fleet trial or measured reduction in accidents. A Telegram acceptance tells us the provider took the message. A tap records acknowledgement. Neither establishes that a road is safe. A real dispatcher still has to follow local procedures and official warnings.

One phone and one corridor tell us very little about real dispatch operations. I’d start a pilot by comparing timestamped local observations with all four grid estimates and asking dispatchers who owns each case at handover. Resolving a drill never authorizes departure.

### The next pilot I’d like to try in Bengaluru

I’d like to take the same question to a depot on the NH-44 approach to Bengaluru. I’d start with a parked bus, two people changing shifts and a paper log beside the laptop. At each of four agreed points, we’d pair a time-stamped local observation with the nearest forecast estimate and record how far apart the two locations are. I’d want to see the mornings when they disagree most.

Then I’d ask the person taking over to point to the last driver reply, name the person responsible and tell me what still needs checking. If they had to phone the previous shift to work that out, I’d know exactly where to start on the next version. That’s a proposed pilot. Our trials so far cover only the Greater Noida to Agra replay.

## Credits & AI disclosure

We adapted [Open-Meteo](https://open-meteo.com/) data under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [IMD’s bulletin](https://mausam.imd.gov.in/Forecast/marquee_data/Press%20Release%2015-12-2025_1765786414.pdf#page=1) separately reported 20 m at Agra (Taj) in the 24 hours ending 08:30 IST. We drew the diagrams in Eraser. CDK, Cedar and Strands use Apache-2.0. Powertools uses MIT-0.

Punya helped shape the departure board, reviewed the driver and supervisor experience, and checked the Hindi and English wording for readability. I led the TypeScript implementation, AWS deployment and phone tests.

We used **Antigravity / Gemini** and **Codex** for planning, coding, UI work, debugging and tests. Codex also helped audit the evidence and draft this article.

Thank you, Punya, for building this with me. The next time I put a timer beside a voice note, I’m going to listen to the whole thing first. 🙂

Note: Core application, AWS stack and automated tests were completed on Dec 20 (commit dd5beed); wording, documentation and demo pacing were polished during the extended submission window.
