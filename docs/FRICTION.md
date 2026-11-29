# FRICTION

Flaws found in the platform while building. Each has a reproduction. None of this is in the README headline.

1. **`setBackgroundState` and `onBackgroundRestore` are documented but not in the published SDK.**
   The `background-state` skill in the official plugin documents `import { setBackgroundState, onBackgroundRestore }
   from '@evenrealities/even_hub_sdk'`. SDK 0.0.16 from npm does not export them.
   Reproduce: `node -e "import('@evenrealities/even_hub_sdk').then(m => console.log(Object.keys(m).filter(k => /background|restore|snapshot/i.test(k))))"` prints `[]`.
   Workaround: `apps/glasses/src/background.ts` implements the host contract described in the skill
   (`window.__getStateSnapshot()` returning a JSON string, `window.__restoreState(snapshot)`), behind one adapter.

2. **The SDK reference in the official plugin documents SDK 0.0.12, the published SDK is 0.0.16.**
   The `.d.ts` is the only complete description of `AudioEvent.speakerRole`, `AudioEvent.direction`, long press events
   (`LONG_PRESS_EVENT` 9, `LONG_PRESS_RELEASE_EVENT` 10), `menuObject` and `textColor`. The reference skill lists none of them.

3. **The simulator cannot exercise the newest audio fields.** `speakerRole` is always `unknown` and `direction` always
   `null`, so the headline sponsor primitive can only be verified on glasses.

4. **Ring-only input cannot be tested in the simulator.** The automation API has no way to set `eventSource`; tap and
   double tap are hardcoded to source 1 and long press arrives with source 0.

5. **Swipes carry no source.** `Text_ItemEvent` has no `eventSource`, so a swipe cannot be attributed to the ring or a
   temple. Ring-only mode can filter taps, double taps and long presses, not swipes.

6. **Opening the contextual menu looks like leaving the app.** The overlay fires `FOREGROUND_ENTER_EVENT` then
   `FOREGROUND_EXIT_EVENT`. Treating the exit as "app backgrounded" would post a Widget snapshot and drop state every
   time the wearer opens the menu. `apps/glasses/src/lifecycle.ts` separates the two.

7. **The AMI Corpus annotation archive returns HTTP 403** from its own host ("Server unable to read htaccess file").
   Reproduce: `curl -I https://groups.inf.ed.ac.uk/ami/AMICorpusAnnotations/ami_public_manual_1.6.2.zip`.
   Workaround: the speaker-turn references derived from the same annotations by the open diarization setup
   (`data/ami/ATTRIBUTION.md`).
