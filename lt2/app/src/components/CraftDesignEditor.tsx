import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Loader2 } from 'lucide-react'
import { useStore } from '../store/store'
import { Button, useToast } from './ui'
import {
  craftExpectedOrigin, getDesignPsdBytes, isCraftMessageFrom,
  participantFromRow, saveCraftEditedDesign, tokenMapFromMapping,
  type CraftChildMessage, type CraftLoadMessage, type CraftParticipant, type CraftTokenMap,
} from '../lib/craftEngine'
import {
  acquireCraftWarm, clearCraftWarmLoaded, craftDesignKey, destroyCraftWarm,
  ensureCraftWarm, markCraftWarmLoaded, releaseCraftWarm,
} from '../lib/craftWarm'
import { getArtworkBlob } from '../lib/assetStore'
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
  psdCacheable: boolean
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
 *
 * LEBIH instan (2026-12-17 malam): iframe editor DIPANASKAN sejak
 * halaman Aset dibuka dan DIPAKAI ULANG antar Edit (craftWarm) —
 * parse editor/ag-psd + unduhan font selesai di latar, bukan sesudah
 * ketuk Edit. Membuka Edit hanya menampilkan wadah yang sudah hidup;
 * desain yang sama dibuka lagi tampil seketika tanpa memuat PSD.
 * Selama PSD desain lain dimuat, PNG desain tampil seketika sebagai
 * kanvas sementara lalu berganti ke editor hidup tanpa layar kosong.
 */
