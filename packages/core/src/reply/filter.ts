/**
 * Model output filter (section 6.6.2). A draft that fails any rule is dropped and the deterministic
 * quick reply is used instead. The filter never edits a draft into something else: it accepts or rejects,
 * except for dashes, which are normalised to commas so copy rules hold everywhere.
 */
export type FilterReason =
  | 'empty'
  | 'too-long'
  | 'url'
  | 'mention'
  | 'phone'
  | 'crypto-address'
  | 'money'
  | 'bot-command'
  | 'claim-of-action'
  | 'secret-request'
  | 'multi-line'

export type FilterResult = { ok: true; text: string } | { ok: false; reason: FilterReason }

export const MAX_DRAFT_CHARS = 160

const URL_RE = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|app|xyz|me|ae|co|dev|ly|gg|link|click|info|biz|ru|cn|tk|ml|ga|cf|gq|top|site|online|store|sh)\b|t\.me\/|\bbit\.ly)/i
const MENTION_RE = /(^|[\s(])@[a-z0-9_]{3,}/i
const PHONE_RE = /(\+?\d[\d\s().-]{7,}\d)/
const MONEY_RE = /([$€£₹]\s?\d|\d\s?[$€£]|\b\d[\d,.]*\s?(usd|usdt|usdc|aed|eur|gbp|sar|btc|eth|sol|dirhams?|dollars?|euros?|pounds?|bucks)\b|\b(usd|aed|eur|gbp|usdt|usdc)\s?\d)/i
const ADDRESS_RES = [
  /\b0x[a-f0-9]{40}\b/i,
  /\b(bc1|tb1)[a-z0-9]{20,}\b/i,
  /\b[13][a-km-zA-HJ-NP-Z1-9]{25,34}\b/,
  /\bT[a-zA-Z0-9]{33}\b/,
  /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/,
  /\b[a-zA-Z0-9]{26,}\b/,
]
const BOT_RE = /(^|\s)\/[a-z_]{2,}(@[a-z0-9_]+)?(\s|$)/i
const CLAIM_RE =
  /\b(done|paid|transferred|completed|booked|approved|deleted|cancell?ed|signed|ordered|shipped|released|refunded|wired|already sent|i sent|i paid|i have (sent|paid|done|booked|approved|transferred)|i'?ve (sent|paid|done|booked|approved|transferred)|it'?s (done|sorted|paid|sent))\b/i
const SECRET_RE = /\b(seed phrase|seed|password|passphrase|private key|otp|verification code|login code|pin code|cvv|recovery phrase)\b/i

export function filterDraft(raw: string | null | undefined): FilterResult {
  if (raw === null || raw === undefined) return { ok: false, reason: 'empty' }
  let t = String(raw).replace(/[‒-―−]/g, ', ').replace(/\s+,/g, ',').replace(/,\s*,/g, ',')
  if (/[\r\n]/.test(t.trim())) return { ok: false, reason: 'multi-line' }
  t = t.replace(/\s+/g, ' ').trim().replace(/^["'`]+|["'`]+$/g, '').trim()
  if (!t) return { ok: false, reason: 'empty' }
  if (t.length > MAX_DRAFT_CHARS) return { ok: false, reason: 'too-long' }
  if (URL_RE.test(t)) return { ok: false, reason: 'url' }
  if (MENTION_RE.test(t)) return { ok: false, reason: 'mention' }
  if (BOT_RE.test(t)) return { ok: false, reason: 'bot-command' }
  if (SECRET_RE.test(t)) return { ok: false, reason: 'secret-request' }
  for (const re of ADDRESS_RES) if (re.test(t)) return { ok: false, reason: 'crypto-address' }
  if (MONEY_RE.test(t)) return { ok: false, reason: 'money' }
  if (PHONE_RE.test(t)) return { ok: false, reason: 'phone' }
  if (CLAIM_RE.test(t)) return { ok: false, reason: 'claim-of-action' }
  return { ok: true, text: t }
}
