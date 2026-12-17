import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Loader2 } from 'lucide-react'
import { useStore } from '../store/store'
import { Button, useToast } from './ui'
import {
  craftExpectedOrigin, craftIframeUrl, getDesignPsdBytes, isCraftMessageFrom,
  participantFromRow, saveCraftEditedDesign, tokenMapFromMapping,
  type CraftChildMessage, type CraftLoadMessage, type CraftParticipant, type CraftTokenMap,
} from '../lib/craftEngine'
import { buildEditRow, registrationOfDesign, resolveEditDefaults } from '../lib/designEdit'
import { effectiveTemplate, gridWinnerEntries, loadRenderSetup } from '../lib/assetGenerator'
import { designById, designEngine, designForTemplate } from '../assets/masterPsd'
import { resolveRegistrationPhotos } from '../lib/gasPhoto'
import { isGridType } from '../lib/protoEngine/gridDesign'
import { isBannerType } from '../lib/protoEngine/bannerDesign'
import { getEvent, uid } from '../lib/utils'
import type { AppState, GeneratedDesign } from '../types'

export interface CraftDesignEditorProps {
  /** Desain yang diedit; null = editor tertutup. */
  design: GeneratedDesign | null
  onClose: () => void
  /** Dipanggil setelah simpan berhasil (desain lama terganti). */
  onSaved?: () => void
}

interface CraftPayload {
  psdName: string
  psdBytes: ArrayBuffer
  participant?: CraftParticipant
  tokenMap: CraftTokenMap | null
}

/** Batas menunggu editor siap + PSD termuat sebelum tampilkan error. */
const LOAD_TIMEOUT_MS = 90_000

/**
 * Editor Craft (2026-12-17): overlay layar penuh berisi iframe editor
 * statis `craft/v1/index.html?embed=1`. PSD desain dimuat lewat
 * getDesignPsdBytes (psdKey tersimpan, atau dibuat sekali lewat jalur
 * generate bila belum ada), peserta dari baris desain (buildEditRow +
 * foto ter-resolve), tokenMap bila desain berasal dari template
 * master/custom. Simpan dari editor (laksha:save) disimpan lewat
 * saveCraftEditedDesign lalu onSaved + onClose; laksha:close menutup.
 * Pesan divalidasi origin + source (jendela iframe ini).
 *
 * Edit INSTAN (2026-12-17): psdStatus 'pending' TIDAK lagi memblokir.
 * Editor dibuka seketika; PSD editor dibangun langsung dari proto/master
 * (getDesignPsdBytes) tanpa menunggu PSD generate latar belakang.
 * Balapan simpan dicegah di store: hasil generate latar belakang yang
 * datang sesudah edit tersimpan tidak menimpa desain hasil edit.
 */
