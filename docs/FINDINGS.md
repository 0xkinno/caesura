# FINDINGS: questions fixed before the data was looked at

This file was committed before `scripts/ami-replay.ts` was first run. Answers are appended below the line
`## Answers` after the run; the questions and decision rules above it are never edited afterwards.
Constants of the engine are those in `packages/core/src/lull/constants.ts` at the commit that precedes this
file. If any constant changes after the first run, the change and the reason are logged under `## Deviations`.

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

(appended after the run)

## Deviations

1. Logged before the first full run. After this file was committed and before any replay result was produced, the engine gained an inbox rule for the IDLE state (a held item may show only after 1.2 s of quiet when no conversation is detected) and a `card-done` control, so that a card can never appear while someone is speaking even before a conversation is recognised. No constant changed. A two-meeting smoke run was made to test the script; its numbers are not used anywhere.
