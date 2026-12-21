At 05:15 IST, would you send an intercity bus from Greater Noida to Agra? In our 15 December 2025 replay, Open-Meteo estimated 6,400 m of visibility near the depot and just 80 m near Mathura. The four-area average was 3,745 m.

We built KohraGuard to practise what happens after dispatch puts intercity bus Y-05 on hold. Who acknowledged the message? Who takes over if nobody answers? What remains open when the notice expires?

Try the [no-login CloudFront sandbox](https://d2l5k41kdjatjt.cloudfront.net/) for a simulated 90-second drill (05:15-05:30 IST compressed to 90 s). Send the hold to the demo inbox and leave it unanswered. AWS Step Functions checks ownership at 35 seconds. At 90 seconds the notice expires, but the supervisor still has a case to review. Amazon Verified Permissions (Cedar) evaluates 25 Cedar policies. Try closing early to see which rules block it. Resolution requires ownership, two later cleared weather hours (11:30 & 12:30 IST) and a simulated local check. It never authorizes departure.

In Mumbai, Lambda and two DynamoDB tables separate case records from private phone bindings. From the private operator desk (local IAM bridge to Mumbai Lambda), we tested Telegram delivery on one opted-in phone while parked. Our first bilingual Amazon Polly clip lasted as long as the entire acknowledgement window. We shortened it to 17.304 seconds, extended the window from 25 to 35 seconds and tested both an on-time tap and a missed response.

An optional Strands agent uses Amazon Nova Lite on Bedrock to select two approved shift-brief clauses. It cannot change the hold.

All 127 offline tests passed. We used Antigravity / Gemini and Codex for planning, development, UI refinement, debugging and testing. Codex also helped with verification and writing.
