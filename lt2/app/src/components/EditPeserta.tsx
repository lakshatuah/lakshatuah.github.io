import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowDown, ArrowUp, ChevronDown, Eye, History, ImagePlus, Loader2, Lock,
  RefreshCw, Save, Ticket, Trash2, Trophy, X,
} from 'lucide-react'
import { Button, ConfirmDialog, Input, Modal, Select } from './ui'
import { ManualAgeFields } from './ManualAgeFields'
import { PhotoImg } from './PhotoImg'
import { categoryLabel, classifyAge, rupiah } from '../lib/utils'
import { isGolden, participantLabelOf, paymentStatusLabel } from '../lib/limaFitur'
import {
  activeCouponCodesOf, clearQueuedEdit, duplicatesOfError, initialAgeMode,
  initialPaidAmount, isNetworkFailure, isVersionConflict, listRegistrationEdits,
  newEditId, queueEdit, queuedEditFor, staffEditRegistration, uploadEditPhoto,
  validateEditForm, type DuplicateCandidate, type EditPhotoOp, type EditPromoMode,
  type EditRegistrationStatus, type RegistrationEditHistoryItem,
  type RegistrationEditResult, type StaffEditPayload,
} from '../lib/editPeserta'
import type { Category, ContestEvent, Registration, SpecialOffer } from '../types'

type SectionKey = 'data' | 'uang' | 'foto' | 'status' | 'riwayat'
type NumberMode = 'KEEP' | 'SWAP' | 'TARGET'

const STATUS_LABEL: Record<string, string> = {
  PENDING_VERIFY: 'Menunggu verifikasi',
  REGISTERED: 'Terdaftar',
  PUBLISHED: 'Diposting',
  REJECTED: 'Ditolak',
  JUDGED: 'Sudah dinilai',
  FULFILLED: 'Selesai',
}

const balanceLabel = (balance: number): string => (balance > 0
  ? `kurang ${rupiah(balance)}`
  : balance < 0 ? `lebih ${rupiah(-balance)}` : 'lunas pas')

/** Terapkan operasi foto antrean ke daftar lokal (pulihkan form offline). */
const applyOpsToLocal = (
  contest: string[], proof: string[], mainProof: string, ops: EditPhotoOp[], order?: string[],
): { contest: string[]; proof: string[]; mainProof: string } => {
  let c = [...contest]
  let pr = [...proof]
  let main = mainProof
  for (const op of ops) {
    if (op.type === 'ADD') {
      const id = op.newPhotoId ?? op.photoId ?? ''
      if (!id) continue
      if (op.isProof) { pr = [...pr, id]; main = id } else c = [...c, id]
    } else if (op.type === 'DELETE' && op.photoId) {
      c = c.filter((x) => x !== op.photoId)
      pr = pr.filter((x) => x !== op.photoId)
      if (main === op.photoId) main = pr[0] ?? ''
    } else if (op.type === 'REPLACE' && op.photoId && op.newPhotoId) {
      c = c.map((x) => (x === op.photoId ? op.newPhotoId as string : x))
      pr = pr.map((x) => (x === op.photoId ? op.newPhotoId as string : x))
      if (main === op.photoId) main = op.newPhotoId
    } else if (op.type === 'SET_PROOF' && op.photoId) {
      if (op.isProof === false) {
        pr = pr.filter((x) => x !== op.photoId)
        if (!c.includes(op.photoId)) c = [...c, op.photoId]
        if (main === op.photoId) main = pr[0] ?? ''
      } else {
        c = c.filter((x) => x !== op.photoId)
        if (!pr.includes(op.photoId)) pr = [...pr, op.photoId]
        main = op.photoId
      }
    }
  }
  if (order?.length && order.length === c.length && order.every((id) => c.includes(id))) c = [...order]
  return { contest: c, proof: pr, mainProof: main }
}

/**
 * Form Edit Data Peserta menyeluruh (Admin/Owner, 2026-12-28) —
 * berkelompok buka-tutup Data anak / Paket & uang / Foto / Status &
 * nomor / Riwayat, muat layar HP dengan label utuh. Alur wajib:
 * Pratinjau koreksi (server menghitung perubahan, peringatan, dan
 * keuangan lama→baru TANPA menyimpan) lalu Simpan koreksi. Admin:
 * data anak + foto; bagian Owner terkunci beralasan dan server
 * menegakkan peran dari perubahan efektif.
 */
