import { useMemo, useState } from 'react'
import { Archive, ChevronDown, ChevronRight, Download, Folder, Loader2, Package, Pencil, Search, Share2, Trash2 } from 'lucide-react'
import { Badge, Button, useToast } from './ui'
import { GeneratedThumb } from './GeneratedThumb'
import { PhotoPreview } from './PhotoPreview'
import { resolveArtwork } from '../lib/assetStore'
import { downloadZip } from '../lib/canvasEngine'
import { TEMPLATE_LABELS } from '../lib/assetGenerator'
import { designBadgeLabel } from '../assets/masterPsd'
import { padNumber } from '../lib/utils'
import { defaultOpenGroupKeys, filterGeneratedGroups, groupGeneratedDesigns, type GeneratedGroup } from '../lib/generatedGroups'
import type { GeneratedDesign, Registration } from '../types'
import { archiveGeneratedDesign, readLocalArchiveMarks, type LocalArchiveMark } from '../lib/telegramArchive'
import { enqueueParticipantDesignUploads, retryGeneratedUploads } from '../lib/generatedArchive'

interface GeneratedResultsProps {
  designs: GeneratedDesign[]
  registrations: Pick<Registration, 'id' | 'childFullName' | 'participantNumber' | 'eventId' | 'photos'>[]
  /** Event aktif yang sedang dibuka + daftar event untuk label Event Ke-N. */
  activeEventId?: number
  events?: { id: number; eventNumber: number }[]
  /** Teks kosong bila belum ada hasil sama sekali. */
  emptyText: string
  /** Sembunyikan tombol Edit per desain bila mengembalikan false. */
  canEdit?: (design: GeneratedDesign) => boolean
  onEdit: (design: GeneratedDesign) => void
  onDownloadPng: (design: GeneratedDesign) => void
  onDownloadPsd: (design: GeneratedDesign) => void
  onDelete: (design: GeneratedDesign) => void
}

const fileBase = (design: GeneratedDesign): string =>
  design.title.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '') || 'hasil'

/**
 * Daftar Hasil Generate sebagai folder per peserta (laporan user
 * 2026-12-11): 100 peserta Anti Zonk = 100 folder ringkas, bukan 1000
 * baris. Folder tertutup tidak me-render thumbnail sama sekali, jadi
 * halaman tetap ringan. Pencarian nama/nomor di atas; folder hasil
 * pencarian terbuka otomatis. ZIP PNG/PSD per peserta dari tombol di
 * kepala folder.
 */
