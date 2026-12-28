import { useEffect, useRef, useState } from 'react'
import { History, Loader2, Lock, RefreshCw, Save, Trophy } from 'lucide-react'
import { Button, ConfirmDialog, Input, Modal, Select } from './ui'
import { ManualAgeFields } from './ManualAgeFields'
import { categoryLabel, classifyAge, rupiah } from '../lib/utils'
import { isGolden, participantLabelOf, paymentStatusLabel } from '../lib/limaFitur'
import {
  clearQueuedEdit, duplicatesOfError, initialAgeMode, isNetworkFailure, isVersionConflict,
  listRegistrationEdits, newEditId, queueEdit, queuedEditFor, staffEditRegistration,
  validateEditForm, type DuplicateCandidate, type RegistrationEditHistoryItem,
  type RegistrationEditResult, type StaffEditPayload,
} from '../lib/editPeserta'
import type { Category, ContestEvent, Registration } from '../types'

/**
 * Form Edit Data Peserta (Admin/Owner, 2026-12-28) — satu modal rapat
 * muat layar HP: nama, mode tanggal lahir / usia manual [tahun][bulan],
 * domisili, IG, WA; paket + status bayar hanya Owner (Admin terkunci
 * beralasan, server menegakkan). Riwayat edit, tanda frame perlu
 * generate ulang, tanda pemenang snapshot beku, dialog konflik versi
 * + duplikat, dan antrean kirim ulang bila jaringan gagal.
 */
