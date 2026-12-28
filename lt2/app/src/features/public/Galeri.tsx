import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { GalleryVerticalEnd, Search } from 'lucide-react'
import { useStore } from '../../store/store'
import { Card, EmptyState, Input, Lightbox, SectionTitle, Select, Tabs } from '../../components/ui'
import { PhotoImg } from '../../components/PhotoImg'
import { categoryLabel, enabledCategoriesOf, isApprovedStatus, isTestEventTitle, padNumber, parseChildNameInfo } from '../../lib/utils'
import { fetchPhotoDataUrl, resolvePhotoUrls } from '../../lib/gasPhoto'
import { resolveArtwork } from '../../lib/assetStore'
import { OfflineBanner } from './OfflineBanner'
import { publicEventFor } from '../../lib/publicEvent'
import { gas } from '../../lib/gas'
import { buildPackageIdMap, mapGasGalleryItemToLocal } from '../../lib/gasMap'
import type { Registration } from '../../types'
import { participantLabelOf } from '../../lib/limaFitur'

const PAGE_SIZE = 24

interface GalleryParticipant {
  id: string
  participantNumber?: number
  participantLabel: string
  childFullName: string
  category: Registration['category']
  createdAt: string
  coverFrameArchiveId: string
  coverThumbPhotoId: string
  coverStatus: 'THUMB' | 'FRAME' | 'MISSING' | ''
  photos: { id: string; photoIndex: number; url: string }[]
}

/** Peserta terbaru paling atas; seri waktu -> nomor terbesar dulu. */
const newestFirst = (a: GalleryParticipant, b: GalleryParticipant): number => {
  const dt = (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0)
  if (dt) return dt
  const dn = (b.participantNumber ?? 0) - (a.participantNumber ?? 0)
  if (dn) return dn
  return b.id < a.id ? -1 : b.id > a.id ? 1 : 0
}

const displayNameOf = (p: Pick<GalleryParticipant, 'childFullName'>): string =>
  parseChildNameInfo(p.childFullName).nama || 'Peserta'

/**
 * Galeri publik per peserta (2026-12-26): satu kartu untuk tiap peserta
 * yang sudah diposting panitia (PUBLISHED ke atas — aturan publish yang
 * sama seperti listGallery server, tidak dilonggarkan). Sampul kartu =
 * frame resmi saja: thumbnail sampul, lalu arsip frame penuh server,
 * lalu hasil generate frame di perangkat ini. Tanpa ketiganya kartu
 * menampilkan placeholder "Frame sedang disiapkan" — BUKAN foto
 * mentah (Hafeeza/Ashila Event Ke-5: frame ada, thumbnail belum ada,
 * klien yang hanya membaca thumbnail jatuh ke foto mentah). Nama
 * tampil hanya nama (parseChildNameInfo; baris Usia/Domisili/IG ikut
 * di data lama tidak tampil). Ketuk kartu tetap membuka semua foto
 * peserta itu di Lightbox (geser + cubit zoom 1–5x + penanda x/y).
 * Tab menghitung peserta, bukan foto. Kartu sebaris sama tinggi:
 * cover aspect sama, nama maks 2 baris dengan tinggi 2 baris dipesan.
 */