export function GeneratedResults({ designs, registrations, emptyText, canEdit, onEdit, onDownloadPng, onDownloadPsd, onDelete, activeEventId, events }: GeneratedResultsProps) {
  const toast = useToast()
  const [query, setQuery] = useState('')
  // null = belum disentuh user → pakai default (terbuka hanya bila sedikit).
  const [openKeys, setOpenKeys] = useState<Set<string> | null>(null)
  const [zipping, setZipping] = useState<string | null>(null)
  const [archiveMarks, setArchiveMarks] = useState<Record<string, LocalArchiveMark>>(() => readLocalArchiveMarks())
  const [archiving, setArchiving] = useState<string | null>(null)
  // Preview besar: ketuk thumbnail, geser antar hasil dalam folder ini.
  const [preview, setPreview] = useState<{ groupKey: string; index: number } | null>(null)
  // Folder dirender bertahap (20 dulu) — 100 folder sekaligus berat.
  const [groupLimit, setGroupLimit] = useState(20)

  const archiveDesign = async (design: GeneratedDesign, groupName: string) => {
    // Frame peserta: antrean unggah lintas device (frame + PSD,
    // photoId + thumbBase64 sampul galeri) — sama seperti folder
    // peserta, bukan arsip PNG polos tanpa photoId.
    const reg = design.registrationId
      ? registrations.find((r) => r.id === design.registrationId)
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

  const groups = useMemo(
    () => groupGeneratedDesigns(designs, registrations, activeEventId, TEMPLATE_LABELS),
    [designs, registrations, activeEventId],
  )
  const visible = useMemo(() => filterGeneratedGroups(groups, query), [groups, query])
  const searching = query.trim().length > 0
  const effectiveOpen = openKeys ?? defaultOpenGroupKeys(groups)
  const isOpen = (group: GeneratedGroup) => searching || effectiveOpen.has(group.key)

  const toggle = (group: GeneratedGroup) => {
    setOpenKeys((prev) => {
      const next = new Set(prev ?? defaultOpenGroupKeys(groups))
      if (next.has(group.key)) next.delete(group.key)
      else next.add(group.key)
      return next
    })
  }

  const downloadGroupZip = async (group: GeneratedGroup, kind: 'png' | 'psd') => {
    const key = `${group.key}:${kind}`
    setZipping(key)
    try {
      const files: { name: string; dataUrl: string }[] = []
      const usedNames = new Set<string>()
      let missing = 0
      for (const design of group.designs) {
        const artworkKey = kind === 'png' ? design.pngKey : design.psdKey
        const url = artworkKey ? await resolveArtwork(artworkKey) : undefined
        if (!url) { missing += 1; continue }
        let name = `${fileBase(design)}.${kind}`
        let n = 2
        while (usedNames.has(name)) { name = `${fileBase(design)}-${n}.${kind}`; n += 1 }
        usedNames.add(name)
        files.push({ name, dataUrl: url })
      }
      if (!files.length) {
        toast(`Tidak ada file ${kind.toUpperCase()} ${group.name} yang tersimpan di browser ini.`, 'error')
        return
      }
      const zipBase = group.participantNumber !== undefined
        ? `${padNumber(group.participantNumber)}-${group.name.replace(/\s+/g, '-')}`
        : group.name.replace(/\s+/g, '-')
      await downloadZip(files, `${zipBase}-${kind}.zip`)
      toast(
        `${files.length} file ${kind.toUpperCase()} ${group.name} diunduh sebagai ZIP.${missing ? ` ${missing} tidak tersimpan di browser ini.` : ''}`,
        missing ? 'error' : 'success',
      )
    } catch {
      toast(`Gagal membuat ZIP ${kind.toUpperCase()} ${group.name}.`, 'error')
    } finally {
      setZipping(null)
    }
  }

  // Bagikan satu hasil (pola Aset Peserta): Web Share file bila
  // didukung, jatuh ke unduh PNG jujur bila tidak.
  const shareDesign = async (design: GeneratedDesign) => {
    const url = await resolveArtwork(design.pngKey)
    if (!url) { toast('File hasil tidak tersimpan di browser ini.', 'error'); return }
    try {
      const blob = await (await fetch(url)).blob()
      const file = new File([blob], `${fileBase(design)}.png`, { type: 'image/png' })
      const nav = navigator as Navigator & {
        canShare?: (data: { files?: File[] }) => boolean
        share?: (data: { files?: File[]; title?: string }) => Promise<void>
      }
      if (nav.share && nav.canShare?.({ files: [file] })) {
        await nav.share({ files: [file], title: design.title })
        return
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return
    }
    onDownloadPng(design)
  }

  if (designs.length === 0) {
    return <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-4 text-center text-sm leading-relaxed text-slate-500">{emptyText}</p>
  }

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          value={query}
          onChange={(e) => { setQuery(e.target.value); setGroupLimit(20) }}
          placeholder="Cari nama atau nomor peserta…"
          aria-label="Cari hasil generate menurut nama atau nomor peserta"
          className="min-h-11 w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:border-brand-400"
        />
      </div>
      {visible.length === 0 ? (
        <p className="rounded-xl bg-slate-50 px-3 py-3 text-sm text-slate-500">
          Tidak ada hasil untuk “{query.trim()}”. Coba nama atau nomor peserta lain.
        </p>
      ) : visible.slice(0, groupLimit).map((group) => {
        const open = isOpen(group)
        const psdCount = group.designs.filter((d) => d.psdKey).length
        return (
          <div key={group.key} className="overflow-hidden rounded-xl border border-slate-200">
            <div className="bg-slate-50 px-3 py-2">
              <button
                type="button"
                onClick={() => toggle(group)}
                aria-expanded={open}
                className="flex min-h-11 w-full min-w-0 items-center gap-2 text-left"
              >
                {open ? <ChevronDown size={16} className="shrink-0 text-brand-600" /> : <ChevronRight size={16} className="shrink-0 text-brand-600" />}
                <Folder size={16} className="shrink-0 text-brand-500" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-slate-800">
                    {group.participantNumber !== undefined ? `#${padNumber(group.participantNumber)} · ` : ''}{group.name}
                  </span>
                  <span className="block text-[11px] text-slate-500">
                    {group.designs.length} hasil · PSD siap {group.psdReady}/{group.designs.length}
                    {group.psdFailed > 0 ? ` · PSD gagal ${group.psdFailed}` : ''}
                    {group.eventId !== undefined ? ` · Event Ke-${events?.find((e) => e.id === group.eventId)?.eventNumber ?? group.eventId}` : ''}
                  </span>
                  {!group.isActiveEventParticipant && (
                    <span className="mt-1 inline-block"><Badge tone="amber">Bukan peserta event aktif — hasil lama, tidak dihapus</Badge></span>
                  )}
                </span>
              </button>
              {(
                <span className="flex justify-end gap-1 pb-1">
                  <Button size="sm" variant="ghost" disabled={zipping !== null} onClick={() => void downloadGroupZip(group, 'png')}>
                    {zipping === `${group.key}:png` ? <Loader2 size={13} className="animate-spin" /> : <Package size={13} />} ZIP PNG
                  </Button>
                  {psdCount > 0 && (
                    <Button size="sm" variant="ghost" disabled={zipping !== null} onClick={() => void downloadGroupZip(group, 'psd')}>
                      {zipping === `${group.key}:psd` ? <Loader2 size={13} className="animate-spin" /> : <Package size={13} />} ZIP PSD
                    </Button>
                  )}
                </span>
              )}
            </div>
            {open && (
              <div className="grid grid-cols-2 gap-2 p-2 sm:grid-cols-3">
                {group.designs.map((design, designIndex) => {
                  const designSuffix = designBadgeLabel(design.templateType, design.designId, design.designLabel)
                  return (
                    <div key={design.id} className="flex min-w-0 flex-col gap-2 rounded-xl border border-slate-100 p-2">
                      <div className="flex min-w-0 flex-col items-stretch gap-1.5">
                      <GeneratedThumb pngKey={design.pngKey} alt={`Hasil generate — ${design.title}`} onPreview={() => setPreview({ groupKey: group.key, index: designIndex })} />
                      <span className="min-w-0 text-[12px] font-medium leading-snug text-slate-800">
                        {design.title} <Badge tone="slate">{TEMPLATE_LABELS[design.templateType]}{designSuffix ? ` — ${designSuffix}` : ''}</Badge>
                      </span>
                      </div>
                      <div className="mt-auto flex flex-wrap items-center gap-1 border-t border-slate-100 pt-2">
                      <Badge tone={design.psdStatus === 'ready' ? 'green' : design.psdStatus === 'failed' ? 'red' : 'amber'}>
                        {design.psdStatus === 'none' ? 'PNG siap' : `PSD: ${design.psdStatus === 'ready' ? 'siap' : design.psdStatus === 'failed' ? 'gagal' : 'menunggu'}`}
                      </Badge>
                      {archiveMarks[design.id] && (
                        <Badge tone={archiveMarks[design.id].status === 'SENT' ? 'green' : archiveMarks[design.id].status === 'FAILED' ? 'red' : 'slate'}>
                          Arsip Telegram: {archiveMarks[design.id].status === 'SENT' ? 'terkirim' : archiveMarks[design.id].status === 'FAILED' ? 'gagal' : 'dilewati'}
                        </Badge>
                      )}
                      <Button size="sm" variant="ghost" disabled={archiving === design.id} onClick={() => void archiveDesign(design, group.name)}>
                        {archiving === design.id ? <Loader2 size={14} className="animate-spin" /> : <Archive size={14} />}
                        {archiveMarks[design.id]?.status === 'FAILED' ? 'Ulangi' : 'Arsip'}
                      </Button>
                      {design.generatedBy && <span className="text-[11px] text-slate-400">{design.generatedBy}</span>}
                      <Button size="sm" variant="ghost" onClick={() => void shareDesign(design)}><Share2 size={14} /> Bagikan</Button>
                      {(!canEdit || canEdit(design)) && (
                        <Button size="sm" variant="ghost" onClick={() => onEdit(design)}><Pencil size={14} /> Edit</Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => onDownloadPng(design)}><Download size={14} /> PNG</Button>
                      {design.psdKey && <Button size="sm" variant="ghost" onClick={() => onDownloadPsd(design)}><Download size={14} /> PSD</Button>}
                      <Button size="sm" variant="ghost" aria-label={`Hapus ${design.title}`} onClick={() => onDelete(design)}><Trash2 size={14} /></Button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}
      {visible.length > groupLimit && (
        <div className="flex justify-center pt-1">
          <Button size="sm" variant="ghost" onClick={() => setGroupLimit((v) => v + 20)}>
            Tampilkan lebih banyak ({Math.min(groupLimit, visible.length)} dari {visible.length} folder)
          </Button>
        </div>
      )}
      {preview && (() => {
        const group = visible.find((g) => g.key === preview.groupKey)
        if (!group) return null
        const actionClass = 'flex min-h-12 items-center justify-center gap-1.5 rounded-2xl bg-white/10 px-2 text-sm font-bold text-white ring-1 ring-white/25 hover:bg-white/20'
        return (
          <PhotoPreview
            items={group.designs.map((design) => ({
              id: design.id,
              title: design.title,
              subtitle: `${TEMPLATE_LABELS[design.templateType]}${design.designLabel ? ` — ${design.designLabel}` : ''} · PSD: ${design.psdStatus === 'ready' ? 'siap' : design.psdStatus === 'none' ? 'PNG siap' : design.psdStatus}`,
              loadSrc: async () => (await resolveArtwork(design.pngKey)) ?? null,
            }))}
            index={preview.index}
            onClose={() => setPreview(null)}
            onIndexChange={(index) => setPreview({ groupKey: preview.groupKey, index })}
            actions={(_item, index) => {
              const design = group.designs[index]
              if (!design) return null
              return (
                <>
                  <button type="button" className={actionClass} disabled={!!canEdit && !canEdit(design)}
                    onClick={() => { setPreview(null); onEdit(design) }}>
                    <Pencil size={16} /> Edit
                  </button>
                  <button type="button" className={actionClass} onClick={() => onDownloadPng(design)}>
                    <Download size={16} /> Unduh
                  </button>
                  <button type="button" className={actionClass} onClick={() => void shareDesign(design)}>
                    <Share2 size={16} /> Bagikan
                  </button>
                </>
              )
            }}
          />
        )
      })()}
    </div>
  )
}
