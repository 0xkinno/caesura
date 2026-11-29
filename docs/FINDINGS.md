# FINDINGS: questions fixed before the data was looked at

This file was committed before `scripts/ami-replay.ts` was first run. Answers are appended below the line
`## Answers

Run: `docs/results/ami-2026-11-29.json`, 170 meetings, 678 wearer and meeting pairs, 97.4 hours of
meetings (389.3 wearer hours), 13,521 messages at the scenario rate. Data hash `a151994a3d30`.
The earlier runs are kept beside it and described under Deviations: `ami-2026-11-29-run1-before-fix.json`,
`ami-2026-11-29-run2-stuck-fix.json` and `ami-2026-11-29-run3-single-window-collapse.json`.

| Policy (scenario rate) | Mid-speech display rate | Seconds per hour on display while anyone spoke | Hold delay P50 / P90 | Shown by end of meeting | Cards per hour |
|---|---|---|---|---|---|
| baseline | 83.1% | 113.3 | 0 s / 0 s | 100% | none |
| caesura-role (annotated roles, an upper bound) | 11.0% | 2.2 | 339 s / 1405 s | 68% | 10.0 |
| caesura-role-noisy10 | 10.4% | 2.5 | 323 s / 1358 s | 70% | 11.6 |
| caesura-role-noisy25 | 10.8% | 2.8 | 318 s / 1341 s | 71% | 13.1 |
| caesura-energy (roles stripped) | 10.0% | 3.0 | 311 s / 1289 s | 74% | 14.0 |

1. **Mid-speech display rate.** Baseline 83.1%. `caesura-role` 11.0%, `caesura-energy` 10.02%.
   Expectation was below 5% for role and below 10% for energy. **Role missed its expectation.** **Energy missed
   it too, by 0.02 points (10.02% against a 10% bar), so by the decision rule above the claim "works
   on energy alone" is dropped.** At three times the message rate energy is 9.1% and role is 9.7%.
   In absolute terms a message was on the display while someone spoke for 113.3 seconds per hour under the baseline and
   2.2 (role) or 3.0 (energy) seconds per hour under CAESURA: about 53 times less exposure for the role path.
   The remaining overlap is the display latency: a card hides 250 ms after two voiced windows in a row, and most
   cards are hidden that way (see 5).
2. **Value of role awareness.** The mid-speech *rate* of `caesura-role` minus `caesura-energy` is +1.01
   percentage points, 95% interval +0.60 to +1.41 over meeting and wearer units. The interval excludes zero in the wrong
   direction: role awareness did **not** lower the rate in replay. What it changed is the amount of interruption:
   10.0 cards per hour instead of 14.0, and 2.2 instead of 3.0 seconds per hour on display during speech. The rate is
   higher only because display time shrinks faster than overlap. The cost is more waiting: 42% of messages
   reach a live card under energy, 25% under role. At three times the message rate the difference is
   +0.53 points (interval +0.22 to +0.85).
3. **Cost of waiting.** Median wait 339 s and 90th percentile 1405 s for `caesura-role`, because the AMI meetings are
   dense and the budget is 3 cards per 10 minutes. 68% of messages are shown by the end of the meeting (by a card or by a
   mid-meeting summary), 25% by a live card; the rest arrive in the summary after the conversation ends. This is
   the price of the guarantee and it is published as such.
4. **Missed pauses.** `missedLullRate` is 80% for `caesura-role` (57% for energy). The expectation was
   below 50%. **Missed.** Eligible silences (3 s or longer with something waiting): 9,536. About 24 such silences occur
   per wearer hour while the budget allows 18 cards per hour, and the exchange rule skips pauses that follow one voice
   speaking twice. These are intended holds, not an error, but the number is a miss against the expectation and
   stays in the README.
5. **Useful pause rate.** 23% of releases kept their card for 4 s without speech resuming (energy 25%).
   **Low, published as a miss and not tuned.** In dense meetings, a 1.6 s silence is followed by speech within 4 s about
   three times out of four. Each such card is hidden within two windows, but it did appear.
6. **Robustness to noisy roles.** With 10% flipped and 10% unknown, mid-speech rate 10.4%; with 25% and 25%, 10.8%.
   Both are far below half of the baseline (41.6%). Yes.
7. **Break-through.** 1.34 pips per hour at the scenario rate, 4.10 at three times the rate, never more than one
   per 8 seconds. 84% of pip time overlaps speech, by design: named senders always get through, as a one line pip.
8. **Head motion signal.** Not tested. It stays off and is not claimed.

### Real audio front end, six generated two-voice conversations (`docs/results/vad-agreement.json`)

Voice activity against a known timeline: see `docs/PROOF.md`. Cards on that audio overlapped speech 11% of the time,
which agrees with the AMI replay above from an independent source.

### Platform answers (details and commands in `docs/PLATFORM_PROBE.md`)

9. `speakerRole` and `direction` in simulator 0.9.5: always `unknown` and `null` (460 of 460 frames in the
   probe run). Role awareness is therefore not observed on the simulator and is labelled as an enhancement for
   glasses. The energy path is what the simulator shows.
10. Frame size and rate: 3,200 bytes (100 ms, 1,600 samples) at 10.0 events per second.
11. `wss://` to Telegram web DCs from the simulator WebView: open for venus, pluto, aurora, vesta and flora.
    Not verified inside the Even app.
