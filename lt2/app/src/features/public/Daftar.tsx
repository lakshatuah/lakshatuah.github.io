import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, ArrowRight, Camera, Check, CheckCircle2, ChevronRight, Crown, Gift, ImagePlus, Landmark, Loader2, QrCode, ShieldCheck, Sparkles, Ticket, Trophy, UploadCloud, Wallet, X } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, Input, Modal, SectionTitle, useToast } from '../../components/ui'
import { UploadPhotoGrid } from '../../components/UploadPhotoGrid'
import { PaymentMethodPicker } from '../../components/PaymentMethodPicker'
import { ManualAgeFields } from '../../components/ManualAgeFields'
import { saveLastRegistration } from '../../lib/lastRegistration'
import { track } from '../../lib/analytics'
import { normalizePaymentMethodType } from '../../lib/paymentMethod'
import { PackageDetailModal, cheapestPackageId, groupPackages, mostChosenPackageId, packageTrophyText, pricePerPhoto } from '../../components/PackageDetail'
import { qrisImageSrc } from '../../lib/assetStore'
import { handleImgError } from './imgFallback'
import { catalogPackageCode } from '../../lib/gasMap'
import { packageIconFor } from '../../lib/packageIcons'
import { belowPhotoQuotaMessage, birthDateBoundsForEvent, categoryLabel, checkCooldown, checkPhotoQuota, classifyAge, classifyManualAge, couponDiscount, enabledCategoriesOf, eventCouponClaimError, eventIg, eventCouponDiscount, mainPrizes, manualAgeError, normalizeHandle, readFileAsDataURL, registrationAgeError, rupiah, uid, validateWaNumber } from '../../lib/utils'
import type { CatalogPackage, ContestEvent, Coupon, EventCoupon, EventPackage, RegistrationPhoto } from '../../types'
import { activeSpecialOfferFor, resolveStackedDiscount, specialOfferDiscount } from '../../lib/specialOffer'
import { eventStatusTone, isRegistrationClosed, isRegistrationOpen, publicEventFor, publicEventStatusLabel } from '../../lib/publicEvent'
import { formatDate } from '../../lib/utils'
import { gas } from '../../lib/gas'
import { packagePromoOf, renderActiveText } from '../../lib/limaFitur'
import type { MirrorProgress } from '../../lib/gasMap'

interface PickedPhoto { id: string; name: string; size: number; dataUrl: string }

interface AppliedCoupon {
  code: string
  couponId?: string
  source: 'EVENT' | 'LEGACY'
  eventCoupon?: EventCoupon
  legacyCoupon?: Coupon
}

const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp']

export const STEPS = ['Paket', 'Data Anak', 'Foto', 'Pembayaran'] as const

export const PAYMENT_METHODS = [
  { id: 'QRIS', label: 'QRIS', desc: 'Scan pakai aplikasi pembayaran', icon: QrCode },
  { id: 'TRANSFER', label: 'Transfer', desc: 'BCA, BNI, Mandiri, dll.', icon: Landmark },
  { id: 'EWALLET', label: 'E-Wallet', desc: 'GoPay, OVO, DANA, ShopeePay', icon: Wallet },
] as const

/* ADAPTASI PORT (W3): alias `PaymentMethod` live dihapus — di live pun
   hanya deklarasi tanpa pemakaian, dan tsconfig lt2 (noUnusedLocals)
   menolaknya (TS6196). Tidak ada perilaku yang berubah. */

const PACKAGE_STYLE: Record<string, { icon: typeof Camera; color: string }> = {
  REG_1: { icon: Camera, color: 'bg-brand-50 text-brand-600 ring-1 ring-brand-100' },
  REG_3: { icon: Sparkles, color: 'bg-brand-500 text-white' },
  REG_6: { icon: ImagePlus, color: 'bg-brand-100 text-brand-700 ring-1 ring-brand-200' },
  ANTI_ZONK_1LEG: { icon: Gift, color: 'bg-gold-100 text-gold-700 ring-1 ring-gold-200' },
  ANTI_ZONK_2LEGS: { icon: Crown, color: 'bg-gold-500 text-white' },
}

/**
 * ADAPTASI PORT (W3) — dipertahankan dari Daftar lt2 (ccab4ea):
 * Paket legacy yang ditampilkan di wizard = cermin paket katalog aktif.
 * Pencocokan memakai KODE paket (`catalogPackageCode`), bukan id katalog
 * mentah — id dari GAS (`pkg-reg_1`) dan dari seed lokal (`cat-3-REG_1`)
 * berbeda bentuknya tapi kodenya sama (`REG_1`). Pencocokan id mentah
 * (`c.id === 'cat-<eventId>-<kode>'`) membuat wizard kosong di mode GAS
 * padahal paket yang sama tampil di Beranda dan Owner > Paket.
 * Tanpa katalog (fallback), paket legacy tampil apa adanya.
 */
export const wizardPackagesFor = (
  event: ContestEvent | undefined,
  catalogPackages: CatalogPackage[],
): ContestEvent['packages'] => {
  if (!event) return []
  const clampQuota = (pkgs: ContestEvent['packages']) =>
    pkgs.map((p) => ({ ...p, photoQuota: Math.min(10, Math.max(1, p.photoQuota || 1)) }))
  if (catalogPackages.length === 0) return clampQuota(event.packages.filter((p) => !p.includesTrophy || event.isAntiZonkActive))
  return clampQuota(event.packages.filter((p) => catalogPackages.some((c) => catalogPackageCode(c.id) === p.packageCode))
    .filter((p) => !p.includesTrophy || event.isAntiZonkActive))
}

/** True bila paket yang dipilih benar-benar ada di daftar yang ditampilkan wizard. */
export const hasValidPackageSelection = (
  packageId: number,
  wizardPackages: ContestEvent['packages'],
): boolean => packageId !== 0 && wizardPackages.some((p) => p.id === packageId)

/** ISO yyyy-mm-dd → tampilan dd/mm/yyyy. */
export const isoToDdMmYyyy = (iso: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  return m ? `${m[2]}/${m[3]}/${m[1]}` : ''
}

/** dd/mm/yyyy lengkap → ISO yyyy-mm-dd; null bila tanggalnya tidak ada
 *  di kalender (mis. 31/02/2021) atau formatnya belum lengkap. */
export const ddMmYyyyToIso = (text: string): string | null => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text)
  if (!m) return null
  const d = Number(m[1])
  const mo = Number(m[2])
  const y = Number(m[3])
  if (mo < 1 || mo > 12 || d < 1) return null
  if (d > new Date(y, mo, 0).getDate()) return null
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/** Input tanggal lahir format Indonesia dd/mm/yyyy.
 *  <input type="date"> menampilkan mm/dd/yyyy bila locale browser
 *  en-US — pengguna Indonesia membaca dd/mm/yyyy. Komponen ini memakai
 *  text input + mask angka, dan menyimpan nilai ISO yyyy-mm-dd ke
 *  parent, jadi classifyAge / validateBirthDate / server tidak berubah.
 *  Kursor melompat ke akhir saat mengetik di tengah (mask dihitung ulang
 *  dari digit) — perilaku wajar untuk kolom tanggal bermask. */
