import type { Category, ContestEvent, HomeConfig } from '../types';
import { adjustAgeText, categoryLabel, enabledCategoriesOf, monthsToYearsLabel } from './utils';

/** Langkah "Cara Ikut" baku — sama persis dengan yang tampil sebelum
 *  Owner bisa mengaturnya. */
export const DEFAULT_HOME_STEPS: { title: string; text: string }[] = [
  { title: 'Pilih paket & isi data anak', text: 'Tentukan paket foto, lalu lengkapi nama, tanggal lahir, domisili, dan akun Instagram.' },
  { title: 'Upload foto & bukti bayar', text: 'Kirim foto terbaik sesuai jumlah paket dan unggah bukti pembayaran (QRIS / transfer / e-wallet).' },
  { title: 'Verifikasi admin', text: 'Admin memeriksa data, foto, dan pembayaran. Setelah disetujui, anak mendapat 1 nomor peserta resmi.' },
  { title: 'Diposting, dinilai, diumumkan', text: 'Foto diposting di Instagram panitia, dinilai juri, dan pemenang diumumkan sesuai jadwal event.' },
]

export const DEFAULT_CATEGORY_NOTE =
  'Satu anak = satu nomor peserta. Khusus anak kembar, sepasang kembar boleh didaftar sebagai satu entri — satu paket, satu nomor peserta untuk berdua, dan boleh berfoto berdua dalam satu frame. Foto lama boleh dipakai selama belum pernah memenangkan gelar di event Laksha Tuah sebelumnya.'

/** Konfigurasi Beranda yang sudah dilengkapi nilai baku — Beranda membaca
 *  ini saja, jadi tampilan tanpa pengaturan Owner persis seperti semula. */
export interface ResolvedHomeConfig {
  heroTitle: string
  heroText: string | null
  ctaPrimaryLabel: string
  ctaSecondaryLabel: string
  showCountdown: boolean
  showStats: boolean
  showSchedule: boolean
  showSteps: boolean
  stepsTitle: string
  stepsSubtitle: string
  steps: { title: string; text: string }[]
  showCategories: boolean
  categoryNote: string
  showContact: boolean
  contactTitle: string
  contactText: string
  showSeries: boolean
  showFaq: boolean
}

/**
 * Migrasi teks Beranda lama yang tersimpan sebelum kategori Open ada.
 * Hanya teks baku lama / frasa kategori lama yang diubah; teks kustom
 * Owner lain tidak disentuh. Koordinator: terapkan fungsi yang sama di
 * Code.gs saat membaca/menyimpan home_config agar data tersimpan ikut
 * bermigrasi (lihat laporan kelompok B).
 */
export const LEGACY_HOME_HERO_TEXT = 'Lomba foto anak Baby & Kids dengan hadiah piala, piagam, dan uang tunai.'
export function migrateLegacyHomeText(text: string | null | undefined, enabledCategories?: readonly Category[]): string | null {
  const t = text?.trim()
  if (!t) return null
  if (t === 'Laksha Tuah Photo Contest') return 'Lomba Foto Laksha Tuah'
  const openActive = (enabledCategories ?? []).includes('OPEN')
  if (!openActive || /\bOpen\b/.test(t)) return t
  if (t === LEGACY_HOME_HERO_TEXT) {
    return 'Lomba foto untuk semua usia (Baby, Kids & Open) dengan hadiah piala, piagam, dan uang tunai.'
  }
  return t.replace(/Baby\s*&\s*Kids/g, 'Baby, Kids & Open').replace(/Baby dan Kids/g, 'Baby, Kids, dan Open')
}

/** Rentang usia ringkas satu kategori dari pengaturan event, mis.
 *  Baby "0–2,5 tahun", Kids "2,6–sebelum 14 tahun", Open "14 tahun
 *  ke atas". */
export function categoryAgeShortLabel(
  event: Pick<ContestEvent, 'babyMaxMonths'>,
  cat: Category,
): string {
  if (cat === 'BABY') return `0–${monthsToYearsLabel(event.babyMaxMonths)}`
  if (cat === 'OPEN') return '14 tahun ke atas'
  return `${monthsToYearsLabel(event.babyMaxMonths + 1).replace(/ tahun$/, '')}–sebelum 14 tahun`
}

