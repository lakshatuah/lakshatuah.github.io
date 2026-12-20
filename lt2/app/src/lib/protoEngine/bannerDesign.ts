/**
 * Desain banner/slide/poster RESMI #9–15 (disahkan user 2026-12-20,
 * set 15 selesai; bahasa desain:
 * custom-skills/laksha-tuah/references/bahasa-desain-resmi.md §5).
 * Semua 1080×1350, tanpa slot foto peserta: dasar putih bersih,
 * floral seimbang dua sudut (plate resmi), lockup LT asli, pita
 * Baby & Kids maroon LURUS, tipografi terbuka tanpa panel/pill/
 * badge/plakat info, emas hanya trim/sparkle/hati, tema + biaya
 * script TEBAL (Great Vibes + stroke maroon), serif Playfair Display,
 * piala realistis. Geometri dicerminkan dari generator resmi
 * set-resmi-20261220/kerja/buat-09-v2.py s.d. buat-15-v2.py
 * (+ helper buat-06-10.py); latar memakai plate seimbang
 * templates/resmi/bg-1080x1350.png untuk ketujuhnya (cara #11 v3).
 *
 * Artwork raster resmi (public/templates/resmi/): plate latar, logo
 * LT asli, piala realistis. Pita/flourish/sparkle/hairline/halo
 * adalah dekor vektor Fabric. Loader render.ts mengambil dari
 * templates/ + file ini; SW cache-first templates/resmi/.
 *
 * Token dinamis dari data event (lewat generateBanner): tema, event,
 * usia, hadiah utama/total, daftar predikat, biaya daftar awal,
 * harga Anti Zonk 1/2 kaki, handle IG, tanggal pengumuman, syarat
 * (jumlah butir dinamis, default 8 teks master lama), kriteria
 * berbobot (jumlah dinamis, default 5). Nilai contoh resmi
 * (Bintang Kecil/Event Ke-5/Rp200.000/20 Ribu) hanya default
 * pratinjau bila data belum ada — bukan klaim.
 */
import { fabric } from 'fabric'
import type { TemplateType } from '../../types'
import { RESMI, type ProtoObject } from './frameDesign'
import { fontStackForFamily } from './fonts'
import type { AwardArtworkDef } from './awardDesign'

export type BannerType =
  | 'TEASER_OPENING' | 'MAIN_BANNER' | 'TERMS_SLIDE' | 'CRITERIA_SLIDE'
  | 'ANTI_ZONK_POSTER' | 'GIVEAWAY_POSTER' | 'CLOSE_BANNER'
export const BANNER_TYPES: BannerType[] = [
  'TEASER_OPENING', 'MAIN_BANNER', 'TERMS_SLIDE', 'CRITERIA_SLIDE',
  'ANTI_ZONK_POSTER', 'GIVEAWAY_POSTER', 'CLOSE_BANNER',
]
export const isBannerType = (type: TemplateType): type is BannerType => (BANNER_TYPES as string[]).includes(type)

/** Satu kriteria berbobot Slide Kriteria (dari data event). */
export interface BannerKriteria {
  nama: string
  desc: string
  /** Persen tampil, mis. "30%" atau "30". */
  bobot: string
}

export interface BannerInput {
  tema?: string
  /** Label event, mis. "Event Ke-5". */
  eventLabel?: string
  /** Label usia kategori aktif, mis. "Usia 0–13 Tahun" (banner utama). */
  usiaLabel?: string
  /** Tanggal pengumuman terformat (banner penutup). */
  tanggal?: string
  /** Total hadiah terformat (banner utama), mis. "Rp850.000". */
  hadiahNilai?: string
  /** Predikat hadiah utama, mis. "Best of the Best". */
  hadiahUtamaTitle?: string
  /** Nominal hadiah utama terformat, mis. "Rp200.000". */
  hadiahUtamaNilai?: string
  /** Penyerta hadiah utama, mis. "+ Piala + Piagam". */
  hadiahPlus?: string
  /** Daftar predikat banner utama per baris (tanpa nominal). */
  predikatLines?: string[]
  /** Biaya daftar awal tampil script, mis. "20 Ribu" / token "20rbu". */
  biaya?: string
  /** Harga paket Anti Zonk terformat. */
  harga1?: string
  harga2?: string
  /** Handle IG lengkap dengan "@". */
  ig?: string
  /** Syarat kata-per-kata dari data event; kosong = default 8 master. */
  syarat?: string[]
  /** Kriteria berbobot dari data event; kosong = default 5 master. */
  kriteria?: BannerKriteria[]
  layerFonts?: Record<string, string>
}

export interface ProtoBannerDoc {
  layerOrder?: string[]
  hiddenUnits?: string[]
  lockedUnits?: string[]
}

/** Rentang gaya per karakter (hati emas, handle maroon, % emas). */
export interface BannerSpan {
  start: number
  end: number
  color?: string
  fontSize?: number
  fontWeight?: number
  deltaY?: number
}

export interface BannerTextDef {
  key: string
  unit: string
  value: (input: BannerInput) => string
  /** x = tengah bila align center, tepi kiri bila left, tepi kanan bila right. */
  x: number
  top: number
  align: 'center' | 'left' | 'right'
  family: string
  weight?: number
  size: number
  color: string
  maxWidth: number
  minSize: number
  /** Pecah maks N baris (wrap kata / seimbang untuk tema lama). */
  maxLines?: number
  lineHeight?: number
  /** Letter-spacing px (label/judul kapital). */
  letterSpacing?: number
  /** Stroke sewarna penebal script (px pada ukuran dasar). */
  strokeWidth?: number
  /** Bungkus kata ke maxWidth (daftar syarat/kriteria). */
  wrap?: boolean
  /** Kelompok baris rata tengah bersama (lockup, "3 PIALA MARMER"). */
  pair?: string
  /** Jarak antar anggota pair (px). */
  pairGap?: number
  spans?: (input: BannerInput, value: string) => BannerSpan[]
}

export interface BannerDecorDef {
  key: string
  unit: string
  make: (input: BannerInput) => fabric.Object[]
}

export interface BannerDef {
  type: BannerType
  width: number
  height: number
  bg: string
  artwork: AwardArtworkDef[]
  decor: BannerDecorDef[]
  texts: BannerTextDef[]
  /** Unit layer bawah → atas (editor + PSD). */
  order: string[]
  unitLabels: Record<string, string>
}

const MAROON = RESMI.maroonScript // #6E0B1B
const MAROON_D = RESMI.maroonDark // #560514
const GOLD = RESMI.gold // #C9972B
const GOLD_DARK = RESMI.goldDark // #7A5510
const INK = '#420A14'
const PLAYFAIR = '"Playfair Display", serif'
const SCRIPT = '"Great Vibes", cursive'
const CX = 540

const art = (key: string, file: string, left: number, top: number, width: number, height: number, unit: string): AwardArtworkDef =>
  ({ key, file: `resmi/${file}`, left, top, width, height, unit })

const bgArt = (): AwardArtworkDef => art('bg_base', 'bg-1080x1350.png', 0, 0, 1080, 1350, 'bg_base')
/** Logo LT asli: rasio 640×508. */
const logoArt = (top: number, height: number): AwardArtworkDef => {
  const width = Math.round((height * 640) / 508)
  return art('logo_lt', 'logo-lt.png', CX - width / 2, top, width, height, 'logo_lt')
}
/** Piala realistis: rasio 480×715. */
const pialaArt = (key: string, left: number, top: number, width: number): AwardArtworkDef =>
  art(key, 'piala.png', left, top, width, Math.round((width * 715) / 480), 'piala')

