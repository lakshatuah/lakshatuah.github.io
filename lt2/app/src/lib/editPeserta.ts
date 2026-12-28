/**
 * Edit Data Peserta staf (2026-12-28) — kontrak yang sama dengan APK:
 * action `staffEditRegistration` + `listRegistrationEdits` di backend.
 * Admin mengedit data biasa; paket/status bayar berubah hanya Owner
 * (ditegakkan server). Kiriman yang gagal jaringan TIDAK hilang:
 * payload antre di localStorage dengan editId yang sama (idempotensi
 * server), bisa dikirim ulang dari form yang sama.
 */
import { dataUrlToBase64, gas, GasError, resizeImageToJpeg } from './gas'
import type { Registration } from '../types'

export interface RegistrationEditChange {
  field: string
  label: string
  oldValue: string | number
  newValue: string | number
}

export interface EditFinanceSide {
  packagePrice: number
  promoDiscount: number
  couponDiscount: number
  finalAmount: number
  paidAmount: number
  /** Positif kurang bayar, negatif lebih bayar. */
  balance: number
}

export interface RegistrationEditResult {
  ok: true
  /** true = pratinjau server, belum ada yang disimpan. */
  preview?: boolean
  registration: Record<string, unknown>
  changes: RegistrationEditChange[]
  warnings: string[]
  duplicates?: DuplicateCandidate[]
  duplicateWarning?: boolean
  duplicate?: boolean
  finance?: { old: EditFinanceSide; new: EditFinanceSide }
  message?: string
}

export type EditPromoMode = 'KEEP' | 'NONE' | 'PACKAGE' | 'SPECIAL'
export type EditRegistrationStatus = 'PENDING_VERIFY' | 'REGISTERED' | 'PUBLISHED' | 'REJECTED'

export interface EditPhotoOp {
  type: 'ADD' | 'DELETE' | 'REPLACE' | 'SET_PROOF'
  photoId?: string
  newPhotoId?: string
  isProof?: boolean
}

export interface RegistrationEditHistoryItem {
  id: string
  registrationId: string
  actorEmail: string
  actorRole: string
  createdAt: string
  changes: RegistrationEditChange[]
  warnings?: string[]
}

export interface DuplicateCandidate {
  id: string
  participantNumber: number | string
  childFullName: string
  category: string
}

export interface StaffEditPayload {
  registrationId: string
  editId: string
  expectedVersion: number
  childFullName: string
  birthDate?: string
  manualAgeYears?: number
  manualAgeMonths?: number
  ageMode: 'DOB' | 'MANUAL'
  domicile: string
  instagramHandle: string
  whatsappNumber: string
  packageId?: string
  paymentStatus?: string
  confirmDuplicate?: boolean
  /* Koreksi menyeluruh (2026-12-28): tidak dikirim = pertahankan.
   * couponCodes undefined = pertahankan, array = ganti (termasuk []). */
  previewOnly?: boolean
  entryType?: 'REGULAR' | 'GOLDEN'
  goldenTicketCode?: string
  promoMode?: EditPromoMode
  specialOfferId?: string
  couponCodes?: string[]
  paidAmount?: number
  categoryOverride?: '' | 'BABY' | 'KIDS' | 'OPEN'
  registrationStatus?: EditRegistrationStatus
  photoOps?: EditPhotoOp[]
  photoOrder?: string[]
  swapWithRegistrationId?: string
  targetParticipantNumber?: number
}

