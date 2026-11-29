import { Mark } from './Mark'
import { navigate } from '../App'

const items = [['/#issue', 'Issue'], ['/#how', 'How it works'], ['/proof', 'Proof'], ['/desk', 'Desk'], ['/judge', 'For judges']] as const

export function Nav({ path }: { path: string }) {
  const go = (e: React.MouseEvent, to: string) => {
    if (to.startsWith('/#')) {
      e.preventDefault()
      if (location.pathname !== '/') navigate('/')
      setTimeout(() => document.getElementById(to.slice(2))?.scrollIntoView({ behavior: 'smooth' }), 60)
    } else { e.preventDefault(); navigate(to) }
  }
  return (
    <nav className="nav" aria-label="Main">
      <a className="brand" href="/" onClick={(e) => go(e, '/')}><Mark size={20} />CAESURA</a>
      {items.map(([to, label]) => (
        <a key={to} className="item" href={to} aria-current={path === to ? 'page' : undefined} onClick={(e) => go(e, to)}>{label}</a>
      ))}
      <a className="btn small" href="/desk" onClick={(e) => go(e, '/desk')}>Open the desk</a>
    </nav>
  )
}