const deco = <T extends fabric.Object>(obj: T, kind: string): T => {
  ;(obj as fabric.Object).set({ selectable: false, evented: false })
  ;(obj as ProtoObject).__kind = kind
  return obj
}

/** Sparkle emas 4 titik (path helper resmi). */
const sparkleObj = (x: number, y: number, s: number): fabric.Object => {
  const k = s / 40
  const d = `M ${x + 20 * k} ${y + k} C ${x + 22 * k} ${y + 13 * k} ${x + 27 * k} ${y + 18 * k} ${x + 39 * k} ${y + 20 * k} `
    + `C ${x + 27 * k} ${y + 22 * k} ${x + 22 * k} ${y + 27 * k} ${x + 20 * k} ${y + 39 * k} `
    + `C ${x + 18 * k} ${y + 27 * k} ${x + 13 * k} ${y + 22 * k} ${x + k} ${y + 20 * k} `
    + `C ${x + 13 * k} ${y + 18 * k} ${x + 18 * k} ${y + 13 * k} ${x + 20 * k} ${y + k} Z`
  return deco(new fabric.Path(d, { fill: GOLD }), 'sparkle')
}

const sparkles = (list: [number, number, number][]): BannerDecorDef => ({
  key: 'sparkles', unit: 'deco', make: () => list.map(([x, y, s]) => sparkleObj(x, y, s)),
})

/** Flourish garis emas–hati maroon–garis emas. */
const flourish = (key: string, unit: string, y: number, width: number, heart = 24): BannerDecorDef => ({
  key, unit,
  make: () => {
    const half = width / 2
    const line = (x: number, w: number) => deco(new fabric.Rect({
      left: x, top: y, width: w, height: 2.5, fill: GOLD, opacity: 0.9,
    }), key)
    const heartObj = deco(new fabric.Text('♥', {
      left: CX, top: y + 1, originX: 'center', originY: 'center',
      fontFamily: PLAYFAIR, fontSize: heart, fill: MAROON,
    }), key)
    return [line(CX - half, half - 26), line(CX + 26, half - 26), heartObj]
  },
})

/** Halo lembut di belakang piala realistis. */
const halo = (cx: number, cy: number, r: number): BannerDecorDef => ({
  key: 'halo_piala', unit: 'piala',
  make: () => [deco(new fabric.Circle({
    left: cx, top: cy, radius: r, originX: 'center', originY: 'center',
    fill: new fabric.Gradient({
      type: 'radial', gradientUnits: 'pixels',
      coords: { x1: cx, y1: cy, r1: 0, x2: cx, y2: cy, r2: r },
      colorStops: [
        { offset: 0, color: 'rgba(243,216,148,.50)' },
        { offset: 0.52, color: 'rgba(249,220,226,.35)' },
        { offset: 0.72, color: 'rgba(249,220,226,0)' },
      ],
    }),
  }), 'halo_piala')],
})

/** Pita Baby & Kids maroon LURUS simetris + ekor (persis v14). */
const ribbonDecor = (left: number, top: number, width: number, height: number, font: number): BannerDecorDef => ({
  key: 'pita', unit: 'pita',
  make: () => {
    const tailW = Math.round(width * 0.14)
    const tailH = Math.round(font * 1.05)
    const tailTop = top + Math.round(font * 0.34)
    const tailL = deco(new fabric.Polygon(
      [{ x: 0, y: 0 }, { x: tailW, y: 0 }, { x: tailW, y: tailH }, { x: 0, y: tailH }, { x: tailW * 0.38, y: tailH / 2 }],
      { left: left - Math.round(tailW * 0.44), top: tailTop, fill: '#42060F' },
    ), 'pita_ekor')
    const tailR = deco(new fabric.Polygon(
      [{ x: 0, y: 0 }, { x: tailW, y: 0 }, { x: tailW * 0.62, y: tailH / 2 }, { x: tailW, y: tailH }, { x: 0, y: tailH }],
      { left: left + width - Math.round(tailW * 0.56), top: tailTop, fill: '#42060F' },
    ), 'pita_ekor')
    const body = deco(new fabric.Rect({
      left, top, width, height,
      fill: new fabric.Gradient({
        type: 'linear', gradientUnits: 'pixels',
        coords: { x1: left, y1: top, x2: left, y2: top + height },
        colorStops: [
          { offset: 0, color: '#7E1224' },
          { offset: 0.55, color: MAROON },
          { offset: 1, color: MAROON_D },
        ],
      }),
      stroke: GOLD, strokeWidth: 2,
      shadow: new fabric.Shadow({ color: 'rgba(86,5,20,.28)', blur: 18, offsetX: 0, offsetY: 8 }),
    }), 'pita')
    return [tailL, tailR, body]
  },
})

const ribbonText = (top: number, font: number): BannerTextDef => ({
  key: 'band_text', unit: 'pita', value: () => 'Baby & Kids ♥',
  x: CX, top, align: 'center', family: PLAYFAIR, weight: 400, size: font,
  color: RESMI.cream, maxWidth: 400, minSize: Math.round(font * 0.7), lineHeight: 1.1,
  spans: (_i, v) => [{ start: v.indexOf('♥'), end: v.length, color: RESMI.paleGold, fontSize: Math.round(font * 0.72) }],
})

/** Lockup LT asli: logo di atas, "Laksha" emas gelap + "Tuah" maroon,
 * PHOTO CONTEST letterspaced lebih sempit dari wordmark, dalam margin. */
const lockup = (top: number, logoH: number, nameSize: number, pcSize: number): {
  artwork: AwardArtworkDef[]; texts: BannerTextDef[]
} => {
  const nameTop = top + logoH + 4
  const ls = Math.max(5, Math.round(pcSize / 3))
  return {
    artwork: [logoArt(top, logoH)],
    texts: [
      {
        key: 'judul_laksha', unit: 'judul', value: () => 'Laksha',
        x: CX, top: nameTop, align: 'left', family: PLAYFAIR, size: nameSize,
        color: GOLD_DARK, maxWidth: 420, minSize: 30, lineHeight: 1.06,
        pair: 'lockup', pairGap: Math.round(nameSize * 0.28),
      },
      {
        key: 'judul_tuah', unit: 'judul', value: () => 'Tuah',
        x: CX, top: nameTop, align: 'left', family: PLAYFAIR, size: nameSize,
        color: MAROON_D, maxWidth: 320, minSize: 30, lineHeight: 1.06,
        pair: 'lockup', pairGap: Math.round(nameSize * 0.28),
      },
      {
        key: 'subjudul', unit: 'judul', value: () => 'PHOTO CONTEST',
        x: CX + ls / 2, top: nameTop + Math.round(nameSize * 1.06) + 7, align: 'center',
        family: PLAYFAIR, weight: 400, size: pcSize, color: GOLD_DARK,
        maxWidth: 560, minSize: 13, letterSpacing: ls, lineHeight: 1.1,
      },
    ],
  }
}

