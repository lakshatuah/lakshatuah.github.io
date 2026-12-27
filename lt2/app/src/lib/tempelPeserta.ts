/** Parser Tempel data peserta (2026-12-27): membaca chat DM/WA peserta
 *  menjadi draf Daftar Manual. Murni (tanpa DOM/server) supaya bisa
 *  dites unit dan kontrak hasilnya sama dengan APK.
 *
 *  Aturan keras desain matang:
 *  - tidak menebak: tidak ketemu = Kosong, ambigu = Perlu dicek;
 *  - nama hanya baris nama — baris Usia/Domisili/IG tidak masuk nama;
 *  - usia desimal (1,5 tahun) Perlu dicek, tidak dibulatkan diam-diam;
 *  - paket hanya dari daftar paket server yang dikirim pemanggil;
 *  - teks asli tidak pernah dikirim/disimpan server oleh parser ini. */
import { normalizeWa, validateWaNumber } from './utils'

export type TempelFieldStatus = 'terbaca' | 'perlu-dicek' | 'kosong'

export interface TempelField<T> {
  value: T | null
  status: TempelFieldStatus
  /** Penjelasan singkat untuk admin bila perlu dicek/kosong. */
  note?: string
}

const kosong = <T>(note?: string): TempelField<T> => ({ value: null, status: 'kosong', note })
const terbaca = <T>(value: T): TempelField<T> => ({ value, status: 'terbaca' })
const perluDicek = <T>(value: T | null, note: string): TempelField<T> =>
  ({ value, status: 'perlu-dicek', note })

export interface TempelPackageOption {
  id: number
  packageName: string
  photoQuota: number
  groupLabel?: string
  packageCode?: string
}

export interface TempelParseResult {
  name: TempelField<string>
  twinName: TempelField<string>
  isTwin: boolean
  /** Usia manual tahun+bulan (bulan 0–11) bila terbaca. */
  ageYears: TempelField<number>
  ageMonths: TempelField<number>
  /** Tanggal lahir yyyy-mm-dd bila terbaca. */
  birthDate: TempelField<string>
  domicile: TempelField<string>
  instagram: TempelField<string>
  whatsapp: TempelField<string>
  packageId: TempelField<number>
  couponCodes: TempelField<string[]>
  goldenCode: TempelField<string>
  /** Petunjuk status bayar dari teks (keputusan akhir tetap admin). */
  paymentHint: 'PAID' | 'UNPAID' | null
  /** Label kolom yang perlu dicek, untuk ringkasan sebelum simpan. */
  perluDicekLabels: string[]
}

type FieldKey = 'name' | 'twinName' | 'age' | 'birthDate' | 'domicile'
  | 'instagram' | 'whatsapp' | 'package' | 'coupon' | 'golden'

/** Label Indonesia yang dikenali per kolom (urutan: paling spesifik dulu). */
const LABELS: { key: FieldKey; labels: string[] }[] = [
  { key: 'twinName', labels: ['nama kembar kedua', 'nama anak kedua', 'nama anak 2', 'anak kedua', 'anak 2', 'kembar kedua', 'nama kembar'] },
  { key: 'name', labels: ['nama lengkap anak', 'nama lengkap', 'nama peserta', 'nama anak 1', 'nama anak', 'anak 1', 'ananda', 'nama', 'anak'] },
  { key: 'birthDate', labels: ['tanggal lahir', 'tgl lahir', 'tanggal', 'ttl', 'lahir', 'dob'] },
  { key: 'age', labels: ['usia anak', 'umur anak', 'usia', 'umur'] },
  { key: 'domicile', labels: ['domisili', 'kabupaten', 'kota/kabupaten', 'kota', 'alamat', 'tinggal di', 'asal'] },
  { key: 'instagram', labels: ['username ig', 'akun ig', 'instagram', 'ig'] },
  { key: 'whatsapp', labels: ['nomor whatsapp', 'no whatsapp', 'nomor wa', 'no wa', 'whatsapp', 'nomor hp', 'no hp', 'telepon', 'kontak', 'wa', 'hp'] },
  { key: 'package', labels: ['pilihan paket', 'ambil paket', 'paket'] },
  { key: 'coupon', labels: ['kode kupon', 'kode voucher', 'kupon', 'voucher', 'kode promo'] },
  { key: 'golden', labels: ['kode golden ticket', 'golden ticket', 'golden'] },
]

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