export function EditPesertaModal({ open, reg, event, role, specialOffers, registrations, onClose, onSaved, onReload, onRegenerate, initialSection }: {
  open: boolean
  reg: Registration | null
  event?: ContestEvent | null
  role: 'ADMIN' | 'OWNER'
  specialOffers?: SpecialOffer[]
  registrations?: Registration[]
  onClose: () => void
  onSaved: (result: RegistrationEditResult) => void
  onReload: () => void
  onRegenerate?: () => void
  /** Kelompok yang dibuka pertama (Keuangan membuka Paket & uang). */
  initialSection?: SectionKey
}) {
  const [section, setSection] = useState<SectionKey>('data')
  const [name, setName] = useState('')
  const [ageMode, setAgeMode] = useState<'DOB' | 'MANUAL'>('MANUAL')
  const [birthDate, setBirthDate] = useState('')
  const [ageYears, setAgeYears] = useState('')
  const [ageMonths, setAgeMonths] = useState('')
  const [domicile, setDomicile] = useState('')
  const [ig, setIg] = useState('')
  const [wa, setWa] = useState('')
  const [categoryOverride, setCategoryOverride] = useState<'' | Category>('')
  const [entryType, setEntryType] = useState<'REGULAR' | 'GOLDEN'>('REGULAR')
  const [goldenCode, setGoldenCode] = useState('')
  const [packageLocalId, setPackageLocalId] = useState('')
  const [promoMode, setPromoMode] = useState<EditPromoMode>('KEEP')
  const [specialOfferId, setSpecialOfferId] = useState('')
  const [couponCodes, setCouponCodes] = useState<string[]>([])
  const [couponInput, setCouponInput] = useState('')
  const [paymentStatus, setPaymentStatus] = useState('PAID')
  const [paidAmount, setPaidAmount] = useState('0')
  const [registrationStatus, setRegistrationStatus] = useState<EditRegistrationStatus>('REGISTERED')
  const [numberMode, setNumberMode] = useState<NumberMode>('KEEP')
  const [swapId, setSwapId] = useState('')
  const [targetNumber, setTargetNumber] = useState('')
  const [contestPhotos, setContestPhotos] = useState<string[]>([])
  const [proofPhotos, setProofPhotos] = useState<string[]>([])
  const [mainProofId, setMainProofId] = useState('')
  const [photoOps, setPhotoOps] = useState<EditPhotoOp[]>([])
  const [uploading, setUploading] = useState('')
  const [editId, setEditId] = useState('')
  const [expectedVersion, setExpectedVersion] = useState(0)
  const [busy, setBusy] = useState<'preview' | 'save' | ''>('')
  const [error, setError] = useState('')
  const [queuedNote, setQueuedNote] = useState('')
  const [preview, setPreview] = useState<RegistrationEditResult | null>(null)
  const [previewSig, setPreviewSig] = useState('')
  const [result, setResult] = useState<RegistrationEditResult | null>(null)
  const [duplicates, setDuplicates] = useState<DuplicateCandidate[]>([])
  const [conflict, setConflict] = useState(false)
  const [history, setHistory] = useState<RegistrationEditHistoryItem[] | null>(null)
  const [historyError, setHistoryError] = useState('')
  const initKey = useRef('')
  const fileRef = useRef<HTMLInputElement | null>(null)
  const pendingFile = useRef<{ kind: 'addContest' | 'addProof' | 'replace'; targetId?: string; targetProof?: boolean }>({ kind: 'addContest' })

  useEffect(() => {
    if (!open || !reg) return
    const key = `${reg.id}:${reg.editVersion ?? 0}`
    if (initKey.current === key && editId) return
    const queued = queuedEditFor(reg.id)
    const baseContest = reg.photos.map((x) => x.id)
    const baseProof = (reg.proofPhotos ?? []).map((x) => x.id)
    const baseMain = reg.paymentProofPhotoId ?? baseProof[0] ?? ''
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
      setCategoryOverride(q.categoryOverride ?? reg.categoryOverride ?? '')
      setEntryType(q.entryType ?? (isGolden(reg) ? 'GOLDEN' : 'REGULAR'))
      setGoldenCode(q.goldenTicketCode ?? '')
      const pkg = event?.packages.find((x) => x.gasId === q.packageId)
      setPackageLocalId(pkg ? String(pkg.id) : String(reg.packageId))
      setPromoMode(q.promoMode ?? 'KEEP')
      setSpecialOfferId(q.specialOfferId ?? reg.specialOfferId ?? '')
      setCouponCodes(q.couponCodes ?? activeCouponCodesOf(reg))
      setPaymentStatus(q.paymentStatus ?? reg.paymentStatus ?? 'PAID')
      setPaidAmount(String(q.paidAmount ?? initialPaidAmount(reg)))
      setRegistrationStatus(q.registrationStatus
        ?? (['PENDING_VERIFY', 'REGISTERED', 'PUBLISHED', 'REJECTED'].includes(reg.status)
          ? reg.status as EditRegistrationStatus : 'REGISTERED'))
      setNumberMode(q.swapWithRegistrationId ? 'SWAP' : q.targetParticipantNumber ? 'TARGET' : 'KEEP')
      setSwapId(q.swapWithRegistrationId ?? '')
      setTargetNumber(q.targetParticipantNumber ? String(q.targetParticipantNumber) : '')
      const local = applyOpsToLocal(baseContest, baseProof, baseMain, q.photoOps ?? [], q.photoOrder)
      setContestPhotos(local.contest)
      setProofPhotos(local.proof)
      setMainProofId(local.mainProof)
      setPhotoOps(q.photoOps ?? [])
      setEditId(q.editId)
      setExpectedVersion(q.expectedVersion)
      setQueuedNote(`Koreksi sebelumnya gagal terkirim (${queued.lastError}) dan tersimpan di perangkat ini. Periksa, ketuk Pratinjau koreksi, lalu Simpan koreksi — kiriman ulang tidak akan dobel.`)
    } else {
      setName(reg.childFullName)
      setAgeMode(initialAgeMode(reg))
      setBirthDate(reg.birthDate || '')
      setAgeYears(reg.ageYears === undefined ? '' : String(reg.ageYears))
      setAgeMonths(reg.ageMonths === undefined ? '' : String(reg.ageMonths))
      setDomicile(reg.domicile || '')
      setIg(reg.instagramHandle || '')
      setWa(reg.whatsappNumber || '')
      setCategoryOverride(reg.categoryOverride ?? '')
      setEntryType(isGolden(reg) ? 'GOLDEN' : 'REGULAR')
      setGoldenCode('')
      setPackageLocalId(String(reg.packageId))
      setPromoMode('KEEP')
      setSpecialOfferId(reg.specialOfferId ?? '')
      setCouponCodes(activeCouponCodesOf(reg))
      setPaymentStatus(reg.paymentStatus ?? 'PAID')
      setPaidAmount(String(initialPaidAmount(reg)))
      setRegistrationStatus(['PENDING_VERIFY', 'REGISTERED', 'PUBLISHED', 'REJECTED'].includes(reg.status)
        ? reg.status as EditRegistrationStatus : 'REGISTERED')
      setNumberMode('KEEP')
      setSwapId('')
      setTargetNumber('')
      setContestPhotos(baseContest)
      setProofPhotos(baseProof)
      setMainProofId(baseMain)
      setPhotoOps([])
      setEditId(newEditId())
      setExpectedVersion(reg.editVersion ?? 0)
      setQueuedNote('')
    }
    setSection(initialSection ?? 'data')
    setCouponInput('')
    setError('')
    setPreview(null)
    setPreviewSig('')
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
  const goldenNow = isGolden(reg)
  const owner = role === 'OWNER'
  const packages = (event?.packages ?? []).filter((x) => x.isActive || x.id === reg.packageId)
  const goldenPkg = packages.find((x) => x.photoQuota === 3)
  const selectedPkg = entryType === 'GOLDEN'
    ? goldenPkg
    : packages.find((x) => String(x.id) === packageLocalId)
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
  const offersForPackage = (specialOffers ?? []).filter((o) => o.eventId === reg.eventId
    && (o.gasPackageId === selectedPkg?.gasId || o.id === specialOfferId))
  const swapCandidates = (registrations ?? []).filter((r) => r.id !== reg.id
    && r.eventId === reg.eventId && !isGolden(r)
    && (r.status === 'REGISTERED' || r.status === 'PUBLISHED') && !!r.participantNumber)
  const releasedCoupons = (reg.coupons ?? []).filter((e) => e.status === 'RELEASED')
  const currentPromoLabel = reg.specialOfferId
    ? `Special Offer "${reg.specialOfferTitle || reg.specialOfferId}" (−${rupiah(reg.promoDiscountAmount ?? 0)})`
    : reg.packagePromoPrice !== null && reg.packagePromoPrice !== undefined
      ? `Promo paket ${rupiah(reg.packagePromoPrice)} (−${rupiah(reg.packagePromoDiscountAmount ?? reg.promoDiscountAmount ?? 0)})`
      : 'Tanpa promo'
  const statusLocked = reg.status === 'JUDGED' || reg.status === 'FULFILLED'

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
    photoOps,
    photoOrder: contestPhotos,
    ...(owner
      ? {
        entryType,
        ...(entryType === 'GOLDEN' && !goldenNow && goldenCode.trim()
          ? { goldenTicketCode: goldenCode.trim().toUpperCase() } : {}),
        packageId: selectedPkg?.gasId ?? reg.gasPackageId ?? String(reg.packageId),
        promoMode: entryType === 'GOLDEN' ? 'NONE' as EditPromoMode : promoMode,
        ...(entryType !== 'GOLDEN' && promoMode === 'SPECIAL' ? { specialOfferId } : {}),
        couponCodes: entryType === 'GOLDEN' ? [] : couponCodes,
        paymentStatus: entryType === 'GOLDEN' ? 'FREE' : paymentStatus,
        paidAmount: entryType === 'GOLDEN' ? 0 : Math.max(0, Math.floor(Number(paidAmount) || 0)),
        categoryOverride,
        ...(statusLocked ? {} : { registrationStatus }),
        ...(numberMode === 'SWAP' && swapId ? { swapWithRegistrationId: swapId } : {}),
        ...(numberMode === 'TARGET' && targetNumber.trim()
          ? { targetParticipantNumber: Math.floor(Number(targetNumber)) } : {}),
      }
      : {}),
    ...(confirmDuplicate ? { confirmDuplicate: true } : {}),
  })
  const payloadSig = JSON.stringify({ ...buildPayload(), editId: '' })
  const previewFresh = !!preview && previewSig === payloadSig
  const previewStale = !!preview && !previewFresh

  const validateLocal = (): string => {
    const invalid = validateEditForm({
      childFullName: name, domicile, instagramHandle: ig, whatsappNumber: wa,
      ageMode, birthDate, manualAgeYears: ageYears, manualAgeMonths: ageMonths, hasStoredAge,
    })
    if (invalid) return invalid
    if (owner && entryType !== 'GOLDEN' && promoMode === 'SPECIAL' && !specialOfferId) {
      return 'Pilih Special Offer yang mau dipasang dulu.'
    }
    if (owner && numberMode === 'SWAP' && !swapId) return 'Pilih peserta tujuan tukar nomor dulu.'
    if (owner && numberMode === 'TARGET' && !(Number(targetNumber) >= 1)) {
      return 'Isi nomor kosong tujuan (angka positif).'
    }
    if (owner && entryType !== 'GOLDEN' && paidAmount.trim() !== ''
      && (!Number.isFinite(Number(paidAmount)) || Number(paidAmount) < 0)) {
      return 'Jumlah sudah dibayar harus angka rupiah 0 atau lebih.'
    }
    return ''
  }

  const runPreview = async () => {
    if (busy) return
    const invalid = validateLocal()
    if (invalid) { setError(invalid); return }
    setBusy('preview')
    setError('')
    setResult(null)
    try {
      const payload = buildPayload()
      const res = await staffEditRegistration({ ...payload, previewOnly: true })
      setPreview(res)
      setPreviewSig(payloadSig)
    } catch (e) {
      if (isVersionConflict(e)) setConflict(true)
      else setError(e instanceof Error ? e.message : 'Pratinjau koreksi gagal.')
    } finally {
      setBusy('')
    }
  }

  const save = async (confirmDuplicate = false) => {
    if (busy) return
    const invalid = validateLocal()
    if (invalid) { setError(invalid); return }
    if (!previewFresh && !confirmDuplicate) {
      setError('Ketuk Pratinjau koreksi dulu dan periksa hasilnya sebelum menyimpan.')
      return
    }
    setBusy('save')
    setError('')
    const payload = buildPayload(confirmDuplicate)
    try {
      const res = await staffEditRegistration(payload)
      clearQueuedEdit(reg.id, payload.editId)
      setQueuedNote('')
      setDuplicates([])
      setResult(res)
      setPreview(null)
      setPreviewSig('')
      setExpectedVersion(Number(res.registration.editVersion ?? expectedVersion + 1))
      setEditId(newEditId())
      initKey.current = `${reg.id}:${Number(res.registration.editVersion ?? 0)}`
      const savedPhotos = Array.isArray(res.registration.photos)
        ? (res.registration.photos as { id: string }[]).map((x) => String(x.id)) : contestPhotos
      const savedProof = Array.isArray(res.registration.proofPhotos)
        ? (res.registration.proofPhotos as { id: string }[]).map((x) => String(x.id)) : proofPhotos
      setContestPhotos(savedPhotos)
      setProofPhotos(savedProof)
      setMainProofId(String(res.registration.paymentProofPhotoId ?? savedProof[0] ?? ''))
      setPhotoOps([])
      onSaved(res)
      void listRegistrationEdits(reg.id).then(setHistory).catch(() => undefined)
    } catch (e) {
      const dupes = duplicatesOfError(e)
      if (dupes.length) setDuplicates(dupes)
      else if (isVersionConflict(e)) setConflict(true)
      else if (isNetworkFailure(e)) {
        const msg = e instanceof Error ? e.message : 'Jaringan gagal.'
        queueEdit(payload, msg)
        setQueuedNote(`Gagal terkirim (${msg}) Koreksi tersimpan di perangkat ini — ketuk Simpan koreksi lagi saat jaringan kembali, kiriman ulang tidak akan dobel.`)
      } else {
        setError(e instanceof Error ? e.message : 'Gagal menyimpan koreksi peserta.')
      }
    } finally {
      setBusy('')
    }
  }

  // --- Operasi foto lokal (ops dikirim ke server saat simpan) ---
  const isAddedPhoto = (id: string): boolean =>
    photoOps.some((op) => op.type === 'ADD' && (op.newPhotoId === id || op.photoId === id))
  const pickFile = (kind: 'addContest' | 'addProof' | 'replace', targetId?: string, targetProof?: boolean) => {
    pendingFile.current = { kind, targetId, targetProof }
    fileRef.current?.click()
  }
  const onFileChosen = async (file: File | undefined) => {
    if (!file || uploading) return
    const pending = pendingFile.current
    setUploading(pending.kind)
    setError('')
    try {
      const isProof = pending.kind === 'addProof' || (pending.kind === 'replace' && !!pending.targetProof)
      const photoId = await uploadEditPhoto(file, {
        registrationId: reg.id, childName: name.trim() || reg.childFullName, isProof,
      })
      if (pending.kind === 'addContest') {
        setContestPhotos((prev) => [...prev, photoId])
        setPhotoOps((prev) => [...prev, { type: 'ADD', newPhotoId: photoId, isProof: false }])
      } else if (pending.kind === 'addProof') {
        setProofPhotos((prev) => [...prev, photoId])
        setMainProofId(photoId)
        setPhotoOps((prev) => [...prev, { type: 'ADD', newPhotoId: photoId, isProof: true }])
      } else if (pending.targetId) {
        const targetId = pending.targetId
        if (isAddedPhoto(targetId)) {
          setPhotoOps((prev) => prev.map((op) => (op.type === 'ADD'
            && (op.newPhotoId === targetId || op.photoId === targetId)
            ? { ...op, newPhotoId: photoId } : op)))
        } else {
          setPhotoOps((prev) => [...prev, { type: 'REPLACE', photoId: targetId, newPhotoId: photoId }])
        }
        setContestPhotos((prev) => prev.map((x) => (x === targetId ? photoId : x)))
        setProofPhotos((prev) => prev.map((x) => (x === targetId ? photoId : x)))
        if (mainProofId === targetId) setMainProofId(photoId)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unggah foto gagal.')
    } finally {
      setUploading('')
      if (fileRef.current) fileRef.current.value = ''
    }
  }
  const deletePhoto = (id: string, proof: boolean) => {
    if (proof) {
      setProofPhotos((prev) => prev.filter((x) => x !== id))
      if (mainProofId === id) setMainProofId(proofPhotos.find((x) => x !== id) ?? '')
    } else {
      setContestPhotos((prev) => prev.filter((x) => x !== id))
    }
    if (isAddedPhoto(id)) {
      setPhotoOps((prev) => prev.filter((op) => !(op.type === 'ADD'
        && (op.newPhotoId === id || op.photoId === id))))
    } else {
      setPhotoOps((prev) => [...prev, { type: 'DELETE', photoId: id }])
    }
  }
  const movePhoto = (id: string, dir: -1 | 1) => {
    setContestPhotos((prev) => {
      const idx = prev.indexOf(id)
      const next = idx + dir
      if (idx < 0 || next < 0 || next >= prev.length) return prev
      const copy = [...prev]
      const [item] = copy.splice(idx, 1)
      copy.splice(next, 0, item)
      return copy
    })
  }
  const setProofFlag = (id: string, toProof: boolean) => {
    if (toProof) {
      setContestPhotos((prev) => prev.filter((x) => x !== id))
      setProofPhotos((prev) => (prev.includes(id) ? prev : [...prev, id]))
      setMainProofId(id)
    } else {
      setProofPhotos((prev) => prev.filter((x) => x !== id))
      setContestPhotos((prev) => (prev.includes(id) ? prev : [...prev, id]))
      if (mainProofId === id) setMainProofId(proofPhotos.find((x) => x !== id) ?? '')
    }
    if (isAddedPhoto(id)) {
      setPhotoOps((prev) => prev.map((op) => (op.type === 'ADD'
        && (op.newPhotoId === id || op.photoId === id) ? { ...op, isProof: toProof } : op)))
    } else {
      setPhotoOps((prev) => [...prev, { type: 'SET_PROOF', photoId: id, isProof: toProof }])
    }
  }
  const markMainProof = (id: string) => {
    setMainProofId(id)
    if (!isAddedPhoto(id)) {
      setPhotoOps((prev) => [...prev, { type: 'SET_PROOF', photoId: id, isProof: true }])
    }
  }
  const addCoupon = () => {
    const code = couponInput.trim().toUpperCase()
    if (!code) return
    if (couponCodes.includes(code)) { setError(`Voucher ${code} sudah terpasang.`); return }
    setCouponCodes((prev) => [...prev, code])
    setCouponInput('')
    setError('')
  }

  const sectionBox = (key: SectionKey, title: string, locked: boolean, children: ReactNode) => (
    <div className="rounded-2xl border border-[var(--line)]">
      <button
        type="button" aria-expanded={section === key}
        onClick={() => setSection(section === key ? 'data' : key)}
        className="app-press flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left"
      >
        <span className="min-w-0 flex-1 break-words text-[13px] font-bold text-slate-800">{title}</span>
        {locked && <Lock size={14} className="shrink-0 text-slate-400" aria-label="Terkunci untuk Admin" />}
        <ChevronDown size={16} className={`shrink-0 text-slate-400 transition-transform ${section === key ? 'rotate-180' : ''}`} />
      </button>
      {section === key && <div className="space-y-3 border-t border-[var(--line)] px-3 py-3">{children}</div>}
    </div>
  )

  const financePanel = (res: RegistrationEditResult, title: string) => (
    <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-700" role="status">
      <p className="font-bold text-slate-900">{title}</p>
      {res.changes.length > 0 ? (
        <ul className="mt-1 list-disc space-y-0.5 pl-4">
          {res.changes.map((c) => (
            <li key={c.field} className="break-words">
              {c.label}: {String(c.oldValue) || '—'} → {String(c.newValue) || '—'}
            </li>
          ))}
        </ul>
      ) : <p className="mt-1">Tidak ada perubahan.</p>}
      {res.finance && (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[260px] text-left">
            <thead>
              <tr className="text-slate-500"><th className="py-0.5 pr-2 font-semibold">Keuangan</th><th className="py-0.5 pr-2 font-semibold">Lama</th><th className="py-0.5 font-semibold">Baru</th></tr>
            </thead>
            <tbody>
              {([
                ['Harga paket', res.finance.old.packagePrice, res.finance.new.packagePrice],
                ['Potongan promo', res.finance.old.promoDiscount, res.finance.new.promoDiscount],
                ['Potongan voucher', res.finance.old.couponDiscount, res.finance.new.couponDiscount],
                ['Total bayar', res.finance.old.finalAmount, res.finance.new.finalAmount],
                ['Sudah dibayar', res.finance.old.paidAmount, res.finance.new.paidAmount],
              ] as const).map(([label, oldV, newV]) => (
                <tr key={label}>
                  <td className="py-0.5 pr-2">{label}</td>
                  <td className="py-0.5 pr-2">{rupiah(oldV)}</td>
                  <td className="py-0.5 font-semibold">{rupiah(newV)}</td>
                </tr>
              ))}
              <tr>
                <td className="py-0.5 pr-2">Selisih bayar</td>
                <td className="py-0.5 pr-2">{balanceLabel(res.finance.old.balance)}</td>
                <td className="py-0.5 font-semibold">{balanceLabel(res.finance.new.balance)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
      {res.warnings.map((w) => <p key={w} className="mt-1 break-words text-amber-800">{w}</p>)}
    </div>
  )

  const photoCard = (id: string, label: string, proof: boolean, idx: number) => (
    <div key={id} className="min-w-0 rounded-xl border border-[var(--line)] p-1.5">
      <PhotoImg photoId={id} alt={`${label} ${reg.childFullName}`} eager
        className="aspect-[3/4] w-full rounded-lg object-cover" />
      <p className="mt-1 break-words text-[11px] font-bold leading-tight text-slate-700">
        {label}{proof && mainProofId === id ? ' · utama' : ''}
      </p>
      <div className="mt-1 flex flex-wrap gap-1">
        {!proof && (
          <>
            <button type="button" aria-label={`Naikkan ${label}`} disabled={idx === 0}
              onClick={() => movePhoto(id, -1)}
              className="app-press inline-flex min-h-8 items-center gap-0.5 rounded-lg bg-slate-100 px-1.5 text-[11px] font-bold text-slate-700 disabled:opacity-40">
              <ArrowUp size={12} /> Naik
            </button>
            <button type="button" aria-label={`Turunkan ${label}`} disabled={idx === contestPhotos.length - 1}
              onClick={() => movePhoto(id, 1)}
              className="app-press inline-flex min-h-8 items-center gap-0.5 rounded-lg bg-slate-100 px-1.5 text-[11px] font-bold text-slate-700 disabled:opacity-40">
              <ArrowDown size={12} /> Turun
            </button>
          </>
        )}
        <button type="button" onClick={() => pickFile('replace', id, proof)}
          className="app-press inline-flex min-h-8 items-center rounded-lg bg-slate-100 px-1.5 text-[11px] font-bold text-slate-700">
          Ganti
        </button>
        <button type="button" onClick={() => deletePhoto(id, proof)}
          className="app-press inline-flex min-h-8 items-center gap-0.5 rounded-lg bg-rose-50 px-1.5 text-[11px] font-bold text-rose-700">
          <Trash2 size={12} /> Hapus
        </button>
        {proof ? (
          <>
            {mainProofId !== id && (
              <button type="button" onClick={() => markMainProof(id)}
                className="app-press inline-flex min-h-8 items-center rounded-lg bg-amber-50 px-1.5 text-[11px] font-bold text-amber-800">
                Jadikan utama
              </button>
            )}
            <button type="button" onClick={() => setProofFlag(id, false)}
              className="app-press inline-flex min-h-8 items-center rounded-lg bg-slate-100 px-1.5 text-[11px] font-bold text-slate-700">
              Jadikan foto lomba
            </button>
          </>
        ) : (
          <button type="button" onClick={() => setProofFlag(id, true)}
            className="app-press inline-flex min-h-8 items-center rounded-lg bg-amber-50 px-1.5 text-[11px] font-bold text-amber-800">
            Tandai bukti bayar
          </button>
        )}
      </div>
    </div>
  )

  return (
    <>
      <Modal open={open} onClose={onClose} title={`Edit data peserta · ${participantLabelOf(reg) || 'belum bernomor'} ${reg.childFullName}`}>
        <div className="space-y-3">
          <input ref={fileRef} type="file" accept="image/*" className="hidden" aria-label="Pilih foto koreksi"
            onChange={(e) => void onFileChosen(e.target.files?.[0])} />
          <p className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">Kategori {categoryLabel(reg.category)}</span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">{paymentStatusLabel(reg)}</span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">Total {goldenNow ? 'GRATIS (FREE)' : rupiah(reg.finalAmount)}</span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">{STATUS_LABEL[reg.status] ?? reg.status}</span>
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
          {result && financePanel(result, result.message ?? 'Data peserta tersimpan.')}
          {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium leading-relaxed text-rose-800" role="alert">{error}</p>}

          {sectionBox('data', 'Data anak', false, (
            <>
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
                            : `Usia ini masuk ${categoryLabel(dobPreview.category)}, kategori itu tidak dibuka di event ini`}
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
              <div>
                <Select
                  label="Kategori manual (Owner)" value={categoryOverride} disabled={!owner}
                  onChange={(e) => setCategoryOverride(e.target.value as '' | Category)}
                  aria-label="Kategori manual peserta"
                >
                  <option value="">Ikut usia (tanpa kategori manual)</option>
                  {(['BABY', 'KIDS', 'OPEN'] as Category[])
                    .filter((c) => enabledCategories.includes(c) || c === categoryOverride)
                    .map((c) => <option key={c} value={c}>{categoryLabel(c)} — ditetapkan Owner</option>)}
                </Select>
                <p className="mt-1 break-words text-[11px] leading-relaxed text-slate-500">
                  {owner
                    ? 'Kategori manual menang atas hitungan usia. Kosongkan untuk kembali ikut usia.'
                    : 'Terkunci untuk Admin: kategori manual hanya bisa diubah Owner. Kategori dari usia tetap mengikuti data usia di atas.'}
                </p>
              </div>
            </>
          ))}

          {sectionBox('uang', 'Paket & uang', !owner, (
            <>
              {!owner && (
                <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600">
                  Terkunci untuk Admin: paket, promo, voucher, Golden Ticket, status bayar, dan jumlah dibayar hanya bisa diubah Owner (server menolak perubahan Admin). Data anak dan foto tetap bisa kamu koreksi.
                </p>
              )}
              <div>
                <p className="label mb-1.5">Jenis entri</p>
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1" role="tablist" aria-label="Jenis entri peserta">
                  {([['REGULAR', 'Reguler'], ['GOLDEN', 'Golden Ticket FREE']] as const).map(([mode, label]) => (
                    <button
                      key={mode} type="button" role="tab" aria-selected={entryType === mode}
                      disabled={!owner}
                      onClick={() => setEntryType(mode)}
                      className={`app-press min-h-10 rounded-lg px-2 text-xs font-bold disabled:opacity-50 ${entryType === mode ? 'bg-brand-700 text-white' : 'text-slate-500'}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {entryType === 'GOLDEN' && !goldenNow && owner && (
                  <div className="mt-2">
                    <Input label="Kode Golden Ticket (boleh kosong)" value={goldenCode}
                      onChange={(e) => setGoldenCode(e.target.value.toUpperCase())}
                      placeholder="GT-XXXX-XXXX" autoComplete="off"
                      hint="Bila diisi, tiket divalidasi dan terpakai saat simpan. Kosong = keputusan Owner tanpa tiket." />
                  </div>
                )}
                {entryType === 'GOLDEN' && (
                  <p className="mt-1 break-words text-[11px] leading-relaxed text-slate-500">
                    Golden Ticket gratis (FREE) — paket 3 foto, total Rp0, tanpa nomor, promo dan voucher dilepas.
                  </p>
                )}
              </div>
              <Select
                label="Paket" value={entryType === 'GOLDEN' ? String(goldenPkg?.id ?? '') : packageLocalId}
                disabled={!owner || entryType === 'GOLDEN'}
                onChange={(e) => setPackageLocalId(e.target.value)} aria-label="Paket peserta"
              >
                {packages.map((x) => (
                  <option key={x.id} value={String(x.id)}>
                    {x.packageName} · {x.photoQuota} foto · {rupiah(x.price)}
                    {x.promoConfigured && x.promoPrice !== null && x.promoPrice !== undefined
                      ? ` · promo ${rupiah(x.promoPrice)}${x.promoLive ? ' (berlaku)' : ' (tidak berlaku)'}` : ''}
                  </option>
                ))}
              </Select>
              {entryType !== 'GOLDEN' && (
                <>
                  <Select
                    label="Promo" value={promoMode} disabled={!owner}
                    onChange={(e) => setPromoMode(e.target.value as EditPromoMode)}
                    aria-label="Promo peserta"
                  >
                    <option value="KEEP">Pertahankan promo sekarang</option>
                    <option value="NONE">Tanpa promo (lepas promo)</option>
                    <option value="PACKAGE">Promo paket ini</option>
                    <option value="SPECIAL">Special Offer</option>
                  </Select>
                  <p className="break-words text-[11px] leading-relaxed text-slate-500">
                    Promo sekarang: {currentPromoLabel}. Pertahankan = snapshot tetap bila paket sama;
                    bila paket berubah, promo yang sedang berlaku dihitung server. Promo paket dan
                    Special Offer pilihan Owner tetap bisa dipasang walau sudah berakhir (diperingatkan di pratinjau).
                  </p>
                  {promoMode === 'SPECIAL' && (
                    <Select
                      label="Special Offer untuk paket ini" value={specialOfferId} disabled={!owner}
                      onChange={(e) => setSpecialOfferId(e.target.value)}
                      aria-label="Special Offer peserta"
                    >
                      <option value="">Pilih Special Offer…</option>
                      {offersForPackage.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.title} · {rupiah(o.promoPrice)}
                          {o.live ? ' · berlaku' : ' · berakhir/nonaktif/kuota habis'}
                        </option>
                      ))}
                    </Select>
                  )}
                  {promoMode === 'SPECIAL' && offersForPackage.length === 0 && (
                    <p className="break-words text-[11px] font-semibold text-amber-800">
                      Tidak ada Special Offer untuk paket ini di event ini.
                    </p>
                  )}
                  <div>
                    <p className="label mb-1.5">Voucher bertumpuk</p>
                    {couponCodes.length > 0 ? (
                      <p className="flex flex-wrap gap-1.5">
                        {couponCodes.map((code) => (
                          <span key={code} className="inline-flex items-center gap-1 rounded-full bg-amber-50 py-1 pl-2.5 pr-1 text-[11px] font-bold text-amber-900 ring-1 ring-amber-200">
                            <Ticket size={12} /> {code}
                            <button type="button" disabled={!owner} aria-label={`Lepas voucher ${code}`}
                              onClick={() => setCouponCodes((prev) => prev.filter((x) => x !== code))}
                              className="app-press inline-flex h-6 w-6 items-center justify-center rounded-full bg-white text-amber-800 disabled:opacity-40">
                              <X size={12} />
                            </button>
                          </span>
                        ))}
                      </p>
                    ) : <p className="text-[11px] text-slate-500">Tanpa voucher.</p>}
                    {releasedCoupons.length > 0 && (
                      <p className="mt-1 break-words text-[11px] text-slate-400">
                        Sudah dilepas: {releasedCoupons.map((e) => e.code).join(', ')}
                      </p>
                    )}
                    <div className="mt-2 flex gap-2">
                      <div className="min-w-0 flex-1">
                        <Input label="Tambah kode voucher" value={couponInput} disabled={!owner}
                          onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                          placeholder="KODE VOUCHER" autoComplete="off" />
                      </div>
                      <Button size="sm" variant="ghost" disabled={!owner || !couponInput.trim()}
                        onClick={addCoupon} className="self-end">Pasang</Button>
                    </div>
                    <p className="mt-1 break-words text-[11px] leading-relaxed text-slate-500">
                      Voucher lama yang dipertahankan tidak dikonsumsi ulang. Voucher baru divalidasi server
                      (event, paket, masa berlaku, kuota) dan yang alokasinya Rp0 ditolak.
                    </p>
                  </div>
                </>
              )}
              <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
                <Select
                  label="Status bayar" value={entryType === 'GOLDEN' ? 'FREE' : paymentStatus}
                  disabled={!owner || entryType === 'GOLDEN'}
                  onChange={(e) => setPaymentStatus(e.target.value)} aria-label="Status bayar peserta"
                >
                  {entryType === 'GOLDEN'
                    ? <option value="FREE">FREE (Golden Ticket)</option>
                    : [
                      <option key="PAID" value="PAID">Sudah bayar (lunas)</option>,
                      <option key="UNPAID" value="UNPAID">Belum lunas</option>,
                      <option key="PENDING" value="PENDING">Menunggu verifikasi</option>,
                    ]}
                </Select>
                <Input
                  label="Sudah dibayar (Rp)" type="number" inputMode="numeric" min={0}
                  value={entryType === 'GOLDEN' ? '0' : paidAmount}
                  disabled={!owner || entryType === 'GOLDEN'}
                  onChange={(e) => setPaidAmount(e.target.value)}
                  hint="Selisih kurang/lebih dihitung server di pratinjau."
                />
              </div>
            </>
          ))}

          {sectionBox('foto', 'Foto', false, (
            <>
              <p className="break-words text-[11px] leading-relaxed text-slate-500">
                Foto lomba {contestPhotos.length} dari kuota {selectedPkg?.photoQuota ?? reg.photos.length} foto.
                Melebihi kuota hanya diperingatkan, tidak dihapus diam-diam. Bukti bayar di luar kuota.
                Foto yang dihapus/diganti ikut terhapus dari Telegram dan arsip generate foto itu saat simpan.
              </p>
              {contestPhotos.length > 0 ? (
                <div className="grid grid-cols-2 gap-2 min-[420px]:grid-cols-3">
                  {contestPhotos.map((id, idx) => photoCard(id, `Foto ${idx + 1}`, false, idx))}
                </div>
              ) : <p className="text-[11px] font-semibold text-amber-800">Belum ada foto lomba.</p>}
              <Button size="sm" variant="ghost" disabled={!!uploading}
                onClick={() => pickFile('addContest')}>
                {uploading === 'addContest' ? <Loader2 size={14} className="animate-spin" /> : <ImagePlus size={14} />}
                Tambah foto lomba
              </Button>
              <div>
                <p className="label mb-1.5">Bukti bayar</p>
                {proofPhotos.length > 0 ? (
                  <div className="grid grid-cols-2 gap-2 min-[420px]:grid-cols-3">
                    {proofPhotos.map((id, idx) => photoCard(id, `Bukti ${idx + 1}`, true, idx))}
                  </div>
                ) : <p className="text-[11px] text-slate-500">Belum ada bukti bayar.</p>}
                <div className="mt-2">
                  <Button size="sm" variant="ghost" disabled={!!uploading}
                    onClick={() => pickFile('addProof')}>
                    {uploading === 'addProof' ? <Loader2 size={14} className="animate-spin" /> : <ImagePlus size={14} />}
                    Tambah bukti bayar
                  </Button>
                </div>
              </div>
            </>
          ))}

          {sectionBox('status', 'Status & nomor', !owner, (
            <>
              {!owner && (
                <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600">
                  Terkunci untuk Admin: status peserta dan nomor hanya bisa diubah Owner.
                  Status sekarang {STATUS_LABEL[reg.status] ?? reg.status}, nomor {participantLabelOf(reg) || 'belum bernomor'}.
                </p>
              )}
              <Select
                label="Status peserta" value={registrationStatus}
                disabled={!owner || statusLocked}
                onChange={(e) => setRegistrationStatus(e.target.value as EditRegistrationStatus)}
                aria-label="Status peserta"
              >
                <option value="PENDING_VERIFY">Menunggu verifikasi</option>
                <option value="REGISTERED">Terdaftar</option>
                <option value="PUBLISHED">Diposting</option>
                <option value="REJECTED">Ditolak</option>
              </Select>
              {statusLocked && (
                <p className="break-words text-[11px] leading-relaxed text-slate-500">
                  Peserta sudah dinilai/selesai ({STATUS_LABEL[reg.status]}) — status tidak bisa dikembalikan
                  supaya snapshot pemenang tidak rusak.
                </p>
              )}
              {registrationStatus === 'REJECTED' && reg.status !== 'REJECTED' && (
                <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs leading-relaxed text-rose-800">
                  Menolak menghapus semua foto dan bukti dari Telegram, topik peserta, dan arsip generate;
                  voucher dilepas dan nomor dikosongkan. Periksa pratinjau sebelum simpan.
                </p>
              )}
              <Select
                label="Nomor peserta" value={numberMode} disabled={!owner || entryType === 'GOLDEN'}
                onChange={(e) => setNumberMode(e.target.value as NumberMode)}
                aria-label="Cara mengubah nomor peserta"
              >
                <option value="KEEP">Tetap ({participantLabelOf(reg) || 'belum bernomor'})</option>
                <option value="SWAP">Tukar nomor dengan peserta lain</option>
                <option value="TARGET">Pindah ke nomor kosong</option>
              </Select>
              {entryType === 'GOLDEN' && (
                <p className="break-words text-[11px] leading-relaxed text-slate-500">
                  Golden Ticket berlabel FREE tanpa nomor.
                </p>
              )}
              {numberMode === 'SWAP' && entryType !== 'GOLDEN' && (
                <Select
                  label="Tukar nomor dengan" value={swapId} disabled={!owner}
                  onChange={(e) => setSwapId(e.target.value)} aria-label="Peserta tujuan tukar nomor"
                >
                  <option value="">Pilih peserta…</option>
                  {swapCandidates.map((r) => (
                    <option key={r.id} value={r.id}>
                      {participantLabelOf(r)} · {r.childFullName}
                    </option>
                  ))}
                </Select>
              )}
              {numberMode === 'TARGET' && entryType !== 'GOLDEN' && (
                <Input label="Nomor kosong tujuan" type="number" inputMode="numeric" min={1}
                  value={targetNumber} disabled={!owner}
                  onChange={(e) => setTargetNumber(e.target.value)}
                  hint="Server menolak nomor yang sudah dipakai peserta lain." />
              )}
            </>
          ))}

          {sectionBox('riwayat', 'Riwayat', false, (
            <>
              <p className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <History size={13} /> Riwayat edit
              </p>
              {history === null && !historyError && <p className="text-[11px] text-slate-500">Memuat riwayat…</p>}
              {historyError && <p className="text-[11px] text-rose-600">{historyError}</p>}
              {history !== null && history.length === 0 && (
                <p className="text-[11px] text-slate-500">Belum pernah diedit.</p>
              )}
              {history !== null && history.length > 0 && (
                <ul className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                  {history.map((h) => (
                    <li key={h.id} className="rounded-xl bg-slate-50 px-2.5 py-2 text-[11px] leading-relaxed text-slate-600">
                      <span className="font-bold text-slate-800">{h.actorEmail}</span>
                      {' '}({h.actorRole === 'OWNER' ? 'Owner' : 'Admin'}) · {new Date(h.createdAt).toLocaleString('id-ID')}
                      {h.changes.map((c) => (
                        <span key={c.field} className="block break-words">
                          {c.label}: {String(c.oldValue) || '—'} → {String(c.newValue) || '—'}
                        </span>
                      ))}
                    </li>
                  ))}
                </ul>
              )}
            </>
          ))}

          {preview && financePanel(preview, previewFresh
            ? 'Pratinjau koreksi — belum disimpan'
            : 'Pratinjau lama — isian berubah, ketuk Pratinjau koreksi lagi')}
          {previewStale && (
            <p className="text-[11px] font-semibold text-amber-800" role="status">
              Isian berubah sesudah pratinjau. Pratinjau ulang sebelum simpan supaya yang disimpan persis yang diperiksa.
            </p>
          )}

          <div className="flex flex-wrap gap-2 pb-1">
            <Button variant="ghost" className="min-w-[92px] flex-1" onClick={onClose}>Tutup</Button>
            <Button variant="ghost" className="min-w-[132px] flex-1" disabled={!!busy || !!uploading}
              onClick={() => void runPreview()}>
              {busy === 'preview' ? <Loader2 size={15} className="animate-spin" /> : <Eye size={15} />}
              {busy === 'preview' ? 'Menghitung…' : 'Pratinjau koreksi'}
            </Button>
            <Button className="min-w-[132px] flex-1"
              disabled={!!busy || !!uploading || !previewFresh || preview?.changes.length === 0}
              onClick={() => {
                if (preview?.duplicates?.length) setDuplicates(preview.duplicates)
                else void save()
              }}>
              {busy === 'save' ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              {busy === 'save' ? 'Menyimpan…' : 'Simpan koreksi'}
            </Button>
          </div>
          {!preview && (
            <p className="text-center text-[11px] text-slate-500">
              Ketuk Pratinjau koreksi dulu — Simpan koreksi aktif sesudah pratinjau diperiksa.
            </p>
          )}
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
      {busy && <span className="sr-only" role="status">Memproses koreksi peserta…</span>}
    </>
  )
}
