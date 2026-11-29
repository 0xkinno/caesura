/** Upstash Redis over REST, with an in-memory stand-in for tests and for a deploy that has no Redis yet. */
export interface Kv {
  incr(key: string, ttlSec?: number): Promise<number>
  get(key: string): Promise<string | null>
  set(key: string, value: string, ttlSec?: number): Promise<void>
  del(key: string): Promise<void>
  sadd(key: string, member: string, ttlSec?: number): Promise<void>
  smembers(key: string): Promise<string[]>
  srem(key: string, member: string): Promise<void>
  readonly kind: 'redis' | 'memory'
}

export class MemoryKv implements Kv {
  readonly kind = 'memory' as const
  private m = new Map<string, { v: string; exp: number | null }>()
  private s = new Map<string, Set<string>>()
  constructor(private now: () => number = () => Date.now()) {}
  private live(k: string) {
    const e = this.m.get(k)
    if (e && e.exp !== null && e.exp <= this.now()) { this.m.delete(k); return undefined }
    return e
  }
  async incr(k: string, ttl?: number) {
    const e = this.live(k)
    const n = Number(e?.v ?? 0) + 1
    this.m.set(k, { v: String(n), exp: e ? e.exp : ttl ? this.now() + ttl * 1000 : null })
    return n
  }
  async get(k: string) { return this.live(k)?.v ?? null }
  async set(k: string, v: string, ttl?: number) { this.m.set(k, { v, exp: ttl ? this.now() + ttl * 1000 : null }) }
  async del(k: string) { this.m.delete(k); this.s.delete(k) }
  async sadd(k: string, member: string) { (this.s.get(k) ?? this.s.set(k, new Set()).get(k)!).add(member) }
  async smembers(k: string) { return [...(this.s.get(k) ?? [])] }
  async srem(k: string, member: string) { this.s.get(k)?.delete(member) }
}

/** Every key is namespaced, so CAESURA can share a Redis database with other projects without touching their keys. */
export const KEY_PREFIX = 'caesura:'

export class RedisKv implements Kv {
  readonly kind = 'redis' as const
  constructor(private url: string, private token: string) {}
  private async cmd(...raw: (string | number)[]): Promise<unknown> {
    const args = raw.map((a, i) => (i === 1 && typeof a === 'string' ? KEY_PREFIX + a : a))
    const r = await fetch(this.url, { method: 'POST', headers: { authorization: `Bearer ${this.token}`, 'content-type': 'application/json' }, body: JSON.stringify(args) })
    if (!r.ok) throw new Error(`redis ${r.status}`)
    return ((await r.json()) as { result: unknown }).result
  }
  async incr(k: string, ttl?: number) {
    const n = Number(await this.cmd('INCR', k))
    if (ttl && n === 1) await this.cmd('EXPIRE', k, ttl)
    return n
  }
  async get(k: string) { return ((await this.cmd('GET', k)) as string | null) ?? null }
  async set(k: string, v: string, ttl?: number) { await (ttl ? this.cmd('SET', k, v, 'EX', ttl) : this.cmd('SET', k, v)) }
  async del(k: string) { await this.cmd('DEL', k) }
  async sadd(k: string, m: string, ttl?: number) { await this.cmd('SADD', k, m); if (ttl) await this.cmd('EXPIRE', k, ttl) }
  async smembers(k: string) { return ((await this.cmd('SMEMBERS', k)) as string[]) ?? [] }
  async srem(k: string, m: string) { await this.cmd('SREM', k, m) }
}

let shared: Kv | null = null
export function getKv(env: Record<string, string | undefined> = process.env): Kv {
  if (shared) return shared
  const url = env.UPSTASH_REDIS_REST_URL ?? env.KV_REST_API_URL
  const token = env.UPSTASH_REDIS_REST_TOKEN ?? env.KV_REST_API_TOKEN
  shared = url && token ? new RedisKv(url, token) : new MemoryKv()
  return shared
}
export function setKvForTests(k: Kv | null) { shared = k }
