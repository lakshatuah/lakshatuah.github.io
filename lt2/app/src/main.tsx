import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
// Font Inter dimuat SATU kali lewat @font-face di ./index.css (woff2
// @fontsource, self-hosted) — jangan tambah impor @fontsource di sini.
import './index.css'
import { initAnalytics } from './lib/analytics'
import { decideUpdateAction, isBusyFromDom, RELOAD_AT_KEY, UPDATE_CHECK_INTERVAL_MS } from './lib/appUpdate'

/** Error Boundary (M10): satu throw saat render tidak boleh membuat
 *  seluruh aplikasi layar putih tanpa jalan keluar. Fallback memakai gaya
 *  inline agar tetap tampil walau CSS utama gagal dimuat. */
class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean; message: string }> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, message: '' }
  }

  static getDerivedStateFromError(error: unknown) {
    return { hasError: true, message: error instanceof Error ? error.message : 'Terjadi kesalahan.' }
  }

  componentDidCatch(error: unknown) {
    // Hanya dicatat ke console perangkat; tidak ada data pengguna yang dikirim ke mana pun.
    console.error('Laksha error boundary:', error)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#FAF6EF', padding: 16, fontFamily: 'Inter, system-ui, sans-serif' }}>
          <div style={{ maxWidth: 480, width: '100%', background: '#ffffff', border: '1px solid #e7e5e4', borderRadius: 20, padding: 24, textAlign: 'center', boxShadow: '0 12px 30px -20px rgba(15,23,42,0.45)' }}>
            <h1 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: '#1c1917' }}>Terjadi kesalahan</h1>
            <p style={{ margin: '8px 0 0', fontSize: 13, lineHeight: 1.6, color: '#57534e' }}>
              Halaman tidak bisa ditampilkan. Coba muat ulang — data pendaftaran Anda tetap aman di server.
            </p>
            {this.state.message && (
              <p style={{ margin: '8px 0 0', fontSize: 11, lineHeight: 1.5, color: '#a8a29e', wordBreak: 'break-word' }}>{this.state.message}</p>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{ marginTop: 16, background: '#7C1D3E', color: '#ffffff', border: 0, borderRadius: 12, padding: '10px 20px', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}
            >
              Muat ulang halaman
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

initAnalytics()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const hadController = !!navigator.serviceWorker.controller
    // updateViaCache 'none': script SW tidak pernah diambil dari HTTP
    // cache, jadi deploy baru selalu ketahuan saat cek update.
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' }).then((reg) => {
      const check = () => { void reg.update().catch(() => {}) }
      check()
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check()
      })
      window.addEventListener('focus', check)
      window.addEventListener('online', check)
      window.addEventListener('hashchange', check)
      window.setInterval(check, UPDATE_CHECK_INTERVAL_MS)
      // SW menunggu dari versi lama: aktifkan sekarang (skipWaiting).
      if (reg.waiting && navigator.serviceWorker.controller) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' })
      }
      reg.addEventListener('updatefound', () => {
        const worker = reg.installing
        if (!worker) return
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) {
            worker.postMessage({ type: 'SKIP_WAITING' })
          }
        })
      })
      let reloading = false
      const doReload = () => {
        if (reloading) return
        reloading = true
        try { sessionStorage.setItem(RELOAD_AT_KEY, String(Date.now())) } catch { /* abaikan */ }
        window.location.reload()
      }
      const showBanner = () => {
        if (document.getElementById('laksha-sw-update')) return
        const bar = document.createElement('div')
        bar.id = 'laksha-sw-update'
        bar.setAttribute('role', 'alert')
        bar.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(76px + env(safe-area-inset-bottom,0px));z-index:9999;display:flex;gap:10px;align-items:center;justify-content:space-between;background:#5e142e;color:#fff;border-radius:14px;padding:10px 12px;font:600 13px Inter,system-ui,sans-serif;box-shadow:0 16px 34px -16px rgba(0,0,0,.55)'
        const text = document.createElement('span')
        text.textContent = 'Versi baru siap — muat ulang setelah pekerjaan selesai.'
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.textContent = 'Muat ulang'
        btn.style.cssText = 'background:#f2c94c;color:#5e142e;border:0;border-radius:10px;padding:8px 12px;font-weight:800;cursor:pointer;white-space:nowrap'
        btn.onclick = doReload
        bar.append(text, btn)
        document.body.appendChild(bar)
        // Begitu pekerjaan selesai (editor ditutup/generate beres),
        // muat ulang sendiri — user tidak perlu ingat menekan banner.
        const timer = window.setInterval(() => {
          if (!isBusyFromDom(document, window.location.hash)) {
            window.clearInterval(timer)
            doReload()
          }
        }, 5000)
      }
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        let lastReloadAt: number | null = null
        try {
          const raw = sessionStorage.getItem(RELOAD_AT_KEY)
          lastReloadAt = raw ? Number(raw) || null : null
        } catch { /* abaikan */ }
        const action = decideUpdateAction({
          hadController,
          busy: isBusyFromDom(document, window.location.hash),
          lastReloadAt,
          now: Date.now(),
        })
        if (action === 'reload') doReload()
        else if (action === 'banner') showBanner()
      })
    }).catch(() => {})
  })
}
