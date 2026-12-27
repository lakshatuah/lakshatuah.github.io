import { useEffect, useRef, lazy, Suspense, useState } from 'react'
import { Link } from 'react-router-dom'
import { Award, ChevronRight, ClipboardCopy, Download, Folder, Grid3X3, Loader2, MoreVertical, Pencil, Search, Sticker, Trash2 } from 'lucide-react'
import { useStore } from '../../store/store'
import { Button, Card, EmptyState, Select } from '../../components/ui'
import { useToast } from '../../components/ui'
import { GeneratedResults } from '../../components/GeneratedResults'
import { GeneratedThumb } from '../../components/GeneratedThumb'
import { PhotoImg } from '../../components/PhotoImg'
import { PhotoPreview } from '../../components/PhotoPreview'
import { EditorLoading } from '../../components/EditorLoading'
const FabricDesignEditor = lazy(() => import('../../components/FabricDesignEditor').then((m) => ({ default: m.FabricDesignEditor })))
import { categoryLabel, downloadDataUrl, getEvent, isApprovedStatus } from '../../lib/utils'
import { downloadZip, GENERIC_FALLBACK_LABEL, isGenericFallbackTemplate, renderGrid20Detailed, renderTemplateDetailed, withDpi } from '../../lib/canvasEngine'
import { designEngine, designForTemplate } from '../../assets/masterPsd'
import { isAwardType, type AwardType } from '../../lib/protoEngine/awardDesign'
import { renderAwardPng, renderGridPng } from '../../lib/protoEngine/render'
import { GRID_DEFS } from '../../lib/protoEngine/gridDesign'
import { formatTanggalSertifikat } from '../../lib/protoEngine/generateAward'
import { fetchPhotoDataUrl, resolveRegistrationPhotos } from '../../lib/gasPhoto'
import { resolveArtwork } from '../../lib/assetStore'
import { buildRowsDetailed, downloadTypeZip, effectiveTemplate, generateType, gridWinnerEntries, templateHasMaster } from '../../lib/assetGenerator'
import { participantLabelOf } from '../../lib/limaFitur'
import { buildWinnerCaption } from '../../lib/publication'
import type { GeneratedDesign, Registration, Winner } from '../../types'

