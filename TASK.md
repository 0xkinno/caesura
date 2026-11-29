# TASK.md

Tick each task the moment it is done.

### Phase 0. Setup and safety (before any feature)
- [x] 0.1 Create repo `caesura` under `0xkinno`, MIT licence, pnpm workspace, TypeScript strict (local repo created; remote pending)
- [x] 0.2 `git config user.name 0xkinno`, `user.email <from Kinnoski>`; install the commit-msg hook (20.2) and the GitHub workflow (20.3); verify with a dry commit that a trailer is rejected
- [x] 0.3 `.gitignore`: `reference/`, `.env*`, `node_modules`, `dist`, `data/ami/raw`
- [ ] 0.4 Clone all repos in 8.1 into `reference/`; write `reference/ABSORB.md` and `reference/LANE_MAP.md` (open the DoraHacks BUIDL gallery in Playwright; record every entry's lane; R5) (clones done; LANE_MAP not possible: the gallery sits behind a human check)
- [x] 0.5 Read every doc in 8.2 and 8.3; write `reference/JUDGE_TASTE.md` (R9) from the organiser's rules ("one thing on screen and a few words", "read and write judged first", "design for a glance") and Even's design guidelines; score this plan against each rule
- [x] 0.6 Fill `reference/BEAT.md` (Section 4); name collision check in `reference/NAME_CHECK.md`
- [x] 0.7 Deploy an empty Vercel project at its final URL with `/api/health`; add the reachability script

### Phase 1. Platform probe (G5)
- [x] 1.1 Scaffold `apps/glasses` from `evenhub-templates/minimal`; SDK 0.0.16; simulator 0.9.5 runs it
- [x] 1.2 `probe.ts` (Section 9); run in the simulator; record speakerRole, direction, frame size/rate, long press, eventSource, background API presence
- [x] 1.3 WSS to Telegram from the simulator WebView and (if Kinnoski can scan a QR) from the Even app; decide account path vs bot fallback; write `docs/PLATFORM_PROBE.md` and `docs/FINDINGS.md`
- [x] 1.4 One real `/api/draft` and `/api/stt` call; record latency and cost

### Phase 2. The engine (packages/core)
- [x] 2.1 `lull/constants.ts`, `lull/engine.ts`, `frameToWins`
- [x] 2.2 Unit tests for VAD, segments, roles, gaps, threshold, phase machine
- [x] 2.3 fast-check properties 1 to 6 (10.3), 1,000+ runs each
- [x] 2.4 `hold/` queue, merge, break-through, budget; `priority.ts` with explained parts
- [x] 2.5 `reply/` options, model-output filter, binding digest, `checkSend`; tests incl. obedient attacker
- [x] 2.6 AMI fetch script; pre-register questions in `docs/FINDINGS.md`; commit; then `ami-replay.ts`; `facts.ts` writes `docs/FACTS.json`

### Phase 3. The glasses app
- [x] 3.1 Bridge adapter (real + DeskBridge), PacedWriter, 3-container page, pretext measurement
- [x] 3.2 Audio: `audioControl(true, Glasses)`, PCM to engine, mic source setting (glasses / phone battery saver)
- [x] 3.3 Screens for every state in 6.1; gestures in 6.2 incl. long press and contextual menu; ring-only mode via `eventSource`
- [x] 3.4 Telegram adapter (account or bot per probe), session in SDK storage, chat picker, edited/deleted events, read receipts only on view
- [x] 3.5 Write path: drafts, undo, send with replyTo, unknown state, retract, spoken reply via `/api/stt`
- [x] 3.6 Away note (opt-in), calendar arming (`/api/calendar`), `isWearing`, background adapter
- [x] 3.7 Simulator captures of every state to `docs/sim/`

### Phase 4. Vercel API
- [x] 4.1 `/api/draft`, `/api/stt`, `/api/calendar`, `/api/health` (measured probes, timestamps), `/api/stats` (persistent counters since launch, R7)
- [x] 4.2 Rate limits per IP and per binding; spend cap on drafts; kill switch env
- [x] 4.3 Contract tests for each function

### Phase 5. First complete loop, end to end (submittable checkpoint)
- [ ] 5.1 Real run: two Telegram accounts (Kinnoski's own), a test group, a recorded two-voice conversation played into the simulator mic; held, released, replied, retracted; message ids in `docs/EVIDENCE.md` (api_id and api_hash are set and the connection is observed; a completed login needs the owner's own phone code on /setup; see docs/EVIDENCE.md)
- [x] 5.2 Deploy glasses bundle to `/g/` and site to `/`; `evenhub pack`; attach `.ehpk` to a GitHub release
- [x] 5.3 Minimal README with live links (replaced in Phase 9)

### Phase 6. Site and desk (UI)
- [x] 6.1 `docs/DESIGN.md` (Section 13); fonts self-hosted; tokens in CSS variables
- [x] 6.2 Landing sections 1 to 8 with hero SVG and motion
- [x] 6.3 `/desk` with HUD mirror, engine timeline, queue, audit, health; recorded run + live mic
- [x] 6.4 `/proof` reading FACTS.json (charts per the dataviz rules), `/judge`, `/setup`, own-export replay (R8)
- [x] 6.5 Design pass 1 from captures (`docs/design-changes-1.md`); fix
- [x] 6.6 Design pass 2 from captures (`docs/design-changes-2.md`); fix
- [x] 6.7 All quality gates 16.2, 16.4, 16.5 pass at all viewports

### Phase 7. Widgets and notify
- [x] 7.1 `public/widget/manifest.json`, `layout.json`, `fixture.json`, icon from the official assets; `/api/widget`, `/api/notify` per contract; contract tests (ack idempotency, head not removed, no-store, bad input)
- [x] 7.2 Snapshot on FOREGROUND_EXIT/SYSTEM_EXIT with opt-in previews; binding code flow
- [ ] 7.3 If hardware available: Widget preview on phone, installed Private build, observe POST with SN and receivedIds; record exactly what was observed. If not: label "built and contract-tested, not observed on glasses" (no hardware: labelled built and contract-tested, not observed on glasses)

### Phase 8. Proof and break campaign
- [x] 8.1 Every row of Section 11 has a passing test or a published miss
- [x] 8.2 VAD agreement run on real or generated audio; publish misses
- [x] 8.3 Fault switch documented and wired to `/desk` buttons
- [x] 8.4 `docs/PROOF.md`, `docs/SDK_SURFACE.md`, `docs/FRICTION.md` complete

### Phase 9. Presentation
- [x] 9.1 README per Section 14 from FACTS.json; 2x2 shots; mermaid diagrams render on GitHub
- [x] 9.2 Video per Section 15; upload (Kinnoski uploads to YouTube if needed) (recorded on the live site, 2:58: apps/site/public/caesura-demo.mp4; upload to YouTube is the owner's)
- [x] 9.3 `PITCH.md`, `SUBMISSION_DORAHACKS.md` (live form fields), feature requests (5)
- [ ] 9.4 Red team rounds until clean (16.10) (red team: pending)
- [ ] 9.5 Lane check round two (V5 22.8) on the gallery; if a direct rival appears, lead the judge door with what only CAESURA proves
- [ ] 9.6 Final checklist (V5 Part 21) all ticked; tag `v1.0.0-headsup`; freeze the deployment