/** Id edit unik per percobaan simpan (kunci idempotensi server). */
export const newEditId = (): string =>
  `edit-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

export const staffEditRegistration = (payload: StaffEditPayload): Promise<RegistrationEditResult> =>
  gas<RegistrationEditResult>('staffEditRegistration', { ...payload }, { withSession: true })

export const listRegistrationEdits = async (registrationId: string): Promise<RegistrationEditHistoryItem[]> => {
  const res = await gas<{ items: RegistrationEditHistoryItem[] }>(
    'listRegistrationEdits', { registrationId }, { withSession: true },
  )
  return Array.isArray(res.items) ? res.items : []
}

/** Duplikat dari penolakan DUPLICATE_WARNING (tanpa WA sensitif). */
export const duplicatesOfError = (e: unknown): DuplicateCandidate[] => {
  if (!(e instanceof GasError) || e.code !== 'DUPLICATE_WARNING') return []
  const raw = e.data?.duplicates
  if (!Array.isArray(raw)) return []
  return raw.flatMap((d) => {
    if (!d || typeof d !== 'object') return []
    const o = d as Record<string, unknown>
    return [{
      id: String(o.id ?? ''),
      participantNumber: (o.participantNumber ?? '') as number | string,
      childFullName: String(o.childFullName ?? ''),
      category: String(o.category ?? ''),
    }]
  })
}

export const isVersionConflict = (e: unknown): boolean =>
  e instanceof GasError && e.code === 'VERSION_CONFLICT'

/** Gagal jaringan/timeout (bukan penolakan server berkode): layak antre. */
export const isNetworkFailure = (e: unknown): boolean =>
  e instanceof GasError && !e.code
  && /tidak bisa menghubungi|tidak merespons|bukan JSON/i.test(e.message)

// --- Antrean edit offline (localStorage, pola antrean arsip) ---
const QUEUE_KEY = 'laksha-edit-peserta-antrean-v1'

export interface QueuedEdit {
  payload: StaffEditPayload
  childFullName: string
  queuedAt: string
  lastError: string
}

export const readEditQueue = (): QueuedEdit[] => {
  try {
    const raw = localStorage.getItem(QUEUE_KEY)
    const parsed = raw ? JSON.parse(raw) as unknown : []
    return Array.isArray(parsed)
      ? parsed.filter((x): x is QueuedEdit => !!x && typeof x === 'object'
        && !!(x as QueuedEdit).payload?.registrationId && !!(x as QueuedEdit).payload?.editId)
      : []
  } catch {
    return []
  }
}

const writeEditQueue = (items: QueuedEdit[]): void => {
  try {
    if (items.length) localStorage.setItem(QUEUE_KEY, JSON.stringify(items.slice(-20)))
    else localStorage.removeItem(QUEUE_KEY)
  } catch { /* penyimpanan penuh — form tetap menampilkan isian */ }
}

/** Simpan/ganti antrean satu peserta (editId sama = kiriman yang sama). */
export const queueEdit = (payload: StaffEditPayload, lastError: string): QueuedEdit[] => {
  const rest = readEditQueue().filter((x) => x.payload.registrationId !== payload.registrationId)
  const next = [...rest, {
    payload, childFullName: payload.childFullName,
    queuedAt: new Date().toISOString(), lastError,
  }]
  writeEditQueue(next)
  return next
}

export const queuedEditFor = (registrationId: string): QueuedEdit | undefined =>
  readEditQueue().find((x) => x.payload.registrationId === registrationId)

export const clearQueuedEdit = (registrationId: string, editId?: string): void => {
  writeEditQueue(readEditQueue().filter((x) =>
    x.payload.registrationId !== registrationId
    || (editId !== undefined && x.payload.editId !== editId)))
}

/** Mode usia awal form dari data peserta tersimpan. */
export const initialAgeMode = (reg: Pick<Registration, 'birthDate'>): 'DOB' | 'MANUAL' =>
  (reg.birthDate || '').trim() ? 'DOB' : 'MANUAL'

/** Mode promo awal form dari snapshot peserta tersimpan. */
export const initialPromoMode = (
  reg: Pick<Registration, 'specialOfferId' | 'packagePromoPrice'>,
): EditPromoMode => (reg.specialOfferId ? 'SPECIAL'
  : reg.packagePromoPrice !== null && reg.packagePromoPrice !== undefined ? 'PACKAGE' : 'NONE')

/** Kode voucher aktif peserta (yang dilepas tidak ikut chips). */
export const activeCouponCodesOf = (reg: Pick<Registration, 'coupons' | 'couponCodes'>): string[] => {
  if (reg.coupons?.length) {
    return reg.coupons.filter((e) => e.status !== 'RELEASED').map((e) => e.code).filter(Boolean)
  }
  return [...(reg.couponCodes ?? [])]
}

/** Uang sudah dibayar awal form (cermin paidAmountOf_ server). */
export const initialPaidAmount = (
  reg: Pick<Registration, 'paidAmount' | 'paymentStatus' | 'finalAmount'>,
): number => (reg.paidAmount !== undefined && Number.isFinite(reg.paidAmount)
  ? Math.max(0, Math.floor(reg.paidAmount))
  : reg.paymentStatus === 'PAID' || reg.paymentStatus === 'PENDING'
    ? Math.max(0, reg.finalAmount) : 0)

/**
 * Unggah foto koreksi: masuk topik peserta sendiri di Telegram tetapi
 * barisnya belum terikat sampai koreksi disimpan (photoOps ADD/REPLACE)
 * — pratinjau/batal tidak menempelkan foto ke peserta.
 */
export const uploadEditPhoto = async (
  file: Blob,
  opts: { registrationId: string; childName: string; isProof: boolean },
): Promise<string> => {
  const resized = await resizeImageToJpeg(file)
  const res = await gas<{ photoId: string }>('uploadPhoto', {
    base64: dataUrlToBase64(resized),
    caption: opts.isProof ? `Bukti bayar ${opts.childName}` : `Foto koreksi ${opts.childName}`,
    draftId: `edit-${opts.registrationId}-${Date.now().toString(36)}`,
    childName: opts.childName,
    isPaymentProof: opts.isProof,
    editRegistrationId: opts.registrationId,
  }, { withSession: true })
  return res.photoId
}

/** Validasi ringan form sebelum kirim (server tetap penentu akhir). */
export const validateEditForm = (v: {
  childFullName: string
  domicile: string
  instagramHandle: string
  whatsappNumber: string
  ageMode: 'DOB' | 'MANUAL'
  birthDate: string
  manualAgeYears: string
  manualAgeMonths: string
  hasStoredAge: boolean
}): string => {
  if (!v.childFullName.trim()) return 'Nama anak wajib diisi.'
  if (v.childFullName.trim().length > 100) return 'Nama anak terlalu panjang (maks. 100 karakter).'
  if (!v.domicile.trim()) return 'Domisili wajib diisi.'
  const ig = v.instagramHandle.trim()
  if (ig && !/^@?[A-Za-z0-9._]{1,30}$/.test(ig)) return 'Instagram tidak valid. Isi username saja, misalnya @nama_ortu.'
  const waDigits = v.whatsappNumber.replace(/\D/g, '')
  if (waDigits && !/^(62|0)8\d{7,12}$/.test(waDigits)) {
    return 'Nomor WhatsApp tidak valid. Gunakan nomor Indonesia yang diawali 08 atau +62.'
  }
  if (v.ageMode === 'DOB' && !v.birthDate.trim()) return 'Tanggal lahir wajib diisi pada mode tanggal lahir.'
  if (v.ageMode === 'MANUAL') {
    const y = v.manualAgeYears.trim()
    const m = v.manualAgeMonths.trim()
    if (!y && !m) {
      return v.hasStoredAge ? 'Usia manual wajib diisi (tahun dan bulan), atau pakai mode tanggal lahir.' : ''
    }
    if (m && Number(m) >= 12) return 'Bulan maksimal 11, tambahkan ke tahun'
  }
  return ''
}
