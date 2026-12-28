/** Lima fitur sinkron backend v91 (2026-12-26): Golden Ticket, promo
 *  paket, Pusat Teks, kategori manual, daftar manual Admin.
 *  Helper murni di sini supaya semua permukaan (publik/Admin/Owner,
 *  frame, caption, WA) memakai label & token yang sama persis. */
import type { Category, ContestEvent, EventPackage, Registration } from '../types'
import { categoryLabel, enabledCategoriesOf, eventIg, manualAgeDisplay, normalizeWa, padNumber, rupiah } from './utils'

export type EntryType = 'REGULAR' | 'GOLDEN'
export type CategorySource = 'DOB' | 'MANUAL' | 'STAFF'
export type PaymentStatus = 'PAID' | 'UNPAID' | 'FREE' | 'PENDING'

export const isGolden = (r: Pick<Registration, 'entryType' | 'participantLabel'>): boolean =>
  r.entryType === 'GOLDEN' || r.participantLabel === 'FREE'

/** Label peserta: Golden selalu FREE tanpa nomor; Reguler #001 sesudah
 *  bernomor, kosong sebelum. Tidak pernah mengarang nomor. */
export const participantLabelOf = (
  r: Pick<Registration, 'entryType' | 'participantLabel' | 'participantNumber'>,
): string => {
  if (isGolden(r)) return 'FREE'
  if (r.participantLabel && r.participantLabel !== 'FREE') return r.participantLabel
  return r.participantNumber ? `#${padNumber(r.participantNumber)}` : ''
}

/** Token nomor frame: FREE untuk Golden, #001 Reguler bernomor. */
export const frameNomorOf = (r: Registration): string => participantLabelOf(r)

/** Peserta usia manual: tanpa tanggal lahir, usia tahun+bulan diisi
 *  sendiri (categorySource MANUAL + ageYears/ageMonths dari server).
 *  Data lama kategori manual tidak punya ageYears/ageMonths dan tetap
 *  terbaca sebagai kategori pilihan sendiri. Cadangan: ageDisplay /
 *  frameCategoryText "Usia: …" tanpa tanggal lahir juga usia manual. */
export const hasManualAge = (
  r: Pick<Registration, 'categorySource' | 'birthDate' | 'ageDisplay' | 'ageYears' | 'ageMonths' | 'frameCategoryText'>,
): boolean => {
  if (Number.isInteger(r.ageYears) && Number.isInteger(r.ageMonths)) return true
  if (r.birthDate) return false
  if (/^usia\s*:/i.test((r.frameCategoryText ?? '').trim())) return true
  return r.categorySource === 'MANUAL' && !!r.ageDisplay
}

/** Teks usia frame peserta usia manual: "Usia: 1 tahun 3 bulan" /
 *  "Usia: 8 bulan" / "Usia: 5 tahun". */
export const manualAgeTextOf = (
  r: Pick<Registration, 'ageYears' | 'ageMonths' | 'ageDisplay' | 'frameCategoryText'>,
): string => {
  if (Number.isInteger(r.ageYears) && Number.isInteger(r.ageMonths)) {
    return `Usia: ${manualAgeDisplay(r.ageYears as number, r.ageMonths as number)}`
  }
  const fromFrame = (r.frameCategoryText ?? '').trim()
  if (/^usia\s*:/i.test(fromFrame)) return fromFrame.replace(/^usia\s*:\s*/i, 'Usia: ')
  const display = (r.ageDisplay ?? '').trim().replace(/^usia\s*:\s*/i, '')
  return display ? `Usia: ${display}` : ''
}

export const frameCategoryTextOf = (
  r: Pick<Registration, 'category' | 'categorySource' | 'frameCategoryText' | 'ageDisplay' | 'birthDate' | 'ageYears' | 'ageMonths'>,
): string => {
  if (hasManualAge(r)) return manualAgeTextOf(r)
  if (r.frameCategoryText) return r.frameCategoryText
  return `Kategori: ${categoryLabel(r.category)}`
}

/** Kategori pilihan sendiri (data lama manual/staf) atau tanpa usia:
 *  frame & caption menampilkan "Kategori: X", bukan usia kosong.
 *  Peserta usia manual BUKAN kategori manual — frame menampilkan
 *  "Usia: …" dan kategorinya kategori hasil hitungan biasa. */