export function AsetPemenang() {
  const { state, setActiveEvent, saveGeneratedDesign, removeGeneratedDesign } = useStore()
  const toast = useToast()
  // Pilihan event satu sumber global (activeEventId) — pemilih halaman
  // ini dan pemilih header selalu sinkron, tidak reset sendiri.
  const eventId = state.activeEventId ?? state.events.find((e) => e.status === 'ANNOUNCED')?.id ?? state.events[0]?.id ?? 0
  const setEventId = setActiveEvent
  const [busy, setBusy] = useState('')
  const [summary, setSummary] = useState('')
  const [editingDesign, setEditingDesign] = useState<GeneratedDesign | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('ALL')
  const [openId, setOpenId] = useState<string | null>(null)
  const [preview, setPreview] = useState<{ winnerId: string; index: number } | null>(null)
  const [posterError, setPosterError] = useState<Record<string, string>>({})
  const event = getEvent(state.events, eventId)
  const winners = state.winners.filter((w) => w.eventId === eventId)
  // Auto-generate: poster yang dibuat otomatis saat pemenang diterbitkan
  // masuk antrean yang sama dengan hasil generate manual di bawah.
  const generated = (state.generatedDesigns ?? []).filter((d) => d.eventId === eventId && d.templateType === 'WINNER_SINGLE_FRAME')
  const antiZonk = state.registrations.filter((r) => {
    if (r.eventId !== eventId || !isApprovedStatus(r.status)) return false
    return event?.packages.find((p) => p.id === r.packageId)?.includesTrophy === true
  })

  const tpl = (type: Parameters<typeof renderTemplateDetailed>[0]['template']['templateType']) => effectiveTemplate(event, type)
  const regOf = (w: Winner) => state.registrations.find((r) => r.id === w.registrationId)
  // C3: foto pemenang sebagai OBJEK (bukan URL mentah) agar render memakai
  // PhotoImg / proksi getPhoto; URL di-resolve saat generate/unduh.
  const photoOf = (w: Winner) => {
    const reg = regOf(w)
    return reg?.photos.find((p) => p.id === w.selectedPhotoId) ?? reg?.photos[0]
  }
  const resolvePhotoUrl = async (p: { id: string; rawPhotoUrl?: string } | undefined) => {
    if (!p) return undefined
    if (p.rawPhotoUrl) return p.rawPhotoUrl
    return fetchPhotoDataUrl(p.id) ?? undefined
  }
  const dataOf = (w: Winner) => {
    const reg = regOf(w)
    return {
      nama_anak: (reg?.childFullName ?? '').split(/\r\n|\r|\n/)[0]?.trim() ?? '',
      nomor_peserta: (reg ? participantLabelOf(reg) : participantLabelOf(w)) || '#000',
      kategori: w.categoryScope === 'ALL' ? (reg?.category ?? '') : w.categoryScope,
      predikat_juara: w.awardTitle,
      tema_event: event?.theme ?? '',
      usia: reg?.ageDisplay ? `Usia : ${reg.ageDisplay}` : '',
      domisili: reg?.domicile ? `Domisili : ${reg.domicile}` : '',
    }
  }

  /** BUG-3 (uji live 2026-12-05): toast sukses hanya bila fn benar-benar
   *  menghasilkan aset — fn mengembalikan false bila tidak ada yang dibuat
   *  (bukan throw), supaya "berhasil dibuat" tidak muncul berdampingan
   *  dengan "Tidak ada yang bisa dibuat." */
  const run = async (key: string, label: string, fn: () => Promise<boolean>) => {
    setBusy(key)
    try {
      const made = await fn()
      if (made) toast(`${label} berhasil dibuat.`)
    } catch { toast(`Gagal membuat ${label.toLowerCase()}.`, 'error') }
    setBusy('')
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

  // A7/A8: batch per baris — bukan Promise.all all-or-nothing. Baris
  // gagal (foto hilang, render gagal) TIDAK masuk ZIP; ringkasan per
  // baris ditampilkan di bawah tombol. A1: foto di-resolve dulu lewat
  // getPhoto (mode GAS: rawPhotoUrl kosong).
  const batch = async (type: 'WINNER_SINGLE_FRAME' | 'E_CERTIFICATE'): Promise<boolean> => {
    const template = tpl(type)
    if (!template) { toast('Template tidak tersedia.', 'error'); return false }
    // Desain resmi selalu siap; desain upload siap bila master-nya ada.
    if (!templateHasMaster(template)) { toast('Master PSD belum terpasang — pasang master di halaman Template dulu.', 'error'); return false }
    const resolvedRegs = await resolveRegistrationPhotos(state.registrations.filter((r) => r.eventId === eventId))
    const resolvedState = {
      ...state,
      registrations: state.registrations.map((r) => resolvedRegs.find((x) => x.id === r.id) ?? r),
    }
    const { rows, skipped } = buildRowsDetailed(resolvedState, eventId, type)
    if (!rows.length) {
      setSummary(skipped.length ? `Tidak ada yang bisa dibuat — dilewati: ${skipped.map((s) => `${s.title} (${s.reason})`).join('; ')}` : 'Belum ada pemenang.')
      toast('Tidak ada yang bisa dibuat.', 'info')
      return false
    }
    const { files, failed, warnings } = await generateType(template, rows, saveGeneratedDesign, () => {}, { actor: state.currentUser?.name ?? state.currentUser?.email ?? 'staf', event: event ?? null })
    if (files.length) await downloadTypeZip(type, files)
    const parts = [
      `${files.length}/${rows.length} berhasil`,
      failed.length ? `gagal: ${failed.join(', ')}` : '',
      skipped.length ? `dilewati: ${skipped.map((s) => `${s.title} (${s.reason})`).join('; ')}` : '',
      warnings.length ? `peringatan: ${warnings.join('; ')}` : '',
    ].filter(Boolean)
    setSummary(parts.join(' · '))
    if (!files.length) throw new Error(parts.join(' · ') || 'Gagal generate.')
    return true
  }

  const registrationData = (reg: Registration) => ({
    nama_anak: reg.childFullName.split(/\r\n|\r|\n/)[0]?.trim() ?? '',
    nomor_peserta: participantLabelOf(reg) || '#000',
    kategori: reg.category,
    predikat_juara: 'PESERTA ANTI ZONK',
    tema_event: event?.theme ?? '',
    usia: reg.ageDisplay ? `Usia : ${reg.ageDisplay}` : '',
    domisili: reg.domicile ? `Domisili : ${reg.domicile}` : '',
  })

  // A8: stiker dirender per item dengan try/catch — satu stiker gagal
  // tidak menggagalkan semuanya; foto gagal tidak masuk ZIP.
  const addSticker = async (
    files: { name: string; dataUrl: string }[],
    failed: string[],
    trophyType: Winner['trophyType'],
    name: string,
    photo: { id: string; rawPhotoUrl?: string } | undefined,
    data: Record<string, string>,
  ) => {
    if (!trophyType) return
    const template = tpl(`TROPHY_STICKER_${trophyType}` as Parameters<typeof renderTemplateDetailed>[0]['template']['templateType'])
    if (!template) return
    try {
      const photoUrl = await resolvePhotoUrl(photo)
      if (!photoUrl) { failed.push(`Stiker ${trophyType} — ${name}: foto tidak ditemukan.`); return }
      // Fase 3: desain bawaan stiker → mesin prototipe; upload → jalur lama.
      const activeDesign = designForTemplate(template)
      if (isAwardType(template.templateType) && activeDesign && designEngine(activeDesign) === 'proto') {
        const png = await renderAwardPng(template.templateType as AwardType, {
          photoDataUrl: photoUrl,
          name: data.nama_anak ?? name,
          predicate: data.predikat_juara ?? '',
          nomor: data.nomor_peserta ?? '',
          kategori: data.kategori ?? '',
          tema: data.tema_event ?? '',
          usia: data.usia ?? '',
          domisili: data.domisili ?? '',
          tanggal: formatTanggalSertifikat(event?.announcementDate),
          eventLabel: event ? `Event Ke-${event.eventNumber}` : undefined,
          layerFonts: template.layoutConfig?.layerFonts,
        })
        files.push({
          name: `stiker-${trophyType}-${name.replace(/\s+/g, '-')}.png`,
          dataUrl: withDpi(png, 300),
        })
        return
      }
      const r = await renderTemplateDetailed({ template, photoUrl, data, dpi: 300 })
      if (r.photoFailed) { failed.push(`Stiker ${trophyType} — ${name}: foto gagal dimuat.`); return }
      files.push({
        name: `stiker-${trophyType}-${name.replace(/\s+/g, '-')}.png`,
        dataUrl: r.dataUrl,
      })
    } catch (err) {
      failed.push(`Stiker ${trophyType} — ${name}: ${err instanceof Error ? err.message : 'gagal render.'}`)
    }
  }

  const downloadStickers = async (): Promise<boolean> => {
    const files: { name: string; dataUrl: string }[] = []
    const failed: string[] = []
    for (const w of winners.filter((x) => x.trophyType)) {
      await addSticker(files, failed, w.trophyType, regOf(w)?.childFullName ?? w.awardTitle, photoOf(w), dataOf(w))
    }
    for (const reg of antiZonk) {
      const trophyType = event?.packages.find((p) => p.id === reg.packageId)?.trophyType
      await addSticker(files, failed, trophyType, reg.childFullName, reg.photos[0], registrationData(reg))
    }
    if (!files.length) {
      setSummary(failed.length ? `Stiker gagal: ${failed.join('; ')}` : 'Template stiker belum tersedia.')
      toast('Template stiker belum tersedia atau semua stiker gagal.', 'info')
      return false
    }
    await downloadZip(files, `stiker-piala-event-${event?.eventNumber}.zip`)
    setSummary(`${files.length} stiker berhasil${failed.length ? ` · gagal: ${failed.join('; ')}` : ''}`)
    return true
  }

  const downloadGrid = async (group: 'GOLDEN_TICKET' | 'VOUCHER_EXTRA'): Promise<boolean> => {
    const template = tpl(group === 'GOLDEN_TICKET' ? 'GRID_20_GOLDEN_TICKET' : 'GRID_20_VOUCHER')
    if (!template) { toast('Template grid tidak tersedia.', 'error'); return false }
    // A8: foto yang tidak bisa di-resolve dikeluarkan dari grid sebelum
    // render; indeks yang gagal dilaporkan eksplisit.
    const candidates = winners.filter((w) => w.awardGroup === group).slice(0, 20)
    const urls: string[] = []
    const failedNames: string[] = []
    for (const w of candidates) {
      const url = await resolvePhotoUrl(photoOf(w))
      if (url) urls.push(url)
      else failedNames.push(regOf(w)?.childFullName ?? w.awardTitle)
    }
    if (!urls.length) { toast('Belum ada pemenang pada kategori ini atau semua fotonya gagal dimuat.', 'info'); return false }
    // Fase 3 Tahap B: desain bawaan grid → mesin prototipe. Urutan sel
    // dari gridWinnerEntries (sumber sama dengan generate): foto terpilih
    // yang hilang TIDAK diam-diam diganti foto pertama — selnya kosong +
    // dilaporkan. Posisi sel dipertahankan (string kosong), tidak dipadatkan.
    const activeDesign = designForTemplate(template)
    if (activeDesign && designEngine(activeDesign) === 'proto') {
      const gridType = template.templateType === 'GRID_20_VOUCHER' ? 'GRID_20_VOUCHER' as const : 'GRID_20_GOLDEN_TICKET' as const
      const { entries, skipped } = gridWinnerEntries(state, eventId, gridType)
      const cellUrls: string[] = []
      const skippedNames: string[] = skipped.map((sk) => sk.reason)
      for (const entry of entries) {
        const photo = entry.reg.photos.find((ph) => ph.id === entry.photoId)
        const url = await resolvePhotoUrl(photo)
        if (!url) skippedNames.push(`${entry.reg.childFullName} (foto gagal dimuat)`)
        cellUrls.push(url ?? '')
      }
      const { dataUrl, failedCells } = await renderGridPng(gridType, {
        photoDataUrls: cellUrls,
        nomors: entries.map((e) => participantLabelOf(e.reg)),
        title: GRID_DEFS[gridType].defaultTitle,
        tema: event?.theme ?? '',
        eventLabel: event ? `Event Ke-${event.eventNumber}` : undefined,
        layerFonts: template.layoutConfig?.layerFonts,
      })
      if (failedCells.length || skippedNames.length) {
        setSummary(`Grid ${group === 'GOLDEN_TICKET' ? 'Golden Ticket' : 'Voucher'}: sel kosong ${failedCells.map((i) => i + 1).join(', ')}.${skippedNames.length ? ` Dilewati: ${skippedNames.join('; ')}.` : ''}`)
        toast('Sebagian sel grid kosong — lihat ringkasan.', 'error')
      }
      downloadDataUrl(dataUrl, `grid-20-${group.toLowerCase()}-event-${event?.eventNumber}.png`)
      return true
    }
    const { dataUrl, failedIndexes } = await renderGrid20Detailed(template, urls, group === 'GOLDEN_TICKET' ? '20 GOLDEN TICKET' : '20 JUARA TAMBAHAN', event?.theme ?? '')
    if (failedIndexes.length) {
      setSummary(`Grid ${group === 'GOLDEN_TICKET' ? 'Golden Ticket' : 'Voucher'}: ${failedIndexes.length} foto gagal dimuat (posisi ${failedIndexes.map((i) => i + 1).join(', ')}) — selnya kosong di gambar.${failedNames.length ? ` Foto tidak ditemukan: ${failedNames.join(', ')}.` : ''}`)
      toast(`${failedIndexes.length} foto gagal dimuat di grid.`, 'error')
    }
    downloadDataUrl(dataUrl, `grid-20-${group.toLowerCase()}-event-${event?.eventNumber}.png`)
    return true
  }

  // Poster satu pemenang saja (bukan batch ZIP semua pemenang): dipakai
  // tombol Buat poster per folder dan pembuatan otomatis saat folder
  // dibuka tetapi poster belum ada di perangkat ini (mis. dibuat di
  // aplikasi Android) — folder tidak tampil kosong membingungkan.
  const makePoster = async (w: Winner): Promise<boolean> => {
    const template = tpl('WINNER_SINGLE_FRAME')
    if (!template || !templateHasMaster(template)) {
      setPosterError((prev) => ({ ...prev, [w.id]: 'Poster belum bisa dibuat — master poster belum terpasang di halaman Template.' }))
      return false
    }
    const reg = regOf(w)
    if (!reg) {
      setPosterError((prev) => ({ ...prev, [w.id]: 'Data peserta pemenang tidak ditemukan.' }))
      return false
    }
    setBusy(`poster-${w.id}`)
    setPosterError((prev) => { const next = { ...prev }; delete next[w.id]; return next })
    try {
      const [resolved] = await resolveRegistrationPhotos([reg])
      const merged = {
        ...state,
        registrations: state.registrations.map((r) => (r.id === reg.id ? resolved : r)),
      }
      const { rows, skipped } = buildRowsDetailed(merged, eventId, 'WINNER_SINGLE_FRAME')
      const row = rows.find((r) => r.variant === `${w.id}-poster`)
      if (!row) {
        setPosterError((prev) => ({ ...prev, [w.id]: skipped[0]?.reason ?? 'Foto pemenang tidak ditemukan.' }))
        return false
      }
      const { files, failed } = await generateType(template, [row], saveGeneratedDesign, () => {}, { actor: state.currentUser?.name ?? state.currentUser?.email ?? 'staf', event: event ?? null })
      if (!files.length) {
        setPosterError((prev) => ({ ...prev, [w.id]: failed[0] ?? 'Poster belum berhasil dibuat. Ketuk Buat poster untuk mencoba lagi.' }))
        return false
      }
      return true
    } catch {
      setPosterError((prev) => ({ ...prev, [w.id]: 'Poster belum berhasil dibuat. Ketuk Buat poster untuk mencoba lagi.' }))
      return false
    } finally {
      setBusy('')
    }
  }

  const designsOf = (w: Winner) => generated.filter((d) => d.registrationId === w.registrationId)

  // Folder pemenang dibuka + poster belum ada di perangkat ini = buat
  // otomatis sekali; gagal berhenti di slot foto + tombol Buat poster.
  const autoPosterTried = useRef<Set<string>>(new Set())
  useEffect(() => {
    if (!openId) { autoPosterTried.current.clear(); return }
    const w = winners.find((x) => x.id === openId)
    if (!w || designsOf(w).length > 0) return
    if (busy === `poster-${w.id}` || autoPosterTried.current.has(w.id)) return
    autoPosterTried.current.add(w.id)
    void makePoster(w)
    // makePoster/designsOf membaca state terbaru tiap render; penjaga
    // autoPosterTried mencegah percobaan berulang.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId, winners, generated, busy])
  const orphanDesigns = generated.filter((d) => !winners.some((w) => w.registrationId === d.registrationId))
  const visibleWinners = winners.filter((w) => {
    const reg = regOf(w)
    const name = reg?.childFullName ?? w.childFullName ?? ''
    const q = query.trim().toLowerCase()
    if (category !== 'ALL' && (reg?.category ?? w.category) !== category) return false
    return !q || name.toLowerCase().includes(q) || String(reg?.participantNumber ?? w.participantNumber ?? '').includes(q.replace('#', '')) || (reg ? participantLabelOf(reg) : participantLabelOf(w)).toLowerCase() === q
  })
  const menuItemClass = 'flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm font-semibold text-slate-700 hover:bg-brand-50'

  const actions = [
    { id: 'poster', label: 'Poster ZIP', title: 'Poster Pemenang (ZIP)', icon: Download, fn: () => batch('WINNER_SINGLE_FRAME') },
    { id: 'cert', label: 'Sertifikat ZIP', title: 'E-Sertifikat Semua Peserta (ZIP)', icon: Award, fn: () => batch('E_CERTIFICATE') },
    { id: 'gt', label: 'Grid Golden', title: 'Grid 20 Golden Ticket', icon: Grid3X3, fn: () => downloadGrid('GOLDEN_TICKET') },
    { id: 'vo', label: 'Grid Voucher', title: 'Grid 20 Voucher', icon: Grid3X3, fn: () => downloadGrid('VOUCHER_EXTRA') },
    { id: 'sticker', label: 'Stiker ZIP', title: 'Stiker Piala (ZIP)', icon: Sticker, fn: downloadStickers },
  ]

  return (
    <div className="space-y-3">
      <Card>
        {/* Pola folder sama persis Frame Peserta (keputusan user
            2026-12-25): header ringkas + event + titik tiga, cari/filter,
            daftar folder, tombol utama marun per folder. Aksi ZIP/grid
            khusus pemenang masuk titik tiga, selalu bisa ditekan. */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold text-slate-900">Aset Pemenang</h2>
            <p className="text-xs text-slate-500">{winners.length} pemenang · poster siap {generated.length}</p>
          </div>
          <Select value={eventId} onChange={(e) => { setEventId(Number(e.target.value)); setOpenId(null) }} className="w-36" aria-label="Pilih event">
            {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
          </Select>
          <div className="relative">
            <button type="button" aria-label="Menu lain aset pemenang" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)} className="app-press flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-brand-50 hover:text-brand-700">
              <MoreVertical size={18} />
            </button>
            {menuOpen && (
              <div role="menu" aria-label="Menu lain" className="absolute right-0 top-12 z-20 w-64 overflow-hidden rounded-2xl border border-[var(--line)] bg-white shadow-[0_16px_40px_-16px_rgba(94,20,46,0.45)]">
                {actions.map((a) => (
                  <button key={a.id} type="button" role="menuitem" title={a.title} aria-label={a.title} className={menuItemClass}
                    onClick={() => { setMenuOpen(false); void run(a.id, a.title, a.fn) }}>
                    {busy === a.id ? <Loader2 size={15} className="animate-spin" /> : <a.icon size={15} />} {a.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        {(tpl('WINNER_SINGLE_FRAME') && isGenericFallbackTemplate(tpl('WINNER_SINGLE_FRAME')!) && !templateHasMaster(tpl('WINNER_SINGLE_FRAME')!)) && (
          <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">{GENERIC_FALLBACK_LABEL} — poster memakai desain sederhana sampai master PSD dipasang di halaman Template.</p>
        )}
        {summary && <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">{summary}</p>}
        {winners.length === 0 ? (
          <EmptyState icon={<Folder size={28} />} title="Belum ada pemenang" description="Terbitkan pemenang di Penjurian Owner — folder posternya muncul di sini." />
        ) : (
          <>
            <div className="mt-3 flex flex-wrap gap-2">
              <div className="relative min-w-44 flex-1">
                <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari nama / nomor…" aria-label="Cari pemenang menurut nama atau nomor"
                  className="min-h-11 w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:border-brand-400" />
              </div>
              <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-32" aria-label="Saring kategori pemenang">
                <option value="ALL">Semua kategori</option>
                <option value="BABY">Baby</option>
                <option value="KIDS">Kids</option>
                <option value="OPEN">Open</option>
              </Select>
            </div>
            {visibleWinners.length === 0 ? (
              <p className="mt-3 rounded-xl bg-slate-50 px-3 py-3 text-sm text-slate-500">Tidak ada pemenang yang cocok. Coba kata kunci atau saringan lain.</p>
            ) : (
              <div className="mt-2 divide-y divide-slate-100">
                {visibleWinners.map((w) => {
                  const reg = regOf(w)
                  const name = reg?.childFullName ?? w.childFullName ?? w.awardTitle
                  const photo = photoOf(w)
                  const designs = designsOf(w)
                  const open = openId === w.id
                  return (
                    <div key={w.id} className="py-2.5">
                      <button type="button" onClick={() => setOpenId(open ? null : w.id)} aria-expanded={open} aria-label={`Buka folder ${name}`} className="app-press flex min-h-14 w-full items-center gap-3 text-left">
                        {photo
                          ? <PhotoImg photoId={photo.id} src={photo.rawPhotoUrl} alt={`Foto ${name}`} className="h-11 w-11 shrink-0 rounded-xl border border-slate-200 object-cover" />
                          : <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-500"><Award size={17} /></span>}
                        <span className="min-w-0 flex-1">
                          <span className="block break-words text-sm font-bold text-slate-900">{(reg ? participantLabelOf(reg) : participantLabelOf(w)) || '#000'} · {name}</span>
                          <span className="block text-xs text-slate-500">
                            <span className="font-bold text-emerald-700">{w.awardTitle}</span>
                            {` · Poster siap ${designs.length} · ${categoryLabel(reg?.category ?? w.category ?? 'KIDS')}`}
                          </span>
                        </span>
                        <ChevronRight size={17} className={`shrink-0 text-slate-300 transition-transform ${open ? 'rotate-90' : ''}`} />
                      </button>
                      <button type="button" onClick={() => designs[0] ? void downloadDesign(designs[0]) : void makePoster(w)}
                        aria-label={`${designs[0] ? 'Unduh poster' : 'Buat poster'} — ${name}`}
                        className="app-press mt-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-brand-700 px-4 text-sm font-bold text-white shadow-[0_10px_24px_-12px_rgba(94,20,46,0.7)]">
                        {busy === `poster-${w.id}` ? <><Loader2 size={17} className="animate-spin" /> Membuat poster…</> : <><Download size={17} /> {designs[0] ? 'Unduh poster' : 'Buat poster'}</>}
                      </button>
                      <button type="button" aria-label={`Salin caption pemenang — ${name}`}
                        onClick={() => {
                          if (!event) { toast('Event tidak ditemukan.', 'error'); return }
                          void navigator.clipboard?.writeText(buildWinnerCaption(w, reg, event))
                            .then(() => toast('Caption pemenang disalin.'), () => toast('Gagal menyalin caption.', 'error'))
                        }}
                        className="app-press mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-[var(--line)] bg-white px-4 text-sm font-bold text-slate-700">
                        <ClipboardCopy size={15} /> Salin caption
                      </button>
                      {open && (
                        designs.length === 0 ? (
                          <div className="mt-2 grid grid-cols-2 gap-2">
                            <div className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                              {photo
                                ? <PhotoImg photoId={photo.id} src={photo.rawPhotoUrl} alt={`Foto ${name}`} className="aspect-square w-full object-cover opacity-80" />
                                : <span className="flex aspect-square w-full items-center justify-center bg-brand-50 text-brand-500"><Award size={28} /></span>}
                              <div className="space-y-1.5 p-2">
                                <p className="text-[11px] font-bold text-slate-700">Poster {w.awardTitle}</p>
                                {busy === `poster-${w.id}` ? (
                                  <p className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-700"><Loader2 size={13} className="animate-spin" /> Sedang dibuat…</p>
                                ) : (
                                  <>
                                    <p className="text-[11px] leading-snug text-slate-500">{posterError[w.id] ?? 'Poster belum dibuat di perangkat ini.'}</p>
                                    <Button size="sm" variant="ghost" className="w-full" onClick={() => void makePoster(w)}>Buat poster</Button>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="mt-2 grid grid-cols-2 gap-2">
                            {designs.map((design, designIndex) => (
                              <div key={design.id} className="flex min-w-0 flex-col gap-2 rounded-xl border border-slate-100 p-2">
                                <GeneratedThumb pngKey={design.pngKey} alt={`Poster — ${design.title}`} className="w-full" onPreview={() => setPreview({ winnerId: w.id, index: designIndex })} />
                                <span className="min-w-0 break-words text-[12px] font-medium leading-snug text-slate-800">{design.title}</span>
                                <div className="mt-auto grid grid-cols-2 gap-1.5">
                                  <Button size="sm" variant="ghost" className="min-w-0 px-1" onClick={() => setEditingDesign(design)}><Pencil size={14} /> Edit</Button>
                                  <Button size="sm" variant="ghost" className="min-w-0 px-1" onClick={() => void downloadDesign(design)}><Download size={14} /> PNG</Button>
                                  {design.psdKey && <Button size="sm" variant="ghost" className="min-w-0 px-1" onClick={() => void downloadPsd(design)}><Download size={14} /> PSD</Button>}
                                  <Button size="sm" variant="ghost" className="min-w-0 px-1" aria-label={`Hapus ${design.title}`} onClick={() => { removeGeneratedDesign(design.id); toast('Hasil dihapus.') }}><Trash2 size={14} /> Hapus</Button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )
                      )}
                    </div>
                  )
                })}
              </div>
            )}
            <p className="mt-3 text-xs font-medium text-slate-600">
              Alamat, resi, dan status pengiriman di{' '}
              <Link to="/admin/pengiriman" className="font-bold text-brand-700 underline">Pengiriman Hadiah</Link>.
            </p>
          </>
        )}
        {orphanDesigns.length > 0 && (
          <div className="mt-4 border-t border-slate-100 pt-3">
            <p className="mb-2 text-sm font-semibold text-slate-700">Hasil Generate ({orphanDesigns.length})</p>
            <GeneratedResults
              designs={orphanDesigns}
              registrations={state.registrations}
              activeEventId={eventId}
              events={state.events}
              emptyText="Belum ada hasil generate pemenang."
              onEdit={setEditingDesign}
              onDownloadPng={(design) => void downloadDesign(design)}
              onDownloadPsd={(design) => void downloadPsd(design)}
              onDelete={(design) => { removeGeneratedDesign(design.id); toast('Hasil dihapus.') }}
            />
          </div>
        )}
      </Card>
      {preview && (() => {
        const w = winners.find((x) => x.id === preview.winnerId)
        if (!w) return null
        const designs = designsOf(w)
        const actionClass = 'flex min-h-12 items-center justify-center gap-1.5 rounded-2xl bg-white/10 px-2 text-sm font-bold text-white ring-1 ring-white/25 hover:bg-white/20'
        return (
          <PhotoPreview
            items={designs.map((design) => ({
              id: design.id,
              title: design.title,
              subtitle: w.awardTitle,
              loadSrc: async () => (await resolveArtwork(design.pngKey)) ?? null,
            }))}
            index={preview.index}
            onClose={() => setPreview(null)}
            onIndexChange={(index) => setPreview({ winnerId: preview.winnerId, index })}
            actions={(_item, index) => {
              const design = designs[index]
              if (!design) return null
              return (
                <>
                  <button type="button" className={actionClass} onClick={() => { setPreview(null); setEditingDesign(design) }}><Pencil size={16} /> Edit</button>
                  <button type="button" className={actionClass} onClick={() => void downloadDesign(design)}><Download size={16} /> Unduh</button>
                </>
              )
            }}
          />
        )
      })()}
      {editingDesign && (<Suspense fallback={<EditorLoading />}><FabricDesignEditor design={editingDesign} onClose={() => setEditingDesign(null)} /></Suspense>)}
    </div>
  )
}