12. `setBackgroundState` in the published SDK 0.0.16: not exported. See `docs/FRICTION.md`.
13. Ring event source in the simulator: cannot be injected. Tap and double tap arrive as source 1, long press as
    source 0.
14. `textContainerUpgrade` latency in the simulator: 2.9 ms on average over 20 writes. The hardware link is
    far slower, so the writer paces at 120 ms.

### Follow-up analysis: why only 23% of pauses last four seconds

`scripts/pause-survival.ts`, results in `docs/results/pause-survival.json`. Descriptive only, nothing was tuned from it.
Given a silence that has already lasted t seconds in the 170 meetings, the chance that it lasts at least four more:

| Silence reached | Occurrences per meeting hour | Lasts 4 s more |
|---|---|---|
| 1.2 s | 148 | 11% |
| 1.6 s | 99 | 14% |
| 2.0 s | 72 | 18% |
| 2.4 s | 54 | 21% |
| 3.0 s | 38 | 25% |
| 4.0 s | 25 | 31% |

Waiting longer helps slowly and halves the number of chances, so a higher threshold cannot fix the low useful-pause rate. The
rate is mostly a property of dense meetings. The lever for the next version is the card, not the threshold: a smaller card that
needs a shorter pause (sender and six words, readable in about a second and a half), scaled up when the silence has already run long.

## Deviations`.

## What is replayed

Real human timing, not our audio front end. For every one of the 170 AMI meetings (97.4 hours, speaker turns
derived from the manual annotations) and for each participant in turn as "the wearer":

- Windows of 30 ms. A window is voiced when any participant speaks. Voiced windows get a fixed level 34 dB
  above silent windows, so the voice activity stage is exercised on timing only.
- Role per window: `self` when only the wearer speaks, `other` when only others speak, `unknown` when both
  speak in the same window. Silent windows carry `unknown`.
- Telegram arrivals: a seeded Poisson stream at 23 messages per 40 minutes (the scenario rate), and a
  sensitivity run at three times that rate. Seed is a hash of meeting id, wearer id and the rate label.
- 4% of messages are named break-through senders (VIP). They are shown as a one line pip and reported apart.

## Policies compared on identical inputs

| Name | What it does |
|---|---|
| `baseline` | Each message is shown for 4 s the moment it arrives |
| `caesura-role` | The engine with role labels exactly as annotated (an upper bound, labelled as such) |
| `caesura-role-noisy10` | Role labels with 10% of utterances flipped and 10% set to unknown |
| `caesura-role-noisy25` | Role labels with 25% flipped and 25% set to unknown |
| `caesura-energy` | The engine with every role set to unknown (the ablation) |

Card model: a released card is shown for up to 4 s (time to read and tap). A new voiced window hides it after a
250 ms display latency (the target for the glasses write). A card shown for at least 2 s counts as read and is
consumed; otherwise it returns to the queue. After the conversation ends, anything still held is shown in the
catch-up summary, which happens in silence and counts as zero mid-speech time.

## Questions, with the answer we expect and the rule that decides

1. **Mid-speech display rate.** Share of display time that overlaps anyone's speech.
   Expect: baseline above 50%; `caesura-role` below 5%; `caesura-energy` below 10%.
   Decision: reported as measured. If `caesura-energy` is above 10% the claim "works on energy alone" is
   dropped from the README.
2. **Value of role awareness.** Is `caesura-role` lower than `caesura-energy` on the same inputs?
   Decision: the difference and a bootstrap 95% interval over meetings are reported. If the interval includes
   zero the README says role awareness did not change the rate in replay.