interface LabelHit { key: FieldKey; value: string; lineIndex: number }

/** Satu baris → label + nilai, atau null. Pemisah: :, =, -, atau spasi
 *  (spasi hanya bila label multi-kata / nilai jelas, supaya kalimat
 *  bebas "anakku Alyssa" tidak tertangkap label "anak"). */
const matchLabelLine = (line: string): { key: FieldKey; value: string } | null => {
  const clean = line.replace(/^[\s\-•*📌📛👶🎂📍📲✅>]+/u, '').trim()
  if (!clean) return null
  for (const { key, labels } of LABELS) {
    for (const label of labels) {
      const re = new RegExp(`^${escapeRe(label)}\\s*(?:[:=\\-]\\s*(.*)|\\s+(.+))$`, 'i')
      const m = clean.match(re)
      if (!m) continue
      const sepValue = m[1]
      const spaceValue = m[2]
      if (sepValue !== undefined) return { key, value: sepValue.trim() }
      // Tanpa pemisah: hanya label ≥2 kata atau label pendek yang
      // nilainya berpola jelas (angka/@/kode) yang diterima.
      if (label.includes(' ') || label.includes('/')) return { key, value: (spaceValue ?? '').trim() }
      if (key === 'age' && /^\d/.test(spaceValue ?? '')) return { key, value: (spaceValue ?? '').trim() }
      if (key === 'instagram' && /^@?[a-z0-9._]+$/i.test((spaceValue ?? '').trim())) {
        return { key, value: (spaceValue ?? '').trim() }
      }
      if ((key === 'whatsapp') && /^[+\d]/.test(spaceValue ?? '')) return { key, value: (spaceValue ?? '').trim() }
      return null
    }
  }
  return null
}

/** Nilai label yang kosong di barisnya boleh ada di baris berikutnya,
 *  asal baris berikutnya bukan label lain. */
const collectLabelValues = (lines: string[]): LabelHit[] => {
  const hits: LabelHit[] = []
  lines.forEach((line, i) => {
    const hit = matchLabelLine(line)
    if (!hit) return
    let value = hit.value
    if (!value) {
      const next = (lines[i + 1] ?? '').trim()
      if (next && !matchLabelLine(next)) value = next
    }
    hits.push({ key: hit.key, value, lineIndex: i })
  })
  return hits
}

/** Ambil nilai satu kolom: dua nilai berbeda = Perlu dicek. */
const pickValue = (hits: LabelHit[], key: FieldKey): { value: string; conflict: boolean } => {
  const values = [...new Set(hits.filter((h) => h.key === key && h.value).map((h) => h.value.trim()))]
  if (!values.length) return { value: '', conflict: false }
  return { value: values[0], conflict: values.length > 1 }
}

const cleanName = (raw: string): string => raw
  .replace(/\s+/g, ' ')
  .replace(/^[:\-=\s]+/, '')
  .trim()

/** Usia teks → tahun+bulan. Desimal = ambigu (Perlu dicek, nilai calon
 *  1,5 tahun → 1 tahun 6 bulan ditampilkan untuk dicek admin). */
