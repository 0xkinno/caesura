# EVIDENCE

The person in the story, Layla Haddad, is an illustrative scenario, not a real user. Every number in this repository comes from
real data (AMI Meeting Corpus recordings, generated voices that are labelled as generated, real service calls) and is listed below.

## Real runs

| What | Evidence |
|---|---|
| Simulator captures of every state | `docs/sim/` (boot, talking, pip, card, collapse, undo, sent, refusal, summary), taken from the real simulator 0.9.5 with a conversation played into its microphone. Console timeline in `docs/sim/raw/*-console.json` |
| Desk run on the deployed site | `docs/shots/desk-*.png`; `scripts/e2e-desk.ts` passes for the happy path and for the stale message refusal |
| Replay on 170 real meetings | `docs/results/ami-2026-11-29.json` and the three earlier runs |
| Real audio front end | `docs/results/vad-agreement.json` |
| Live draft and speech to text | `docs/results/live.json` |
| Platform probe | `docs/PLATFORM_PROBE.md` |
| Demo video | `apps/site/public/caesura-demo.mp4`, recorded on the live site by `scripts/video/make-video.mts`; generated narration and conversation voices, a scripted Telegram, all labelled in the picture |

## Sources

Stivers et al., PNAS 2009, doi 10.1073/pnas.0903616106. Mark, Gudith and Klocke, CHI 2008, doi 10.1145/1357054.1357072.
Przybylski and Weinstein, 2013, doi 10.1177/0265407512453827. Roberts and David, 2016, doi 10.1016/j.chb.2015.07.058.
AMI Meeting Corpus (Carletta et al., 2005), CC BY 4.0, via the BUT diarization setup (Apache 2.0).

## Observed on the live site (2026-11-29)

- `/setup` on https://caesura-kohl.vercel.app, with the real Telegram app identifiers: pressing Connect opened a WebSocket from the browser to a Telegram web DC (`vesta.web.telegram.org`) and reached the phone number prompt. No other external host was contacted and there were no page errors. A login was not completed, because that needs the owner's own phone code. Screenshot: `docs/shots/setup-live.png`.

## Not yet observed, stated exactly

- **A real Telegram message sent from a real account.** The account adapter (GramJS) is built and contract tested against a fake
  client, and the glasses controller is tested against a scripted Telegram. The connection to Telegram is observed (above). A completed login and a sent message are not, because they need the owner's own phone code. No message ids are listed here for that reason.
- **The away note on a real account.** Built, tested, and shown on the audit log in tests. No real message id yet.
- **Widgets and notify on glasses or in a phone Widget preview.** Built and contract tested. No glasses or Even app were available.
  Label: built and contract-tested, not observed on glasses.
- **Speaker labels (`speakerRole`).** The simulator always reports `unknown`. Role awareness is verified only in replay with
  annotated labels, and is labelled as an enhancement for glasses.
- **`wss://` to Telegram from inside the Even app.** Open from the simulator's WebView for all five hosts; not checked in the app.
- **Persistent counters.** The deployment has no Redis attached yet, so `/api/stats` reports `backend: memory` and resets per instance.
