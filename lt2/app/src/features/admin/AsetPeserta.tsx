import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Archive, ArrowLeft, Check, ChevronRight, ClipboardCopy, Download, Heart, Image as ImageIcon, Loader2, MessageCircle, MoreVertical, Package, Pencil, RefreshCw, Search, Share2, Sparkles, Trash2 } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, EmptyState, Input, Modal, Select } from '../../components/ui'
import { useToast } from '../../components/ui'
import { categoryLabel, downloadDataUrl, getEvent, isApprovedStatus, totalEngagement } from '../../lib/utils'
import { buildParticipantCaption } from '../../lib/publication'
import { downloadZip, GENERIC_FALLBACK_LABEL, isGenericFallbackTemplate } from '../../lib/canvasEngine'
import { renderFramePng } from '../../lib/protoEngine/render'
import { frameInputFromRow } from '../../lib/protoEngine/generateFrame'
import { resolveArtwork } from '../../lib/assetStore'
import { fetchPhotoDataUrl, resolveRegistrationPhotos } from '../../lib/gasPhoto'
import { PhotoImg } from '../../components/PhotoImg'
import { GeneratedResults } from '../../components/GeneratedResults'
import { GeneratedThumb } from '../../components/GeneratedThumb'
import { PhotoPreview, type PhotoPreviewItem } from '../../components/PhotoPreview'
import { EditPesertaModal } from '../../components/EditPeserta'
// Editor Craft + Fabric lama hanya dimuat saat Edit benar-benar dibuka
// (chunk editor tidak ikut parse saat daftar Aset tampil di HP RAM 4 GB).
import { EditorLoading } from '../../components/EditorLoading'
const FabricDesignEditor = lazy(() => import('../../components/FabricDesignEditor').then((m) => ({ default: m.FabricDesignEditor })))
import { buildRowsDetailed, downloadTypeZip, effectiveTemplate, generateType, loadRenderSetup, templateHasMaster, valuesOf } from '../../lib/assetGenerator'
import { renderPsdPngFromParsedDetailed } from '../../lib/psdEngine'
import { designForTemplate } from '../../assets/masterPsd'
import { frameJobKey } from '../../lib/autoGenerate'
import { setUpdateBusy } from '../../lib/appUpdate'
import {
  buildParticipantFolders, filterParticipantFolders, framedPhotoIndex, participantFrameEditDesign,
  orphanFramedDesigns, type ParticipantFolder, type ParticipantFolderFilter,
} from '../../lib/participantFolders'
import { archiveGeneratedDesign, readLocalArchiveMarks, type LocalArchiveMark } from '../../lib/telegramArchive'
import {
  enqueueParticipantDesignUploads, GENERATED_PNG_CONCURRENCY, indexGeneratedAssetsByRegistration, mapWithConcurrency, onGeneratedSyncChanged, participantSyncStatus, peekGeneratedAssetsForEvent, photoSyncStatus,
  prefetchEventFrameThumbs, readGeneratedServerMarks, readGeneratedUploadQueue, resolveCachedFrameThumbObjectUrl, retryGeneratedUploads,
  serverAssetReady, syncParticipantGeneratedAssets,
  type ParticipantPhotoSyncPlan, type ParticipantSyncProgress, type ServerGeneratedAsset,
} from '../../lib/generatedArchive'
import type { EventTemplate, GeneratedDesign, Registration } from '../../types'
import { hasManualAge, manualAgeTextOf, participantLabelOf } from '../../lib/limaFitur'

type ShareKind = 'framed' | 'raw'

/**
 * Thumbnail frame dari cache persisten (prefetch bulk / sinkron
 * folder): tampil seketika tanpa jaringan; belum ada di cache =
 * fallback (foto mentah) sampai unduhan latar selesai, lalu
 * `version` (perubahan antrean/cache) memicu baca ulang.
 */
function ServerFrameThumb({ registrationId, photoId, archiveId, alt, className, version, fallback }: {
  registrationId: string
  photoId: string
  archiveId: string
  alt: string
  className: string
  version: number
  fallback: React.ReactNode
}) {
  const [src, setSrc] = useState<string | undefined>(undefined)
  useEffect(() => {
    let alive = true
    void resolveCachedFrameThumbObjectUrl(registrationId, photoId, archiveId)
      .then((url) => { if (alive) setSrc(url) })
      .catch(() => { if (alive) setSrc(undefined) })
    return () => { alive = false }
  }, [registrationId, photoId, archiveId, version])
  if (!src) return <>{fallback}</>
  return <img src={src} alt={alt} className={className} />
}

const dataUrlToBlob = async (dataUrl: string): Promise<Blob> => (await fetch(dataUrl)).blob()
const extOf = (dataUrl: string): string => {
  const mime = /^data:([^;,]+)/.exec(dataUrl)?.[1] ?? ''
  if (mime.includes('png')) return 'png'
  if (mime.includes('webp')) return 'webp'
  return 'jpg'
}

/**
 * Aset peserta sederhana (persetujuan pengguna 2026-12-16, Aset
 * gabungan 1+2+3 sinkron APK+webapp):
 * 1. Satu layar daftar peserta — foto kecil, nomor+nama, status
 *    Belum/Sudah posting, ringkasan satu baris, cari/filter ringkas;
 *    ketuk baris membuka folder peserta. Tiap baris juga punya tombol
 *    utama marun "Bagikan untuk IG" yang langsung terlihat: ketuk
 *    langsung membagikan semua foto ber-frame peserta itu (frame yang
 *    belum ada dibuat saat itu juga) + caption tersalin, tanpa membuka
 *    folder/panel centang dulu (keluhan pengguna 2026-12-16: Bagikan
 *    ke IG tidak ketemu di menu titik tiga).
 * 2. Folder peserta: tombol Bagikan / Unduh untuk IG paling atas dan
 *    paling menonjol tepat sesudah kepala folder (tanpa scroll), lalu
 *    Tandai Diposting + Edit; saklar kecil Mentah/Ber-frame (bawaan
 *    Ber-frame); panel centang tetap untuk pilihan foto/mode; sisanya
 *    (caption, ZIP, interaksi IG, arsip, PNG/PSD, hapus, Generate
 *    Semua) di titik tiga saja.
 * 3. Frame dibuat otomatis saat peserta disetujui (store) dan tetap
 *    saat Tandai Diposting bila belum ada; gagal jujur + coba lagi.
 * Batas web jujur: bagikan membuka menu bagikan perangkat atau
 * mengunduh ZIP + caption tersalin — web tidak bisa posting langsung
 * ke Instagram / mengisi caption otomatis.
 */
