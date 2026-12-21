# KohraGuard | WeMakeDevs Winter Hacks

Use **Show or edit submission** on the existing entry. The extended form deadline is **Monday, 21 December 2026 at 10:00 AM IST**. Copy only the contents of each block.

## Part 1 | Team details

Keep the LinkedIn and public Google Drive resume links already in the form. Check both resumes signed out. Personal links stay in the form.

| Role | Name | WeMakeDevs | GitHub |
|---|---|---|---|
| Leader | Nabhanyu B M | nabhanyu | VirtualHorror |
| Member 2 | Punya Umashankar | punyashree | punya0502-creator |

## Part 2 | Project details

### 1. Project title

```text
KohraGuard: Bus Hold Accountability for Winter Fog
```

### 2. GitHub link to project

```text
https://github.com/VirtualHorror/AWSWinterHacks
```

### 3. Deployed link to project

```text
https://d2l5k41kdjatjt.cloudfront.net/
```

### 4. YouTube video demo link

Check that the final upload is public or unlisted, plays signed out and runs under three minutes.

```text
https://www.youtube.com/watch?v=MVZwaptPpFA
```

### 5. What does your project do?

```text
It’s 05:30 on a foggy December morning. The message telling a driver to wait at the depot has just expired. Nobody has replied. Your shift is over. What do you tell the person taking your place?

We built KohraGuard so an intercity bus dispatcher, a parked driver and a duty supervisor can practise that handover. It gives the next shift a record of what dispatch saw, who answered, what still needs checking and who is responsible for it. The most important thing you can see on the screen is an expired notice beside an open case.

One morning, four very different estimates

In our replay of 15 December 2025, intercity bus Y-05 is due to leave Greater Noida at 05:15 IST for Agra, via Jewar and Mathura on the Yamuna Expressway. We used the 04:30 IST hour from Open-Meteo’s archived forecasts. Visibility near Greater Noida was estimated at 6,400 m and Jewar at 8,400 m. Farther along the same route, it was just 80 m near Mathura and 100 m near Agra.

The average was 3,745 m. Imagine reading only that number to the next shift. You’d leave out the stretch that matters most.

Our rules check each area separately. A single estimate below 1,000 m puts the bus on hold in the exercise. Missing, outdated or conflicting readings also trigger a hold. On winter mornings we check for high humidity, light wind and a temperature close to the dew point, even when the visibility estimate looks good. The two possible results are HOLD and CHECK LOCALLY. Neither gives permission to leave.

At 09:30 IST, Greater Noida had improved to 10,080 m. Jewar was still at 8,400 m. Mathura was at 120 m and Agra at 100 m. You can step forward and see why looking out of the depot window could give the wrong impression. Those later hours never enter the original 05:15 decision.

What happens after someone says “hold”?

We keep three questions separate.

1. Did the driver acknowledge the hold? Telegram accepting a voice note only tells us the service took the message. A separate tap from the registered driver, while parked, records acknowledgement. We check that it belongs to this message and this drill. A timely tap gives the case an owner. It does not close it.

2. Is the notice still valid? The simulated 90-second drill compresses 05:15 to 05:30 IST into 90 seconds. The driver has to acknowledge before 35 seconds have elapsed. If nobody answers, the duty supervisor sees “Y-05 needs you”. At 90 seconds the active notice expires. The old driver controls stop working.

3. Has anyone finished the review? An unanswered hold stays on the supervisor’s list. The supervisor takes responsibility, loads two later hours that passed all four weather checks (11:30 and 12:30 IST) and confirms a simulated local route check. The lowest estimate across those hours was 5,260 m. The checks are valid for 60 seconds and only for that version of the case. If the case changes, the supervisor has to check again. Amazon Verified Permissions (Cedar) checks the request before the drill can close.

This is why a successful AWS Step Functions run can still leave work for a person. In our unanswered phone trial, the workflow recorded an outstanding review at 12:34:59 IST. The case closed at 12:49:27 IST. For those 14 minutes and 28 seconds the next shift could see exactly what was unfinished.

The phone taught us something the tests missed

We tried a real Telegram voice note on one opted-in phone while parked. On our first trial (public drill label TEAM-CH3VA), Amazon Polly’s Kajal voice took 25 seconds to read the Hindi and English message. We had given the driver exactly 25 seconds to reply, starting when we issued the hold. Telegram took about 5.7 seconds just to accept the message. The button had already expired when we tried it. Our server finished handling the rejected tap about 40.2 seconds after issue. We didn’t measure the exact tap time.

We shortened both language versions, measured the new MP3 at 17.304 seconds and moved the deadline to 35 seconds. With the same delivery delay, that leaves about 12 seconds after playback. In Run A a tap was accepted about seven seconds after issue. That proves acknowledgement. We can’t tell how much audio someone heard. In a separate Run B we left the phone untouched and followed the case all the way through escalation, expiry and supervisor review.

Where AI helped, and what went wrong

A supervisor can ask for a short handover after escalation. Amazon Nova Lite on Amazon Bedrock can pick one approved reason and one next step. Our code supplies the words. The first live replies wrapped the requested data in Markdown code fences, the backticks used to display code. Our checker rejected the extra formatting and showed a standard summary. We kept the check strict and asked for one raw line of JSON without backticks. The next selection passed. The model cannot send a message, change a hold or approve a departure.

Try both sides of the desk

Open https://d2l5k41kdjatjt.cloudfront.net/ without signing in. Choose “Why Mathura?” and compare the 09:30 estimates. Switch to “Live model” for a separate current weather check. Return to “05:15 replay”, choose “Hear alert”, then “Try early close”. Look for DENY and the reason. This preview leaves the case unchanged.

Choose “Send to demo inbox” and leave the driver message unanswered. Open “Supervisor view” after 35 seconds. At 90 seconds compare the expired notice with the open review in “AWS activity”. Take responsibility and try to close the drill before loading the weather. Then load the 11:30 and 12:30 IST weather, tick the simulated local check and request closure again. Look for ALLOW and the resolved case. The earlier expiry stays on the record.

The public demo runs the drill on AWS. It plays a saved Polly recording and shows recorded events and a browser preview of the summary. It cannot contact a phone. Only our private operator desk (a local bridge that uses AWS Identity and Access Management to call Lambda in Mumbai) can start a real phone trial, read the filtered Step Functions history or request a live Bedrock summary.

We tested one route and one phone. The weather values are area forecasts, several kilometres from the route points. We have no roadside sensors, no fleet trial and no evidence of accident reduction. This is a training exercise. Real dispatch decisions stay with local staff and official guidance.

Source, diagrams, tests and dated results are at https://github.com/VirtualHorror/AWSWinterHacks

We used Antigravity with Gemini and OpenAI Codex for planning, development, interface review, tests and debugging. Codex also helped check the evidence and prepare the writing.
```