export const parseAgeText = (raw: string): {
  years: number; months: number; status: TempelFieldStatus; note?: string
} | null => {
  const text = raw.trim().toLowerCase()
  if (!text) return null
  const decimal = text.match(/(\d+)[.,](\d+)\s*(tahun|thn|th)\b/)
  if (decimal) {
    const totalMonths = Math.round((Number(decimal[1]) + Number(`0.${decimal[2]}`)) * 12)
    return {
      years: Math.floor(totalMonths / 12), months: totalMonths % 12,
      status: 'perlu-dicek',
      note: `Usia "${raw.trim()}" ambigu — calon ${Math.floor(totalMonths / 12)} tahun ${totalMonths % 12} bulan, pastikan ke peserta.`,
    }
  }
  const ym = text.match(/(\d+)\s*(?:tahun|thn|th)\s*(?:(\d+)\s*(?:bulan|bln|bl))?/)
  if (ym) {
    const years = Number(ym[1])
    const months = ym[2] ? Number(ym[2]) : 0
    if (months > 11) {
      const total = years * 12 + months
      return {
        years: Math.floor(total / 12), months: total % 12, status: 'perlu-dicek',
        note: `Usia "${raw.trim()}" bulan lebih dari 11 — calon ${Math.floor(total / 12)} tahun ${total % 12} bulan.`,
      }
    }
    return { years, months, status: 'terbaca' }
  }
  const onlyMonths = text.match(/(\d+)\s*(?:bulan|bln|bl)\b/)
  if (onlyMonths) {
    const total = Number(onlyMonths[1])
    return { years: Math.floor(total / 12), months: total % 12, status: 'terbaca' }
  }
  const bare = text.match(/^(\d+)$/)
  if (bare) {
    return {
      years: Number(bare[1]), months: 0, status: 'perlu-dicek',
      note: `Usia "${raw.trim()}" tanpa satuan — dianggap tahun, pastikan.`,
    }
  }
  return null
}

const MONTHS_ID: Record<string, number> = {
  januari: 1, februari: 2, maret: 3, april: 4, mei: 5, juni: 6,
  juli: 7, agustus: 8, september: 9, oktober: 10, november: 11, desember: 12,
  jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, agu: 8, ags: 8, sep: 9, okt: 10, nov: 11, des: 12,
}

const pad2 = (n: number): string => String(n).padStart(2, '0')

/** Tanggal lahir teks → yyyy-mm-dd. Menerima dd/mm/yyyy, dd-mm-yyyy,
 *  dd.mm.yyyy, "12 Maret 2024", dan yyyy-mm-dd. Tidak menebak urutan
 *  bulan/tanggal gaya Amerika. */