export function Galeri() {
  const { state, gasEnabled } = useStore()
  const [searchParams, setSearchParams] = useSearchParams()
  const [eventId, setEventIdState] = useState<number>(() =>
    Number(searchParams.get('event')) || publicEventFor(state.events, state.activeEventId)?.id || 0)
  const setEventId = (id: number) => {
    setEventIdState(id)
    setSearchParams((prev) => { const p = new URLSearchParams(prev); p.set('event', String(id)); return p }, { replace: true })
  }
  const [category, setCategoryState] = useState(searchParams.get('kategori') ?? 'ALL')
  const setCategory = (c: string) => {
    setCategoryState(c)
    setSearchParams((prev) => { const p = new URLSearchParams(prev); p.set('kategori', c); return p }, { replace: true })
  }
  const [page, setPage] = useState(1)
  const [fetched, setFetched] = useState<Record<number, Registration[]>>({})
  const [fetching, setFetching] = useState(false)
  const [fetchError, setFetchError] = useState('')
  // listGallery event terpilih adalah sumber otoritatif galeri publik
  // (aturan publish + sampul frame + urutan terbaru dari server). State
  // lokal hanya tampil sebelum jawaban server tiba / mode lokal.
  useEffect(() => {
    if (!eventId || !gasEnabled || fetched[eventId]) return
    let cancelled = false
    setFetching(true); setFetchError('')
    gas<{ items: Record<string, unknown>[] }>('listGallery', { eventId })
      .then((res) => {
        if (cancelled) return
        const pkgIdMap = buildPackageIdMap(state.events, state.eventPackages ?? [])
        setFetched((prev) => ({
          ...prev,
          [eventId]: (res.items ?? []).map((g) => mapGasGalleryItemToLocal(g, pkgIdMap, eventId)),
        }))
      })
      .catch(() => { if (!cancelled) setFetchError('Galeri event ini gagal dimuat dari server.') })
      .finally(() => { if (!cancelled) setFetching(false) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId, gasEnabled])
  useEffect(() => { setPage(1) }, [eventId, category])
  const [query, setQuery] = useState('')
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null)
  // C3: Lightbox butuh URL mentah — di mode GAS URL diisi lewat getPhoto
  // saat dibuka (bukan URL Telegram). `lbImages` null = pakai URL lokal
  // apa adanya (mode lokal / sebelum resolve selesai).
  const [lbImages, setLbImages] = useState<{ src: string; alt: string; caption: string }[] | null>(null)
  const [lbParticipant, setLbParticipant] = useState<GalleryParticipant | null>(null)
  const openParticipant = async (participant: GalleryParticipant) => {
    setLbParticipant(participant)
    setLbImages(null)
    setLightboxIdx(0)
    const label = participant.participantLabel || padNumber(participant.participantNumber ?? 0)
    const nama = displayNameOf(participant)
    if (participant.photos.length === 0 && (participant.coverFrameArchiveId || participant.coverThumbPhotoId)) {
      const url = await fetchPhotoDataUrl(participant.coverFrameArchiveId || participant.coverThumbPhotoId)
      if (url) setLbImages([{ src: url, alt: nama, caption: `${nama} · Peserta ${label}` }])
      return
    }
    const resolved = await resolvePhotoUrls(participant.photos.map((p) => ({ id: p.id, photoIndex: p.photoIndex, rawPhotoUrl: p.url, isShortlisted: false })))
    setLbImages(resolved.map((p) => ({ src: p.rawPhotoUrl, alt: nama, caption: `${nama} · Peserta ${label} · Foto ke-${p.photoIndex}` })))
  }

  const galleryRegs = useMemo<GalleryParticipant[]>(() => {
    const source = fetched[eventId] ?? state.registrations
      .filter((r) => r.eventId === eventId && isApprovedStatus(r.status) && r.status !== 'REGISTERED')
    return source
      .filter((r, idx, arr) => arr.findIndex((x) => x.id === r.id) === idx)
      .map((r) => ({
        id: r.id,
        participantNumber: r.participantNumber,
        participantLabel: participantLabelOf(r),
        childFullName: r.childFullName,
        category: r.category,
        createdAt: r.createdAt ?? '',
        coverFrameArchiveId: r.coverFrameArchiveId ?? '',
        coverThumbPhotoId: r.coverThumbPhotoId ?? '',
        coverStatus: r.coverStatus ?? ('' as const),
        photos: [...r.photos].sort((x, y) => x.photoIndex - y.photoIndex).map((p) => ({ id: p.id, photoIndex: p.photoIndex, url: p.rawPhotoUrl })),
      }))
      .sort(newestFirst)
  }, [state.registrations, fetched, eventId])

  // Sampul frame dari hasil generate di perangkat ini (staf yang baru
  // generate sebelum arsip server terbaca / mode lokal). Frame Foto 1
  // diutamakan. Server (coverFrameArchiveId) tetap menang bila ada.
  const localFrameKeys = useMemo(() => {
    const map = new Map<string, string>()
    for (const participant of galleryRegs) {
      if (participant.coverFrameArchiveId) continue
      const designs = (state.generatedDesigns ?? []).filter((d) =>
        d.eventId === eventId && d.templateType === 'PARTICIPANT_FRAME' && d.registrationId === participant.id && d.pngKey)
      const chosen = designs.find((d) => /(?:^|[-_])foto[-_]?1$/i.test(d.variant ?? '')) ?? designs[0]
      if (chosen) map.set(participant.id, chosen.pngKey)
    }
    return map
  }, [galleryRegs, state.generatedDesigns, eventId])
  const [localFrameUrls, setLocalFrameUrls] = useState<Record<string, string>>({})
  useEffect(() => {
    let cancelled = false
    localFrameKeys.forEach((pngKey, regId) => {
      void resolveArtwork(pngKey).then((url) => {
        if (!cancelled && url) setLocalFrameUrls((prev) => (prev[regId] === url ? prev : { ...prev, [regId]: url }))
      }).catch(() => undefined)
    })
    return () => { cancelled = true }
  }, [localFrameKeys])

  const participants = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^#/, '')
    return galleryRegs
      .filter((r) => category === 'ALL' || r.category === category)
      .filter((r) => !q || displayNameOf(r).toLowerCase().includes(q) || r.participantLabel.toLowerCase().includes(q) || (typeof r.participantNumber === 'number' && (String(r.participantNumber) === q || padNumber(r.participantNumber) === q)))
  }, [galleryRegs, category, query])

  const counts = useMemo(() => ({
    ALL: galleryRegs.length,
    BABY: galleryRegs.filter((r) => r.category === 'BABY').length,
    KIDS: galleryRegs.filter((r) => r.category === 'KIDS').length,
    OPEN: galleryRegs.filter((r) => r.category === 'OPEN').length,
  }), [galleryRegs])

  const pageCount = Math.max(1, Math.ceil(participants.length / PAGE_SIZE))
  const safePage = Math.min(page, pageCount)
  const pageParticipants = participants.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
  const showFetchError = fetchError && galleryRegs.length === 0

  return (
    <div className="mx-auto max-w-6xl space-y-3">
      <OfflineBanner />
      <Card dense>
        <SectionTitle dense title="Galeri Peserta" subtitle="Satu kartu per peserta — ketuk kartu untuk melihat semua fotonya" action={
          <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-48" aria-label="Pilih event galeri">
            {/* Pemilih event tidak menampilkan event DRAFT atau event TEST. */}
            {state.events.filter((e) => e.status !== 'DRAFT' && !isTestEventTitle(e.title)).map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
          </Select>
        } />
        <Tabs
          tabs={[
            { id: 'ALL', label: 'Semua', count: counts.ALL },
            // Kategori AKTIF event selalu tampil (termasuk Open walau
            // belum ada pesertanya), ditambah kategori berpeserta yang
            // kini dimatikan agar peserta lamanya tetap bisa disaring.
            ...(['BABY', 'KIDS', 'OPEN'] as const)
              .filter((c) => enabledCategoriesOf(state.events.find((e) => e.id === eventId)).includes(c) || counts[c] > 0)
              .map((c) => ({ id: c, label: categoryLabel(c), count: counts[c] })),
          ]}
          active={category}
          onChange={setCategory}
        />
        <div className="relative mb-3">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input className="pl-9" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1) }} placeholder="Cari nama / nomor / FREE…" aria-label="Cari peserta galeri" />
        </div>
        {fetching && galleryRegs.length === 0 && <p role="status" className="mb-2 text-xs text-slate-500">Memuat galeri event ini dari server…</p>}
        {showFetchError && <p role="alert" className="mb-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">{fetchError} <button type="button" className="font-bold underline" onClick={() => setFetched((prev) => { const n = { ...prev }; delete n[eventId]; return n })}>Coba lagi</button></p>}
        {participants.length === 0 ? (
          <EmptyState icon={<GalleryVerticalEnd size={28} />} title={query ? 'Tidak ditemukan' : 'Belum ada peserta'} description={query ? `Tidak ada peserta yang cocok dengan “${query}”.` : category !== 'ALL' ? `Belum ada peserta kategori ${categoryLabel(category as 'BABY' | 'KIDS' | 'OPEN')} yang diposting di event ini.` : 'Peserta akan tampil setelah diposting panitia.'} />
        ) : (
          <>
          <div key={`${category}-${query}-${safePage}`} className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 md:grid-cols-4 lg:grid-cols-5">
            {pageParticipants.map((participant) => {
              const label = participant.participantLabel || padNumber(participant.participantNumber ?? 0)
              const nama = displayNameOf(participant)
              const localFrameUrl = localFrameUrls[participant.id]
              return (
                <button
                  key={participant.id}
                  type="button"
                  disabled={participant.photos.length === 0 && !participant.coverFrameArchiveId && !participant.coverThumbPhotoId && !localFrameUrl}
                  onClick={() => void openParticipant(participant)}
                  aria-label={`Lihat foto ${nama} peserta ${label}`}
                  className="group flex h-full w-full flex-col overflow-hidden rounded-2xl border border-[var(--line)] bg-white text-left transition-colors duration-200 hover:border-brand-200 disabled:cursor-default"
                >
                  <span className="block aspect-square w-full shrink-0 overflow-hidden bg-[var(--surface-alt)]">
                    {participant.coverThumbPhotoId ? (
                      // Thumbnail kecil sampul frame (~480px) — kartu tetap
                      // tampil, unduhan jauh lebih ringan dari frame penuh.
                      <PhotoImg photoId={participant.coverThumbPhotoId} alt={nama} className="h-full w-full object-contain" />
                    ) : participant.coverFrameArchiveId ? (
                      // Frame penuh arsip server (thumbnail belum ada —
                      // Hafeeza/Ashila): tetap frame resmi, bukan mentah.
                      <PhotoImg photoId={participant.coverFrameArchiveId} alt={nama} className="h-full w-full object-contain" />
                    ) : localFrameUrl ? (
                      <img src={localFrameUrl} alt={nama} className="h-full w-full object-contain" />
                    ) : (
                      <span className="flex h-full w-full flex-col items-center justify-center gap-1 px-2 text-center text-slate-400">
                        <GalleryVerticalEnd size={20} aria-hidden />
                        <span className="text-[11px] font-semibold leading-snug">Frame sedang disiapkan</span>
                        {participant.photos.length > 0 && <span className="text-[10px] leading-snug">Ketuk untuk lihat foto</span>}
                      </span>
                    )}
                  </span>
                  <span className="block px-2 py-1.5">
                    <span className="line-clamp-2 block min-h-[33px] break-words text-xs font-semibold leading-snug text-slate-800">{nama}</span>
                    <span className="block truncate whitespace-nowrap text-[10px] leading-snug text-[var(--dim)]">Peserta {label} · {categoryLabel(participant.category)}</span>
                  </span>
                </button>
              )
            })}
          </div>
          {pageCount > 1 && (
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <button type="button" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)} className="btn btn-ghost px-3 py-1.5 text-xs disabled:opacity-40">Sebelumnya</button>
              <span className="text-xs font-semibold text-slate-600">Halaman {safePage} dari {pageCount} · {participants.length} peserta</span>
              <button type="button" disabled={safePage >= pageCount} onClick={() => setPage(safePage + 1)} className="btn btn-ghost px-3 py-1.5 text-xs disabled:opacity-40">Berikutnya</button>
            </div>
          )}
          </>
        )}
      </Card>

      <Lightbox
        images={lbImages ?? (lbParticipant ? lbParticipant.photos.map((p) => ({ src: p.url, alt: displayNameOf(lbParticipant), caption: `${displayNameOf(lbParticipant)} · Peserta ${lbParticipant.participantLabel || padNumber(lbParticipant.participantNumber ?? 0)} · Foto ke-${p.photoIndex}` })) : [])}
        index={lightboxIdx}
        onClose={() => { setLightboxIdx(null); setLbImages(null); setLbParticipant(null) }}
        onIndex={setLightboxIdx}
      />
    </div>
  )
}
