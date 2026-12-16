import { useMemo, useState } from 'react'
import { Archive, Check, ChevronDown, ChevronRight, ClipboardCopy, Download, Folder, Heart, Image as ImageIcon, Loader2, MessageCircle, Package, Pencil, RefreshCw, Search, Share2, Sparkles, Trash2 } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, EmptyState, Input, SectionTitle, Select } from '../../components/ui'
import { useToast } from '../../components/ui'
import { categoryLabel, downloadDataUrl, formatBiayaRibu, getEvent, isApprovedStatus, padNumber, totalEngagement } from '../../lib/utils'
import { buildParticipantCaption } from '../../lib/publication'
import { downloadZip, GENERIC_FALLBACK_LABEL, isGenericFallbackTemplate } from '../../lib/canvasEngine'
import { renderFramePng } from '../../lib/protoEngine/render'
import { makeFrameInfo } from '../../lib/protoEngine/frameInfo'
import { resolveArtwork } from '../../lib/assetStore'
import { fetchPhotoDataUrl, resolveRegistrationPhotos } from '../../lib/gasPhoto'
import { PhotoImg } from '../../components/PhotoImg'
import { GeneratedResults } from '../../components/GeneratedResults'
import { GeneratedThumb } from '../../components/GeneratedThumb'
import { FabricDesignEditor } from '../../components/FabricDesignEditor'
import { buildRowsDetailed, downloadTypeZip, effectiveTemplate, generateType, loadRenderSetup, templateHasMaster, valuesOf } from '../../lib/assetGenerator'
import { renderPsdPngFromParsedDetailed } from '../../lib/psdEngine'
import { designForTemplate } from '../../assets/masterPsd'
import { autoGenerateJobBadge, frameJobKey } from '../../lib/autoGenerate'
import {
  buildParticipantFolders, defaultOpenFolderKeys, filterParticipantFolders, framedPhotoIndex,
  orphanFramedDesigns, type ParticipantFolder, type ParticipantFolderFilter,
} from '../../lib/participantFolders'
import { archiveGeneratedDesign, readLocalArchiveMarks, type LocalArchiveMark } from '../../lib/telegramArchive'
import type { EventTemplate, GeneratedDesign, Registration } from '../../types'

type ShareKind = 'framed' | 'raw'

const dataUrlToBlob = async (dataUrl: string): Promise<Blob> => (await fetch(dataUrl)).blob()
const extOf = (dataUrl: string): string => {
  const mime = /^data:([^;,]+)/.exec(dataUrl)?.[1] ?? ''
  if (mime.includes('png')) return 'png'
  if (mime.includes('webp')) return 'webp'
  return 'jpg'
}

/**
 * Tab Peserta di Aset & Generate — SATU folder per peserta
 * (rapikan aset 2026-12-16, rancangan sama dengan APK): kepala folder
 * nomor + nama + kategori + status posting + jumlah Mentah/Ber-frame;
 * dibuka berisi dua kelompok Mentah dan Ber-frame. Tidak ada lagi
 * kartu peserta terpisah dari folder Hasil Generate (folder dobel).
 * Bagikan dari folder: Ber-frame (bawaan) / Mentah, centang foto,
 * Web Share bila browser mendukung, selain itu unduh ZIP; caption
 * baku disalin untuk ditempel manual di Instagram (web tidak bisa
 * posting langsung ke IG / mengisi caption otomatis — dinyatakan).
 * Tandai Diposting memicu auto-generate frame bila belum ada
 * (store.markPosted); status + coba lagi tampil di folder ini.
 */