const label = (
  key: string, unit: string, text: string | ((i: BannerInput) => string),
  top: number, size: number, ls: number, x = CX, align: 'center' | 'left' = 'center', color: string = GOLD_DARK,
): BannerTextDef => ({
  key, unit, value: typeof text === 'function' ? text : () => text,
  x: align === 'center' ? x + ls / 2 : x, top, align, family: PLAYFAIR, weight: 400,
  size, color, maxWidth: align === 'left' ? 700 : 940, minSize: Math.max(13, Math.round(size * 0.6)),
  letterSpacing: ls, lineHeight: 1.1,
})

const serif = (
  key: string, unit: string, text: string | ((i: BannerInput) => string),
  top: number, size: number, opts: Partial<BannerTextDef> = {},
): BannerTextDef => ({
  key, unit, value: typeof text === 'function' ? text : () => text,
  x: CX, top, align: 'center', family: PLAYFAIR, weight: 400, size, color: MAROON_D,
  maxWidth: 940, minSize: Math.max(16, Math.round(size * 0.5)), lineHeight: 1.12, ...opts,
})

/** Script emosional TEBAL (stroke maroon sewarna, cara resmi). */
const script = (
  key: string, unit: string, text: string | ((i: BannerInput) => string),
  top: number, size: number, opts: Partial<BannerTextDef> = {},
): BannerTextDef => ({
  key, unit, value: typeof text === 'function' ? text : () => text,
  x: CX, top, align: 'center', family: SCRIPT, size, color: MAROON,
  maxWidth: 980, minSize: Math.round(size * 0.42), lineHeight: 1.12,
  strokeWidth: Math.max(2, size / 34), ...opts,
})

const temaScript = (top: number, size: number): BannerTextDef =>
  script('tema_event', 'tema', (i) => i.tema?.trim() || 'Bintang Kecil', top, size)

const igOf = (i: BannerInput): string => i.ig?.trim() || '@lakshaphotocontest'

/** Baris DM tegas: handle maroon, sisanya maroon gelap. */
const dmText = (
  key: string, unit: string, top: number, size: number,
  make: (ig: string) => string,
): BannerTextDef => serif(key, unit, (i) => make(igOf(i)), top, size, {
  spans: (i, v) => {
    const ig = igOf(i)
    const at = v.indexOf(ig)
    return at >= 0 ? [{ start: at, end: at + ig.length, color: MAROON }] : []
  },
})

/** Token biaya "20rbu" → tampilan resmi "20 Ribu". */
export const bannerBiayaDisplay = (biaya?: string): string => {
  const t = (biaya ?? '').trim()
  const m = /^(\d+(?:[.,]\d+)?)\s*rbu$/i.exec(t)
  if (m) return `${m[1]} Ribu`
  return t || '20 Ribu'
}

const biayaBlock = (labelTop: number, labelSize: number, scriptSize: number): BannerTextDef[] => [
  serif('biaya_label', 'biaya', 'BIAYA DAFTAR AWAL CUMA', labelTop, labelSize, {
    letterSpacing: 2, strokeWidth: 0.6, x: CX + 1,
  }),
  script('biaya_daftar', 'biaya', (i) => bannerBiayaDisplay(i.biaya), labelTop + labelSize + 10, scriptSize),
]

/** 8 syarat default master lama, kata-per-kata (set resmi #11). */
export const SYARAT_DEFAULT: string[] = [
  'Peserta adalah anak usia Baby (0–2 tahun) dan Kids (3–12 tahun).',
  'Foto yang dikirim adalah foto asli milik peserta, bukan hasil unduhan.',
  'Satu peserta hanya boleh mendaftar satu kali dengan satu nomor peserta.',
  'Foto tidak mengandung unsur SARA, kekerasan, atau konten tidak pantas.',
  'Foto boleh diedit ringan, tetapi tidak mengubah wajah secara berlebihan.',
  'Keputusan juri bersifat final dan tidak dapat diganggu gugat.',
  'Panitia berhak mendiskualifikasi peserta yang melanggar syarat lomba.',
  'Dengan mendaftar, orang tua menyetujui foto anak ditampilkan di galeri Laksha.',
]

/** 5 kriteria berbobot default master lama (set resmi #12). */
export const kriteriaDefault = (tema: string): BannerKriteria[] => [
  { nama: 'EKSPRESI', desc: 'Ekspresi natural & ceria anak', bobot: '30%' },
  { nama: 'KREATIVITAS', desc: 'Ide & gaya foto yang kreatif', bobot: '25%' },
  { nama: 'KUALITAS FOTO', desc: 'Ketajaman, cahaya & komposisi', bobot: '20%' },
  { nama: 'KESESUAIAN TEMA', desc: `Foto sesuai tema ${tema}`, bobot: '15%' },
  { nama: 'DAYA TARIK', desc: 'Foto yang memikat & berkesan', bobot: '10%' },
]

const slideHeader = (judul: string): { artwork: AwardArtworkDef[]; decor: BannerDecorDef[]; texts: BannerTextDef[] } => {
  const lk = lockup(30, 56, 48, 18)
  return {
    artwork: lk.artwork,
    decor: [sparkles([[950, 300, 26], [70, 620, 24]]), flourish('flourish_judul', 'judul', 266, 380)],
    texts: [
      ...lk.texts,
      serif('judul', 'judul', judul, 178, 60, { letterSpacing: 2, x: CX + 1, lineHeight: 1.1 }),
      label('label_tema', 'tema', 'TEMA LOMBA', 286, 24, 10),
      temaScript(318, 78),
    ],
  }
}

const slideFooter = (): BannerTextDef => serif(
  'footer', 'footer',
  (i) => `DM Instagram ${igOf(i)} ♥ ${i.eventLabel?.trim() || 'Event Ke-5'}`,
  1248, 33,
  {
    spans: (i, v) => {
      const ig = igOf(i)
      const at = v.indexOf(ig)
      const heart = v.indexOf('♥')
      return [
        ...(at >= 0 ? [{ start: at, end: at + ig.length, color: MAROON }] : []),
        ...(heart >= 0 ? [{ start: heart, end: heart + 1, color: GOLD, fontSize: 22 }] : []),
      ]
    },
  },
)

/** Nomor maroon + hati emas kecil di bawahnya (daftar terbuka). */
const nomorDecor = (key: string, n: number, cx: number, top: number, size: number): fabric.Object[] => [
  deco(new fabric.Text(String(n), {
    left: cx, top, originX: 'center', fontFamily: PLAYFAIR, fontWeight: 400,
    fontSize: size, fill: MAROON, lineHeight: 1.05,
  }), key),
  deco(new fabric.Text('♥', {
    left: cx, top: top + size * 1.08, originX: 'center', fontFamily: PLAYFAIR,
    fontSize: Math.max(12, Math.round(size * 0.37)), fill: GOLD, lineHeight: 1.2,
  }), key),
]

const hairline = (key: string, y: number): fabric.Object =>
  deco(new fabric.Rect({
    left: 88, top: y, width: 904, height: 1.5, fill: GOLD, opacity: 0.45,
  }), key)