export const isManualCategory = (
  r: Pick<Registration, 'categorySource' | 'birthDate' | 'ageDisplay' | 'ageYears' | 'ageMonths' | 'frameCategoryText'>,
): boolean => !hasManualAge(r)
  && (r.categorySource === 'MANUAL' || r.categorySource === 'STAFF' || (!r.birthDate && !r.ageDisplay))

export const categorySourceLabel = (
  s?: string,
  r?: Pick<Registration, 'categorySource' | 'birthDate' | 'ageDisplay' | 'ageYears' | 'ageMonths' | 'frameCategoryText'>,
): string =>
  s === 'MANUAL'
    ? (r && hasManualAge(r) ? 'Usia pilihan sendiri' : 'Kategori pilihan sendiri')
    : s === 'STAFF' ? 'Kategori ditetapkan Admin' : 'Kategori dari tanggal lahir'

export const paymentStatusLabel = (r: Pick<Registration, 'paymentStatus' | 'entryType' | 'participantLabel'>): string => {
  if (isGolden(r) || r.paymentStatus === 'FREE') return 'FREE · Gratis'
  if (r.paymentStatus === 'UNPAID') return 'Belum bayar'
  if (r.paymentStatus === 'PENDING') return 'Menunggu verifikasi'
  return 'Lunas'
}

// --- Promo paket -----------------------------------------------------------
export interface PackagePromoView {
  promoLive: boolean
  normalPrice: number
  effectivePrice: number
  promoPrice: number | null
  promoRemainingQuota: number | null
  promoStartsAt: string
  promoEndsAt: string
  promoQuota: number
}

/**
 * Satu-satunya pembaca promo paket untuk semua permukaan (kartu Beranda,
 * langkah Paket, Detail Paket, Daftar Manual, upgrade).
 *
 * Hitungan server (`promoLive` + `effectivePrice`) didahulukan. Bila
 * hitungan itu absen/basi di objek paket yang sampai ke klien (mis.
 * salinan cache lama atau baris yang hanya membawa field tersimpan
 * `promoPrice`/periode/kuota — screenshot HP 2026-12-26: Detail Paket
 * menampilkan harga normal padahal promo sedang hidup), status hidup
 * diturunkan dari field tersimpan dengan aturan yang sama seperti
 * server: promo aktif, harga promo di bawah harga normal, sekarang di
 * dalam [promoStartsAt, promoEndsAt), dan kuota (bila ada) belum habis.
 * Kuota habis terbaca dari `promoRemainingQuota` 0 atau
 * `promoClaimedCount` mencapai `promoQuota` — promo yang habis tidak
 * pernah dihidupkan lagi oleh penurunan ini.
 */
export const packagePromoOf = (pkg: EventPackage, now: Date = new Date()): PackagePromoView => {
  const normalPrice = pkg.normalPrice != null && pkg.normalPrice > 0 ? pkg.normalPrice : pkg.price
  const promoPrice = pkg.promoPrice != null && Number.isFinite(pkg.promoPrice) && pkg.promoPrice >= 0
    ? pkg.promoPrice
    : null
  const promoQuota = Math.max(0, Math.floor(pkg.promoQuota ?? 0))
  const claimed = Math.max(0, Math.floor(pkg.promoClaimedCount ?? 0))
  const promoRemainingQuota = pkg.promoRemainingQuota != null
    ? Math.max(0, Math.floor(pkg.promoRemainingQuota))
    : promoQuota > 0
      ? Math.max(0, promoQuota - claimed)
      : null
  const startsAt = pkg.promoStartsAt?.trim() ?? ''
  const endsAt = pkg.promoEndsAt?.trim() ?? ''
  const startsMs = startsAt ? Date.parse(startsAt) : Number.NaN
  const endsMs = endsAt ? Date.parse(endsAt) : Number.NaN
  const inPeriod = (Number.isNaN(startsMs) || now.getTime() >= startsMs)
    && (Number.isNaN(endsMs) || now.getTime() < endsMs)
  const quotaLeft = promoRemainingQuota == null || promoRemainingQuota > 0
  const serverEffective = pkg.effectivePrice != null && Number.isFinite(pkg.effectivePrice)
    && pkg.effectivePrice >= 0 && pkg.effectivePrice < normalPrice
    // effectivePrice 0 padahal promoPrice > 0 = field kosong yang terkonversi
    // jadi 0 di pemetaan, bukan promo gratis — pakai promoPrice.
    && !(pkg.effectivePrice === 0 && promoPrice != null && promoPrice > 0)
    ? pkg.effectivePrice
    : null
  // `promoLive: false` dari server yang konsisten (periode lewat, kuota
  // habis, promo dimatikan, harga promo tidak di bawah normal) selalu
  // membuat penurunan ini false juga; yang dihidupkan hanya objek basi
  // yang field tersimpannya sudah menunjukkan promo hidup.
  const promoLive = pkg.promoActive !== false && inPeriod && quotaLeft
    && ((promoPrice != null && promoPrice < normalPrice)
      || (pkg.promoLive === true && serverEffective != null))
  const effectivePrice = promoLive
    ? (serverEffective ?? promoPrice ?? normalPrice)
    : normalPrice
  return {
    promoLive,
    normalPrice,
    effectivePrice,
    promoPrice,
    promoRemainingQuota,
    promoStartsAt: startsAt,
    promoEndsAt: endsAt,
    promoQuota,
  }
}

