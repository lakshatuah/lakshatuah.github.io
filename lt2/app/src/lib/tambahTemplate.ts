/**
 * Alur "Tambah Template" mudah (2026-12-24) — logika murni di balik
 * wizard Template Designer: tebak jenis dari layer, masalah dalam
 * bahasa awam, saklar biaya awam, tabrakan nama (timpa), sasaran
 * generate ulang massal, dan cek font desain di DUA jalur render
 * (bundel app/psdEngine + editor Craft) supaya font tidak keganti
 * diam-diam. UI-nya di features/owner/Template.tsx.
 */
import type { AppState, CustomDesign, Registration, TemplateType } from '../types'
import { normalizeFamilyName, resolveRegistryFamily, type FontEntry } from './fonts'
import { customDesignIdFromName } from '../assets/masterPsd'

/** Label awam tiap jenis (sama dengan TYPES di Template.tsx). */
export const TEMPLATE_TYPE_LABELS: Record<TemplateType, string> = {
  PARTICIPANT_FRAME: 'Frame Peserta',
  WINNER_SINGLE_FRAME: 'Frame Pemenang',
  GRID_20_GOLDEN_TICKET: 'Grid 20 Golden Ticket',
  GRID_20_VOUCHER: 'Grid 20 Voucher',
  E_CERTIFICATE: 'E-Sertifikat',
  TROPHY_STICKER_1_LEG: 'Stiker Piala 1 Kaki',
  TROPHY_STICKER_2_LEGS: 'Stiker Piala 2 Kaki',
  TROPHY_STICKER_4_LEGS: 'Stiker Piala 4 Kaki',
  TEASER_OPENING: 'Teaser Opening',
  MAIN_BANNER: 'Banner Utama',
  TERMS_SLIDE: 'Slide Syarat',
  CRITERIA_SLIDE: 'Slide Kriteria',
  ANTI_ZONK_POSTER: 'Poster Anti Zonk',
  GIVEAWAY_POSTER: 'Poster Giveaway',
  CLOSE_BANNER: 'Banner Penutup',
}

/**
 * Tebak jenis template dari token yang terpetakan + ukuran kanvas.
 * Tebakan hanya titik awal — Owner bisa mengganti jenis di langkah
 * preview sebelum Pasang.
 */
export const guessTemplateType = (
  mapping: Record<string, string>,
  width: number,
  height: number,
): TemplateType => {
  const has = (k: string) => !!mapping[k]
  const fotoSlots = Object.keys(mapping).filter((k) => /^foto_\d+$/i.test(k)).length
  if (fotoSlots >= 8) return 'GRID_20_GOLDEN_TICKET'
  if (has('nama_anak') && has('nomor_peserta') && (has('usia') || has('domisili') || has('biaya_daftar'))) {
    return 'PARTICIPANT_FRAME'
  }
  if (has('predikat_juara') && has('nama_anak')) {
    // Sertifikat lebar (landscape besar); stiker piala tidak punya foto besar.
    if (width > height * 1.2) return 'E_CERTIFICATE'
    if (!has('foto')) return 'TROPHY_STICKER_1_LEG'
    return 'WINNER_SINGLE_FRAME'
  }
  if (has('nama_anak') && has('foto')) return 'PARTICIPANT_FRAME'
  if (has('tema_event') || has('tagline')) return 'MAIN_BANNER'
  return 'PARTICIPANT_FRAME'
}

/** Bagian penting yang wajib ada per jenis — bahasa awam, tanpa istilah token. */
const ESSENTIALS: Partial<Record<TemplateType, { token: string; label: string }[]>> = {
  PARTICIPANT_FRAME: [
    { token: 'foto', label: 'area foto peserta' },
    { token: 'nama_anak', label: 'nama anak' },
    { token: 'nomor_peserta', label: 'nomor peserta' },
  ],
  WINNER_SINGLE_FRAME: [
    { token: 'foto', label: 'area foto pemenang' },
    { token: 'nama_anak', label: 'nama pemenang' },
    { token: 'predikat_juara', label: 'predikat juara' },
  ],
  E_CERTIFICATE: [
    { token: 'nama_anak', label: 'nama penerima' },
    { token: 'predikat_juara', label: 'predikat' },
  ],
}

/** Masalah yang menghalangi Pasang, bahasa sederhana. Kosong = siap. */
export const templateProblems = (
  type: TemplateType,
  mapping: Record<string, string>,
): string[] => {
  const problems: string[] = []
  for (const e of ESSENTIALS[type] ?? []) {
    if (!mapping[e.token]) problems.push(`Bagian ${e.label} belum ketemu di file PSD ini.`)
  }
  if ((type === 'GRID_20_GOLDEN_TICKET' || type === 'GRID_20_VOUCHER')
    && !Object.keys(mapping).some((k) => /^foto_\d+$/i.test(k))) {
    problems.push('Kotak-kotak foto grid belum ketemu di file PSD ini.')
  }
  if (!Object.keys(mapping).length) {
    problems.push('File ini belum dikenali sebagai template Laksha — layer teksnya belum bernama bagian template (nama anak, nomor, foto, dan sebagainya).')
  }
  return problems
}

/**
 * Saklar awam "Biaya berubah otomatis?" ↔ disabledTokens.
 * Ya = biaya_daftar hidup (diganti harga paket); Tidak = mati
 * (tulisan biaya contoh di desain tampil apa adanya).
 */