export const BANNER_DEFS: Record<BannerType, BannerDef> = {
  // ---- #9 Teaser Opening v2 ----
  TEASER_OPENING: (() => {
    const lk = lockup(34, 72, 58, 22)
    return {
      type: 'TEASER_OPENING' as const, width: 1080, height: 1350, bg: RESMI.bg,
      artwork: [bgArt(), ...lk.artwork, pialaArt('piala', 92, 728, 196)],
      decor: [
        sparkles([[96, 470, 34], [930, 440, 28], [84, 760, 26], [946, 980, 30], [150, 1080, 22]]),
        ribbonDecor(330, 214, 420, 66, 40),
        halo(190, 862, 142),
        flourish('flourish_biaya', 'biaya', 1158, 320, 22),
      ],
      texts: [
        ...lk.texts,
        ribbonText(222, 40),
        serif('segera_hadir', 'isi', 'SEGERA HADIR', 298, 86, { letterSpacing: 3, x: CX + 1.5, lineHeight: 1.1 }),
        label('coming_soon', 'isi', 'COMING SOON', 403, 32, 14),
        label('label_tema', 'tema', 'TEMA', 468, 29, 13),
        temaScript(496, 160),
        serif('event_label', 'tema', (i) => i.eventLabel?.trim() || 'Event Ke-5', 706, 38),
        label('hadiah_label', 'hadiah', (i) => (i.hadiahUtamaTitle?.trim() || 'Best of the Best').toUpperCase(), 754, 34, 6, 330, 'left'),
        serif('hadiah_utama_nilai', 'hadiah', (i) => i.hadiahUtamaNilai?.trim() || 'Rp200.000', 800, 98, {
          x: 330, align: 'left', maxWidth: 690, lineHeight: 1.14,
        }),
        serif('hadiah_plus', 'hadiah', (i) => i.hadiahPlus?.trim() || '+ Piala + Piagam', 912, 37, {
          x: 330, align: 'left', color: MAROON, maxWidth: 690,
        }),
        ...biayaBlock(1000, 30, 96),
        serif('info_daftar', 'info', 'Pendaftaran Segera Dibuka', 1186, 40, { color: MAROON }),
        dmText('info_dm', 'info', 1240, 38, (ig) => `DM Instagram ${ig}`),
      ],
      order: ['bg_base', 'deco', 'logo_lt', 'judul', 'pita', 'isi', 'tema', 'piala', 'hadiah', 'biaya', 'info'],
      unitLabels: {
        bg_base: 'Latar', deco: 'Sparkle', logo_lt: 'Logo LT', judul: 'Lockup Laksha Tuah',
        pita: 'Pita Baby & Kids', isi: 'Segera hadir', tema: 'Tema', piala: 'Piala',
        hadiah: 'Hadiah utama', biaya: 'Biaya daftar', info: 'Info pendaftaran',
      },
    }
  })(),
  // ---- #10 Banner Utama v2 ----
  MAIN_BANNER: (() => {
    const lk = lockup(30, 66, 54, 20)
    const predikat = (idx: number): BannerTextDef => serif(
      `predikat_${idx + 1}`, 'predikat',
      (i) => i.predikatLines?.[idx]?.trim()
        || (idx === 0 ? 'Juara Umum ♥ Juara Harapan ♥ Juara Favorite' : 'Golden Ticket ♥ Voucher ♥ Giveaway Piala Marmer'),
      idx === 0 ? 880 : 932, 33,
      {
        spans: (_i, v) => [...v.matchAll(/♥/g)].map((m) => ({
          start: m.index, end: m.index + 1, color: GOLD, fontSize: 24,
        })),
      },
    )
    return {
      type: 'MAIN_BANNER' as const, width: 1080, height: 1350, bg: RESMI.bg,
      artwork: [bgArt(), ...lk.artwork, pialaArt('piala', 86, 606, 190)],
      decor: [
        sparkles([[88, 430, 32], [938, 405, 27], [80, 720, 25], [948, 900, 29], [140, 1030, 21]]),
        ribbonDecor(330, 188, 420, 62, 38),
        halo(181, 736, 138),
        flourish('flourish_predikat', 'predikat', 842, 360),
        flourish('flourish_biaya', 'biaya', 1138, 320, 22),
      ],
      texts: [
        ...lk.texts,
        ribbonText(196, 38),
        serif('judul_dibuka', 'isi', 'PENDAFTARAN DIBUKA', 272, 63, { letterSpacing: 4, x: CX + 2, lineHeight: 1.1 }),
        serif('event_label', 'isi',
          (i) => `${i.eventLabel?.trim() || 'Event Ke-5'} · ${i.usiaLabel?.trim() || 'Usia 0–13 Tahun'}`,
          349, 34, { color: MAROON }),
        label('label_tema', 'tema', 'TEMA', 408, 28, 13),
        temaScript(445, 148),
        label('hadiah_label', 'hadiah', 'TOTAL HADIAH', 624, 33, 7, 322, 'left'),
        serif('hadiah_nilai', 'hadiah', (i) => i.hadiahNilai?.trim() || 'Rp850.000', 668, 100, {
          x: 322, align: 'left', maxWidth: 700, lineHeight: 1.13,
        }),
        serif('hadiah_utama', 'hadiah',
          (i) => `${i.hadiahUtamaTitle?.trim() || 'Best of the Best'} ${i.hadiahUtamaNilai?.trim() || 'Rp200.000'} ${i.hadiahPlus?.trim() || '+ Piala + Piagam'}`,
          781, 36, { x: 322, align: 'left', color: MAROON, maxWidth: 700 }),
        predikat(0),
        predikat(1),
        ...biayaBlock(980, 29, 90),
        serif('daftar_sub', 'info', 'Yuk, DM sekarang untuk info lengkap', 1166, 34, { color: MAROON }),
        dmText('footer', 'info', 1216, 42, (ig) => `DM Instagram ${ig}`),
      ],
      order: ['bg_base', 'deco', 'logo_lt', 'judul', 'pita', 'isi', 'tema', 'piala', 'hadiah', 'predikat', 'biaya', 'info'],
      unitLabels: {
        bg_base: 'Latar', deco: 'Sparkle', logo_lt: 'Logo LT', judul: 'Lockup Laksha Tuah',
        pita: 'Pita Baby & Kids', isi: 'Pendaftaran dibuka', tema: 'Tema', piala: 'Piala',
        hadiah: 'Total hadiah', predikat: 'Daftar predikat', biaya: 'Biaya daftar', info: 'Info pendaftaran',
      },
    }
  })(),
  // ---- #11 Slide Syarat v3 (daftar dinamis dibangun di buildProtoBanner) ----
  TERMS_SLIDE: (() => {
    const head = slideHeader('SYARAT & KETENTUAN')
    const list = syaratList({} as BannerInput, () => 0)
    return {
      type: 'TERMS_SLIDE' as const, width: 1080, height: 1350, bg: RESMI.bg,
      artwork: [bgArt(), ...head.artwork],
      decor: [...head.decor, ...list.decor],
      texts: [...head.texts, ...list.texts, slideFooter()],
      order: ['bg_base', 'deco', 'logo_lt', 'judul', 'tema', 'isi', 'footer'],
      unitLabels: {
        bg_base: 'Latar', deco: 'Sparkle', logo_lt: 'Logo LT', judul: 'Judul',
        tema: 'Tema', isi: 'Isi syarat', footer: 'Footer',
      },
    }
  })(),
  // ---- #12 Slide Kriteria v2 (daftar dinamis) ----
  CRITERIA_SLIDE: (() => {
    const head = slideHeader('KRITERIA PENILAIAN')
    const list = kriteriaList({} as BannerInput)
    return {
      type: 'CRITERIA_SLIDE' as const, width: 1080, height: 1350, bg: RESMI.bg,
      artwork: [bgArt(), ...head.artwork],
      decor: [...head.decor, ...list.decor],
      texts: [...head.texts, ...list.texts, slideFooter()],
      order: ['bg_base', 'deco', 'logo_lt', 'judul', 'tema', 'isi', 'footer'],
      unitLabels: {
        bg_base: 'Latar', deco: 'Sparkle', logo_lt: 'Logo LT', judul: 'Judul',
        tema: 'Tema', isi: 'Isi kriteria', footer: 'Footer',
      },
    }
  })(),
  // ---- #13 Poster Anti Zonk v2 ----
  ANTI_ZONK_POSTER: (() => {
    const lk = lockup(26, 56, 48, 18)
    const harga = (idx: 1 | 2, cx: number): BannerTextDef[] => [
      label(`harga_${idx}_label`, 'harga', `${idx} KAKI`, 884, 32, 8, cx),
      serif(`harga_${idx}_nilai`, 'harga',
        (i) => (idx === 1 ? i.harga1 : i.harga2)?.trim() || (idx === 1 ? 'Rp100.000' : 'Rp185.000'),
        927, 66, { x: cx, maxWidth: 440, lineHeight: 1.16 }),
    ]
    return {
      type: 'ANTI_ZONK_POSTER' as const, width: 1080, height: 1350, bg: RESMI.bg,
      artwork: [bgArt(), ...lk.artwork, pialaArt('piala', 395, 428, 290)],
      decor: [
        sparkles([[96, 470, 30], [930, 450, 27], [120, 760, 24], [918, 780, 25]]),
        flourish('flourish_judul', 'isi', 342, 420, 26),
        halo(540, 627, 210),
        {
          key: 'pembatas_harga', unit: 'harga',
          make: () => [
            deco(new fabric.Rect({
              left: CX - 1.25, top: 892, width: 2.5, height: 118, fill: GOLD, opacity: 0.85,
            }), 'pembatas_harga'),
            deco(new fabric.Text('♥', {
              left: CX, top: 951, originX: 'center', originY: 'center',
              fontFamily: PLAYFAIR, fontSize: 30, fill: MAROON,
            }), 'pembatas_harga'),
          ],
        },
      ],
      texts: [
        ...lk.texts,
        serif('judul_anti_zonk', 'isi', 'ANTI ZONK', 182, 126, { letterSpacing: 6, x: CX + 3, lineHeight: 1.08 }),
        serif('paket_utama', 'isi', '10 Foto + Piala', 366, 52, {
          color: GOLD_DARK,
          spans: (_i, v) => [{ start: v.indexOf('+'), end: v.indexOf('+') + 1, color: MAROON }],
        }),
        ...harga(1, 290),
        ...harga(2, 790),
        serif('ongkir', 'info', '♥ Free Ongkir Pulau Jawa ♥', 1026, 44, {
          color: MAROON,
          spans: (_i, v) => [...v.matchAll(/♥/g)].map((m) => ({
            start: m.index, end: m.index + 1, color: GOLD, fontSize: 26,
          })),
        }),
        label('label_tema', 'tema', 'TEMA', 1096, 24, 10),
        temaScript(1118, 72),
        serif('event_label', 'tema', (i) => i.eventLabel?.trim() || 'Event Ke-5', 1214, 32),
        dmText('info_dm', 'info', 1256, 40, (ig) => `DM ${ig} untuk daftar`),
      ],
      order: ['bg_base', 'deco', 'logo_lt', 'judul', 'isi', 'piala', 'harga', 'info', 'tema'],
      unitLabels: {
        bg_base: 'Latar', deco: 'Sparkle', logo_lt: 'Logo LT', judul: 'Lockup Laksha Tuah',
        isi: 'Anti Zonk', piala: 'Piala', harga: 'Harga paket', info: 'Info daftar', tema: 'Tema',
      },
    }
  })(),
  // ---- #14 Poster Giveaway v2 ----
  GIVEAWAY_POSTER: (() => {
    const lk = lockup(26, 56, 48, 18)
    const langkah = (idx: number, text: string | ((i: BannerInput) => string)): BannerTextDef => ({
      key: `langkah_${idx}`, unit: 'langkah',
      value: typeof text === 'function' ? text : () => text,
      x: 214, top: 810 + (idx - 1) * 87, align: 'left', family: PLAYFAIR, size: 40,
      color: MAROON_D, maxWidth: 740, minSize: 24, lineHeight: 1.12,
      spans: idx === 1
        ? (i, v) => {
          const ig = igOf(i)
          const at = v.indexOf(ig)
          return at >= 0 ? [{ start: at, end: at + ig.length, color: MAROON, fontWeight: 700 }] : []
        }
        : undefined,
    })
    return {
      type: 'GIVEAWAY_POSTER' as const, width: 1080, height: 1350, bg: RESMI.bg,
      artwork: [
        bgArt(), ...lk.artwork,
        pialaArt('piala_kiri', 148, 458, 168),
        pialaArt('piala_kanan', 764, 458, 168),
        pialaArt('piala', 430, 398, 220),
      ],
      decor: [
        sparkles([[110, 430, 28], [928, 420, 26], [150, 700, 22], [900, 705, 24]]),
        flourish('flourish_judul', 'isi', 380, 400),
        halo(540, 549, 160),
        {
          key: 'langkah_nomor', unit: 'langkah',
          make: () => [1, 2, 3].flatMap((n) => {
            const top = 810 + (n - 1) * 87
            const objs: fabric.Object[] = [
              deco(new fabric.Text(String(n), {
                left: 155, top: top - 4, originX: 'center', fontFamily: PLAYFAIR,
                fontWeight: 400, fontSize: 44, fill: MAROON, lineHeight: 1.05,
              }), `langkah_${n}_nomor`),
              deco(new fabric.Text('♥', {
                left: 188, top: top + 14, originX: 'center', fontFamily: PLAYFAIR,
                fontSize: 20, fill: GOLD, lineHeight: 1.2,
              }), `langkah_${n}_nomor`),
            ]
            if (n > 1) {
              objs.push(deco(new fabric.Rect({
                left: 170, top: top - 22, width: 740, height: 2, fill: GOLD, opacity: 0.8,
              }), 'langkah_garis'))
            }
            return objs
          }),
        },
      ],
      texts: [
        ...lk.texts,
        serif('judul', 'isi', 'GIVEAWAY', 172, 108, { letterSpacing: 5, x: CX + 2.5, lineHeight: 1.06 }),
        script('sub_giveaway', 'isi', 'Ikuti & Menangkan', 286, 66),
        serif('angka_3', 'hadiah', '3', 724, 78, {
          x: CX, align: 'left', color: GOLD_DARK, maxWidth: 120, lineHeight: 1.12,
          pair: 'piala_marmer', pairGap: 18,
        }),
        serif('label_piala', 'hadiah', 'PIALA MARMER', 736, 62, {
          x: CX, align: 'left', letterSpacing: 3, maxWidth: 640, lineHeight: 1.12,
          pair: 'piala_marmer', pairGap: 18,
        }),
        langkah(1, (i) => `Follow Instagram ${igOf(i)}`),
        langkah(2, 'Daftar & kirim foto terbaikmu'),
        langkah(3, 'Ajak teman like & komen fotomu'),
        label('label_tema', 'tema', 'TEMA', 1060, 24, 10),
        temaScript(1086, 72),
        serif('event_label', 'tema', (i) => i.eventLabel?.trim() || 'Event Ke-5', 1191, 32),
        dmText('footer', 'info', 1240, 38, (ig) => `DM Instagram ${ig}`),
      ],
      order: ['bg_base', 'deco', 'logo_lt', 'judul', 'isi', 'piala', 'hadiah', 'langkah', 'tema', 'info'],
      unitLabels: {
        bg_base: 'Latar', deco: 'Sparkle', logo_lt: 'Logo LT', judul: 'Lockup Laksha Tuah',
        isi: 'Giveaway', piala: 'Piala', hadiah: 'Hadiah piala marmer',
        langkah: 'Langkah ikut', tema: 'Tema', info: 'Info DM',
      },
    }
  })(),
  // ---- #15 Banner Penutup v2 ----
  CLOSE_BANNER: (() => {
    const lk = lockup(30, 66, 54, 20)
    return {
      type: 'CLOSE_BANNER' as const, width: 1080, height: 1350, bg: RESMI.bg,
      artwork: [bgArt(), ...lk.artwork],
      decor: [
        sparkles([[104, 356, 28], [934, 356, 28], [128, 760, 22], [914, 760, 22], [150, 1050, 20], [896, 1050, 20]]),
        ribbonDecor(330, 188, 420, 62, 38),
        flourish('flourish_judul', 'isi', 541, 440, 26),
        flourish('flourish_pengumuman', 'pengumuman', 1102, 360),
      ],
      texts: [
        ...lk.texts,
        ribbonText(196, 38),
        serif('tutup_1', 'isi', 'PENDAFTARAN', 268, 88, { letterSpacing: 4, x: CX + 2, lineHeight: 1.08 }),
        serif('tutup_2', 'isi', '♥ DITUTUP ♥', 363, 138, {
          color: MAROON, letterSpacing: 10, x: CX + 5, lineHeight: 1.1,
          spans: (_i, v) => [...v.matchAll(/♥/g)].map((m) => ({
            start: m.index, end: m.index + 1, color: GOLD, fontSize: 44, deltaY: -34,
          })),
        }),
        serif('terima_kasih', 'isi', 'Terima kasih atas partisipasinya', 586, 44, { weight: 400 }),
        label('label_tema', 'tema', 'TEMA', 662, 28, 13),
        temaScript(688, 142),
        serif('event_label', 'tema', (i) => i.eventLabel?.trim() || 'Event Ke-5', 870, 34),
        label('pengumuman_label', 'pengumuman', 'PENGUMUMAN PEMENANG', 922, 36, 7, CX, 'center', MAROON),
        serif('pengumuman_tanggal', 'pengumuman', (i) => i.tanggal?.trim() || '', 978, 88, { lineHeight: 1.14 }),
        serif('sampai_jumpa', 'info', 'Sampai jumpa di event berikutnya!', 1128, 42, { weight: 400 }),
        dmText('footer', 'info', 1240, 38, (ig) => `DM Instagram ${ig}`),
      ],
      order: ['bg_base', 'deco', 'logo_lt', 'judul', 'pita', 'isi', 'tema', 'pengumuman', 'info'],
      unitLabels: {
        bg_base: 'Latar', deco: 'Sparkle', logo_lt: 'Logo LT', judul: 'Lockup Laksha Tuah',
        pita: 'Pita Baby & Kids', isi: 'Pendaftaran ditutup', tema: 'Tema',
        pengumuman: 'Pengumuman pemenang', info: 'Penutup & DM',
      },
    }
  })(),
}

