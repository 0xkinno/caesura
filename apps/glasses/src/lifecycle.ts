import type { HubEvent } from './bridge/types'

export type LifecycleChange = 'overlay-open' | 'overlay-close' | 'background' | 'resume' | 'exit' | null

/**
 * The contextual menu is a foreground overlay: opening it fires FOREGROUND_ENTER, selecting fires the item
 * event, closing fires FOREGROUND_EXIT. A genuine background trip is an EXIT with no overlay open.
 * Without this split, every menu use would look like the app leaving.
 */
export class Lifecycle {
  overlayOpen = false
  backgrounded = false

  next(e: HubEvent): LifecycleChange {
    if (e.kind === 'sys-exit' || e.kind === 'abnormal-exit') return 'exit'
    if (e.kind === 'fg-enter') {
      if (this.backgrounded) {
        this.backgrounded = false
        return 'resume'
      }
      this.overlayOpen = true
      return 'overlay-open'
    }
    if (e.kind === 'fg-exit') {
      if (this.overlayOpen) {
        this.overlayOpen = false
        return 'overlay-close'
      }
      this.backgrounded = true
      return 'background'
    }
    return null
  }
}
