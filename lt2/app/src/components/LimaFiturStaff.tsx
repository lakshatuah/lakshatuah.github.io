/** Panel staf lima fitur (backend v91): Golden Ticket, Pusat Teks,
 *  Promo Paket (Owner), Daftar Manual. Dipakai Ruang Admin + Owner
 *  supaya setara APK; semua aksi lewat kontrak KONTRAK.md. */
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Ban, CalendarClock, ClipboardPaste, Copy, Eraser, Link2, MessageCircle, Plus, Share2, Ticket, Trash2, UserPlus } from 'lucide-react'
import { useStore } from '../store/store'
import { Badge, Button, Card, ConfirmDialog, Input, SectionTitle, Select, Textarea, Toggle, useToast } from './ui'
import { BirthDateInput } from '../features/public/Daftar'
import { gas, resizeImageToJpeg, uploadPhotoToGas } from '../lib/gas'
import {
  EVENT_TEXT_KEYS, EVENT_TEXT_LABELS, EVENT_TEXT_TOKENS, goldenClaimLink,
  packagePromoOf, renderEventText, sampleTokenValues, waLinkWithText,
  type EventTextKey, type GoldenTicket,
} from '../lib/limaFitur'
import { classifyAge, enabledCategoriesOf, eventCouponClaimError, eventCouponDiscount, manualAgeError, readFileAsDataURL, rupiah, uid, validateWaNumber } from '../lib/utils'
import { resolveStackedDiscount } from '../lib/specialOffer'
import { ManualAgeFields } from './ManualAgeFields'
import {
  findDuplicateCandidates, parseTempelPeserta,
  type DuplicateCandidate, type TempelFieldStatus, type TempelParseResult,
} from '../lib/tempelPeserta'
import type { Category } from '../types'

const useActiveEvent = () => {
  const { state } = useStore()
  return state.events.find((e) => e.id === state.activeEventId)
    ?? state.events.find((e) => e.status === 'OPEN')
    ?? state.events[state.events.length - 1]
}

const copyText = async (text: string): Promise<boolean> => {
  try { await navigator.clipboard.writeText(text); return true } catch { return false }
}

/** Hint "Terbaca: …" untuk picker tanggal/waktu staf supaya format
 *  locale browser (mm/dd/yyyy) tidak ambigu — nilai terbaca Indonesia. */
export const readableDateHint = (value: string): string => {
  if (!value) return ''
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  const hasTime = value.includes('T')
  return `Terbaca: ${d.toLocaleString('id-ID', hasTime
    ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}${hasTime ? ' WIB' : ''}`
}

const fmtDate = (iso: string): string => {
  if (!iso) return '-'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
}

// --- Golden Ticket ---------------------------------------------------------
export function GoldenPanel() {
  const event = useActiveEvent()
  const { gasEnabled, gasRefresh } = useStore()
  const toast = useToast()
  const [tickets, setTickets] = useState<GoldenTicket[]>([])
  const [summary, setSummary] = useState<{ total: number; unused: number; used: number; expired: number } | null>(null)
  const [count, setCount] = useState('1')
  const [expiresAt, setExpiresAt] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(false)
  const [cancelTarget, setCancelTarget] = useState<GoldenTicket | null>(null)
  const [expiryTarget, setExpiryTarget] = useState<GoldenTicket | null>(null)
  const [expiryValue, setExpiryValue] = useState('')

  const load = useCallback(async () => {
    if (!event || !gasEnabled) return
    setLoading(true)
    try {
      const res = await gas<{ items: GoldenTicket[]; summary: typeof summary }>(
        'listGoldenTickets', { eventId: event.id }, { withSession: true })
      setTickets(res.items ?? [])
      setSummary(res.summary ?? null)
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal memuat Golden Ticket.', 'error')
    } finally { setLoading(false) }
  }, [event, gasEnabled, toast])

  useEffect(() => { void load() }, [load])

  if (!event) return <Card><p className="text-sm text-slate-500">Belum ada event aktif.</p></Card>

  const create = async () => {
    const n = Math.max(1, Math.min(100, Number(count) || 1))
    setBusy(true)
    try {
      const res = await gas<{ tickets: GoldenTicket[]; message: string }>('createGoldenTickets', {
        eventId: event.id, count: n,
        ...(expiresAt ? { expiresAt: new Date(expiresAt).toISOString() } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      }, { withSession: true })
      toast(res.message || `${res.tickets?.length ?? n} Golden Ticket dibuat.`, 'success')
      setNote('')
      await load()
      void gasRefresh()
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal membuat Golden Ticket.', 'error')
    } finally { setBusy(false) }
  }

  const cancelTicket = async () => {
    if (!cancelTarget) return
    setBusy(true)
    try {
      const res = await gas<{ message?: string }>('cancelGoldenTicket', { ticketId: cancelTarget.id }, { withSession: true })
      toast(res.message || `Golden Ticket ${cancelTarget.code} dibatalkan — kode tidak bisa dipakai lagi.`, 'success')
      setCancelTarget(null)
      await load()
      void gasRefresh()
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal membatalkan Golden Ticket.', 'error')
    } finally { setBusy(false) }
  }

  const saveExpiry = async () => {
    if (!expiryTarget || !expiryValue) { toast('Pilih tanggal masa berlaku baru dulu.', 'error'); return }
    setBusy(true)
    try {
      const res = await gas<{ message?: string }>('updateGoldenTicketExpiry', {
        ticketId: expiryTarget.id,
        expiresAt: new Date(expiryValue).toISOString(),
      }, { withSession: true })
      toast(res.message || `Masa berlaku ${expiryTarget.code} diubah.`, 'success')
      setExpiryTarget(null)
      await load()
      void gasRefresh()
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal mengubah masa berlaku.', 'error')
    } finally { setBusy(false) }
  }

  const dmText = (t: GoldenTicket): string => {
    const body = (event.texts?.dm_kirim_golden ?? '').trim()
    const values = { ...sampleTokenValues(event), kode: t.code, link: goldenClaimLink(t.code), nama: '' }
    return body ? renderEventText(body, values)
      : `Halo! Kamu dapat Golden Ticket Laksha Tuah Event Ke-${event.eventNumber} 🎟️ Kode: ${t.code}\nPaket 3 foto gratis di: ${goldenClaimLink(t.code)}\nKode sekali pakai, jangan diteruskan ke orang lain ya.`
  }

  return (
    <div className="mx-auto max-w-4xl space-y-3">
      <Card>
        <SectionTitle title="Golden Ticket" subtitle={`Event Ke-${event.eventNumber} · tiket berkode unik sekali pakai = paket 3 foto gratis label FREE tanpa nomor peserta · tiket belum dipakai bisa dibatalkan/diubah masa berlakunya`}
          action={summary ? <Badge tone="amber">{summary.unused} belum dipakai · {summary.used} terpakai · {summary.expired} hangus</Badge> : undefined} />
        <div className="grid gap-3 sm:grid-cols-3">
          <Input label="Jumlah tiket (1–100)" type="number" min={1} max={100} value={count} onChange={(e) => setCount(e.target.value)} />
          <Input label="Masa berlaku (kosong = sampai pendaftaran tutup)" type="datetime-local" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} hint={readableDateHint(expiresAt)} />
          <Input label="Catatan (opsional)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Mis. untuk pemenang event lalu" />
        </div>
        <div className="mt-3 flex justify-end">
          <Button onClick={() => void create()} disabled={busy || !gasEnabled}><Ticket size={15} /> {busy ? 'Membuat…' : 'Buat Golden Ticket'}</Button>
        </div>
        {!gasEnabled && <p className="mt-2 text-xs text-amber-700">Golden Ticket memerlukan server (mode GAS).</p>}
      </Card>
      <Card>
        <SectionTitle title="Daftar Tiket" subtitle={loading ? 'Memuat…' : `${tickets.length} tiket untuk event ini`} />
        {tickets.length === 0 && !loading && <p className="text-sm text-slate-500">Belum ada Golden Ticket. Buat tiket pertama di atas, lalu salin kode/link untuk dikirim ke peserta.</p>}
        <div className="space-y-2">
          {tickets.map((t) => (
            <div key={t.id} className="rounded-xl border border-[var(--line)] p-3">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="font-mono text-sm tracking-wide text-slate-900">{t.code}</strong>
                <Badge tone={t.status === 'UNUSED' ? 'green' : t.status === 'USED' ? 'blue' : 'red'}>{t.statusLabel || t.status}</Badge>
                {t.note && <span className="text-xs text-slate-500">{t.note}</span>}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Dibuat {fmtDate(t.createdAt)}{t.createdBy ? ` oleh ${t.createdBy}` : ''}
                {' · '}Hangus: {t.effectiveExpiresAt ? fmtDate(t.effectiveExpiresAt) : 'saat pendaftaran tutup'}
                {t.status === 'USED' && <> · Dipakai {t.usedByName || '-'} pada {fmtDate(t.usedAt)}</>}
              </p>
              {t.status === 'UNUSED' && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" variant="ghost" onClick={async () => toast(await copyText(t.code) ? 'Kode tiket disalin.' : 'Gagal menyalin kode.', 'success')}><Copy size={13} /> Salin kode</Button>
                  <Button size="sm" variant="ghost" onClick={async () => toast(await copyText(goldenClaimLink(t.code)) ? 'Link daftar Golden disalin.' : 'Gagal menyalin link.', 'success')}><Link2 size={13} /> Salin link daftar</Button>
                  <Button size="sm" variant="ghost" onClick={async () => toast(await copyText(dmText(t)) ? 'Teks DM Golden Ticket disalin.' : 'Gagal menyalin teks.', 'success')}><MessageCircle size={13} /> Salin teks DM</Button>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setExpiryTarget(t); setExpiryValue(t.effectiveExpiresAt ? t.effectiveExpiresAt.slice(0, 16) : '') }}><CalendarClock size={13} /> Ubah masa berlaku</Button>
                  <Button size="sm" variant="danger" disabled={busy} onClick={() => setCancelTarget(t)}><Ban size={13} /> Batalkan tiket</Button>
                </div>
              )}
              {t.status === 'USED' && (
                <p className="mt-1.5 text-[11px] text-slate-500">Tiket sudah dipakai — tidak bisa dibatalkan atau diubah masa berlakunya.</p>
              )}
            </div>
          ))}
        </div>
      </Card>
      <ConfirmDialog
        open={!!cancelTarget}
        title="Batalkan Golden Ticket?"
        message={cancelTarget ? `Kode ${cancelTarget.code} akan hangus dan tidak bisa dipakai peserta lagi. Tindakan ini tidak bisa dibatalkan — tiket baru harus dibuat bila masih diperlukan.` : ''}
        confirmLabel="Ya, batalkan tiket"
        danger
        confirmDisabled={busy}
        onConfirm={() => void cancelTicket()}
        onClose={() => setCancelTarget(null)}
      />
      <ConfirmDialog
        open={!!expiryTarget}
        title="Ubah masa berlaku Golden Ticket"
        message={expiryTarget ? `Kode ${expiryTarget.code} saat ini hangus ${expiryTarget.effectiveExpiresAt ? fmtDate(expiryTarget.effectiveExpiresAt) : 'saat pendaftaran tutup'}. Pilih tanggal dan jam hangus yang baru:` : ''}
        confirmLabel="Simpan masa berlaku"
        confirmDisabled={busy || !expiryValue}
        onConfirm={() => void saveExpiry()}
        onClose={() => setExpiryTarget(null)}
      >
        <Input label="Hangus pada" type="datetime-local" value={expiryValue} onChange={(e) => setExpiryValue(e.target.value)} hint={readableDateHint(expiryValue)} />
      </ConfirmDialog>
    </div>
  )
}

