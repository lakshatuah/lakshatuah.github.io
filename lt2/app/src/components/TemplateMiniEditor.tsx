import { useEffect, useRef, useState } from 'react'
import { Loader2, Lock, LockOpen, Maximize2, Minimize2 } from 'lucide-react'
import {
  activateWaitingSw, cleanFontOverrides, craftExpectedOrigin, fontOverrideSadarLayers, craftFontsPayload, craftIframeUrl, isCraftMessageFrom, warmCraftEditorCache,
  type CraftParticipant, type CraftTokenMap,
} from '../lib/craftEngine'
import { ensureCraftWarm } from '../lib/craftWarm'
import { APP_VERSION } from '../lib/appUpdate'
import { uid } from '../lib/utils'

export interface TemplateEditorPayload {
  bytes: ArrayBuffer
  participant?: CraftParticipant
  tokenMap?: CraftTokenMap | null
  fontOverrides?: Record<string, string>
  fontOverrideIntent?: Record<string, unknown>
  psdCacheable?: boolean
}

/**
 * Mini editor Craft di Template Owner (2026-12-17): menggantikan gambar
 * pratinjau statis untuk SEMUA jenis template (proto maupun
 * master/custom). Editor langsung terbuka di kartu (mini), tombol
 * Full screen membesarkannya layar penuh TANPA memuat ulang iframe
 * (wadah yang sama jadi fixed inset-0), Simpan ke Laksha di editor
 * mengirim PSD hasil edit ke onSavePsd untuk dipasang ke template.
 *
 * TERGEMBOK secara default (2026-12-18): overlay gembok menutup kanvas
 * sehingga sentuhan tidak sengaja saat scroll halaman tidak menggeser/
 * mengedit desain. Ketuk "Buka gembok" untuk mengedit; tombol gembok di
 * bar atas mengunci lagi. Ganti jenis/desain/data pratinjau (loadKey
 * berubah) mengunci ulang.
 */