export const parseBirthDateText = (raw: string): string | null => {
  const text = raw.trim()
  const iso = text.match(/(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (iso) {
    const [, y, m, d] = iso
    return validDate(Number(y), Number(m), Number(d))
  }
  const named = text.toLowerCase().match(/(\d{1,2})\s+([a-z]+)\s+(\d{4})/)
  if (named && MONTHS_ID[named[2]]) {
    return validDate(Number(named[3]), MONTHS_ID[named[2]], Number(named[1]))
  }
  const numeric = text.match(/(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})/)
  if (numeric) {
    let year = Number(numeric[3])
    if (year < 100) year += year <= 30 ? 2000 : 1900
    return validDate(year, Number(numeric[2]), Number(numeric[1]))
  }
  return null
}

const validDate = (y: number, m: number, d: number): string | null => {
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null
  return `${y}-${pad2(m)}-${pad2(d)}`
}

export const cleanInstagram = (raw: string): string => {
  const text = raw.trim()
  const url = text.match(/instagram\.com\/([a-z0-9._]+)/i)
  if (url) return url[1].replace(/\/$/, '')
  const at = text.match(/@([a-z0-9._]{1,30})/i)
  if (at) return at[1]
  const bare = text.replace(/^@/, '').trim()
  return /^[a-z0-9._]{1,30}$/i.test(bare) ? bare : ''
}

/** WA teks → tampil 08… (format formulir), kosong bila tidak masuk akal. */
export const cleanWhatsapp = (raw: string): { display: string; valid: boolean } => {
  const candidate = (raw.match(/\+?[\d][\d\s\-().]{7,}\d/) ?? [''])[0]
  if (!candidate) return { display: '', valid: false }
  const normalized = normalizeWa(candidate)
  const valid = validateWaNumber(candidate).ok
  const display = normalized.startsWith('62') ? `0${normalized.slice(2)}` : candidate.replace(/[\s\-().]/g, '')
  return { display, valid }
}

const GOLDEN_RE = /\bGT-[A-Z0-9]{4}-[A-Z0-9]{4}\b/i

/** Paket dari teks: nama paket persis > jumlah foto unik > kelompok
 *  unik (mis. Anti Zonk). Beberapa calon = Perlu dicek tanpa pilihan. */
const matchPackage = (
  raw: string, packages: TempelPackageOption[],
): TempelField<number> => {
  const text = raw.trim().toLowerCase()
  if (!text || !packages.length) return kosong('Paket belum terbaca — pilih paket.')
  const byName = packages.filter((p) => text.includes(p.packageName.trim().toLowerCase()))
  if (byName.length === 1) return terbaca(byName[0].id)
  if (byName.length > 1) {
    return perluDicek<number>(null, `Beberapa paket cocok (${byName.map((p) => p.packageName).join(', ')}) — pilih satu.`)
  }
  const quotaMatch = text.match(/(\d+)\s*(?:foto|photo)/)
  const groupText = /anti\s*zonk/.test(text) ? 'anti zonk' : ''
  let candidates = packages
  if (groupText) {
    const inGroup = packages.filter((p) =>
      `${p.groupLabel ?? ''} ${p.packageName}`.toLowerCase().includes('anti zonk'))
    if (inGroup.length) candidates = inGroup
  }
  if (quotaMatch) {
    const quota = Number(quotaMatch[1])
    const byQuota = candidates.filter((p) => p.photoQuota === quota)
    if (byQuota.length === 1) return terbaca(byQuota[0].id)
    if (byQuota.length > 1) {
      return perluDicek<number>(null, `Ada ${byQuota.length} paket ${quota} foto (${byQuota.map((p) => p.packageName).join(', ')}) — pilih paket yang benar.`)
    }
    return perluDicek<number>(null, `Paket ${quota} foto tidak ada di event ini — pilih paket dari daftar.`)
  }
  if (groupText && candidates.length === 1) return terbaca(candidates[0].id)
  if (groupText && candidates.length > 1) {
    return perluDicek<number>(null, `Ada ${candidates.length} paket Anti Zonk — pilih jumlah fotonya.`)
  }
  return perluDicek<number>(null, `Paket "${raw.trim()}" tidak cocok dengan daftar paket event — pilih paket.`)
}

/** Kode kupon dari teks berlabel kupon/voucher: boleh bertumpuk,
 *  dipisah koma/+/spasi. Kode divalidasi server saat dipasang. */
const parseCouponCodes = (raw: string): string[] => {
  if (!raw.trim()) return []
  return [...new Set(raw.toUpperCase().split(/[,+;\n]|\s+dan\s+/i)
    .map((c) => c.trim().replace(/^[:\-=\s]+|[:\-=\s]+$/g, ''))
    .filter((c) => c.length >= 3 && !GOLDEN_RE.test(c)))]
}

export function parseTempelPeserta(
  text: string,
  packages: TempelPackageOption[] = [],
  officialIg = 'lakshaphotocontest',
): TempelParseResult {
  const lines = String(text ?? '').split(/\r?\n/)
  const hits = collectLabelValues(lines)
  const whole = String(text ?? '')
  const labelsPerlu: string[] = []
  const mark = (label: string, status: TempelFieldStatus): void => {
    if (status === 'perlu-dicek') labelsPerlu.push(label)
  }

  // --- Nama (+ kembar). Baris label lain tidak pernah masuk nama:
  // nilai nama hanya dari baris label nama itu sendiri.
  const namePick = pickValue(hits, 'name')
  let name: TempelField<string> = kosong('Nama belum terbaca — isi nama anak.')
  if (namePick.value) {
    const cleaned = cleanName(namePick.value)
    // Nama yang masih mengandung label lain = tempelan multi-baris
    // yang menyatu; potong di label pertama dan tandai perlu dicek.
    const labelInside = cleaned.match(/\b(usia|umur|domisili|instagram|ig|wa|whatsapp|paket)\s*[:=]/i)
    if (labelInside && labelInside.index !== undefined && labelInside.index > 0) {
      name = perluDicek(cleanName(cleaned.slice(0, labelInside.index)),
        'Nama terpotong dari baris data lain — periksa nama lengkapnya.')
    } else if (namePick.conflict) {
      name = perluDicek(cleaned, 'Ada dua nama berbeda di teks — periksa nama yang benar.')
    } else {
      name = terbaca(cleaned)
    }
  }
  const twinPick = pickValue(hits, 'twinName')
  const mentionsTwin = /\bkembar\b/i.test(whole)
  let twinName: TempelField<string> = kosong()
  if (twinPick.value) {
    const cleaned = cleanName(twinPick.value)
    // "Nama Kembar: A & B" / "A dan B" — nama pertama jadi nama utama
    // bila nama utama kosong, sisanya nama kembar.
    const parts = cleaned.split(/\s*(?:&|\+|\bdan\b)\s*/i).map(cleanName).filter(Boolean)
    if (parts.length >= 2 && !name.value) {
      name = terbaca(parts[0])
      twinName = terbaca(parts.slice(1).join(' '))
    } else {
      twinName = twinPick.conflict
        ? perluDicek(cleaned, 'Ada dua nama kembar berbeda di teks — periksa.')
        : terbaca(cleaned)
    }
  } else if (mentionsTwin && name.value) {
    twinName = perluDicek<string>(null, 'Teks menyebut kembar tetapi nama kedua belum terbaca — isi nama kembar kedua.')
  }
  const isTwin = !!twinName.value || mentionsTwin
  mark('Nama', name.status)
  if (isTwin) mark('Nama kembar', twinName.status)

  // --- Usia / tanggal lahir
  const agePick = pickValue(hits, 'age')
  const birthPick = pickValue(hits, 'birthDate')
  let ageYears: TempelField<number> = kosong()
  let ageMonths: TempelField<number> = kosong()
  let birthDate: TempelField<string> = kosong()
  const parsedAge = agePick.value ? parseAgeText(agePick.value) : null
  if (parsedAge) {
    const status = agePick.conflict ? 'perlu-dicek' : parsedAge.status
    const note = agePick.conflict ? 'Ada dua usia berbeda di teks — periksa usia yang benar.' : parsedAge.note
    ageYears = { value: parsedAge.years, status, note }
    ageMonths = { value: parsedAge.months, status, note }
  } else if (agePick.value) {
    ageYears = perluDicek<number>(null, `Usia "${agePick.value}" tidak terbaca — isi tahun dan bulan manual.`)
    ageMonths = perluDicek<number>(null, ageYears.note ?? '')
  }
  if (birthPick.value) {
    const parsed = parseBirthDateText(birthPick.value)
    if (parsed) {
      birthDate = birthPick.conflict
        ? perluDicek(parsed, 'Ada dua tanggal lahir berbeda di teks — periksa.')
        : terbaca(parsed)
    } else {
      birthDate = perluDicek<string>(null, `Tanggal lahir "${birthPick.value}" tidak terbaca — isi dd/mm/yyyy.`)
    }
  }
  // Tanpa label: pola usia jelas di kalimat bebas tetap diambil,
  // tetapi ditandai perlu dicek (bukan tebakan diam-diam).
  if (!parsedAge && !birthDate.value) {
    const freeAge = whole.match(/\b(?:umur|usia)\s*(?:nya\s*)?(\d+\s*(?:tahun|thn|th)(?:\s*\d+\s*(?:bulan|bln|bl))?|\d+\s*(?:bulan|bln|bl)|\d+[.,]\d+\s*(?:tahun|thn|th))/i)
      ?? whole.match(/\b(\d+)\s*(bulan|bln)\b/i)
    if (freeAge) {
      const parsed = parseAgeText(freeAge[1] + (freeAge[2] ? ` ${freeAge[2]}` : ''))
      if (parsed) {
        ageYears = perluDicek(parsed.years, 'Usia diambil dari kalimat bebas — periksa.')
        ageMonths = perluDicek(parsed.months, 'Usia diambil dari kalimat bebas — periksa.')
      }
    }
  }
  if (ageYears.status === 'kosong' && birthDate.status === 'kosong') {
    ageYears = kosong('Usia/tanggal lahir belum terbaca — wajib diisi.')
    ageMonths = kosong(ageYears.note)
  }
  mark('Usia', ageYears.status === 'kosong' && birthDate.value ? 'terbaca' : ageYears.status)
  mark('Tanggal lahir', birthDate.status)

  // --- Domisili: apa adanya, tidak dipecah kota/provinsi.
  const domPick = pickValue(hits, 'domicile')
  let domicile: TempelField<string> = kosong('Domisili belum terbaca — wajib diisi.')
  if (domPick.value) {
    domicile = domPick.conflict
      ? perluDicek(domPick.value.trim(), 'Ada dua domisili berbeda di teks — periksa.')
      : terbaca(domPick.value.trim())
  }
  mark('Domisili', domicile.status)

  // --- Instagram: label dulu, lalu @username / tautan di teks.
  // Username panitia sendiri tidak pernah diambil.
  const igPick = pickValue(hits, 'instagram')
  let instagram: TempelField<string> = kosong('IG belum terbaca — boleh kosong.')
  const igCandidates = [...new Set([
    ...(igPick.value ? [cleanInstagram(igPick.value)] : []),
    ...[...whole.matchAll(/(?:instagram\.com\/|@)([a-z0-9._]{1,30})/gi)].map((m) => m[1]),
  ].filter((u) => u && u.toLowerCase() !== officialIg.toLowerCase()))]
  if (igCandidates.length === 1) {
    instagram = igPick.value && cleanInstagram(igPick.value) === igCandidates[0]
      ? terbaca(igCandidates[0])
      : perluDicek(igCandidates[0], 'IG diambil dari teks tanpa label — periksa username-nya.')
  } else if (igCandidates.length > 1) {
    instagram = perluDicek(igCandidates[0],
      `Ada beberapa username IG (${igCandidates.map((u) => `@${u}`).join(', ')}) — pilih yang benar.`)
  }
  mark('Instagram', instagram.status)

  // --- WhatsApp: label dulu, lalu pola nomor di teks.
  const waPick = pickValue(hits, 'whatsapp')
  let whatsapp: TempelField<string> = kosong('WA belum terbaca — boleh kosong.')
  const waFromLabel = waPick.value ? cleanWhatsapp(waPick.value) : { display: '', valid: false }
  if (waFromLabel.display) {
    whatsapp = waFromLabel.valid && !waPick.conflict
      ? terbaca(waFromLabel.display)
      : perluDicek(waFromLabel.display, waPick.conflict
        ? 'Ada dua nomor WA berbeda di teks — periksa.'
        : 'Nomor WA kurang/tidak masuk akal — periksa digitnya.')
  } else {
    const freeWa = whole.match(/(?:\+62|62|08)[\d\s\-().]{8,}\d/)
    if (freeWa) {
      const cleaned = cleanWhatsapp(freeWa[0])
      if (cleaned.display) {
        whatsapp = perluDicek(cleaned.display, 'WA diambil dari teks tanpa label — periksa nomornya.')
      }
    } else if (waPick.value) {
      whatsapp = perluDicek<string>(null, `Nomor WA "${waPick.value}" tidak terbaca — isi manual atau kosongkan.`)
    }
  }
  mark('WhatsApp', whatsapp.status)

  // --- Paket: label dulu, lalu pola "N foto"/Anti Zonk di teks.
  const pkgPick = pickValue(hits, 'package')
  let packageId: TempelField<number>
  if (pkgPick.value) {
    packageId = matchPackage(pkgPick.value, packages)
    if (pkgPick.conflict && packageId.status === 'terbaca') {
      packageId = perluDicek(packageId.value, 'Ada dua paket disebut di teks — periksa paket yang dibayar.')
    }
  } else {
    const freePkg = whole.match(/\b(?:paket|ambil)\s+([^\n,.;]+)/i)
      ?? whole.match(/\b(\d+\s*foto(?:\s*anti\s*zonk)?|anti\s*zonk(?:\s*\d+\s*foto)?)\b/i)
    packageId = freePkg
      ? matchPackage(freePkg[1], packages)
      : kosong('Paket belum terbaca — wajib pilih paket.')
    if (freePkg && packageId.status === 'terbaca') {
      packageId = perluDicek(packageId.value, 'Paket diambil dari kalimat bebas — periksa paket yang dibayar.')
    }
  }
  mark('Paket', packageId.status)

  // --- Kupon bertumpuk + Golden
  const couponPick = pickValue(hits, 'coupon')
  const couponCodesList = parseCouponCodes(couponPick.value)
  const couponCodes: TempelField<string[]> = couponCodesList.length
    ? perluDicek(couponCodesList, 'Kupon dari teks — divalidasi server saat dipasang.')
    : kosong()
  const goldenInText = whole.match(GOLDEN_RE)
  const goldenPick = pickValue(hits, 'golden')
  const goldenCode: TempelField<string> = goldenInText
    ? terbaca(goldenInText[0].toUpperCase())
    : goldenPick.value
      ? perluDicek<string>(null, 'Teks menyebut Golden tanpa kode GT-XXXX-XXXX yang terbaca — minta kodenya atau daftar Reguler.')
      : kosong()
  mark('Golden Ticket', goldenCode.status)

  // --- Petunjuk bayar (bukan bukti; status akhir keputusan admin)
  const paymentHint: TempelParseResult['paymentHint'] =
    /\b(belum bayar|belum transfer|belum lunas)\b/i.test(whole) ? 'UNPAID'
      : /\b(sudah bayar|sudah transfer|sudah lunas|lunas|sdh bayar|sdh transfer)\b/i.test(whole) ? 'PAID'
        : null

  return {
    name, twinName, isTwin, ageYears, ageMonths, birthDate, domicile,
    instagram, whatsapp, packageId, couponCodes, goldenCode, paymentHint,
    perluDicekLabels: [...new Set(labelsPerlu)],
  }
}

// --- Peringatan duplikat peserta (event sama) ---------------------------

export interface DuplicateCandidate {
  id: string
  childFullName: string
  participantLabel: string
  category: string
  reasons: string[]
}

interface RegistrationLike {
  id: string
  eventId: number
  childFullName: string
  instagramHandle?: string
  whatsappNumber?: string
  domicile?: string
  status?: string
  category?: string
  participantNumber?: number
  participantLabel?: string
  entryType?: string
}

const normText = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, ' ')