**After publication around 09:25 IST, append the live AWS Builder Center article URL to field 5 in the form.**

### 6. How did you use AWS in your project?

```text
We wanted the clock to keep running when a dispatcher closed the laptop. A missed reply had to reach the duty supervisor’s inbox. A public visitor needed to be able to test the rules without messaging our phone. Those requirements shaped the design.

AWS open-source tools

We used AWS Cloud Development Kit (AWS CDK v2) in TypeScript to define the Mumbai stack. CDK assertions let us test the two deadlines, private storage and permissions alongside the app. We used the open-source Cedar policy language and its WebAssembly evaluator (@cedar-policy/cedar-wasm) to test who could do what before deploying the same 25 policies.

Powertools for AWS Lambda (TypeScript) gave us structured logs and traces to follow a request across functions. The AWS SDK for JavaScript v3 connects the handlers and our local tools to AWS. The Strands Agents SDK for TypeScript runs one model turn without tools for the optional shift summary. Keeping those choices narrow let us test the model’s answer against the current case.

AWS services

AWS CloudFormation deployed the 98-resource stack in Mumbai. Amazon CloudFront serves the app and saved voice sample from private Amazon S3 and sends uncached API calls to Amazon API Gateway. AWS Lambda checks the four Open-Meteo areas, applies the weather rules and handles case updates. Amazon DynamoDB keeps versioned case records in one table and private Telegram message details in another. The public function cannot read the private table. A conditional write stops an old browser tab from overwriting a newer review.

AWS Step Functions Standard waits for the driver deadline and the notice end using timestamps calculated when the drill starts. Its workers reread the case before acting. Amazon Verified Permissions (Cedar) checks actions including sending, acknowledging, escalating and closing. An explicit refusal wins even if the supervisor usually has permission to close cases. If the permission check fails, the change stops.

AWS Identity and Access Management (IAM) restricts the private operator desk to a separate Lambda path. AWS Systems Manager Parameter Store holds the phone settings and separate switches for sending and AI. For a consented trial, Amazon Polly synthesizes the bilingual Kajal message. Telegram, an external service, delivers it and calls API Gateway when someone taps. Lambda checks the sender, message, case version and time. DynamoDB records the acknowledgement and duplicate protection together.

Amazon Bedrock runs Amazon Nova Lite through an Asia Pacific inference profile. The model sees the notice and owner states, record version and approved choice IDs. We check the reply and use a standard summary if AI is disabled, late or wrong. The summary function cannot edit cases. Amazon CloudWatch logs and alarms and AWS X-Ray traces help us investigate failures. Comparing CloudWatch timestamps with DynamoDB events exposed our original 25-second timing mistake.
```

