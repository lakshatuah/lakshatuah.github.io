/** Pusat Teks ringkas (2026-12-28): kartu alat DM Rekrut + Template
 *  Isian di atas (tidak diulang di daftar bawah), kelompok Caption IG/
 *  WhatsApp/DM/Lainnya buka-tutup satu terbuka, pencarian kecil,
 *  editor satu layar HP dengan sisip token di kursor, contoh terisi
 *  live, dan draf persisten localStorage. Kontrak kelompok/variasi
 *  sama dengan APK: EVENT_TEXT_GROUPS + tepat satu variasi aktif
 *  (tanpa variasi aktif = teks bawaan server yang berlaku). */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, Copy, Pencil, Plus, Search, Share2, Trash2, X } from 'lucide-react'
import { useStore } from '../store/store'
import { Badge, Button, Card, ConfirmDialog, Input, Modal, SectionTitle, useToast } from './ui'
import { gas } from '../lib/gas'
import {
  EVENT_TEXT_GROUPS, EVENT_TEXT_KEYS, EVENT_TEXT_LABELS, EVENT_TEXT_TOKENS,
  EVENT_TEXT_TOOL_KEYS, TEMPLATE_ISIAN_DEFAULT, eventTextGroupKeyOf,
  publicTokenValues, renderEventText, sampleTokenValues,
  type EventTextKey,
} from '../lib/limaFitur'
import type { ContestEvent } from '../types'

interface TextVariant { id: string; label: string; body: string; isActive: boolean; sortOrder: number; updatedBy: string; updatedAt: string }
interface EventTextRow {
  key: string; label: string; group: string; groupKey?: string
  defaultBody: string; activeVariantId: string; activeBody: string
  activeSource: string; variants: TextVariant[]
}
interface EditorState {
  key: EventTextKey
  variantId: string
  mode: 'edit' | 'baru'
  label: string
  body: string
  initialLabel: string
  initialBody: string
  restoredDraft: boolean
}

const HINTS: Record<string, string> = {
  caption_peserta: 'Dipakai: caption Bagikan frame peserta (Cek Status) dan publikasi peserta.',
  caption_pemenang: 'Dipakai: caption publikasi pemenang.',
  caption_promo: 'Dipakai: caption promo event.',
  wa_diterima: 'Dipakai: tombol WA pendaftaran diterima di Verifikasi.',
  wa_pengingat_belum_bayar: 'Dipakai: tombol WA pengingat di Verifikasi untuk peserta belum bayar.',
  wa_frame_posting: 'Dipakai: tombol WA frame sudah diposting di Verifikasi.',
  wa_pemenang: 'Dipakai: tombol WA Selamat di Pengiriman — hanya untuk pemenang, hanya selama hadiah belum selesai dikirim.',
  wa_pengiriman_hadiah: 'Dipakai: tombol WA pengiriman hadiah di Pengiriman pemenang.',
  dm_rekrut: 'Alat rekrut: salin/bagikan teks aktif yang sudah terisi event, tema, kategori, dan IG resmi, lalu tempel ke DM Instagram.',
  dm_kirim_golden: 'Dipakai: tombol Salin teks DM di Golden Ticket.',
  pengumuman: 'Dipakai: tampil di Beranda publik sebagai pengumuman panitia; token event/tema/IG terisi otomatis.',
  syarat_singkat: 'Dipakai: tampil di langkah Paket halaman Daftar; token event/tema/IG terisi otomatis.',
  bagikan_link: 'Dipakai: teks Bagikan Frame di Cek Status.',
  template_isian_peserta: 'Alat isian: salin/bagikan ke DM/WA peserta supaya data rapi dan terbaca kotak Tempel data peserta di Daftar Manual. Satu sumber server yang sama dibaca Daftar Manual.',
}

const copyText = async (text: string): Promise<boolean> => {
  try { await navigator.clipboard.writeText(text); return true } catch { return false }
}
const fmtDate = (iso: string): string => {
  if (!iso) return '-'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
}
const draftKeyOf = (eventId: number, key: string, variantId: string, mode: string) =>
  `laksha-pusat-teks-draf-v1:${eventId}:${key}:${variantId || mode}`
