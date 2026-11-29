import type { Role } from '@caesura/core'
import { TestBridge } from './test-bridge'
import type { DeviceState, HubEvent } from './types'

/**
 * The browser fake of the host. It records and mirrors every container write so /desk can draw the same 576 x 288
 * frame the glasses show, accepts ring buttons, and turns a microphone or a clip into 16 kHz frames. The same
 * controller runs on this bridge and on the real one, which is what makes /desk a judge door without glasses.
 */
export class DeskBridge extends TestBridge {
  override readonly kind = 'desk' as unknown as 'test'
  private mic: DeskMic | null = null

  constructor() {
    super()
    try { this.storage = new Map(Object.entries(JSON.parse(localStorage.getItem('caesura.desk') ?? '{}') as Record<string, string>)) } catch { /* private window */ }
  }
  override async setStorage(k: string, v: string) {
    const ok = await super.setStorage(k, v)
    try { localStorage.setItem('caesura.desk', JSON.stringify(Object.fromEntries(this.storage))) } catch { /* ignore */ }
    return ok
  }
  /** The desk does not prompt for the microphone at load: it waits for startLiveMic(). */
  liveMic = false
  override async audioControl(on: boolean, source: 'glasses' | 'phone') {
    if (!on) { this.mic?.stop(); this.audioOn = false; return true }
    if (this.audioDenied) return false
    if (!this.liveMic) { this.audioOn = true; this.audioSource = source; return true }
    try {
      this.mic = this.mic ?? new DeskMic((pcm, role) => this.emit({ kind: 'audio', pcm, role, direction: null, source }))
      await this.mic.startMicrophone()
      this.audioOn = true
      this.audioSource = source
      return true
    } catch {
      return false
    }
  }
  async startLiveMic(): Promise<boolean> {
    this.liveMic = true
    return this.audioControl(true, 'glasses')
  }
  /** Play a decoded clip through the engine in real time, with a role per 100 ms frame. */
  async playClip(samples16k: Float32Array, roleAt: (ms: number) => Role, onProgress?: (ms: number) => void): Promise<void> {
    this.mic = this.mic ?? new DeskMic((pcm, role) => this.emit({ kind: 'audio', pcm, role, direction: null, source: 'glasses' }))
    await this.mic.playSamples(samples16k, roleAt, onProgress)
  }
  stopClip() { this.mic?.stopPlayback() }
  pauseClip() { this.mic?.pausePlayback() }
  resumeClip() { this.mic?.resumePlayback() }
  /** Feed frames at once (the recorded run uses this at its own speed). */
  pushFrame(pcm: Uint8Array, role: Role) { this.emit({ kind: 'audio', pcm, role, direction: null, source: 'glasses' }) }
  setWearing(w: boolean) { this.setDevice({ isWearing: w } as Partial<DeviceState>) }
  press(e: HubEvent) { this.emit(e) }
}

const WORKLET = `
class Down extends AudioWorkletProcessor {
  constructor(){ super(); this.ratio = sampleRate / 16000; this.pos = 0; this.acc = 0; this.n = 0; this.buf = new Int16Array(1600); this.i = 0 }
  process(inputs){
    const ch = inputs[0] && inputs[0][0]; if(!ch) return true
    for (let k = 0; k < ch.length; k++) {
      this.acc += ch[k]; this.n++
      this.pos += 1
      if (this.pos >= this.ratio) {
        this.pos -= this.ratio
        const v = Math.max(-1, Math.min(1, this.acc / this.n)); this.acc = 0; this.n = 0
        this.buf[this.i++] = Math.round(v * 32767)
        if (this.i === 1600) { const out = this.buf.slice(); this.port.postMessage(out.buffer, [out.buffer]); this.i = 0 }
      }
    }
    return true
  }
}
registerProcessor('caesura-down', Down)
`

export class DeskMic {
  private ctx: AudioContext | null = null
  private stream: MediaStream | null = null
  private node: AudioWorkletNode | null = null
  private timer: ReturnType<typeof setInterval> | null = null
  constructor(private readonly onFrame: (pcm: Uint8Array, role: Role) => void) {}

  async startMicrophone() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
    this.ctx = new AudioContext()
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }))
    await this.ctx.audioWorklet.addModule(url)
    const src = this.ctx.createMediaStreamSource(this.stream)
    this.node = new AudioWorkletNode(this.ctx, 'caesura-down')
    this.node.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
      const i16 = new Int16Array(e.data)
      this.onFrame(new Uint8Array(i16.buffer), 'unknown')
    }
    src.connect(this.node)
  }
  stop() {
    this.node?.disconnect()
    this.stream?.getTracks().forEach((t) => t.stop())
    void this.ctx?.close()
    this.node = null; this.stream = null; this.ctx = null
  }

  private cur: { samples: Float32Array; roleAt: (ms: number) => Role; onProgress?: (ms: number) => void; resolve: () => void } | null = null
  private pos = 0

  playSamples(samples: Float32Array, roleAt: (ms: number) => Role, onProgress?: (ms: number) => void): Promise<void> {
    this.stopPlayback()
    return new Promise((resolve) => {
      this.cur = { samples, roleAt, ...(onProgress ? { onProgress } : {}), resolve }
      this.pos = 0
      this.loop()
    })
  }

  /** Real time playback that survives a pause: time is measured from the frame position, not from the start. */
  private loop() {
    const c = this.cur
    if (!c) return
    const t0 = performance.now() - this.pos * 100
    this.timer = setInterval(() => {
      const target = Math.floor((performance.now() - t0) / 100)
      while (this.pos <= target && this.pos * 1600 < c.samples.length) {
        const slice = c.samples.subarray(this.pos * 1600, this.pos * 1600 + 1600)
        const pcm = new Int16Array(1600)
        for (let k = 0; k < slice.length; k++) pcm[k] = Math.round(Math.max(-1, Math.min(1, slice[k] ?? 0)) * 32767)
        this.onFrame(new Uint8Array(pcm.buffer), c.roleAt(this.pos * 100))
        this.pos++
      }
      c.onProgress?.(this.pos * 100)
      if (this.pos * 1600 >= c.samples.length) { const r = c.resolve; this.stopPlayback(); r() }
    }, 50)
  }
  pausePlayback() { if (this.timer) clearInterval(this.timer); this.timer = null }
  resumePlayback() { if (this.cur && !this.timer) this.loop() }
  stopPlayback() { if (this.timer) clearInterval(this.timer); this.timer = null; this.cur = null; this.pos = 0 }
}

/** Decode any audio file to mono 16 kHz floats in the browser. */
export async function decodeTo16k(buf: ArrayBuffer): Promise<Float32Array> {
  const ctx = new AudioContext()
  const decoded = await ctx.decodeAudioData(buf.slice(0))
  await ctx.close()
  const off = new OfflineAudioContext(1, Math.ceil(decoded.duration * 16_000), 16_000)
  const src = off.createBufferSource()
  src.buffer = decoded
  src.connect(off.destination)
  src.start()
  return (await off.startRendering()).getChannelData(0)
}
