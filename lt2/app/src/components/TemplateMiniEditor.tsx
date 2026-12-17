import { useEffect, useRef, useState } from 'react'
import { Loader2, Maximize2, Minimize2 } from 'lucide-react'
import {
  craftExpectedOrigin, craftIframeUrl, isCraftMessageFrom,
  type CraftParticipant, type CraftTokenMap,
} from '../lib/craftEngine'
import { ensureCraftWarm } from '../lib/craftWarm'
import { uid } from '../lib/utils'

export interface TemplateEditorPayload {
  bytes: ArrayBuffer
  participant?: CraftParticipant
  tokenMap?: CraftTokenMap | null
  psdCacheable?: boolean
}

/**
 * Mini editor Craft di Template Owner (2026-12-17): menggantikan gambar
 * pratinjau statis. Editor langsung terbuka di kartu (mini), tombol
 * Full screen membesarkannya layar penuh TANPA memuat ulang iframe
 * (wadah yang sama jadi fixed inset-0), Simpan ke Laksha di editor
 * mengirim PSD hasil edit ke onSavePsd untuk dipasang ke template.
 */
export function TemplateMiniEditor({ title, loadKey, loadPsd, onSavePsd }: {
  title: string
  loadKey: string
  loadPsd: () => Promise<TemplateEditorPayload>
  onSavePsd: (psdBytes: ArrayBuffer) => Promise<void>
}) {
  const [full, setFull] = useState(false)
  const [phase, setPhase] = useState<'loading' | 'ready' | 'saving' | 'error'>('loading')
  const [error, setError] = useState<string | null>(null)
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const requestIdRef = useRef('')
  const payloadRef = useRef<TemplateEditorPayload | null>(null)
  const childReadyRef = useRef(false)
  const loadSentRef = useRef(false)
  const latestRef = useRef({ loadPsd, onSavePsd, title })
  latestRef.current = { loadPsd, onSavePsd, title }

  const sendLoad = () => {
    const payload = payloadRef.current
    const target = iframeRef.current?.contentWindow
    const origin = craftExpectedOrigin()
    if (!payload || !target || !origin || loadSentRef.current) return
    loadSentRef.current = true
    const bytesCopy = payload.bytes.slice(0)
    target.postMessage({
      type: 'laksha:load', requestId: requestIdRef.current, mode: 'edit',
      psdName: `${latestRef.current.title.replace(/[^a-z0-9]+/gi, '-')}.psd`,
      psdBytes: bytesCopy,
      ...(payload.participant ? { participant: payload.participant } : {}),
      tokenMap: payload.tokenMap ?? null,
      psdCacheable: !!payload.psdCacheable,
    }, origin, [bytesCopy])
  }
  const sendLoadRef = useRef(sendLoad)
  sendLoadRef.current = sendLoad

  // Panaskan editor layar-penuh + font di latar: cache SW/HTTP yang
  // sama membuat iframe mini ini (dan Edit berikutnya) tidak lagi
  // menunggu unduhan font/editor.
  useEffect(() => { ensureCraftWarm() }, [])

  useEffect(() => {
    let cancelled = false
    requestIdRef.current = uid('tplcraft')
    payloadRef.current = null
    loadSentRef.current = false
    setPhase('loading')
    setError(null)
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

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!isCraftMessageFrom(event, iframeRef.current?.contentWindow)) return
      const data = event.data as { type?: string; requestId?: string; psdBytes?: ArrayBuffer; message?: string }
      if (data.type === 'laksha:ready') {
        childReadyRef.current = true
        sendLoadRef.current()
        return
      }
      if (data.requestId !== requestIdRef.current) return
      if (data.type === 'laksha:loaded') { setPhase('ready'); setError(null) }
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

  return (
    <div className={full
      ? 'fixed inset-0 z-[90] flex h-[100dvh] flex-col bg-white'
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
          onClick={() => setFull((f) => !f)}
          className="flex min-h-9 items-center gap-1 rounded-lg bg-brand-600 px-3 text-[11px] font-bold text-white"
        >
          {full ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          {full ? 'Keluar full screen' : 'Full screen'}
        </button>
      </div>
      {error && (
        <p className="bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-700">{error}</p>
      )}
      <iframe
        ref={iframeRef}
        src={craftIframeUrl()}
        title={`Mini editor template — ${title}`}
        className={full ? 'min-h-0 w-full flex-1 border-0' : 'h-[430px] w-full border-0'}
      />
    </div>
  )
}