/** Nama sangat mirip: sama persis, atau satu mengandung yang lain
 *  (nama panjang vs panggilan), atau jarak edit kecil. */
export const namesSimilar = (a: string, b: string): boolean => {
  const x = normText(a)
  const y = normText(b)
  if (!x || !y) return false
  if (x === y) return true
  if (x.length >= 5 && y.length >= 5 && (x.includes(y) || y.includes(x))) return true
  const firstX = x.split(' ')[0]
  const firstY = y.split(' ')[0]
  return firstX.length >= 4 && firstX === firstY && Math.abs(x.length - y.length) <= 12
    && (x.split(' ').length > 1 && y.split(' ').length > 1
      ? x.split(' ')[1] === y.split(' ')[1] || x.includes(firstY) && y.includes(firstX)
      : false)
}

/** Calon duplikat di event yang sama: WA sama, IG sama, atau nama
 *  mirip + domisili sama. Peringatan saja — admin yang memutuskan
 *  entri baru atau batal (kakak-adik WA sama tetap sah). */
export function findDuplicateCandidates(
  regs: RegistrationLike[],
  input: { eventId: number; name: string; instagram: string; whatsapp: string; domicile: string },
): DuplicateCandidate[] {
  const waNorm = input.whatsapp ? normalizeWa(input.whatsapp) : ''
  const igNorm = normText(input.instagram.replace(/^@/, ''))
  const out: DuplicateCandidate[] = []
  for (const r of regs) {
    if (Number(r.eventId) !== Number(input.eventId)) continue
    if (r.status === 'REJECTED') continue
    const reasons: string[] = []
    if (waNorm && r.whatsappNumber && normalizeWa(r.whatsappNumber) === waNorm) {
      reasons.push('WA sama')
    }
    if (igNorm && r.instagramHandle
      && normText(r.instagramHandle.replace(/^@/, '')) === igNorm) {
      reasons.push('IG sama')
    }
    const nameSim = namesSimilar(input.name, r.childFullName)
    if (nameSim && input.domicile && r.domicile
      && normText(input.domicile) === normText(r.domicile)) {
      reasons.push('nama mirip + domisili sama')
    } else if (nameSim && (reasons.length > 0)) {
      reasons.push('nama mirip')
    }
    if (!reasons.length) continue
    out.push({
      id: String(r.id),
      childFullName: r.childFullName,
      participantLabel: r.participantLabel
        || (r.entryType === 'GOLDEN' ? 'FREE'
          : r.participantNumber ? `#${String(r.participantNumber).padStart(3, '0')}` : ''),
      category: String(r.category ?? ''),
      reasons,
    })
  }
  return out.slice(0, 5)
}