/**
 * Daftar syarat dinamis: jumlah butir dari data (default 8), font
 * mengecil bertahap (34→20) + padding menyesuaikan supaya seluruh
 * butir muat di area 400–1236 tanpa overflow menabrak footer.
 * `measure` di-inject dari canvas asli (lebar Playfair per ukuran).
 */
function syaratList(
  input: BannerInput,
  measure: (text: string, fontSize: number) => number,
): { texts: BannerTextDef[]; decor: BannerDecorDef[] } {
  const items = (input.syarat?.map((s) => s.trim()).filter(Boolean).length
    ? input.syarat.map((s) => s.trim()).filter(Boolean)
    : SYARAT_DEFAULT)
  const AREA_TOP = 400
  const AREA_H = 836
  const TEXT_W = 826
  const wrapCount = (text: string, size: number): number => {
    const words = text.split(/\s+/).filter(Boolean)
    let lines = 1
    let cur = ''
    for (const w of words) {
      const next = cur ? `${cur} ${w}` : w
      if (cur && measure(next, size) > TEXT_W) { lines++; cur = w } else cur = next
    }
    return lines
  }
  let size = 34
  let pad = 16
  for (const cand of [34, 32, 30, 28, 26, 24, 22, 20]) {
    const total = items.reduce((sum, t) => sum + Math.max(46 * 1.45, wrapCount(t, cand) * cand * 1.24) + 16, 0)
    size = cand
    if (total <= AREA_H) break
    if (cand === 20) {
      const content = items.reduce((sum, t) => sum + Math.max(46 * 1.45, wrapCount(t, cand) * cand * 1.24), 0)
      pad = Math.max(4, Math.floor((AREA_H - content) / Math.max(1, items.length)))
    }
  }
  const numSize = Math.max(30, Math.round(46 * (size / 34)))
  const texts: BannerTextDef[] = []
  const rows: { n: number; top: number; hairline: boolean }[] = []
  let y = AREA_TOP
  items.forEach((isi, idx) => {
    const lines = wrapCount(isi, size)
    const rowH = Math.max(numSize * 1.45, lines * size * 1.24) + pad
    rows.push({ n: idx + 1, top: y, hairline: idx > 0 })
    texts.push({
      key: `syarat_${idx + 1}`, unit: 'isi', value: () => isi,
      x: 166, top: y + pad / 2 + 5, align: 'left', family: PLAYFAIR, size,
      color: INK, maxWidth: TEXT_W, minSize: Math.max(16, size - 6),
      lineHeight: 1.24, wrap: true, maxLines: 6,
    })
    y += rowH
  })
  return {
    texts,
    decor: [{
      key: 'syarat_nomor', unit: 'isi',
      make: () => rows.flatMap((r) => [
        ...(r.hairline ? [hairline('syarat_garis', r.top)] : []),
        ...nomorDecor(`syarat_${r.n}_nomor`, r.n, 117, r.top + pad / 2, numSize),
      ]),
    }],
  }
}

