# PROGRESS

## Done
- Phase 0: repository, authorship guard (commit-msg hook, CI workflow), name scan, MIT licence, TASK.md.
- Phase 1: platform probe run in the simulator (`docs/PLATFORM_PROBE.md`, `docs/FRICTION.md`).
- Phase 2: turn-taking engine, hold queue, priority, reply filter, send binding and flow, 8 property tests at 1,000 runs each,
  AMI replay over 170 real meetings (97.4 h) with three earlier runs kept and every deviation logged (`docs/FINDINGS.md`),
  real audio front end measured on six generated conversations.
- Phase 3: glasses app (bridge layer, measured HUD, paced writer, controller, GramJS account adapter with contract tests,
  phone setup UI, desk bridge, background adapter) and simulator captures of boot, talking, pip, pause card, collapse,
  undo, sent, refusal, after (`docs/sim/`).

## In progress / next
- Phase 4: Vercel functions (draft, stt, calendar, health, stats), rate limits, contract tests. Needs the keys in the request list.
- Phase 5: first real loop with two Telegram accounts. Needs Telegram api_id and api_hash and test accounts.
- Phase 6: site (landing, /desk, /proof, /judge, /setup), two logged design passes.
- Phase 7: Widgets and notify. Phase 8: proof table and fault switch. Phase 9: README, video, pitch, red team.

## Honest status of the headline numbers
Every number is in `docs/FACTS.json`, generated. Energy-only missed the pre-registered 10% bar by 0.02 points; role-aware did not
lower the mid-speech rate versus energy-only; usefulness of pauses is 23% and missed pauses 80%. All published as misses.