// --- Pusat Teks ------------------------------------------------------------
interface TextVariant { id: string; label: string; body: string; isActive: boolean; sortOrder: number; updatedBy: string; updatedAt: string }
interface EventTextRow { key: string; label: string; group: string; defaultBody: string; activeVariantId: string; activeBody: string; activeSource: string; variants: TextVariant[] }

export function PusatTeksPanel() {
  const event = useActiveEvent()
  const { gasEnabled, gasRefresh } = useStore()
  const toast = useToast()
  const [rows, setRows] = useState<EventTextRow[]>([])
  const [openKey, setOpenKey] = useState<string>('caption_peserta')
  const [draft, setDraft] = useState('')
  const [draftLabel, setDraftLabel] = useState('')
  const [editingId, setEditingId] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!event || !gasEnabled) return
    try {
      const res = await gas<{ texts: EventTextRow[] }>('getEventTexts', { eventId: event.id }, { withSession: true })
      setRows(res.texts ?? [])
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal memuat Pusat Teks.', 'error')
    }
  }, [event, gasEnabled, toast])

  useEffect(() => { void load() }, [load])
  useEffect(() => {
    const row = rows.find((r) => r.key === openKey)
    if (row && !editingId) { setDraft(row.activeBody || row.defaultBody); setDraftLabel('') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openKey, rows.length])

  if (!event) return <Card><p className="text-sm text-slate-500">Belum ada event aktif.</p></Card>
  const row = rows.find((r) => r.key === openKey)
  const preview = renderEventText(draft, sampleTokenValues(event))

  const save = async (isActive: boolean) => {
    if (!draft.trim()) { toast('Isi teks wajib diisi.', 'error'); return }
    setBusy(true)
    try {
      await gas('saveEventText', {
        eventId: event.id, textKey: openKey, body: draft,
        ...(editingId ? { id: editingId } : {}),
        ...(draftLabel.trim() ? { label: draftLabel.trim() } : {}),
        isActive,
      }, { withSession: true })
      toast(isActive ? 'Teks tersimpan dan aktif untuk event ini.' : 'Variasi teks tersimpan.', 'success')
      setEditingId('')
      await load()
      void gasRefresh()
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal menyimpan teks.', 'error')
    } finally { setBusy(false) }
  }

  // Template isian: token peserta TIDAK diisi data contoh — hanya
  // {event}/{tema}/{ig} panitia yang diganti, kolom isian tetap kosong.
  const templateText = renderEventText(draft, {
    event: `Event Ke-${event.eventNumber}`, tema: event.theme, ig: '@lakshaphotocontest',
  })
  const shareText = async (text: string, label: string) => {
    try {
      if (navigator.share) { await navigator.share({ text }); return }
      throw new Error('share tidak tersedia')
    } catch {
      toast(await copyText(text) ? `${label} disalin — tempel ke DM/WA peserta.` : `Gagal menyalin ${label.toLowerCase()}.`, 'success')
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-3">
      <Card>
        <SectionTitle title="Pusat Teks" subtitle={`14 teks Event Ke-${event.eventNumber} tersimpan di server per event · tepat satu variasi aktif per teks · caption/WA/DM memakai teks aktif`} />
        <div className="flex flex-wrap gap-1.5">
          {EVENT_TEXT_KEYS.map((k) => (
            <button key={k} type="button" onClick={() => { setOpenKey(k); setEditingId('') }}
              className={`rounded-full px-3 py-1.5 text-xs font-bold ${openKey === k ? 'bg-brand-700 text-white' : 'bg-[var(--surface-alt)] text-slate-600'}`}>
              {EVENT_TEXT_LABELS[k as EventTextKey]}
            </button>
          ))}
        </div>
        <p className="mt-3 rounded-xl bg-[var(--surface-alt)] px-3 py-2 text-xs leading-relaxed text-slate-600">
          {({
            caption_peserta: 'Dipakai: caption Bagikan frame peserta (Cek Status) dan publikasi peserta.',
            caption_pemenang: 'Dipakai: caption publikasi pemenang.',
            caption_promo: 'Dipakai: caption promo event.',
            wa_diterima: 'Dipakai: tombol WA pendaftaran diterima di Verifikasi.',
            wa_pengingat_belum_bayar: 'Dipakai: tombol WA pengingat di Verifikasi untuk peserta belum bayar.',
            wa_frame_posting: 'Dipakai: tombol WA frame sudah diposting di Verifikasi.',
            wa_pemenang: 'Dipakai: tombol WA Selamat di Pengiriman — hanya untuk pemenang, hanya selama hadiah belum selesai dikirim.',
            wa_pengiriman_hadiah: 'Dipakai: tombol WA pengiriman hadiah di Pengiriman pemenang.',
            dm_rekrut: 'DM rekrut peserta: tidak ada permukaan otomatis — salin teks aktif di bawah lalu tempel ke DM Instagram saat merekrut peserta. Token {nama}/{ig} diganti manual per penerima.',
            dm_kirim_golden: 'Dipakai: tombol Salin teks DM di Golden Ticket.',
            pengumuman: 'Dipakai: tampil di Beranda publik sebagai pengumuman panitia.',
            syarat_singkat: 'Dipakai: tampil di langkah Paket halaman Daftar.',
            bagikan_link: 'Dipakai: teks Bagikan Frame di Cek Status.',
            template_isian_peserta: 'Dipakai: template isian yang disalin/dibagikan ke DM/WA peserta supaya data yang dikirim rapi dan langsung terbaca kotak Tempel data peserta di Daftar Manual. Token {event}/{tema} terisi otomatis saat disalin.',
          } as Record<string, string>)[openKey] ?? ''}
        </p>
        {row && (
          <p className="mt-3 text-xs text-slate-500">
            {row.activeSource === 'SAVED' ? 'Memakai variasi tersimpan yang aktif.' : 'Belum ada variasi aktif — teks bawaan server yang berlaku.'}
            {' '}{row.variants.length} variasi tersimpan.
          </p>
        )}
        <div className="mt-3 grid gap-3">
          <div>
            <p className="text-sm font-bold text-slate-900">Edit teks — {EVENT_TEXT_LABELS[openKey as EventTextKey]}</p>
            <p className="mt-0.5 text-xs text-slate-500">Ubah isi teks di bawah lalu tekan Simpan &amp; jadikan aktif. Tersimpan di server per event, aplikasi Android membaca teks aktif yang sama.</p>
          </div>
          <Input label="Nama variasi (opsional)" value={draftLabel} onChange={(e) => setDraftLabel(e.target.value)} placeholder="Mis. Versi singkat" />
          <Textarea label={EVENT_TEXT_LABELS[openKey as EventTextKey]} rows={7} value={draft} onChange={(e) => setDraft(e.target.value)} />
          <div className="flex flex-wrap gap-1.5">
            {EVENT_TEXT_TOKENS.map((t) => (
              <button key={t} type="button" className="rounded-md bg-[var(--surface-alt)] px-2 py-1 font-mono text-[11px] font-bold text-brand-700"
                onClick={() => setDraft((d) => `${d}${d && !d.endsWith(' ') ? ' ' : ''}${t}`)}>{t}</button>
            ))}
          </div>
          <div className="rounded-xl bg-[var(--surface-alt)] p-3">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Preview data contoh</p>
            <p className="mt-1 whitespace-pre-line break-words text-sm leading-relaxed text-slate-800">{preview || '(kosong)'}</p>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            {openKey === 'dm_rekrut' && (
              <Button variant="ghost" onClick={async () => toast(await copyText(preview) ? 'Teks DM rekrut aktif disalin — tempel ke DM Instagram.' : 'Gagal menyalin teks DM rekrut.', 'success')}>
                <Copy size={14} /> Salin teks DM rekrut aktif
              </Button>
            )}
            {openKey === 'template_isian_peserta' && (
              <>
                <Button variant="ghost" onClick={async () => toast(await copyText(templateText) ? 'Template isian peserta disalin — tempel ke DM/WA peserta.' : 'Gagal menyalin template isian.', 'success')}>
                  <Copy size={14} /> Salin template isian
                </Button>
                <Button variant="ghost" onClick={() => void shareText(templateText, 'Template isian peserta')}>
                  <Share2 size={14} /> Bagikan template
                </Button>
              </>
            )}
            <Button variant="ghost" disabled={busy || !gasEnabled} onClick={() => void save(false)}>Simpan variasi</Button>
            <Button disabled={busy || !gasEnabled} onClick={() => void save(true)}>{editingId ? 'Simpan & aktifkan' : 'Simpan & jadikan aktif'}</Button>
          </div>
        </div>
      </Card>
      {row && row.variants.length > 0 && (
        <Card>
          <SectionTitle title={`Variasi — ${row.label}`} subtitle="Satu yang aktif dipakai caption/WA/DM; menghapus yang aktif mengembalikan teks bawaan" />
          <div className="space-y-2">
            {row.variants.map((v) => (
              <div key={v.id} className="rounded-xl border border-[var(--line)] p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-sm text-slate-900">{v.label || 'Variasi'}</strong>
                  {v.isActive && <Badge tone="green">Aktif</Badge>}
                  <span className="text-xs text-slate-500">{v.updatedBy} · {fmtDate(v.updatedAt)}</span>
                </div>
                <p className="mt-1 line-clamp-3 whitespace-pre-line break-words text-xs leading-relaxed text-slate-600">{v.body}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {!v.isActive && <Button size="sm" variant="ghost" onClick={async () => {
                    try { await gas('setActiveEventText', { id: v.id }, { withSession: true }); toast('Variasi diaktifkan.', 'success'); await load(); void gasRefresh() }
                    catch (e) { toast(e instanceof Error ? e.message : 'Gagal mengaktifkan.', 'error') }
                  }}>Jadikan aktif</Button>}
                  <Button size="sm" variant="ghost" onClick={() => { setEditingId(v.id); setDraft(v.body); setDraftLabel(v.label || '') }}>Edit</Button>
                  <Button size="sm" variant="danger" onClick={async () => {
                    try { await gas('deleteEventText', { id: v.id }, { withSession: true }); toast('Variasi dihapus.', 'success'); setEditingId(''); await load(); void gasRefresh() }
                    catch (e) { toast(e instanceof Error ? e.message : 'Gagal menghapus.', 'error') }
                  }}><Trash2 size={13} /> Hapus</Button>
                  <Button size="sm" variant="ghost" onClick={async () => toast(await copyText(renderEventText(v.body, sampleTokenValues(event))) ? 'Teks disalin.' : 'Gagal menyalin.', 'success')}><Copy size={13} /> Salin</Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}

// --- Promo Paket (Owner) ---------------------------------------------------
export function PromoPaketPanel() {
  const event = useActiveEvent()
  const { gasEnabled, gasRefresh } = useStore()
  const toast = useToast()
  const [forms, setForms] = useState<Record<number, { price: string; starts: string; ends: string; quota: string; active: boolean }>>({})
  const [busyId, setBusyId] = useState<number>(0)

  useEffect(() => {
    if (!event) return
    setForms(Object.fromEntries(event.packages.map((p) => [p.id, {
      price: p.promoPrice != null ? String(p.promoPrice) : '',
      starts: p.promoStartsAt ? p.promoStartsAt.slice(0, 16) : '',
      ends: p.promoEndsAt ? p.promoEndsAt.slice(0, 16) : '',
      quota: p.promoQuota ? String(p.promoQuota) : '',
      active: p.promoActive !== false,
    }])))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event?.id, event?.packages.length])

  if (!event) return <Card><p className="text-sm text-slate-500">Belum ada event aktif.</p></Card>

  const save = async (pkgId: number, cabut = false) => {
    const pkg = event.packages.find((p) => p.id === pkgId)
    const f = forms[pkgId]
    if (!pkg || !f) return
    const price = cabut || f.price.trim() === '' ? null : Number(f.price)
    if (price != null && (!Number.isInteger(price) || price < 0 || price >= pkg.price)) {
      toast(`Harga promo harus bilangan bulat di bawah harga normal ${rupiah(pkg.price)}.`, 'error'); return
    }
    setBusyId(pkgId)
    try {
      await gas('savePackagePromo', {
        packageId: pkg.gasId ?? pkg.id,
        promoPrice: price,
        promoStartsAt: f.starts ? new Date(f.starts).toISOString() : '',
        promoEndsAt: f.ends ? new Date(f.ends).toISOString() : '',
        promoQuota: f.quota.trim() ? Number(f.quota) : 0,
        promoActive: f.active,
      }, { withSession: true })
      toast(price == null ? `Promo ${pkg.packageName} dicabut.` : `Promo ${pkg.packageName} tersimpan: ${rupiah(price)}.`, 'success')
      await gasRefresh()
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal menyimpan promo paket.', 'error')
    } finally { setBusyId(0) }
  }

  return (
    <div className="space-y-3">
      <SectionTitle title="Promo Paket" subtitle="Harga promo + periode + kuota opsional per paket · kuota/periode habis harga kembali normal · frame tidak berubah" />
      {event.packages.filter((p) => p.isActive).map((pkg) => {
        const view = packagePromoOf(pkg)
        const f = forms[pkg.id] ?? { price: '', starts: '', ends: '', quota: '', active: true }
        const set = (patch: Partial<typeof f>) => setForms((s) => ({ ...s, [pkg.id]: { ...f, ...patch } }))
        return (
          <Card key={pkg.id}>
            <div className="flex flex-wrap items-center gap-2">
              <strong className="text-sm text-slate-900">{pkg.packageName}</strong>
              {view.promoLive
                ? <><span className="text-sm text-slate-400 line-through">{rupiah(view.normalPrice)}</span><strong className="text-brand-700">{rupiah(view.effectivePrice)}</strong><Badge tone="amber">PROMO</Badge>
                    <span className="text-xs text-slate-500">{view.promoRemainingQuota == null ? 'tanpa kuota' : `sisa kuota ${view.promoRemainingQuota}`}</span></>
                : <span className="text-sm text-slate-600">{rupiah(pkg.price)}</span>}
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Input label="Harga promo (Rp)" type="number" min={0} value={f.price} onChange={(e) => set({ price: e.target.value })} placeholder="Kosong = tanpa promo" />
              <Input label="Mulai (opsional)" type="datetime-local" value={f.starts} onChange={(e) => set({ starts: e.target.value })} hint={readableDateHint(f.starts)} />
              <Input label="Berakhir (opsional)" type="datetime-local" value={f.ends} onChange={(e) => set({ ends: e.target.value })} hint={readableDateHint(f.ends)} />
              <Input label="Kuota (kosong = tanpa kuota)" type="number" min={0} value={f.quota} onChange={(e) => set({ quota: e.target.value })} />
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <Toggle checked={f.active} onChange={(v) => set({ active: v })} label="Promo aktif" />
              <div className="flex gap-2">
                <Button size="sm" variant="ghost" disabled={busyId === pkg.id || !gasEnabled} onClick={() => void save(pkg.id, true)}>Cabut promo</Button>
                <Button size="sm" disabled={busyId === pkg.id || !gasEnabled} onClick={() => void save(pkg.id)}>{busyId === pkg.id ? 'Menyimpan…' : 'Simpan promo'}</Button>
              </div>
            </div>
          </Card>
        )
      })}
    </div>
  )
}

// --- Daftar Manual ---------------------------------------------------------
type ManualPhoto = { url: string; isProof: boolean }
type StatusMap = Partial<Record<string, { status: TempelFieldStatus; note?: string }>>

const STATUS_LABEL: Record<TempelFieldStatus, string> = {
  terbaca: 'Terbaca', 'perlu-dicek': 'Perlu dicek', kosong: 'Kosong',
}
const STATUS_CLASS: Record<TempelFieldStatus, string> = {
  terbaca: 'bg-emerald-50 text-emerald-700',
  'perlu-dicek': 'bg-amber-50 text-amber-800',
  kosong: 'bg-rose-50 text-rose-700',
}

const TEMPLATE_ISIAN_BAWAAN = 'Halo kak, silakan isi data peserta {event} tema {tema} ya:\n\nNama:\nUsia:\nDomisili:\nIG:\nWA:\nPaket:\n\nLalu kirim foto anaknya ya kak. Terima kasih!'

export function DaftarManualForm() {
  const event = useActiveEvent()
  const { state, gasEnabled, gasRefresh, gasValidateCoupon } = useStore()
  const toast = useToast()
  const [entryType, setEntryType] = useState<'REGULAR' | 'GOLDEN'>('REGULAR')
  const [name, setName] = useState('')
  const [isTwin, setIsTwin] = useState(false)
  const [twinName, setTwinName] = useState('')
  const [category, setCategory] = useState<Category>('BABY')
  // Pola sama form peserta: mode tanggal (default) atau usia manual
  // lewat tulisan kecil "Tidak mau isi tanggal lahir?" di bawah tanggal.
  const [manualAge, setManualAge] = useState(false)
  const [ageYears, setAgeYears] = useState('')
  const [ageMonths, setAgeMonths] = useState('')
  const [birth, setBirth] = useState('')
  // Paket wajib dipilih sadar (tidak ada paket bawaan diam-diam):
  // 0 = belum dipilih, simpan tertahan sampai admin memilih.
  const [packageId, setPackageId] = useState<number>(0)
  // Jalur DM/WA: peserta bayar dulu baru kirim data — bawaan Sudah
  // bayar untuk Reguler, tetap bisa diubah. Golden selalu FREE.
  const [paymentStatus, setPaymentStatus] = useState<'PAID' | 'UNPAID'>('PAID')
  const [goldenCode, setGoldenCode] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [handle, setHandle] = useState('')
  const [domicile, setDomicile] = useState('')
  // Foto unggah maks 10 total; satu/lebih boleh ditandai Bukti bayar
  // (keluar kuota, tidak masuk galeri/frame). Foto boleh menyusul.
  const [photos, setPhotos] = useState<ManualPhoto[]>([])
  // Tempel data peserta: teks asli hanya draf di perangkat ini,
  // tidak pernah dikirim/disimpan server.
  const [pasteText, setPasteText] = useState('')
  const [fieldStatus, setFieldStatus] = useState<StatusMap>({})
  const [pendingParse, setPendingParse] = useState<TempelParseResult | null>(null)
  const [duplicateCandidates, setDuplicateCandidates] = useState<DuplicateCandidate[]>([])
  const [perluDicekAck, setPerluDicekAck] = useState<string[]>([])
  // Kupon bertumpuk Daftar Manual (setara form peserta): tambah kode
  // satu per satu, daftar terpasang + potongan + lepas, total dijumlah
  // di atas harga promo paket. Golden tidak menampilkan kupon.
  const [couponInput, setCouponInput] = useState('')
  const [appliedCoupons, setAppliedCoupons] = useState<{ code: string; couponId?: string; raw: number }[]>([])
  const [couponError, setCouponError] = useState('')
  const [draftCouponCodes, setDraftCouponCodes] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('laksha-manual-coupon-codes')
      const parsed = raw ? JSON.parse(raw) as unknown : []
      return Array.isArray(parsed)
        ? [...new Set(parsed.map((c) => String(c).trim().toUpperCase()).filter(Boolean))]
        : []
    } catch { return [] }
  })
  const draftCouponsTriedRef = useRef(false)
  const addManualCouponRef = useRef<(code: string) => Promise<boolean>>(async () => false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  // draftId stabil satu formulir: kiriman ulang sesudah jaringan putus
  // memakai draft yang sama, server mengembalikan peserta yang sudah
  // tersimpan (idempotensi), bukan membuat peserta kedua. Foto yang
  // sudah terunggah tidak diunggah ulang.
  const draftIdRef = useRef('')
  if (!draftIdRef.current) draftIdRef.current = uid('reg')
  const uploadedRef = useRef(new Map<string, string>())

  const cats = event ? enabledCategoriesOf(event) : []
  useEffect(() => { if (cats.length && !cats.includes(category)) setCategory(cats[0]) }, [cats, category])
  // Draft Daftar Manual web: hanya daftar kode kupon yang disimpan;
  // dipulihkan + divalidasi ulang terhadap paket terpilih.
  useEffect(() => {
    try {
      localStorage.setItem('laksha-manual-coupon-codes',
        JSON.stringify(appliedCoupons.map((a) => a.code)))
    } catch { /* penyimpanan tidak tersedia */ }
  }, [appliedCoupons])
  useEffect(() => {
    if (draftCouponsTriedRef.current || !draftCouponCodes.length || !event || entryType !== 'REGULAR') return
    if (!event.packages.some((p) => p.id === packageId && p.isActive)) return
    draftCouponsTriedRef.current = true
    void (async () => {
      for (const code of draftCouponCodes) {
        // eslint-disable-next-line no-await-in-loop
        await addManualCouponRef.current(code)
      }
      setDraftCouponCodes([])
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftCouponCodes, event?.id, packageId, entryType])

  if (!event) return <Card><p className="text-sm text-slate-500">Belum ada event aktif.</p></Card>
  const pkg = event.packages.find((p) => p.id === packageId)
  const quota = entryType === 'GOLDEN' ? 3 : (pkg?.photoQuota ?? 0)
  const contestPhotos = photos.filter((p) => !p.isProof)
  const proofPhotos = photos.filter((p) => p.isProof)
  const overQuota = quota > 0 && contestPhotos.length > quota
  const methods = state.paymentMethods.filter((m) => m.eventId === event.id && m.isActive)
  const birthCategory = !manualAge && /^\d{4}-\d{2}-\d{2}$/.test(birth) && !Number.isNaN(new Date(birth).getTime())
    ? classifyAge(birth, new Date(event.openDate), {
      babyMaxMonths: event.babyMaxMonths, kidsMaxMonths: event.kidsMaxMonths, enabledCategories: cats,
    }).category
    : null
  const effectiveCategory: Category = birthCategory && cats.includes(birthCategory) ? birthCategory : category
  const manualAgeFilled = manualAge && (ageYears.trim() !== '' || ageMonths.trim() !== '')

  const pkgPromo = pkg ? packagePromoOf(pkg) : null
  const manualPromoDiscount = entryType === 'REGULAR' && pkgPromo?.promoLive && pkg ? pkg.price - pkgPromo.effectivePrice : 0
  const manualStacked = resolveStackedDiscount(pkg?.price ?? 0, manualPromoDiscount,
    appliedCoupons.map((a) => a.raw), 'PACKAGE_PROMO')
  const manualFinal = entryType === 'GOLDEN' ? 0 : manualStacked.finalAmount

  const clearStatus = (key: string) => setFieldStatus((s) => {
    if (!s[key]) return s
    const next = { ...s }
    delete next[key]
    return next
  })
  const statusBadge = (key: string) => {
    const st = fieldStatus[key]
    if (!st) return null
    return (
      <p className={`mt-1 rounded-md px-2 py-1 text-[11px] font-semibold ${STATUS_CLASS[st.status]}`}>
        {STATUS_LABEL[st.status]}{st.note ? ` — ${st.note}` : ''}
      </p>
    )
  }

  const addManualCoupon = async (
    codeRaw: string,
    opts?: { pkgId?: number; existing?: { code: string; couponId?: string; raw: number }[] },
  ): Promise<boolean> => {
    const code = codeRaw.trim().toUpperCase()
    const targetPkg = opts?.pkgId
      ? event.packages.find((p) => p.id === opts.pkgId)
      : pkg
    const existing = opts?.existing ?? appliedCoupons
    if (!code) { setCouponError('Masukkan kode kupon.'); return false }
    if (!targetPkg) { setCouponError('Pilih paket dulu.'); return false }
    if (existing.some((a) => a.code === code)) {
      setCouponError(`Kode kupon ${code} sudah terpasang. Satu kode hanya boleh dipakai sekali.`)
      return false
    }
    let raw = 0
    let couponId: string | undefined
    if (gasEnabled) {
      const res = await gasValidateCoupon(code, targetPkg.gasId ?? targetPkg.id)
      if (!res.ok) { setCouponError(res.message); return false }
      raw = res.discount
      couponId = res.couponId
    } else {
      const found = (state.eventCoupons ?? []).find((c) => c.code.trim().toUpperCase() === code && c.eventId === event.id)
      const err = eventCouponClaimError(found, targetPkg.gasId ?? targetPkg.id)
      if (err || !found) { setCouponError(err ?? 'Kupon tidak ditemukan.'); return false }
      raw = eventCouponDiscount(found, { id: targetPkg.gasId ?? targetPkg.id, price: targetPkg.price })
      couponId = found.id
    }
    if (raw <= 0) { setCouponError('Kupon tidak berlaku untuk paket ini.'); return false }
    const targetPromo = packagePromoOf(targetPkg)
    const targetPromoDiscount = targetPromo.promoLive ? targetPkg.price - targetPromo.effectivePrice : 0
    const trial = resolveStackedDiscount(targetPkg.price, targetPromoDiscount,
      [...existing.map((a) => a.raw), raw], 'PACKAGE_PROMO')
    if (trial.allocations[trial.allocations.length - 1] <= 0) {
      setCouponError('Tagihan sudah Rp0 — kupon tambahan tidak memberi potongan lagi.')
      return false
    }
    const entry = { code, couponId, raw }
    if (opts?.existing) opts.existing.push(entry)
    setAppliedCoupons((prev) => prev.some((a) => a.code === code) ? prev : [...prev, entry])
    setCouponError('')
    return true
  }

  addManualCouponRef.current = (code: string) => addManualCoupon(code)

  // --- Tempel data peserta ---------------------------------------------
  const templateIsian = renderEventText(
    (event.texts?.template_isian_peserta ?? '').trim() || TEMPLATE_ISIAN_BAWAAN,
    { event: `Event Ke-${event.eventNumber}`, tema: event.theme, ig: '@lakshaphotocontest' },
  )
  const shareTemplate = async () => {
    try {
      if (navigator.share) { await navigator.share({ text: templateIsian }); return }
      throw new Error('share tidak tersedia')
    } catch {
      toast(await copyText(templateIsian)
        ? 'Template isian peserta disalin — tempel ke DM/WA peserta.'
        : 'Gagal menyalin template isian.', 'success')
    }
  }

  const applyParse = async (parsed: TempelParseResult) => {
    const status: StatusMap = {}
    const put = (key: string, f: { status: TempelFieldStatus; note?: string }) => {
      status[key] = { status: f.status, note: f.note }
    }
    if (parsed.name.value) setName(parsed.name.value)
    put('name', parsed.name)
    setIsTwin(parsed.isTwin)
    if (parsed.twinName.value) setTwinName(parsed.twinName.value)
    if (parsed.isTwin) put('twinName', parsed.twinName)
    if (parsed.birthDate.value) {
      setManualAge(false)
      setBirth(parsed.birthDate.value)
      put('age', parsed.birthDate)
    } else if (parsed.ageYears.value != null && parsed.ageMonths.value != null) {
      setManualAge(true)
      setAgeYears(String(parsed.ageYears.value))
      setAgeMonths(String(parsed.ageMonths.value))
      setBirth('')
      put('age', parsed.ageYears)
    } else {
      put('age', parsed.ageYears.status !== 'kosong' ? parsed.ageYears : parsed.birthDate)
    }
    if (parsed.domicile.value) setDomicile(parsed.domicile.value)
    put('domicile', parsed.domicile)
    if (parsed.instagram.value) setHandle(`@${parsed.instagram.value}`)
    put('instagram', parsed.instagram)
    if (parsed.whatsapp.value) setWhatsapp(parsed.whatsapp.value)
    put('whatsapp', parsed.whatsapp)
    if (parsed.packageId.value) setPackageId(parsed.packageId.value)
    put('package', parsed.packageId)
    if (parsed.goldenCode.value) {
      setEntryType('GOLDEN')
      setGoldenCode(parsed.goldenCode.value)
      put('golden', parsed.goldenCode)
    } else if (parsed.goldenCode.status === 'perlu-dicek') {
      put('golden', parsed.goldenCode)
    }
    if (parsed.paymentHint && !parsed.goldenCode.value) {
      setPaymentStatus(parsed.paymentHint)
    }
    setFieldStatus(status)
    // Kupon dari teks: dipasang satu per satu + divalidasi server;
    // yang tidak valid tampil sebagai error, tidak dibuang diam-diam.
    const codes = parsed.couponCodes.value ?? []
    if (codes.length && !parsed.goldenCode.value) {
      const targetPkgId = parsed.packageId.value ?? packageId
      if (!targetPkgId) {
        setCouponError(`Kupon terbaca (${codes.join(', ')}) — pilih paket dulu, lalu pasang kuponnya.`)
        setCouponInput(codes[0])
      } else {
        const existing = [...appliedCoupons]
        for (const code of codes) {
          // eslint-disable-next-line no-await-in-loop
          await addManualCoupon(code, { pkgId: targetPkgId, existing })
        }
      }
    }
    const perlu = parsed.perluDicekLabels.length
    toast(perlu
      ? `Data terbaca — ${perlu} kolom perlu dicek: ${parsed.perluDicekLabels.join(', ')}. Periksa lalu simpan.`
      : 'Data terbaca. Periksa formulir lalu tekan simpan — belum tersimpan otomatis.', 'success')
  }

  const readPaste = () => {
    if (!pasteText.trim()) { toast('Tempel chat peserta dulu.', 'error'); return }
    const parsed = parseTempelPeserta(
      pasteText,
      event.packages.filter((p) => p.isActive).map((p) => ({
        id: p.id, packageName: p.packageName, photoQuota: p.photoQuota,
        groupLabel: p.groupLabel, packageCode: p.packageCode,
      })),
    )
    const formTerisi = !!(name.trim() || domicile.trim() || handle.trim()
      || whatsapp.trim() || birth || ageYears || ageMonths || twinName.trim())
    if (formTerisi) { setPendingParse(parsed); return }
    void applyParse(parsed)
  }

  const clearPaste = () => {
    setPasteText('')
    setFieldStatus({})
    setPendingParse(null)
  }

  const onFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const urls: string[] = []
    for (const f of Array.from(e.target.files ?? [])) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) { toast(`Format ${f.name} tidak didukung.`, 'error'); continue }
      if (f.size > 10 * 1024 * 1024) { toast(`Ukuran ${f.name} melebihi 10 MB.`, 'error'); continue }
      urls.push(await readFileAsDataURL(f))
    }
    setPhotos((prev) => {
      const room = Math.max(0, 10 - prev.length)
      if (urls.length > room) {
        toast(`Maksimal 10 foto — ${urls.length - room} foto tidak diterima.`, 'error')
      }
      return [...prev, ...urls.slice(0, room).map((url) => ({ url, isProof: false }))]
    })
    e.target.value = ''
  }

  const submit = async (force?: { duplicate?: boolean; ackPerluDicek?: boolean }) => {
    if (!name.trim()) { toast('Nama anak wajib diisi.', 'error'); return }
    if (isTwin && !twinName.trim()) { toast('Nama anak kembar kedua wajib diisi.', 'error'); return }
    if (!domicile.trim()) { toast('Domisili wajib diisi.', 'error'); return }
    if (!birth && !manualAgeFilled) {
      toast('Usia wajib diisi — isi tanggal lahir atau usia tahun dan bulan.', 'error'); return
    }
    if (whatsapp.trim()) {
      const wa = validateWaNumber(whatsapp)
      if (!wa.ok) { toast(wa.message ?? 'Nomor WhatsApp tidak valid.', 'error'); return }
    }
    if (entryType === 'REGULAR' && !pkg) { toast('Pilih paket dulu — paket wajib dipilih.', 'error'); return }
    if (overQuota) {
      toast(`Foto peserta ${contestPhotos.length} dari kuota ${quota} — hapus foto berlebih, tandai bukti bayar, atau ganti paket sebelum simpan.`, 'error')
      return
    }
    if (manualAgeFilled) {
      const manualError = manualAgeError(ageYears, ageMonths, {
        babyMaxMonths: event.babyMaxMonths, kidsMaxMonths: event.kidsMaxMonths, enabledCategories: cats,
      }, true)
      if (manualError) { toast(manualError, 'error'); return }
    }
    // Ringkasan kolom Perlu dicek sebelum simpan (keputusan admin).
    const perluLabels = Object.entries(fieldStatus)
      .filter(([, v]) => v?.status === 'perlu-dicek')
      .map(([k]) => ({ name: 'Nama', twinName: 'Nama kembar', age: 'Usia', domicile: 'Domisili', instagram: 'Instagram', whatsapp: 'WhatsApp', package: 'Paket', golden: 'Golden Ticket' } as Record<string, string>)[k] ?? k)
    if (perluLabels.length && !force?.ackPerluDicek) {
      setPerluDicekAck(perluLabels)
      return
    }
    // Peringatan duplikat peserta event yang sama sebelum simpan.
    if (!force?.duplicate) {
      const candidates = findDuplicateCandidates(state.registrations, {
        eventId: event.id, name: name.trim(),
        instagram: handle.trim(), whatsapp: whatsapp.trim(), domicile: domicile.trim(),
      })
      if (candidates.length) { setDuplicateCandidates(candidates); return }
    }
    setBusy(true); setResult('')
    try {
      const draftId = draftIdRef.current
      const uploadOne = async (photo: ManualPhoto, index: number): Promise<string> => {
        const key = `${photo.isProof ? 'proof' : 'foto'}:${photo.url.length}:${photo.url.slice(-80)}`
        const cached = uploadedRef.current.get(key)
        if (cached) return cached
        const resized = await resizeImageToJpeg(photo.url)
        const up = await uploadPhotoToGas(resized, {
          caption: photo.isProof ? `Bukti bayar ${name.trim()}` : `Foto peserta ${name.trim()}`,
          photoIndex: index + 1, draftId, childName: name.trim(),
          isPaymentProof: photo.isProof,
        })
        uploadedRef.current.set(key, up.photoId)
        return up.photoId
      }
      const photoIds: string[] = []
      for (let i = 0; i < contestPhotos.length; i++) {
        // eslint-disable-next-line no-await-in-loop
        photoIds.push(await uploadOne(contestPhotos[i], i))
      }
      let paymentProofPhotoId = ''
      for (let i = 0; i < proofPhotos.length; i++) {
        // eslint-disable-next-line no-await-in-loop
        const id = await uploadOne(proofPhotos[i], i)
        if (!paymentProofPhotoId) paymentProofPhotoId = id
      }
      const res = await gas<{ participantLabel: string; status: string; paymentStatus: string; message: string; duplicate?: boolean }>(
        'createManualRegistration', {
          eventId: event.id, entryType,
          childFullName: name.trim(), isTwin, twinName: isTwin ? twinName.trim() : '',
          ...(manualAgeFilled
            ? { birthDate: '', ageYears: Number(ageYears), ageMonths: Number(ageMonths), categorySource: 'MANUAL' }
            : { category: effectiveCategory, ...(!manualAge && birth ? { birthDate: birth } : {}) }),
          ...(entryType === 'REGULAR'
            ? { packageId: pkg?.gasId ?? pkg?.id, paymentStatus,
                couponCodes: appliedCoupons.map((a) => a.code),
                couponCode: appliedCoupons[0]?.code ?? '',
                ...(manualPromoDiscount > 0 && pkgPromo ? { expectedPackagePromoPrice: pkgPromo.effectivePrice } : {}),
                ...(methods[0] ? { paymentMethodLabel: methods[0].label } : {}) }
            : (goldenCode.trim() ? { goldenTicketCode: goldenCode.trim().toUpperCase() } : {})),
          ...(force?.duplicate ? { allowDuplicateEntry: true } : {}),
          ...(paymentProofPhotoId && entryType === 'REGULAR' ? { paymentProofPhotoId } : {}),
          photoIds, draftId,
          whatsappNumber: whatsapp.trim(), instagramHandle: handle.trim(), domicile: domicile.trim(),
        }, { withSession: true })
      const label = res.participantLabel || (entryType === 'GOLDEN' ? 'FREE' : '')
      setResult(`${name.trim()} terdaftar langsung terverifikasi${label ? ` · label ${label}` : ''} · ${res.paymentStatus === 'UNPAID' ? 'belum bayar (tandai lunas di Verifikasi)' : res.paymentStatus === 'FREE' ? 'gratis' : 'lunas'}${contestPhotos.length === 0 ? ' · foto menyusul' : ''}${proofPhotos.length ? ` · ${proofPhotos.length} bukti bayar tersimpan terpisah` : ''}.`)
      toast(res.message || 'Peserta manual terdaftar.', 'success')
      setName(''); setTwinName(''); setIsTwin(false); setBirth(''); setManualAge(false); setAgeYears(''); setAgeMonths(''); setWhatsapp(''); setHandle(''); setDomicile(''); setPhotos([]); setGoldenCode(''); setAppliedCoupons([]); setCouponInput(''); setCouponError('')
      setPasteText(''); setFieldStatus({}); setPackageId(0); setPaymentStatus('PAID'); setEntryType('REGULAR')
      draftIdRef.current = uid('reg')
      uploadedRef.current.clear()
      await gasRefresh()
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal mendaftarkan peserta manual.', 'error')
    } finally { setBusy(false) }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-3">
      <Card>
        <SectionTitle title="Daftar Manual" subtitle={`Event Ke-${event.eventNumber} · langsung terverifikasi · nama/usia/domisili/paket wajib · IG/WA/foto boleh menyusul`}
          action={<Badge tone="amber">Reguler bernomor · Golden FREE</Badge>} />
        <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-[var(--surface-alt)] p-1" role="tablist" aria-label="Jenis pendaftaran manual">
          {(['REGULAR', 'GOLDEN'] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={entryType === t} onClick={() => setEntryType(t)}
              className={`rounded-lg px-3 py-2 text-sm font-bold ${entryType === t ? 'bg-brand-700 text-white' : 'text-slate-500'}`}>
              {t === 'REGULAR' ? 'Reguler' : 'Golden (FREE)'}
            </button>
          ))}
        </div>
        {/* Tempel data peserta: chat DM/WA dibaca parser, formulir
            terisi sebagai draf bertanda Terbaca/Perlu dicek/Kosong.
            Tidak simpan otomatis; teks asli tidak disimpan server. */}
        <div className="mb-3 rounded-xl border border-[var(--line)] p-3">
          <p className="text-sm font-bold text-slate-900">Tempel data peserta</p>
          <p className="mt-0.5 text-xs text-slate-500">
            Tempel chat peserta dari DM/WA, tekan Baca data, periksa kolom bertanda, lalu simpan.
            Teks asli hanya di perangkat ini dan tidak disimpan di server.
          </p>
          <div className="mt-2">
            <Textarea label="Chat peserta" rows={5} value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={'Nama:\nUsia:\nDomisili:\nIG:\nWA:\nPaket:'} />
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" onClick={readPaste}><ClipboardPaste size={14} /> Baca data</Button>
            <Button size="sm" variant="ghost" onClick={clearPaste}><Eraser size={14} /> Bersihkan</Button>
            <Button size="sm" variant="ghost" onClick={async () => toast(await copyText(templateIsian) ? 'Template isian peserta disalin — tempel ke DM/WA peserta.' : 'Gagal menyalin template isian.', 'success')}>
              <Copy size={14} /> Salin template isian
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void shareTemplate()}>
              <Share2 size={14} /> Bagikan template
            </Button>
          </div>
        </div>
        <label className="mb-3 flex cursor-pointer items-start gap-2.5 rounded-xl border border-gold-200 bg-gold-50/70 p-3">
          <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[#7c1d3e]" checked={isTwin} onChange={(e) => setIsTwin(e.target.checked)} />
          <span className="text-sm"><strong className="text-slate-900">Anak kembar — satu entri</strong><span className="block text-xs text-slate-600">Satu paket, satu nomor/FREE, satu kuota foto.</span></span>
        </label>
        <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0">
          <div className="col-span-2">
            <Input label="Nama lengkap anak *" value={name} onChange={(e) => { setName(e.target.value); clearStatus('name') }} />
            {statusBadge('name')}
          </div>
          {isTwin && (
            <div className="col-span-2">
              <Input label="Nama kembar kedua *" value={twinName} onChange={(e) => { setTwinName(e.target.value); clearStatus('twinName') }} />
              {statusBadge('twinName')}
            </div>
          )}
          {!manualAge ? (
            <div>
              <BirthDateInput label="Tanggal lahir dd/mm/yyyy *" value={birth} onChange={(v) => { setBirth(v); clearStatus('age') }} />
              <button type="button" className="mt-1 text-[11px] font-semibold text-brand-700 underline"
                onClick={() => { if (birthCategory && cats.includes(birthCategory)) setCategory(birthCategory); setManualAge(true); setBirth('') }}>
                Tidak mau isi tanggal lahir?
              </button>
              {statusBadge('age')}
            </div>
          ) : (
            <div>
              <ManualAgeFields
                ageYears={ageYears} ageMonths={ageMonths}
                onAgeYears={(v) => { setAgeYears(v); clearStatus('age') }}
                onAgeMonths={(v) => { setAgeMonths(v); clearStatus('age') }}
                babyMaxMonths={event.babyMaxMonths} kidsMaxMonths={event.kidsMaxMonths}
                enabledCategories={cats}
                allowEmpty
                onBackToBirthDate={() => setManualAge(false)}
              />
              {statusBadge('age')}
            </div>
          )}
          <div>
            <Input label="Domisili *" value={domicile} onChange={(e) => { setDomicile(e.target.value); clearStatus('domicile') }} />
            {statusBadge('domicile')}
          </div>
          <div>
            <Input label="Instagram (boleh kosong)" value={handle} onChange={(e) => { setHandle(e.target.value); clearStatus('instagram') }} placeholder="@username" />
            {statusBadge('instagram')}
          </div>
          <div>
            <Input label="Nomor WhatsApp (boleh kosong)" value={whatsapp} onChange={(e) => { setWhatsapp(e.target.value); clearStatus('whatsapp') }} />
            {statusBadge('whatsapp')}
          </div>
          {entryType === 'REGULAR' ? (
            <>
              <div>
                <Select label="Paket *" value={pkg?.id ?? ''} onChange={(e) => { setPackageId(Number(e.target.value)); clearStatus('package') }}>
                  <option value="">Pilih paket</option>
                  {event.packages.filter((p) => p.isActive).map((p) => {
                    const v = packagePromoOf(p)
                    return <option key={p.id} value={p.id}>{p.packageName} · {v.promoLive ? `PROMO ${rupiah(v.effectivePrice)} (normal ${rupiah(v.normalPrice)})` : rupiah(p.price)} · {p.photoQuota} foto</option>
                  })}
                </Select>
                {statusBadge('package')}
              </div>
              <Select label="Pembayaran" value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value as 'PAID' | 'UNPAID')}>
                <option value="PAID">Sudah bayar</option>
                <option value="UNPAID">Belum bayar</option>
              </Select>
            </>
          ) : (
            <div className="col-span-2">
              <Input label="Kode Golden Ticket (boleh kosong = dibuat langsung Admin)" value={goldenCode} onChange={(e) => { setGoldenCode(e.target.value.toUpperCase()); clearStatus('golden') }} placeholder="GT-XXXX-XXXX" />
              {statusBadge('golden')}
              <p className="mt-1 text-xs font-semibold text-emerald-700">Golden Ticket FREE — paket 3 foto gratis, tanpa nomor peserta, pembayaran dilewati.</p>
            </div>
          )}
        </div>
        {entryType === 'REGULAR' && pkg && (
          <div className="mt-4 rounded-xl border border-[var(--line)] p-3">
            <p className="text-sm font-bold text-slate-800">Kupon potongan (opsional, bisa ditumpuk)</p>
            <p className="mt-0.5 text-xs text-slate-500">
              Harga normal {rupiah(pkg.price)}
              {manualPromoDiscount > 0 && pkgPromo ? <> → harga promo <strong>{rupiah(pkgPromo.effectivePrice)}</strong></> : ''}
              {manualStacked.couponDiscount > 0 ? <> → kupon −{rupiah(manualStacked.couponDiscount)}</> : ''}
              {' '}· total <strong>{rupiah(manualFinal)}</strong>
            </p>
            <div className="mt-2 flex gap-2">
              <Input className="flex-1" value={couponInput} onChange={(e) => { setCouponInput(e.target.value); setCouponError('') }} placeholder="Kode kupon potongan (opsional)" aria-label="Kode kupon manual" />
              <Button size="sm" variant="ghost" onClick={() => void addManualCoupon(couponInput).then((ok) => { if (ok) setCouponInput('') })}><Ticket size={14} /> Cek kupon</Button>
            </div>
            {appliedCoupons.length > 0 && (
              <div className="mt-2 space-y-1.5">
                {appliedCoupons.map((a, i) => (
                  <p key={a.code} className="flex items-center gap-2 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs text-emerald-700">
                    <strong>{a.code}</strong><span>potongan {rupiah(manualStacked.allocations[i] ?? 0)}</span>
                    <button type="button" aria-label={`Lepas kupon ${a.code}`} className="ml-auto font-bold" onClick={() => setAppliedCoupons((prev) => prev.filter((x) => x.code !== a.code))}>×</button>
                  </p>
                ))}
                <p className="flex justify-between rounded-lg bg-emerald-100/70 px-2.5 py-1.5 text-xs font-bold text-emerald-800">
                  <span>Total potongan kupon ({appliedCoupons.length} kupon)</span><span>−{rupiah(manualStacked.couponDiscount)}</span>
                </p>
              </div>
            )}
            {couponError && <p className="mt-1.5 text-xs font-medium text-rose-600" role="alert">{couponError}</p>}
          </div>
        )}
        <div className="mt-4">
          <p className="text-sm font-bold text-slate-800">
            Foto peserta {contestPhotos.length}{quota > 0 ? ` dari kuota ${quota}` : ''} · unggah maks 10 foto · boleh menyusul
            {proofPhotos.length > 0 ? ` · ${proofPhotos.length} bukti bayar (di luar kuota)` : ''}
          </p>
          {quota > 0 && contestPhotos.length > 0 && contestPhotos.length < quota && (
            <p className="mt-1 text-xs font-semibold text-amber-700">Foto belum penuh: {contestPhotos.length} dari {quota} — boleh simpan, foto menyusul.</p>
          )}
          {contestPhotos.length === 0 && (
            <p className="mt-1 text-xs text-slate-500">Belum ada foto — boleh simpan data dulu, foto menyusul.</p>
          )}
          {overQuota && (
            <p className="mt-1 rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700" role="alert">
              Foto peserta {contestPhotos.length} dari kuota {quota} — simpan tertahan. Hapus foto berlebih, tandai satu sebagai Bukti bayar, atau ganti paket.
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            {photos.map((photo, i) => (
              <span key={i} className="relative w-20">
                <img src={photo.url} alt={photo.isProof ? `Bukti bayar ${i + 1}` : `Foto ${i + 1}`} className="h-20 w-20 rounded-lg object-cover" />
                <button type="button" aria-label={`Hapus foto ${i + 1}`} className="absolute -right-1.5 -top-1.5 rounded-full bg-rose-600 px-1.5 text-xs font-bold text-white"
                  onClick={() => setPhotos((p) => p.filter((_, x) => x !== i))}>×</button>
                {photo.isProof && (
                  <span className="absolute inset-x-0 bottom-6 bg-slate-900/70 px-1 py-0.5 text-center text-[10px] font-bold text-white">Bukti bayar</span>
                )}
                <button type="button" className="mt-1 w-full rounded-md bg-[var(--surface-alt)] px-1 py-1 text-[10px] font-bold text-slate-700"
                  onClick={() => setPhotos((p) => p.map((x, xi) => xi === i ? { ...x, isProof: !x.isProof } : x))}>
                  {photo.isProof ? 'Jadikan foto peserta' : 'Tandai bukti bayar'}
                </button>
              </span>
            ))}
            {photos.length < 10 && <Button variant="ghost" onClick={() => fileRef.current?.click()}><Plus size={14} /> Tambah foto</Button>}
          </div>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={onFiles} />
        </div>
        {result && <p className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">{result}</p>}
        <div className="mt-4 flex justify-end">
          <Button onClick={() => void submit()} disabled={busy || !gasEnabled || overQuota} className="px-6">
            <UserPlus size={15} /> {busy ? 'Menyimpan…' : entryType === 'GOLDEN' ? 'Simpan Golden (FREE)' : 'Simpan pendaftaran'}
          </Button>
        </div>
        {!gasEnabled && <p className="mt-2 text-xs text-amber-700">Daftar manual memerlukan server (mode GAS).</p>}
      </Card>
      <ConfirmDialog
        open={!!pendingParse}
        title="Timpa isian sekarang?"
        message="Formulir sudah terisi. Baca data akan menimpa isian sekarang dengan hasil bacaan teks tempel. Foto yang sudah dipilih tidak berubah."
        confirmLabel="Ya, timpa isian"
        onConfirm={() => {
          const parsed = pendingParse
          setPendingParse(null)
          if (parsed) void applyParse(parsed)
        }}
        onClose={() => setPendingParse(null)}
      />
      <ConfirmDialog
        open={perluDicekAck.length > 0}
        title="Masih ada data perlu dicek"
        message={`Masih ada ${perluDicekAck.length} data perlu dicek: ${perluDicekAck.join(', ')}. Tetap simpan dengan nilai sekarang?`}
        confirmLabel="Tetap simpan"
        onConfirm={() => { setPerluDicekAck([]); void submit({ ackPerluDicek: true }) }}
        onClose={() => setPerluDicekAck([])}
      />
      <ConfirmDialog
        open={duplicateCandidates.length > 0}
        title="Mungkin peserta yang sama"
        message={duplicateCandidates.map((c) =>
          `${c.participantLabel ? `${c.participantLabel} ` : ''}${c.childFullName}${c.category ? ` — ${c.category}` : ''} — ${c.reasons.join(', ')}`).join('\n')}
        confirmLabel="Daftar lagi sebagai entri baru"
        onConfirm={() => { setDuplicateCandidates([]); void submit({ duplicate: true, ackPerluDicek: true }) }}
        onClose={() => setDuplicateCandidates([])}
      >
        <div className="mt-2 flex flex-wrap gap-2">
          <Button size="sm" variant="ghost" onClick={() => {
            setDuplicateCandidates([])
            toast('Simpan dibatalkan — peserta lama bisa dibuka di Verifikasi/Aset peserta.', 'success')
          }}>Ini peserta yang sama</Button>
          <Button size="sm" variant="ghost" onClick={() => setDuplicateCandidates([])}>Batal</Button>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          WA orang tua yang sama bisa berarti kakak-adik — entri baru tetap sah, termasuk Golden yang daftar Reguler terpisah.
        </p>
      </ConfirmDialog>
    </div>
  )
}

export { waLinkWithText }