/**
 * Daftar kriteria dinamis: jumlah dari data (default 5 berbobot),
 * skala font/padding menyesuaikan area 398–1236 tanpa overflow.
 * Persen tipografi terbuka besar maroon + % emas (span).
 */
function kriteriaList(input: BannerInput): { texts: BannerTextDef[]; decor: BannerDecorDef[] } {
  const tema = input.tema?.trim() || 'Bintang Kecil'
  const items = input.kriteria?.filter((k) => k.nama.trim()).length
    ? input.kriteria.filter((k) => k.nama.trim())
    : kriteriaDefault(tema)
  const AREA_TOP = 398
  const AREA_H = 838
  const scale = Math.min(1, AREA_H / Math.max(1, items.length * 162.5))
  const namaSize = Math.max(24, Math.round(42 * scale))
  const descSize = Math.max(20, Math.round(34 * scale))
  const pctSize = Math.max(40, Math.round(80 * scale))
  const numSize = Math.max(28, Math.round(46 * scale))
  const pad = Math.max(10, Math.round(34 * scale))
  const contentH = namaSize * 1.15 + 4 + descSize * 1.24
  const rowH = AREA_H / Math.max(1, items.length)
  const texts: BannerTextDef[] = []
  const rows: { n: number; top: number; hairline: boolean }[] = []
  items.forEach((k, idx) => {
    const top = AREA_TOP + idx * rowH
    const innerTop = top + Math.max(pad, (rowH - contentH) / 2)
    rows.push({ n: idx + 1, top, hairline: idx > 0 })
    const bobot = /%$/.test(k.bobot.trim()) ? k.bobot.trim() : `${k.bobot.trim()}%`
    texts.push(
      {
        key: `kriteria_${idx + 1}_nama`, unit: 'isi', value: () => k.nama.trim().toUpperCase(),
        x: 166, top: innerTop, align: 'left', family: PLAYFAIR, weight: 400, size: namaSize,
        color: MAROON_D, maxWidth: 600, minSize: Math.max(18, namaSize - 12),
        letterSpacing: 2, lineHeight: 1.15, wrap: true, maxLines: 2,
      },
      {
        key: `kriteria_${idx + 1}_desc`, unit: 'isi',
        value: () => k.desc.trim(),
        x: 166, top: innerTop + namaSize * 1.15 + 4, align: 'left', family: PLAYFAIR,
        size: descSize, color: INK, maxWidth: 600, minSize: Math.max(15, descSize - 8),
        lineHeight: 1.24, wrap: true, maxLines: 3,
      },
      {
        key: `kriteria_${idx + 1}_bobot`, unit: 'isi', value: () => bobot,
        x: 992, top: top + (rowH - pctSize) / 2, align: 'right', family: PLAYFAIR,
        weight: 400, size: pctSize, color: MAROON, maxWidth: 220,
        minSize: Math.max(28, pctSize - 24), lineHeight: 1.0,
        spans: (_i, v) => [{
          start: v.indexOf('%'), end: v.length, color: GOLD_DARK,
          fontSize: Math.round(pctSize * 0.55), deltaY: Math.round(pctSize * 0.18),
        }],
      },
    )
  })
  return {
    texts,
    decor: [{
      key: 'kriteria_nomor', unit: 'isi',
      make: () => rows.flatMap((r) => [
        ...(r.hairline ? [hairline('kriteria_garis', r.top)] : []),
        ...nomorDecor(`kriteria_${r.n}_nomor`, r.n, 117,
          r.top + (rowH - numSize * 1.45) / 2, numSize),
      ]),
    }],
  }
}

