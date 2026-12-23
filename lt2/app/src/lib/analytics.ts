/**
 * Analitik funnel Laksha via PostHog (2026-12-23).
 *
 * Hemat & aman privasi anak:
 * - TANPA autocapture, TANPA session replay, TANPA person profile.
 * - Hanya event manual funnel di bawah; tidak ada isi form, nama anak,
 *   nomor WA, atau data pribadi apa pun yang dikirim.
 * - distinct_id anonim acak per perangkat (localStorage), bukan identitas.
 * - Kirim langsung ke endpoint capture PostHog (tanpa SDK berat).
 * Project token phc_ adalah token publik snippet, bukan rahasia.
 */
const POSTHOG_KEY = 'phc_mrUuqNoMgHYK7eB2cSgUixNc5nPqn476M3bEHna9QRKQ'
const POSTHOG_HOST = 'https://us.i.posthog.com'
const ID_KEY = 'laksha-anon-id'

function anonId(): string {
  try {
    let id = localStorage.getItem(ID_KEY)
    if (!id) {
      id = typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `anon-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
      localStorage.setItem(ID_KEY, id)
    }
    return id
  } catch {
    return 'anon-tanpa-storage'
  }
}

/** utm_* dari URL (sebelum hash maupun di dalam hash) untuk tanda poster/DM. */
function utmProps(): Record<string, string> {
  const out: Record<string, string> = {}
  try {
    const sources = [window.location.search, window.location.hash.split('?')[1] ?? '']
    for (const src of sources) {
      const params = new URLSearchParams(src)
      for (const key of ['utm_source', 'utm_medium', 'utm_campaign']) {
        const value = params.get(key)
        if (value && !out[key]) out[key] = value.slice(0, 80)
      }
    }
  } catch { /* abaikan */ }
  return out
}

export function track(event: string, props: Record<string, string | number> = {}): void {
  try {
    if (typeof window === 'undefined' || !navigator.onLine) return
    const body = JSON.stringify({
      api_key: POSTHOG_KEY,
      event,
      distinct_id: anonId(),
      properties: {
        ...utmProps(),
        ...props,
        $lib: 'laksha-web',
        // Jangan buat person profile untuk pengunjung anonim.
        $process_person_profile: false,
      },
      timestamp: new Date().toISOString(),
    })
    // sendBeacon tahan pindah halaman; fallback fetch keepalive.
    const url = `${POSTHOG_HOST}/i/v0/e/`
    if (navigator.sendBeacon?.(url, new Blob([body], { type: 'application/json' }))) return
    void fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {})
  } catch { /* analitik tidak boleh mengganggu aplikasi */ }
}

const TAB_MAP: Record<string, string> = {
  beranda: 'beranda',
  daftar: 'daftar',
  status: 'status',
}

let lastPage = ''
/** page_view per tab publik; halaman publik lain masuk tab "lainnya". */
export function trackPageView(): void {
  try {
    const match = window.location.hash.match(/#\/public\/([a-z-]+)/)
    if (!match) return
    const halaman = match[1]
    if (halaman === lastPage) return
    lastPage = halaman
    track('page_view', { tab: TAB_MAP[halaman] ?? 'lainnya', halaman })
  } catch { /* abaikan */ }
}

let started = false
export function initAnalytics(): void {
  if (started || typeof window === 'undefined') return
  started = true
  trackPageView()
  window.addEventListener('hashchange', trackPageView)
}