export function EditPesertaModal({ open, reg, event, role, onClose, onSaved, onReload, onRegenerate }: {
  open: boolean
  reg: Registration | null
  event?: ContestEvent | null
  role: 'ADMIN' | 'OWNER'
  onClose: () => void
  onSaved: (result: RegistrationEditResult) => void
  onReload: () => void
  onRegenerate?: () => void
}) {
  const [name, setName] = useState('')
  const [ageMode, setAgeMode] = useState<'DOB' | 'MANUAL'>('MANUAL')
  const [birthDate, setBirthDate] = useState('')
  const [ageYears, setAgeYears] = useState('')
  const [ageMonths, setAgeMonths] = useState('')
  const [domicile, setDomicile] = useState('')
  const [ig, setIg] = useState('')
  const [wa, setWa] = useState('')
  const [packageLocalId, setPackageLocalId] = useState('')
  const [paymentStatus, setPaymentStatus] = useState('PAID')
  const [editId, setEditId] = useState('')
  const [expectedVersion, setExpectedVersion] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [queuedNote, setQueuedNote] = useState('')
  const [result, setResult] = useState<RegistrationEditResult | null>(null)
  const [duplicates, setDuplicates] = useState<DuplicateCandidate[]>([])
  const [conflict, setConflict] = useState(false)
  const [history, setHistory] = useState<RegistrationEditHistoryItem[] | null>(null)
  const [historyError, setHistoryError] = useState('')
  const initKey = useRef('')

  useEffect(() => {
    if (!open || !reg) return
    const key = `${reg.id}:${reg.editVersion ?? 0}`
    if (initKey.current === key && editId) return
    // Antrean gagal jaringan peserta ini: isian + editId yang sama
    // dipulihkan supaya kirim ulang idempoten, bukan edit baru.
    const queued = queuedEditFor(reg.id)
    if (queued && queued.payload.expectedVersion === (reg.editVersion ?? 0)) {
      const q = queued.payload
      setName(q.childFullName)
      setAgeMode(q.ageMode)
      setBirthDate(q.birthDate ?? '')
      setAgeYears(q.manualAgeYears === undefined ? '' : String(q.manualAgeYears))
      setAgeMonths(q.manualAgeMonths === undefined ? '' : String(q.manualAgeMonths))
      setDomicile(q.domicile)
      setIg(q.instagramHandle)
      setWa(q.whatsappNumber)
      const pkg = event?.packages.find((x) => x.gasId === q.packageId)
      setPackageLocalId(pkg ? String(pkg.id) : String(reg.packageId))
      setPaymentStatus(q.paymentStatus ?? reg.paymentStatus ?? 'PAID')
      setEditId(q.editId)
      setExpectedVersion(q.expectedVersion)
      setQueuedNote(`Edit sebelumnya gagal terkirim (${queued.lastError}) dan tersimpan di perangkat ini. Periksa lalu ketuk Simpan untuk mengirim ulang — tidak akan dobel.`)
    } else {
      setName(reg.childFullName)
      setAgeMode(initialAgeMode(reg))
      setBirthDate(reg.birthDate || '')
      setAgeYears(reg.ageYears === undefined ? '' : String(reg.ageYears))
      setAgeMonths(reg.ageMonths === undefined ? '' : String(reg.ageMonths))
      setDomicile(reg.domicile || '')
      setIg(reg.instagramHandle || '')
      setWa(reg.whatsappNumber || '')
      setPackageLocalId(String(reg.packageId))
      setPaymentStatus(reg.paymentStatus ?? 'PAID')
      setEditId(newEditId())
      setExpectedVersion(reg.editVersion ?? 0)
      setQueuedNote('')
    }
    setError('')
    setResult(null)
    setDuplicates([])
    setConflict(false)
    initKey.current = key
    setHistory(null)
    setHistoryError('')
    let alive = true
    void listRegistrationEdits(reg.id)
      .then((items) => { if (alive) setHistory(items) })
      .catch((e) => { if (alive) setHistoryError(e instanceof Error ? e.message : 'Riwayat edit gagal dimuat.') })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, reg?.id])

  if (!reg) return null
  const golden = isGolden(reg)
  const owner = role === 'OWNER'
  const packages = (event?.packages ?? []).filter((x) => x.isActive || x.id === reg.packageId)
  const selectedPkg = packages.find((x) => String(x.id) === packageLocalId)
  const enabledCategories = (event?.enabledCategories?.length ? event.enabledCategories : ['BABY', 'KIDS']) as Category[]
  const hasStoredAge = !!(reg.birthDate || reg.ageYears !== undefined || reg.ageMonths !== undefined)
  const dobPreview = ageMode === 'DOB' && birthDate
    ? classifyAge(birthDate, event?.openDate ? new Date(`${event.openDate}T00:00:00`) : new Date(), {
      babyMaxMonths: event?.babyMaxMonths, kidsMaxMonths: event?.kidsMaxMonths, enabledCategories,
    })
    : null
  const frameNeeds = result
    ? result.registration.frameNeedsRegenerate === true
    : reg.frameNeedsRegenerate === true

  const buildPayload = (confirmDuplicate = false): StaffEditPayload => ({
    registrationId: reg.id,
    editId: editId || newEditId(),
    expectedVersion,
    childFullName: name.trim(),
    ageMode,
    ...(ageMode === 'DOB'
      ? { birthDate }
      : {
        manualAgeYears: ageYears.trim() === '' ? undefined : Number(ageYears),
        manualAgeMonths: ageMonths.trim() === '' ? undefined : Number(ageMonths),
      }),
    domicile: domicile.trim(),
    instagramHandle: ig.trim(),
    whatsappNumber: wa.trim(),
    packageId: selectedPkg?.gasId ?? reg.gasPackageId ?? String(reg.packageId),
    paymentStatus: golden ? 'FREE' : paymentStatus,
    ...(confirmDuplicate ? { confirmDuplicate: true } : {}),
  })

  const save = async (confirmDuplicate = false) => {
    if (busy) return
    const invalid = validateEditForm({
      childFullName: name, domicile, instagramHandle: ig, whatsappNumber: wa,
      ageMode, birthDate, manualAgeYears: ageYears, manualAgeMonths: ageMonths, hasStoredAge,
    })
    if (invalid) { setError(invalid); return }
    setBusy(true)
    setError('')
    const payload = buildPayload(confirmDuplicate)
    try {
      const res = await staffEditRegistration(payload)
      clearQueuedEdit(reg.id, payload.editId)
      setQueuedNote('')
      setDuplicates([])
      setResult(res)
      setExpectedVersion(Number(res.registration.editVersion ?? expectedVersion + 1))
      setEditId(newEditId())
      initKey.current = `${reg.id}:${Number(res.registration.editVersion ?? 0)}`
      onSaved(res)
      void listRegistrationEdits(reg.id).then(setHistory).catch(() => undefined)
    } catch (e) {
      const dupes = duplicatesOfError(e)
      if (dupes.length) {
        setDuplicates(dupes)
      } else if (isVersionConflict(e)) {
        setConflict(true)
      } else if (isNetworkFailure(e)) {
        const msg = e instanceof Error ? e.message : 'Jaringan gagal.'
        queueEdit(payload, msg)
        setQueuedNote(`Gagal terkirim (${msg}) Edit tersimpan di perangkat ini — ketuk Simpan lagi saat jaringan kembali, kiriman ulang tidak akan dobel.`)
      } else {
        setError(e instanceof Error ? e.message : 'Gagal menyimpan edit peserta.')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Modal open={open} onClose={onClose} title={`Edit data peserta · ${participantLabelOf(reg) || 'belum bernomor'} ${reg.childFullName}`}>
        <div className="space-y-3">
          <p className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">Kategori {categoryLabel(reg.category)}</span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">{paymentStatusLabel(reg)}</span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">Total {golden ? 'GRATIS (FREE)' : rupiah(reg.finalAmount)}</span>
            {frameNeeds && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-800 ring-1 ring-amber-200">Frame perlu generate ulang</span>}
            {reg.isWinner && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-amber-800 ring-1 ring-amber-200"><Trophy size={11} /> Pemenang</span>}
          </p>
          {reg.isWinner && (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">
              Peserta ini sudah pemenang — snapshot pemenang (predikat, hadiah, alamat kirim) beku dan tidak berubah oleh edit ini.
            </p>
          )}
          {frameNeeds && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">
              <span className="min-w-0 flex-1">Frame perlu generate ulang supaya data terbaru tampil. Arsip frame lama tidak ditimpa.</span>
              {onRegenerate && (
                <Button size="sm" variant="ghost" onClick={onRegenerate}>
                  <RefreshCw size={13} /> Generate ulang
                </Button>
              )}
            </div>
          )}
          {queuedNote && (
            <p className="rounded-xl bg-sky-50 px-3 py-2 text-xs leading-relaxed text-sky-900" role="status">{queuedNote}</p>
          )}
          {result && (
            <div className="rounded-xl bg-emerald-50 px-3 py-2 text-xs leading-relaxed text-emerald-900" role="status">
              <p className="font-bold">{result.message ?? 'Data peserta tersimpan.'}</p>
              {result.changes.length > 0 && (
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  {result.changes.map((c) => (
                    <li key={c.field}>{c.label}: {String(c.oldValue) || '—'} → {String(c.newValue) || '—'}</li>
                  ))}
                </ul>
              )}
              {result.warnings.map((w) => <p key={w} className="mt-1">{w}</p>)}
            </div>
          )}
          {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium leading-relaxed text-rose-800" role="alert">{error}</p>}

          <Input label="Nama anak *" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          <div>
            <p className="label mb-1.5">Usia anak *</p>
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1" role="tablist" aria-label="Mode usia">
              {([['DOB', 'Tanggal lahir'], ['MANUAL', 'Usia manual']] as const).map(([mode, label]) => (
                <button
                  key={mode} type="button" role="tab" aria-selected={ageMode === mode}
                  onClick={() => setAgeMode(mode)}
                  className={`app-press min-h-10 rounded-lg px-2 text-xs font-bold ${ageMode === mode ? 'bg-brand-700 text-white' : 'text-slate-500'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="mt-2">
              {ageMode === 'DOB' ? (
                <>
                  <Input label="Tanggal lahir *" type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} />
                  {dobPreview && (
                    <p className={`mt-1 text-[11px] font-bold ${dobPreview.eligible ? 'text-brand-800' : 'text-rose-600'}`} role="status">
                      {dobPreview.eligible
                        ? `Usia ${dobPreview.ageDisplay} — masuk kategori: ${categoryLabel(dobPreview.category)}`
                        : `Usia ini masuk ${categoryLabel(dobPreview.category)}, kategori ${categoryLabel(dobPreview.category)} tidak dibuka di event ini`}
                    </p>
                  )}
                </>
              ) : (
                <ManualAgeFields
                  ageYears={ageYears} ageMonths={ageMonths}
                  onAgeYears={setAgeYears} onAgeMonths={setAgeMonths}
                  babyMaxMonths={event?.babyMaxMonths} kidsMaxMonths={event?.kidsMaxMonths}
                  enabledCategories={enabledCategories}
                  allowEmpty={!hasStoredAge}
                  onBackToBirthDate={() => setAgeMode('DOB')}
                />
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
            <Input label="Domisili *" value={domicile} onChange={(e) => setDomicile(e.target.value)} autoComplete="off" />
            <Input label="Instagram orang tua" value={ig} onChange={(e) => setIg(e.target.value)} placeholder="@username" autoComplete="off" />
          </div>
          <Input label="WhatsApp orang tua" value={wa} onChange={(e) => setWa(e.target.value)} placeholder="08…" inputMode="tel" autoComplete="off" />

          <div className="rounded-2xl border border-[var(--line)] p-3">
            <p className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              {!owner || golden ? <Lock size={13} className="text-slate-400" /> : null}
              Paket &amp; status bayar
            </p>
            <div className="mt-2 grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
              <Select
                label="Paket" value={packageLocalId} disabled={!owner || golden}
                onChange={(e) => setPackageLocalId(e.target.value)} aria-label="Paket peserta"
              >
                {packages.map((x) => (
                  <option key={x.id} value={String(x.id)}>
                    {x.packageName} · {x.photoQuota} foto · {rupiah(x.effectivePrice ?? x.price)}{x.promoLive ? ' (promo)' : ''}
                  </option>
                ))}
              </Select>
              <Select
                label="Status bayar" value={golden ? 'FREE' : paymentStatus} disabled={!owner || golden}
                onChange={(e) => setPaymentStatus(e.target.value)} aria-label="Status bayar peserta"
              >
                {golden
                  ? <option value="FREE">FREE (Golden Ticket)</option>
                  : <>
                    <option value="PAID">Sudah bayar</option>
                    <option value="UNPAID">Belum bayar</option>
                    {paymentStatus === 'PENDING' && <option value="PENDING">Menunggu verifikasi</option>}
                  </>}
              </Select>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
              {golden
                ? 'Golden Ticket gratis (FREE) — paket 3 foto dan status bayar tidak bisa diubah dari FREE. Nomor/FREE peserta juga tidak berubah.'
                : owner
                  ? 'Ganti paket menghitung ulang harga efektif server (promo hidup + kupon lama dipertahankan nominal, dibatasi harga baru). Foto melebihi kuota baru hanya diperingatkan, tidak dihapus.'
                  : 'Terkunci untuk Admin: paket dan status bayar hanya bisa diubah Owner (server menolak perubahan Admin). Data lain di atas tetap bisa kamu simpan.'}
            </p>
          </div>

          <div>
            <p className="flex items-center gap-1.5 text-xs font-bold text-slate-800"><History size={13} /> Riwayat edit</p>
            {history === null && !historyError && <p className="mt-1 text-[11px] text-slate-500">Memuat riwayat…</p>}
            {historyError && <p className="mt-1 text-[11px] text-rose-600">{historyError}</p>}
            {history !== null && history.length === 0 && (
              <p className="mt-1 text-[11px] text-slate-500">Belum pernah diedit.</p>
            )}
            {history !== null && history.length > 0 && (
              <ul className="mt-1.5 max-h-36 space-y-1.5 overflow-y-auto pr-1">
                {history.map((h) => (
                  <li key={h.id} className="rounded-xl bg-slate-50 px-2.5 py-2 text-[11px] leading-relaxed text-slate-600">
                    <span className="font-bold text-slate-800">{h.actorEmail}</span>
                    {' '}({h.actorRole === 'OWNER' ? 'Owner' : 'Admin'}) · {new Date(h.createdAt).toLocaleString('id-ID')}
                    {h.changes.map((c) => (
                      <span key={c.field} className="block">{c.label}: {String(c.oldValue) || '—'} → {String(c.newValue) || '—'}</span>
                    ))}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex gap-2 pb-1">
            <Button variant="ghost" className="flex-1" onClick={onClose}>Tutup</Button>
            <Button className="flex-[2]" disabled={busy} onClick={() => void save()}>
              {busy ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              {busy ? 'Menyimpan…' : 'Simpan edit'}
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={duplicates.length > 0}
        title="Kemungkinan peserta duplikat"
        message={`Ada peserta lain dengan nama dan WhatsApp/Instagram yang sama: ${duplicates.map((d) => `${d.childFullName} (${d.participantNumber ? `#${String(d.participantNumber).padStart(3, '0')}` : 'FREE/belum bernomor'} · ${categoryLabel(d.category)})`).join(', ')}. Simpan tetap bila memang peserta berbeda atau entri terpisah.`}
        confirmLabel="Tetap simpan"
        onConfirm={() => void save(true)}
        onClose={() => setDuplicates([])}
      />
      <ConfirmDialog
        open={conflict}
        title="Data sudah berubah di server"
        message="Data peserta sudah berubah di server. Muat ulang lalu periksa lagi — isian form ini tidak disimpan supaya tidak menimpa perubahan terbaru."
        confirmLabel="Muat ulang data"
        onConfirm={() => { setConflict(false); onReload(); onClose() }}
        onClose={() => setConflict(false)}
      />
      {busy && <span className="sr-only" role="status">Menyimpan edit peserta…</span>}
    </>
  )
}