/** Unit teks yang bisa di-override font-nya lewat layerFonts. */
export const bannerTextUnits = (type: BannerType): string[] =>
  [...new Set(BANNER_DEFS[type].texts.map((t) => t.key))]

/**
 * Tata teks satu def banner: baris eksplisit (\n) dipertahankan;
 * wrap membungkus kata ke maxWidth; maxLines>1 tanpa wrap memecah
 * seimbang di spasi; mengecil dari size sampai muat (lantai
 * minSize). `measure` di-inject agar logika murni teruji tanpa canvas.
 */
export const bannerTextLayout = (
  def: BannerTextDef,
  value: string,
  measure: (text: string, fontSize: number) => number = (t, s) => t.length * s * 0.46,
): { lines: string[]; fontSize: number } => {
  const explicit = (value || '').split('\n').map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean)
  if (!explicit.length) return { lines: [''], fontSize: def.size }
  const maxLines = def.maxLines ?? 1
  const fits = (lines: string[], size: number) => lines.every((l) => measure(l, size) <= def.maxWidth)
  const wrapLines = (size: number): string[] => {
    const out: string[] = []
    for (const para of explicit) {
      let cur = ''
      for (const w of para.split(' ')) {
        const next = cur ? `${cur} ${w}` : w
        if (cur && measure(next, size) > def.maxWidth) { out.push(cur); cur = w } else cur = next
      }
      if (cur) out.push(cur)
    }
    return out
  }
  for (let size = def.size; size >= def.minSize; size -= Math.max(2, Math.round(def.size / 24))) {
    if (def.wrap) {
      const lines = wrapLines(size)
      if (lines.length <= maxLines && fits(lines, size)) return { lines, fontSize: size }
      continue
    }
    if (fits(explicit, size) && explicit.length <= maxLines) return { lines: explicit, fontSize: size }
    if (explicit.length === 1 && maxLines > 1) {
      const words = explicit[0].split(' ')
      if (words.length > 1) {
        let best: [string, string] | null = null
        let bestDiff = Infinity
        for (let i = 1; i < words.length; i++) {
          const a = words.slice(0, i).join(' ')
          const b = words.slice(i).join(' ')
          const diff = Math.abs(measure(a, size) - measure(b, size))
          if (diff < bestDiff) { bestDiff = diff; best = [a, b] }
        }
        if (best && fits(best, size)) return { lines: best, fontSize: size }
      }
    }
  }
  return { lines: def.wrap ? wrapLines(def.minSize) : explicit, fontSize: def.minSize }
}

const canvasMeasure = (family: string, weight: number) => (text: string, fontSize: number): number => {
  try {
    const c = document.createElement('canvas')
    const ctx = c.getContext('2d')
    if (!ctx) return text.length * fontSize * 0.46
    ctx.font = `${weight} ${fontSize}px ${family}`
    return ctx.measureText(text).width
  } catch {
    return text.length * fontSize * 0.46
  }
}

export interface ProtoBannerHandle {
  canvas: fabric.Canvas
  def: BannerDef
  bgRect: fabric.Rect
  artwork: Record<string, fabric.Image>
  texts: Record<string, fabric.Text>
  /** Def teks yang benar-benar dibangun (daftar dinamis bisa beda dari def.texts). */
  textDefs: BannerTextDef[]
  /** Dekor vektor per unit (pita/flourish/sparkle/nomor/hairline). */
  decorObjs: { unit: string; obj: fabric.Object }[]
  layerOrder: string[]
  hiddenUnits: Set<string>
  input: BannerInput
  dispose: () => void
}

const makeText = (def: BannerTextDef, input: BannerInput): fabric.Text => {
  const override = input.layerFonts?.[def.key]
  const family = override ? fontStackForFamily(override) : def.family
  const value = def.value(input)
  const baseMeasure = canvasMeasure(family, def.weight ?? 400)
  const measure = (text: string, size: number): number =>
    baseMeasure(text, size)
    + (def.letterSpacing ? def.letterSpacing * (size / def.size) * text.length : 0)
    + (def.strokeWidth ? def.strokeWidth * (size / def.size) * 2 : 0)
  const layout = bannerTextLayout(def, value, measure)
  const scale = layout.fontSize / def.size
  const t = new fabric.Text(layout.lines.join('\n'), {
    left: def.x, top: def.top,
    originX: def.align === 'center' ? 'center' : def.align === 'right' ? 'right' : 'left',
    textAlign: def.align === 'right' ? 'right' : def.align,
    fontFamily: family, fontSize: layout.fontSize, fontWeight: def.weight ?? 400,
    fill: def.color, lineHeight: def.lineHeight ?? 1.16,
    charSpacing: def.letterSpacing ? Math.round((def.letterSpacing / def.size) * 1000) : 0,
    ...(def.strokeWidth
      ? { stroke: def.color, strokeWidth: def.strokeWidth * scale, paintFirst: 'stroke' as const }
      : {}),
    selectable: false, evented: false,
  })
  // Span gaya per karakter pada baris pertama (nilai satu baris).
  if (def.spans && layout.lines.length === 1) {
    const styles: Record<number, Record<number, object>> = { 0: {} }
    for (const span of def.spans(input, layout.lines[0])) {
      for (let c = Math.max(0, span.start); c < Math.min(layout.lines[0].length, span.end); c++) {
        styles[0][c] = {
          ...(span.color ? { fill: span.color } : {}),
          ...(span.fontSize ? { fontSize: Math.round(span.fontSize * scale) } : {}),
          ...(span.fontWeight ? { fontWeight: span.fontWeight } : {}),
          ...(span.deltaY ? { deltaY: Math.round(span.deltaY * scale) } : {}),
        }
      }
    }
    t.set('styles', styles as fabric.Text['styles'])
    t.initDimensions()
  }
  ;(t as ProtoObject).__kind = def.key
  return t
}