export const biayaAutoFromDisabled = (disabledTokens: string[]): boolean =>
  !disabledTokens.includes('biaya_daftar')

export const disabledWithBiayaAuto = (disabledTokens: string[], biayaAuto: boolean): string[] =>
  biayaAuto
    ? disabledTokens.filter((t) => t !== 'biaya_daftar')
    : [...new Set([...disabledTokens, 'biaya_daftar'])]

/**
 * Desain lama yang akan tertimpa bila nama desain / nama file sama
 * (id desain sama ATAU file sama) di daftar desain kustom jenis itu.
 */
export const findDesignClash = (
  customDesigns: CustomDesign[] | undefined,
  designName: string,
  fileName: string,
): CustomDesign | undefined => {
  const id = customDesignIdFromName(designName)
  return (customDesigns ?? []).find(
    (c) => c.id === id || c.file.toLowerCase() === fileName.toLowerCase(),
  )
}

/**
 * Sasaran generate ulang paksa massal sesudah ganti template: peserta
 * event ini yang SUDAH punya frame (hasil generate lama) dan punya
 * foto. Peserta belum ber-frame tidak ikut — mereka dibuat jalur
 * biasa saat disetujui/diposting, bukan jalur paksa.
 */
export const bulkForceTargets = (state: AppState, eventId: number): Registration[] => {
  const framed = new Set(
    (state.generatedDesigns ?? [])
      .filter((d) => d.templateType === 'PARTICIPANT_FRAME' && d.registrationId)
      .map((d) => d.registrationId as string),
  )
  return state.registrations
    .filter((r) => r.eventId === eventId && r.photos.length > 0 && framed.has(r.id))
    .sort((a, b) => (a.participantNumber ?? 0) - (b.participantNumber ?? 0))
}

// ---------------------------------------------------------------------------
// Font desain terjaga: cek kedua jalur render, tidak ada fallback diam-diam.
// ---------------------------------------------------------------------------

/**
 * Family yang benar-benar termuat di editor Craft lewat @font-face
 * statis (public/craft/v1/index.html + assets/fonts/*.woff2). Font
 * upload Owner ikut jalur Craft lewat payload font bridge
 * (craftEngine.craftFontsPayload → bridge mendaftarkan FontFace),
 * jadi registry upload-an juga dihitung siap di Craft.
 * Bila @font-face Craft berubah, perbarui daftar ini.
 */
export const CRAFT_BUILTIN_FAMILIES = [
  'Cinzel', 'EB Garamond', 'Montserrat', 'Poppins',
  'Great Vibes', 'Baloo 2', 'Playfair Display', 'Yellowtail',
]

export interface DesignFontStatus {
  /** Nama font seperti tertulis di PSD (PostScript, mis. Yellowtail-Regular). */
  psdName: string
  /** Nama tampilan awam (family). */
  label: string
  /** Siap di jalur bundel app / psdEngine (preview + unduh satu frame). */
  appReady: boolean
  /** Siap di jalur editor Craft (generate ruang admin + massal). */
  craftReady: boolean
  /** Siap di kedua jalur. */
  ready: boolean
  /** Font pengganti yang akan dipakai bila belum ada (disebut namanya). */
  substitute: string
}

const WEIGHT_SUFFIX = /-(thin|extralight|ultralight|light|regular|normal|medium|semibold|demibold|bold|extrabold|ultrabold|black|heavy|italic|oblique)+$/i

/** Nama family awam dari nama font PSD: 'PlayfairDisplay-Bold' → 'Playfair Display'. */
export const psdFontLabel = (psdName: string): string =>
  psdName
    .replace(WEIGHT_SUFFIX, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d)/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim() || psdName

/**
 * Cek daftar font PSD terhadap registry app (bawaan + upload Owner).
 * Craft siap bila family ada di @font-face statis Craft ATAU di
 * registry upload-an (bridge memuatnya ke Craft saat generate).
 */
export const checkDesignFonts = (
  psdFontNames: string[],
  registry: FontEntry[],
): DesignFontStatus[] => {
  const seen = new Set<string>()
  const out: DesignFontStatus[] = []
  for (const raw of psdFontNames) {
    const psdName = (raw ?? '').trim()
    if (!psdName) continue
    const key = normalizeFamilyName(psdName)
    if (seen.has(key)) continue
    seen.add(key)
    const label = psdFontLabel(psdName)
    const appFamily = resolveRegistryFamily(psdName, registry) ?? resolveRegistryFamily(label, registry)
    const craftStatic = CRAFT_BUILTIN_FAMILIES.some(
      (f) => normalizeFamilyName(f) === normalizeFamilyName(label)
        || normalizeFamilyName(psdName).startsWith(normalizeFamilyName(f)),
    )
    const craftUploaded = registry.some(
      (e) => e.source === 'uploaded'
        && (normalizeFamilyName(e.family) === normalizeFamilyName(label)
          || normalizeFamilyName(psdName).startsWith(normalizeFamilyName(e.family))),
    )
    const appReady = !!appFamily
    const craftReady = craftStatic || craftUploaded
    out.push({
      psdName,
      label,
      appReady,
      craftReady,
      ready: appReady && craftReady,
      substitute: 'Plus Jakarta Sans',
    })
  }
  return out.sort((a, b) => a.label.localeCompare(b.label))
}