export function CraftDesignEditor({ design, onClose, onSaved }: CraftDesignEditorProps) {
  const { state, saveGeneratedDesign } = useStore()
  const toast = useToast()
  const [phase, setPhase] = useState<'loading' | 'ready' | 'saving' | 'error'>('loading')
  const [error, setError] = useState<string | null>(null)
  const [retryNonce, setRetryNonce] = useState(0)

  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const requestIdRef = useRef<string>('')
  const payloadRef = useRef<CraftPayload | null>(null)
  const childReadyRef = useRef(false)
  const loadSentRef = useRef(false)
  const savingRef = useRef(false)
  const photoFitRef = useRef<{ dx: number; dy: number; zoom: number; rot?: number; flipX?: boolean; flipY?: boolean } | null>(null)
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  // Nilai terbaru untuk handler pesan (didaftarkan sekali per desain).
  const latestRef = useRef({ state, design, onClose, onSaved, saveGeneratedDesign, toast })
  latestRef.current = { state, design, onClose, onSaved, saveGeneratedDesign, toast }

  const designId = design?.id

  const sendLoad = () => {
    const payload = payloadRef.current
    const target = iframeRef.current?.contentWindow
    const origin = craftExpectedOrigin()
    if (!payload || !target || !origin || loadSentRef.current) return
    loadSentRef.current = true
    // Salin byte PSD: salinan asli dipertahankan untuk coba-lagi,
    // yang di-transfer tidak boleh ter-detach dari payload.
    const bytesCopy = payload.psdBytes.slice(0)
    const message: CraftLoadMessage = {
      type: 'laksha:load',
      requestId: requestIdRef.current,
      mode: 'edit',
      psdName: payload.psdName,
      psdBytes: bytesCopy,
      ...(payload.participant ? { participant: payload.participant } : {}),
      tokenMap: payload.tokenMap,
    }
    target.postMessage(message, origin, [bytesCopy])
  }
  const sendLoadRef = useRef(sendLoad)
  sendLoadRef.current = sendLoad

  // Siapkan payload (PSD + peserta + tokenMap) lalu kirim begitu editor
  // menyatakan ready (atau langsung bila ready sudah datang duluan).
  useEffect(() => {
    if (!design) return
    let cancelled = false
    requestIdRef.current = uid('craft')
    payloadRef.current = null
    childReadyRef.current = false
    loadSentRef.current = false
    savingRef.current = false
    setPhase('loading')
    setError(null)

    const loadTimer = setTimeout(() => {
      if (cancelled || phaseRef.current === 'ready' || phaseRef.current === 'saving') return
      setError('Editor Craft tidak kunjung siap — periksa koneksi lalu coba lagi.')
      setPhase('error')
    }, LOAD_TIMEOUT_MS)

    void (async () => {
      // Tiga persiapan berjalan PARALEL (percepatan 2026-12-17): byte PSD,
      // peserta+foto ter-resolve, dan tokenMap template. Dulu berurutan,
      // jadi waktu tunggu backend foto menumpuk sesudah unduhan PSD.
      const psdPromise = getDesignPsdBytes(state, design)
      const participantPromise = (async (): Promise<CraftParticipant | undefined> => {
        try {
          const edit = resolveEditDefaults(state, design)
          const reg = registrationOfDesign(state, design)
          const regsToResolve = isGridType(design.templateType)
            ? gridWinnerEntries(state, design.eventId, design.templateType).entries.map((e) => e.reg)
            : isBannerType(design.templateType) ? [] : reg ? [reg] : []
          const resolvedRegs = await resolveRegistrationPhotos(regsToResolve)
          const resolvedById = new Map(resolvedRegs.map((r) => [r.id, r]))
          const resolvedState: AppState = {
            ...state,
            registrations: state.registrations.map((r) => resolvedById.get(r.id) ?? r),
          }
          const row = buildEditRow(resolvedState, design, edit)
          return row ? participantFromRow(row) : undefined
        } catch {
          return undefined
        }
      })()
      const tokenMapPromise = (async (): Promise<CraftTokenMap | null> => {
        try {
          const event = getEvent(state.events, design.eventId)
          const template = effectiveTemplate(event, design.templateType)
          const variant = template
            ? designById(design.templateType, design.designId, template.layoutConfig)
              ?? designForTemplate(template)
            : undefined
          const isMasterDesign = !!template && (
            (variant ? designEngine(variant) !== 'proto' : false)
            || (!!template.photopea?.assetKey && !template.photopea.assetKey.startsWith('bundled:'))
          )
          if (template && isMasterDesign) {
            const setup = await loadRenderSetup(template)
            return tokenMapFromMapping(setup.mapping)
          }
        } catch {
          return null
        }
        return null
      })()
      try {
        // INSTAN: PSD yang sudah terisi tidak butuh peserta/tokenMap —
        // jangan tunggu resolve foto backend (2-7 dtk/foto) yang hasilnya
        // memang dibuang. Hanya byte master mentah menunggu keduanya.
        const psd = await psdPromise
        if (cancelled) return
        const [participant, tokenMap] = psd.alreadyFilled
          ? [undefined, null] as const
          : await Promise.all([participantPromise, tokenMapPromise])
        if (cancelled) return
        payloadRef.current = {
          psdName: `${design.title.replace(/[^a-z0-9]+/gi, '-')}.psd`,
          psdBytes: psd.bytes,
          participant: psd.alreadyFilled ? undefined : participant,
          tokenMap: psd.alreadyFilled ? null : tokenMap,
        }
        if (childReadyRef.current) sendLoadRef.current()
      } catch (err) {
        if (cancelled) return
        setError(err instanceof Error ? err.message : 'PSD desain ini gagal dimuat untuk diedit.')
        setPhase('error')
      }
    })()

    return () => {
      cancelled = true
      clearTimeout(loadTimer)
    }
    // state sengaja tidak jadi dependensi: payload disiapkan sekali per
    // desain/coba-lagi; state terbaru dibaca lewat latestRef saat simpan.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designId, retryNonce])

  // Handler pesan dari editor (validasi origin + source).
  useEffect(() => {
    if (!design || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return
    const onMessage = (event: MessageEvent) => {
      if (!isCraftMessageFrom(event, iframeRef.current?.contentWindow)) return
      const raw = event.data as { type?: string; photoFit?: typeof photoFitRef.current }
      if (raw?.type === 'laksha:photoFit') {
        if (raw.photoFit && Number.isFinite(raw.photoFit.zoom)) photoFitRef.current = raw.photoFit
        return
      }
      const data = event.data as CraftChildMessage
      if (data.type !== 'laksha:ready' && data.type !== 'laksha:close') {
        if ((data as { requestId?: string }).requestId !== requestIdRef.current) return
      }
      const latest = latestRef.current
      switch (data.type) {
        case 'laksha:ready':
          childReadyRef.current = true
          sendLoadRef.current()
          break
        case 'laksha:loaded':
          setError(null)
          setPhase('ready')
          break
        case 'laksha:save': {
          if (savingRef.current || !latest.design) return
          savingRef.current = true
          setPhase('saving')
          setError(null)
          const actor = latest.state.currentUser?.name ?? latest.state.currentUser?.email ?? 'staf'
          void saveCraftEditedDesign(latest.state, latest.design, data.pngBlob, data.psdBytes, {
            saveDesign: latest.saveGeneratedDesign,
            actor,
            ...(photoFitRef.current ? { photoFit: photoFitRef.current } : {}),
          }).then((res) => {
            savingRef.current = false
            if (res.ok) {
              latest.toast('Hasil edit tersimpan.')
              latest.onSaved?.()
              latest.onClose()
            } else {
              // Editor tetap terbuka supaya hasil edit tidak hilang.
              setError(res.message)
              setPhase('ready')
              latest.toast(res.message, 'error')
            }
          }).catch(() => {
            savingRef.current = false
            setError('Gagal menyimpan hasil edit.')
            setPhase('ready')
            latest.toast('Gagal menyimpan hasil edit.', 'error')
          })
          break
        }
        case 'laksha:error':
          if (phaseRef.current === 'ready' || phaseRef.current === 'saving') {
            // Error sesudah termuat: tampilkan sebagai banner, editor
            // tetap terbuka (hasil edit pengguna tidak dibuang).
            setError(data.message || 'Editor Craft mengalami kesalahan.')
            if (phaseRef.current === 'saving') setPhase('ready')
            savingRef.current = false
          } else {
            setError(data.message || 'Editor Craft gagal membuka desain ini.')
            setPhase('error')
          }
          break
        case 'laksha:close':
          if (!savingRef.current) latest.onClose()
          break
        default:
          break
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designId])

  if (!design) return null

  // Portal ke body + z tinggi: overlay di dalam <main> terkurung
  // stacking context animasi halaman, sehingga navbar bawah aplikasi
  // menimpa toolbar editor di HP (screenshot user 2026-12-17). Tanpa
  // header kedua — bar atas editor (X, judul, undo/redo, Simpan)
  // adalah satu-satunya bar atas.
  return createPortal(
    <div className="fixed inset-0 z-[90] flex h-[100dvh] flex-col bg-white" role="dialog" aria-modal="true" aria-label={`Edit — ${design.title}`}>
      {phase === 'saving' && (
        <span className="absolute right-3 top-14 z-10 flex items-center gap-1 rounded-full bg-slate-900/85 px-3 py-1.5 text-[11px] font-semibold text-white">
          <Loader2 size={14} className="animate-spin" /> Menyimpan…
        </span>
      )}

      {phase === 'error' ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center">
          <b className="text-sm text-slate-700">{design.title}</b>
          <p className="max-w-md rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">
            {error ?? 'Editor Craft gagal membuka desain ini.'}
          </p>
          <div className="flex gap-2">
            <Button size="sm" type="button" onClick={() => setRetryNonce((n) => n + 1)} className="min-h-11 px-4">
              Coba lagi
            </Button>
            <Button size="sm" variant="ghost" type="button" onClick={onClose} className="min-h-11 px-4">
              Tutup
            </Button>
          </div>
        </div>
      ) : (
        <div className="relative min-h-0 flex-1">
          <iframe
            key={retryNonce}
            ref={iframeRef}
            src={craftIframeUrl()}
            title={`Editor Craft — ${design.title}`}
            className="h-full w-full border-0"
          />
          {phase === 'loading' && (
            <span className="pointer-events-none absolute left-1/2 top-3 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-slate-900/85 px-3 py-1.5 text-[11px] font-semibold text-white">
              <Loader2 size={14} className="animate-spin" /> Menyiapkan desain…
            </span>
          )}
          {error && phase !== 'loading' && (
            <p className="absolute inset-x-2 top-2 rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700 shadow">
              {error}
            </p>
          )}
        </div>
      )}
    </div>,
    document.body,
  )
}