/** Rata tengah kelompok pair (lockup / "3 PIALA MARMER") pada sumbu 540. */
const centerPairs = (defs: BannerTextDef[], texts: Record<string, fabric.Text>): void => {
  const groups = new Map<string, BannerTextDef[]>()
  for (const d of defs) {
    if (!d.pair) continue
    groups.set(d.pair, [...(groups.get(d.pair) ?? []), d])
  }
  for (const members of groups.values()) {
    const widths = members.map((d) => texts[d.key]?.width ?? 0)
    const gap = members[0].pairGap ?? 14
    const total = widths.reduce((a, b) => a + b, 0) + gap * (members.length - 1)
    let x = CX - total / 2
    members.forEach((d, i) => {
      texts[d.key]?.set({ left: x, originX: 'left' })
      x += widths[i] + gap
    })
  }
}

export const buildProtoBanner = (
  canvas: fabric.Canvas,
  type: BannerType,
  input: BannerInput,
  artwork: Record<string, fabric.Image> = {},
  doc?: ProtoBannerDoc,
): ProtoBannerHandle => {
  const def = BANNER_DEFS[type]
  canvas.backgroundColor = def.bg
  const bgRect = deco(new fabric.Rect({ left: 0, top: 0, width: def.width, height: def.height, fill: def.bg }), 'bg')
  canvas.add(bgRect)
  if (artwork.bg_base) bgRect.visible = false

  // Daftar dinamis syarat/kriteria menggantikan teks/dekor statis def.
  let textDefs = def.texts
  let decorDefs = def.decor
  if (type === 'TERMS_SLIDE') {
    const list = syaratList(input, canvasMeasure(PLAYFAIR, 400))
    const head = def.texts.filter((t) => !t.key.startsWith('syarat_'))
    const footer = head.filter((t) => t.key === 'footer')
    textDefs = [...head.filter((t) => t.key !== 'footer'), ...list.texts, ...footer]
    decorDefs = [...def.decor.filter((d) => d.key !== 'syarat_nomor'), ...list.decor]
  } else if (type === 'CRITERIA_SLIDE') {
    const list = kriteriaList(input)
    const head = def.texts.filter((t) => !t.key.startsWith('kriteria_'))
    const footer = head.filter((t) => t.key === 'footer')
    textDefs = [...head.filter((t) => t.key !== 'footer'), ...list.texts, ...footer]
    decorDefs = [...def.decor.filter((d) => d.key !== 'kriteria_nomor'), ...list.decor]
  }

  const decorObjs: { unit: string; obj: fabric.Object }[] = []
  for (const d of decorDefs) {
    for (const obj of d.make(input)) {
      decorObjs.push({ unit: d.unit, obj })
      canvas.add(obj)
    }
  }
  const artworkObjs: Record<string, fabric.Image> = {}
  for (const a of def.artwork) {
    const img = artwork[a.key]
    if (!img) continue
    img.set({
      left: a.left, top: a.top,
      scaleX: a.width / (img.width || a.width),
      scaleY: a.height / (img.height || a.height),
      selectable: false, evented: false,
    })
    ;(img as ProtoObject).__kind = a.key
    artworkObjs[a.key] = img
    canvas.add(img)
  }
  const texts: Record<string, fabric.Text> = {}
  for (const t of textDefs) {
    texts[t.key] = makeText(t, input)
    canvas.add(texts[t.key])
  }
  centerPairs(textDefs, texts)
  const handle: ProtoBannerHandle = {
    canvas, def, bgRect, artwork: artworkObjs,
    texts, textDefs, decorObjs, layerOrder: [...def.order],
    hiddenUnits: new Set(doc?.hiddenUnits ?? []),
    input, dispose: () => { canvas.dispose() },
  }
  if (doc?.layerOrder?.length) {
    const known = doc.layerOrder.filter((k) => def.order.includes(k))
    handle.layerOrder = [...known, ...def.order.filter((k) => !known.includes(k))]
  }
  applyBannerLayerOrder(handle)
  return handle
}

export const bannerUnitObjs = (h: ProtoBannerHandle, key: string): fabric.Object[] => {
  if (key === 'bg_base') return h.artwork.bg_base ? [h.artwork.bg_base] : [h.bgRect]
  const decorObjs = h.decorObjs.filter((d) => d.unit === key).map((d) => d.obj)
  const arts = h.def.artwork.filter((a) => a.unit === key).flatMap((a) => (h.artwork[a.key] ? [h.artwork[a.key]] : []))
  const texts = h.textDefs.filter((t) => t.unit === key).map((t) => h.texts[t.key])
  return [...decorObjs, ...arts, ...texts]
}

export const applyBannerLayerOrder = (h: ProtoBannerHandle): void => {
  const ordered: fabric.Object[] = []
  for (const key of h.layerOrder) {
    for (const o of bannerUnitObjs(h, key)) {
      o.visible = !h.hiddenUnits.has(key)
      ordered.push(o)
    }
  }
  ordered.forEach((o, i) => h.canvas.moveTo(o, i))
  h.canvas.requestRenderAll()
}

/** Ganti tema live di editor: bangun ulang tema (+ desc kriteria default). */
export const setBannerTema = (h: ProtoBannerHandle, tema: string): void => {
  h.input = { ...h.input, tema }
  const keys = h.textDefs
    .filter((t) => t.key === 'tema_event' || (!h.input.kriteria && /^kriteria_\d+_desc$/.test(t.key)))
    .map((t) => t.key)
  for (const key of keys) {
    const def = h.textDefs.find((t) => t.key === key)
    if (!def) continue
    // Desc kriteria default menyebut tema: segarkan nilai def-nya.
    const fresh = def.key.startsWith('kriteria_')
      ? { ...def, value: () => kriteriaDefault(tema)[Number(def.key.split('_')[1]) - 1]?.desc ?? def.value(h.input) }
      : def
    const idx = h.textDefs.indexOf(def)
    if (idx >= 0) h.textDefs[idx] = fresh
    const old = h.texts[key]
    const obj = makeText(fresh, h.input)
    h.canvas.remove(old)
    h.texts[key] = obj
    h.canvas.add(obj)
  }
  centerPairs(h.textDefs, h.texts)
  applyBannerLayerOrder(h)
}
