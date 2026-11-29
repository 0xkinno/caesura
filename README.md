<p align="center"><img src="docs/brand/mark.svg" width="72" alt="CAESURA mark: two slanted strokes"></p>

<h1 align="center">CAESURA</h1>

<p align="center">
  <a href="https://caesura-kohl.vercel.app"><img src="https://img.shields.io/badge/Live-caesura-33F59A?style=flat-square" alt="Live"></a>
  <img src="https://img.shields.io/badge/Even_Hub_SDK-0.0.16-15171C?style=flat-square" alt="Even Hub SDK 0.0.16">
  <img src="https://img.shields.io/badge/license-MIT-15171C?style=flat-square" alt="MIT">
</p>

<p align="center"><b>Read and write your Telegram at a glance and hands-free, in the pauses of the conversation you are actually having.</b></p>

CAESURA is an app for Even G2 glasses that answers one question no phone can: **is this a good moment to show you something?**

It keeps your Telegram quiet while someone is talking to you, using the glasses microphone's own sense of who is speaking. When the
conversation pauses it shows the one message that matters, with a reply already written, and one tap on the ring sends it from your
own account. The person across the table never sees you look away.

| | |
|---|---|
| Live | https://caesura-kohl.vercel.app (no login) |
| Desk (no glasses needed) | https://caesura-kohl.vercel.app/desk |
| For judges | https://caesura-kohl.vercel.app/judge, 60 second walk |
| Glasses app | `npx @evenrealities/evenhub-simulator "https://caesura-kohl.vercel.app/g/?demo=1"` and [`caesura.ehpk`](https://caesura-kohl.vercel.app/caesura.ehpk) |
| Video | [2:59, narrated, recorded on the live site](https://caesura-kohl.vercel.app/caesura-demo.mp4) (generated voices and a scripted Telegram, labelled in the picture) |
| Tracks | 01 Messaging & News (main), 04 AI Assistants & Work, Best Telegram integration |
| Measured | 83% of display time overlapping speech when messages show on arrival, 11% with CAESURA, on 97.4 hours of real meetings. 1 tap to reply. 178 tests. Misses published below |

<table>
<tr><td width="50%"><img src="docs/shots/readme-landing.png" alt="CAESURA landing page" width="100%"></td><td width="50%"><img src="docs/shots/readme-desk.png" alt="The desk: glasses display, engine timeline, held queue" width="100%"></td></tr>
<tr><td align="center">The landing page</td><td align="center">The desk: the decision, visible</td></tr>
<tr><td width="50%"><img src="docs/shots/readme-happy-07-sent.png" alt="Glasses frame: sent from her own account, a minute to retract" width="100%"></td><td width="50%"><img src="docs/shots/readme-happy-08-after-summary.png" alt="Glasses frame: after the conversation, a summary of what was held" width="100%"></td></tr>
<tr><td align="center">Glasses: sent from her own account</td><td align="center">Glasses: after the conversation</td></tr>
</table>

The top row is the product pages. The bottom row is real captures from the Even Hub simulator with a conversation played into its microphone. The voices are generated.

## At a glance

- **The idea.** A message should arrive in the breath of a conversation, not in the middle of a sentence. A *caesura* is that breath: the pause in a line of verse, the `//` mark in a score.
- **The instrument.** Since SDK 0.0.14 the G2 microphone stream carries who is speaking (`self`, `other`, `unknown`). CAESURA uses that, plus loudness, to find real pauses without transcribing a word of anyone.
- **The proof.** 97.4 hours of real meetings, a property-tested engine, a send that cannot go out against a chat that changed, and every miss published next to every win.

## The problem

It is 11:40 on a Tuesday. Layla Haddad runs operations at a thirty person logistics company in Dubai and she is across a table from a
supplier who is explaining next month's pallet rates. Her dispatch group on Telegram has sent twenty three messages in forty minutes.
Two need her. The rest are lunch, photos and a driver who has arrived. On most glasses each one lights up in her eye the moment it
lands, while the supplier is mid sentence, and the supplier sees her eyes drift.

| What is true | Source |
|---|---|
| In ten languages the gap between one speaker stopping and the next starting is about 200 ms, so a silence of a second or more is a real pause | [Stivers et al., PNAS 2009](https://www.pnas.org/doi/10.1073/pnas.0903616106) |
| People interrupted at work finish as fast but pay in stress, frustration and effort | [Mark, Gudith and Klocke, CHI 2008](https://dl.acm.org/doi/10.1145/1357054.1357072) |
| A phone merely present lowers closeness and the quality of a face to face conversation | [Przybylski and Weinstein, 2013](https://journals.sagepub.com/doi/10.1177/0265407512453827) |
| Being phubbed by a partner lowers satisfaction with the relationship | [Roberts and David, 2016](https://doi.org/10.1016/j.chb.2015.07.058) |

### Why only a face-worn display can solve it

| | A phone | Glasses with CAESURA |
|---|---|---|
| Knows someone is talking to you | No | Yes: the microphone sits at your face and labels who is speaking |
| Can hold a message for the right second | Only by silencing everything | Yes: it holds, then releases one card in the pause |
| Cost of a wrong guess | A buzz in your pocket | Text in your eye, in front of the person you are listening to |
| Reply | Look down, unlock, type | One tap on the ring, or a short phrase |

## What CAESURA does

1. **Holds** messages from the chats you choose while people talk. The display shows only a dim line, `//  3 held`. Nothing is marked read.
2. **Shows one card in the pause**: who, which chat, the message and a reply already written. If anyone speaks again, the card is hidden within two audio windows (60 ms) and waits for the next pause.
3. **One tap sends.** The reply goes from your own Telegram account, threaded to the message. A 4 second local undo, then a 60 second real retract (delete for everyone).
4. **Always lets through** the senders and words you name, as a one line pip, never a card. Pips are rate limited to one every 8 seconds.
5. **Catches you up** when the conversation ends (8 seconds of silence): "While you talked: 23 messages, 2 need you", best first.

Reply options are three at most: a short draft written for someone mid-conversation (OpenRouter), a quick reply chosen by message type, and "In a meeting, back to you at 12:30" from your calendar. The last two need no model, so a card always has a reply. Long press records a short spoken reply (speech to text, at most 8 seconds, shown and confirmed with a tap).

## How it works

```mermaid
flowchart LR
  subgraph Face["On your face"]
    G2["Even G2<br/>4-mic array, 576x288 display"]
    R1["R1 ring"]
  end
  subgraph Phone["Your phone, Even app WebView"]
    ENG["Turn-taking engine<br/>who is speaking, never what"]
    HOLD["Hold queue<br/>priority, break-through"]
    TG["Telegram client<br/>your own account"]
    HUD["Glasses renderer"]
  end
  subgraph Cloud["Vercel"]
    DR["/api/draft<br/>OpenRouter"]
    STT["/api/stt<br/>Groq Whisper"]
    CAL["/api/calendar"]
    WN["/api/widget + /api/notify"]
  end
  TGS[("Telegram")]
  G2 -- "PCM + speakerRole + direction" --> ENG
  ENG -- "TALKING / PAUSE / AFTER" --> HOLD
  TGS <-- "MTProto over WSS" --> TG
  TG --> HOLD
  HOLD --> HUD --> G2
  R1 -- "tap, swipe, hold" --> HUD
  HUD -- "send, bound to what you saw" --> TG
  HOLD -. "one message + 3 lines, at card time" .-> DR
  HUD -. "held speech only" .-> STT
  HOLD -. "counts on exit" .-> WN
```

**The turn-taking engine** is a pure function, `step(state, window)`, with no clock and no I/O, so the same code runs on the glasses, in the desk, in tests, in the property tests and in the replay on real meetings. In plain terms:

1. Audio is cut into 30 ms windows. Only loudness, zero-crossing rate and the host's speaker label survive; the samples are dropped.
2. A slow noise-floor follower decides what counts as voiced. Three voiced windows open a speech segment, 200 ms of silence closes it.
3. A conversation is two or more segments and three seconds of speech within thirty seconds (or a calendar event, or "hold everything").
4. A pause opens when silence reaches 2.5 times the 75th percentile of this conversation's turn gaps, clamped to 1.2 to 2.4 s, **and** the last turn completed an exchange, **and** the budget allows (one card per pause, three per ten minutes). With unknown speaker labels the exchange rule is skipped and 300 ms is added.

The glasses frame, three containers, every string measured with the firmware font model:

```
+--------------------------------------------------------------+  pip      one line, break-through only
| ! Sam (VIP): customs hold on container 7                     |
| Omar / Dispatch x5                                           |  card     8 lines at most
| Truck 4 is at the wrong gate, can you check?                 |
| > Send it to gate 2                                          |
| reply 1/3  draft                                             |
|                                                              |
| tap send   swipe next reply   hold speak                     |
| //  1 held                                                   |  status   the dimmest level
+--------------------------------------------------------------+
```

### The moment

```mermaid
sequenceDiagram
  autonumber
  participant S as Supplier (speaking)
  participant G as G2 mic array
  participant E as Engine
  participant T as Telegram
  participant H as HUD
  participant L as Layla
  T->>E: Dispatch: "Truck 4 is at the wrong gate" (held)
  S->>G: speaking (role: other)
  G->>E: frames, role=other
  Note over H: display shows only "// 1 held"
  L->>G: answers (role: self)
  G->>E: frames, role=self
  Note over E: silence after an exchange = pause
  E->>H: release one card
  H->>L: Dispatch: Truck 4 wrong gate. Reply: "Send it to gate 2"
  L->>H: tap (ring)
  Note over H: 4 s undo
  H->>T: sendMessage, replyTo, digest checked
  T-->>H: sent, id
  S->>G: speaking again
  E->>H: hide the card
```

## Design decisions, and what we rejected

| Decision | Why | Rejected |
|---|---|---|
| Decide the *moment*, not the volume | Muting loses the two messages that matter and has to be remembered | Do-not-disturb schedules |
| Listen to who, never what | No transcript of other people ever exists, so there is nothing to leak | On-device transcription of the room |
| Run Telegram inside the WebView (MTProto over WSS) | No message server exists to breach or subpoena | A bot relay on our server |
| Bind every send to a digest of the chat state on screen | A new message, an edit or a delete after the card refuses the send and re-renders it | Send whatever is on screen |
| Two voiced windows (60 ms) before hiding a card | Tapping the glasses makes a click the microphone hears; one window of it must not hide your own screen | Hide on the first window |
| Read receipts only for a card you saw for over a second | A held message must stay honestly unread | Mark read on arrival |
| One card per pause, three per ten minutes | An interruption budget keeps the display calm in a busy room | Show everything that is waiting |
| Publish the misses | A claim you cannot break is not a claim | Report only the best run |

## Even Hub specifically

Every API with file and line, generated from the source: [`docs/SDK_SURFACE.md`](docs/SDK_SURFACE.md). Newest features used: `speakerRole` and `direction` (0.0.14), long press (0.0.14), the contextual menu (0.0.14), per container brightness (0.0.14), page validation, Widgets and `notify` (App 2.5.0). The package builds with the official CLI (`caesura.ehpk`).

Not used, so not claimed: head motion (the simulator has no IMU), images, location. `setBackgroundState` is documented but not exported by the published SDK, so the host contract is implemented directly. Every platform flaw found has a reproduction in [`docs/FRICTION.md`](docs/FRICTION.md).

## Telegram specifically

Your own account, in the WebView, over MTProto: messages go from Telegram to your phone and never through a server of ours. Replies are threaded to the message. A held message is not marked read; a read receipt goes out only for a card you actually saw. Updates from chats you did not select are dropped before they are read. The reply can be retracted for everyone within 60 seconds (the recipient may already have a push notification). An optional away note answers a chat that waited too long: opt in per chat, once per chat per conversation, five a day, always on the audit log.

## Safety model

| Guarantee | Mechanism | Code | Test |
|---|---|---|---|
| Nothing held appears while someone speaks (except a named sender or word, as a pip) | Release only inside a pause; hide in two windows | `packages/core/src/lull/engine.ts` | property tests 1 and 2, 1,000 runs each |
| A reply is never sent against a chat that changed | sha256 digest of the view, rechecked at send | `packages/core/src/reply/binding.ts`, `flow.ts` | rows 1, 2, 11 |
| An unknown send outcome is never retried | `Unknown: check Telegram`, no automatic retry | `flow.ts` | row 3, on the real adapter |
| A model cannot put a link, mention, number, address, amount or claim in a draft | Filter on the phone and on the server | `reply/filter.ts`, `api/draft.ts` | rows 4 and 5 |
| No recording, no transcript of others | Windows keep loudness, crossing rate and a label | `lull/frames.ts` | `engine.test.ts` |
| Read receipts only for what you saw | Dwell timer, then `markRead` up to that id | `controller.ts` | controller tests |
| Glasses off means nothing rendered, queue kept | `isWearing` | `controller.ts` | row 8 |
| No microphone means a labelled timer mode | Cards every 10 minutes, said on screen | `controller.ts` | row 7 |

## Measured

97.4 hours of real meetings (AMI Meeting Corpus, 170 meetings), each participant in turn as the wearer, 13,521 simulated messages at the scenario rate. The method, the questions fixed before the data was looked at, and every deviation: [`docs/FINDINGS.md`](docs/FINDINGS.md). Numbers: [`docs/FACTS.json`](docs/FACTS.json).

| Policy | Share of display time overlapping speech | Seconds per hour |
|---|---|---|
| Show on arrival | 83.1% | 113.3 |
| CAESURA, speaker labels | 11.0% | 2.2 |
| CAESURA, 10% noisy labels | 10.4% | |
| CAESURA, 25% noisy labels | 10.8% | |
| CAESURA, loudness only | 10.0% | 3.0 |

That is about 53 times less time with a message in your eye while someone speaks.

**Misses, published.** Loudness alone came in at 10.02%, just over our own 10% bar, so we do not claim it passes. Speaker labels did **not** lower the rate (+1.0 points); they cut the number of cards from 14.0 to 10.0 per hour. Only 23% of released cards kept the screen for a full four seconds. 80% of silences over three seconds with something waiting got no card, by design of the budget. Median wait is 339 seconds, 90th percentile 1,405, in dense meetings. The real audio front end on six generated conversations: precision 1.00, recall 0.89, median onset 44 ms.

The first full run exposed a real bug (continuous speech treated as a stuck noise floor); we fixed it and kept the evidence. Three earlier runs sit in `docs/results/`.

### What the data says to build next

Only 23% of pauses last the four seconds a full card wants, and that is mostly the nature of dense meetings: given a silence that has
reached 3 s, just 25% last four more, and waiting longer halves the chances (`docs/FINDINGS.md`, follow-up analysis). A higher
threshold cannot fix it, so the next version changes the card, not the threshold: a glance card (sender and six words, readable in
about a second and a half) for a short pause, growing to the full card when the silence has already run long.

## Break it yourself

On the [desk](https://caesura-kohl.vercel.app/desk): press **Play the recorded run**, then **Tap** when the card appears. Then try a new message before the tap, a prompt injection, speech resuming, a slow link, dropped speaker labels. The twelve conditions and where each is tested: [`docs/PROOF.md`](docs/PROOF.md). To check the Telegram claim yourself, log in at [`/setup`](https://caesura-kohl.vercel.app/setup) and watch the network panel: only Telegram hosts carry your messages.

## Status board

| Part | Status |
|---|---|
| Turn-taking, hold, send binding, undo, retract | Live and tested (178 tests, property tests at 1,000 runs) |
| Drafts (OpenRouter, Llama 3.3 70B), speech to text (Groq Whisper) | Live: measured round trips in `docs/results/live.json` |
| Telegram account adapter | Built and contract tested against a fake client. On the live site it connects to Telegram and reaches the phone prompt; a completed login needs your own code (see `docs/EVIDENCE.md`) |
| Telegram in the demo and desk | Scripted stand-in, labelled as such |
| Speaker labels | Replay only: the simulator always reports `unknown` |
| Widgets and `notify` | Built and contract tested, not observed on glasses |
| Persistent counters | Wired to Redis, namespaced `caesura:`; in-memory fallback until attached |

## Repository map

```
packages/core    pure TypeScript: lull engine, hold queue, priority, reply binding and flow, filter, replay
apps/glasses     the Even Hub plugin: bridge (real and desk), HUD, controller, Telegram adapter, phone UI
apps/site        landing, /desk, /proof, /judge, /setup (React, Framer Motion)
api              Vercel functions: draft, stt, calendar, health, stats, widget, notify
scripts          replay, facts, proof, probes, captures, quality gates
docs             FINDINGS, PROOF, EVIDENCE, SDK_SURFACE, PLATFORM_PROBE, FRICTION, DESIGN, results
data/ami         170 meeting speaker-turn files with attribution
```

## Run it

```bash
git clone https://github.com/0xkinno/caesura && cd caesura
pnpm install
pnpm test        # 178 tests, offline
pnpm proof       # regenerates docs/FACTS.json and docs/PROOF.md from the 170 meetings, no key needed
pnpm build:all   # site at / and the glasses app at /g/
```

Environment variables (Vercel): `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `GROQ_API_KEY`, `GROQ_STT_MODEL`, `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (or `KV_REST_API_URL` and `KV_REST_API_TOKEN`), `CAESURA_BINDING_SECRET`, `PUBLIC_ORIGIN`. Build time: `VITE_TG_API_ID`, `VITE_TG_API_HASH` (from my.telegram.org, "API development tools"; they identify the app to Telegram, as in every Telegram client, and grant no account access).

## Judging criteria map

| Criterion | Weight | Where to look |
|---|---|---|
| Usefulness on G2: "Solves a real everyday moment, works at a glance and hands-free" | 30% | The cover, the moment above, `/desk` |
| Read and write: "Acting is fast: a short phrase, one tap or the ring, with smart defaults or AI drafts instead of long dictation" | 25% | One tap from card to send, drafts, hold to speak, 4 s undo, 60 s retract |
| Technical execution | 20% | `packages/core`, `docs/PROOF.md`, `docs/SDK_SURFACE.md` |
| UX for display and voice: "Clear on a 576 x 288 monochrome display, natural by voice" | 15% | `docs/sim/`, the frame above, `docs/DESIGN.md` |
| Business potential and safety | 10% | Safety model above, `docs/FINDINGS.md` |

## Docs

[TASK.md](TASK.md), [PROGRESS.md](PROGRESS.md), [MILESTONES.md](MILESTONES.md), [docs/PROOF.md](docs/PROOF.md), [docs/EVIDENCE.md](docs/EVIDENCE.md), [docs/FACTS.json](docs/FACTS.json), [docs/SDK_SURFACE.md](docs/SDK_SURFACE.md), [docs/PLATFORM_PROBE.md](docs/PLATFORM_PROBE.md), [docs/FRICTION.md](docs/FRICTION.md), [docs/FINDINGS.md](docs/FINDINGS.md), [docs/DESIGN.md](docs/DESIGN.md), [docs/JUDGE.md](docs/JUDGE.md), [PITCH.md](PITCH.md).

## Built during Heads Up

What existed before the event: nothing. Five API feature requests are in [SUBMISSION_DORAHACKS.md](SUBMISSION_DORAHACKS.md).

Credits and licences. Code: MIT. Fonts: Gambetta and Satoshi (Indian Type Foundry, Fontshare licence), Departure Mono (SIL Open Font Licence 1.1). Meeting data: AMI Meeting Corpus (CC BY 4.0) via the BUT Speech@FIT diarization setup (Apache 2.0). Demo voices: Piper (generated). Even Hub SDK, simulator and CLI by Even Realities.