3. **Cost of waiting.** `holdDelayP50` and `holdDelayP90` in seconds from arrival to first display, and
   `deliveredShare`, the share of messages shown by the end of the meeting. Reported for every policy, no target.
4. **Missed pauses.** `missedLullRate`: of the silences longer than 3 s while at least one message waited, the
   share in which nothing was released. Expect below 50% because the budget (3 cards per 10 minutes) is meant to
   hold some back. Reported with the budget on.
5. **Useful pause rate.** Of all releases, the share whose card survived 4 s without speech resuming.
   Reported. A low value is published as a miss, not tuned away.
6. **Robustness to noisy roles.** Does the rate under `noisy10` and `noisy25` stay below `baseline` by more than
   half? Reported with the numbers.
7. **Break-through.** Pips shown during speech per hour, and the largest burst in 10 s. Reported apart.
8. **Head motion signal.** Not testable in replay (no IMU in the corpus). It stays off and is not claimed.

## Platform questions, answered by `docs/PLATFORM_PROBE.md`

9. Does simulator 0.9.5 emit `speakerRole` and `direction`? Expect: always `unknown` and `null`.
10. Frame size and rate of the microphone stream? Expect: 3200 bytes, 10 per second.
11. Can the Even WebView open `wss://` to Telegram web DCs? Expect: yes in the simulator, unverified in the app.
12. Does the published SDK build export `setBackgroundState`? Expect: no.
13. Can the simulator inject a ring event source? Expect: no.
14. Write latency of `textContainerUpgrade`? Expect: a few milliseconds in the simulator, far more over BLE.

## Answers

Run: `docs/results/ami-2026-11-29.json`, 170 meetings, 678 wearer and meeting pairs, 97.4 hours of meetings
(389.3 wearer hours), 13,521 messages at the scenario rate. Data hash `a151994a3d30`. The earlier runs are kept
beside it: `ami-2026-11-29-run1-before-fix.json` and `ami-2026-11-29-run2-stuck-fix.json` (see Deviations).

| Policy (scenario rate) | Mid-speech display rate | Seconds per hour on display while anyone spoke | Hold delay P50 / P90 | Shown by end of meeting | Cards per hour |
|---|---|---|---|---|---|
| baseline | 83.1% | 113.3 | 0 s / 0 s | 100% | none |
| caesura-role (annotated roles, upper bound) | 10.0% | 1.9 | 340 s / 1408 s | 68% | 10.0 |
| caesura-role-noisy10 | 9.4% | 2.2 | 324 s / 1361 s | 70% | 11.6 |
| caesura-role-noisy25 | 9.8% | 2.5 | 319 s / 1356 s | 71% | 13.1 |
| caesura-energy (roles stripped) | 9.1% | 2.7 | 311 s / 1310 s | 74% | 14.0 |

1. **Mid-speech display rate.** Baseline 83.1%. `caesura-role` 10.0%, `caesura-energy` 9.1%.
   Expectation was below 5% for role and below 10% for energy. **Role missed its expectation** (10.0%).
   Energy met it by a small margin (9.1%), so the claim "works on energy alone" stays. In absolute terms the
   display carried a message while someone spoke for 113.3 seconds per hour under the baseline and 1.9
   (role) or 2.7 (energy) seconds per hour under CAESURA, about 60 times less exposure for the role path.
   The remaining overlap is the display latency: a card hides 250 ms after speech resumes, and most cards are
   hidden that way (see 5).
2. **Value of role awareness.** The mid-speech *rate* of `caesura-role` minus `caesura-energy` is +0.91
   percentage points, 95% interval +0.53 to +1.28 over meeting and wearer units. The interval excludes zero
   in the wrong direction: role awareness did **not** lower the rate in replay. What it did change is the
   amount of interruption: 10.0 cards per hour instead of 14.0, and 1.9 instead of 2.7 seconds per hour on
   display during speech. The rate is higher only because the denominator (display time) shrinks faster.
   The cost is more waiting: 41% of messages reach a live card under energy, 25% under role. The README states
   it this way. At three times the message rate the same pattern holds (+0.48 points, interval +0.20 to +0.79).
3. **Cost of waiting.** Median wait 340 s and 90th percentile 1408 s for `caesura-role`, because the AMI
   meetings are dense and the budget is 3 cards per 10 minutes. 68% of messages are shown by the end of the
   meeting (by a card or by a mid-meeting summary), 25% by a live card; the rest arrive in the summary after
   the conversation ends. This is the price of the guarantee and it is published as such.
