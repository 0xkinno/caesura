# PROGRESS

## Done
- Phase 0: repository, authorship guard (commit-msg and pre-push hooks, CI check), name scan, copy check, MIT licence.
- Phase 1: platform probe in the simulator (`docs/PLATFORM_PROBE.md`, `docs/FRICTION.md`).
- Phase 2: turn-taking engine, hold queue, priority, reply filter, send binding and flow, property tests, replay on 170 real meetings with every run and deviation kept (`docs/FINDINGS.md`), real audio front end measured.
- Phase 3: glasses app with simulator captures of every state (`docs/sim/`).
- Phase 4: Vercel API (draft, stt, calendar, health, stats, widget, notify) with contract tests, deployed and measured (`docs/results/live.json`).
- Phase 6: site (landing, desk, proof, judge, setup), two logged design passes, quality gate clean at 8 viewports on the live site.
- Phase 7: Widget manifest, layout, fixture and notify endpoint, contract tested.
- Phase 8: break table, front end agreement, fault switches on the desk, SDK surface and friction notes.
- Phase 9: README, PITCH, JUDGE, submission notes.
- 175 tests passing, end to end desk runs passing on the live site.

- Phase 9.2: demo video (2:50) uploaded to YouTube: https://youtu.be/SWjnIotmHdw. Live site recordings, generated narration and voices labelled in the picture.
- Telegram connection observed on the live `/setup` page; a test-send-and-retract tool added for the owner's own login.

## Not done, and why
- A completed Telegram login and a real sent message (Phase 5.1): needs the owner's own phone code, entered by the owner on `/setup`.
- Red team rounds (9.4) and the lane check (0.4, 9.5): the gallery sits behind a human check.
- Widgets and notify on hardware (7.3): no glasses.
- Redis for persistent counters: the Upstash integration has to be added in the Vercel dashboard.
- Lighthouse score: not measured.

## Honest status of the headline numbers
Every number is in `docs/FACTS.json`, generated. Energy-only missed the pre-registered 10% bar by 0.02 points; role-aware did not lower the mid-speech rate versus energy-only; useful pauses are 23% and missed pauses 80%. All published as misses.
