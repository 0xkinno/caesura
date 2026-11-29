import { clientIp, getKv, preflight, rateLimit, underDailyCap, type Req, type Res } from './_lib/http.js'

export const config = { runtime: 'nodejs' }

/** s16le mono 16 kHz in a WAV header. */
export function wav(pcm: Buffer): Buffer {
  const h = Buffer.alloc(44)
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12)
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(16000, 24)
  h.writeUInt32LE(32000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([h, pcm])
}

/** Only called when the wearer holds to speak. The audio is not stored; it is forwarded and dropped. */
export default async function handler(req: Req, res: Res) {
  if (preflight(req, res)) return
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' })
  const key = process.env.GROQ_API_KEY
  if (!key) return res.status(503).json({ text: '', reason: 'no-key' })
  const kv = getKv()
  if (!(await rateLimit(kv, `stt:${clientIp(req)}`, 12, 60))) return res.status(429).json({ text: '', reason: 'rate-limited' })
  if (!(await underDailyCap(kv, 'stt', Number(process.env.CAESURA_STT_CAP ?? 1000)))) return res.status(429).json({ text: '', reason: 'daily-cap' })
  const body = req.body
  const pcm = Buffer.isBuffer(body) ? body : body instanceof Uint8Array ? Buffer.from(body) : null
  if (!pcm || pcm.length < 3200 || pcm.length > 16000 * 2 * 9) return res.status(400).json({ error: 'audio must be 0.1 to 9 seconds of 16 kHz s16le' })
  const form = new FormData()
  form.append('file', new Blob([new Uint8Array(wav(pcm))], { type: 'audio/wav' }), 'speech.wav')
  form.append('model', process.env.GROQ_STT_MODEL ?? 'whisper-large-v3-turbo')
  form.append('response_format', 'json')
  form.append('temperature', '0')
  const t0 = Date.now()
  try {
    const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: form, signal: AbortSignal.timeout(9000) })
    if (!r.ok) return res.status(502).json({ text: '', reason: `upstream-${r.status}` })
    const j = (await r.json()) as { text?: string }
    await kv.incr('stat:stt')
    return res.status(200).json({ text: (j.text ?? '').trim(), ms: Date.now() - t0 })
  } catch (e) {
    return res.status(502).json({ text: '', reason: e instanceof Error ? e.name : 'error' })
  }
}
