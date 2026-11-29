import { IDS, type GlassesBridge, type PageSpec } from '../bridge/types'
import { baseContainers } from './layout'
import { PacedWriter } from './writer'
import type { Frame } from './screens'

export interface MenuDecl {
  id: number
  label: string
}

/** Owns the glasses page: creates it once, then only writes text in place. */
export class Hud {
  readonly writer: PacedWriter
  private frame: Frame = { pip: '', card: '', status: '' }
  private created = false
  private menu: MenuDecl[] = []

  constructor(private readonly bridge: GlassesBridge, opts: ConstructorParameters<typeof PacedWriter>[1] = {}) {
    this.writer = new PacedWriter(bridge, opts)
    this.writer.register(IDS.pip, 'pip')
    this.writer.register(IDS.card, 'card')
    this.writer.register(IDS.status, 'status')
  }

  private spec(): PageSpec {
    return { containers: baseContainers().map((c) => ({ ...c, content: c.id === IDS.pip ? this.frame.pip : c.id === IDS.card ? this.frame.card : this.frame.status })), menu: this.menu }
  }

  async start(menu: MenuDecl[]): Promise<boolean> {
    this.menu = menu
    const ok = await this.bridge.createPage(this.spec())
    this.created = ok
    this.writer.reset({ [IDS.pip]: '', [IDS.card]: '', [IDS.status]: '' })
    return ok
  }

  /** Menu labels are not state readouts, but the set of items may change; a rebuild replaces the menu wholesale. */
  async setMenu(menu: MenuDecl[]): Promise<boolean> {
    this.menu = menu
    if (!this.created) return false
    const ok = await this.bridge.rebuildPage(this.spec())
    this.writer.reset({ [IDS.pip]: this.frame.pip, [IDS.card]: this.frame.card, [IDS.status]: this.frame.status })
    return ok
  }

  show(f: Frame) {
    const prev = this.frame
    this.frame = f
    if (f.card !== prev.card) this.writer.set(IDS.card, f.card)
    if (f.pip !== prev.pip) this.writer.set(IDS.pip, f.pip)
    if (f.status !== prev.status) this.writer.set(IDS.status, f.status)
  }

  /** Speech resumed: one write hides the card, then the quiet status follows. */
  collapse(f: Frame) {
    const prev = this.frame
    this.frame = f
    if (f.card !== prev.card) this.writer.front(IDS.card, f.card)
    if (f.pip !== prev.pip) this.writer.set(IDS.pip, f.pip)
    if (f.status !== prev.status) this.writer.set(IDS.status, f.status)
  }

  current(): Frame { return this.frame }
}
