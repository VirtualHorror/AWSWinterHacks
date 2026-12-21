# Turn 6 · KohraGuard audit and filming handoff

> Historical snapshot from 20 December. See the [current handoff](../HANDOFF.md) for the submission status and local review instructions.

**20 December 2026 · 17:45 IST · main · hard code freeze**

[Live sandbox](https://d2l5k41kdjatjt.cloudfront.net/) · [README](../README.md) · [Builder Center draft](../docs/builder-center-blog.md) · [WeMakeDevs copy](../docs/submission-writeup.md)

The frozen application is ready to film. Publication still needs a public repository, film and two private-demo stills. At inspection the local repository had no commits or tracked files. The configured GitHub URL returned 404 signed out. No commit, push, deployment, Telegram send, webhook registration or switch change occurred in this pass. At 17:45 IST a read-only check found phone sending armed, the AI switch enabled and no active team pointer.

## Independent checks

| Check | Result |
|:---|:---|
| Source and build | Unchanged files in the application, policies, fixture, infra and tools. Clean copy of the non-ignored files, Node 24.22.0, fresh npm install. Verification passed both there and in the workspace at 17:43 IST. **127/127 in 17 files**, including 10 CDK tests. Typecheck and build passed, including nine standalone ESM imports. |
| Deployment | Fresh CDK synthesis compared to CloudFormation `GetTemplate`. **All 98 resource definitions matched**. Stack `UPDATE_COMPLETE` in Mumbai. All 25 static policies matched the checked-in statements and manifest. Ten permits, 15 forbids, strict schema. |
| Frontend | Clean build matched the live index, favicon, stylesheet and four JS bundles byte for byte. Headless system Chrome showed zero horizontal overflow at 390×844, 1280×720 and 1440×900. Mobile emulation produced the Cedar refusal. Desktop keyboard opened the command dialog. Live Impeccable detector returned `[]`. These checks cover the tested flows only. |
| Archive and audio | Verified 10,439 raw bytes against the [fixture digest](../fixtures/dec15-2025.meta.json) and independently extracted all four time slices. The live voice redirect returned 103,868 bytes. `ffprobe` measured 17.304 s. |
| Evidence | The public case events and filtered Step Functions history agreed on two new unanswered sandbox runs. Both ended in `ReviewOutstanding` with successful execution. The three earlier phone receipts were already resolved. No new phone trial was needed. |
| Publication surface | Local README references and navigation checked after rendering. Gitleaks 8.30.1 and targeted checks across all 123 non-ignored candidate files found **zero credential, concrete ARN, account ID, private API hostname, phone number, receipt URL or internal team-code leaks**. Both diagrams and all four screenshots were inspected visually. |

The older broad grep also finds its own ARN pattern in the original handoff, Open-Meteo generation-time decimals and a date in the AWS pricing URL. Applying text searches to compressed PNG bytes also finds incidental digit runs. These were reviewed as false positives. Keep the fixture byte-exact. Before publishing, rerun the scan on the actual staged tree, especially after adding footage or links.

## Corrections to carry into the film

- **Expiry does not resolve the case.** ACKs are strictly before T+35 s. The notice expires at or after T+90 s unless superseded. Only an unresolved case needs review at the workflow check. The task write can follow the clock boundary. The original film sheet’s 25 s cue is obsolete.
- **Run A and Run B are different takes.** On Run A the ACK arrived 7.135 s after issue, so the recording cannot establish full playback. On Run B the outstanding review was recorded at 12:34:59 IST and resolution at 12:49:27 IST. The workflow outcome remains a historical observation.
- **Timing of the first rejection.** On `TEAM-CH3VA`, 06:26:29.386Z to 06:26:35.040Z measured 5.654 s from issue to Telegram acceptance. The first callback invocation ended at 06:27:09.545Z. T+40.2 s describes completion relative to issue. Finger-tap time and handset arrival were not measured. Using that delivery budget, the new clip leaves about 12 s. The earlier 14 s figure depends on faster delivery.
- **Model evidence.** The team’s composer timings were 530-838 ms invalid, 785-879 ms verified and 24 ms disabled. CloudWatch wrapper timings include overhead. The two initial invocations completed at 05:57:07.569Z and 05:57:08.235Z, then a successful run at 06:01:34.264Z and the disabled test at 06:01:34.439Z. The later invocation ended at 07:17:20.462Z. No model payloads or private identifiers belong in the film.
- **Measurements and limits.** The first weather request returned 503. A clean session recovered to `CHECK_LOCALLY` at 17:30 IST. The four estimates were 7,580 / 6,820 / 5,980 / 6,940 m. The README separates the earlier 11:15 sample. Use 41 ms for the earlier warm denial and 46 ms for the separate refused mutation. The previous 28 ms lower bound lacked supporting evidence in the handoffs.
- **Infrastructure.** Nine application Lambdas plus the CDK cleanup provider explain ten functions. The weather cache reuses results for five minutes with a fallback under ten minutes. Sandbox starts share a global three-per-minute counter. A session has an active lock. The helper tools pin the named profile. The private operator desk (local IAM bridge to Mumbai Lambda) uses the operator’s IAM credentials. The webhook registers directly with the HTTP API. The compact diagram groups these paths. Use the detailed one to explain ingress.

## Capture and publication checklist

- [x] Copy the solid dark Eraser exports unchanged. [Overview](../docs/architecture.png) is 1788×1034. [Detailed](../docs/architecture-detailed.png) is 2605×1032. Ignore raw exports and leave the older vertical design archived.
- [x] Inspect four live 1440×900 PNGs from clean sessions with zero console, page or failed-request errors. [Board](../docs/showcase/hero-departure-board.png) · [Live](../docs/showcase/live-model-check.png) · [DENY](../docs/showcase/avp-cedar-deny.png) · [Expired](../docs/showcase/expired-and-activity.png). The last shows four recorded events and six tiles. The corresponding execution entered ten states. Filtered execution history and the live brief require the private operator desk (local IAM bridge to Mumbai Lambda).
- [ ] Confirm the intended public GitHub repository and preserve the filmed revision. Check access signed out. Keep raw references, trials, CDK output, personal stills and private settings out of Git.
- [ ] Restart the built desk with `npm run desk`. Check the switches and active case before filming. Record A, resolve it, then film B separately. Show the 35 s miss, brief, history, expiry, refusal and reviewed resolution. Label time cuts. Stop team sends after filming.
- [ ] Export a captioned 2:48 cut. Verify public or unlisted YouTube playback signed out and on mobile. Put the recording link in field 4 of the [submission form](../docs/submission-form-final.md). Keep the filmed revision with the recording notes.
- [ ] Upload the five named repo figures plus cropped Telegram and supervisor stills at the draft’s image slots. Remove receipt links, names, chat details, device notifications and private endpoints before upload. Add the recording to the article just before publishing. Check the article signed out and append its live URL to field 5.
- [ ] Confirm both team members. The first submission is in. Use **Show or edit submission** for any updates before 10:00 AM IST on 21 December. Retain confirmation privately.
