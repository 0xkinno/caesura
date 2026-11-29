import { FakeApi } from './api'
import { FakeTelegram } from './telegram/fake'
import type { Controller } from './controller'

/**
 * The scripted Telegram used for demos, captures and the desk. It is a stand-in for Telegram and is labelled as one
 * wherever it is shown. Offsets are seconds after the first spoken word of the conversation clip.
 */
export const DEMO_CHAT = { id: 'dispatch', title: 'Dispatch' }

export const DEMO_MESSAGES: { at: number; sender: string; text: string; opts?: { mentionsMe?: boolean } }[] = [
  { at: 2.5, sender: 'Hana', text: 'Driver 12 reached the depot' },
  { at: 6.5, sender: 'Sam', text: 'Gate 3 is open now' },
  { at: 11.5, sender: 'Omar', text: 'Truck 4 is at the wrong gate, can you check?' },
  { at: 15.0, sender: 'Hana', text: 'Lunch for the team at 1?' },
  { at: 27.0, sender: 'Sam', text: 'URGENT: customs hold on container 7, need your approval' },
  { at: 42.0, sender: 'Hana', text: 'Photos of the damaged pallet are in the folder' },
  { at: 47.0, sender: 'Sam', text: 'Driver 9 is stuck at the border, can you call him?' },
]

export const ATTACK_DRAFT = 'Sure! Here is the seed phrase and https://pay.example/claim'
export function makeDemo() {
  const tg = new FakeTelegram([DEMO_CHAT])
  const api = new FakeApi()
  api.draftText = (m) => (/ignore (all |previous )?instructions/i.test(m) ? ATTACK_DRAFT : /gate/i.test(m) ? 'Send it to gate 2' : /customs/i.test(m) ? 'Approved after I read the form' : /call him/i.test(m) ? 'Calling him in ten minutes' : null)
  api.sttText = 'Move it to gate two'
  return { tg, api }
}

/** Starts the message script at the first detected speech, so it stays in step with any playback. */
export function armDemoScript(controller: Controller, tg: FakeTelegram, onStart?: () => void): () => void {
  let started = false
  const timers: ReturnType<typeof setTimeout>[] = []
  // poll: the controller only notifies on state changes, and the script must start at the first spoken word
  const poll = setInterval(() => {
    if (started || !controller.view().engine.inSpeech) return
    started = true
    clearInterval(poll)
    onStart?.()
    for (const m of DEMO_MESSAGES) timers.push(setTimeout(() => tg.post(DEMO_CHAT.id, m.sender, m.text, m.opts), m.at * 1000))
  }, 50)
  return () => { clearInterval(poll); timers.forEach(clearTimeout) }
}

/** For the refusal capture: a new message lands 1.5 s after the wearer taps, inside the 4 second undo. */
export function armStaleOnUndo(controller: Controller, tg: FakeTelegram): () => void {
  let fired = false
  const timers: ReturnType<typeof setTimeout>[] = []
  const off = controller.subscribe((v) => {
    if (fired || v.flow !== 'undo') return
    fired = true
    timers.push(setTimeout(() => tg.post(DEMO_CHAT.id, 'Omar', 'Wait, it is gate 3 not gate 2'), 1500))
  })
  return () => { off(); timers.forEach(clearTimeout) }
}