### 7. Team leader's contributions

```text
I’m Nabhanyu B M. I led the engineering and AWS work. I built the TypeScript weather checks, the 15 December replay and the timers that keep acknowledgement, notice expiry and case closure separate. I implemented the React departure board, driver and supervisor views and connected them to the public demo and private operator desk.

I wrote the Cedar policies and AWS CDK infrastructure, built the Lambda handlers, DynamoDB case updates and Step Functions workflow, and deployed the stack in Mumbai. I connected Polly to Telegram, checked that each tap belonged to the right message, and implemented the restricted Strands and Bedrock summary with a standard fallback.

I traced the rejected phone tap through CloudWatch and DynamoDB, measured the shorter audio, adjusted the response window and tested both phone outcomes. I also fixed the Nova Lite formatting issue, wrote and ran the automated checks, and verified the public site, permissions, diagrams and demo claims against the implementation.
```

### 8. Second team member's contributions

```text
I’m Punya Umashankar. I focused on design, visual direction and how someone new to the drill would understand it. I helped shape the departure board around the decision, the area that triggered it and the time the notice ends. I reviewed the route comparison so the low visibility near Mathura would be easy to spot beside the much higher estimate at the depot.

I walked through the driver and supervisor views, checked the Hindi and English wording for readability and reviewed what the buttons, colours and status messages meant at each step. I paid particular attention to whether a first-time viewer could tell the difference between a message being accepted, a driver replying and a supervisor closing the case.

I contributed to AWS fundamentals and planning discussions, including which actions should be available in a public demo and which should stay private. I also reviewed the AI-assisted development lifecycle (AI-DLC) handoff notes and documentation for clarity, especially where we explain the simulated steps and the limits of the weather data.
```

## Part 3 | Feedback

### 9. your feedback on the AWS services you used

```text
Our first deployment problem was at the boundary between AWS CloudFormation and AWS Step Functions. We set ResultPath to null in a Catch block. CloudFormation rejected the change set. We needed the next step to keep the drill ID so it could flag the right case. Saving the error under $.fault preserved that ID and let us deploy. A validation message pointing to the exact Catch entry, with a before-and-after example of the data passed to the next state, would have saved us time.

On Amazon Bedrock, Amazon Nova Lite returned the fields we asked for inside Markdown code fences. Our offline checks passed, but the first live answers failed validation. A sample showing the raw response, a strict parser and a safe fallback together would help teams building small selection tasks. Asking for one line of JSON without backticks fixed our trial. We still validate every reply.

With Amazon Polly, the difficulty was estimating how long a bilingual message would actually take to hear. We measured the MP3 separately and discovered our original message used the entire response window. A duration estimate beside the voice preview, plus an example that budgets for delivery and a human reply, would make timed voice workflows easier to design. The deadline was our mistake.
```

### 10. What did you like about the AWS services you used?

```text
AWS Step Functions Standard made the hardest part of our demo easy to explain. The execution history showed the wait, the unanswered driver check and the supervisor escalation. It ended successfully at ReviewOutstanding. We could put that beside the Amazon DynamoDB record and show exactly why a person still had work to do. The workflow kept time even when nobody was looking at the page.

Amazon Verified Permissions gave us a decision we could explain. We mapped the matching Cedar policies to readable reasons, so a supervisor could see why an early close was refused. Testing those same rules locally and then seeing the live denial was especially useful.

Amazon CloudWatch and DynamoDB gave us timestamps on both sides of the missed response. That helped us find a timing problem we might otherwise have blamed on the Telegram button. Amazon Polly’s Kajal voice let us keep Hindi and English in one short message. AWS Systems Manager Parameter Store also let us turn off the Bedrock summary and verify the standard version in 24 milliseconds without redeploying. We could show the handover still worked with AI switched off.
```
