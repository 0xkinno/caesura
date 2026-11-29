import type { Controller, ControllerView } from '../controller'
import type { SettingsStore, Settings, ChatSetting } from '../settings'
import type { TelegramHub } from '../telegram/hub'
import type { AccountAdapter, LoginUi } from '../telegram/account'

export interface PhoneContext {
  settings: SettingsStore
  hub: TelegramHub
  controller: Controller
  /** Builds and connects the account adapter. The UI supplies the login prompts. */
  connect(ui: LoginUi): Promise<AccountAdapter>
  disconnect(): Promise<void>
  apiBase: string
}

const CSS = `
.cz{--bg:#fff;--surface:#eee;--text:#232323;--dim:#666;--accent:#fef991;--line:rgba(35,35,35,.12);font:16px/1.45 "FK Grotesk Neue",ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:-.01em;color:var(--text);background:var(--bg);max-width:560px;margin:0 auto;padding:20px 20px 64px}
@media (prefers-color-scheme:dark){.cz{--bg:#111;--surface:#1a1a1a;--text:#fff;--dim:#8a8a8a;--line:rgba(255,255,255,.12)}}
.cz *{box-sizing:border-box}
.cz h1{font-size:34px;line-height:1.1;letter-spacing:-.02em;margin:8px 0 4px;font-weight:700}
.cz h2{font-size:18px;font-weight:600;margin:28px 0 8px;letter-spacing:-.01em}
.cz p,.cz .dim{color:var(--dim);font-size:13px;margin:4px 0}
.cz .row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;background:var(--surface);border-radius:12px;margin:8px 0}
.cz .row label{flex:1}
.cz input[type=text],.cz input[type=tel],.cz input[type=password],.cz input[type=url],.cz input[type=number]{width:100%;font:inherit;color:inherit;background:var(--surface);border:1px solid transparent;border-radius:12px;padding:12px 14px;margin:6px 0}
.cz input:focus-visible,.cz button:focus-visible{outline:2px solid var(--text);outline-offset:2px}
.cz button{font:inherit;font-weight:600;border:0;border-radius:12px;padding:12px 18px;background:var(--text);color:var(--bg);cursor:pointer}
.cz button.alt{background:var(--surface);color:var(--text)}
.cz .pill{display:inline-block;font-size:11px;font-weight:500;letter-spacing:.04em;text-transform:uppercase;background:var(--surface);border-radius:999px;padding:4px 10px;margin-right:6px}
.cz .pill.ok{background:var(--accent);color:#232323}
.cz .chat{display:grid;grid-template-columns:1fr auto;gap:6px 12px;padding:12px 16px;background:var(--surface);border-radius:12px;margin:8px 0}
.cz .chat .t{font-weight:600}
.cz .chat .flags{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:6px 14px;font-size:13px;color:var(--dim)}
.cz .mark{width:28px;height:28px;vertical-align:-6px;margin-right:6px}
.cz pre{font:12px/1.5 ui-monospace,Menlo,monospace;background:var(--surface);border-radius:12px;padding:12px;overflow:auto;max-height:220px;white-space:pre-wrap;color:var(--dim)}
.cz .err{color:#c0392b;font-size:13px}
`

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v
    else e.setAttribute(k, v)
  }
  for (const c of kids) e.append(c)
  return e
}

const MARK = `<svg class="mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M8.5 20L13 4"/><path d="M13 20L17.5 4"/></svg>`

