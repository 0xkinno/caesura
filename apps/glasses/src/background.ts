/**
 * Background migration. The official background-state skill documents setBackgroundState and onBackgroundRestore,
 * but SDK 0.0.16 does not export them (docs/FRICTION.md item 1). The host contract underneath is documented, so this
 * adapter implements it directly: the host calls window.__getStateSnapshot() before leaving the foreground and
 * window.__restoreState(snapshot) in the headless copy. If a later SDK exports the helpers, they are used instead.
 */
type Exporter = () => unknown
type Restorer = (saved: Record<string, unknown>) => void

const exporters = new Map<string, Exporter>()
const restorers = new Map<string, Restorer>()
let installed = false

export function installHostContract(target: Record<string, unknown> = globalThis as unknown as Record<string, unknown>) {
  if (installed && target === (globalThis as unknown)) return
  installed = true
  target.__getStateSnapshot = () => {
    const out: Record<string, unknown> = {}
    for (const [k, fn] of exporters) {
      try { out[k] = JSON.parse(JSON.stringify(fn())) } catch { /* a bad exporter never blocks the rest */ }
    }
    return JSON.stringify(out)
  }
  target.__restoreState = (snapshot: unknown) => {
    let data: Record<string, unknown> = {}
    try { data = typeof snapshot === 'string' ? (JSON.parse(snapshot) as Record<string, unknown>) : ((snapshot ?? {}) as Record<string, unknown>) } catch { data = {} }
    for (const [k, fn] of restorers) {
      const v = data[k]
      if (v && typeof v === 'object') { try { fn(v as Record<string, unknown>) } catch { /* ignore */ } }
    }
  }
}

export function registerBackgroundState(key: string, exportFn: Exporter, restoreFn: Restorer, target?: Record<string, unknown>) {
  exporters.set(key, exportFn)
  restorers.set(key, restoreFn)
  installHostContract(target)
}

/** Test helper: forget everything. */
export function resetBackgroundState() {
  exporters.clear()
  restorers.clear()
  installed = false
}
