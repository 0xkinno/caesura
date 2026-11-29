import { lazy, Suspense, useEffect, useState } from 'react'
import { Nav } from './components/Nav'
import { Backdrop } from './components/Backdrop'
import { Landing } from './pages/Landing'
import { Proof } from './pages/Proof'
import { Judge } from './pages/Judge'

const Desk = lazy(() => import('./pages/Desk'))
const Setup = lazy(() => import('./pages/Setup'))

export function navigate(to: string) {
  history.pushState({}, '', to)
  window.dispatchEvent(new PopStateEvent('popstate'))
  window.scrollTo(0, 0)
}

export function App() {
  const [path, setPath] = useState(location.pathname)
  useEffect(() => {
    const on = () => setPath(location.pathname)
    window.addEventListener('popstate', on)
    return () => window.removeEventListener('popstate', on)
  }, [])
  useEffect(() => {
    document.title = path.startsWith('/desk') ? 'The Desk | CAESURA' : path.startsWith('/proof') ? 'Proof | CAESURA' : path.startsWith('/judge') ? 'For judges | CAESURA' : path.startsWith('/setup') ? 'Setup | CAESURA' : 'CAESURA'
  }, [path])
  const p = path.replace(/\/+$/, '') || '/'
  return (
    <>
      <a href="#main" className="btn small" style={{ position: 'absolute', left: -999 }} onFocus={(e) => (e.currentTarget.style.left = '12px')} onBlur={(e) => (e.currentTarget.style.left = '-999px')}>Skip to content</a>
      <Backdrop />
      <Nav path={p} />
      <main id="main">
        <Suspense fallback={<div className="wrap page"><p className="label">Loading</p></div>}>
          {p === '/' && <Landing />}
          {p === '/proof' && <Proof />}
          {p === '/judge' && <Judge />}
          {p === '/desk' && <Desk />}
          {p === '/setup' && <Setup />}
          {!['/', '/proof', '/judge', '/desk', '/setup'].includes(p) && <div className="wrap page"><h1>Not here.</h1><p><a href="/">Back to the issue</a></p></div>}
        </Suspense>
      </main>
    </>
  )
}
