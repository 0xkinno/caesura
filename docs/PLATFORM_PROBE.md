# PLATFORM_PROBE

Every line below comes from a real run on 2026-11-29. Nothing is assumed from documentation.

Versions: Even Hub SDK 0.0.16, evenhub-simulator 0.9.5 (linux x64, run headless under Xvfb), evenhub-cli 0.2.0,
@evenrealities/pretext 0.1.4. Probe source: `apps/glasses/src/probe.ts`, loaded with `?probe=1`.

How it was run:

```bash
cd apps/glasses && npx vite --host 127.0.0.1 --port 5173 &
xvfb-run -a evenhub-simulator --automation-port 9898 --aid alsa:pulse -g "http://127.0.0.1:5173/?probe=1"
curl http://127.0.0.1:9898/api/console        # the [probe] lines
paplay --device=caesura_mic tone.wav          # a virtual microphone feeds the simulator
```

| # | Question | Result | Evidence |
|---|---|---|---|
| 1 | Does the simulator emit `speakerRole` and `direction`? | No. Always `unknown` and `null` | `roles {"unknown":460}`, `dirs {"null":460}` after 460 frames |
| 2 | Is `setBackgroundState` exported by the published SDK? | No | `typeof setBackgroundState` is `undefined`; the export list has no name containing background, restore or snapshot |
| 3 | Can the WebView open `wss://` to Telegram web DCs? | Yes, in the simulator, for all five hosts | `wss venus open`, `pluto`, `aurora`, `vesta`, `flora` all `open`. Not yet checked inside the Even app |
| 4 | Frame size and rate of `audioEvent.audioPcm` | 3,200 bytes per event (1,600 samples, 100 ms), 10.0 events per second | `sizes {"3200":460}`, `perSec 10.05` |
| 5 | Can automation inject a ring event source? | No | Actions are `up, down, click, double_click, long_press, long_press_release, context_menu`. Tap and double tap arrive with `eventSource 1`, long press with `0` |
| 6 | Does a virtual microphone reach the app? | Yes | peak sample rose from 129 (room tone) to 9145 when a WAV was played into the virtual device |
| 7 | Long press and the contextual menu | `long_press` gives `eventType 9`; `context_menu` gives `FOREGROUND_ENTER_EVENT (4)`; swipes arrive as `textEvent` types 1 and 2 | `[probe] sys type=9 source=0`, `type=4` |
| 8 | Device info in the simulator | `model g2`, `isWearing true`, `batteryLevel 100`, connected | `getDeviceInfo()` output |
| 9 | `textContainerUpgrade` latency | 2.85 ms mean over 20 writes in the simulator | samples `[5,3,6,5,5,1,2,4,2,1,2,0,11,3,1,1,1,1,1,2]` |

What this means for the build:

- The energy path is the default and is what the simulator shows. Role awareness is the glasses enhancement and is
  labelled that way everywhere.
- The background API is implemented against the documented host contract (`window.__getStateSnapshot` and
  `window.__restoreState`) behind one adapter. See `docs/FRICTION.md`.
- The HUD writer paces at 120 ms. The simulator is not a model of the BLE link, so the pacing comes from the sponsor's
  own guidance, not from the 2.85 ms measured here.
- Ring-only mode can be tested in unit tests but not in the simulator.

Still to measure with keys or hardware (recorded in `docs/EVIDENCE.md` when done): one `/api/draft` round trip and its
cost, one `/api/stt` round trip, GramJS login and a threaded send, the `wss://` connection from inside the Even app,
Widget preview and `notify` on a phone.