export function AsetPeserta() {
  const { state, setActiveEvent, markPosted, retryAutoGenerateParticipantFrame, forceRegenerateParticipantFrame, cancelGenerateParticipantFrame, saveGeneratedDesign, removeGeneratedDesign, updateEngagement, gasRefresh } = useStore()
  const toast = useToast()
  const eventId = state.activeEventId ?? state.events.find((e) => e.status === 'OPEN')?.id ?? state.events[0]?.id ?? 0
  const setEventId = setActiveEvent
  const [busy, setBusy] = useState<string | null>(null)
  const [generating, setGenerating] = useState(false)
  const [progress, setProgress] = useState('')
  const [summary, setSummary] = useState('')
  const [engagement, setEngagement] = useState<Record<string, { likes: number; comments: number }>>({})
  const [editingDesign, setEditingDesign] = useState<GeneratedDesign | null>(null)
  const [editPickerOpen, setEditPickerOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<ParticipantFolderFilter>('ALL')
  const [category, setCategory] = useState('ALL')
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [listMenuOpen, setListMenuOpen] = useState(false)
  const [folderMenuOpen, setFolderMenuOpen] = useState(false)
  const [forceRegenOpen, setForceRegenOpen] = useState(false)
  const [editDataOpen, setEditDataOpen] = useState(false)
  const [showEngagement, setShowEngagement] = useState(false)
  const [showOrphans, setShowOrphans] = useState(false)
  const [page, setPage] = useState(1)
  const [shareOpenKey, setShareOpenKey] = useState<string | null>(null)
  const [shareKind, setShareKind] = useState<ShareKind>('framed')
  const [shareChecked, setShareChecked] = useState<Record<string, boolean>>({})
  const [sharing, setSharing] = useState(false)
  const [sharingKey, setSharingKey] = useState<string | null>(null)
  const [archiveMarks, setArchiveMarks] = useState<Record<string, LocalArchiveMark>>(() => readLocalArchiveMarks())
  // Sinkron arsip hasil generate lintas device (2026-12-27): status
  // cek/unduh/unggah folder yang sedang dibuka + versi antrean unggah
  // supaya label "Tersimpan di server / Menunggu unggah / Gagal
  // unggah" selalu jujur tanpa memuat ulang halaman.
  const [syncInfo, setSyncInfo] = useState<{
    regId: string
    phase: 'checking' | 'done' | 'error'
    error?: string
    plans: ParticipantPhotoSyncPlan[]
    downloadErrors: string[]
  } | null>(null)
  const [syncNonce, setSyncNonce] = useState(0)
  // Prefetch bulk event (daftar Aset dibuka): arsip server semua
  // peserta event + progres unduh folder yang sedang dibuka.
  // Daftar tampil seketika dari store/cache bulk; refresh latar hanya
  // strip kecil, bukan layar kosong menunggu GAS.
  const [serverItems, setServerItems] = useState<{ eventId: number; items: ServerGeneratedAsset[] }>(
    () => ({ eventId, items: peekGeneratedAssetsForEvent(eventId) ?? [] }),
  )
  const [serverRefreshing, setServerRefreshing] = useState(false)
  const [syncProgress, setSyncProgress] = useState<ParticipantSyncProgress | null>(null)
  const [queueVersion, setQueueVersion] = useState(0)
  useEffect(() => {
    // Antrean/thumb berubah beruntun: gabung jadi satu render per
    // 250 ms, jangan render ulang seluruh daftar per thumbnail.
    let timer: ReturnType<typeof setTimeout> | undefined
    const off = onGeneratedSyncChanged(() => {
      if (timer !== undefined) return
      timer = setTimeout(() => {
        timer = undefined
        setQueueVersion((v) => v + 1)
        setArchiveMarks(readLocalArchiveMarks())
      }, 250)
    })
    return () => { off(); if (timer !== undefined) clearTimeout(timer) }
  }, [])
  // Auto-update: jangan reload di tengah generate/upload berjalan.
  const anyJobGenerating = Object.values(state.autoGenerateJobs ?? {}).some((job) => job?.status === 'generating')
  useEffect(() => {
    setUpdateBusy('generate-aset', generating || anyJobGenerating)
    return () => setUpdateBusy('generate-aset', false)
  }, [generating, anyJobGenerating])
  // Preview foto besar folder peserta: ketuk thumbnail, geser antar foto.
  const [preview, setPreview] = useState<{ kind: ShareKind; index: number } | null>(null)
  const [archiving, setArchiving] = useState<string | null>(null)
  const event = getEvent(state.events, eventId)
  const template = effectiveTemplate(event, 'PARTICIPANT_FRAME')
  const approved = useMemo(() => state.registrations.filter((r) => r.eventId === eventId && isApprovedStatus(r.status)), [state.registrations, eventId])
  const generated = useMemo(
    () => (state.generatedDesigns ?? []).filter((d) => d.eventId === eventId && d.templateType === 'PARTICIPANT_FRAME'),
    [state.generatedDesigns, eventId],
  )
  const folders = useMemo(() => buildParticipantFolders(approved, generated), [approved, generated])
  const visible = useMemo(() => filterParticipantFolders(folders, query, filter, category), [folders, query, filter, category])
  const orphans = useMemo(() => orphanFramedDesigns(approved, generated), [approved, generated])
  const openFolder = openKey ? folders.find((f) => f.key === openKey) ?? null : null
  const PAGE_SIZE = 20
  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE))
  const safePage = Math.min(page, pageCount)
  const pageFolders = visible.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  // Satu bulk listGeneratedAssets per event (cache TTL/dedupe di
  // generatedArchive) untuk hitungan Ber-frame server. Thumbnail TIDAK
  // diunduh untuk semua peserta: hanya sampul baris halaman terlihat
  // (efek di bawah), folder mengunduh thumbnail fotonya sendiri.
  const approvedSignature = approved.map((r) => r.id).join(',')
  useEffect(() => {
    if (!eventId || !approved.length) return
    let alive = true
    const cached = peekGeneratedAssetsForEvent(eventId)
    if (cached) setServerItems({ eventId, items: cached })
    else setServerRefreshing(true)
    void prefetchEventFrameThumbs(eventId, approved, (items) => {
      if (alive) setServerItems({ eventId, items })
    }).finally(() => { if (alive) setServerRefreshing(false) })
    return () => { alive = false }
    // approvedSignature mewakili daftar peserta; approved sendiri
    // berubah identitas tiap hidrasi dan tidak boleh memicu ulang.
    // Cache TTL membuat kunjungan ulang dalam 60 dtk tanpa request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId, approvedSignature])

  // Indeks bulk per peserta sekali per daftar bulk (bukan filter
  // seluruh bulk per baris per render).
  const serverItemsByReg = useMemo(
    () => (serverItems.eventId === eventId
      ? indexGeneratedAssetsByRegistration(serverItems.items, approved)
      : new Map<string, ServerGeneratedAsset[]>()),
    [serverItems, eventId, approved],
  )
  /** Item arsip server satu peserta (bulk event + sinkron folder). */
  const serverItemsOf = (reg: Registration): ServerGeneratedAsset[] =>
    serverItemsByReg.get(reg.id) ?? []

  // Thumbnail sampul hanya untuk baris halaman yang sedang terlihat
  // (maks PAGE_SIZE, antrean maks 2 di generatedArchive).
  const pageThumbKey = pageFolders.map((f) => f.registration.id).join(',')
  useEffect(() => {
    if (!eventId || openKey || !pageFolders.length) return
    void prefetchEventFrameThumbs(eventId, approved, undefined, {
      thumbRegistrationIds: pageFolders.map((f) => f.registration.id),
    })
    // pageThumbKey mewakili halaman terlihat; approved/serverItems
    // tidak boleh memicu unduh ulang (ensureFrameThumbCached dedupe).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId, openKey, pageThumbKey, serverItems])

  /** Indeks foto (1-based) yang frame-nya ada di server. */
  const serverFramedIndexesOf = (reg: Registration): Set<number> => {
    const indexes = new Set<number>()
    for (const item of serverItemsOf(reg)) {
      if ((item.artifactKind || '').toUpperCase() !== 'PARTICIPANT_FRAME' || !serverAssetReady(item)) continue
      const idx = reg.photos.findIndex((ph) => ph.id === item.photoId)
      if (idx >= 0) indexes.add(idx + 1)
    }
    if (syncInfo?.regId === reg.id) {
      for (const plan of syncInfo.plans) if (plan.serverFrame) indexes.add(plan.index)
    }
    return indexes
  }
  /** Ber-frame tampil = gabungan lokal + arsip server (maks foto mentah). */
  const framedDisplayCountOf = (folder: ParticipantFolder): number => {
    const indexes = serverFramedIndexesOf(folder.registration)
    for (const design of folder.framedDesigns) indexes.add(framedPhotoIndex(design))
    return Math.min(folder.rawCount, indexes.size)
  }
  const framedCountByKey = useMemo(() => {
    const map = new Map<string, number>()
    for (const folder of folders) map.set(folder.key, framedDisplayCountOf(folder))
    return map
    // framedDisplayCountOf membaca serverItemsByReg + syncInfo di atas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folders, serverItemsByReg, syncInfo])
  /** Sampul frame server foto pertama per peserta (baris daftar). */
  const coverThumbByReg = useMemo(() => {
    const map = new Map<string, ServerGeneratedAsset>()
    for (const folder of folders) {
      const reg = folder.registration
      if (!reg.photos[0]) continue
      const cover = serverItemsOf(reg)
        .filter((item) => item.photoId === reg.photos[0]!.id
          && ((item.kind || '').toUpperCase() === 'FRAME_THUMB'
            || (item.artifactKind || '').toUpperCase() === 'FRAME_THUMB')
          && serverAssetReady(item))
        .sort((a, b) => Date.parse(b.sentAt || b.createdAt || '') - Date.parse(a.sentAt || a.createdAt || ''))[0]
      if (cover) map.set(reg.id, cover)
    }
    return map
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folders, serverItemsByReg])

  // Arsip hasil generate lintas device (2026-12-27): folder dibuka →
  // listGeneratedAssets; frame PNG server per photoId yang belum ada
  // lokal diunduh ke penyimpanan hasil lokal dan langsung tampil
  // TANPA generate ulang. Hasil lokal yang belum ada di server
  // (peserta lama) diunggah latar belakang lewat antrean persisten.
  // Sekali per folder dibuka (+ tombol coba lagi); gagal cek server
  // ditampilkan jujur dan tidak menghalangi Bagikan/generate lokal.
  const syncTried = useRef<Set<string>>(new Set())
  useEffect(() => {
    if (!openKey) { syncTried.current.clear(); setSyncInfo(null); return }
    const folder = folders.find((f) => f.key === openKey)
    if (!folder) return
    const regId = folder.registration.id
    if (syncTried.current.has(regId)) return
    syncTried.current.add(regId)
    setSyncInfo({ regId, phase: 'checking', plans: [], downloadErrors: [] })
    setSyncProgress(null)
    let alive = true
    syncParticipantGeneratedAssets(folder.registration, folder.framedDesigns, saveGeneratedDesign, (progress) => {
      if (alive) setSyncProgress(progress)
    }, { forceFreshList: syncNonce > 0 })
      .then((result) => {
        if (!alive) return
        setSyncProgress(null)
        setSyncInfo({ regId, phase: 'done', plans: result.plans, downloadErrors: result.downloadErrors })
      })
      .catch((e) => {
        if (!alive) return
        setSyncProgress(null)
        setSyncInfo({
          regId, phase: 'error', plans: [], downloadErrors: [],
          error: e instanceof Error ? e.message : 'Gagal mengecek arsip hasil generate di server.',
        })
      })
    return () => { alive = false }
    // folders/saveGeneratedDesign sengaja tidak jadi pemicu ulang:
    // sinkron sekali per folder dibuka, unduhan yang masuk mengubah
    // folders dan tidak boleh memicu cek server berulang.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openKey, syncNonce])

  const retrySync = (regId: string) => {
    syncTried.current.delete(regId)
    retryGeneratedUploads(regId)
    setSyncNonce((v) => v + 1)
  }

  // Fallback lama: arsip server belum ada (cek server selesai/gagal
  // dan frame tetap kurang) + penanda siap di server = buat ulang
  // otomatis di perangkat ini (jalur generate yang sama, dedupe
  // varian lokal). Generate ulang TIDAK jalan sebelum cek arsip
  // server selesai — frame dari perangkat lain diunduh, bukan dibuat
  // ulang. Sekali per folder dibuka; gagal = slot foto mentah +
  // tombol Buat frame, bukan percobaan berulang diam-diam.
  const autoRebuildTried = useRef<Set<string>>(new Set())
  useEffect(() => {
    if (!openKey) { autoRebuildTried.current.clear(); return }
    const folder = folders.find((f) => f.key === openKey)
    if (!folder || !folder.serverFrameReady) return
    if (folder.framedDesigns.length >= folder.rawCount) return
    if (!syncInfo || syncInfo.regId !== folder.registration.id || syncInfo.phase === 'checking') return
    // Arsip server menutup semua foto yang kurang lokal: unduh dari
    // server (tombol utama), BUKAN generate ulang.
    const missingPlans = syncInfo.plans.filter(
      (plan) => !folder.framedDesigns.some((d) => framedPhotoIndex(d) === plan.index),
    )
    if (missingPlans.length > 0 && missingPlans.every((plan) => plan.serverFrame)) return
    const job = state.autoGenerateJobs?.[frameJobKey(folder.registration.id)]
    if (job?.status === 'generating') return
    if (autoRebuildTried.current.has(folder.key)) return
    autoRebuildTried.current.add(folder.key)
    retryAutoGenerateParticipantFrame(folder.registration.id)
  }, [openKey, folders, state.autoGenerateJobs, retryAutoGenerateParticipantFrame, syncInfo])

  if (!template) return <Card><p className="text-sm text-slate-500">Template frame peserta belum tersedia.</p></Card>

  const enterFolder = (folder: ParticipantFolder) => {
    // Foto mentah TIDAK di-prefetch semua saat folder dibuka (sampai
    // 10 foto penuh berebut GAS dengan thumbnail/PNG frame): grid
    // memuat lazy per foto terlihat, Bagikan/generate mengambil
    // saat dibutuhkan (batch getPhotos tetap menggabungkan).
    setOpenKey(folder.key)
    setShareKind('framed')
    setPreview(null)
    setShareOpenKey(null)
    setFolderMenuOpen(false)
    setShowEngagement(false)
  }

  const resolvePhotoUrl = async (p: { id: string; rawPhotoUrl?: string }) => {
    if (p.rawPhotoUrl) return p.rawPhotoUrl
    return fetchPhotoDataUrl(p.id)
  }

  const renderOne = async (reg: Registration, photoUrl: string, tpl: EventTemplate = template!) => {
    const activeDesign = designForTemplate(tpl)
    if (activeDesign?.custom) {
      const setup = await loadRenderSetup(tpl)
      const tokenValues = valuesOf(reg, state, reg.childFullName)
      const values: Record<string, string> = {}
      const off = new Set(setup.disabledTokens)
      for (const [token, layer] of Object.entries(setup.mapping)) {
        if (token !== 'foto' && layer && !off.has(token) && tokenValues[token] !== undefined) values[layer] = tokenValues[token]
      }
      // Kategori diteruskan walau master tanpa layer kategori (nomor "001-K").
      if (values.kategori === undefined) values.kategori = tokenValues.kategori
      const photoSlot = setup.slots[0]
      const photoList = photoSlot?.layer ? [{ layerName: photoSlot.layer, dataUrl: photoUrl }] : []
      const disabledLayers = setup.disabledTokens.map((t) => setup.mapping[t]).filter(Boolean)
      const dataUrl = (await renderPsdPngFromParsedDetailed(setup.master, values, photoList, { fontOverrides: tpl.layoutConfig?.layerFonts, disabledLayers })).dataUrl
      return { dataUrl, photoFailed: false, usedGenericFallback: false }
    }
    // Desain resmi: input dari baris bersama (frameInputFromRow) —
    // nomor/kategori/eventLabel/tema/hadiah/biaya sama dengan generate.
    const dataUrl = await renderFramePng(frameInputFromRow(tpl, {
      key: reg.id, registrationId: reg.id, title: reg.childFullName,
      values: valuesOf(reg, state, reg.childFullName),
      photos: [photoUrl],
    }, {
      eventLabel: event ? `Event Ke-${event.eventNumber}` : undefined,
      prizes: state.prizes.filter((p) => p.eventId === eventId),
      event: event ?? null,
    }))
    return { dataUrl, photoFailed: false, usedGenericFallback: false }
  }

  const downloadAll = async (reg: Registration) => {
    setBusy(reg.id)
    try {
      const files: { name: string; dataUrl: string }[] = []
      const failedPhotos: string[] = []
      let usedFallback = false
      for (let i = 0; i < reg.photos.length; i++) {
        const p = reg.photos[i]!
        const url = await resolvePhotoUrl(p)
        if (!url) { failedPhotos.push(`foto ke-${p.photoIndex}`); continue }
        const r = await renderOne(reg, url)
        if (r.photoFailed) { failedPhotos.push(`foto ke-${p.photoIndex}`); continue }
        if (r.usedGenericFallback) usedFallback = true
        files.push({
          name: `${(participantLabelOf(reg).replace('#','') || '000')}-${reg.childFullName.replace(/\s+/g, '-')}-${String.fromCharCode(65 + i)}.png`,
          dataUrl: r.dataUrl,
        })
      }
      if (!files.length) { toast('Semua foto gagal dimuat — frame tidak dibuat.', 'error'); return }
      await downloadZip(files, `frame-${(participantLabelOf(reg).replace('#','') || '000')}-${reg.childFullName.replace(/\s+/g, '-')}.zip`)
      toast(`${files.length} frame berhasil diunduh.${failedPhotos.length ? ` Gagal: ${failedPhotos.join(', ')}.` : ''}${usedFallback ? ` ${GENERIC_FALLBACK_LABEL}.` : ''}`, failedPhotos.length || usedFallback ? 'error' : 'success')
    } catch { toast('Gagal merender frame.', 'error') }
    finally { setBusy(null) }
  }

  const downloadOne = async (reg: Registration, photo: Registration['photos'][number], index: number) => {
    setBusy(`${reg.id}-${index}`)
    try {
      const url = await resolvePhotoUrl(photo)
      if (!url) { toast('Foto gagal dimuat — frame tidak dibuat.', 'error'); return }
      const r = await renderOne(reg, url)
      if (r.photoFailed) { toast('Foto gagal dimuat — frame tidak dibuat.', 'error'); return }
      downloadDataUrl(r.dataUrl, `${(participantLabelOf(reg).replace('#','') || '000')}-${reg.childFullName.replace(/\s+/g, '-')}-${String.fromCharCode(65 + index)}.png`)
      toast(
        r.usedGenericFallback
          ? `${GENERIC_FALLBACK_LABEL} — frame tetap diunduh.`
          : 'Frame berhasil diunduh — cek folder Unduhan di perangkat.',
        r.usedGenericFallback ? 'info' : 'success',
      )
    } catch { toast('Gagal merender frame.', 'error') }
    finally { setBusy(null) }
  }

  const generateAll = async () => {
    if (!templateHasMaster(template)) { toast('Template ini belum memakai master PSD.', 'error'); return }
    if (!approved.length) { toast('Belum ada peserta terdaftar.', 'error'); return }
    setGenerating(true)
    setSummary('')
    try {
      const resolvedRegs = await resolveRegistrationPhotos(approved)
      const resolvedState = {
        ...state,
        registrations: state.registrations.map((r) => resolvedRegs.find((x) => x.id === r.id) ?? r),
      }
      const { rows, skipped } = buildRowsDetailed(resolvedState, eventId, 'PARTICIPANT_FRAME')
      const { files, failed, warnings } = await generateType(template, rows, saveGeneratedDesign, (d, t, title) => {
        setProgress(`${d}/${t} · ${title}`)
      }, {
        actor: state.currentUser?.name ?? state.currentUser?.email ?? 'staf',
        prizes: state.prizes.filter((p) => p.eventId === eventId),
        event: event ?? null,
      })
      if (files.length) await downloadTypeZip('PARTICIPANT_FRAME', files)
      const parts = [
        `${files.length}/${rows.length} berhasil`,
        failed.length ? `gagal: ${failed.join(', ')}` : '',
        skipped.length ? `dilewati: ${skipped.map((s) => s.title).join(', ')}` : '',
        warnings.length ? `peringatan: ${warnings.join('; ')}` : '',
      ].filter(Boolean)
      setSummary(parts.join(' · '))
      toast(`${files.length} desain berhasil digenerate.`, failed.length ? 'error' : 'success')
    } catch (error) {
      setSummary(error instanceof Error ? error.message : 'Gagal generate.')
      toast('Gagal generate.', 'error')
    } finally {
      setGenerating(false); setProgress('')
    }
  }

  const downloadDesign = async (design: GeneratedDesign) => {
    const url = await resolveArtwork(design.pngKey)
    if (url) downloadDataUrl(url, `${design.title.replace(/\s+/g, '-')}-${design.templateType.toLowerCase()}.png`)
  }

  const downloadPsd = async (design: GeneratedDesign) => {
    if (!design.psdKey) return
    const url = await resolveArtwork(design.psdKey)
    if (url) downloadDataUrl(url, `${design.title.replace(/\s+/g, '-')}.psd`)
  }

  const copyCaption = async (reg: Registration): Promise<boolean> => {
    if (!event) return false
    try {
      await navigator.clipboard?.writeText(buildParticipantCaption(reg, event))
      return true
    } catch {
      return false
    }
  }

  const archiveDesign = async (design: GeneratedDesign, groupName: string) => {
    // Frame peserta: antrean unggah lintas device yang sama (frame +
    // PSD, photoId + thumbBase64) — statusnya tampil di folder,
    // tombol ini tidak menunggu unggah selesai.
    const reg = design.registrationId
      ? state.registrations.find((r) => r.id === design.registrationId)
      : undefined
    if (reg && design.templateType === 'PARTICIPANT_FRAME') {
      enqueueParticipantDesignUploads(reg, design, `${design.title} · ${groupName}`)
      retryGeneratedUploads(reg.id)
      toast('Hasil diantrekan untuk diunggah ke server — statusnya tampil di folder peserta.', 'info')
      return
    }
    setArchiving(design.id)
    try {
      const res = await archiveGeneratedDesign(design, `${design.title} · ${groupName}`)
      setArchiveMarks(readLocalArchiveMarks())
      toast(res.message, res.status === 'SENT' ? 'success' : 'error')
    } finally {
      setArchiving(null)
    }
  }

  // --- Bagikan dari folder peserta ---
  const openShare = (folder: ParticipantFolder) => {
    const opening = shareOpenKey !== folder.key
    setShareOpenKey(opening ? folder.key : null)
    if (opening) {
      // Jenis mengikuti saklar Mentah/Ber-frame (bawaan Ber-frame);
      // bawaan semua foto tercentang.
      setShareChecked(Object.fromEntries(folder.registration.photos.map((_, i) => [`${folder.key}:${i}`, true])))
    }
  }

  // Override kind/checked: tombol "Bagikan untuk IG" di daftar peserta
  // membagikan semua foto ber-frame tanpa bergantung state panel centang
  // folder (yang belum tentu pernah dibuka). Tanpa override, perilaku
  // panel folder seperti semula.
  type ShareOverride = { kind?: ShareKind; checked?: Record<string, boolean> | 'all' }

  const collectShareFiles = async (folder: ParticipantFolder, override?: ShareOverride): Promise<{ name: string; dataUrl: string }[]> => {
    const kind = override?.kind ?? shareKind
    const checked = override?.checked ?? shareChecked
    const reg = folder.registration
    const base = `${(participantLabelOf(reg).replace('#','') || '000')}-${reg.childFullName.replace(/\s+/g, '-')}`
    const files: { name: string; dataUrl: string }[] = []
    const failed: string[] = []
    for (let i = 0; i < reg.photos.length; i++) {
      if (checked !== 'all' && !checked[`${folder.key}:${i}`]) continue
      const photo = reg.photos[i]!
      try {
        if (kind === 'raw') {
          const url = await resolvePhotoUrl(photo)
          if (!url) { failed.push(`foto ${i + 1}`); continue }
          files.push({ name: `${base}-mentah-${i + 1}.${extOf(url)}`, dataUrl: url })
        } else {
          // Ber-frame: hasil tersimpan bila ada; bila belum digenerate,
          // dibuat saat itu juga dengan mesin yang sama (tidak mengarang).
          const design = folder.framedDesigns.find((d) => framedPhotoIndex(d) === i + 1)
          const stored = design ? await resolveArtwork(design.pngKey) : undefined
          if (stored) {
            files.push({ name: `${base}-berframe-${i + 1}.png`, dataUrl: stored })
          } else {
            const url = await resolvePhotoUrl(photo)
            if (!url) { failed.push(`foto ${i + 1}`); continue }
            const r = await renderOne(reg, url)
            files.push({ name: `${base}-berframe-${i + 1}.png`, dataUrl: r.dataUrl })
          }
        }
      } catch {
        failed.push(`foto ${i + 1}`)
      }
    }
    if (failed.length) toast(`Gagal menyiapkan ${failed.join(', ')} — sisanya tetap diproses.`, 'error')
    return files
  }

  const shareFolder = async (folder: ParticipantFolder, mode: 'share' | 'zip', override?: ShareOverride) => {
    const kind = override?.kind ?? shareKind
    const checked = override?.checked ?? shareChecked
    const reg = folder.registration
    const selected = checked === 'all' ? reg.photos.length : reg.photos.filter((_, i) => checked[`${folder.key}:${i}`]).length
    if (!selected) { toast('Centang dulu foto yang mau dibagikan.', 'error'); return }
    setSharing(true)
    setSharingKey(folder.key)
    try {
      const captionCopied = await copyCaption(reg)
      const files = await collectShareFiles(folder, override)
      if (!files.length) { toast('Tidak ada foto yang berhasil disiapkan.', 'error'); return }
      const zipName = `${(participantLabelOf(reg).replace('#','') || '000')}-${reg.childFullName.replace(/\s+/g, '-')}-${kind === 'framed' ? 'berframe' : 'mentah'}.zip`
      if (mode === 'zip') {
        await downloadZip(files, zipName)
        toast(`${files.length} foto ${kind === 'framed' ? 'ber-frame' : 'mentah'} diunduh sebagai ZIP.${captionCopied ? ' Caption tersalin — tempel manual di Instagram.' : ' Caption gagal disalin — pakai tombol Caption.'}`, 'success')
        return
      }
      const caption = event ? buildParticipantCaption(reg, event) : ''
      // Satu per satu (PNG penuh, anti force close v164), bukan Promise.all.
      const shareFiles = await mapWithConcurrency(files, GENERATED_PNG_CONCURRENCY, async (f) => new File([await dataUrlToBlob(f.dataUrl)], f.name, { type: f.name.endsWith('.png') ? 'image/png' : 'image/jpeg' }))
      const nav = navigator as Navigator & {
        canShare?: (data: { files?: File[] }) => boolean
        share?: (data: { files?: File[]; text?: string; title?: string }) => Promise<void>
      }
      if (nav.share && nav.canShare?.({ files: shareFiles })) {
        try {
          await nav.share({ files: shareFiles, text: caption, title: `Foto ${reg.childFullName}` })
          toast(`Menu bagikan dibuka.${captionCopied ? ' Caption sudah tersalin — tempel manual bila aplikasi tujuan tidak mengisinya.' : ''}`, 'success')
          return
        } catch (e) {
          if (e instanceof DOMException && e.name === 'AbortError') { toast('Bagikan dibatalkan.', 'info'); return }
          // Jatuh ke ZIP di bawah — jujur, bukan diam.
        }
      }
      await downloadZip(files, zipName)
      toast(`Browser ini tidak mendukung bagikan file langsung — ${files.length} foto diunduh sebagai ZIP, unggah dari folder Unduhan.${captionCopied ? ' Caption tersalin untuk ditempel manual.' : ''}`, 'info')
    } finally {
      setSharing(false)
      setSharingKey(null)
    }
  }

  // Aksi utama daftar peserta: semua foto ber-frame + caption tersalin,
  // Web Share bila didukung, jatuh ke ZIP jujur (di dalam shareFolder).
  const shareAllFramedToIg = (folder: ParticipantFolder) => {
    if (!folder.registration.photos.length) { toast('Peserta ini belum punya foto untuk dibagikan.', 'error'); return }
    void shareFolder(folder, 'share', { kind: 'framed', checked: 'all' })
  }

  const engagementOf = (reg: Registration) => engagement[reg.id] ?? { likes: reg.likes ?? 0, comments: reg.comments ?? 0 }
  const webShareSupported = typeof navigator !== 'undefined' && 'share' in navigator

  const notPostedCount = folders.filter((f) => !f.posted).length
  const frameReadyCount = folders.filter((f) => f.frameComplete).length

  const menuItemClass = 'flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm font-semibold text-slate-700 hover:bg-brand-50 disabled:opacity-50'

  // ---------- Folder peserta (tiga tombol besar) ----------
  if (openFolder) {
    const folder = openFolder
    const reg = folder.registration
    const job = state.autoGenerateJobs?.[frameJobKey(reg.id)]
    const jobRunning = job?.status === 'generating'
    const showRetry = folder.framedDesigns.length < folder.rawCount
    const firstDesign = folder.framedDesigns[0]
    // Status arsip server peserta ini (jujur, per peserta + per foto).
    const syncQueue = readGeneratedUploadQueue().filter((e) => e.registrationId === reg.id)
    const syncPlans = syncInfo?.regId === reg.id ? syncInfo.plans : []
    const syncStatus = syncInfo?.regId === reg.id && syncInfo.phase === 'checking'
      ? { kind: 'waiting' as const, label: 'Mengecek hasil generate di server…' }
      : syncInfo?.regId === reg.id && syncInfo.phase === 'error'
        ? { kind: 'failed' as const, label: `Gagal cek server: ${syncInfo.error ?? 'sebab tidak diketahui'}` }
        : participantSyncStatus(syncPlans, syncQueue, readGeneratedServerMarks())
    const photoStatusOf = (index: number) => {
      const plan = syncPlans.find((p) => p.index === index)
      return plan ? photoSyncStatus(plan, syncQueue, readGeneratedServerMarks()) : null
    }
    const framedDisplayCount = framedDisplayCountOf(folder)
    const localFrameComplete = folder.rawCount > 0 && folder.framedDesigns.length >= folder.rawCount
    const serverFramedIndexes = serverFramedIndexesOf(reg)
    const missingIndexes = reg.photos.map((_, i) => i + 1)
      .filter((index) => !folder.framedDesigns.some((d) => framedPhotoIndex(d) === index))
    const serverCoversMissing = missingIndexes.length > 0
      && missingIndexes.every((index) => serverFramedIndexes.has(index))
    const syncChecking = syncInfo?.regId === reg.id && syncInfo.phase === 'checking'
    const usiaText = (reg.ageDisplay || '').trim()
      || (hasManualAge(reg) ? manualAgeTextOf(reg).replace(/^Usia:\s*/i, '') : '')
    const igText = (reg.instagramHandle || '').trim()
    const coverThumbItem = serverItemsOf(reg).find((item) =>
      (item.kind || '').toUpperCase() === 'FRAME_THUMB' && reg.photos[0] && item.photoId === reg.photos[0].id)
      ?? syncPlans.find((plan) => plan.index === 1)?.serverThumb
    return (
      <div className="space-y-3">
        <Card>
          {/* Header folder peserta: nama judul jelas, chip
              FREE/nomor + kategori + status tidak bertumpuk, sampul
              kecil, baris info berlabel — tidak terpotong di HP. */}
          <div className="flex items-start gap-2">
            <button type="button" onClick={() => setOpenKey(null)} aria-label="Kembali ke daftar peserta" className="app-press flex min-h-11 shrink-0 items-center gap-1 rounded-xl border border-[var(--line)] bg-white px-2.5 text-sm font-bold text-brand-700">
              <ArrowLeft size={16} /> Peserta
            </button>
            <div className="relative ml-auto shrink-0">
              <button type="button" aria-label="Menu lain folder peserta" aria-haspopup="menu" aria-expanded={folderMenuOpen} onClick={() => setFolderMenuOpen((v) => !v)} className="app-press flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-brand-50 hover:text-brand-700">
                <MoreVertical size={18} />
              </button>
              {folderMenuOpen && (
                <div role="menu" aria-label="Menu lain" className="absolute right-0 top-12 z-20 w-64 overflow-hidden rounded-2xl border border-[var(--line)] bg-white shadow-[0_16px_40px_-16px_rgba(94,20,46,0.45)]">
                  <button type="button" role="menuitem" className={menuItemClass} onClick={async () => { setFolderMenuOpen(false); const ok = await copyCaption(reg); toast(ok ? 'Caption Pusat Teks aktif disalin — tempel manual di Instagram.' : 'Gagal menyalin caption.', ok ? 'success' : 'error') }}>
                    <ClipboardCopy size={15} /> Salin caption
                  </button>
                  <button type="button" role="menuitem" className={menuItemClass} disabled={busy === reg.id} onClick={() => { setFolderMenuOpen(false); void downloadAll(reg) }}>
                    {busy === reg.id ? <Loader2 size={15} className="animate-spin" /> : <Package size={15} />} Unduh ZIP ber-frame
                  </button>
                  <button type="button" role="menuitem" className={menuItemClass} onClick={() => { setFolderMenuOpen(false); const res = retryAutoGenerateParticipantFrame(reg.id); toast(res.message, res.ok ? 'success' : 'error') }}>
                    <RefreshCw size={15} /> Generate frame yang belum ada
                  </button>
                  <button type="button" role="menuitem" className={menuItemClass} onClick={() => { setFolderMenuOpen(false); setEditDataOpen(true) }}>
                    <Pencil size={15} /> Edit data peserta
                  </button>
                  <button type="button" role="menuitem" className={menuItemClass} onClick={() => { setFolderMenuOpen(false); setForceRegenOpen(true) }}>
                    <RefreshCw size={15} /> Generate ulang paksa
                  </button>
                  {jobRunning && (
                    <button type="button" role="menuitem" className={menuItemClass} onClick={() => { setFolderMenuOpen(false); const res = cancelGenerateParticipantFrame(reg.id); toast(res.message, res.ok ? 'success' : 'error') }}>
                      <Trash2 size={15} /> Batalkan generate
                    </button>
                  )}
                  <button type="button" role="menuitem" className={menuItemClass} onClick={() => { setFolderMenuOpen(false); setShowEngagement((v) => !v) }}>
                    <Heart size={15} /> Interaksi IG (like/komentar)
                  </button>
                </div>
              )}
            </div>
          </div>
          <div className="mt-2 flex items-start gap-3">
            {reg.photos[0] && (
              coverThumbItem
                ? <ServerFrameThumb registrationId={reg.id} photoId={reg.photos[0].id} archiveId={coverThumbItem.archiveId} alt={`Sampul frame ${reg.childFullName}`} className="h-14 w-14 shrink-0 rounded-xl border border-slate-200 object-cover" version={queueVersion} fallback={<PhotoImg photoId={reg.photos[0].id} src={reg.photos[0].rawPhotoUrl} alt={`Foto ${reg.childFullName}`} className="h-14 w-14 shrink-0 rounded-xl border border-slate-200 object-cover" />} />
                : <PhotoImg photoId={reg.photos[0].id} src={reg.photos[0].rawPhotoUrl} alt={`Foto ${reg.childFullName}`} className="h-14 w-14 shrink-0 rounded-xl border border-slate-200 object-cover" />
            )}
            <div className="min-w-0 flex-1">
              <h2 className="break-words text-base font-bold leading-snug text-slate-900">{reg.childFullName}</h2>
              <p className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span className="shrink-0 whitespace-nowrap rounded-full bg-brand-700 px-2.5 py-1 text-[11px] font-bold text-white">{participantLabelOf(reg) || '#000'}</span>
                <span className="shrink-0 whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700">{categoryLabel(reg.category)}</span>
                <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold ${folder.posted ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{folder.posted ? 'Sudah posting' : 'Belum posting'}</span>
                {reg.frameNeedsRegenerate && <span className="shrink-0 whitespace-nowrap rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 ring-1 ring-amber-200">Frame perlu generate ulang</span>}
                {reg.isWinner && <span className="shrink-0 whitespace-nowrap rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 ring-1 ring-amber-200">Pemenang · snapshot beku</span>}
              </p>
            </div>
          </div>
          <dl className="mt-3 grid grid-cols-1 gap-1 rounded-xl bg-slate-50 px-3 py-2 text-xs min-[420px]:grid-cols-3">
            <div className="flex min-w-0 gap-1.5 min-[420px]:flex-col min-[420px]:gap-0">
              <dt className="shrink-0 font-bold text-slate-500">Usia</dt>
              <dd className="min-w-0 break-words font-semibold text-slate-800">{usiaText || '—'}</dd>
            </div>
            <div className="flex min-w-0 gap-1.5 min-[420px]:flex-col min-[420px]:gap-0">
              <dt className="shrink-0 font-bold text-slate-500">Domisili</dt>
              <dd className="min-w-0 break-words font-semibold text-slate-800">{(reg.domicile || '').trim() || '—'}</dd>
            </div>
            <div className="flex min-w-0 gap-1.5 min-[420px]:flex-col min-[420px]:gap-0">
              <dt className="shrink-0 font-bold text-slate-500">Instagram</dt>
              <dd className="min-w-0 break-all font-semibold text-slate-800">{igText ? (igText.startsWith('@') ? igText : `@${igText}`) : '—'}</dd>
            </div>
          </dl>
          <p className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-slate-500">
            <span className="shrink-0 whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 font-semibold">Mentah {folder.rawCount}</span>
            <span className="shrink-0 whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 font-semibold">Ber-frame {framedDisplayCount}/{folder.rawCount}</span>
          </p>

          {/* Aksi utama di atas, tepat sesudah kepala folder: Bagikan
              untuk IG paling menonjol tanpa scroll; panel centang
              membuka tepat di bawahnya. */}
          <div className="mt-3 grid gap-2">
            {localFrameComplete ? (
              <button type="button" onClick={() => openShare(folder)} aria-expanded={shareOpenKey === folder.key} className="app-press flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-brand-700 px-4 text-base font-bold text-white shadow-[0_10px_24px_-12px_rgba(94,20,46,0.7)]">
                <Share2 size={19} /> Bagikan / Unduh untuk IG
              </button>
            ) : serverCoversMissing ? (
              <button type="button" disabled={syncChecking} onClick={() => retrySync(reg.id)} className="app-press flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-brand-700 px-4 text-base font-bold text-white shadow-[0_10px_24px_-12px_rgba(94,20,46,0.7)] disabled:opacity-70">
                {syncChecking
                  ? <><Loader2 size={19} className="animate-spin" /> Mengunduh frame dari server…</>
                  : <><Download size={19} /> Unduh frame dari server</>}
              </button>
            ) : syncChecking ? (
              <button type="button" disabled className="app-press flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-brand-700 px-4 text-base font-bold text-white opacity-70 shadow-[0_10px_24px_-12px_rgba(94,20,46,0.7)]">
                <Loader2 size={19} className="animate-spin" /> Mengecek arsip frame di server…
              </button>
            ) : (
              <button type="button" onClick={() => { const res = retryAutoGenerateParticipantFrame(reg.id); toast(res.message, res.ok ? 'success' : 'error') }} className="app-press flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-brand-700 px-4 text-base font-bold text-white shadow-[0_10px_24px_-12px_rgba(94,20,46,0.7)]">
                {jobRunning
                  ? <><Loader2 size={19} className="animate-spin" /> Sedang membuat frame…</>
                  : <><Sparkles size={19} /> Generate frame</>}
              </button>
            )}
            <div className="grid grid-cols-3 gap-2">
              <button type="button" disabled={folder.posted} onClick={async () => { const res = await markPosted(reg.id); toast(res.ok ? `${res.message} Frame dibuat otomatis bila belum ada.` : res.message, res.ok ? 'success' : 'error') }} className="app-press flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-brand-700 bg-white px-3 text-sm font-bold text-brand-700 disabled:border-emerald-200 disabled:bg-emerald-50 disabled:text-emerald-700">
                {folder.posted ? <><Check size={17} /> Sudah Diposting</> : 'Tandai Diposting'}
              </button>
              <button type="button" onClick={() => {
                // Edit LANGSUNG membuka editor (2026-12-17): frame yang
                // belum ada di perangkat ini tidak lagi digenerate dulu
                // (persiapan itu bisa >60 dtk di HP) — editor Craft
                // memuat desain + token + foto peserta langsung, aset
                // tercipta saat Simpan di editor.
                if (reg.photos.length > 1) setEditPickerOpen(true)
                else setEditingDesign(firstDesign ?? participantFrameEditDesign(reg, 1))
              }} className="app-press flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-slate-200 bg-white px-3 text-sm font-bold text-slate-700">
                <Pencil size={17} /> Edit
              </button>
              <button type="button" onClick={() => setEditDataOpen(true)} className="app-press flex min-h-14 items-center justify-center gap-1.5 rounded-2xl border-2 border-brand-100 bg-brand-50 px-2 text-sm font-bold text-brand-800">
                <Pencil size={16} /> Edit data
              </button>
            </div>
          </div>

          <div className={`mt-3 flex flex-wrap items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium ${syncStatus.kind === 'failed' ? 'bg-rose-50 text-rose-800' : syncStatus.kind === 'server' ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}>
            <Archive size={14} className="shrink-0" />
            <span className="min-w-0 flex-1 break-words">
              Hasil generate: {syncStatus.label}
              {syncInfo?.regId === reg.id && syncInfo.downloadErrors.length > 0
                ? ` · Gagal unduh dari server — ${syncInfo.downloadErrors.join('; ')}`
                : ''}
            </span>
            {(syncStatus.kind === 'failed' || (syncInfo?.regId === reg.id && syncInfo.downloadErrors.length > 0)) && (
              <Button size="sm" variant="ghost" onClick={() => retrySync(reg.id)}>
                <RefreshCw size={13} /> Coba lagi
              </Button>
            )}
          </div>

          {syncProgress && syncProgress.total > 0 && (
            <div className="mt-2" role="status" aria-label="Progres unduh arsip frame">
              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-600">
                <span className="flex min-w-0 items-center gap-1.5">
                  <Loader2 size={12} className="shrink-0 animate-spin text-brand-700" />
                  <span className="truncate">{syncProgress.phase === 'thumb' ? 'Mengunduh thumbnail frame' : 'Mengunduh frame dari server'}</span>
                </span>
                <span className="shrink-0">{syncProgress.done}/{syncProgress.total}</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-brand-700 transition-all" style={{ width: `${Math.round((syncProgress.done / syncProgress.total) * 100)}%` }} />
              </div>
            </div>
          )}

          <div className="mt-3 flex items-center justify-between gap-2">
            <div className="flex rounded-xl bg-slate-100 p-1" role="radiogroup" aria-label="Jenis foto">
              <button type="button" role="radio" aria-checked={shareKind === 'framed'} onClick={() => setShareKind('framed')} className={`min-h-9 rounded-lg px-3 text-xs font-bold ${shareKind === 'framed' ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-500'}`}>Ber-frame</button>
              <button type="button" role="radio" aria-checked={shareKind === 'raw'} onClick={() => setShareKind('raw')} className={`min-h-9 rounded-lg px-3 text-xs font-bold ${shareKind === 'raw' ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-500'}`}>Mentah</button>
            </div>
            <span className="text-[11px] text-slate-400">{shareKind === 'framed' ? `Ber-frame ${framedDisplayCount}/${folder.rawCount}` : `Mentah ${folder.rawCount} foto`}</span>
          </div>


          {shareOpenKey === folder.key && (
            <div className="mt-3 space-y-2 rounded-2xl border border-brand-100 bg-brand-50/60 p-3">
              <p className="text-xs font-bold text-brand-800">Bagikan foto {shareKind === 'framed' ? 'ber-frame' : 'mentah'} — centang yang mau dikirim</p>
              <div className="flex flex-wrap gap-2">
                {reg.photos.map((p, i) => {
                  const checked = !!shareChecked[`${folder.key}:${i}`]
                  const hasFramed = folder.framedDesigns.some((d) => framedPhotoIndex(d) === i + 1)
                  return (
                    <label key={p.id} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-3 text-xs font-semibold ring-1 ${checked ? 'bg-white text-brand-800 ring-brand-300' : 'bg-white/60 text-slate-500 ring-slate-200'}`}>
                      <input type="checkbox" checked={checked} onChange={(e) => setShareChecked((prev) => ({ ...prev, [`${folder.key}:${i}`]: e.target.checked }))} className="h-4 w-4 accent-[#7c1d3e]" />
                      Foto {i + 1}{shareKind === 'framed' && !hasFramed ? ' · frame dibuat saat dibagikan' : ''}
                    </label>
                  )
                })}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void shareFolder(folder, 'share')} disabled={sharing}>
                  {sharing ? <Loader2 size={15} className="animate-spin" /> : <Share2 size={15} />} {webShareSupported ? 'Bagikan…' : 'Bagikan (unduh ZIP)'}
                </Button>
                <Button variant="ghost" onClick={() => void shareFolder(folder, 'zip')} disabled={sharing}><Package size={15} /> Unduh ZIP</Button>
                <Button variant="ghost" onClick={async () => { const ok = await copyCaption(reg); toast(ok ? 'Caption tersalin — tempel manual di Instagram.' : 'Gagal menyalin caption.', ok ? 'success' : 'error') }}><ClipboardCopy size={15} /> Salin caption</Button>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-500">Caption otomatis tersalin. Web tidak bisa posting langsung ke Instagram: pilih Instagram di menu bagikan bila muncul lalu tempel caption; bila tidak ada, foto terunduh ZIP untuk diunggah manual.</p>
            </div>
          )}

          {(job || showRetry) && (
            <div className={`mt-3 flex flex-wrap items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium ${job?.status === 'failed' ? 'bg-rose-50 text-rose-800' : jobRunning ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-800'}`}>
              <span className="min-w-0 flex-1">
                {jobRunning
                  ? 'Sedang membuat frame di perangkat ini…'
                  : job?.status === 'failed'
                    ? 'Frame belum berhasil dibuat di perangkat ini. Ketuk Buat frame untuk mencoba lagi.'
                    : `Ber-frame ${folder.framedDesigns.length}/${folder.rawCount} di perangkat ini.`}
              </span>
              {jobRunning && (
                <Button size="sm" variant="ghost" onClick={() => { const res = cancelGenerateParticipantFrame(reg.id); toast(res.message, res.ok ? 'success' : 'error') }}>
                  Batalkan
                </Button>
              )}
              {showRetry && !jobRunning && (
                <Button size="sm" variant="ghost" onClick={() => { const res = retryAutoGenerateParticipantFrame(reg.id); toast(res.message, res.ok ? 'success' : 'error') }}>
                  <RefreshCw size={13} /> Buat frame
                </Button>
              )}
            </div>
          )}

          {shareKind === 'raw' ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {reg.photos.map((p, i) => (
                <div key={p.id} className="group relative">
                  <button type="button" onClick={() => setPreview({ kind: 'raw', index: i })} aria-label={`Preview foto mentah ${i + 1}`} className="block">
                    <PhotoImg photoId={p.id} src={p.rawPhotoUrl} alt={`Foto mentah ${p.photoIndex} ${reg.childFullName}`} className="h-24 w-20 rounded-xl border border-slate-200 object-cover" />
                  </button>
                  <button title="Unduh frame foto ini" disabled={busy === `${reg.id}-${i}`} onClick={() => downloadOne(reg, p, i)} className="absolute inset-x-1 bottom-1 flex items-center justify-center gap-1 rounded-md bg-slate-900/70 px-1 py-1 text-[11px] font-semibold text-white disabled:opacity-70">
                    {busy === `${reg.id}-${i}` ? <><Loader2 size={12} className="animate-spin" /> Membuat…</> : <><Download size={12} /> Frame</>}
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {reg.photos.map((photo, i) => {
                const design = folder.framedDesigns.find((d) => framedPhotoIndex(d) === i + 1)
                if (!design) {
                  // Slot foto yang frame penuhnya belum ada di perangkat
                  // ini: thumbnail frame server dari cache langsung
                  // tampil; arsip server ada = label Mengunduh frame
                  // (bukan Frame belum dibuat) + tombol unduh server.
                  const plan = syncPlans.find((pl) => pl.index === i + 1)
                  const thumbItem = plan?.serverThumb ?? serverItemsOf(reg).find((item) =>
                    (item.kind || '').toUpperCase() === 'FRAME_THUMB' && item.photoId === photo.id)
                  const frameOnServer = !!plan?.serverFrame || serverFramedIndexes.has(i + 1)
                  return (
                    <div key={photo.id} className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                      {thumbItem
                        ? <ServerFrameThumb registrationId={reg.id} photoId={photo.id} archiveId={thumbItem.archiveId} alt={`Frame foto ${i + 1} ${reg.childFullName}`} className="aspect-square w-full object-cover" version={queueVersion} fallback={<PhotoImg photoId={photo.id} src={photo.rawPhotoUrl} alt={`Foto ${i + 1} ${reg.childFullName}`} className="aspect-square w-full object-cover opacity-80" />} />
                        : <PhotoImg photoId={photo.id} src={photo.rawPhotoUrl} alt={`Foto ${i + 1} ${reg.childFullName}`} className="aspect-square w-full object-cover opacity-80" />}
                      <div className="space-y-1.5 p-2">
                        <p className="text-[11px] font-bold text-slate-700">Foto {i + 1}</p>
                        {photoStatusOf(i + 1) && photoStatusOf(i + 1)!.kind !== 'missing' && (
                          <p className={`break-words text-[11px] font-semibold ${photoStatusOf(i + 1)!.kind === 'failed' ? 'text-rose-700' : photoStatusOf(i + 1)!.kind === 'server' ? 'text-emerald-700' : 'text-amber-700'}`}>
                            {photoStatusOf(i + 1)!.label}
                          </p>
                        )}
                        {frameOnServer ? (
                          <>
                            <p className="flex items-center gap-1.5 text-[11px] font-semibold text-brand-700">
                              {syncChecking && <Loader2 size={13} className="shrink-0 animate-spin" />}
                              Mengunduh frame dari server…
                            </p>
                            {!syncChecking && (
                              <Button size="sm" variant="ghost" className="w-full" onClick={() => retrySync(reg.id)}>
                                <Download size={13} /> Unduh frame dari server
                              </Button>
                            )}
                          </>
                        ) : jobRunning ? (
                          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-700"><Loader2 size={13} className="animate-spin" /> Sedang dibuat…</p>
                        ) : (
                          <>
                            <p className="text-[11px] leading-snug text-slate-500">{job?.status === 'failed' ? 'Frame belum berhasil dibuat.' : 'Frame belum dibuat di perangkat ini.'}</p>
                            <Button size="sm" variant="ghost" className="w-full" onClick={() => { const res = retryAutoGenerateParticipantFrame(reg.id); toast(res.message, res.ok ? 'success' : 'error') }}>
                              <RefreshCw size={13} /> Buat frame
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  )
                }
                const di = [...folder.framedDesigns].sort((a, b) => framedPhotoIndex(a) - framedPhotoIndex(b)).findIndex((d) => d.id === design.id)
                return (
                <div key={design.id} className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                  <GeneratedThumb pngKey={design.pngKey} alt={`Ber-frame — ${design.title}`} className="aspect-square w-full object-cover" onPreview={() => setPreview({ kind: 'framed', index: di })} />
                  <div className="space-y-1.5 p-2">
                    <p className="flex flex-wrap items-center gap-1 text-[11px] font-bold text-slate-700">
                      Foto {framedPhotoIndex(design)}
                      <Badge tone={design.psdStatus === 'ready' ? 'green' : design.psdStatus === 'failed' ? 'red' : 'amber'}>{design.psdStatus === 'none' ? 'PNG siap' : `PSD: ${design.psdStatus === 'ready' ? 'siap' : design.psdStatus === 'failed' ? 'gagal' : 'menunggu'}`}</Badge>
                      {archiveMarks[design.id] && <Badge tone={archiveMarks[design.id].status === 'SENT' ? 'green' : archiveMarks[design.id].status === 'FAILED' ? 'red' : 'slate'}>Arsip: {archiveMarks[design.id].status === 'SENT' ? 'terkirim' : archiveMarks[design.id].status === 'FAILED' ? 'gagal' : 'dilewati'}</Badge>}
                    </p>
                    {photoStatusOf(framedPhotoIndex(design)) && (
                      <p className={`break-words text-[11px] font-semibold ${photoStatusOf(framedPhotoIndex(design))!.kind === 'failed' ? 'text-rose-700' : photoStatusOf(framedPhotoIndex(design))!.kind === 'server' ? 'text-emerald-700' : 'text-amber-700'}`}>
                        {photoStatusOf(framedPhotoIndex(design))!.label}
                      </p>
                    )}
                    <div className="grid grid-cols-2 gap-1.5">
                      <Button size="sm" variant="ghost" className="min-w-0 px-1" onClick={() => setEditingDesign(design)}><Pencil size={13} /> Edit</Button>
                      <Button size="sm" variant="ghost" className="min-w-0 px-1" onClick={() => void downloadDesign(design)}><Download size={13} /> PNG</Button>
                      {design.psdKey && <Button size="sm" variant="ghost" className="min-w-0 px-1" onClick={() => void downloadPsd(design)}><Download size={13} /> PSD</Button>}
                      <Button size="sm" variant="ghost" className="min-w-0 px-1" disabled={archiving === design.id} onClick={() => void archiveDesign(design, reg.childFullName)}>
                        {archiving === design.id ? <Loader2 size={13} className="animate-spin" /> : <Archive size={13} />}
                        {archiveMarks[design.id]?.status === 'FAILED' ? 'Ulangi' : 'Arsip'}
                      </Button>
                      <Button size="sm" variant="ghost" className="min-w-0 px-1" aria-label={`Hapus Foto ${framedPhotoIndex(design)}`} onClick={() => { removeGeneratedDesign(design.id); toast('Hasil dihapus.') }}><Trash2 size={13} /> Hapus</Button>
                    </div>
                  </div>
                </div>
                )
              })}
            </div>
            <p className="mt-1 text-[11px] text-slate-400">Ketuk foto untuk preview besar (geser antar foto).</p>
            </>
          )}

          {showEngagement && (
            <div className="mt-3 flex flex-wrap items-end gap-3 rounded-xl bg-slate-50 px-3 py-2">
              <span className="flex items-center gap-1 text-xs font-semibold text-slate-600"><Heart size={13} className="text-rose-500" /> Interaksi IG (Best Popular)</span>
              <Input label="Like" type="number" min={0} className="w-24" value={engagementOf(reg).likes} onChange={(e) => setEngagement((prev) => ({ ...prev, [reg.id]: { ...engagementOf(reg), likes: Number(e.target.value) } }))} />
              <Input label="Komentar" type="number" min={0} className="w-24" value={engagementOf(reg).comments} onChange={(e) => setEngagement((prev) => ({ ...prev, [reg.id]: { ...engagementOf(reg), comments: Number(e.target.value) } }))} />
              <Button size="sm" variant="ghost" onClick={async () => { const v = engagementOf(reg); const res = await updateEngagement(reg.id, v.likes, v.comments); toast(res.message, res.ok ? 'success' : 'error') }}>Simpan</Button>
              <span className="flex items-center gap-1 text-xs text-slate-500"><MessageCircle size={13} /> Total {totalEngagement(engagementOf(reg))}</span>
            </div>
          )}

        </Card>
        {preview && (() => {
          const framedSorted = [...folder.framedDesigns].sort((a, b) => framedPhotoIndex(a) - framedPhotoIndex(b))
          const items: PhotoPreviewItem[] = preview.kind === 'framed'
            ? framedSorted.map((design) => ({
              id: design.id,
              title: `Foto ${framedPhotoIndex(design)} ber-frame — ${reg.childFullName}`,
              subtitle: `${design.designLabel ? `Desain ${design.designLabel} · ` : ''}PSD: ${design.psdStatus === 'ready' ? 'siap' : design.psdStatus === 'none' ? 'PNG siap' : design.psdStatus}${archiveMarks[design.id] ? ` · Arsip Telegram: ${archiveMarks[design.id].status === 'SENT' ? 'terkirim' : archiveMarks[design.id].status === 'FAILED' ? 'gagal' : 'dilewati'}` : ''}`,
              loadSrc: async () => (await resolveArtwork(design.pngKey)) ?? null,
            }))
            : reg.photos.map((p, i) => ({
              id: p.id,
              title: `Foto ${i + 1} mentah — ${reg.childFullName}`,
              subtitle: 'Foto asli peserta, belum ber-frame',
              src: p.rawPhotoUrl ?? null,
              loadSrc: async () => (await resolvePhotoUrl(p)) ?? null,
            }))
          const actionClass = 'flex min-h-12 items-center justify-center gap-1.5 rounded-2xl bg-white/10 px-2 text-sm font-bold text-white ring-1 ring-white/25 hover:bg-white/20'
          return (
            <PhotoPreview
              items={items}
              index={preview.index}
              onClose={() => setPreview(null)}
              onIndexChange={(index) => setPreview({ kind: preview.kind, index })}
              actions={(_item, index) => {
                if (preview.kind === 'framed') {
                  const design = framedSorted[index]
                  if (!design) return null
                  const photoIdx = framedPhotoIndex(design) - 1
                  return (
                    <>
                      <button type="button" className={actionClass} onClick={() => { setPreview(null); setEditingDesign(design) }}>
                        <Pencil size={16} /> Edit
                      </button>
                      <button type="button" className={actionClass} onClick={() => void downloadDesign(design)}>
                        <Download size={16} /> Unduh
                      </button>
                      <button type="button" className={actionClass} disabled={sharing} onClick={() => void shareFolder(folder, 'share', { kind: 'framed', checked: { [`${folder.key}:${photoIdx}`]: true } })}>
                        <Share2 size={16} /> Bagikan
                      </button>
                    </>
                  )
                }
                const photo = reg.photos[index]
                if (!photo) return null
                return (
                  <>
                    <button type="button" className={actionClass} onClick={() => {
                      setPreview(null)
                      const design = folder.framedDesigns.find((d) => framedPhotoIndex(d) === index + 1)
                      setEditingDesign(design ?? participantFrameEditDesign(reg, index + 1))
                    }}>
                      <Pencil size={16} /> Edit
                    </button>
                    <button type="button" className={actionClass} onClick={async () => {
                      const url = await resolvePhotoUrl(photo)
                      if (url) downloadDataUrl(url, `${(participantLabelOf(reg).replace('#','') || '000')}-${reg.childFullName.replace(/\s+/g, '-')}-mentah-${index + 1}.${extOf(url)}`)
                      else toast('Foto gagal dimuat — belum bisa diunduh.', 'error')
                    }}>
                      <Download size={16} /> Unduh
                    </button>
                    <button type="button" className={actionClass} disabled={sharing} onClick={() => void shareFolder(folder, 'share', { kind: 'raw', checked: { [`${folder.key}:${index}`]: true } })}>
                      <Share2 size={16} /> Bagikan
                    </button>
                  </>
                )
              }}
            />
          )
        })()}
        {editPickerOpen && (
          <Modal open onClose={() => setEditPickerOpen(false)} title={`Pilih frame yang mau diedit — ${reg.childFullName}`}>
            <div className="flex flex-wrap gap-3">
              {reg.photos.map((photo, i) => {
                const design = folder.framedDesigns.find((d) => framedPhotoIndex(d) === i + 1)
                return (
                  <div key={photo.id} className="flex w-20 flex-col items-stretch gap-1">
                    {design
                      ? <GeneratedThumb pngKey={design.pngKey} alt={`Ber-frame — ${design.title}`} className="h-24 w-20 object-cover" />
                      : <PhotoImg photoId={photo.id} src={photo.rawPhotoUrl} alt={`Foto mentah ${i + 1} ${reg.childFullName}`} className="h-24 w-20 rounded-xl border border-slate-200 object-cover" />}
                    <button type="button" onClick={() => { setEditPickerOpen(false); setEditingDesign(design ?? participantFrameEditDesign(reg, i + 1)) }} aria-label={`Edit Foto ${i + 1}`} className="app-press flex min-h-10 items-center justify-center gap-1 rounded-lg bg-brand-700 px-1 text-xs font-bold text-white">
                      <Pencil size={13} /> Foto {i + 1}
                    </button>
                  </div>
                )
              })}
            </div>
          </Modal>
        )}
        <EditPesertaModal
          open={editDataOpen}
          reg={reg}
          event={getEvent(state.events, reg.eventId)}
          specialOffers={state.specialOffers}
          registrations={state.registrations}
          role={state.currentRole === 'OWNER' ? 'OWNER' : 'ADMIN'}
          onClose={() => setEditDataOpen(false)}
          onSaved={(res) => { toast(res.message ?? 'Data peserta tersimpan.'); void gasRefresh() }}
          onReload={() => void gasRefresh()}
          onRegenerate={() => setForceRegenOpen(true)}
        />
        <ConfirmDialog
          open={forceRegenOpen}
          onClose={() => setForceRegenOpen(false)}
          title="Generate ulang paksa?"
          message={`${reg.photos.length} frame ${reg.childFullName} dibuat ulang dengan template aktif terbaru dan menimpa frame lama. Status ${folder.posted ? 'Sudah posting' : 'posting'} tidak berubah, foto mentah tidak disentuh. Bila sebagian gagal, frame lama foto itu tetap ada.`}
          confirmLabel="Ya, generate ulang"
          onConfirm={() => { const res = forceRegenerateParticipantFrame(reg.id); toast(res.message, res.ok ? 'success' : 'error') }}
        />
        {editingDesign && (<Suspense fallback={<EditorLoading />}><FabricDesignEditor design={editingDesign} onClose={() => setEditingDesign(null)} /></Suspense>)}
      </div>
    )
  }

  // ---------- Daftar peserta (satu layar) ----------
  return (
    <div className="space-y-3">
      <Card>
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold text-slate-900">Aset Peserta</h2>
            <p className="text-xs text-slate-500">{folders.length} peserta · {notPostedCount} belum posting · frame siap {frameReadyCount}</p>
            {serverRefreshing && (
              <p className="mt-0.5 flex items-center gap-1 text-[11px] font-semibold text-brand-700">
                <Loader2 size={12} className="animate-spin" /> Memperbarui status frame dari server…
              </p>
            )}
          </div>
          <Select value={eventId} onChange={(e) => { setEventId(Number(e.target.value)); setOpenKey(null); setPage(1) }} className="w-36" aria-label="Pilih event">
            {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
          </Select>
          <div className="relative">
            <button type="button" aria-label="Menu lain aset peserta" aria-haspopup="menu" aria-expanded={listMenuOpen} onClick={() => setListMenuOpen((v) => !v)} className="app-press flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-brand-50 hover:text-brand-700">
              <MoreVertical size={18} />
            </button>
            {listMenuOpen && (
              <div role="menu" aria-label="Menu lain" className="absolute right-0 top-12 z-20 w-64 overflow-hidden rounded-2xl border border-[var(--line)] bg-white shadow-[0_16px_40px_-16px_rgba(94,20,46,0.45)]">
                <button type="button" role="menuitem" className={menuItemClass} disabled={generating || !templateHasMaster(template) || !approved.length} onClick={() => { setListMenuOpen(false); void generateAll() }}>
                  {generating ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} {generating ? 'Menggenerate...' : 'Generate Semua Frame'}
                </button>
                {orphans.length > 0 && (
                  <button type="button" role="menuitem" className={menuItemClass} onClick={() => { setListMenuOpen(false); setShowOrphans((v) => !v) }}>
                    <Package size={15} /> Hasil tanpa peserta aktif ({orphans.length})
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
        {(progress || summary) && (
          <div className="mt-2 space-y-2">
            {progress && <p className="rounded-lg bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-800">{progress}</p>}
            {summary && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">{summary}</p>}
          </div>
        )}
        {isGenericFallbackTemplate(template) && !templateHasMaster(template) && (
          <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">{GENERIC_FALLBACK_LABEL} — unduh frame memakai desain sederhana sampai master PSD dipasang di halaman Template.</p>
        )}
        {approved.length === 0 ? (
          <EmptyState icon={<ImageIcon size={28} />} title="Belum ada peserta disetujui" description="Setujui pendaftar di halaman Verifikasi — frame-nya dibuat otomatis dan foldernya muncul di sini." />
        ) : (
          <>
            <div className="mt-3 flex flex-wrap gap-2">
              <div className="relative min-w-44 flex-1">
                <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  value={query}
                  onChange={(e) => { setQuery(e.target.value); setPage(1) }}
                  placeholder="Cari nama / nomor…"
                  aria-label="Cari peserta menurut nama atau nomor"
                  className="min-h-11 w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:border-brand-400"
                />
              </div>
              <Select value={filter} onChange={(e) => { setFilter(e.target.value as ParticipantFolderFilter); setPage(1) }} className="w-40" aria-label="Saring status posting">
                <option value="ALL">Semua status</option>
                <option value="NOT_POSTED">Belum posting</option>
                <option value="POSTED">Sudah posting</option>
                <option value="FRAME_INCOMPLETE">Frame belum lengkap</option>
                <option value="FRAME_READY">Frame siap</option>
              </Select>
              <Select value={category} onChange={(e) => { setCategory(e.target.value); setPage(1) }} className="w-32" aria-label="Saring kategori peserta">
                <option value="ALL">Semua kategori</option>
                <option value="BABY">Baby</option>
                <option value="KIDS">Kids</option>
                <option value="OPEN">Open</option>
              </Select>
            </div>
            {visible.length === 0 ? (
              <p className="mt-3 rounded-xl bg-slate-50 px-3 py-3 text-sm text-slate-500">Tidak ada peserta yang cocok. Coba kata kunci atau saringan lain.</p>
            ) : (
              <div className="mt-2 divide-y divide-slate-100">
                {pageFolders.map((folder) => {
                  const reg = folder.registration
                  const job = state.autoGenerateJobs?.[frameJobKey(reg.id)]
                  const sharingThis = sharing && sharingKey === folder.key
                  return (
                    <div key={folder.key} className="py-2.5">
                    <button type="button" onClick={() => enterFolder(folder)} aria-label={`Buka folder ${reg.childFullName}`} className="app-press flex min-h-14 w-full items-center gap-3 text-left">
                      {reg.photos[0]
                        ? (coverThumbByReg.get(reg.id)
                          ? <ServerFrameThumb registrationId={reg.id} photoId={reg.photos[0].id} archiveId={coverThumbByReg.get(reg.id)!.archiveId} alt={`Sampul frame ${reg.childFullName}`} className="h-11 w-11 shrink-0 rounded-xl border border-slate-200 object-cover" version={queueVersion} fallback={<PhotoImg photoId={reg.photos[0].id} src={reg.photos[0].rawPhotoUrl} alt={`Foto ${reg.childFullName}`} className="h-11 w-11 shrink-0 rounded-xl border border-slate-200 object-cover" />} />
                          : <PhotoImg photoId={reg.photos[0].id} src={reg.photos[0].rawPhotoUrl} alt={`Foto ${reg.childFullName}`} className="h-11 w-11 shrink-0 rounded-xl border border-slate-200 object-cover" />)
                        : <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-500"><ImageIcon size={17} /></span>}
                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-sm font-bold text-slate-900">{participantLabelOf(reg) || '#000'} · {reg.childFullName}</span>
                        <span className="block text-xs text-slate-500">
                          <span className={folder.posted ? 'font-bold text-emerald-700' : 'font-bold text-amber-700'}>{folder.posted ? 'Sudah posting' : 'Belum posting'}</span>
                          {` · Mentah ${folder.rawCount} · Ber-frame ${framedCountByKey.get(folder.key) ?? 0}/${folder.rawCount} · ${categoryLabel(reg.category)}`}
                          {job?.status === 'generating' ? ' · frame dibuat…' : job?.status === 'failed' ? ' · frame gagal, buka untuk coba lagi' : ''}
                        </span>
                      </span>
                      <ChevronRight size={17} className="shrink-0 text-slate-300" />
                    </button>
                    {/* Aksi utama langsung terlihat di daftar — bukan di
                        titik tiga / dalam folder: semua foto ber-frame
                        peserta ini + caption tersalin. */}
                    <button type="button" disabled={sharing} onClick={() => shareAllFramedToIg(folder)} aria-label={`Bagikan untuk IG — ${reg.childFullName}`} className="app-press mt-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-brand-700 px-4 text-sm font-bold text-white shadow-[0_10px_24px_-12px_rgba(94,20,46,0.7)] disabled:opacity-60">
                      {sharingThis ? <><Loader2 size={17} className="animate-spin" /> Menyiapkan foto untuk IG…</> : <><Share2 size={17} /> Bagikan untuk IG</>}
                    </button>
                    </div>
                  )
                })}
              </div>
            )}
            {pageCount > 1 && (
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <Button size="sm" variant="ghost" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>Sebelumnya</Button>
                <span className="text-xs font-semibold text-slate-600">Halaman {safePage} dari {pageCount} · {visible.length} peserta</span>
                <Button size="sm" variant="ghost" disabled={safePage >= pageCount} onClick={() => setPage(safePage + 1)}>Berikutnya</Button>
              </div>
            )}
            {showOrphans && orphans.length > 0 && (
              <div className="mt-4 border-t border-slate-100 pt-3">
                <p className="mb-1 text-sm font-semibold text-slate-700">Hasil ber-frame tanpa peserta aktif ({orphans.length})</p>
                <p className="mb-2 text-xs text-slate-500">Hasil lama yang pesertanya tidak ada di daftar event ini — ditampilkan apa adanya, tidak dihapus.</p>
                <GeneratedResults
                  designs={orphans}
                  registrations={state.registrations}
                  activeEventId={eventId}
                  events={state.events}
                  emptyText="Tidak ada hasil tanpa peserta aktif."
                  onEdit={setEditingDesign}
                  onDownloadPng={(design) => void downloadDesign(design)}
                  onDownloadPsd={(design) => void downloadPsd(design)}
                  onDelete={(design) => { removeGeneratedDesign(design.id); toast('Hasil dihapus.') }}
                />
              </div>
            )}
          </>
        )}
      </Card>
      {editingDesign && (<Suspense fallback={<EditorLoading />}><FabricDesignEditor design={editingDesign} onClose={() => setEditingDesign(null)} /></Suspense>)}
    </div>
  )
}
