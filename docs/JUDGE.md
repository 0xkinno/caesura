# JUDGE

Four doors, none needs glasses. The live site is https://caesura-kohl.vercel.app

1. **15 seconds.** The cover, then `/desk`. The desk loads with the display empty and one button: Play the recorded run.
2. **60 seconds.** On `/desk`, press Play the recorded run. Two generated voices talk (labelled), the real engine runs in your tab,
   the display stays empty, a pause comes, one card appears. Press Tap and watch the 4 second undo and the Sent screen. Or press
   Run it live with your microphone and talk to someone next to you.
3. **3 minutes.** The break buttons on `/desk`: a new message before the tap (send refused, card changes), a prompt injection (draft
   dropped, quick reply used), speech resumes, slow link, dropped speaker labels. Numbers, with the misses, on `/proof`.
4. **10 minutes.** `git clone https://github.com/0xkinno/caesura`, `pnpm i`, then `pnpm proof` regenerates `docs/FACTS.json` from the
   170 meetings with no key, and `pnpm test` runs every test offline.

Own data: on `/judge`, drop a Telegram Desktop JSON export. Only timestamps are read, in the browser, and replayed over a real meeting.
Own account: `/setup` logs in to Telegram in the browser. The network panel shows only Telegram hosts, and the session stays in
browser storage.

Simulator: `npx @evenrealities/evenhub-simulator "https://caesura-kohl.vercel.app/g/?demo=1"`