export function AsetPeserta() {
  const { state, setActiveEvent, markPosted, retryAutoGenerateParticipantFrame, saveGeneratedDesign, removeGeneratedDesign, updateEngagement } = useStore()
  const toast = useToast()
  const eventId = state.activeEventId ?? state.events.find((e) => e.status === 'OPEN')?.id ?? state.events[0]?.id ?? 0
  const setEventId = setActiveEvent
  const [busy, setBusy] = useState<string | null>(null)
  const [generating, setGenerating] = useState(false)
  const [progress, setProgress] = useState('')
  const [summary, setSummary] = useState('')
  const [engagement, setEngagement] = useState<Record<string, { likes: number; comments: number }>>({})
  const [editingDesign, setEditingDesign] = useState<GeneratedDesign | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<ParticipantFolderFilter>('ALL')
  const [category, setCategory] = useState('ALL')
  const [openKeys, setOpenKeys] = useState<Set<string> | null>(null)
  const [page, setPage] = useState(1)
  const [shareOpenKey, setShareOpenKey] = useState<string | null>(null)
  const [shareKind, setShareKind] = useState<ShareKind>('framed')
  const [shareChecked, setShareChecked] = useState<Record<string, boolean>>({})
  const [sharing, setSharing] = useState(false)
  const [archiveMarks, setArchiveMarks] = useState<Record<string, LocalArchiveMark>>(() => readLocalArchiveMarks())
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
  const searching = query.trim().length > 0 || filter !== 'ALL' || category !== 'ALL'
  // Filter/cari TIDAK membuka semua folder (100 peserta = halaman
  // berat): folder tertutup kecuali dibuka manual; hasil dipaginasi.
  const effectiveOpen = openKeys ?? (searching ? new Set<string>() : defaultOpenFolderKeys(folders))
  const isOpen = (folder: ParticipantFolder) => effectiveOpen.has(folder.key)
  const PAGE_SIZE = 20
  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE))
  const safePage = Math.min(page, pageCount)
  const pageFolders = visible.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  if (!template) return <Card><p className="text-sm text-slate-500">Template frame peserta belum tersedia.</p></Card>

  const toggleFolder = (folder: ParticipantFolder) => {
    setOpenKeys((prev) => {
      const next = new Set(prev ?? defaultOpenFolderKeys(folders))
      if (next.has(folder.key)) next.delete(folder.key)
      else next.add(folder.key)
      return next
    })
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
      for (const [token, layer] of Object.entries(setup.mapping)) {
        if (token !== 'foto' && layer && tokenValues[token] !== undefined) values[layer] = tokenValues[token]
      }
      const photoSlot = setup.slots[0]
      const photoList = photoSlot?.layer ? [{ layerName: photoSlot.layer, dataUrl: photoUrl }] : []
      const dataUrl = (await renderPsdPngFromParsedDetailed(setup.master, values, photoList, { fontOverrides: tpl.layoutConfig?.layerFonts })).dataUrl
      return { dataUrl, photoFailed: false, usedGenericFallback: false }
    }
    const variant = activeDesign?.id === 'pink' ? 'pink' : 'maroon'
    const pkg = event?.packages.find((p) => p.id === reg.packageId)
    const fee = pkg?.price ?? reg.finalAmount ?? reg.originalAmount ?? 0
    const dataUrl = await renderFramePng({
      photoDataUrl: photoUrl,
      name: reg.childFullName,
      sub: `#${padNumber(reg.participantNumber ?? 0)}${reg.category ? ` • ${reg.category}` : ''}`,
      variant,
      layerFonts: tpl.layoutConfig?.layerFonts,
      info: makeFrameInfo(
        event?.theme ?? '',
        state.prizes.filter((p) => p.eventId === eventId),
        formatBiayaRibu(fee),
        event ?? null,
        reg.ageDisplay ?? '',
        reg.domicile ?? '',
      ),
    })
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
          name: `${padNumber(reg.participantNumber ?? 0)}-${reg.childFullName.replace(/\s+/g, '-')}-${String.fromCharCode(65 + i)}.png`,
          dataUrl: r.dataUrl,
        })
      }
      if (!files.length) { toast('Semua foto gagal dimuat — frame tidak dibuat.', 'error'); return }
      await downloadZip(files, `frame-${padNumber(reg.participantNumber ?? 0)}-${reg.childFullName.replace(/\s+/g, '-')}.zip`)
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
      downloadDataUrl(r.dataUrl, `${padNumber(reg.participantNumber ?? 0)}-${reg.childFullName.replace(/\s+/g, '-')}-${String.fromCharCode(65 + index)}.png`)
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
      setShareKind('framed')
      // Bawaan: semua foto tercentang.
      setShareChecked(Object.fromEntries(folder.registration.photos.map((_, i) => [`${folder.key}:${i}`, true])))
    }
  }

  const collectShareFiles = async (folder: ParticipantFolder): Promise<{ name: string; dataUrl: string }[]> => {
    const reg = folder.registration
    const base = `${padNumber(reg.participantNumber ?? 0)}-${reg.childFullName.replace(/\s+/g, '-')}`
    const files: { name: string; dataUrl: string }[] = []
    const failed: string[] = []
    for (let i = 0; i < reg.photos.length; i++) {
      if (!shareChecked[`${folder.key}:${i}`]) continue
      const photo = reg.photos[i]!
      try {
        if (shareKind === 'raw') {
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

  const shareFolder = async (folder: ParticipantFolder, mode: 'share' | 'zip') => {
    const reg = folder.registration
    const selected = reg.photos.filter((_, i) => shareChecked[`${folder.key}:${i}`]).length
    if (!selected) { toast('Centang dulu foto yang mau dibagikan.', 'error'); return }
    setSharing(true)
    try {
      const captionCopied = await copyCaption(reg)
      const files = await collectShareFiles(folder)
      if (!files.length) { toast('Tidak ada foto yang berhasil disiapkan.', 'error'); return }
      const zipName = `${padNumber(reg.participantNumber ?? 0)}-${reg.childFullName.replace(/\s+/g, '-')}-${shareKind === 'framed' ? 'berframe' : 'mentah'}.zip`
      if (mode === 'zip') {
        await downloadZip(files, zipName)
        toast(`${files.length} foto ${shareKind === 'framed' ? 'ber-frame' : 'mentah'} diunduh sebagai ZIP.${captionCopied ? ' Caption tersalin — tempel manual di Instagram.' : ' Caption gagal disalin — pakai tombol Caption.'}`, 'success')
        return
      }
      const caption = event ? buildParticipantCaption(reg, event) : ''
      const shareFiles = await Promise.all(files.map(async (f) => new File([await dataUrlToBlob(f.dataUrl)], f.name, { type: f.name.endsWith('.png') ? 'image/png' : 'image/jpeg' })))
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
    }
  }

  const engagementOf = (reg: Registration) => engagement[reg.id] ?? { likes: reg.likes ?? 0, comments: reg.comments ?? 0 }
  const webShareSupported = typeof navigator !== 'undefined' && 'share' in navigator

  return (
    <div className="space-y-3">
      <Card>
        <SectionTitle title="Aset Peserta" subtitle="Satu folder per peserta: foto mentah dan ber-frame, bagikan, caption, dan tandai sudah diposting" action={
          <div className="flex flex-wrap items-center gap-2">
            <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-48">
              {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
            </Select>
            <Button size="sm" onClick={generateAll} disabled={generating || !templateHasMaster(template) || !approved.length}>
              {generating ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} {generating ? 'Menggenerate...' : 'Generate Semua Frame'}
            </Button>
          </div>
        } />
        {(progress || summary) && (
          <div className="mb-3 space-y-2">
            {progress && <p className="rounded-lg bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-800">{progress}</p>}
            {summary && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">{summary}</p>}
          </div>
        )}
        <p className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-xs font-medium text-slate-600">Frame dibuat otomatis saat peserta ditandai Diposting — hasilnya masuk folder peserta yang sama, tanpa perlu menekan Generate Semua Frame. Batas web: bagikan membuka menu bagikan perangkat (pilih Instagram bila muncul) atau mengunduh ZIP; web tidak bisa posting langsung ke Instagram dan caption tidak terisi otomatis — caption disalin untuk ditempel manual.</p>
        {isGenericFallbackTemplate(template) && !templateHasMaster(template) && (
          <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">{GENERIC_FALLBACK_LABEL} — unduh frame memakai desain sederhana sampai master PSD dipasang di halaman Template.</p>
        )}
        {approved.length === 0 ? (
          <EmptyState icon={<ImageIcon size={28} />} title="Belum ada peserta disetujui" description="Approve pendaftar di halaman Verifikasi untuk menghasilkan aset." />
        ) : (
          <>
            <div className="mb-3 flex flex-wrap gap-2">
              <div className="relative min-w-52 flex-1">
                <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  value={query}
                  onChange={(e) => { setQuery(e.target.value); setPage(1); setOpenKeys(null) }}
                  placeholder="Cari nama, nomor, atau akun IG…"
                  aria-label="Cari folder peserta menurut nama atau nomor"
                  className="min-h-11 w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:border-brand-400"
                />
              </div>
              <Select value={filter} onChange={(e) => { setFilter(e.target.value as ParticipantFolderFilter); setPage(1); setOpenKeys(null) }} className="w-44" aria-label="Saring status folder peserta">
                <option value="ALL">Semua status</option>
                <option value="POSTED">Sudah diposting</option>
                <option value="NOT_POSTED">Belum diposting</option>
                <option value="FRAME_READY">Frame siap semua</option>
                <option value="FRAME_INCOMPLETE">Frame belum lengkap</option>
              </Select>
              <Select value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); setOpenKeys(null) }} className="w-36" aria-label="Saring kategori peserta">
                <option value="ALL">Semua kategori</option>
                <option value="BABY">Baby</option>
                <option value="KIDS">Kids</option>
                <option value="OPEN">Open</option>
              </Select>
            </div>
            {visible.length === 0 ? (
              <p className="rounded-xl bg-slate-50 px-3 py-3 text-sm text-slate-500">Tidak ada folder peserta yang cocok. Coba kata kunci atau saringan lain.</p>
            ) : (
              <div className="space-y-2">
                {pageFolders.map((folder) => {
                  const reg = folder.registration
                  const open = isOpen(folder)
                  const job = state.autoGenerateJobs?.[frameJobKey(reg.id)]
                  const jobBadge = autoGenerateJobBadge(job, 'Frame')
                  const jobRunning = job?.status === 'generating'
                  const showRetry = !jobRunning && !folder.frameComplete && (folder.posted || job?.status === 'failed')
                  return (
                    <div key={folder.key} className="overflow-hidden rounded-xl border border-slate-200">
                      <div className="bg-slate-50 px-3 py-2">
                        <button type="button" onClick={() => toggleFolder(folder)} aria-expanded={open} className="flex min-h-11 w-full min-w-0 items-center gap-2 text-left">
                          {open ? <ChevronDown size={16} className="shrink-0 text-brand-600" /> : <ChevronRight size={16} className="shrink-0 text-brand-600" />}
                          <Folder size={16} className="shrink-0 text-brand-500" />
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-slate-800">
                              #{padNumber(reg.participantNumber ?? 0)} · {reg.childFullName}
                              <Badge tone={reg.category === 'BABY' ? 'purple' : reg.category === 'OPEN' ? 'amber' : 'blue'}>{categoryLabel(reg.category)}</Badge>
                              <Badge tone={folder.posted ? 'green' : 'slate'}>{folder.posted ? 'Sudah diposting' : 'Belum diposting'}</Badge>
                              {folder.serverFrameReady && <Badge tone="green">Ber-frame siap (server)</Badge>}
                              {jobBadge && <Badge tone={jobBadge.tone}>{jobBadge.label}</Badge>}
                            </span>
                            <span className="block text-[11px] text-slate-500">
                              Mentah {folder.rawCount} · Ber-frame {folder.framedCount}/{folder.rawCount}
                              {reg.instagramHandle ? ` · ${reg.instagramHandle}` : ''}{reg.ageDisplay ? ` · ${reg.ageDisplay}` : ''}
                            </span>
                          </span>
                        </button>
                      </div>
                      {open && (
                        <div className="space-y-3 p-3">
                          <div className="flex flex-wrap gap-2">
                            <Button size="sm" variant="ghost" onClick={async () => { const ok = await copyCaption(reg); toast(ok ? 'Caption baku SOP disalin — tempel manual di Instagram.' : 'Gagal menyalin caption.', ok ? 'success' : 'error') }}><ClipboardCopy size={14} /> Caption</Button>
                            <Button size="sm" variant="ghost" onClick={async () => { const res = await markPosted(reg.id); toast(res.ok ? `${res.message} Frame dibuat otomatis bila belum ada.` : res.message, res.ok ? 'success' : 'error') }} disabled={folder.posted}>
                              {folder.posted ? <><Check size={14} /> Diposting</> : 'Tandai Posted'}
                            </Button>
                            <Button size="sm" onClick={() => openShare(folder)} aria-expanded={shareOpenKey === folder.key}><Share2 size={14} /> Bagikan</Button>
                            <Button size="sm" variant="ghost" onClick={() => downloadAll(reg)} disabled={busy === reg.id}>
                              {busy === reg.id ? <Loader2 size={14} className="animate-spin" /> : <Package size={14} />} Download ZIP
                            </Button>
                          </div>
                          {(job || showRetry) && (
                            <div className={`flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium ${job?.status === 'failed' ? 'bg-rose-50 text-rose-800' : jobRunning ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-800'}`}>
                              <span className="min-w-0 flex-1">
                                {jobRunning
                                  ? 'Frame otomatis: sedang dibuat…'
                                  : job?.status === 'failed'
                                    ? `Frame otomatis gagal: ${job.message}`
                                    : job
                                      ? job.message
                                      : `Sudah diposting tetapi ber-frame baru ${folder.framedCount}/${folder.rawCount}.`}
                              </span>
                              {showRetry && (
                                <Button size="sm" variant="ghost" onClick={() => { const res = retryAutoGenerateParticipantFrame(reg.id); toast(res.message, res.ok ? 'success' : 'error') }}>
                                  <RefreshCw size={13} /> {job?.status === 'failed' ? 'Coba lagi' : 'Generate frame'}
                                </Button>
                              )}
                            </div>
                          )}
                          {shareOpenKey === folder.key && (
                            <div className="space-y-2 rounded-xl border border-brand-100 bg-brand-50/60 p-3">
                              <p className="text-xs font-bold text-brand-800">Bagikan foto {reg.childFullName}</p>
                              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Jenis foto yang dibagikan">
                                <button type="button" role="radio" aria-checked={shareKind === 'framed'} onClick={() => setShareKind('framed')} className={`min-h-11 rounded-xl px-3 text-xs font-bold ${shareKind === 'framed' ? 'bg-brand-700 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200'}`}>Ber-frame (bawaan)</button>
                                <button type="button" role="radio" aria-checked={shareKind === 'raw'} onClick={() => setShareKind('raw')} className={`min-h-11 rounded-xl px-3 text-xs font-bold ${shareKind === 'raw' ? 'bg-brand-700 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200'}`}>Mentah</button>
                              </div>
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
                                <Button size="sm" onClick={() => void shareFolder(folder, 'share')} disabled={sharing}>
                                  {sharing ? <Loader2 size={14} className="animate-spin" /> : <Share2 size={14} />} {webShareSupported ? 'Bagikan…' : 'Bagikan (unduh ZIP)'}
                                </Button>
                                <Button size="sm" variant="ghost" onClick={() => void shareFolder(folder, 'zip')} disabled={sharing}><Package size={14} /> Unduh ZIP</Button>
                                <Button size="sm" variant="ghost" onClick={async () => { const ok = await copyCaption(reg); toast(ok ? 'Caption tersalin — tempel manual di Instagram.' : 'Gagal menyalin caption.', ok ? 'success' : 'error') }}><ClipboardCopy size={14} /> Salin caption</Button>
                              </div>
                              <p className="text-[11px] leading-relaxed text-slate-500">Caption baku otomatis disalin saat membagikan/mengunduh. Web tidak bisa posting langsung ke Instagram atau mengisi caption otomatis: pilih Instagram di menu bagikan bila muncul, lalu tempel caption; bila menu bagikan tidak ada, foto diunduh sebagai ZIP untuk diunggah manual.</p>
                            </div>
                          )}
                          <div className="flex flex-wrap items-end gap-3 rounded-xl bg-slate-50 px-3 py-2">
                            <span className="flex items-center gap-1 text-xs font-semibold text-slate-600"><Heart size={13} className="text-rose-500" /> Interaksi IG (Best Popular)</span>
                            <Input label="Like" type="number" min={0} className="w-24" value={engagementOf(reg).likes} onChange={(e) => setEngagement((prev) => ({ ...prev, [reg.id]: { ...engagementOf(reg), likes: Number(e.target.value) } }))} />
                            <Input label="Komentar" type="number" min={0} className="w-24" value={engagementOf(reg).comments} onChange={(e) => setEngagement((prev) => ({ ...prev, [reg.id]: { ...engagementOf(reg), comments: Number(e.target.value) } }))} />
                            <Button size="sm" variant="ghost" onClick={async () => { const v = engagementOf(reg); const res = await updateEngagement(reg.id, v.likes, v.comments); toast(res.message, res.ok ? 'success' : 'error') }}>Simpan</Button>
                            <span className="flex items-center gap-1 text-xs text-slate-500"><MessageCircle size={13} /> Total {totalEngagement(engagementOf(reg))}</span>
                          </div>
                          <div>
                            <p className="mb-2 text-xs font-bold text-slate-700">Mentah ({folder.rawCount})</p>
                            <div className="flex flex-wrap gap-2">
                              {reg.photos.map((p, i) => (
                                <div key={p.id} className="group relative">
                                  <PhotoImg photoId={p.id} src={p.rawPhotoUrl} alt={`Foto mentah ${p.photoIndex} ${reg.childFullName}`} className="h-24 w-20 rounded-lg border border-slate-200 object-cover" />
                                  <div className={`absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-lg bg-slate-900/60 text-white transition ${busy === `${reg.id}-${i}` ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
                                    <button title="Download frame ini" disabled={busy === `${reg.id}-${i}`} onClick={() => downloadOne(reg, p, i)} className="flex items-center gap-1 rounded-md bg-white/20 px-2 py-1 text-[11px] font-semibold hover:bg-white/30 disabled:opacity-70">
                                      {busy === `${reg.id}-${i}` ? <><Loader2 size={13} className="animate-spin" /> Membuat…</> : <><Download size={13} /> Frame</>}
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                          <div>
                            <p className="mb-2 text-xs font-bold text-slate-700">Ber-frame ({folder.framedCount}/{folder.rawCount})</p>
                            {folder.framedDesigns.length === 0 ? (
                              <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
                                Belum ada hasil ber-frame tersimpan di browser ini. Tandai Diposting untuk membuat otomatis, atau pakai Bagikan/Download ZIP (frame dibuat saat itu juga).
                              </p>
                            ) : (
                              <div className="space-y-2">
                                {folder.framedDesigns.map((design) => (
                                  <div key={design.id} className="flex flex-col gap-2 rounded-xl border border-slate-100 p-2 sm:flex-row sm:flex-wrap sm:items-center">
                                    <div className="flex min-w-0 flex-1 items-center gap-2">
                                      <GeneratedThumb pngKey={design.pngKey} alt={`Ber-frame — ${design.title}`} />
                                      <span className="min-w-0 flex-1 text-sm font-medium text-slate-800">{design.title}</span>
                                    </div>
                                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                                      <Badge tone={design.psdStatus === 'ready' ? 'green' : design.psdStatus === 'failed' ? 'red' : 'amber'}>
                                        PSD: {design.psdStatus === 'ready' ? 'siap' : design.psdStatus === 'failed' ? 'gagal' : 'menunggu'}
                                      </Badge>
                                      {archiveMarks[design.id] && (
                                        <Badge tone={archiveMarks[design.id].status === 'SENT' ? 'green' : archiveMarks[design.id].status === 'FAILED' ? 'red' : 'slate'}>
                                          Arsip Telegram: {archiveMarks[design.id].status === 'SENT' ? 'terkirim' : archiveMarks[design.id].status === 'FAILED' ? 'gagal' : 'dilewati'}
                                        </Badge>
                                      )}
                                      <Button size="sm" variant="ghost" disabled={archiving === design.id} onClick={() => void archiveDesign(design, reg.childFullName)}>
                                        {archiving === design.id ? <Loader2 size={14} className="animate-spin" /> : <Archive size={14} />}
                                        {archiveMarks[design.id]?.status === 'FAILED' ? 'Kirim ulang arsip' : 'Arsipkan'}
                                      </Button>
                                      <Button size="sm" variant="ghost" onClick={() => setEditingDesign(design)}><Pencil size={14} /> Edit</Button>
                                      <Button size="sm" variant="ghost" onClick={() => void downloadDesign(design)}><Download size={14} /> PNG</Button>
                                      {design.psdKey && <Button size="sm" variant="ghost" onClick={() => void downloadPsd(design)}><Download size={14} /> PSD</Button>}
                                      <Button size="sm" variant="ghost" aria-label={`Hapus ${design.title}`} onClick={() => { removeGeneratedDesign(design.id); toast('Hasil dihapus.') }}><Trash2 size={14} /></Button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
            {pageCount > 1 && (
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <Button size="sm" variant="ghost" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>Sebelumnya</Button>
                <span className="text-xs font-semibold text-slate-600">Halaman {safePage} dari {pageCount} · {visible.length} folder</span>
                <Button size="sm" variant="ghost" disabled={safePage >= pageCount} onClick={() => setPage(safePage + 1)}>Berikutnya</Button>
              </div>
            )}
            {orphans.length > 0 && (
              <div className="mt-4 border-t border-slate-100 pt-3">
                <p className="mb-2 text-sm font-semibold text-slate-700">Hasil ber-frame tanpa peserta aktif ({orphans.length})</p>
                <p className="mb-2 text-xs text-slate-500">Hasil lama yang pesertanya tidak ada di daftar event ini — ditampilkan apa adanya, tidak dihapus dan tidak didobel ke folder peserta.</p>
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
      <FabricDesignEditor design={editingDesign} onClose={() => setEditingDesign(null)} />
    </div>
  )
}