/** The Plugin page: Telegram login, the chats to hold, who gets through, and the switches. Runs in the Even app and in /setup. */
export function mountPhoneUi(root: HTMLElement, ctx: PhoneContext): () => void {
  if (!document.getElementById('cz-css')) {
    const st = el('style', { id: 'cz-css' })
    st.textContent = CSS
    document.head.append(st)
  }
  const host = el('div', { class: 'cz' })
  root.replaceChildren(host)
  let loginKind: 'phone' | 'code' | '2fa' | null = null
  let resolveLogin: ((v: string) => void) | null = null
  let loginError = ''
  let chats: { id: string; title: string; isDirect: boolean }[] = []
  let view: ControllerView | null = null

  const ui: LoginUi = {
    ask: (k) => new Promise<string>((res) => { loginKind = k; resolveLogin = res; render() }),
    error: (e) => { loginError = e.message; render() },
  }

  const s = () => ctx.settings.value
  const setChat = (id: string, patch: Partial<ChatSetting>) => {
    const cur = s().chats.find((c) => c.id === id)
    const base = chats.find((c) => c.id === id)
    const next: ChatSetting = { id, title: base?.title ?? cur?.title ?? id, isDirect: base?.isDirect ?? cur?.isDirect ?? false, selected: false, live: false, awayAllowed: false, alwaysThrough: false, ...cur, ...patch }
    ctx.settings.update({ chats: [...s().chats.filter((c) => c.id !== id), next] })
  }

  function toggle(label: string, hint: string, checked: boolean, on: (v: boolean) => void): HTMLElement {
    const input = el('input', { type: 'checkbox', id: `t-${label}` }) as HTMLInputElement
    input.checked = checked
    input.addEventListener('change', () => on(input.checked))
    return el('div', { class: 'row' }, el('label', { for: `t-${label}` }, label, el('p', {}, hint)), input)
  }

  function render() {
    const st = ctx.hub.state()
    const head = el('div', {})
    head.innerHTML = `<h1>${MARK}CAESURA</h1><p>Your Telegram, held while people talk to you and shown in the pauses.</p>`
    const pills = el('div', { style: 'margin:12px 0' },
      el('span', { class: `pill ${st === 'ready' ? 'ok' : ''}` }, `Telegram ${st}`),
      el('span', { class: 'pill' }, `Mic ${view?.mic ?? '...'}`),
      el('span', { class: 'pill' }, view ? `${view.engine.phase.toLowerCase()}` : 'starting'),
    )
    const body: Node[] = [head, pills]

    // --- connect
    body.push(el('h2', {}, 'Telegram'))
    if (st !== 'ready') {
      if (loginKind) {
        const label = { phone: 'Your phone number, with country code', code: 'The code Telegram sent you', '2fa': 'Your Telegram two step password' }[loginKind]
        const input = el('input', { type: loginKind === 'phone' ? 'tel' : loginKind === 'code' ? 'text' : 'password', autocomplete: loginKind === '2fa' ? 'current-password' : 'one-time-code', inputmode: loginKind === 'code' ? 'numeric' : 'text', 'aria-label': label, placeholder: label }) as HTMLInputElement
        const go = el('button', {}, 'Continue')
        go.addEventListener('click', () => { const v = input.value.trim(); if (!v) return; const r = resolveLogin; loginKind = null; resolveLogin = null; loginError = ''; r?.(v); render() })
        body.push(el('p', {}, label), input, go)
      } else {
        const go = el('button', {}, st === 'connecting' ? 'Connecting...' : 'Connect my Telegram')
        go.addEventListener('click', () => { loginError = ''; void ctx.connect(ui).then(async () => { chats = await ctx.hub.listChats(); render() }).catch((e: Error) => { loginError = e.message; render() }) })
        body.push(go)
      }
      if (loginError) body.push(el('p', { class: 'err' }, loginError))
      body.push(el('p', {}, 'The phone number, code and password go from this app straight to Telegram. They never reach our server. The session is kept only in this app\'s own storage.'))
    } else {
      const out = el('button', { class: 'alt' }, 'Disconnect')
      out.addEventListener('click', () => void ctx.disconnect().then(render))
      body.push(el('p', {}, 'Connected. Replies go out from your own account, threaded to the message.'), out)
    }

    // --- chats
    body.push(el('h2', {}, 'Chats to hold'))
    if (st === 'ready' && !chats.length) void ctx.hub.listChats().then((c) => { chats = c; render() })
    if (!chats.length) body.push(el('p', {}, st === 'ready' ? 'Loading your chats...' : 'Connect Telegram to choose chats. Only the chats you tick are read.'))
    for (const c of chats) {
      const cur = s().chats.find((x) => x.id === c.id)
      const mk = (key: keyof ChatSetting, text: string) => {
        const i = el('input', { type: 'checkbox', id: `c-${c.id}-${key}` }) as HTMLInputElement
        i.checked = !!cur?.[key]
        i.addEventListener('change', () => setChat(c.id, { [key]: i.checked } as Partial<ChatSetting>))
        return el('label', { for: i.id }, i, ' ', text)
      }
      body.push(el('div', { class: 'chat' }, el('span', { class: 't' }, c.title), mk('selected', 'Hold'), el('div', { class: 'flags' }, mk('live', 'Replies break through'), mk('alwaysThrough', 'Always let through'), mk('awayAllowed', 'Away note allowed'))))
    }

    // --- priority
    body.push(el('h2', {}, 'What always gets through'))
    const vip = el('input', { type: 'text', 'aria-label': 'VIP senders', placeholder: 'VIP names or handles, comma separated', value: s().vips.join(', ') }) as HTMLInputElement
    vip.addEventListener('change', () => ctx.settings.update({ vips: vip.value.split(',').map((x) => x.trim()).filter(Boolean) }))
    const words = el('input', { type: 'text', 'aria-label': 'Break-through words', placeholder: 'Words that always get through', value: s().alwaysWords.join(', ') }) as HTMLInputElement
    words.addEventListener('change', () => ctx.settings.update({ alwaysWords: words.value.split(',').map((x) => x.trim()).filter(Boolean) }))
    body.push(vip, words, el('p', {}, 'A named sender or word shows a one line pip while someone speaks. Nothing else does.'))

    // --- behaviour
    body.push(el('h2', {}, 'Behaviour'))
    body.push(
      toggle('Hold while people talk', 'Off shows every message the moment it arrives.', s().holding, (v) => ctx.settings.update({ holding: v })),
      toggle('Ring only while talking', 'Ignore taps on the glasses while a conversation is going. A ring tap always works.', s().ringOnlyWhileTalking, (v) => ctx.settings.update({ ringOnlyWhileTalking: v })),
      toggle('Phone microphone (battery saver)', 'Keeps the pause finder, loses who-is-speaking labels.', s().micSource === 'phone', (v) => ctx.settings.update({ micSource: v ? 'phone' : 'glasses' })),
      toggle('Away note', 'Once per chat per conversation, only in chats you allowed, at most 5 a day.', s().awayNoteEnabled, (v) => ctx.settings.update({ awayNoteEnabled: v })),
      toggle('Show previews on the Dashboard', 'Sender names and 40 characters, only if you turn this on.', s().showPreviewsOnDashboard, (v) => ctx.settings.update({ showPreviewsOnDashboard: v })),
    )
    const cal = el('input', { type: 'url', 'aria-label': 'Calendar secret address', placeholder: 'Google Calendar secret address in iCal format (optional)', value: s().calendarUrl }) as HTMLInputElement
    cal.addEventListener('change', () => ctx.settings.update({ calendarUrl: cal.value.trim() }))
    body.push(cal, el('p', {}, 'During an event, holding starts before anyone speaks and away notes carry the real end time.'))

    // --- real account test
    if (st === 'ready') {
      body.push(el('h2', {}, 'Test on your real account'))
      body.push(el('p', {}, 'Sends one plain message to a chat you choose, from your own account, so you can see the real thing work. You can retract it for everyone straight away.'))
      const sel = el('select', { 'aria-label': 'Chat for the test message', style: 'width:100%;font:inherit;padding:12px;border-radius:12px;margin:6px 0;background:var(--surface);color:inherit;border:1px solid transparent' }) as HTMLSelectElement
      for (const c of chats) sel.append(el('option', { value: c.id }, c.title))
      const txt = el('input', { type: 'text', 'aria-label': 'Test message text', value: 'CAESURA test message, please ignore' }) as HTMLInputElement
      const out = el('p', { role: 'status' }, '')
      const send = el('button', {}, 'Send the test message')
      let lastSent: { chatId: string; id: number } | null = null
      send.addEventListener('click', () => {
        if (!sel.value) { out.textContent = 'Pick a chat first.'; return }
        out.textContent = 'Sending...'
        void ctx.hub.send({ chatId: sel.value, text: txt.value.slice(0, 200), replyTo: 0, randomId: `setup-${Date.now()}` }).then((r) => {
          lastSent = { chatId: sel.value, id: r.id }
          out.textContent = `Sent. Telegram message id ${r.id}, at ${new Date().toLocaleTimeString()}.`
          ctx.controller.log('real-send', `chat ${sel.value}, message ${r.id}`)
          retract.removeAttribute('disabled')
        }).catch((e: Error) => { out.textContent = `Not sent: ${e.message}` })
      })
      const retract = el('button', { class: 'alt', disabled: 'true' }, 'Retract it for everyone')
      retract.addEventListener('click', () => {
        if (!lastSent) return
        const l = lastSent
        void ctx.hub.revoke(l.chatId, [l.id]).then(() => { out.textContent = `Retracted message ${l.id} for everyone.`; ctx.controller.log('real-retract', `message ${l.id}`); retract.setAttribute('disabled', 'true') }).catch((e: Error) => { out.textContent = `Could not retract: ${e.message}` })
      })
      body.push(sel, txt, el('div', { style: 'display:flex;gap:10px;flex-wrap:wrap;margin:8px 0' }, send, retract), out)
    }

    // --- live
    body.push(el('h2', {}, 'Right now'))
    if (view) {
      body.push(el('p', {}, `${view.queue.length} held, phase ${view.engine.phase}, lull threshold ${Math.round(view.engine.lullThresholdMs)} ms.`))
      body.push(el('pre', {}, view.audit.slice(-12).map((a) => `${new Date(a.t).toLocaleTimeString()}  ${a.kind}  ${a.detail}`).join('\n') || 'No activity yet.'))
    }
    host.replaceChildren(...body)
  }

  render()
  const off = ctx.controller.subscribe((v) => { view = v })
  const t = setInterval(render, 2500)
  const offH = ctx.hub.onState(() => render())
  return () => { off(); offH(); clearInterval(t) }
}