export function CraftDesignEditor({ design, onClose, onSaved }: CraftDesignEditorProps) {
  const { state, saveGeneratedDesign } = useStore()
  const toast = useToast()
  const [phase, setPhase] = useState<'loading' | 'ready' | 'saving' | 'error'>('loading')
  const [error, setError] = useState<string | null>(null)
  const [retryNonce, setRetryNonce] = useState(0)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)

  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const requestIdRef = useRef<string>('')
  const designKeyRef = useRef<string>('')
  const payloadRef = useRef<CraftPayload | null>(null)
  const childReadyRef = useRef(false)
  const loadSentRef = useRef(false)
  const savingRef = useRef(false)
  const photoFitRef = useRef<{ dx: number; dy: number; zoom: number; scaleX?: number; scaleY?: number; rot?: number; flipX?: boolean; flipY?: boolean } | null>(null)
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  // Nilai terbaru untuk handler pesan (didaftarkan sekali per desain).
  const latestRef = useRef({ state, design, onClose, onSaved, saveGeneratedDesign, toast })
  latestRef.current = { state, design, onClose, onSaved, saveGeneratedDesign, toast }

  const designId = design?.id

  // Komponen ini selalu terpasang di halaman Aset (design null saat
  // tertutup) — panaskan editor begitu halaman dibuka.
  useEffect(() => {
    ensureCraftWarm()
  }, [])

  // Parent menutup dari luar (design → null): sembunyikan editor
  // hangat, jangan hancurkan — Edit berikutnya memakainya lagi.
  useEffect(() => {
    if (!design) releaseCraftWarm()
  }, [design])

  const closeEditor = () => {
    releaseCraftWarm()
    latestRef.current.onClose()
  }
  const closeEditorRef = useRef(closeEditor)
  closeEditorRef.current = closeEditor

  const sendLoad = () => {
    const payload = payloadRef.current
    const target = iframeRef.current?.contentWindow
    const origin = craftExpectedOrigin()
    if (!payload || !target || !origin || loadSentRef.current) return
    loadSentRef.current = true
    // Salin byte PSD: salinan asli dipertahankan untuk coba-lagi,
    // yang di-transfer tidak boleh ter-detach dari payload/cache.
    const bytesCopy = payload.psdBytes.slice(0)
    const message: CraftLoadMessage = {
      type: 'laksha:load',
      requestId: requestIdRef.current,
      mode: 'edit',
      psdName: payload.psdName,
      psdBytes: bytesCopy,
      ...(payload.participant ? { participant: payload.participant } : {}),
      tokenMap: payload.tokenMap,
      psdCacheable: payload.psdCacheable,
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
    designKeyRef.current = craftDesignKey(design)
    payloadRef.current = null
    loadSentRef.current = false
    savingRef.current = false
    setError(null)
    setPreviewUrl(null)

    // Ambil editor hangat + tampilkan SEKETIKA. Desain yang sama
    // masih termuat → langsung bisa diedit, tanpa payload sama sekali
    // (adopt hanya menyelaraskan requestId untuk pesan simpan).
    const session = acquireCraftWarm(designKeyRef.current)
    iframeRef.current = session?.iframe ?? null
    childReadyRef.current = session?.ready ?? false
    if (session?.alreadyLoaded) {
      setPhase('ready')
      const origin = craftExpectedOrigin()
      if (origin) {
        session.iframe.contentWindow?.postMessage(
          { type: 'laksha:adopt', requestId: requestIdRef.current }, origin,
        )
      }
      return () => { cancelled = true }
    }
    setPhase('loading')

    // Kanvas sementara: PNG desain tampil seketika selama PSD dimuat.
    let objectUrl: string | null = null
    void getArtworkBlob(design.pngKey).then((blob) => {
      if (cancelled || !blob || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return
      objectUrl = URL.createObjectURL(blob)
      setPreviewUrl(objectUrl)
    }).catch(() => { /* tanpa pratinjau pun editor tetap jalan */ })

    const loadTimer = setTimeout(() => {
      if (cancelled || phaseRef.current === 'ready' || phaseRef.current === 'saving') return
      setError('Editor Craft tidak kunjung siap — periksa koneksi lalu coba lagi.')
      setPhase('error')
      releaseCraftWarm()
    }, LOAD_TIMEOUT_MS)

    void (async () => {
      // Persiapan peserta/tokenMap hanya dimulai bila mungkin dipakai:
      // desain ber-psdKey hampir pasti alreadyFilled (hasilnya dibuang)
      // — jangan berebut jaringan/CPU dengan pemuatan PSD. Bila blob
      // psdKey ternyata hilang, persiapan dimulai terlambat di bawah.
      const startParticipant = (): Promise<CraftParticipant | undefined> => (async () => {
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
      const startTokenMap = (): Promise<CraftTokenMap | null> => (async () => {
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
      const participantPromise = design.psdKey ? null : startParticipant()
      const tokenMapPromise = design.psdKey ? null : startTokenMap()
      try {
        // INSTAN: PSD yang sudah terisi tidak butuh peserta/tokenMap —
        // jangan tunggu resolve foto backend (2-7 dtk/foto) yang hasilnya
        // memang dibuang. Hanya byte master mentah menunggu keduanya.
        const psd = await getDesignPsdBytes(state, design)
        if (cancelled) return
        const [participant, tokenMap] = psd.alreadyFilled
          ? [undefined, null] as const
          : await Promise.all([
              participantPromise ?? startParticipant(),
              tokenMapPromise ?? startTokenMap(),
            ])
        if (cancelled) return
        payloadRef.current = {
          psdName: `${design.title.replace(/[^a-z0-9]+/gi, '-')}.psd`,
          psdBytes: psd.bytes,
          participant: psd.alreadyFilled ? undefined : participant,
          tokenMap: psd.alreadyFilled ? null : tokenMap,
          // Byte master mentah boleh di-cache parse-nya di editor;
          // PSD peserta yang sudah terisi tidak disimpan persisten di sana.
          psdCacheable: !psd.alreadyFilled,
        }
        if (childReadyRef.current) sendLoadRef.current()
      } catch (err) {
        if (cancelled) return
        setError(err instanceof Error ? err.message : 'PSD desain ini gagal dimuat untuk diedit.')
        setPhase('error')
        releaseCraftWarm()
      }
    })()

    return () => {
      cancelled = true
      clearTimeout(loadTimer)
      if (objectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(objectUrl)
      }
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
          markCraftWarmLoaded(designKeyRef.current)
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
              // Desain tersimpan berubah kunci (psdKey/editedAt baru):
              // Edit berikutnya memuat ulang dari hasil simpan.
              clearCraftWarmLoaded()
              latest.toast('Hasil edit tersimpan.')
              latest.onSaved?.()
              closeEditorRef.current()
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
            clearCraftWarmLoaded()
            setError(data.message || 'Editor Craft gagal membuka desain ini.')
            setPhase('error')
            releaseCraftWarm()
          }
          break
        case 'laksha:close':
          if (!savingRef.current) closeEditorRef.current()
          break
        default:
          break
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designId, retryNonce])

  if (!design) return null

  // Iframe editor tinggal di wadah craftWarm (z-90, layar penuh) —
  // TIDAK dirender React di sini karena memindah node iframe memuat
  // ulang dokumennya. Portal ini hanya lapisan di atasnya (z-91):
  // kanvas sementara PNG + chip status + panel error. Tanpa header
  // kedua — bar atas editor adalah satu-satunya bar atas.
  return createPortal(
    <div
      className="pointer-events-none fixed inset-0 z-[91] flex h-[100dvh] flex-col"
      role="dialog" aria-modal="true" aria-label={`Edit — ${design.title}`}
    >
      {phase === 'loading' && previewUrl && (
        <img
          src={previewUrl}
          alt=""
          className="absolute inset-0 h-full w-full bg-white object-contain"
          draggable={false}
        />
      )}
      {phase === 'saving' && (
        <span className="absolute right-3 top-14 z-10 flex items-center gap-1 rounded-full bg-slate-900/85 px-3 py-1.5 text-[11px] font-semibold text-white">
          <Loader2 size={14} className="animate-spin" /> Menyimpan…
        </span>
      )}
      {phase === 'loading' && (
        <span className="absolute left-1/2 top-3 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-slate-900/85 px-3 py-1.5 text-[11px] font-semibold text-white">
          <Loader2 size={14} className="animate-spin" /> Menyiapkan desain…
        </span>
      )}
      {phase === 'error' ? (
        <div className="pointer-events-auto flex flex-1 flex-col items-center justify-center gap-3 bg-white px-4 text-center">
          <b className="text-sm text-slate-700">{design.title}</b>
          <p className="max-w-md rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">
            {error ?? 'Editor Craft gagal membuka desain ini.'}
          </p>
          <div className="flex gap-2">
            <Button
              size="sm" type="button" className="min-h-11 px-4"
              onClick={() => { destroyCraftWarm(); setRetryNonce((n) => n + 1) }}
            >
              Coba lagi
            </Button>
            <Button size="sm" variant="ghost" type="button" onClick={closeEditor} className="min-h-11 px-4">
              Tutup
            </Button>
          </div>
        </div>
      ) : (
        error && phase !== 'loading' && (
          <p className="absolute inset-x-2 top-2 rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700 shadow">
            {error}
          </p>
        )
      )}
    </div>,
    document.body,
  )
}