const readDraft = (k: string): { label: string; body: string } | null => {
  try {
    const raw = localStorage.getItem(k)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { label?: unknown; body?: unknown }
    return typeof parsed.body === 'string'
      ? { label: typeof parsed.label === 'string' ? parsed.label : '', body: parsed.body }
      : null
  } catch { return null }
}
const writeDraft = (k: string, label: string, body: string) => {
  try { localStorage.setItem(k, JSON.stringify({ label, body, savedAt: new Date().toISOString() })) } catch { /* penuh */ }
}
const clearDraft = (k: string) => { try { localStorage.removeItem(k) } catch { /* abaikan */ } }

export function PusatTeksPanel() {
  const { state, gasEnabled, gasRefresh } = useStore()
  const event: ContestEvent | undefined = state.events.find((e) => e.id === state.activeEventId)
    ?? state.events.find((e) => e.status === 'OPEN')
    ?? state.events[state.events.length - 1]
  const toast = useToast()
  const [rows, setRows] = useState<EventTextRow[]>([])
  const [loading, setLoading] = useState(false)
  const [query, setQuery] = useState('')
  const [openGroup, setOpenGroup] = useState<string>('caption_ig')
  const [openKey, setOpenKey] = useState<string>('')
  const [openTool, setOpenTool] = useState<string>('')
  const [editor, setEditor] = useState<EditorState | null>(null)
  const [confirmClose, setConfirmClose] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<{ row: EventTextRow; variant: TextVariant } | null>(null)
  const [busy, setBusy] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const load = useCallback(async () => {
    if (!event || !gasEnabled) return
    setLoading(true)
    try {
      const res = await gas<{ texts: EventTextRow[] }>('getEventTexts', { eventId: event.id }, { withSession: true })
      setRows(res.texts ?? [])
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal memuat Pusat Teks.', 'error')
    } finally { setLoading(false) }
  }, [event, gasEnabled, toast])

  useEffect(() => { void load() }, [load])

  // Cadangan sebelum baris server tiba / mode tanpa server: teks aktif
  // dari bootstrap event.texts (sumber server yang sama).
  const displayRows: EventTextRow[] = useMemo(() => {
    if (rows.length) return rows
    if (!event) return []
    return EVENT_TEXT_KEYS.map((key) => ({
      key, label: EVENT_TEXT_LABELS[key], group: '', groupKey: eventTextGroupKeyOf(key),
      defaultBody: key === 'template_isian_peserta' ? TEMPLATE_ISIAN_DEFAULT : '',
      activeVariantId: '', activeBody: (event.texts?.[key] ?? '').trim()
        || (key === 'template_isian_peserta' ? TEMPLATE_ISIAN_DEFAULT : ''),
      activeSource: (event.texts?.[key] ?? '').trim() ? 'SAVED' : 'DEFAULT',
      variants: [],
    }))
  }, [rows, event])

  const rowOf = (key: string) => displayRows.find((r) => r.key === key)

  // Draf edit persisten: setiap perubahan tersimpan di perangkat,
  // tidak hilang pindah aplikasi/reload; dibersihkan setelah
  // simpan/buang.
  useEffect(() => {
    if (!editor || !event) return
    const k = draftKeyOf(event.id, editor.key, editor.variantId, editor.mode)
    if (editor.body !== editor.initialBody || editor.label !== editor.initialLabel) {
      writeDraft(k, editor.label, editor.body)
    }
  }, [editor, event])

  if (!event) return <Card><p className="text-sm text-slate-500">Belum ada event aktif.</p></Card>

  // Contoh terisi jujur per permukaan: teks publik/alat memakai nilai
  // publik asli (event/tema/IG resmi, token peserta dibuang bersih),
  // caption/WA peserta memakai data contoh.
  const previewValues = (key: string) =>
    (EVENT_TEXT_TOOL_KEYS as readonly string[]).includes(key)
      || key === 'pengumuman' || key === 'syarat_singkat'
      ? publicTokenValues(event)
      : key === 'caption_promo'
        ? { ...publicTokenValues(event), paket: sampleTokenValues(event).paket, jumlah: sampleTokenValues(event).jumlah }
        : key === 'dm_kirim_golden'
          ? { ...publicTokenValues(event), kode: sampleTokenValues(event).kode, link: sampleTokenValues(event).link }
          : key === 'bagikan_link'
            ? { ...sampleTokenValues(event), ig: publicTokenValues(event).ig }
            : sampleTokenValues(event)
  const filledOf = (row: EventTextRow): string =>
    renderEventText(row.activeBody, previewValues(row.key))

  const shareText = async (text: string, label: string) => {
    try {
      if (navigator.share) { await navigator.share({ text }); return }
      throw new Error('share tidak tersedia')
    } catch {
      toast(await copyText(text) ? `${label} disalin — tempel ke DM/WA peserta.` : `Gagal menyalin ${label.toLowerCase()}.`, 'success')
    }
  }

  const openEditor = (row: EventTextRow, mode: 'edit' | 'baru', variant?: TextVariant) => {
    const activeVariant = row.variants.find((v) => v.isActive)
    const source = variant ?? (mode === 'edit' ? activeVariant : undefined)
    const initialBody = source?.body ?? row.activeBody ?? row.defaultBody
    const initialLabel = source?.label ?? ''
    const variantId = source?.id ?? ''
    const draft = readDraft(draftKeyOf(event.id, row.key, variantId, mode))
    const restored = !!draft && (draft.body !== initialBody || draft.label !== initialLabel)
    setEditor({
      key: row.key as EventTextKey, variantId, mode,
      label: restored ? draft.label : initialLabel,
      body: restored ? draft.body : initialBody,
      initialLabel, initialBody, restoredDraft: restored,
    })
    if (restored) toast('Draf belum tersimpan dipulihkan dari perangkat ini.', 'success')
  }

  const editorDirty = !!editor && (editor.body !== editor.initialBody || editor.label !== editor.initialLabel)
  const requestCloseEditor = () => {
    if (editorDirty) setConfirmClose(true)
    else setEditor(null)
  }
  const discardDraft = () => {
    if (!editor) return
    clearDraft(draftKeyOf(event.id, editor.key, editor.variantId, editor.mode))
    setEditor({ ...editor, label: editor.initialLabel, body: editor.initialBody, restoredDraft: false })
    toast('Draf dibuang — kembali ke teks tersimpan.', 'success')
  }

  const saveEditor = async (isActive: boolean) => {
    if (!editor) return
    if (!editor.body.trim()) { toast('Isi teks wajib diisi.', 'error'); return }
    setBusy(true)
    try {
      await gas('saveEventText', {
        eventId: event.id, textKey: editor.key, body: editor.body,
        ...(editor.variantId ? { id: editor.variantId } : {}),
        ...(editor.label.trim() ? { label: editor.label.trim() } : {}),
        isActive,
      }, { withSession: true })
      clearDraft(draftKeyOf(event.id, editor.key, editor.variantId, editor.mode))
      toast(isActive ? 'Teks tersimpan dan aktif untuk event ini.' : 'Variasi teks tersimpan.', 'success')
      setEditor(null)
      await load()
      void gasRefresh()
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal menyimpan teks.', 'error')
    } finally { setBusy(false) }
  }

  const duplicateVariant = async (row: EventTextRow, v: TextVariant) => {
    setBusy(true)
    try {
      await gas('saveEventText', {
        eventId: event.id, textKey: row.key, body: v.body,
        label: `${v.label || 'Variasi'} (salinan)`.slice(0, 80), isActive: false,
      }, { withSession: true })
      toast('Variasi diduplikat — salinannya belum aktif.', 'success')
      await load()
      void gasRefresh()
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal menduplikat variasi.', 'error')
    } finally { setBusy(false) }
  }

  const activateVariant = async (v: TextVariant) => {
    setBusy(true)
    try {
      await gas('setActiveEventText', { id: v.id }, { withSession: true })
      toast('Variasi diaktifkan.', 'success')
      await load()
      void gasRefresh()
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal mengaktifkan variasi.', 'error')
    } finally { setBusy(false) }
  }

  const deleteVariant = async () => {
    if (!deleteTarget) return
    setBusy(true)
    try {
      await gas('deleteEventText', { id: deleteTarget.variant.id }, { withSession: true })
      toast('Variasi dihapus.', 'success')
      await load()
      void gasRefresh()
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal menghapus variasi.', 'error')
    } finally { setBusy(false) }
  }

  const insertToken = (token: string) => {
    if (!editor) return
    const ta = textareaRef.current
    const start = ta?.selectionStart ?? editor.body.length
    const end = ta?.selectionEnd ?? editor.body.length
    const next = `${editor.body.slice(0, start)}${token}${editor.body.slice(end)}`
    setEditor({ ...editor, body: next })
    requestAnimationFrame(() => {
      const el = textareaRef.current
      if (!el) return
      el.focus()
      const pos = start + token.length
      el.setSelectionRange(pos, pos)
    })
  }

  const jumpTo = (key: string) => {
    setQuery('')
    if ((EVENT_TEXT_TOOL_KEYS as readonly string[]).includes(key)) {
      setOpenTool(key)
    } else {
      setOpenGroup(eventTextGroupKeyOf(key as EventTextKey))
      setOpenKey(key)
    }
    requestAnimationFrame(() => {
      document.getElementById(`pusat-teks-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  const statusBadge = (row: EventTextRow) => (
    <>
      <Badge tone={row.activeSource === 'SAVED' ? 'green' : 'slate'}>
        {row.activeSource === 'SAVED' ? 'Diubah' : 'Bawaan'}
      </Badge>
      {row.variants.length > 0 && (
        <span className="text-[11px] text-slate-500">{row.variants.length} variasi</span>
      )}
    </>
  )

  const variantList = (row: EventTextRow) => row.variants.length > 0 && (
    <div className="mt-3 space-y-2">
      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
        Variasi — tepat satu aktif, menghapus yang aktif mengembalikan teks bawaan
      </p>
      {row.variants.map((v) => (
        <div key={v.id} className="rounded-xl border border-[var(--line)] p-3">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="min-w-0 break-words text-sm text-slate-900">{v.label || 'Variasi'}</strong>
            {v.isActive && <Badge tone="green">Aktif</Badge>}
            <span className="text-[11px] text-slate-500">{v.updatedBy} · {fmtDate(v.updatedAt)}</span>
          </div>
          <p className="mt-1 line-clamp-3 whitespace-pre-line break-words text-xs leading-relaxed text-slate-600">{v.body}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {!v.isActive && (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void activateVariant(v)}>Jadikan aktif</Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => openEditor(row, 'edit', v)}>
              <Pencil size={13} /> Edit
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void duplicateVariant(row, v)}>
              <Copy size={13} /> Duplikat
            </Button>
            <Button size="sm" variant="ghost" onClick={async () => toast(
              await copyText(renderEventText(v.body, previewValues(row.key))) ? 'Contoh terisi variasi disalin.' : 'Gagal menyalin.', 'success')}>
              <Copy size={13} /> Salin contoh
            </Button>
            <Button size="sm" variant="danger" disabled={busy} onClick={() => setDeleteTarget({ row, variant: v })}>
              <Trash2 size={13} /> Hapus
            </Button>
          </div>
        </div>
      ))}
    </div>
  )

  const openCardBody = (row: EventTextRow) => (
    <div className="border-t border-[var(--line)] px-3 pb-3 pt-2.5">
      <p className="text-xs leading-relaxed text-slate-500">{HINTS[row.key] ?? ''}</p>
      <p className="mt-2.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">Isi aktif (token tetap)</p>
      <p className="mt-1 whitespace-pre-line break-words rounded-xl bg-[var(--surface-alt)] p-3 text-sm leading-relaxed text-slate-800">
        {row.activeBody || '(kosong)'}
      </p>
      <p className="mt-2.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">
        {(EVENT_TEXT_TOOL_KEYS as readonly string[]).includes(row.key) ? 'Contoh terisi — siap kirim'
          : row.key === 'pengumuman' || row.key === 'syarat_singkat' ? 'Contoh terisi — seperti tampil ke peserta'
          : 'Contoh terisi (data contoh)'}
      </p>
      <p className="mt-1 whitespace-pre-line break-words rounded-xl bg-brand-50/70 p-3 text-sm leading-relaxed text-slate-800">
        {filledOf(row) || '(kosong)'}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button className="min-h-[44px] flex-1 px-5 text-sm" onClick={() => openEditor(row, 'edit')}>
          <Pencil size={15} /> Edit
        </Button>
        <Button variant="ghost" className="min-h-[44px] px-4 text-sm" onClick={() => openEditor(row, 'baru')}>
          <Plus size={15} /> Tambah variasi
        </Button>
      </div>
      {variantList(row)}
    </div>
  )

  const toolCard = (key: EventTextKey) => {
    const row = rowOf(key)
    if (!row) return null
    const filled = filledOf(row)
    const firstLine = filled.split('\n').find((l) => l.trim()) ?? ''
    const open = openTool === key
    return (
      <div key={key} id={`pusat-teks-${key}`} className="scroll-mt-20 rounded-2xl border border-brand-100 bg-brand-50/50">
        <button type="button" className="flex w-full items-center gap-2 px-3 pb-1 pt-3 text-left"
          aria-expanded={open} onClick={() => setOpenTool(open ? '' : key)}>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-1.5">
              <strong className="text-sm text-slate-900">{EVENT_TEXT_LABELS[key]}</strong>
              {statusBadge(row)}
            </span>
            <span className="mt-0.5 block truncate text-xs text-slate-600">{firstLine}</span>
          </span>
          <ChevronDown size={18} className={`shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        <div className="flex gap-2 px-3 pb-3 pt-1.5">
          <Button size="sm" className="min-h-[40px] flex-1" onClick={async () => toast(
            await copyText(filled) ? `${EVENT_TEXT_LABELS[key]} disalin — tempel ke DM/WA peserta.` : 'Gagal menyalin.', 'success')}>
            <Copy size={14} /> Salin
          </Button>
          <Button size="sm" variant="ghost" className="min-h-[40px] flex-1" onClick={() => void shareText(filled, EVENT_TEXT_LABELS[key])}>
            <Share2 size={14} /> Bagikan
          </Button>
        </div>
        {open && openCardBody(row)}
      </div>
    )
  }

  const textCard = (key: EventTextKey) => {
    const row = rowOf(key)
    if (!row) return null
    const open = openKey === key
    return (
      <div key={key} id={`pusat-teks-${key}`} className="scroll-mt-20 rounded-2xl border border-[var(--line)] bg-white">
        <div className="flex items-center gap-2 px-3 py-2.5">
          <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left"
            aria-expanded={open} onClick={() => setOpenKey(open ? '' : key)}>
            <span className="min-w-0 flex-1">
              <span className="block break-words text-sm font-bold text-slate-900">{EVENT_TEXT_LABELS[key]}</span>
              <span className="mt-0.5 flex flex-wrap items-center gap-1.5">{statusBadge(row)}</span>
            </span>
            <ChevronDown size={18} className={`shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
          <Button className="min-h-[44px] shrink-0 px-5 text-sm" onClick={() => openEditor(row, 'edit')}>
            <Pencil size={15} /> Edit
          </Button>
        </div>
        {open && openCardBody(row)}
      </div>
    )
  }

  const q = query.trim().toLowerCase()
  const searchResults = q
    ? displayRows.filter((r) =>
      r.label.toLowerCase().includes(q)
      || r.key.includes(q)
      || r.activeBody.toLowerCase().includes(q)
      || filledOf(r).toLowerCase().includes(q))
    : []

  const editorRow = editor ? rowOf(editor.key) : undefined
  const editorPreview = editor ? renderEventText(editor.body, previewValues(editor.key)) : ''

  return (
    <div className="mx-auto max-w-4xl space-y-3">
      <Card>
        <SectionTitle
          title="Pusat Teks"
          subtitle={`14 teks Event Ke-${event.eventNumber} tersimpan di server per event · tepat satu variasi aktif per teks · token terisi otomatis sebelum tampil ke peserta`}
        />
        <div className="relative">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari teks… mis. pengumuman, WA, caption"
            aria-label="Cari teks"
            className="input w-full py-2 pl-9 pr-9 text-sm"
          />
          {query && (
            <button type="button" aria-label="Bersihkan pencarian" onClick={() => setQuery('')}
              className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-slate-400">
              <X size={15} />
            </button>
          )}
        </div>
        {loading && <p className="mt-2 text-xs text-slate-500">Memuat teks dari server…</p>}
        {!gasEnabled && <p className="mt-2 text-xs text-amber-700">Pusat Teks memerlukan server (mode GAS) untuk menyimpan.</p>}
      </Card>

      {q ? (
        <Card>
          <SectionTitle dense title={`Hasil pencarian (${searchResults.length})`} subtitle="Ketuk hasil untuk lompat ke teksnya" />
          {searchResults.length === 0
            ? <p className="text-sm text-slate-500">Tidak ada teks yang cocok dengan “{query.trim()}”.</p>
            : (
              <div className="space-y-2">
                {searchResults.map((r) => (
                  <div key={r.key} className="flex items-center gap-2 rounded-2xl border border-[var(--line)] px-3 py-2.5">
                    <button type="button" className="min-w-0 flex-1 text-left" onClick={() => jumpTo(r.key)}>
                      <span className="block break-words text-sm font-bold text-slate-900">{r.label}</span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        {statusBadge(r)}
                        <span className="truncate text-[11px] text-slate-500">
                          {filledOf(r).split('\n').find((l) => l.trim()) ?? ''}
                        </span>
                      </span>
                    </button>
                    <Button className="min-h-[44px] shrink-0 px-5 text-sm" onClick={() => openEditor(r, 'edit')}>
                      <Pencil size={15} /> Edit
                    </Button>
                  </div>
                ))}
              </div>
            )}
        </Card>
      ) : (
        <>
          <div className="space-y-2">
            {EVENT_TEXT_TOOL_KEYS.map((key) => toolCard(key))}
          </div>
          {EVENT_TEXT_GROUPS.map((group) => {
            const open = openGroup === group.key
            return (
              <Card key={group.key} dense>
                <button type="button" className="flex w-full items-center gap-2 px-1 py-1.5 text-left"
                  aria-expanded={open} onClick={() => setOpenGroup(open ? '' : group.key)}>
                  <span className="flex-1 text-sm font-extrabold text-slate-900">{group.label}</span>
                  <span className="text-[11px] font-semibold text-slate-500">{group.keys.length} teks</span>
                  <ChevronDown size={18} className={`shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
                </button>
                {open && (
                  <div className="mt-2 space-y-2">
                    {group.keys.map((key) => textCard(key as EventTextKey))}
                  </div>
                )}
              </Card>
            )
          })}
        </>
      )}

      <Modal
        open={!!editor}
        onClose={requestCloseEditor}
        fullScreen
        title={editor ? `Edit teks — ${EVENT_TEXT_LABELS[editor.key]}` : 'Edit teks'}
      >
        {editor && (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex shrink-0 items-center gap-2 pb-2">
              <button type="button" aria-label="Kembali" onClick={requestCloseEditor}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--line)] text-slate-600">
                <X size={18} />
              </button>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-extrabold text-slate-900">
                  {editor.mode === 'baru' ? 'Tambah variasi' : 'Edit teks'} — {EVENT_TEXT_LABELS[editor.key]}
                </p>
                <p className="truncate text-[11px] text-slate-500">
                  {editorDirty ? 'Belum disimpan · draf tersimpan di perangkat ini' : 'Tersimpan di server per event, aplikasi Android membaca teks aktif yang sama'}
                </p>
              </div>
              {editorDirty && <Badge tone="amber">Belum disimpan</Badge>}
            </div>
            <div className="shrink-0">
              <Input
                label="Nama variasi (opsional)"
                value={editor.label}
                onChange={(e) => setEditor({ ...editor, label: e.target.value })}
                placeholder="Mis. Versi singkat"
              />
            </div>
            <label className="mt-2 flex min-h-0 flex-1 flex-col">
              <span className="label">Isi teks</span>
              <textarea
                ref={textareaRef}
                value={editor.body}
                onChange={(e) => setEditor({ ...editor, body: e.target.value })}
                aria-label={`Isi ${EVENT_TEXT_LABELS[editor.key]}`}
                className="input min-h-[120px] w-full flex-1 resize-none text-sm leading-relaxed"
              />
            </label>
            <div className="mt-2 flex shrink-0 gap-1.5 overflow-x-auto pb-1" aria-label="Sisip token">
              {EVENT_TEXT_TOKENS.map((t) => (
                <button key={t} type="button"
                  className="shrink-0 rounded-md bg-[var(--surface-alt)] px-2.5 py-2 font-mono text-[11px] font-bold text-brand-700"
                  onClick={() => insertToken(t)}>
                  {t}
                </button>
              ))}
            </div>
            <div className="mt-1 shrink-0 rounded-xl bg-brand-50/70 p-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Contoh terisi{(EVENT_TEXT_TOOL_KEYS as readonly string[]).includes(editor.key) ? ' — siap kirim'
                  : editor.key === 'pengumuman' || editor.key === 'syarat_singkat' ? ' — seperti tampil ke peserta'
                  : ' (data contoh)'}
              </p>
              <p className="mt-1 max-h-[18dvh] overflow-y-auto whitespace-pre-line break-words text-sm leading-relaxed text-slate-800">
                {editorPreview || '(kosong)'}
              </p>
            </div>
            {editorRow && (
              <p className="mt-1.5 shrink-0 truncate text-[11px] text-slate-500">{HINTS[editor.key] ?? ''}</p>
            )}
            <div className="mt-2 flex shrink-0 flex-wrap gap-2 pb-1">
              {(editorDirty || editor.restoredDraft) && (
                <Button variant="ghost" className="min-h-[48px] px-3 text-sm" onClick={discardDraft}>
                  Buang draf
                </Button>
              )}
              <Button variant="ghost" className="min-h-[48px] flex-1 px-3 text-sm"
                disabled={busy || !gasEnabled} onClick={() => void saveEditor(false)}>
                Simpan variasi
              </Button>
              <Button className="min-h-[48px] flex-1 px-3 text-sm"
                disabled={busy || !gasEnabled} onClick={() => void saveEditor(true)}>
                {busy ? 'Menyimpan…' : 'Simpan & jadikan aktif'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={confirmClose}
        title="Perubahan belum disimpan"
        message="Editan ini belum tersimpan di server. Drafnya tetap tersimpan di perangkat ini dan dipulihkan saat editor dibuka lagi — tidak hilang pindah aplikasi atau reload."
        confirmLabel="Tutup, draf disimpan"
        onConfirm={() => setEditor(null)}
        onClose={() => setConfirmClose(false)}
      />
      <ConfirmDialog
        open={!!deleteTarget}
        title="Hapus variasi teks?"
        message={deleteTarget
          ? `Variasi “${deleteTarget.variant.label || 'Variasi'}” untuk ${deleteTarget.row.label} akan dihapus${deleteTarget.variant.isActive ? ' dan teks bawaan server berlaku lagi' : ''}.`
          : ''}
        confirmLabel="Ya, hapus variasi"
        danger
        confirmDisabled={busy}
        onConfirm={() => void deleteVariant()}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  )
}
