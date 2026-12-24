import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Loader2 } from 'lucide-react'
import { useStore } from '../store/store'
import { Button, useToast } from './ui'
import {
  craftExpectedOrigin, craftFontsPayload, getDesignPsdBytes, isCraftMessageFrom,
  participantFromRow, saveCraftEditedDesign, tokenMapFromMapping,
  type CraftChildMessage, type CraftLoadMessage, type CraftParticipant, type CraftTokenMap,
} from '../lib/craftEngine'
import {
  acquireCraftWarm, clearCraftWarmLoaded, craftDesignKey, destroyCraftWarm,
  ensureCraftWarm, isCraftWarmInUse, isCraftWarmReady, markCraftWarmLoaded,
  postCraftWarm, releaseCraftWarm,
} from '../lib/craftWarm'
import { artworkObjectUrl, getArtworkBlob, getArtworkObjectUrlSync } from '../lib/assetStore'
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
  /** Desain teratas halaman Aset: PSD-nya disiapkan + di-parse di latar
   *  sejak halaman dibuka, jadi ketuk Edit tidak menunggu parse. */
  prefetchDesigns?: GeneratedDesign[]
}

/** Desain yang sudah di-preparse sesi ini (jangan ulang antar halaman). */
const preparsedKeys = new Set<string>()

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
export function CraftDesignEditor({ design, onClose, onSaved, prefetchDesigns }: CraftDesignEditorProps) {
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
    ensureCraftWarm({ urgent: true })
  }, [])

  // Siapkan desain teratas di latar (idle, berurutan, maks 3): byte PSD
  // dibangun/diambil sekali (cache parent + IndexedDB) lalu hasil
  // parse-nya dipanaskan di editor. Ketuk Edit sesudahnya tinggal
  // kloning parse (<1 dtk) + PNG desain tampil seketika. Berhenti
  // begitu pengguna membuka Edit — tidak berebut CPU dengan editor.
  const prefetchKey = (prefetchDesigns ?? []).slice(0, 3).map((d) => craftDesignKey(d)).join(',')
  useEffect(() => {
    if (!prefetchDesigns?.length || design) return
    let cancelled = false
    const timer = setTimeout(() => {
      void (async () => {
        for (const target of prefetchDesigns.slice(0, 3)) {
          if (cancelled || latestRef.current.design || isCraftWarmInUse()) return
          const key = craftDesignKey(target)
          if (preparsedKeys.has(key)) continue
          try {
            const psd = await getDesignPsdBytes(latestRef.current.state, target)
            if (cancelled || latestRef.current.design || isCraftWarmInUse()) return
            // Tunggu editor ready (maks ~15 dtk), lalu kirim preparse.
            for (let i = 0; i < 75 && !isCraftWarmReady() && !cancelled; i++) {
              await new Promise((r) => setTimeout(r, 200))
            }
            if (cancelled || latestRef.current.design || isCraftWarmInUse()) return
            const copy = psd.bytes.slice(0)
            const sent = postCraftWarm({
              type: 'laksha:preparse',
              requestId: `preparse-${key}`,
              psdName: `${target.title.replace(/[^a-z0-9]+/gi, '-')}.psd`,
              psdBytes: copy,
            }, [copy])
            if (sent) preparsedKeys.add(key)
            // Jeda antar desain: grid foto tetap bernapas di HP lemah.
            await new Promise((r) => setTimeout(r, 250))
          } catch {
            // Prefetch hanya optimasi — Edit tetap jalan jalur biasa.
          }
        }
      })()
    }, 400)
    return () => { cancelled = true; clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefetchKey])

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

  const sendLoad = async () => {
    const payload = payloadRef.current
    const target = iframeRef.current?.contentWindow
    const origin = craftExpectedOrigin()
    if (!payload || !target || !origin || loadSentRef.current) return
    loadSentRef.current = true
    // Salin byte PSD: salinan asli dipertahankan untuk coba-lagi,
    // yang di-transfer tidak boleh ter-detach dari payload/cache.
    const bytesCopy = payload.psdBytes.slice(0)
    const transfer: Transferable[] = [bytesCopy]
    // Foto peserta dikirim binary (transfer), bukan data URL base64.
    let participant = payload.participant
    if (participant?.fotoDataUrl?.startsWith('data:')) {
      try {
        const [head, b64] = participant.fotoDataUrl.split(',', 2)
        const bin = atob(b64 ?? '')
        const fotoBytes = new Uint8Array(bin.length)
        for (let i = 0; i < bin.length; i++) fotoBytes[i] = bin.charCodeAt(i)
        participant = {
          ...participant,
          fotoDataUrl: '',
          fotoBytes: fotoBytes.buffer,
          fotoType: head?.slice(5).split(';')[0] || 'image/jpeg',
        }
        transfer.push(fotoBytes.buffer)
      } catch {
        participant = payload.participant
      }
    }
    const fonts = await craftFontsPayload().catch(() => [])
    const message: CraftLoadMessage = {
      type: 'laksha:load',
      requestId: requestIdRef.current,
      mode: 'edit',
      psdName: payload.psdName,
      psdBytes: bytesCopy,
      ...(participant ? { participant } : {}),
      tokenMap: payload.tokenMap,
      psdCacheable: payload.psdCacheable,
      fonts,
    }
    target.postMessage(message, origin, transfer)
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

    // Kanvas sementara: PNG desain tampil SEKETIKA selama PSD dimuat.
    // Jalur sinkron memakai object URL thumbnail grid yang sudah
    // ter-decode (render di bawah) — tanpa baca IndexedDB/decode ulang.
    // Cadangan async hanya bila thumbnail belum pernah tampil.
    if (!getArtworkObjectUrlSync(design.pngKey)) {
      void getArtworkBlob(design.pngKey).then((blob) => {
        if (cancelled || !blob || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return
        setPreviewUrl(artworkObjectUrl(design.pngKey, blob))
      }).catch(() => { /* tanpa pratinjau pun editor tetap jalan */ })
    }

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
          // Hasil parse semua desain boleh di-cache di perangkat
          // (memori + IndexedDB editor, maks 4) — Edit sesudah aplikasi
          // dibuka ulang tidak parse ulang. PSD peserta memang sudah
          // tersimpan di IndexedDB artwork perangkat yang sama.
          psdCacheable: true,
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
      {phase === 'loading' && (previewUrl ?? getArtworkObjectUrlSync(design.pngKey)) && (
        <img
          src={(previewUrl ?? getArtworkObjectUrlSync(design.pngKey)) as string}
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