/** Harga tampil paket sesudah promo paket (belum kupon/Special Offer). */
export const packageEffectivePrice = (pkg: EventPackage): number => packagePromoOf(pkg).effectivePrice

// --- Pusat Teks ------------------------------------------------------------
export const EVENT_TEXT_KEYS = [
  'caption_peserta', 'caption_pemenang', 'caption_promo',
  'wa_diterima', 'wa_pengingat_belum_bayar', 'wa_frame_posting',
  'wa_pemenang', 'wa_pengiriman_hadiah',
  'dm_rekrut', 'dm_kirim_golden', 'pengumuman', 'syarat_singkat', 'bagikan_link',
  'template_isian_peserta',
] as const
export type EventTextKey = (typeof EVENT_TEXT_KEYS)[number]

export const EVENT_TEXT_LABELS: Record<EventTextKey, string> = {
  caption_peserta: 'Caption IG peserta',
  caption_pemenang: 'Caption IG pemenang',
  caption_promo: 'Caption IG promo',
  wa_diterima: 'WA pendaftaran diterima',
  wa_pengingat_belum_bayar: 'WA pengingat belum bayar',
  wa_frame_posting: 'WA frame sudah diposting',
  wa_pemenang: 'WA ucapan pemenang',
  wa_pengiriman_hadiah: 'WA pengiriman hadiah',
  dm_rekrut: 'DM rekrut peserta',
  dm_kirim_golden: 'DM kirim Golden Ticket',
  pengumuman: 'Pengumuman',
  syarat_singkat: 'Syarat singkat',
  bagikan_link: 'Bagikan link',
  template_isian_peserta: 'Template isian peserta',
}

/** Kelompok Pusat Teks (kontrak webapp+APK 2026-12-28): daftar bawah
 *  hanya empat kelompok ini, satu kelompok terbuka. DM rekrut +
 *  template isian adalah kartu alat di atas, TIDAK diulang di daftar
 *  bawah (groupKey backend untuk keduanya: 'alat'). */
export const EVENT_TEXT_TOOL_KEYS = ['dm_rekrut', 'template_isian_peserta'] as const
export type EventTextToolKey = (typeof EVENT_TEXT_TOOL_KEYS)[number]
export const EVENT_TEXT_GROUPS = [
  { key: 'caption_ig', label: 'Caption IG', keys: ['caption_peserta', 'caption_pemenang', 'caption_promo'] },
  { key: 'whatsapp', label: 'WhatsApp', keys: ['wa_diterima', 'wa_pengingat_belum_bayar', 'wa_frame_posting', 'wa_pemenang', 'wa_pengiriman_hadiah'] },
  { key: 'dm', label: 'DM', keys: ['dm_kirim_golden'] },
  { key: 'lainnya', label: 'Lainnya', keys: ['pengumuman', 'syarat_singkat', 'bagikan_link'] },
] as const
export type EventTextGroupKey = (typeof EVENT_TEXT_GROUPS)[number]['key'] | 'alat'
export const eventTextGroupKeyOf = (key: EventTextKey): EventTextGroupKey =>
  (EVENT_TEXT_TOOL_KEYS as readonly string[]).includes(key)
    ? 'alat'
    : (EVENT_TEXT_GROUPS.find((g) => (g.keys as readonly string[]).includes(key))?.key ?? 'lainnya')

export const EVENT_TEXT_TOKENS = [
  '{nama}', '{nomor}', '{kategori}', '{tema}', '{event}', '{usia}', '{domisili}', '{ig}',
  '{kode}', '{paket}', '{jumlah}', '{predikat}', '{resi}', '{link}',
] as const

