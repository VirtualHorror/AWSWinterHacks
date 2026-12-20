# The fog alert expired. Why was the coach still on hold?

**Feed description**

A Hindi and English voice note took longer to deliver and play than we gave a driver to respond. One Telegram tap sent us back to CloudWatch, a stopwatch and the question of who owns an unanswered hold.

---

It’s **5:15 AM on 15 December 2025**. Coach Y-05 is due to leave Greater Noida for Agra on the Yamuna Expressway. The visibility estimate near the depot is **6,400 m**. Near Mathura, on the very same route, it’s **80 m**.

Would you send the coach?

Now suppose you’ve asked the driver to wait. Your message says “Valid until 05:30 IST.” It’s 5:30, nobody has replied, and your shift is ending. What exactly did you just hand over?

[Try KohraGuard](https://d2l5k41kdjatjt.cloudfront.net/) · [Source on GitHub](https://github.com/VirtualHorror/AWSWinterHacks) · [Demo video (2:52)](https://youtu.be/S2x6WEojGkA)

By **Nabhanyu B M** ([@nabhanyu](https://builder.aws.com/community/@nabhanyu)) and **Punya Umashankar** ([@punya](https://builder.aws.com/community/@punya)) · AWSome re:Inventers

![The 05:15 dispatch board for Y-05. Mathura is the limiting area and the notice expires at 05:30 IST.](showcase/hero-departure-board.png)

Hello! I’m Nabhanyu, writing from Bengaluru. Punya and I built **KohraGuard** for WeMakeDevs × AWS Winter Hacks. We could test the handover here with a laptop and one phone while parked. We couldn’t tell anyone how far a driver could actually see on that road. That distinction shaped the whole project.

## The average looked reassuring

I’d encourage you to try this with our [exact Open-Meteo query](https://historical-forecast-api.open-meteo.com/v1/forecast?latitude=28.47,28.12,27.50,27.18&longitude=77.51,77.56,77.67,78.01&start_date=2025-12-14&end_date=2025-12-15&hourly=visibility,temperature_2m,dew_point_2m,wind_speed_10m,relative_humidity_2m&wind_speed_unit=ms&timezone=GMT). Look up 23:00 GMT on 14 December. That’s 04:30 IST the next morning, the archived model hour we used for the 05:15 replay.

| Area | 04:30 IST | 09:30 IST |
|:---|---:|---:|
| Greater Noida | 6,400 m | 10,080 m |
| Jewar | 8,400 m | 8,400 m |
| Mathura | **80 m** | **120 m** |
| Agra | **100 m** | **100 m** |

Average the first column and you get **3,745 m**. You’ve just lost the most interesting part of the journey! Even five hours later, you could look at Greater Noida, see over ten kilometres and miss what was happening farther south.

Our TypeScript rules flag any area below 1,000 m. They also check coverage, freshness and morning moisture conditions. We keep the later hours separate as hindsight. The [archive](https://open-meteo.com/en/docs/historical-forecast-api) stitches together successive forecasts.

On 20 December 2026 at 17:30 IST, **Live model** returned `CHECK_LOCALLY`. The lowest estimate was 5,980 m. That live result couldn’t clear the December 15 drill.

## Three questions, three different answers

![KohraGuard on AWS Mumbai. The browser, operator desk and phone participate in the same drill.](architecture.png)

**Did the driver acknowledge?** Telegram returned a message ID as soon as it accepted the voice note. At that point the phone could still be sitting untouched. The driver has to tap separately. We check the private chat, sender, message, run, edition and version before recording an acknowledgement.

**Is the notice still valid?** AWS Step Functions Standard waits for two absolute timestamps. Closing the laptop doesn’t pause either wait. Our 10× drill compresses 05:15 to 05:30 into 90 seconds. Here’s the line I’d point you to in `packages/core/src/clock.ts`.

```ts
const isExpired = !beforeStart && serverNowMs >= noticeEndMs;
```

**Has somebody resolved the case?** That takes an owner, two qualifying archive samples at 11:30 and 12:30 IST, and a simulated local check. The evidence expires after 60 seconds and belongs to one record version. A conditional DynamoDB write rejects a competing update against an older version.

Click **Try early close (Cedar)**. Amazon Verified Permissions evaluates our request against a store of 25 Cedar policies. Even when the supervisor role has permission to request closure, an explicit forbid wins.

![The live ResolveDrill denial names four determining policies, including the hold still present near Mathura.](showcase/avp-cedar-deny.png)

We deployed in Mumbai, `ap-south-1`. CloudFront serves the public sandbox. Its activity drawer shows recorded events. The operator desk invokes a separate Lambda through IAM to read Step Functions history and request a live AI brief. Two DynamoDB tables let us share a read-only receipt from `PublicCases` while keeping Telegram bindings and duplicate-update checks in `PrivateBindings`. The public Lambda has no access to the second table.

![The public API, Telegram callback and IAM operator desk enter through separate paths. Open the detailed view to follow each one.](architecture-detailed.png)

## My favourite debugging tool turned out to be ffprobe

On our first physical phone trial, `TEAM-CH3VA`, we tapped **Acknowledge hold** and got this back.

> This button is no longer active. Check the receipt.

I wanted to know which callback check had failed. Putting the DynamoDB events beside CloudWatch made the problem embarrassingly obvious.

| 20 December · UTC | What happened |
|:---|:---|
| 06:26:29.386Z | We issued the hold. |
| 06:26:35.040Z | Telegram accepted the message, **5.7 s** later. |
| 06:26:55.938Z | The workflow recorded escalation. |
| 06:27:09.545Z | The webhook finished handling the rejected tap, **T+40.2 s** from issue. |

Our bilingual Amazon Polly Kajal clip was **25.0 seconds** long. Guess how much time we’d given the driver to respond? **25 seconds**, including delivery!

We shortened the Hindi and English script. I checked the MP3 with `ffprobe` this time. **17.304 s**, down to 103,868 bytes. We moved the cutoff to **35 s**. Allowing the same 5.7 s for delivery leaves roughly 12 seconds to tap after playback. Our regression test accepts a timely callback and rejects one exactly at the cutoff.

On Run A the driver acknowledged in about seven seconds. On a separate Run B we left the phone alone. At **12:34:59 IST**, Step Functions recorded an outstanding review. The workflow succeeded. The case still said `NEEDS_REVIEW`.

The supervisor took responsibility, loaded the later pair and confirmed the simulated local check. After Cedar allowed `ResolveDrill`, the case closed at **12:49:27 IST**. That’s the answer to my opening question. The review entry and the resolution landed **14 minutes and 28 seconds apart**.

<!-- Upload the two real, cropped stills from the film here. Remove phone and chat identifiers, receipt URLs, notifications and private console details. Replace these slots with the uploaded images.
![Run A on the parked phone. Kajal’s bilingual voice note and the Acknowledge hold button.](showcase/telegram-run-a.png)
![Run B at the supervisor desk. The unanswered case and its filtered Step Functions history.](showcase/supervisor-run-b.png)
-->

![Repeat Run B in the browser. The AWS activity drawer shows EXPIRED, SUPERVISOR_DUE and four recorded events from one sandbox drill.](showcase/expired-and-activity.png)

## Three backticks were enough to break my AI feature

After escalation, the supervisor can request a shift brief. We give a tool-free Strands agent one turn with Amazon Nova Lite on Bedrock, 96 output tokens and a three-second budget including the switch check. It selects one reason ID and one action ID, and echoes the record version. Our code supplies the wording. The APAC inference profile can route outside Mumbai.

The offline tests passed. My first live results were `TEMPLATE_INVALID` in **530–838 ms**. The JSON looked fine inside a Markdown code fence. Unfortunately, the fence came along with it.

We kept `verifyClauseSelection()` strict and asked `apac.amazon.nova-lite-v1:0` for a raw single-line object beginning with `{` and ending with `}`. We got `VERIFIED_SELECTION` in **785–879 ms**. Turning the AWS Systems Manager (SSM) switch off returned `TEMPLATE_DISABLED` in **24 ms**. The supervisor still had a usable brief.

If you’re comparing timings, our first two calls with invalid output ended at **05:57:07.569Z** and **05:57:08.235Z** on 20 December. The successful retry ended at **06:01:34.264Z**, followed by the disabled run at **06:01:34.439Z**. Those are CloudWatch completion times. The durations above come from the composer itself.

## What a desk drill can tell us

All **127 offline tests** passed. One unanswered sandbox run entered ten states. At [Mumbai list prices](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonStates/20261210175543/ap-south-1/index.json), that works out to **$0.000285** for [workflow transitions alone](https://aws.amazon.com/step-functions/pricing/) before allowances. We limit starts to 100 sandbox and 15 team drills a day.

One phone and one corridor tell us very little about real dispatch operations. I’d start a pilot by comparing timestamped local observations with all four grid estimates and asking dispatchers who owns each case at handover. Resolving a drill never authorizes departure.

**Credits.** We adapted [Open-Meteo](https://open-meteo.com/) data under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [IMD’s bulletin](https://mausam.imd.gov.in/Forecast/marquee_data/Press%20Release%2015-12-2025_1765786414.pdf#page=1) separately reported 20 m at Agra (Taj) in the 24 hours ending 08:30 IST. We drew the diagrams in Eraser. CDK, Cedar and Strands use Apache-2.0. Powertools uses MIT-0.

We used **Antigravity / Gemini** and **Codex** for planning, coding, UI work, debugging and tests. Codex also helped audit the evidence and draft this article.

Thank you, Punya, for building this with me. The next time I put a timer beside a voice note, I’m going to listen to the whole thing first. 🙂
