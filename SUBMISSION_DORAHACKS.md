# SUBMISSION_DORAHACKS

The live BUIDL form could not be read: dorahacks.io answered the automated browser with a human verification page, which was not
bypassed. The fields below follow the organisers' rubric and the usual BUIDL form. Check them against the form before submitting.

| Field | Content |
|---|---|
| Project name | CAESURA |
| Tagline (under 40 words) | CAESURA keeps your Telegram quiet while you talk to someone, using the G2 microphone's own sense of who is speaking, then shows the one message that matters in the pause and sends your reply with a tap. |
| Tracks | 01 Messaging & News (main), 04 AI Assistants & Work (second). Special: Best Telegram integration |
| Live demo | https://caesura-kohl.vercel.app (no login). Desk: /desk. Judges: /judge |
| Source | https://github.com/0xkinno/caesura (MIT, single author) |
| Glasses app | `npx @evenrealities/evenhub-simulator "https://caesura-kohl.vercel.app/g/?demo=1"` and `caesura.ehpk` |
| Video | https://caesura-kohl.vercel.app/caesura-demo.mp4 (2:59). Upload to YouTube for the form if it needs a platform link |
| What it does | Holds Telegram while people talk, shows one message in the pause with a drafted reply, one tap sends it from your own account threaded to the message, with a 4 second undo and a 60 second retract. |
| Problem | Messages light up in your eye while someone is speaking to you. You look away from them or miss the two that mattered. |
| How it uses the sponsor stack | `AudioEvent.speakerRole` and PCM on the G2 microphone decide when anything may enter the eye. Menu, long press, ring source, `isWearing`, Widgets and notify. File and line for each: `docs/SDK_SURFACE.md` |
| Track 04 services | OpenRouter for drafts, a Google Calendar secret address to arm holding during meetings |
| Technologies | TypeScript, Even Hub SDK 0.0.16, GramJS (MTProto in the WebView), React, Vercel, OpenRouter, Groq Whisper |
| Measured | `docs/PROOF.md` and `docs/FACTS.json`, generated, with the misses |
| What existed before the event | Nothing. |
| Honest limits | No glasses were available: speaker labels, Widgets and notify are not observed on hardware. See `docs/EVIDENCE.md` |

## API feature requests (5)

1. Export `setBackgroundState` and `onBackgroundRestore` in the published SDK, or remove them from the documented skill.
2. Let the simulator emit `speakerRole` and `direction`, even scripted, so apps can be tested without hardware.
3. Let the automation API set `eventSource` (ring, left, right).
4. Put an `eventSource` on swipes (`Text_ItemEvent`), so ring-only modes can cover every gesture.
5. Let a plugin declare a quiet, always-dim status container that the OS keeps through the contextual menu.