export interface TextTokenValues {
  nama?: string; nomor?: string; kategori?: string; tema?: string; event?: string
  usia?: string; domisili?: string; ig?: string; kode?: string; paket?: string
  jumlah?: string; predikat?: string; resi?: string; link?: string
}

/** Rapikan sisa token kosong dalam satu baris: spasi ganda, tanda
 *  baca yatim (", .", "()", "\"\"", "— —", "dan." di akhir, label
 *  "Domisili :" tanpa isi) dibuang bersih. Baris tanpa token kosong
 *  (mis. kolom isian "Nama:") tidak disentuh selain spasi ganda. */
const cleanRenderedLine = (line: string, hadEmpty: boolean, emptyAfterColon: boolean): string => {
  let out = line.replace(/[ \t]{2,}/g, ' ')
  if (!hadEmpty) return out.trimEnd()
  // Label tanpa isi sesudah titik dua = baris label yatim, buang.
  if (emptyAfterColon && /:\s*$/.test(out.trim())) {
    const label = out.trim().replace(/:\s*$/, '')
    if (label.split(/\s+/).filter(Boolean).length <= 4) return ''
  }
  for (let i = 0; i < 3; i++) {
    out = out
      .replace(/\(\s*\)|\[\s*\]|\{\s*\}/g, ' ')
      .replace(/"\s*"|'\s*'|\u201c\s*\u201d|\u2018\s*\u2019/g, ' ')
      .replace(/\s+([.,!?;:%\)\]])/g, '$1')
      .replace(/([\(\[])\s+/g, '$1')
      .replace(/([,;:])\s*([.!?])/g, '$2')
      .replace(/([.!?])\s*([,;:])/g, '$1')
      .replace(/([,;:])\s*([,;:])/g, '$2')
      .replace(/([\u2014\u2013\-|\u00b7\/])\s*([,;:])/g, '$2')
      .replace(/([\u2014\u2013\-|\u00b7\/])\s+([\u2014\u2013\-|\u00b7\/])/g, '$2')
      .replace(/[ \t]{2,}/g, ' ')
  }
  out = out.trim()
  out = out.replace(/^[,;:|\u00b7]+\s*/, '').replace(/\s*[,;|\u00b7]+$/, '')
  out = out.replace(/\s+[\u2014\u2013-]$/, '').replace(/^[\u2014\u2013-]\s+/, (m) => m)
  // Kata sambung/depan yatim di ujung karena token sesudahnya kosong.
  out = out.replace(/\s+(dan|atau|untuk|dengan|pada|dari|ke|di|oleh|sebagai|&)([.!?])?$/i, '$2')
  out = out.replace(/^(dan|atau|&)\s+/i, (m) => (line.trimStart().startsWith('{') ? '' : m))
  out = out.replace(/^[\u2014\u2013|\u00b7\/]+\s*/, '')
    .replace(/([,;:])\s*([.!?])/g, '$2')
    .replace(/\s+([.,!?;:])/g, '$1')
    .replace(/\s*[,;|\u00b7]+$/, '')
  if (/^[\s.,!?;:\u2014\u2013\-|\u00b7\/()\[\]"']+$/.test(out)) return ''
  return out
}

/** Ganti token; token kosong/tidak dikenal dibuang bersih (tidak
 *  pernah tampil mentah "{...}" di layar peserta) dan sisa spasi/
 *  tanda bacanya dirapikan. Baris yang jadi kosong ikut dibuang. */
export const renderEventText = (body: string, values: TextTokenValues): string => {
  const out: string[] = []
  for (const rawLine of String(body ?? '').split('\n')) {
    let hadEmpty = false
    let emptyAfterColon = false
    const replaced = rawLine.replace(/\{[^{}]*\}/g, (m, offset: number) => {
      const key = m.slice(1, -1).trim()
      const v = (values as Record<string, string | undefined>)[key]
      const text = v == null ? '' : String(v)
      if (!text.trim()) {
        hadEmpty = true
        if (/:\s*$/.test(rawLine.slice(0, offset))) emptyAfterColon = true
        return ''
      }
      return text
    })
    const cleaned = cleanRenderedLine(replaced, hadEmpty, emptyAfterColon)
    if (cleaned.trim() !== '') out.push(cleaned)
    else if (rawLine.trim() === '' && out.length > 0 && out[out.length - 1] !== '') out.push('')
  }
  return out.join('\n').trim()
}

/** Nilai token permukaan publik (pengumuman Beranda, syarat singkat
 *  Daftar, caption promo): event/tema/IG resmi/link/kategori yang
 *  dibuka selalu terisi; token peserta kosong dibuang bersih. */
export const publicTokenValues = (event?: ContestEvent): TextTokenValues => ({
  tema: event?.theme || '',
  event: event ? `Event Ke-${event.eventNumber}` : '',
  ig: eventIg(event),
  kategori: event ? enabledCategoriesOf(event).map(categoryLabel).join(' & ') : '',
  link: 'https://lakshatuah.web.id/',
})

/** Template isian peserta: SATU sumber server
 *  (event.texts.template_isian_peserta dari bootstrap, sama dengan
 *  yang dibaca Daftar Manual); bawaan ini hanya cadangan backend
 *  lama dan isinya persis bawaan server. */
export const TEMPLATE_ISIAN_DEFAULT = 'Halo kak, silakan isi data peserta {event} tema {tema} ya:\n\nNama:\nUsia:\nDomisili:\nIG:\nWA:\nPaket:\n\nLalu kirim foto anaknya ya kak. Terima kasih!'
export const templateIsianText = (event?: ContestEvent): string =>
  renderEventText(activeEventText(event, 'template_isian_peserta') || TEMPLATE_ISIAN_DEFAULT, publicTokenValues(event))

export const tokenValuesForRegistration = (
  reg: Registration,
  event: ContestEvent,
  extra: Partial<TextTokenValues> = {},
): TextTokenValues => ({
  nama: reg.childFullName,
  nomor: participantLabelOf(reg),
  kategori: categoryLabel(reg.category),
  tema: event.theme,
  event: `Event Ke-${event.eventNumber}`,
  usia: reg.ageDisplay || (hasManualAge(reg) ? manualAgeTextOf(reg).replace(/^Usia: /, '') : ''),
  domisili: reg.domicile || '',
  ig: reg.instagramHandle || '',
  paket: reg.packageName || event.packages.find((p) => p.id === reg.packageId)?.packageName || '',
  jumlah: reg.finalAmount != null ? rupiah(reg.finalAmount) : '',
  link: 'https://lakshatuah.web.id/',
  ...extra,
})

/** Teks aktif event (dari bootstrap eventDetails[].texts); kosong bila
 *  backend lama / belum ada — pemanggil memakai teks baku lama. */
export const activeEventText = (event: ContestEvent | undefined, key: EventTextKey): string =>
  (event?.texts?.[key] ?? '').trim()

export const renderActiveText = (
  event: ContestEvent | undefined,
  key: EventTextKey,
  values: TextTokenValues,
): string => {
  const body = activeEventText(event, key)
  return body ? renderEventText(body, values) : ''
}

/** Data contoh untuk preview Pusat Teks. */
export const sampleTokenValues = (event?: ContestEvent): TextTokenValues => ({
  nama: 'Ashila Contoh',
  nomor: '#001',
  kategori: 'Baby',
  tema: event?.theme || 'Candid',
  event: `Event Ke-${event?.eventNumber ?? 5}`,
  usia: '1,5 tahun',
  domisili: 'Temanggung',
  ig: '@contoh.ig',
  kode: 'GT-ABCD-2345',
  paket: 'Reguler 3 Foto',
  jumlah: rupiah(20000),
  predikat: 'Best of the Best',
  resi: 'RESI123456',
  link: 'https://lakshatuah.web.id/',
})

// --- Golden Ticket ---------------------------------------------------------
export interface GoldenTicket {
  id: string
  eventId: number
  code: string
  status: 'UNUSED' | 'USED' | 'EXPIRED' | string
  statusLabel: string
  expiresAt: string
  effectiveExpiresAt: string
  note: string
  createdBy: string
  createdAt: string
  usedByRegistrationId: string
  usedByName: string
  usedAt: string
}

/** Link claim peserta: membuka form daftar dengan kode terisi. */
export const goldenClaimLink = (code: string): string => {
  const base = typeof window !== 'undefined' && window.location?.origin
    ? `${window.location.origin}${window.location.pathname}`
    : 'https://lakshatuah.web.id/'
  return `${base}#/public/daftar?golden=${encodeURIComponent(code.trim().toUpperCase())}`
}

export const waLinkWithText = (whatsappNumber: string, text: string): string => {
  const num = normalizeWa(whatsappNumber || '')
  if (!num) return ''
  return `https://wa.me/${num}?text=${encodeURIComponent(text)}`
}

export const categoryOptionsLabel = (cats: Category[]): string => cats.map(categoryLabel).join(', ')