export function TemplateMiniEditor({ title, loadKey, loadPsd, onSavePsd, openSignal = 0 }: {
  title: string
  loadKey: string
  loadPsd: () => Promise<TemplateEditorPayload>
  onSavePsd: (psdBytes: ArrayBuffer) => Promise<void>
  /** Naik = buka gembok + fullscreen (tombol Edit di kartu desain). */
  openSignal?: number
}) {
  const [full, setFull] = useState(false)
  const [locked, setLocked] = useState(true)
  const [phase, setPhase] = useState<'loading' | 'ready' | 'saving' | 'error'>('loading')
  const [error, setError] = useState<string | null>(null)
  const [fontWarning, setFontWarning] = useState<string[]>([])
  const [diag, setDiag] = useState<{ temaFont: string; temaPsdFont: string; bridgeVersion?: string } | null>(null)
  const [diagTimeout, setDiagTimeout] = useState(false)
  const [iframeKey, setIframeKey] = useState(0)
  const [editorStuck, setEditorStuck] = useState(false)
  const [reloadingEditor, setReloadingEditor] = useState(false)
  const freshReloadRef = useRef(0)
  const iframeReloadedRef = useRef(false)
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const requestIdRef = useRef('')
  const payloadRef = useRef<TemplateEditorPayload | null>(null)
  const childReadyRef = useRef(false)
  const loadSentRef = useRef(false)
  const latestRef = useRef({ loadPsd, onSavePsd, title })
  const lockedRef = useRef(true)
  const fullRef = useRef(false)
  lockedRef.current = locked
  fullRef.current = full
  latestRef.current = { loadPsd, onSavePsd, title }

  const sendLoad = () => {
    const payload = payloadRef.current
    const target = iframeRef.current?.contentWindow
    const origin = craftExpectedOrigin()
    if (!payload || !target || !origin || loadSentRef.current) return
    loadSentRef.current = true
    const bytesCopy = payload.bytes.slice(0)
    void craftFontsPayload().then((fonts) => target.postMessage({
      type: 'laksha:load', requestId: requestIdRef.current, mode: 'edit',
      psdName: `${latestRef.current.title.replace(/[^a-z0-9]+/gi, '-')}.psd`,
      psdBytes: bytesCopy,
      ...(payload.participant ? { participant: payload.participant } : {}),
      tokenMap: payload.tokenMap ?? null,
      fontOverrides: cleanFontOverrides(payload.fontOverrides),
      fontOverrideSadar: fontOverrideSadarLayers(payload.fontOverrides, payload.fontOverrideIntent),
      psdCacheable: !!payload.psdCacheable,
      fonts,
    }, origin, [bytesCopy]))
  }
  const sendLoadRef = useRef(sendLoad)
  sendLoadRef.current = sendLoad

  // Muat ulang editor yang BENAR-BENAR mengganti editor lama: hangatkan
  // cache exact editor versi ini + aktifkan SW menunggu DULU, baru
  // remount iframe URL berversi yang sama (tanpa parameter fresh yang
  // dulu diabaikan cache ignoreSearch sehingga editor lama tampil lagi).
  const reloadEditor = async () => {
    if (reloadingEditor) return
    setReloadingEditor(true)
    try {
      await Promise.race([
        (async () => { await warmCraftEditorCache(); await activateWaitingSw() })(),
        new Promise((r) => setTimeout(r, 8000)),
      ])
    } finally {
      freshReloadRef.current = 0
      childReadyRef.current = false
      loadSentRef.current = false
      setEditorStuck(false)
      setDiag(null)
      setDiagTimeout(false)
      setPhase('loading')
      setIframeKey((k) => k + 1)
      setReloadingEditor(false)
    }
  }
  const reloadEditorRef = useRef(reloadEditor)
  reloadEditorRef.current = reloadEditor

  // Panaskan editor layar-penuh + font di latar: cache SW/HTTP yang
  // sama membuat iframe mini ini (dan Edit berikutnya) tidak lagi
  // menunggu unduhan font/editor.
  useEffect(() => { ensureCraftWarm() }, [])

  // Fullscreen mini editor harus menutupi navbar + tombol melayang app:
  // editor tinggal di dalam <main> yang punya konteks tumpuk sendiri
  // (animasi halaman), jadi z-index di dalam main tidak pernah menang
  // atas navbar sibling sesudah main (screenshot user 2026-12-24: panel
  // editor tertimpa navbar). Kelas di body menaikkan main + menyembunyi-
  // kan navbar selama fullscreen, tanpa memindah node iframe (memindah
  // iframe memuat ulang dokumen editor).
  useEffect(() => {
    document.body?.classList?.toggle('laksha-editor-full', full)
    return () => document.body?.classList?.remove('laksha-editor-full')
  }, [full])

  useEffect(() => {
    let cancelled = false
    requestIdRef.current = uid('tplcraft')
    payloadRef.current = null
    loadSentRef.current = false
    setLocked(true)
    setPhase('loading')
    setError(null)
    setFontWarning([])
    setDiag(null)
    setDiagTimeout(false)
    void latestRef.current.loadPsd().then((payload) => {
      if (cancelled) return
      payloadRef.current = payload
      if (childReadyRef.current) sendLoadRef.current()
    }).catch((err: unknown) => {
      if (cancelled) return
      setError(err instanceof Error ? err.message : 'Desain template gagal dimuat ke mini editor.')
      setPhase('error')
    })
    return () => { cancelled = true }
  }, [loadKey])

  const openSignalRef = useRef(openSignal)
  useEffect(() => {
    if (openSignal === openSignalRef.current) return
    openSignalRef.current = openSignal
    setLocked(false)
    setFull(true)
  }, [openSignal])

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!isCraftMessageFrom(event, iframeRef.current?.contentWindow)) return
      const data = event.data as { type?: string; requestId?: string; psdBytes?: ArrayBuffer; message?: string; fonts?: string[]; temaFont?: string; temaPsdFont?: string; bridgeVersion?: string }
      if (data.type === 'laksha:ready') {
        if (data.bridgeVersion !== APP_VERSION && !iframeReloadedRef.current) {
          iframeReloadedRef.current = true
          const boleh = lockedRef.current && !fullRef.current
            ? true
            : window.confirm('Editor versi lama terdeteksi. Muat ulang editor sekarang? Edit yang belum disimpan bisa hilang.')
          if (boleh) {
            childReadyRef.current = false
            loadSentRef.current = false
            setDiag(null)
            setIframeKey((k) => k + 1)
            return
          }
        }
        childReadyRef.current = true
        sendLoadRef.current()
        return
      }
      if (data.requestId !== requestIdRef.current) return
      if (data.type === 'laksha:loaded') { setPhase('ready'); setError(null) }
      // Font desain belum ada/belum termuat: peringatkan terang-terangan,
      // jangan biarkan tampilan pengganti disangka desain asli.
      if (data.type === 'laksha:fontWarning' && Array.isArray(data.fonts)) {
        setFontWarning(data.fonts.filter((f) => typeof f === 'string' && f))
      }
      if (data.type === 'laksha:diag') { setDiag({ temaFont: data.temaFont ?? '', temaPsdFont: data.temaPsdFont ?? '', bridgeVersion: data.bridgeVersion }); setDiagTimeout(false) }
      if (data.type === 'laksha:close') setFull(false)
      if (data.type === 'laksha:error') {
        setError(data.message || 'Mini editor mengalami kesalahan.')
        setPhase((p) => (p === 'saving' ? 'ready' : p))
      }
      if (data.type === 'laksha:save' && data.psdBytes?.byteLength) {
        setPhase('saving')
        void latestRef.current.onSavePsd(data.psdBytes)
          .then(() => { setPhase('ready'); setError(null) })
          .catch((err: unknown) => {
            setPhase('ready')
            setError(err instanceof Error ? err.message : 'Gagal menyimpan hasil edit ke template.')
          })
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  // BONGKAR (2026-12-24): diag ditarik parent LANGSUNG same-origin
  // (contentWindow.__lakshaBridge), bukan menunggu postMessage yang di
  // HP user tidak pernah tiba (iframe/bridge lama dari cache SW saat
  // jaringan lambat). Heal paksa + diag tiap detik sampai tema benar.
  useEffect(() => {
    if (phase !== 'ready') return
    let ticks = 0
    const iv = window.setInterval(() => {
      ticks += 1
      try {
        const api = (iframeRef.current?.contentWindow as unknown as {
          __lakshaBridge?: { version: string; heal: () => { temaFont: string; temaPsdFont: string; bridgeVersion: string } }
        } | null)?.__lakshaBridge
        if (api && api.version === APP_VERSION) {
          const d = api.heal()
          setDiag({ temaFont: d.temaFont, temaPsdFont: d.temaPsdFont, bridgeVersion: d.bridgeVersion })
          setDiagTimeout(false)
          setEditorStuck(false)
          return
        }
      } catch { /* iframe belum siap / beda origin sesaat */ }
      // API langsung tidak ada = bridge lama/tidak nyambung. Muat ulang
      // iframe sekali dengan URL segar; masih gagal = pesan + tombol.
      if (ticks === 6 && freshReloadRef.current < 1) {
        freshReloadRef.current += 1
        void reloadEditorRef.current()
      } else if (ticks >= 16) {
        setEditorStuck(true)
        setDiagTimeout(true)
      }
    }, 1000)
    return () => window.clearInterval(iv)
  }, [phase, iframeKey])

  useEffect(() => {
    if (phase !== 'ready' || diag) return
    const ping = () => {
      const target = iframeRef.current?.contentWindow
      const origin = craftExpectedOrigin()
      if (target && origin) target.postMessage({ type: 'laksha:ping', requestId: requestIdRef.current }, origin)
    }
    ping()
    const t1 = window.setTimeout(() => setDiagTimeout(true), 4000)
    const iv = window.setInterval(ping, 3000)
    return () => { window.clearTimeout(t1); window.clearInterval(iv) }
  }, [phase, diag, iframeKey])

  return (
    <div data-laksha-busy={!locked || full ? '1' : undefined} className={full
      ? 'fixed inset-0 z-[90] flex h-dvh flex-col bg-white'
      : 'relative overflow-hidden rounded-lg border border-slate-200'}>
      <div className="flex items-center gap-2 bg-white px-2 py-1.5">
        <span className="min-w-0 flex-1 truncate text-[11px] font-bold text-slate-600">
          Mini editor — {title}
        </span>
        {(phase === 'loading' || phase === 'saving') && (
          <span className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">
            <Loader2 size={13} className="animate-spin" />
            {phase === 'saving' ? 'Menyimpan…' : 'Menyiapkan…'}
          </span>
        )}
        <button
          type="button"
          onClick={() => setLocked((l) => !l)}
          aria-pressed={!locked}
          className={locked
            ? 'flex min-h-9 items-center gap-1 rounded-lg bg-amber-100 px-3 text-[11px] font-bold text-amber-900'
            : 'flex min-h-9 items-center gap-1 rounded-lg bg-emerald-100 px-3 text-[11px] font-bold text-emerald-900'}
        >
          {locked ? <Lock size={14} /> : <LockOpen size={14} />}
          {locked ? 'Tergembok' : 'Gembok lagi'}
        </button>
        <button
          type="button"
          onClick={() => setFull((f) => !f)}
          className="flex min-h-9 items-center gap-1 rounded-lg bg-brand-600 px-3 text-[11px] font-bold text-white"
        >
          {full ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          {full ? 'Keluar full screen' : 'Full screen'}
        </button>
      </div>
      {/* Penanda diagnostik: versi + font tema terpakai, supaya keadaan HP terlihat dari screenshot. */}
      <p data-testid="mini-editor-diag" className="bg-slate-50 px-2 py-1 text-[10px] font-semibold text-slate-500">
        Versi {APP_VERSION} · Editor {diag?.bridgeVersion || '…'} · Tema: {diag?.temaFont || (diagTimeout ? 'belum terbaca' : '…')}
        {diag && diag.temaPsdFont && diag.temaFont && !diag.temaPsdFont.startsWith(diag.temaFont.replace(/\s+/g, '')) ? ` (desain: ${diag.temaPsdFont})` : ''}
      </p>
      {error && (
        <p className="bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-700">{error}</p>
      )}
      {fontWarning.length > 0 && (
        <p className="bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-800">
          Font desain belum termuat: {fontWarning.join(', ')}. Tampilan contoh belum final —
          tunggu sebentar atau tambah font-nya lewat Tambah Template.
        </p>
      )}
      {editorStuck && (
        <p className="flex items-center gap-2 bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-700">
          <span className="min-w-0 flex-1">Editor tidak nyambung (versi lama/jaringan lambat). Muat ulang editor untuk mengambil versi terbaru.</span>
          <button type="button" disabled={reloadingEditor} className="shrink-0 rounded-lg bg-brand-600 px-3 py-2 font-bold text-white disabled:opacity-60"
            onClick={() => void reloadEditor()}>
            {reloadingEditor ? 'Mengambil editor baru…' : 'Muat ulang editor'}
          </button>
        </p>
      )}
      <div className={full ? 'relative min-h-0 w-full flex-1' : 'relative h-[540px] w-full'}>
        <iframe
          key={iframeKey}
          ref={iframeRef}
          src={craftIframeUrl()}
          title={`Mini editor template — ${title}`}
          className={`h-full w-full border-0 ${locked ? 'pointer-events-none' : ''}`}
        />
        {locked && (
          <div
            data-testid="mini-editor-lock"
            className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-slate-900/35 px-4 text-center"
            style={{ touchAction: 'pan-y' }}
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white shadow-lg">
              <Lock size={22} className="text-brand-700" />
            </span>
            <p className="text-sm font-bold text-white drop-shadow">Pratinjau tergembok</p>
            <p className="max-w-[260px] text-[11px] leading-relaxed text-white/90">
              Kanvas tidak bisa digeser atau diedit sebelum gembok dibuka — aman dari sentuhan tidak sengaja saat scroll.
            </p>
            <button
              type="button"
              onClick={() => setLocked(false)}
              className="mt-1 flex min-h-11 items-center gap-1.5 rounded-xl bg-brand-600 px-4 text-sm font-bold text-white shadow-lg"
            >
              <LockOpen size={16} /> Buka gembok untuk edit
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
