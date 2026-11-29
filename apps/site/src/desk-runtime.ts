import { Controller } from '@glasses/controller'
import { DeskBridge, decodeTo16k } from '@glasses/bridge/desk-bridge'
import { armDemoScript, makeDemo, DEMO_CHAT } from '@glasses/demo'
import type { Role } from '@caesura/core'

export interface Annotation { segments: { role: Role; start: number; end: number }[]; durationSec: number }

/** Tone burst so "speech resumes" is a real signal through the real front end, not a flag. */
export function toneFrame(): Uint8Array {
  const n = 1600, out = new Uint8Array(n * 2), dv = new DataView(out.buffer)
  for (let i = 0; i < n; i++) {
    const t = i / 16000
    dv.setInt16(i * 2, Math.round(9000 * (0.5 * Math.sin(2 * Math.PI * 180 * t) + 0.3 * Math.sin(2 * Math.PI * 360 * t) + 0.2 * Math.sin(2 * Math.PI * 540 * t))), true)
  }
  return out
}

export function createDesk() {
  const bridge = new DeskBridge()
  const { tg, api } = makeDemo()
  const controller = new Controller({ bridge, tg, api, hud: { minGapMs: 120 } })
  let disarm: (() => void) | null = null
  const ready = (async () => {
    await controller.start()
    controller.settings.update({ chats: [{ id: DEMO_CHAT.id, title: DEMO_CHAT.title, selected: true, isDirect: false, live: false, awayAllowed: true, alwaysThrough: false }] })
  })()
  let clip: { samples: Float32Array; ann: Annotation } | null = null
  let playing = false
  return {
    bridge, tg, api, controller, ready,
    get playing() { return playing },
    async playRecorded(sound: boolean, onProgress?: (ms: number) => void) {
      await ready
      if (!clip) {
        const [wav, ann] = await Promise.all([fetch('/demo/conversation.wav').then((r) => r.arrayBuffer()), fetch('/demo/conversation.json').then((r) => r.json() as Promise<Annotation>)])
        clip = { samples: await decodeTo16k(wav), ann }
      }
      disarm?.()
      disarm = armDemoScript(controller, tg)
      let audio: HTMLAudioElement | null = null
      if (sound) { audio = new Audio('/demo/conversation.wav'); void audio.play().catch(() => undefined) }
      playing = true
      const { ann, samples } = clip
      await bridge.playClip(samples, (ms) => ann.segments.find((s) => ms >= s.start * 1000 && ms < s.end * 1000)?.role ?? 'unknown', onProgress)
      playing = false
      audio?.pause()
    },
    stop() { bridge.stopClip(); playing = false },
    pause() { bridge.pauseClip() },
    resume() { bridge.resumeClip() },
    async liveMic() { await ready; return bridge.startLiveMic() },
    ring(kind: 'tap' | 'double' | 'hold-start' | 'hold-end' | 'swipe-up' | 'swipe-down') {
      if (kind === 'swipe-up' || kind === 'swipe-down') bridge.emit({ kind })
      else bridge.emit({ kind, source: 2 })
    },
    speechResumes() { for (let i = 0; i < 5; i++) setTimeout(() => bridge.pushFrame(toneFrame(), 'other'), i * 100) },
  }
}
export type Desk = ReturnType<typeof createDesk>