/**
 * Selaraskan copy hero dengan data event (review live 2026-12-25):
 * deskripsi tersimpan di backend bisa bertabrakan dengan tema/kategori
 * aktif (live: "tema bebas, untuk semua usia" padahal tema "Sadar
 * Kamera" dan hanya Baby & Kids dibuka). Frontend menurunkan copy dari
 * data event supaya tidak bertabrakan lagi, apa pun isi deskripsi/
 * teks hero tersimpan:
 *  - "tema bebas" diganti tema event sebenarnya (bila temanya bukan bebas);
 *  - "semua usia" dibuang bila kategori Open tidak dibuka;
 *  - kalimat kategori aktif + rentang usia selalu ditambahkan bila teks
 *    belum menyebut rentang usia kategori yang dibuka.
 */
export function alignHeroCopyWithEvent(
  text: string,
  event: Pick<ContestEvent, 'theme' | 'enabledCategories' | 'babyMaxMonths' | 'kidsMaxMonths'>,
): string {
  const cats = enabledCategoriesOf(event)
  let out = text.trim()
  const theme = (event.theme ?? '').trim()
  if (theme && !/bebas/i.test(theme)) {
    out = out.replace(/tema bebas/gi, `tema ${theme}`)
  }
  if (!cats.includes('OPEN')) {
    out = out
      .replace(/,?\s*(?:untuk\s+)?semua usia/gi, '')
      .replace(/\s+([.,])/g, '$1')
      .replace(/\s{2,}/g, ' ')
      .trim()
  }
  const mentionsRange = /\d\s*[–-]\s*(?:sebelum\s+)?\d/.test(out) || /14 tahun ke atas/.test(out)
  if (!mentionsRange) {
    const catText = cats
      .map((c) => `${categoryLabel(c)} (${categoryAgeShortLabel(event, c)})`)
      .join(' dan ')
    const base = out ? (out.endsWith('.') ? out : `${out}.`) : ''
    out = `${base} Terbuka untuk ${catText}.`.trim()
  }
  return out
}

/** Paragraf hero persis seperti Beranda: teks Owner (sudah dimigrasi)
 *  atau deskripsi event — keduanya diselaraskan dengan tema + kategori
 *  aktif event (alignHeroCopyWithEvent) agar copy tidak bertabrakan
 *  dengan data event yang sedang berjalan. */
export function homeHeroParagraph(
  event: Pick<ContestEvent, 'description' | 'theme' | 'enabledCategories' | 'babyMaxMonths' | 'kidsMaxMonths'>,
  heroText: string | null | undefined,
): string {
  const cats = enabledCategoriesOf(event)
  const custom = migrateLegacyHomeText(heroText, cats)
  if (custom) return alignHeroCopyWithEvent(custom, event)
  const desc = adjustAgeText(event.description ?? '', event)
  return alignHeroCopyWithEvent(desc, event)
}

export function resolveHomeConfig(cfg: HomeConfig | null | undefined, enabledCategories?: readonly Category[]): ResolvedHomeConfig {
  const c = cfg ?? {}
  return {
    heroTitle: migrateLegacyHomeText(c.heroTitle, enabledCategories) || 'Lomba Foto Laksha Tuah',
    heroText: migrateLegacyHomeText(c.heroText, enabledCategories),
    ctaPrimaryLabel: c.ctaPrimaryLabel?.trim() || c.ctaLabel?.trim() || 'Daftar Sekarang',
    ctaSecondaryLabel: c.ctaSecondaryLabel?.trim() || 'Cek Status',
    showCountdown: c.showCountdown !== false,
    showStats: c.showStats !== false,
    showSchedule: c.showSchedule !== false,
    showSteps: c.showSteps !== false,
    stepsTitle: c.stepsTitle?.trim() || 'Cara Ikut Lomba',
    stepsSubtitle: c.stepsSubtitle?.trim() || 'Empat langkah dari daftar sampai pengumuman',
    steps: c.steps && c.steps.length > 0 ? c.steps : DEFAULT_HOME_STEPS,
    showCategories: c.showCategories !== false,
    categoryNote: c.categoryNote?.trim() || DEFAULT_CATEGORY_NOTE,
    showContact: c.showContact !== false,
    contactTitle: c.contactTitle?.trim() || 'Butuh bantuan?',
    contactText: c.contactText?.trim() || 'Admin siap membantu pendaftaran, konfirmasi pembayaran, dan pertanyaan seputar lomba.',
    showSeries: c.showSeries !== false,
    showFaq: c.showFaq !== false,
  }
}

/** Parse JSON home_config dari server menjadi objek HomeConfig (aman). */
export function parseHomeConfig(raw: string | null | undefined): HomeConfig | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as unknown
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as HomeConfig
    return null
  } catch {
    return null
  }
}