4. **Missed pauses.** `missedLullRate` is 80% for `caesura-role` (57% for energy). The expectation was
   below 50%. **Missed.** Eligible silences (3 s or longer with something waiting): 9,541. About 25 such silences
   occur per wearer hour while the budget allows 18 cards per hour, and the exchange rule skips pauses that
   follow one voice speaking twice. These are intended holds, not an error, but the number is a miss against the
   expectation and stays in the README.
5. **Useful pause rate.** 23% of releases kept their card for 4 s without speech resuming (energy 25%).
   **Low, published as a miss and not tuned.** In dense meetings, a 1.6 s silence is followed by speech within
   4 s about three times out of four. Each such card is hidden within one window, but it did appear.
6. **Robustness to noisy roles.** With 10% flipped and 10% unknown, mid-speech rate 9.4%; with 25% and 25%, 9.8%.
   Both are far below half of the baseline (41.6%). Yes.
7. **Break-through.** 1.34 pips per hour at the scenario rate, 4.10 at three times the rate, never more than one
   per 8 seconds. 84% of pip time overlaps speech, by design: named senders always get through, as a one line pip.
8. **Head motion signal.** Not tested. It stays off and is not claimed.

### Platform answers (details and commands in `docs/PLATFORM_PROBE.md`)

9. `speakerRole` and `direction` in simulator 0.9.5: always `unknown` and `null` (460 of 460 frames in the
   probe run). Role awareness is therefore not observed on the simulator and is labelled as an
   enhancement for glasses. The energy path is the default.
10. Frame size and rate: 3,200 bytes (100 ms, 1,600 samples) at 10.0 events per second.
11. `wss://` to Telegram web DCs from the simulator WebView: open for venus, pluto, aurora, vesta and flora.
    Not verified inside the Even app.
12. `setBackgroundState` in the published SDK 0.0.16: not exported. See `docs/FRICTION.md`.
13. Ring event source in the simulator: cannot be injected. Tap and double tap arrive as source 1, long press as
    source 0.
14. `textContainerUpgrade` latency in the simulator: 2.9 ms on average over 20 writes. The hardware link is
    far slower, so the writer paces at 120 ms.

## Deviations

1. Logged before the first full run. After this file was committed and before any replay result was produced, the engine gained an inbox rule for the IDLE state (a held item may show only after 1.2 s of quiet when no conversation is detected) and a `card-done` control, so that a card can never appear while someone is speaking even before a conversation is recognised. No constant changed. A two-meeting smoke run was made to test the script; its numbers are not used anywhere.
2. **A real engine bug found by the first full run, fixed, and re-run.** Run 1 (kept as
   `ami-2026-11-29-run1-before-fix.json`) gave a mid-speech rate of 29.7% for `caesura-role`, far from the 5%
   expected. The cause was the safeguard that treats a segment longer than 45 s as stuck noise and resets the
   noise floor. Lively four person meetings produce segments longer than 45 s, after which real speech stopped
   registering as voiced and a card was released in the middle of a sentence. Fix: a long segment is treated as
   stuck noise only when its level range is under 3 dB (`STUCK_RANGE_DB`), because speech swings far more than
   a fan does. A test covers three minutes of continuous speech and another covers the stationary case. Because a
   constant level would itself look like a fan, the replay now gives voiced windows a level that varies by 6 dB
   either way. Run 2 (`ami-2026-11-29-run2-stuck-fix.json`): role 9.9%, energy 9.0%.
3. **Replay fidelity, not engine tuning.** The replay queued every message as its own card, while the product
   merges messages from one chat within two minutes into one card (section 6.5 of the design). It now does the
   same, treating the scenario's messages as one dispatch chat. The accounting of "shown by the end of the
   meeting" no longer counts the summary after the last word as during the meeting, and live cards are counted
   separately. Constants were not changed. Run 3 is the run reported above.
4. **A collapse rule changed for a physical reason, after run 3, and everything was re-run.** Run 3
   (`ami-2026-11-29-run3-single-window-collapse.json`) hid a card on the first voiced window: role 10.0%, energy 9.1%.
   Driving the simulator showed that tapping the glasses makes a click the microphone hears, and one window of it
   hid the wearer's own undo screen. The engine now needs two voiced windows in a row to hide a card
   (`COLLAPSE_WINDOWS = 2`, 60 ms, inside the 250 ms budget). This was chosen from that physical observation, not from
   the replay, and it raised the rate by about one point. The final run is the one reported above.
5. No other constant of the engine was changed after this file was committed. The two additions are `STUCK_RANGE_DB`
   (item 2) and `COLLAPSE_WINDOWS` (item 4).