export function BirthDateInput({ label, value, min, max, minError, maxError, onChange, error }: {
  label: string
  /** Nilai ISO yyyy-mm-dd ('' = kosong). */
  value: string
  /** Batas ISO (inklusif) — di luar itu tampil pesan, bukan ISO lama. */
  min?: string
  max?: string
  minError?: string
  maxError?: string
  onChange: (iso: string) => void
  error?: string
}) {
  const [text, setText] = useState(() => isoToDdMmYyyy(value))
  const [localError, setLocalError] = useState('')
  // Nilai dari luar (pulih draft / reset) menimpa tampilan; ketikan
  // sendiri tidak boleh menghapus isian — bedakan lewat ref ISO terakhir
  // yang dikirim, bukan lewat `value` mentah (ketikan parsial mengirim
  // '' sehingga effect naif akan mengosongkan kolom saat mengedit).
  const lastIsoRef = useRef(value)
  useEffect(() => {
    if (value !== lastIsoRef.current) {
      lastIsoRef.current = value
      setText(isoToDdMmYyyy(value))
    }
  }, [value])

  const emit = (iso: string) => {
    lastIsoRef.current = iso
    onChange(iso)
  }

  const apply = (next: string) => {
    setText(next)
    if (next.length === 10) {
      const iso = ddMmYyyyToIso(next)
      if (!iso) {
        setLocalError('Tanggal tidak valid — periksa tanggal, bulan, dan tahunnya.')
        emit('')
        return
      }
      if (min && iso < min) {
        setLocalError(minError ?? 'Tanggal lahir terlalu lama untuk lomba ini.')
        emit('')
        return
      }
      if (max && iso > max) {
        setLocalError(maxError ?? 'Tanggal lahir tidak boleh di masa depan.')
        emit('')
        return
      }
      setLocalError('')
      emit(iso)
      return
    }
    setLocalError('')
    emit('')
  }

  const onInput = (e: ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value
    // Tempel nilai ISO utuh (mis. dari autofill) dipakai apa adanya.
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      apply(isoToDdMmYyyy(raw))
      return
    }
    const digits = raw.replace(/\D/g, '').slice(0, 8)
    let next = digits
    if (digits.length > 4) next = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`
    else if (digits.length > 2) next = `${digits.slice(0, 2)}/${digits.slice(2)}`
    apply(next)
  }

  return (
    <Input
      label={label}
      value={text}
      onChange={onInput}
      onBlur={() => {
        if (text && text.length < 10) setLocalError('Lengkapi tanggal lahir dengan format dd/mm/yyyy.')
      }}
      placeholder="dd/mm/yyyy"
      inputMode="numeric"
      autoComplete="bday"
      error={error || localError || undefined}
    />
  )
}

/** Event yang dipakai wizard: event aktif staf bila OPEN, jika tidak event
 *  OPEN pertama. BUG-2 (uji live 2026-12-05): wizard memakai event OPEN
 *  pertama sehingga pendaftaran masuk Event Ke-1 padahal Event Ke-2 yang
 *  aktif — Beranda/Status sudah mengikuti activeEventId, wizard adalah
 *  satu-satunya halaman publik yang tidak. Bila tidak ada event aktif
 *  (pengunjung biasa), perilaku sama seperti sebelumnya: event OPEN
 *  pertama. */
export const wizardEventFor = (
  events: ContestEvent[],
  activeEventId?: number,
): ContestEvent | undefined => publicEventFor(events, activeEventId)

/* ===== Draft wizard (M18) =====
   Isian form tersimpan ke localStorage (tanpa foto mentah; foto hanya
   dicatat namanya) dan dipulihkan saat pendaftar kembali — refresh atau
   pindah halaman tidak lagi menghapus semua isian. SATU kunci saja (bukan
   per event): draft selalu milik wizard yang terakhir diisi, dan
   `eventId` di dalam payload tetap mencegah draft event lain ikut pulih.
   Satu kunci juga membuat penghapusan draft bisa dilakukan dengan satu
   `removeItem` — tanpa enumerasi kunci (yang tidak tersedia di semua
   lingkungan, mis. stub localStorage test). */
const DRAFT_KEY = 'laksha-daftar-draft-v1'

export const WIZARD_DRAFT_MAX_AGE_MS = 7 * 24 * 3600 * 1000

interface WizardDraft {
  v: 1
  savedAt?: number
  eventId: number
  step: number
  childName: string
  isTwin: boolean
  twinName: string
  birthDate: string
  /** Mode usia manual + isian dua kotak usia (tahun/bulan sebagai teks
   *  supaya isian sebagian ikut tersimpan apa adanya). */
  manualAge?: boolean
  ageYears?: string
  ageMonths?: string
  domicile: string
  handle: string
  whatsapp: string
  packageId: number
  couponQuery: string
  eventCouponCode: string
  /** Semua kode kupon terpasang (bertumpuk); draft lama satu kode
   *  tetap terbaca lewat couponQuery/eventCouponCode. */
  couponCodes?: string[]
  paymentMethodId: number
  photoNames: string[]
}

const readDraft = (eventId: number): WizardDraft | null => {
  try {
    const raw = localStorage.getItem(DRAFT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as WizardDraft
    if (!parsed || parsed.v !== 1 || parsed.eventId !== eventId) return null
    // Draft kedaluwarsa (>7 hari) dibuang — data lama tidak boleh
    // diam-diam terkirim sebagai pendaftaran baru.
    if (parsed.savedAt && Date.now() - parsed.savedAt > WIZARD_DRAFT_MAX_AGE_MS) {
      clearWizardDraft()
      return null
    }
    return parsed
  } catch {
    return null
  }
}

/** Hapus draft wizard (dipakai tombol "Hapus draft", setelah sukses
 *  terkirim, dan isolasi test — localStorage stub test dipakai bersama
 *  semua test). */
export const clearWizardDraft = () => {
  try { localStorage.removeItem(DRAFT_KEY) } catch { /* abaikan */ }
}

/** Placeholder pembayaran yang TIDAK BOLEH tampil ke pendaftar (M4):
 *  "Transfer BCA 1234567890…" adalah nomor contoh seed, bukan rekening
 *  panitia. Instruksi pembayaran hanya ditampilkan bila bukan placeholder. */
const PAYMENT_INFO_PLACEHOLDER = /1234567890/

export function Daftar() {
  // ADAPTASI PORT (W3): claimEventCoupon/releaseEventCoupon + gasEnabled/
  // gasStatus/gasError/gasRefresh dipertahankan dari Daftar lt2 (ccab4ea)
  // — kupon event (Golden Ticket/Voucher kelolaan Owner) hanya ada di
  // state.eventCoupons (GAS Coupons tidak mengisi state.coupons), dan
  // guard hidrasi GAS mencegah seed lokal tampil saat memuat.
  const { state, gasEnabled, gasStatus, gasError, gasRefresh, submitRegistrationAsync, gasValidateCoupon, claimCoupon, claimEventCoupon } = useStore()
  const toast = useToast()
  const [searchParams] = useSearchParams()
  const event = wizardEventFor(state.events, state.activeEventId)
  const photoInput = useRef<HTMLInputElement>(null)
  const proofInput = useRef<HTMLInputElement>(null)

  const [step, setStep] = useState(() => {
    const raw = searchParams.get('langkah') ?? searchParams.get('step') ?? ''
    const byName = STEPS.findIndex((label) => label.toLowerCase().replace(/\s+/g, '-') === raw.toLowerCase())
    if (byName >= 0) return byName
    const n = Number(raw)
    return Number.isInteger(n) && n >= 1 && n <= STEPS.length ? n - 1 : 0
  })
  const [childName, setChildName] = useState('')
  const [isTwin, setIsTwin] = useState(false)
  const [twinName, setTwinName] = useState('')
  const [birthDate, setBirthDate] = useState('')
  const [domicile, setDomicile] = useState('')
  const [handle, setHandle] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  // ADAPTASI PORT (W3): initializer default paket live disalin VERBATIM —
  // `(ps.find(p => p.isFeatured) ?? ps[1] ?? ps[0])?.id ?? 0` — hanya saja
  // `ps` di sini adalah wizardPackages (cermin katalog lewat kode, §3),
  // bukan `event.packages` aktif: paket legacy GAS/seed saat ini belum
  // membawa isActive/isFeatured (celah data seed/gasMap — lihat laporan),
  // sehingga filter isActive di sini akan mengosongkan wizard. Pencarian
  // isFeatured tetap jalan bila data sudah terisi; hari ini hasilnya
  // jatuh ke ps[1] = Reguler 3 Foto, sama seperti live dan seperti lt2.
  const [packageId, setPackageId] = useState<number>(() => {
    const ps = wizardPackagesFor(event, state.eventPackages ?? [])
    // Tombol "Ambil Promo" Beranda: ?paket=<id>&promo=<id promo>.
    const wanted = Number(searchParams.get('paket'))
    if (wanted && ps.some((p) => p.id === wanted)) return wanted
    return 0 // tidak ada paket terpilih sebelum user memilih (kecuali dari promo)
  })
  // Special Offer: menyala otomatis untuk paket terpilih yang sedang
  // promo; pendaftar bisa mematikannya. promoGone = pesan server saat
  // promo berakhir/habis di tengah pengisian (minta persetujuan harga
  // normal — tidak pernah naik diam-diam).
  const [promoOn, setPromoOn] = useState(true)
  const [promoGone, setPromoGone] = useState('')
  // Promo yang dilepas sesudah server menolak (habis/berakhir/berubah):
  // kunci `${packageId}` — total, kartu, dan submit tidak lagi memakai
  // promo paket/Special Offer paket itu sampai peserta memilih ulang.
  const [promoDropped, setPromoDropped] = useState<ReadonlySet<number>>(new Set())
  // Progres kirim per tahap/per foto + id percobaan stabil: retry
  // sesudah gagal melanjutkan unggahan yang sudah sukses (draft sama).
  const [submitProgress, setSubmitProgress] = useState<MirrorProgress | null>(null)
  const attemptIdRef = useRef<string>('')
  const [detailPkg, setDetailPkg] = useState<EventPackage | null>(null)
  const [couponQuery, setCouponQuery] = useState('')
  const [eventCouponCode, setEventCouponCode] = useState('')
  const [eventCouponError, setEventCouponError] = useState('')
  // Kupon bertumpuk (2026-12-27): peserta menambah kode satu per satu;
  // daftar terpasang menampilkan kode + potongan + tombol lepas.
  const [appliedCoupons, setAppliedCoupons] = useState<AppliedCoupon[]>([])
  const [draftCouponCodes, setDraftCouponCodes] = useState<string[]>([])
  const draftCouponsTriedRef = useRef(false)
  const addEventCouponCodeRef = useRef<(code: string) => Promise<boolean>>(async () => false)
  const [paymentMethodId, setPaymentMethodId] = useState<number>(0)
  // Golden Ticket (backend v91): kode dari link claim ?golden= atau ketik manual.
  const [goldenCode, setGoldenCode] = useState(() => (searchParams.get('golden') ?? '').toUpperCase())
  const [goldenValid, setGoldenValid] = useState(false)
  const [goldenMsg, setGoldenMsg] = useState('')
  const [goldenChecking, setGoldenChecking] = useState(false)
  // Usia manual: tanpa tanggal lahir, isi usia tahun + bulan; kategori
  // dihitung dari usia (server menghitung ulang), bukan dipilih.
  const [manualAge, setManualAge] = useState(false)
  const [ageYears, setAgeYears] = useState('')
  const [ageMonths, setAgeMonths] = useState('')
  const [qrisUrl, setQrisUrl] = useState('')
  const [qrisOpen, setQrisOpen] = useState(false)
  const [photos, setPhotos] = useState<PickedPhoto[]>([])
  const [proofUrl, setProofUrl] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)
  const [claiming, setClaiming] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  // Analitik funnel (tanpa data pribadi): mulai + tiap langkah wizard.
  const daftarMulaiRef = useRef(false)
  useEffect(() => {
    if (!daftarMulaiRef.current) { daftarMulaiRef.current = true; track('daftar_mulai') }
    track('daftar_langkah', { langkah: step + 1, nama_langkah: STEPS[step] })
  }, [step])
  const [confirmBelowQuota, setConfirmBelowQuota] = useState(false)
  // M7: guard double-submit yang berlaku seketika (ref, bukan hanya state
  // `submitting` yang baru mematikan tombol setelah re-render).
  const submittingRef = useRef(false)
  // M18: draft wizard — ada tidaknya draft tersimpan + nama-nama foto draft
  // (foto mentah tidak pernah disimpan; foto draft harus dipilih ulang).
  const [hasDraft, setHasDraft] = useState(false)
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false)
  useEffect(() => {
    if (typeof window === 'undefined') return
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])
  const [draftPhotoNames, setDraftPhotoNames] = useState<string[]>([])

  const pkg = event?.packages.find((p) => p.id === packageId) ?? event?.packages[0] // fallback render saja; pilihan user tetap packageId (0 = belum memilih)
  // ADAPTASI PORT (W3): paket katalog aktif event ini + paket katalog
  // yang bersesuaian dengan paket legacy terpilih (lewat kode) — dipakai
  // kupon event, yang cakupannya dinyatakan dalam id katalog.
  const catalogPackages = useMemo(() => event
    ? (state.eventPackages ?? []).filter((p) => p.eventId === event.id && p.active).sort((a, b) => a.sortOrder - b.sortOrder)
    : [], [event, state.eventPackages])
  const catalogForLegacy = (legacyCode: string) => catalogPackages.find((c) => catalogPackageCode(c.id) === legacyCode || c.name === event?.packages.find((p) => p.packageCode === legacyCode)?.packageName)
  const catalogPkg = pkg ? catalogForLegacy(pkg.packageCode) : undefined
  const catalogPkgId = catalogPkg?.id ?? (pkg ? String(pkg.id) : '')
  // ADAPTASI PORT (W3): paket yang ditampilkan wizard = cermin katalog
  // lewat kode (wizardPackagesFor), bukan event.packages mentah — §3.
  const wizardPackages = useMemo(
    () => wizardPackagesFor(event, catalogPackages),
    [event, catalogPackages],
  )
  // Saklar kategori per event (2026-12-14): batas tanggal lahir +
  // klasifikasi mengikuti kategori yang dinyalakan Owner. Di luar batas
  // tampil pesan kategori yang jelas, bukan mentok diam-diam.
  const enabledCategories = enabledCategoriesOf(event)
  const openEnabled = enabledCategories.includes('OPEN')
  const birthBounds = event ? birthDateBoundsForEvent(event) : { min: undefined, max: new Date().toISOString().slice(0, 10) }
  const minBirth = birthBounds.min
  const maxBirth = birthBounds.max
  const activeCategoryText = enabledCategories.map(categoryLabel).join(', ')
  // M20: klasifikasi usia memakai tanggal BUKA event (bukan hari ini) —
  // sama seperti server.
  const age = birthDate ? classifyAge(birthDate, event ? new Date(event.openDate) : undefined, {
    babyMaxMonths: event?.babyMaxMonths, kidsMaxMonths: event?.kidsMaxMonths, enabledCategories,
  }) : null
  // Usia manual terisi penuh & sah bentuknya → kategori hasil hitungan
  // batas event yang sama dengan aturan tanggal lahir.
  const manualAgeResult = manualAge && ageYears.trim() !== '' && ageMonths.trim() !== '' && Number(ageMonths) <= 11
    ? classifyManualAge(Number(ageYears), Number(ageMonths), {
      babyMaxMonths: event?.babyMaxMonths, kidsMaxMonths: event?.kidsMaxMonths, enabledCategories,
    })
    : null
  // Label peserta: Open aktif → "Data Peserta" (peserta bisa dewasa);
  // tanpa Open tetap "Data Anak" seperti biasa.
  const participantWord = openEnabled ? 'Peserta' : 'Anak'
  const stepLabels = STEPS.map((label) => (label === 'Data Anak' && openEnabled ? 'Data Peserta' : label))
  const cooldown = useMemo(
    () => checkCooldown(childName, handle, event?.eventNumber ?? 0, state.winners, state.events, state.registrations),
    [childName, handle, event, state.winners, state.events, state.registrations],
  )
  const twinCooldown = useMemo(
    () => (isTwin && twinName.trim()
      ? checkCooldown(twinName, handle, event?.eventNumber ?? 0, state.winners, state.events, state.registrations)
      : { blocked: false } as ReturnType<typeof checkCooldown>),
    [isTwin, twinName, handle, event, state.winners, state.events, state.registrations],
  )
  const effectiveCooldown = cooldown.blocked ? cooldown : twinCooldown
  // Nama yang tersimpan untuk satu entri: pasangan kembar digabung dalam
  // SATU pendaftaran (satu paket, satu nomor peserta, harga satu paket).
  const displayChildName = isTwin && twinName.trim()
    ? `${childName.trim()} & ${twinName.trim()} (Kembar)`
    : childName.trim()
  // Kupon bertumpuk: potongan mentah tiap kupon dari harga normal
  // paket terpilih; promo paket vs Special Offer satu yang menang
  // memberi harga promo, lalu semua kupon ditumpuk di atasnya.
  const couponRaws = appliedCoupons.map((a) => a.source === 'LEGACY'
    ? (gasEnabled ? 0 : couponDiscount(a.legacyCoupon, pkg))
    : eventCouponDiscount(a.eventCoupon, pkg ? { id: catalogPkgId, price: pkg.price } : undefined))
  const promoDroppedForPkg = pkg ? promoDropped.has(pkg.id) : false
  const offer = event && pkg && promoOn && !promoDroppedForPkg
    ? activeSpecialOfferFor(state.specialOffers, event.id, pkg.id)
    : undefined
  const soDiscount = offer && pkg ? specialOfferDiscount(offer, pkg.price) : 0
  const pkgPromo = pkg ? packagePromoOf(pkg) : null
  const packagePromoDiscount = pkgPromo?.promoLive && pkg && !promoDroppedForPkg ? pkg.price - pkgPromo.effectivePrice : 0
  const promoIsPackage = packagePromoDiscount > 0 && packagePromoDiscount >= soDiscount
  const promoDiscount = promoIsPackage ? packagePromoDiscount : soDiscount
  const promoPrice = pkg ? pkg.price - promoDiscount : 0
  const stacked = resolveStackedDiscount(pkg?.price ?? 0, promoDiscount, couponRaws,
    promoIsPackage ? 'PACKAGE_PROMO' : 'PROMO')
  const couponDiscountTotal = stacked.couponDiscount
  const discount = goldenValid ? (pkg?.price ?? 0) : stacked.discount
  const discountSource = goldenValid ? 'NONE' as const : stacked.source
  const goldenPkg = wizardPackages.find((x) => x.packageCode === 'REG_3' && x.photoQuota === 3)
    ?? wizardPackages.find((x) => x.photoQuota === 3)
  // Kupon terpasang yang tidak memberi potongan pada paket terpilih
  // (paket diganti / tagihan sudah tertutup kupon sebelumnya) ditandai
  // jelas dan menghalangi kirim; server penegak terakhir.
  const zeroCoupon = appliedCoupons.find((_a, i) => couponRaws[i] <= 0 || stacked.allocations[i] <= 0)
  const couponNotice = !goldenValid && pkg && zeroCoupon
    ? `Kupon ${zeroCoupon.code} tidak memberi potongan lagi untuk paket/tagihan ini — lepas kupon itu atau ganti paket.` : ''
  const finalAmount = goldenValid ? 0 : Math.max(0, (pkg?.price ?? 0) - discount)
  const needProof = finalAmount > 0
  // Metode pembayaran aktif milik Owner untuk event ini. Bila Owner sudah
  // mengaturnya, daftar inilah yang dipilih peserta (dan ditautkan ke
  // pendaftaran); bila belum ada, pemilih generik lama dipakai sebagai
  // cadangan agar wizard tetap bisa selesai.
  const ownerMethods = event ? state.paymentMethods.filter((m) => m.eventId === event.id && m.isActive).map((m) => ({ ...m, methodType: normalizePaymentMethodType(m.methodType, m.label) })) : []
  const selectedMethod = ownerMethods.find((m) => m.id === paymentMethodId) ?? ownerMethods[0]
  const paymentSummary = ownerMethods.length
    ? ownerMethods.map((m) => m.label).join(' · ')
    : undefined
  // M4: instruksi pembayaran dari panitia hanya ditampilkan bila bukan
  // placeholder "Transfer BCA 1234567890…" (nomor contoh seed, bukan
  // rekening panitia).
  const paymentInfoText = event?.paymentInfo?.trim() ?? ''
  const showPaymentInfo = paymentInfoText.length > 0 && !PAYMENT_INFO_PLACEHOLDER.test(paymentInfoText)

  useEffect(() => {
    let alive = true
    void qrisImageSrc(event?.qrisImageKey).then((url) => { if (alive) setQrisUrl(url ?? '') })
    return () => { alive = false }
  }, [event?.qrisImageKey])


  useEffect(() => {
    if (selectedMethod && selectedMethod.id !== paymentMethodId) setPaymentMethodId(selectedMethod.id)
  }, [selectedMethod, paymentMethodId])

  // Pilihan paket harus selalu paket yang tampil (cermin katalog lewat
  // kode; paket Anti Zonk hanya saat promo event aktif). Bila paket
  // terpilih tidak lagi tampil, pindah otomatis ke paket unggulan atau
  // paket tampil pertama. ADAPTASI PORT (W3): sumber `visible` adalah
  // wizardPackages (kode), bukan event.packages — §3.
  useEffect(() => {
    if (!event) return
    const visible = wizardPackages
    if (visible.length > 0 && !visible.some((p) => p.id === packageId)) {
      setPackageId(0)
    }
  }, [event, wizardPackages, packageId])

  // M18: pulihkan draft wizard — sekali saja, setelah event final
  // diketahui. Di mode GAS, pemulihan menunggu hidrasi selesai
  // (gasStatus 'ready'): sebelum itu event yang tampil masih seed, dan
  // draft event lain tidak boleh ikut pulih.
  const restoredRef = useRef(false)
  useEffect(() => {
    if (restoredRef.current || !event) return
    if (gasEnabled && gasStatus !== 'ready') return
    restoredRef.current = true
    const d = readDraft(event.id)
    if (!d) { setHasDraft(false); return }
    // Draft hanya dipulihkan bila paketnya masih tampil di wizard event ini
    // — mencegah draft dari paket/event lain (id paket berbeda) ikut pulih.
    if (d.packageId && !wizardPackages.some((p) => p.id === d.packageId)) { setHasDraft(false); return }
    setHasDraft(true)
    setStep(Math.min(Math.max(0, d.step), STEPS.length - 1))
    setChildName(d.childName ?? '')
    setIsTwin(!!d.isTwin)
    setTwinName(d.twinName ?? '')
    setBirthDate(d.birthDate ?? '')
    setManualAge(!!d.manualAge)
    setAgeYears(d.ageYears ?? '')
    setAgeMonths(d.ageMonths ?? '')
    setDomicile(d.domicile ?? '')
    setHandle(d.handle ?? '')
    setWhatsapp(d.whatsapp ?? '')
    if (d.packageId && !searchParams.get('paket')) setPackageId(d.packageId)
    setCouponQuery(d.couponQuery ?? '')
    setEventCouponCode(d.eventCouponCode ?? '')
    const restoredCodes = [...new Set([
      ...(d.couponCodes ?? []),
      ...(d.eventCouponCode?.trim() ? [d.eventCouponCode.trim()] : []),
    ].map((c) => c.trim().toUpperCase()).filter(Boolean))]
    setDraftCouponCodes(restoredCodes)
    if (d.paymentMethodId) setPaymentMethodId(d.paymentMethodId)
    setDraftPhotoNames(d.photoNames ?? [])
  }, [event, gasEnabled, gasStatus, wizardPackages])

  // M18: simpan draft setiap isian berubah (kecuali setelah terkirim).
  // Foto mentah TIDAK disimpan — hanya nama file-nya (lihat M19 di
  // FIX-SPEC-PUBLIK.md untuk penyimpanan foto lokal yang benar).
  useEffect(() => {
    if (!event || submitted) return
    // Jangan timpa draft sebelum pemulihan sempat jalan.
    if (!restoredRef.current) return
    const anyFilled = childName.trim() || birthDate || manualAge || ageYears || ageMonths || domicile || handle || whatsapp || photos.length > 0 || step > 0 || couponQuery.trim() || eventCouponCode.trim() || appliedCoupons.length > 0
    if (!anyFilled) {
      clearWizardDraft()
      setHasDraft(false)
      return
    }
    const d: WizardDraft = {
      v: 1, savedAt: Date.now(), eventId: event.id, step, childName, isTwin, twinName, birthDate,
      manualAge, ageYears, ageMonths,
      domicile, handle, whatsapp, packageId, couponQuery, eventCouponCode,
      couponCodes: appliedCoupons.map((a) => a.code),
      paymentMethodId, photoNames: photos.map((p) => p.name),
    }
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(d)) } catch { /* kuota penuh — draft dilepas, pendaftaran tetap jalan */ }
    setHasDraft(true)
  }, [event, submitted, step, childName, isTwin, twinName, birthDate, manualAge, ageYears, ageMonths, domicile, handle, whatsapp, packageId, couponQuery, eventCouponCode, appliedCoupons, paymentMethodId, photos])

  const goldenAutoRef = useRef(false)
  useEffect(() => {
    if (goldenAutoRef.current || !event || !goldenCode.trim() || gasStatus === 'loading') return
    goldenAutoRef.current = true
    void checkGolden(goldenCode)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event?.id, gasStatus])

  // Pulihkan kupon draft: validasi ulang satu per satu terhadap paket
  // terpilih. Hook ini WAJIB sebelum early return hidrasi di bawah —
  // urutan hook tidak boleh berubah antara render loading dan siap.
  useEffect(() => {
    if (draftCouponsTriedRef.current || !draftCouponCodes.length || !pkg || !event) return
    if (gasEnabled && gasStatus !== 'ready') return
    draftCouponsTriedRef.current = true
    void (async () => {
      for (const code of draftCouponCodes) {
        // eslint-disable-next-line no-await-in-loop
        await addEventCouponCodeRef.current(code)
      }
      setDraftCouponCodes([])
      setEventCouponCode('')
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftCouponCodes, pkg, event, gasEnabled, gasStatus])

  // ADAPTASI PORT (W3): guard hidrasi GAS dari Daftar lt2 (ccab4ea) —
  // live tidak punya ini karena datanya selalu dari server. Selama
  // hidrasi berjalan tampilkan loading; bila gagal tampilkan error +
  // tombol coba lagi — jangan pernah menampilkan Event Ke-3 demo atau
  // pesan "ditutup" dari data seed yang belum terganti.
  if (gasEnabled && gasStatus === 'loading') return (
    <div className="mx-auto max-w-xl p-4 pt-6">
      <Card className="text-center">
        <Loader2 size={28} className="mx-auto animate-spin text-brand-600" />
        <p className="mt-3 font-display text-lg font-bold text-slate-900">Memuat data pendaftaran…</p>
        <p className="mt-2 text-sm text-slate-500">Mengambil data event terbaru dari server.</p>
      </Card>
    </div>
  )

  if (gasEnabled && gasStatus === 'error') return (
    <div className="mx-auto max-w-xl p-4 pt-6">
      <Card className="text-center">
        <p className="font-display text-lg font-bold text-slate-900">Gagal memuat data pendaftaran</p>
        <p className="mt-2 text-sm text-slate-500">{gasError || 'Tidak bisa mengambil data event dari server. Periksa koneksi lalu coba lagi.'}</p>
        <Button className="mt-4" onClick={() => void gasRefresh()}>Coba lagi</Button>
      </Card>
    </div>
  )

  // Tenggat lewat / status bukan OPEN: wizard TIDAK jalan. Owner bisa
  // memperpanjang dari pengaturan event — layar ini membuka lagi
  // sendiri begitu closeDate/status berubah di server.
  if (event && !submitted && isRegistrationClosed(event)) return (
    <div className="mx-auto max-w-xl p-4 pt-6">
      <Card className="text-center">
        <p className="font-display text-xl font-bold text-slate-900">Pendaftaran ditutup</p>
        <p className="mt-2 break-words text-sm leading-relaxed text-slate-600">
          Pendaftaran Event Ke-{event.eventNumber} tema {event.theme} ditutup
          {' '}{formatDate(event.closeDate)} pukul 23.59 WIB. Pengumuman pemenang
          {' '}<strong>{formatDate(event.announcementDate)}</strong>.
        </p>
        <p className="mt-2 text-sm leading-relaxed text-slate-500">
          Sudah mendaftar? Pantau status, frame, dan e-sertifikat lewat Cek Status
          (ringkasan dari nomor peserta/WA, detail setelah verifikasi WA + tanggal lahir anak).
        </p>
        {!online && <p className="mt-2 text-xs font-semibold text-amber-700">Anda sedang offline — data di layar ini data terakhir yang tersimpan.</p>}
        <div className="mt-4 flex flex-col justify-center gap-2 sm:flex-row">
          <Link to="/public/status" className="btn-primary text-center">Cek Status</Link>
          <Link to="/public/galeri" className="btn btn-ghost text-center">Lihat Galeri</Link>
          <Link to="/public/beranda" className="btn btn-ghost text-center">Beranda</Link>
        </div>
        <Button variant="ghost" className="mt-2" onClick={() => void gasRefresh()}>Muat ulang data event</Button>
      </Card>
    </div>
  )

  if (!event || event.packages.length === 0) return (
    <div className="mx-auto max-w-xl p-4 pt-6">
      <Card className="text-center">
        <p className="font-display text-lg font-bold text-slate-900">{!event ? 'Belum ada event yang dibuka' : 'Pendaftaran sedang ditutup'}</p>
        <p className="mt-2 text-sm text-slate-500">{!event ? 'Belum ada event yang dibuka, jadi pendaftaran belum bisa dilakukan. Cek kembali setelah panitia membuka event pertama.' : 'Paket pendaftaran event ini belum siap. Cek kembali setelah panitia membuka pendaftaran.'}</p>
        <Link to="/public/beranda" className="btn-primary mt-4 inline-block">Lihat Beranda</Link>
      </Card>
    </div>
  )

  // ADAPTASI PORT (W3): paket terpilih belum sinkron dengan event yang
  // baru dihidrasi — efek di atas akan memperbaikinya pada render
  // berikut; jangan tampilkan pesan "ditutup" untuk kondisi sementara ini.
  if (!pkg) return (
    <div className="mx-auto max-w-xl p-4 pt-6">
      <Card className="text-center">
        <Loader2 size={28} className="mx-auto animate-spin text-brand-600" />
        <p className="mt-3 font-display text-lg font-bold text-slate-900">Memuat pilihan paket…</p>
      </Card>
    </div>
  )

  /** m11: hapus pesan error field begitu pengguna memperbaiki isiannya —
   *  jangan tunggu tombol Lanjut/Kirim ditekan lagi. */
  const clearError = (key: string) =>
    setErrors((prev) => {
      if (!prev[key]) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })

  const validate = (target: number) => {
    const errs: Record<string, string> = {}
    // ADAPTASI PORT (W3): langkah 1 lolos hanya bila paket yang dipilih
    // benar-benar ada di daftar yang ditampilkan wizard (bukan sekadar
    // packageId terisi) — dari Daftar lt2.
    if (target === 0 && !hasValidPackageSelection(packageId, wizardPackages)) errs.package = 'Pilih paket terlebih dahulu.'
    if (target === 0 && goldenCode.trim() && !goldenValid) errs.golden = goldenMsg || 'Tekan Cek Golden Ticket dulu — kode harus valid sebelum lanjut.'
    if (target === 0 && goldenValid && goldenPkg && packageId !== goldenPkg.id) errs.package = 'Golden Ticket terkunci ke paket 3 foto gratis.'
    if (target === 1) {
      if (!childName.trim()) errs.childName = openEnabled ? 'Nama peserta wajib diisi.' : 'Nama anak wajib diisi.'
      if (!manualAge && !birthDate) errs.birthDate = 'Tanggal lahir wajib diisi.'
      if (manualAge) {
        const manualError = manualAgeError(ageYears, ageMonths, {
          babyMaxMonths: event.babyMaxMonths, kidsMaxMonths: event.kidsMaxMonths, enabledCategories,
        })
        if (manualError) errs.birthDate = manualError
      }
      if (!domicile.trim()) errs.domicile = 'Domisili wajib diisi.'
      if (!normalizeHandle(handle)) errs.handle = 'Akun Instagram wajib diisi.'
      if (!whatsapp.trim()) errs.whatsapp = 'Nomor WhatsApp wajib diisi.'
      else {
        // M21: validasi WA disamakan dengan server (satu helper + satu pesan).
        const waCheck = validateWaNumber(whatsapp)
        if (!waCheck.ok) errs.whatsapp = waCheck.message ?? 'Nomor WhatsApp tidak valid.'
      }
      const ageError = !manualAge && age ? registrationAgeError(age, enabledCategories) : null
      if (ageError) errs.birthDate = ageError
      if (isTwin && !twinName.trim()) errs.twinName = 'Nama anak kembar kedua wajib diisi.'
      else if (isTwin && twinName.trim().toLowerCase() === childName.trim().toLowerCase()) errs.twinName = 'Nama anak kembar kedua harus berbeda dari nama pertama.'
      if (effectiveCooldown.blocked) errs.cooldown = effectiveCooldown.message ?? 'Pendaftaran diblokir.'
    }
    if (target === 2) { const qc = checkPhotoQuota(photos.length, pkg.photoQuota); if (!qc.ok) errs.photos = qc.message ?? `Unggah maksimal ${pkg.photoQuota} foto.` }
    if (target === 3) {
      if (!goldenValid && ownerMethods.length > 0 && !selectedMethod) errs.paymentMethod = 'Pilih metode pembayaran terlebih dahulu.'
      if (!goldenValid && needProof && !proofUrl) errs.proof = 'Bukti pembayaran wajib diunggah.'
      if (!goldenValid && couponNotice) errs.coupon = couponNotice
      if (!goldenValid && eventCouponError) errs.eventCoupon = eventCouponError
      if (!agreed) errs.agreed = 'Centang pernyataan untuk mengirim.'
    }
    setErrors(errs)
    const firstError = Object.values(errs)[0]
    if (firstError) toast(firstError, 'error')
    return Object.keys(errs).length === 0
  }

  const next = () => {
    if (!validate(step)) return
    setStep((s) => Math.min(STEPS.length - 1, s + 1))
  }
  const back = () => { setErrors({}); setStep((s) => Math.max(0, s - 1)) }

  const onPhotos = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    if (!files.length) return
    let error = ''
    const accepted: PickedPhoto[] = []
    for (const file of files) {
      if (!ACCEPTED.includes(file.type)) { error = 'Format harus JPG, PNG, atau WEBP. Foto HEIC dari iPhone belum didukung — ubah ke JPG dulu (di iPhone: Pengaturan › Kamera › Format › Paling Kompatibel) atau konversi lewat aplikasi Foto.'; continue }
      if (file.size > 10 * 1024 * 1024) { error = `Ukuran ${file.name} melebihi 10 MB.`; continue }
      accepted.push({ id: uid('pick'), name: file.name, size: file.size, dataUrl: await readFileAsDataURL(file) })
    }
    if (error) toast(error, 'error')
    const merged = [...photos, ...accepted].slice(0, pkg.photoQuota)
    if (photos.length + accepted.length > pkg.photoQuota) toast(`Kuota paket ${pkg.photoQuota} foto, foto tambahan diabaikan.`, 'info')
    setPhotos(merged)
    setDraftPhotoNames([])
    clearError('photos')
    e.target.value = ''
  }

  const onProof = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!ACCEPTED.includes(file.type)) { toast('Format bukti harus JPG, PNG, atau WEBP. Bukti HEIC dari iPhone belum didukung — ubah ke JPG dulu (Pengaturan › Kamera › Format › Paling Kompatibel).', 'error'); return }
    if (file.size > 10 * 1024 * 1024) { toast('Ukuran bukti maksimal 10 MB.', 'error'); return }
    setProofUrl(await readFileAsDataURL(file))
    clearError('proof')
  }

  // ADAPTASI PORT (W3) — kolisi claimCoupon: live `await
  // claimCoupon(couponQuery, pkg.id)`; lt2 `claimCoupon(query)` sinkron
  // (argumen paket tidak ada — cakupan paket dicek di couponDiscount).
  const checkGolden = async (codeRaw?: string) => {
    const code = (codeRaw ?? goldenCode).trim().toUpperCase()
    if (!code || !event) return
    setGoldenChecking(true)
    try {
      const res = await gas<{ valid: boolean; status: string; message: string; packageId?: string }>(
        'validateGoldenTicket', { eventId: event.id, code })
      if (res.valid) {
        setGoldenValid(true)
        setGoldenMsg(res.message || 'Golden Ticket valid — paket 3 foto gratis, label FREE.')
        const gp = wizardPackages.find((x) => x.gasId && String(x.gasId) === String(res.packageId))
          ?? wizardPackages.find((x) => x.packageCode === 'REG_3' && x.photoQuota === 3)
          ?? wizardPackages.find((x) => x.photoQuota === 3)
        if (gp) { setPackageId(gp.id); setPhotos((prev) => prev.slice(0, 3)) }
        toast('Golden Ticket valid — paket 3 foto gratis terkunci.')
      } else {
        setGoldenValid(false)
        setGoldenMsg(res.message || (res.status === 'USED' ? 'tiket sudah dipakai' : res.status === 'EXPIRED' ? 'tiket sudah hangus' : 'Kode Golden Ticket tidak ditemukan.'))
      }
    } catch (e) {
      setGoldenValid(false)
      setGoldenMsg(e instanceof Error ? e.message : 'Gagal memeriksa Golden Ticket.')
    } finally { setGoldenChecking(false) }
  }
  /** Tambah satu kupon ke daftar terpasang; kode sama tidak boleh dobel
   *  dan kupon yang alokasinya Rp0 (tagihan sudah tertutup) ditolak. */
  const tryAppendCoupon = (next: AppliedCoupon, raw: number): boolean => {
    if (appliedCoupons.some((a) => a.code === next.code)) {
      setEventCouponError(`Kode kupon ${next.code} sudah terpasang. Satu kode hanya boleh dipakai sekali.`)
      return false
    }
    if (raw <= 0) {
      setEventCouponError('Kupon tidak berlaku untuk paket ini.')
      return false
    }
    const trial = resolveStackedDiscount(pkg?.price ?? 0, promoDiscount, [...couponRaws, raw],
      promoIsPackage ? 'PACKAGE_PROMO' : 'PROMO')
    if (trial.allocations[trial.allocations.length - 1] <= 0) {
      setEventCouponError('Tagihan sudah Rp0 — kupon tambahan tidak memberi potongan lagi.')
      return false
    }
    setAppliedCoupons((prev) => prev.some((a) => a.code === next.code) ? prev : [...prev, next])
    setEventCouponError('')
    return true
  }

  const onClaim = () => {
    setClaiming(true)
    try {
      const result = claimCoupon(couponQuery)
      if (result.ok && result.coupon) {
        const raw = couponDiscount(result.coupon, pkg)
        if (tryAppendCoupon({
          code: result.coupon.couponCode.toUpperCase(), couponId: result.coupon.id,
          source: 'LEGACY', legacyCoupon: result.coupon,
        }, raw)) {
          setCouponQuery('')
          toast('Kupon terpasang — bisa tambah kode lain lagi.')
        }
      } else toast(result.message, 'error')
    } finally { setClaiming(false) }
  }

  /** Validasi + pasang satu kupon event (tanpa mengunci dulu); klaim
   *  dilakukan saat submit. Mode GAS memvalidasi ke server. */
  const addEventCouponCode = async (codeRaw: string): Promise<boolean> => {
    const code = codeRaw.trim().toUpperCase()
    if (!code) { setEventCouponError('Masukkan kode kupon event.'); return false }
    if (appliedCoupons.some((a) => a.code === code)) {
      setEventCouponError(`Kode kupon ${code} sudah terpasang. Satu kode hanya boleh dipakai sekali.`)
      return false
    }
    if (gasEnabled && event) {
      const res = await gasValidateCoupon(code, catalogPkgId)
      if (!res.ok) { setEventCouponError(res.message); return false }
      const isFull = (pkg?.price ?? 0) > 0 && res.discount >= (pkg?.price ?? 0)
      const synthetic: EventCoupon = {
        id: res.couponId ?? `gas-${code}`,
        eventId: event.id,
        kind: isFull ? 'Kupon gratis penuh' : 'Kupon potongan',
        code,
        discountType: isFull ? 'full' : 'fixed',
        discountValue: isFull ? 0 : res.discount,
        appliesToPackageIds: [],
        limit: 0,
        usedCount: 0,
        status: 'ACTIVE',
      }
      return tryAppendCoupon({ code, couponId: synthetic.id, source: 'EVENT', eventCoupon: synthetic }, res.discount)
    }
    const found = (state.eventCoupons ?? []).find((c) => c.code.trim().toUpperCase() === code)
    const pending = found ? state.registrations.filter((r) => r.status === 'PENDING_VERIFY'
      && (r.coupons ?? []).some((e) => e.couponId === found.id && e.status === 'LOCKED')).length : 0
    const err = eventCouponClaimError(found, catalogPkgId, Date.now(), pending)
    if (err || !found) { setEventCouponError(err ?? 'Kupon tidak ditemukan.'); return false }
    const raw = eventCouponDiscount(found, pkg ? { id: catalogPkgId, price: pkg.price } : undefined)
    return tryAppendCoupon({ code, couponId: found.id, source: 'EVENT', eventCoupon: found }, raw)
  }

  const onCheckEventCoupon = async () => {
    if (await addEventCouponCode(eventCouponCode)) {
      setEventCouponCode('')
      toast('Kupon terpasang — bisa tambah kode lain lagi.')
    }
  }

  addEventCouponCodeRef.current = addEventCouponCode

  /** M18: hapus draft tersimpan (dipakai setelah sukses terkirim, tombol
   *  "Hapus draft", dan "Daftar Lagi"). */
  const clearDraft = () => {
    clearWizardDraft()
    setHasDraft(false)
    setDraftPhotoNames([])
  }

  /** Kuota foto = maksimal: submit di bawah kuota minta konfirmasi dulu
   *  supaya peserta sadar fotonya belum penuh. */
  const submit = () => {
    if (submitted || submittingRef.current) return
    for (let s = 0; s < STEPS.length; s++) if (!validate(s)) { setStep(s); return }
    if (belowPhotoQuotaMessage(photos.length, pkg.photoQuota)) { setConfirmBelowQuota(true); return }
    void doSubmit()
  }

  const doSubmit = async () => {
    // M7: cegah double-submit — guard `submitted` + ref `submittingRef`
    // yang berlaku seketika. `setSubmitting(true)` saja tidak cukup:
    // React membatch sehingga `disabled={submitting}` baru berlaku setelah
    // re-render, dan dua klik cepat sebelumnya sama-sama lolos.
    if (submitted || submittingRef.current) return
    submittingRef.current = true
    setSubmitting(true)
    if (!attemptIdRef.current) attemptIdRef.current = uid('reg')
    setSubmitProgress({ stage: 'photo', index: 0, total: photos.length, uploadedPhotoIds: [], proofUploaded: false })
    try {
      for (let s = 0; s < STEPS.length; s++) if (!validate(s)) { setStep(s); return }
      // C6/C7: validasi sudah lolos di atas SEBELUM foto diunggah; klaim
      // kupon event saat submit (bila ada yang sudah divalidasi).
      // Klaim SEMUA kupon event terpasang (kupon ditumpuk di atas promo,
      // tidak ada yang dibuang karena kalah promo).
      const claimedEventCouponIds: string[] = []
      if (!goldenValid) {
        for (const a of appliedCoupons.filter((x) => x.source === 'EVENT')) {
          // eslint-disable-next-line no-await-in-loop
          const claimed = await claimEventCoupon(a.code, catalogPkgId)
          if (!claimed.ok) {
            setEventCouponError(claimed.message)
            toast(claimed.message, 'error')
            return
          }
          claimedEventCouponIds.push(claimed.coupon?.id ?? a.couponId ?? '')
        }
      }
      const regPhotos: RegistrationPhoto[] = photos.map((p, i) => ({
        id: uid('photo'), photoIndex: i + 1, rawPhotoUrl: p.dataUrl, isShortlisted: false,
      }))
      // C6: sukses HANYA bila server menjawab ok — submitRegistrationAsync
      // menunggu unggah foto + submitRegistration; pesan server dipakai
      // apa adanya. couponId hanya dikirim bila memberi diskon.
      const res = await submitRegistrationAsync({
        id: attemptIdRef.current, eventId: event.id,
        childFullName: displayChildName, birthDate: manualAge ? '' : birthDate,
        ageDisplay: manualAge ? (manualAgeResult?.ageDisplay ?? '') : (age?.ageDisplay ?? ''),
        category: manualAge ? (manualAgeResult?.category ?? 'BABY') : (age?.category ?? 'BABY'),
        categorySource: manualAge ? 'MANUAL' : 'DOB',
        ...(manualAge ? { ageYears: Number(ageYears), ageMonths: Number(ageMonths) } : {}),
        entryType: goldenValid ? 'GOLDEN' : 'REGULAR',
        participantLabel: goldenValid ? 'FREE' : undefined,
        paymentStatus: goldenValid ? 'FREE' : 'PENDING',
        goldenTicketCode: goldenValid ? goldenCode.trim().toUpperCase() : undefined,
        expectedPackagePromoPrice: !goldenValid && promoIsPackage && pkgPromo ? pkgPromo.effectivePrice : undefined,
        domicile: domicile.trim(), instagramHandle: `@${normalizeHandle(handle)}`,
        whatsappNumber: whatsapp.trim(), packageId,
        couponId: goldenValid ? undefined : appliedCoupons.find((a) => a.source === 'LEGACY')?.couponId,
        eventCouponId: claimedEventCouponIds[0] ?? null,
        eventCouponIds: claimedEventCouponIds,
        coupons: goldenValid ? [] : appliedCoupons.map((a, i) => ({
          couponId: a.source === 'EVENT' ? (claimedEventCouponIds[appliedCoupons.filter((x) => x.source === 'EVENT').indexOf(a)] ?? a.couponId) : a.couponId,
          code: a.code, discountAmount: stacked.allocations[i] ?? 0,
          status: 'LOCKED', source: a.source,
        })),
        couponCodes: goldenValid ? [] : appliedCoupons.map((a) => a.code),
        couponDiscountAmount: goldenValid ? 0 : couponDiscountTotal,
        specialOfferId: !goldenValid && !promoIsPackage && promoDiscount > 0 ? offer?.id : undefined,
        specialOfferTitle: !goldenValid && !promoIsPackage && promoDiscount > 0 ? offer?.title : undefined,
        promoDiscountAmount: goldenValid ? 0 : promoDiscount,
        packagePromoPrice: !goldenValid && promoIsPackage && pkgPromo ? pkgPromo.effectivePrice : null,
        packagePromoDiscountAmount: !goldenValid && promoIsPackage ? packagePromoDiscount : 0,
        discountSource,
        originalAmount: goldenValid ? 0 : pkg.price, discountAmount: goldenValid ? 0 : discount, finalAmount,
        paymentMethod: selectedMethod?.methodType,
        paymentMethodId: selectedMethod?.id,
        paymentMethodLabel: selectedMethod?.label,
        paymentProofUrl: goldenValid ? undefined : (proofUrl || undefined),
        intakeSource: 'SELF_SERVICE', status: 'PENDING_VERIFY', isPostedToIg: false,
        isTwin: isTwin || undefined,
        twinName: isTwin ? twinName.trim() : undefined,
        createdAt: new Date().toISOString(), photos: regPhotos,
      }, goldenValid ? [] : appliedCoupons.filter((a) => a.source === 'EVENT').map((a) => a.code), (progress) => setSubmitProgress(progress))
      if (!res.ok) {
        if (res.code === 'SPECIAL_OFFER_UNAVAILABLE' || res.code === 'PACKAGE_PROMO_UNAVAILABLE') {
          if (res.code === 'PACKAGE_PROMO_UNAVAILABLE') void gasRefresh()
          // Promo berakhir/habis/berubah harga: jangan diam-diam lanjut
          // harga normal — minta persetujuan pendaftar dulu.
          setPromoGone(res.message)
          return
        }
        // Klaim kupon dilepas store bila submit gagal (M6); di sini
        // cukup tampilkan pesan server dan reset kupon legacy.
        // Kode kupon yang sudah diketik tidak dihapus — peserta bisa
        // memperbaiki penyebab gagal lalu kirim lagi tanpa mengetik ulang.
        toast(res.message, 'error')
        return
      }
      clearDraft()
      attemptIdRef.current = ''
      setSubmitProgress(null)
      // Langsung buka Cek Status pendaftaran ini (penanda lokal WA yang
      // baru dipakai) — peserta tidak perlu mengetik nomor lagi.
      saveLastRegistration({ whatsapp: whatsapp.trim(), eventId: event.id, at: new Date().toISOString() })
      setSubmitted(true)
      track('daftar_submit_sukses')
      toast('Pendaftaran terkirim! Simpan ringkasan ini, lalu cek statusmu.')
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  const resetForm = () => {
    // Daftar Lagi / Hapus draft: SEMUA pilihan kembali kosong —
    // paket belum dipilih, Golden/kupon kosong, metode bayar kosong,
    // promo kembali menyala bawaan, progres/attempt bersih. Draft
    // lama tidak memulihkan pilihan sebelumnya.
    clearDraft()
    attemptIdRef.current = ''
    setSubmitProgress(null)
    setSubmitted(false); setStep(0); setChildName(''); setIsTwin(false); setTwinName(''); setBirthDate(''); setManualAge(false); setAgeYears(''); setAgeMonths(''); setDomicile(''); setHandle('')
    setWhatsapp(''); setPhotos([]); setProofUrl(''); setAppliedCoupons([]); setDraftCouponCodes([]); draftCouponsTriedRef.current = false; setCouponQuery(''); setEventCouponCode(''); setEventCouponError(''); setAgreed(false)
    setPackageId(0); setGoldenCode(''); setGoldenValid(false); setGoldenMsg(''); setGoldenChecking(false)
    setPromoOn(true); setPromoGone(''); setPromoDropped(new Set()); setPaymentMethodId(0)
    setErrors({}); setConfirmBelowQuota(false); setDetailPkg(null)
  }

  if (submitted) {
    return (
      <div className="mx-auto max-w-xl p-3 pt-4">
        <Card className="text-center p-5 sm:p-8">
          <div className="rounded-2xl mx-auto flex h-16 w-16 items-center justify-center bg-brand-700 text-white sm:h-20 sm:w-16"><CheckCircle2 size={30} /></div>
          <h2 className="mt-4 font-display text-xl font-bold text-slate-900 sm:mt-5 sm:text-2xl">Pendaftaran Berhasil Dikirim</h2>
          <p className="mt-2 break-words text-sm leading-relaxed text-slate-600 sm:text-base">Terima kasih, {displayChildName}. {goldenValid ? 'Golden Ticket FREE — tanpa nomor peserta, label FREE. Tunggu verifikasi admin.' : 'Tunggu verifikasi admin; nomor peserta akan diterbitkan setelah disetujui'}{isTwin ? ' — satu nomor peserta untuk pasangan kembar ini' : ''}. E-Sertifikat peserta bisa diunduh di halaman Cek Status setelah foto diposting panitia.</p>
          <div className="mt-4 space-y-2 rounded-2xl bg-slate-50 p-4 text-left text-sm leading-relaxed sm:mt-6 sm:p-5 sm:text-base">
            <p className="flex justify-between gap-3"><span className="shrink-0 text-slate-500">Nama</span><span className="break-words text-right font-semibold">{displayChildName}</span></p>
            <p className="flex justify-between"><span className="text-slate-500">Event</span><span className="font-semibold">Event Ke-{event.eventNumber}</span></p>
            <p className="flex justify-between gap-3"><span className="shrink-0 text-slate-500">Paket</span><span className="break-words text-right font-semibold">{pkg.packageName}</span></p>
            <p className="flex justify-between gap-3"><span className="shrink-0 text-slate-500">Pembayaran</span><span className="break-words text-right font-semibold">{selectedMethod ? selectedMethod.label : 'Belum diatur — panitia akan menghubungi via WhatsApp'}</span></p>
            <p className="flex justify-between gap-3"><span className="shrink-0 text-slate-500">WhatsApp</span><span className="break-words text-right font-semibold">{whatsapp.trim()}</span></p>
            <p className="flex justify-between"><span className="text-slate-500">Total</span><span className="font-semibold text-brand-600">{rupiah(finalAmount)}</span></p>
            <p className="text-xs leading-relaxed text-slate-500">Periksa nomor WhatsApp di atas — nomor itulah yang dipakai untuk membuka detail di Cek Status{goldenValid ? ' (peserta FREE cukup WhatsApp)' : manualAge ? ' bersama usia tahun/bulan yang kamu isi' : ' bersama tanggal lahir anak'}.</p>
          </div>
          <div className="mt-4 flex flex-col gap-2 sm:mt-6 sm:flex-row sm:justify-center">
            <Link to="/public/status" className="btn-primary text-center">Cek Status Pendaftaran</Link>
            <Button variant="ghost" onClick={resetForm}>Daftar Lagi</Button>
          </div>
        </Card>
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col">
      <div className="shrink-0 border-b border-[var(--line)] bg-white px-3.5 pb-2.5 pt-2.5 sm:px-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-50 text-brand-600"><Sparkles size={14} /></span>
            <div>
              <p className="text-[11px] font-semibold text-brand-600">{`Event Ke-${event.eventNumber} · Tema ${event.theme}`}</p>
              <h1 className="font-display text-base font-bold leading-tight text-slate-900 sm:text-lg">Daftar Photo Contest</h1>
            </div>
          </div>
          <span className="flex shrink-0 items-center gap-1.5">
            {hasDraft && (
              <button
                type="button"
                onClick={() => { resetForm(); toast('Draft pendaftaran dihapus.') }}
                className="app-press rounded-lg px-2 py-1 text-[10px] font-bold text-rose-600 ring-1 ring-rose-200 transition hover:bg-rose-50"
              >
                Hapus draft
              </button>
            )}
            <Badge tone={eventStatusTone(event)}>{isRegistrationOpen(event) ? 'Dibuka' : publicEventStatusLabel(event)}</Badge>
          </span>
        </div>
        <div className="mt-2.5 flex items-center">
          {stepLabels.map((label, i) => (
            <div key={label} className="flex flex-1 items-center last:flex-none">
              <button onClick={() => { if (i < step) { setErrors({}); setStep(i) } }} aria-current={i === step ? 'step' : undefined} className="flex flex-col items-center gap-0.5" disabled={i > step}>
                <span className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold transition-all duration-300 ${i === step ? 'scale-110 bg-brand-700 text-white ring-4 ring-brand-100' : i < step ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-500'}`}>
                  {i < step ? <Check size={13} /> : i + 1}
                </span>
                <span className={`whitespace-nowrap text-[9px] font-semibold transition-colors duration-300 ${i === step ? 'text-brand-700' : 'text-slate-500'}`}>{label}</span>
              </button>
              {i < STEPS.length - 1 && <div className={`mx-1 mb-2 h-0.5 flex-1 transition-colors duration-500 ${i < step ? 'bg-brand-500' : 'bg-slate-200'}`} />}
            </div>
          ))}
        </div>
      </div>

      {/* Ruang bawah konten (24px): kartu terakhir tidak lagi menempel
          persis di footer aksi — di posisi scroll mentok pun ada jarak
          yang jelas antara isi terakhir dan bar "Paket · % / Lanjut". */}
      {(!online || (gasEnabled && gasStatus === 'error')) && (
        <div role="alert" className="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-2 px-2.5 pt-2 sm:px-6">
          <p className="min-w-0 flex-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">
            <strong>{online ? 'Koneksi ke server bermasalah.' : 'Anda sedang offline.'}</strong>{' '}
            Isian dan foto yang sudah dipilih tetap tersimpan di halaman ini — jangan tutup halaman, lalu coba lagi.
          </p>
          <Button size="sm" variant="ghost" onClick={() => void gasRefresh()}>Coba lagi</Button>
        </div>
      )}
      <div className="fit-scroll mx-auto min-h-0 w-full max-w-3xl flex-1 overflow-y-auto px-2.5 pb-6 pt-2 sm:px-6">
        <div key={step} className="animate-in h-full space-y-2.5">
          {step === 0 && (() => {
            // ADAPTASI PORT (W3): daftar tampil = wizardPackages (cermin
            // katalog lewat kode), bukan event.packages — §3.
            const visible = wizardPackages
            const offerPrices = new Map<number, number>()
            for (const p of visible) {
              if (promoDropped.has(p.id)) continue
              if (p.id === packageId && !promoOn) continue
              const o = event ? activeSpecialOfferFor(state.specialOffers, event.id, p.id) : undefined
              if (o && o.promoPrice < p.price) offerPrices.set(p.id, o.promoPrice)
            }
            const cheapestId = cheapestPackageId(visible, offerPrices)
            const mostChosenId = mostChosenPackageId(visible, state.registrations, event.id)
            const groups = groupPackages(visible)
            const renderCard = (p: EventPackage, gold?: boolean) => {
              const style = PACKAGE_STYLE[p.packageCode] ?? { icon: p.isFeatured ? Sparkles : p.includesTrophy ? Gift : Camera, color: gold ? 'bg-gold-100 text-gold-700 ring-1 ring-gold-200' : 'bg-brand-50 text-brand-600 ring-1 ring-brand-100' }
              // Ikon pilihan Owner (bila diatur) mengalahkan gaya bawaan per kode paket.
              const Icon = p.icon ? packageIconFor(p) : style.icon
              const active = packageId === p.id
              const cardPromoOff = promoDropped.has(p.id) || (active && !promoOn)
              const cardOffer = event && !cardPromoOff ? activeSpecialOfferFor(state.specialOffers, event.id, p.id) : undefined
              const badge = p.id === mostChosenId ? 'Paling dipilih' : p.id === cheapestId ? 'Paling hemat per foto' : undefined
              return (
                <div
                  key={p.id}
                  className={`group relative overflow-hidden rounded-2xl border-2 bg-white transition-colors duration-300 ${active
                    ? gold ? 'border-gold-400 shadow-[0_14px_34px_-18px_rgba(161,118,31,0.55)]' : 'border-brand-400 shadow-[0_14px_34px_-18px_rgba(94,20,46,0.45)]'
                    : 'border-[var(--line)] hover:border-brand-200'}`}
                >
                  {active && <span className={`animate-fade absolute inset-x-0 top-0 h-1 ${gold ? 'bg-gold-400' : 'bg-brand-700'}`} aria-hidden="true" />}
                  <button onClick={() => { if (!goldenValid) setPackageId(p.id) }} disabled={goldenValid && !active} aria-pressed={active} className="block w-full px-3 pb-2 pt-2.5 text-left sm:px-4 sm:pb-3 sm:pt-4">
                    <span className="flex items-start gap-2.5">
                      <span className={`rounded-xl flex h-11 w-11 shrink-0 items-center justify-center sm:h-12 sm:w-12 ${style.color}`}><Icon size={18} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-sm font-bold leading-snug text-slate-900 sm:text-[15px]">{p.packageName}</span>
                        <span className="mt-1 flex flex-wrap items-center gap-1.5">
                          {badge && <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${gold ? 'bg-gold-100 text-gold-800' : 'bg-brand-500 text-white'}`}>{badge}</span>}
                          {p.includesTrophy && packageTrophyText(p) && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-gold-50 px-2 py-0.5 text-[10px] font-bold text-gold-700 ring-1 ring-gold-200">
                              <Trophy size={11} /> {packageTrophyText(p)} termasuk
                            </span>
                          )}
                        </span>
                      </span>
                      <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-all duration-300 ${active ? (gold ? 'scale-110 border-gold-500 bg-gold-500 text-white' : 'scale-110 border-brand-500 bg-brand-500 text-white') : 'border-slate-200 bg-white text-transparent'}`}>
                        <Check size={13} strokeWidth={3.5} />
                      </span>
                    </span>
                    <span className="mt-2 flex flex-wrap items-end justify-between gap-x-3 gap-y-1 sm:mt-3.5">
                      <span>
                        {(() => { const pp = packagePromoOf(p); const ppLive = pp.promoLive && !promoDropped.has(p.id); const best = Math.min(ppLive ? pp.effectivePrice : p.price, cardOffer && cardOffer.promoPrice < p.price ? cardOffer.promoPrice : p.price); return best < p.price ? (
                          <>
                            <span className="block text-[11px] font-semibold text-slate-400 line-through decoration-gold-500 decoration-2">{rupiah(p.price)}</span>
                            <span className={`block font-display text-xl font-extrabold leading-none sm:text-[26px] ${gold ? 'text-gold-700' : 'text-brand-700'}`}>{rupiah(best)}</span>
                            <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-brand-800 px-2 py-0.5 text-[10px] font-extrabold text-gold-300"><Sparkles size={10} /> {ppLive && pp.effectivePrice <= best ? 'PROMO' : cardOffer?.title}</span>
                            {ppLive && pp.promoRemainingQuota != null && <span className="mt-1 block text-[10px] font-semibold text-slate-500">Sisa kuota promo {pp.promoRemainingQuota}</span>}
                          </>
                        ) : null })() ?? (
                          <span className={`block font-display text-xl font-extrabold leading-none sm:text-[26px] ${gold ? 'text-gold-700' : 'text-brand-700'}`}>{rupiah(p.price)}</span>
                        )}
                        {/* Per foto dari harga yang dibayar: harga promo
                            bila promo aktif untuk paket ini (sama seperti
                            kartu Beranda), bukan harga normal. */}
                        <span className="mt-0.5 block text-[10px] font-medium text-slate-500 sm:mt-1 sm:text-[11px]">≈ {rupiah(pricePerPhoto(p, Math.min(packagePromoOf(p).promoLive && !promoDropped.has(p.id) ? packagePromoOf(p).effectivePrice : p.price, cardOffer && cardOffer.promoPrice < p.price ? cardOffer.promoPrice : p.price)))} per foto</span>
                      </span>
                      <span className="flex items-center gap-1.5 pb-0.5" aria-label={`${p.photoQuota} foto`}>
                        <span className="flex items-center gap-[3px]">
                          {Array.from({ length: p.photoQuota }).map((_, i) => (
                            <span key={i} className={`h-1.5 w-1.5 rounded-full ${gold ? 'bg-gold-400' : 'bg-brand-300'}`} />
                          ))}
                        </span>
                        <span className="text-xs font-bold text-slate-700">{p.photoQuota} foto</span>
                      </span>
                    </span>
                  </button>
                  <div className={`flex items-center justify-between gap-2 border-t px-3 py-1.5 transition-colors duration-300 sm:px-4 sm:py-2 ${active ? (gold ? 'border-gold-100 bg-gold-50/60' : 'border-brand-100 bg-brand-50/60') : 'border-[var(--line)] bg-[var(--surface-alt)]/60'}`}>
                    <button
                      onClick={() => setDetailPkg(p)}
                      aria-label={`Lihat detail ${p.packageName}`}
                      className={`app-press inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-bold ${gold ? 'text-gold-700' : 'text-brand-700'}`}
                    >
                      Lihat detail paket <ChevronRight size={14} />
                    </button>
                    {active
                      ? <span className={`inline-flex items-center gap-1 text-xs font-bold ${gold ? 'text-gold-700' : 'text-brand-700'}`}><Check size={13} strokeWidth={3} /> Terpilih</span>
                      : <span className="whitespace-nowrap text-xs font-medium text-slate-500">Ketuk untuk memilih</span>}
                  </div>
                </div>
              )
            }
            return (
              <Card className="p-3 sm:p-5 [&_.mb-5]:mb-3">
                <SectionTitle title="Pilih Paket Pendaftaran" subtitle="1 pendaftar = 1 nomor peserta untuk semua foto · sepasang anak kembar = 1 entri, harga tetap 1 paket" />
                <div className="mb-3 rounded-2xl border border-gold-300 bg-gold-50/70 px-3.5 py-3">
                  <p className="flex items-center gap-1.5 text-xs font-extrabold text-brand-900"><Ticket size={14} /> Punya Golden Ticket?</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">Masukkan kode untuk paket 3 foto gratis (label FREE, tanpa nomor peserta, pembayaran dilewati). Ini berbeda dari kupon potongan di langkah Pembayaran — kupon hanya mengurangi total bayar paket reguler.</p>
                  <div className="mt-2 flex gap-2">
                    <Input className="flex-1" value={goldenCode} onChange={(e) => { setGoldenCode(e.target.value.toUpperCase()); setGoldenValid(false); setGoldenMsg(''); clearError('golden') }} placeholder="GT-XXXX-XXXX" aria-label="Kode Golden Ticket" />
                    <Button size="sm" variant="ghost" disabled={goldenChecking || !goldenCode.trim()} onClick={() => void checkGolden()}>{goldenChecking ? 'Mengecek…' : 'Cek Golden Ticket'}</Button>
                  </div>
                  {goldenValid && <p className="mt-2 flex items-center gap-1.5 text-[11px] font-bold text-emerald-700"><CheckCircle2 size={13} /> {goldenMsg} Paket 3 foto gratis terkunci — total Rp 0.</p>}
                  {!goldenValid && goldenMsg && <p className="mt-2 text-[11px] font-semibold text-rose-600" role="alert">{goldenMsg}</p>}
                  {errors.golden && <p className="mt-1 text-[11px] font-medium text-rose-600" role="alert">{errors.golden}</p>}
                </div>
                {packageId !== 0 && offer && pkg && promoDiscount > 0 && (
                  <div className="mb-3 rounded-2xl border border-gold-300 bg-brand-800 px-3.5 py-3 text-white">
                    <label className="flex cursor-pointer items-start gap-2.5">
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 shrink-0 accent-[#bd8a24]"
                        checked={promoOn}
                        onChange={(e) => setPromoOn(e.target.checked)}
                        aria-label={`Pakai promo ${offer.title}`}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5 text-xs font-extrabold">
                          <Sparkles size={13} className="text-gold-300" /> {offer.title}
                          <span className="rounded-full bg-gold-400 px-2 py-0.5 text-[10px] font-extrabold text-brand-900">Hemat {rupiah(promoDiscount)}</span>
                        </span>
                        <span className="mt-0.5 block break-words text-[11px] leading-relaxed text-brand-100">
                          {pkg.packageName}: <span className="line-through">{rupiah(pkg.price)}</span> → <strong className="text-gold-300">{rupiah(offer.promoPrice)}</strong>
                          {offer.claimLimit > 0 ? ` · sisa ${offer.remainingClaims ?? 0} klaim` : ''}. Kupon potongan bisa ditumpuk di atas harga promo ini di langkah Pembayaran.
                        </span>
                      </span>
                    </label>
                  </div>
                )}
                {packageId !== 0 && !promoOn && event && pkg && activeSpecialOfferFor(state.specialOffers, event.id, pkg.id) && (
                  <button type="button" onClick={() => setPromoOn(true)} className="app-press mb-3 w-full rounded-2xl border border-gold-300 bg-gold-50 px-3.5 py-2.5 text-left text-xs font-bold text-brand-800">
                    Promo {activeSpecialOfferFor(state.specialOffers, event.id, pkg.id)?.title} tersedia untuk paket ini — ketuk untuk memakai harga promo.
                  </button>
                )}
                <div className="space-y-4">
                  {groups.map((g) => (
                    <section key={g.label} aria-label={g.label}>
                      <div className="mb-2 flex items-baseline gap-2.5">
                        <h3 className={`font-display text-[13px] font-extrabold sm:text-sm ${g.gold ? 'text-gold-700' : 'text-slate-900'}`}>{g.label}</h3>
                        <span className={`h-px flex-1 ${g.gold ? 'bg-gold-200' : 'bg-[var(--line)]'}`} aria-hidden="true" />
                      </div>
                      {g.hint && <p className="-mt-1 mb-2.5 text-[11px] leading-snug text-slate-500 sm:text-xs">{g.hint}</p>}
                      <div className="grid gap-2 sm:grid-cols-2 sm:gap-3">
                        {g.items.map((p) => renderCard(p, g.gold))}
                      </div>
                    </section>
                  ))}
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-brand-50/70 px-2.5 py-2.5 text-center sm:px-3 sm:py-3">
                  {[
                    { icon: Check, label: 'Frame resmi otomatis' },
                    { icon: Check, label: 'E-sertifikat peserta' },
                    { icon: Gift, label: 'Kupon bisa dipakai' },
                  ].map((f) => (
                    <span key={f.label} className="flex flex-col items-center gap-1 text-[11px] font-semibold leading-tight text-brand-900">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-brand-600 ring-1 ring-brand-100"><f.icon size={12} /></span>
                      {f.label}
                    </span>
                  ))}
                </div>
                {packageId !== 0 && pkg ? (
                <p className="mt-2.5 break-words rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-[11px] leading-relaxed text-slate-600 sm:text-xs sm:leading-relaxed">
                  Paket terpilih: <strong className="text-slate-900">{pkg.packageName}</strong> — {goldenValid
                    ? <><strong className="text-emerald-700">GRATIS (Golden Ticket FREE)</strong> untuk 3 foto.</>
                    : <><strong className={pkg.includesTrophy ? 'text-gold-700' : 'text-brand-700'}>{rupiah(finalAmount)}</strong>{discount > 0 ? <> (normal <span className="line-through">{rupiah(pkg.price)}</span>{promoDiscount > 0 ? (promoIsPackage ? ' · PROMO paket' : ` · promo ${offer?.title}`) : ''}{couponDiscountTotal > 0 ? ` · kupon −${rupiah(couponDiscountTotal)}` : ''})</> : ''} untuk {pkg.photoQuota} foto.</>}
                </p>
                ) : (
                <p className="mt-2.5 break-words rounded-xl border border-dashed border-[var(--line)] bg-white px-3 py-2 text-[11px] font-semibold leading-relaxed text-slate-500 sm:text-xs">
                  Belum memilih paket — ketuk kartu paket di atas untuk memilih.
                </p>
                )}
                {errors.package && <p className="mt-1.5 text-[11px] font-medium text-rose-600" role="alert">{errors.package}</p>}
                {(() => {
                  const syarat = renderActiveText(event, 'syarat_singkat', { tema: event.theme, event: `Event Ke-${event.eventNumber}`, link: 'https://lakshatuah.web.id/' })
                  return syarat ? (
                    <div className="mt-2 rounded-xl border border-[var(--line)] bg-white px-3 py-2">
                      <p className="text-[11px] font-extrabold text-slate-800">Syarat singkat</p>
                      <p className="mt-0.5 whitespace-pre-line break-words text-[11px] leading-relaxed text-slate-600">{syarat}</p>
                    </div>
                  ) : null
                })()}
                <p className="mt-2 break-words rounded-xl bg-brand-50 px-3 py-2 text-[11px] leading-relaxed text-brand-900 sm:text-xs">
                  Anak kembar? Sepasang kembar cukup pilih satu paket di sini — nanti tandai opsi <strong>anak kembar</strong> di langkah Data {participantWord}. Tidak perlu daftar dua kali dan tidak dihitung per anak.
                </p>
              </Card>
            )
          })()}

          {step === 1 && (
            <Card className="p-3.5 [&_.mb-5]:mb-2.5">
              <SectionTitle title={`Data ${participantWord}`} subtitle={`Kategori dihitung otomatis dari usia · dibuka: ${activeCategoryText}`} />
              <div className="mb-2.5 flex items-center gap-2 rounded-lg bg-brand-50 px-2.5 py-2">
                <ShieldCheck size={16} className="shrink-0 text-brand-600" />
                <p className="min-w-0 flex-1 break-words text-[10px] leading-relaxed text-slate-600">Pastikan nama dan IG sesuai identitas {openEnabled ? 'peserta' : 'anak'}.</p>
              </div>
              <p className="mb-2.5 break-words px-0.5 text-[10px] leading-relaxed text-slate-500">
                Data {openEnabled ? 'peserta' : 'anak'} hanya dipakai untuk lomba ini (verifikasi, posting foto peserta, dan pengumuman) — nomor WhatsApp dan tanggal lahir lengkap tidak ditampilkan ke publik.{' '}
                <a href="#/public/privasi" target="_blank" rel="noreferrer" className="font-semibold text-brand-700 underline">Kebijakan Privasi</a>
              </p>
              <div className="mb-2.5 rounded-xl border border-gold-200 bg-gold-50/70 p-2.5">
                <label className="flex cursor-pointer items-start gap-2.5">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[#7c1d3e]"
                    checked={isTwin}
                    onChange={(e) => { setIsTwin(e.target.checked); clearError('twinName'); clearError('cooldown') }}
                    aria-label="Anak kembar — daftarkan sebagai satu"
                    aria-describedby="twin-help"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-xs font-bold text-slate-900">Anak kembar — daftarkan sebagai satu</span>
                    <span id="twin-help" className="mt-0.5 block break-words text-[11px] leading-relaxed text-slate-600">
                      Sepasang kembar boleh jadi satu entri: satu paket, satu nomor peserta, dan satu kuota foto untuk berdua. Harga tetap dihitung satu paket — bukan per anak. Keduanya boleh berfoto berdua dalam satu frame, dan tanggal lahir diisi sekali (sama untuk keduanya).
                    </span>
                  </span>
                </label>
              </div>
              {/* Struktur terkunci di semua lebar HP: Nama full, baris
                  Tanggal Lahir + Domisili, baris Instagram + WhatsApp.
                  grid-cols-2 eksplisit tanpa breakpoint; col-span-2 di
                  pembungkus div — className Input nempel ke <input> di
                  dalam label, bukan item grid, jadi Nama dulu hanya
                  setengah lebar dan semua baris sesudahnya bergeser. */}
              <div className="grid grid-cols-2 gap-2 [&>*]:min-w-0">
                <div className="col-span-2">
                  <Input label={isTwin ? `Nama ${participantWord} Kembar Pertama *` : `Nama Lengkap ${participantWord} *`} value={childName} onChange={(e) => { setChildName(e.target.value); clearError('childName') }} placeholder="Contoh: Cinta Aulia" error={errors.childName} />
                </div>
                {isTwin && (
                  <div className="col-span-2">
                    <Input label={`Nama ${participantWord} Kembar Kedua *`} value={twinName} onChange={(e) => { setTwinName(e.target.value); clearError('twinName') }} placeholder="Contoh: Cahaya Aulia" error={errors.twinName} />
                  </div>
                )}
                {!manualAge ? (
                  <div>
                    <BirthDateInput label="Tanggal Lahir *" value={birthDate} min={minBirth} max={maxBirth}
                      minError={`Usia terlalu tua untuk kategori yang dibuka di event ini (${activeCategoryText}).`}
                      maxError={enabledCategories.includes('BABY') ? 'Tanggal lahir tidak boleh di masa depan.' : `Usia terlalu muda untuk kategori yang dibuka di event ini (${activeCategoryText}).`}
                      onChange={(iso) => { setBirthDate(iso); clearError('birthDate') }} error={errors.birthDate} />
                    <button type="button" className="mt-1 text-[11px] font-semibold text-brand-700 underline"
                      onClick={() => { setManualAge(true); setBirthDate(''); clearError('birthDate') }}>
                      Tidak mau isi tanggal lahir?
                    </button>
                  </div>
                ) : (
                  <ManualAgeFields
                    ageYears={ageYears} ageMonths={ageMonths}
                    onAgeYears={(v) => { setAgeYears(v); clearError('birthDate') }}
                    onAgeMonths={(v) => { setAgeMonths(v); clearError('birthDate') }}
                    babyMaxMonths={event.babyMaxMonths} kidsMaxMonths={event.kidsMaxMonths}
                    enabledCategories={enabledCategories}
                    error={errors.birthDate}
                    onBackToBirthDate={() => { setManualAge(false); clearError('birthDate') }}
                  />
                )}
                <Input label="Domisili *" value={domicile} onChange={(e) => { setDomicile(e.target.value); clearError('domicile') }} placeholder="Contoh: Surabaya" error={errors.domicile} />
                <Input label="Instagram *" value={handle} onChange={(e) => { setHandle(e.target.value); clearError('handle') }} placeholder="@username" error={errors.handle} />
                <Input label="WhatsApp *" value={whatsapp} onChange={(e) => { setWhatsapp(e.target.value); clearError('whatsapp') }} placeholder="08xxxxxxxxxx" inputMode="numeric" error={errors.whatsapp} />
              </div>
              {!manualAge && age && (
                <div className={`mt-2.5 flex flex-wrap items-center gap-2 rounded-lg px-2.5 py-2 text-[11px] ${age.eligible ? 'bg-brand-50 text-brand-900' : 'bg-rose-50 text-rose-800'}`}>
                  <Badge tone={age.eligible ? 'purple' : 'red'}>{!enabledCategories.includes(age.category) ? <s>{categoryLabel(age.category)}</s> : categoryLabel(age.category)}</Badge>
                  <span>Usia: <strong>{age.ageDisplay}</strong></span>
                  {!age.eligible && <span className="chip bg-slate-200 text-slate-600">{registrationAgeError(age, enabledCategories)}</span>}
                  {isTwin && <span className="break-words">· Kembar — 1 entri, kategori sama untuk keduanya</span>}
                </div>
              )}
              {effectiveCooldown.blocked && (
                <div className="mt-2 flex gap-2 rounded-lg bg-rose-50 p-2.5 text-[11px] text-rose-800">
                  <AlertTriangle size={15} className="shrink-0" />
                  <span>{effectiveCooldown.message}</span>
                </div>
              )}
            </Card>
          )}

          {step === 2 && (
            <Card className="p-3.5 [&_.mb-5]:mb-2.5">
              <SectionTitle title="Unggah Foto" subtitle={`Maksimal ${pkg.photoQuota} foto · JPG/PNG/WEBP · maks 10 MB`} />
              {isTwin && (
                <p className="mb-2.5 break-words rounded-lg bg-gold-50 px-2.5 py-2 text-[11px] leading-relaxed text-gold-900 ring-1 ring-gold-200">
                  Untuk pasangan kembar, kuota foto tetap maksimal {pkg.photoQuota} foto untuk berdua (bukan dobel per anak) — keduanya boleh tampil berdua dalam satu frame di setiap foto.
                </p>
              )}
              <div className="mb-2.5 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${Math.min(100, (photos.length / pkg.photoQuota) * 100)}%` }} />
                </div>
                <span className="text-[11px] font-bold text-brand-600">{photos.length}/{pkg.photoQuota}</span>
              </div>
              <p className="mb-1.5 text-[10px] text-slate-500">Ketuk foto untuk pratinjau besar · urutan foto bisa digeser dengan panah</p>
              {draftPhotoNames.length > 0 && photos.length === 0 && (
                <p className="mb-2 break-words rounded-lg bg-amber-50 px-2.5 py-2 text-[11px] leading-relaxed text-amber-800 ring-1 ring-amber-200">
                  Draft sebelumnya memuat {draftPhotoNames.length} foto ({draftPhotoNames.slice(0, 3).join(', ')}{draftPhotoNames.length > 3 ? '…' : ''}), tapi foto tidak tersimpan di draft — pilih ulang foto di bawah.
                </p>
              )}
              <UploadPhotoGrid
                photos={photos.map((p) => ({ id: p.id, src: p.dataUrl, name: p.name }))}
                quota={pkg.photoQuota}
                onRemove={(i) => { setPhotos((prev) => prev.filter((_, idx) => idx !== i)); clearError('photos') }}
                onMove={(i, dir) => setPhotos((prev) => { const next = [...prev]; const [it] = next.splice(i, 1); if (it) next.splice(i + dir, 0, it); return next })}
                onAdd={() => photoInput.current?.click()}
              />
              <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={onPhotos} aria-label="Unggah foto peserta" />
              {errors.photos && <p className="mt-2 text-[11px] font-medium text-rose-600" role="alert">{errors.photos}</p>}
              <p className="mt-2.5 rounded-lg bg-rose-50 px-2.5 py-2 text-[11px] font-medium text-rose-600">Dilarang foto AI, stiker, kolase, atau filter berlebihan.</p>
            </Card>
          )}

          {step === 3 && (
            <div className="space-y-2.5">
              <Card className="p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-display text-sm font-bold text-slate-900">Konfirmasi & Pembayaran</p>
                    <p className="text-[10px] text-slate-500">Periksa detail sebelum mengirim</p>
                  </div>
                  <Badge tone="amber">Langkah terakhir</Badge>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-lg bg-slate-50 p-2.5 text-[11px]">
                  <p className="col-span-2 flex justify-between gap-2"><span className="shrink-0 text-slate-500">Nama</span><strong className="break-words text-right leading-snug">{displayChildName}</strong></p>
                  {isTwin && <p className="col-span-2 flex justify-between gap-2"><span className="shrink-0 text-slate-500">Mode</span><strong className="text-right leading-snug">Anak kembar — 1 entri · 1 nomor peserta</strong></p>}
                  <p className="flex justify-between gap-2"><span className="shrink-0 text-slate-500">Kategori</span><strong className="text-right">{manualAge ? (manualAgeResult ? `${categoryLabel(manualAgeResult.category)} · Usia: ${manualAgeResult.ageDisplay}` : '-') : (age ? categoryLabel(age.category) : '-')}</strong></p>
                  <p className="flex justify-between gap-2"><span className="shrink-0 text-slate-500">Harga normal</span><strong>{rupiah(pkg.price)}</strong></p>
                  {goldenValid && (
                    <p className="col-span-2 flex justify-between gap-2">
                      <span className="shrink-0 text-slate-500">Golden Ticket FREE</span>
                      <strong className="text-emerald-600">GRATIS</strong>
                    </p>
                  )}
                  {!goldenValid && promoDiscount > 0 && (
                    <p className="col-span-2 flex justify-between gap-2">
                      <span className="shrink-0 text-slate-500">{promoIsPackage ? 'Harga promo paket' : `Harga promo ${offer?.title ?? ''}`}</span>
                      <strong className="text-emerald-600">{rupiah(promoPrice)} (−{rupiah(promoDiscount)})</strong>
                    </p>
                  )}
                  {!goldenValid && appliedCoupons.map((a, i) => (
                    <p key={a.code} className="col-span-2 flex justify-between gap-2">
                      <span className="shrink-0 text-slate-500">Kupon {a.code}</span>
                      <strong className="text-emerald-600">−{rupiah(stacked.allocations[i] ?? 0)}</strong>
                    </p>
                  ))}
                  {!goldenValid && couponDiscountTotal > 0 && (
                    <p className="col-span-2 flex justify-between gap-2">
                      <span className="shrink-0 text-slate-500">Total potongan kupon</span>
                      <strong className="text-emerald-600">−{rupiah(couponDiscountTotal)}</strong>
                    </p>
                  )}
                  <p className="flex justify-between gap-2"><span className="shrink-0 text-slate-500">Total bayar</span><strong className="text-brand-600">{rupiah(finalAmount)}</strong></p>
                  <p className="col-span-2 flex justify-between gap-2"><span className="shrink-0 text-slate-500">Paket</span><strong className="break-words text-right leading-snug">{pkg.packageName} · {pkg.photoQuota} foto{isTwin ? ' · harga 1 paket untuk berdua' : ''}</strong></p>
                </div>
              </Card>

              {goldenValid ? (
                <Card className="p-3.5">
                  <p className="flex items-center gap-2 text-sm font-bold text-emerald-700"><Ticket size={16} /> Golden Ticket FREE — pembayaran dilewati</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-600">Paket 3 foto gratis, label FREE tanpa nomor peserta. Tidak perlu metode pembayaran atau bukti transfer.</p>
                </Card>
              ) : (<>
              <Card className="p-3.5">
                {/* Kupon legacy hanya mode lokal/demo; di mode GAS satu
                    kolom kupon event di bawah yang dipakai. Keduanya
                    menambah ke daftar kupon terpasang yang sama. */}
                {!gasEnabled && (
                  <div className="flex gap-2">
                    <Input className="flex-1" value={couponQuery} onChange={(e) => { setCouponQuery(e.target.value); clearError('coupon') }} placeholder="Kode kupon / @IG (opsional)" />
                    <Button size="sm" onClick={onClaim} disabled={claiming}><Ticket size={14} /> {claiming ? 'Cek...' : 'Pakai'}</Button>
                  </div>
                )}
                {couponNotice && <p className="mt-1.5 flex items-center gap-1.5 text-[10px] font-medium text-amber-700" role="alert"><AlertTriangle size={12} /> {couponNotice}</p>}
                <p className={`label mb-1 ${gasEnabled ? '' : 'mt-3'}`}>Kupon potongan (opsional)</p>
                <p className="mb-1.5 text-[11px] leading-relaxed text-slate-500">Tambah kode satu per satu sebelum memilih metode pembayaran — beberapa kupon bisa ditumpuk dan total potongannya dijumlah{promoDiscount > 0 ? <> di atas <strong>harga promo {rupiah(promoPrice)}</strong></> : ''}. Kupon mengurangi total paket reguler (tetap bernomor peserta); berbeda dari Golden Ticket FREE di langkah Paket. Kode yang sama tidak bisa dipakai dua kali.</p>
                <div className="flex gap-2">
                  <Input className="flex-1" value={eventCouponCode} onChange={(e) => { setEventCouponCode(e.target.value); setEventCouponError(''); clearError('eventCoupon') }} placeholder="Kode kupon potongan (opsional)" />
                  <Button size="sm" variant="ghost" onClick={onCheckEventCoupon}><Ticket size={14} /> Cek kupon</Button>
                </div>
                {appliedCoupons.length > 0 && (
                  <div className="mt-2 space-y-1.5">
                    {appliedCoupons.map((a, i) => (
                      <p key={a.code} className="flex items-center gap-2 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] text-emerald-700">
                        <CheckCircle2 size={13} /> <strong>{a.code}</strong>
                        <span>potongan {rupiah(stacked.allocations[i] ?? 0)}</span>
                        <button type="button" aria-label={`Lepas kupon ${a.code}`} onClick={() => setAppliedCoupons((prev) => prev.filter((x) => x.code !== a.code))} className="ml-auto text-emerald-500"><X size={12} /></button>
                      </p>
                    ))}
                    <p className="flex justify-between rounded-lg bg-emerald-100/70 px-2.5 py-1.5 text-[11px] font-bold text-emerald-800">
                      <span>Total potongan kupon ({appliedCoupons.length} kupon)</span>
                      <span>−{rupiah(couponDiscountTotal)}</span>
                    </p>
                  </div>
                )}
                {eventCouponError && <p className="mt-1.5 text-[10px] font-medium text-rose-600" role="alert">{eventCouponError}</p>}
                {promoDiscount > 0 && appliedCoupons.length > 0 && (
                  <p className="mt-2 rounded-lg bg-gold-50 px-2.5 py-2 text-[11px] leading-relaxed text-gold-900" role="note">
                    Harga promo <strong>{rupiah(promoPrice)}</strong> lalu potongan kupon <strong>−{rupiah(couponDiscountTotal)}</strong> — total bayar <strong>{rupiah(finalAmount)}</strong>. Promo dan kupon ditumpuk.
                  </p>
                )}
                {errors.eventCoupon && <p className="mt-1.5 text-[11px] font-medium text-rose-600" role="alert">{errors.eventCoupon}</p>}
              </Card>

              <Card className="p-3.5">
                <p className="label mb-1.5">Metode Pembayaran</p>
                {ownerMethods.length > 0 ? (
                  <>
                    <PaymentMethodPicker
                      methods={ownerMethods.map((m) => ({ id: String(m.id), kind: m.methodType, label: m.label, accountNumber: m.detail, accountName: m.accountName, qrisImageKey: m.qrisImageKey, sortOrder: m.sortOrder }))}
                      selectedId={String(selectedMethod?.id ?? '')}
                      onSelect={(id) => { setPaymentMethodId(Number(id)); clearError('paymentMethod') }}
                      amount={finalAmount}
                      amountLabel="Total bayar"
                      ariaLabel="Metode pembayaran panitia"
                    />
                    {errors.paymentMethod && <p className="mt-1.5 text-[11px] font-medium text-rose-600" role="alert">{errors.paymentMethod}</p>}
                  </>
                ) : (
                  <>
                    {/* Belum ada metode pembayaran yang diatur panitia: tampilkan
                        keadaan itu apa adanya — BUKAN pemilih bank/e-wallet
                        generik tanpa nomor tujuan yang nyata. */}
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] leading-relaxed text-amber-900" role="note">
                      <p className="font-bold">Metode pembayaran belum diatur panitia</p>
                      <p className="mt-0.5">Panitia belum menambahkan metode pembayaran (QRIS / transfer / e-wallet) untuk event ini, jadi belum ada nomor tujuan atau QRIS resmi yang bisa ditampilkan di sini. Pendaftaran tetap bisa dikirim — panitia akan menghubungimu lewat WhatsApp dengan instruksi pembayaran resmi. Jangan transfer ke nomor mana pun yang tidak dikonfirmasi panitia.</p>
                    </div>
                    {/* M4: instruksi placeholder "Transfer BCA 1234567890…"
                        tidak pernah ditampilkan — hanya pesan jujur bahwa
                        metode belum diatur + instruksi asli bila ada. */}
                    {showPaymentInfo && (
                      <div className="mt-2">
                        <p className="label mb-1">Instruksi pembayaran dari panitia</p>
                        <p className="whitespace-pre-line rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] leading-relaxed text-slate-700">{paymentInfoText}</p>
                      </div>
                    )}
                    {qrisUrl && (
                      <div className="mt-2 flex items-center gap-2.5 rounded-lg bg-slate-50 p-2">
                        <img src={qrisUrl} alt="QRIS" onError={handleImgError} className="h-14 w-14 rounded-lg border border-slate-200 bg-white object-contain" />
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] font-semibold text-slate-800">QRIS panitia</p>
                          <p className="text-[11px] leading-relaxed text-slate-500">Scan lalu simpan bukti transaksi untuk diunggah di bawah</p>
                        </div>
                        <Button size="sm" variant="ghost" onClick={() => setQrisOpen(true)}>Lihat</Button>
                      </div>
                    )}
                  </>
                )}
              </Card>

              <Card className="p-3.5">
                <p className="label mb-1.5">Bukti Pembayaran</p>
                <div className="flex items-center gap-2">
                  {needProof ? (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => proofInput.current?.click()}><UploadCloud size={14} /> {proofUrl ? 'Ganti Bukti' : 'Unggah Bukti Bayar'}</Button>
                      {proofUrl && <img src={proofUrl} alt="Bukti" onError={handleImgError} className="h-10 w-10 rounded-lg border border-slate-200 object-cover" />}
                    </>
                  ) : <p className="text-[10px] font-medium text-emerald-600">Tagihan tertutup kupon, bukti tidak diperlukan.</p>}
                </div>
                <input ref={proofInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={onProof} aria-label="Unggah bukti pembayaran" />
                {errors.proof && <p className="mt-1.5 text-[11px] font-medium text-rose-600" role="alert">{errors.proof}</p>}
              </Card>

              </>)}
              {(submitting || submitProgress) && (
                <div role="status" aria-live="polite" className="rounded-2xl border border-brand-100 bg-brand-50/70 px-3.5 py-3">
                  <p className="flex items-center gap-2 text-xs font-extrabold text-brand-900">
                    {submitting ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                    {submitProgress?.stage === 'done'
                      ? 'Pendaftaran terkirim.'
                      : submitProgress?.stage === 'submit'
                        ? 'Semua foto terkirim — mengirim pendaftaran…'
                        : submitProgress?.stage === 'proof'
                          ? (submitProgress.proofUploaded ? 'Bukti pembayaran terkirim.' : 'Mengunggah bukti pembayaran…')
                          : `Mengunggah foto ${Math.min((submitProgress?.index ?? 0) + (submitProgress && submitProgress.uploadedPhotoIds.filter(Boolean).length >= submitProgress.index ? 0 : 0), submitProgress?.total ?? photos.length)} dari ${submitProgress?.total ?? photos.length}…`}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {photos.map((_, i) => {
                      const done = !!submitProgress?.uploadedPhotoIds[i]
                      const current = submitting && submitProgress?.stage === 'photo' && submitProgress.index === i + 1 && !done
                      return (
                        <span key={i} className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${done ? 'bg-emerald-100 text-emerald-800' : current ? 'bg-brand-700 text-white' : 'bg-white text-slate-500 ring-1 ring-[var(--line)]'}`}>
                          Foto {i + 1}{done ? ' ✓' : current ? ' …' : ''}
                        </span>
                      )
                    })}
                    {needProof && (
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${submitProgress?.proofUploaded ? 'bg-emerald-100 text-emerald-800' : 'bg-white text-slate-500 ring-1 ring-[var(--line)]'}`}>
                        Bukti bayar{submitProgress?.proofUploaded ? ' ✓' : ''}
                      </span>
                    )}
                  </div>
                  {!submitting && submitProgress && submitProgress.stage !== 'done' && (
                    <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">Kirim belum selesai — foto bertanda ✓ sudah terkirim dan tidak akan diunggah ulang. Tekan Kirim lagi untuk melanjutkan.</p>
                  )}
                </div>
              )}
              <label className="flex items-start gap-2 px-1 text-[11px] leading-relaxed text-slate-600">
                <input type="checkbox" className="mt-0.5" checked={agreed} aria-invalid={!!errors.agreed} onChange={(e) => { setAgreed(e.target.checked); clearError('agreed') }} />
                <span>Saya memastikan data dan foto sudah benar serta merupakan karya sendiri/original, dan saya menyetujui{' '}
                  <a href="#/public/syarat" target="_blank" rel="noreferrer" className="font-semibold text-brand-700 underline">Syarat &amp; Ketentuan</a>
                  {' '}serta{' '}
                  <a href="#/public/privasi" target="_blank" rel="noreferrer" className="font-semibold text-brand-700 underline">Kebijakan Privasi</a>
                  {' '}(termasuk foto anak diposting ke Instagram @lakshaphotocontest).</span>
              </label>
              {errors.agreed && <p className="px-1 text-[11px] font-medium text-rose-600" role="alert">{errors.agreed}</p>}
            </div>
          )}
        </div>
      </div>

      <div className="relative z-10 shrink-0 px-2.5 pb-2.5 pt-1.5">
        <div className="mx-auto max-w-3xl rounded-2xl border border-[var(--line)] bg-white/95 p-1.5 shadow-[0_12px_30px_-20px_rgba(15,23,42,0.45)] backdrop-blur">
          {effectiveCooldown.blocked && step === STEPS.length - 1 && <p className="mb-1.5 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700" role="alert">{effectiveCooldown.message}</p>}
          <div className="flex items-center gap-2">
            <button onClick={back} disabled={step === 0} aria-label="Kembali" className="app-press flex h-11 w-12 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border border-[var(--line)] bg-white text-slate-600 transition hover:border-brand-300 hover:text-brand-700 disabled:opacity-40">
              <ArrowLeft size={15} /><span className="text-[9px] font-semibold">Kembali</span>
            </button>
            <div className="min-w-0 flex-1 text-center">
              <p className="break-words text-xs font-bold leading-snug text-slate-800">{stepLabels[step]} <span className="font-semibold text-brand-600">· {Math.round(((step + 1) / STEPS.length) * 100)}%</span></p>
              <div className="mx-auto mt-1 h-1.5 w-full max-w-[180px] overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-brand-700 transition-[width] duration-500 ease-out" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
              </div>
            </div>
            {step < STEPS.length - 1 ? (
              <button onClick={next} className="app-press flex h-11 min-w-[120px] shrink-0 items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 text-sm font-bold text-white shadow-[0_6px_16px_-8px_rgba(94,20,46,0.5)] transition hover:bg-brand-800">
                Lanjut <ArrowRight size={16} />
              </button>
            ) : (
              <button onClick={submit} disabled={effectiveCooldown.blocked || submitting} className="app-press flex h-11 min-w-[128px] shrink-0 items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 text-sm font-bold text-white shadow-[0_6px_16px_-8px_rgba(94,20,46,0.5)] transition hover:bg-brand-800 disabled:opacity-50">
                {submitting ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />} {submitting ? 'Mengirim...' : 'Kirim'}
              </button>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmBelowQuota}
        title="Foto belum penuh"
        message={belowPhotoQuotaMessage(photos.length, pkg.photoQuota) ?? ''}
        confirmLabel={`Ya, kirim ${photos.length} foto`}
        onConfirm={() => void doSubmit()}
        onClose={() => setConfirmBelowQuota(false)}
      />

      <Modal open={!!promoGone} onClose={() => setPromoGone('')} title="Promo sudah tidak tersedia">
        <p className="break-words text-sm leading-relaxed text-slate-600">{promoGone}</p>
        <p className="mt-2 break-words text-sm leading-relaxed text-slate-600">
          Pendaftaranmu belum terkirim dan harga tidak berubah diam-diam. Kamu bisa lanjut dengan harga normal <strong className="text-slate-900">{pkg ? rupiah(pkg.price) : ''}</strong> (potongan kupon bila ada tetap berlaku), atau periksa lagi pilihan paketmu.
        </p>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={() => setPromoGone('')}>Periksa lagi</Button>
          <Button onClick={() => {
            // Lepas promo paket ini (Special Offer + promo paket):
            // total, kartu, dan kirim berikutnya memakai harga normal
            // (kupon yang masih sah tetap berlaku) — tidak ditolak lagi.
            if (pkg) setPromoDropped((prev) => new Set(prev).add(pkg.id))
            setPromoOn(false)
            setPromoGone('')
            void gasRefresh()
            toast('Promo dilepas — total sekarang harga normal. Periksa total bayar sebelum mengirim lagi.', 'info')
          }}>
            Lanjut harga normal
          </Button>
        </div>
      </Modal>

      {/* Paket detail dibaca ulang dari state live; promo paket dihitung
          modal sendiri, promoPrice di sini hanya Special Offer. */}
      <PackageDetailModal
        igHandle={eventIg(event)}
        pkg={detailPkg ? event.packages.find((p) => p.id === detailPkg.id) ?? detailPkg : null}
        promoPrice={detailPkg && !(detailPkg.id === packageId && !promoOn) ? activeSpecialOfferFor(state.specialOffers, event.id, detailPkg.id)?.promoPrice : undefined}
        promoTitle={detailPkg && !(detailPkg.id === packageId && !promoOn) ? activeSpecialOfferFor(state.specialOffers, event.id, detailPkg.id)?.title : undefined}
        open={!!detailPkg}
        onClose={() => setDetailPkg(null)}
        giveawayActive={event.isGiveawayActive}
        prizes={mainPrizes(event.id, state.prizes)}
        enabledCategories={enabledCategories}
        paymentSummary={paymentSummary}
        selected={detailPkg?.id === packageId}
        onSelect={(p) => { setPackageId(p.id); setDetailPkg(null) }}
      />

      {/* QRIS metode Owner kini diperbesar dari PaymentMethodPicker;
          modal ini hanya untuk QRIS panitia cadangan (belum ada metode). */}
      <Modal open={qrisOpen} onClose={() => setQrisOpen(false)} title="QRIS Panitia">
        <div className="text-center">
          {qrisUrl && <img src={qrisUrl} alt="QRIS panitia" onError={handleImgError} className="mx-auto max-h-80 rounded-xl border border-slate-200" />}
          <p className="mt-3 whitespace-pre-line text-xs text-slate-600">{showPaymentInfo ? paymentInfoText : 'Belum ada instruksi pembayaran dari panitia — hubungi panitia lewat WhatsApp untuk detail pembayaran.'}</p>
          <Button className="mt-4 w-full" onClick={() => setQrisOpen(false)}>Tutup</Button>
        </div>
      </Modal>
    </div>
  )
}
