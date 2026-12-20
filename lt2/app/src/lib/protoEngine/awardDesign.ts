/**
 * Desain RESMI E-Sertifikat + Stiker Piala 1/2/4 Kaki (set resmi
 * 2026-12-20 #5–8, bahasa desain §4–5): turunan poster pemenang —
 * lockup LT kecil, predikat serif maroon melengkung mengikuti arch
 * (sertifikat + stiker 1 kaki) / lurus besar (stiker 2/4 kaki, kolom
 * kanan terbuka tanpa panel), foto arch besar dominan, plakat nama
 * maroon sudut bertingkat trim emas menimpa tepi bawah arch, tema
 * script tebal, dasar putih bersih floral burgundy-blush sudut.
 * "Kaki" = kaki alas piala fisik: label saja, TIDAK menggambar piala
 * sebanyak kaki. Geometri persis generator resmi kerja/buat-05-v4.py,
 * buat-06-v3.py, buat-07-v2.py, buat-08-v2.py.
 *
 * Artwork raster hanya plate latar floral + logo LT tint emas + piala
 * realistis sertifikat dari public/templates/resmi/ (plate-*.png,
 * lt-gold.png, piala.png); arch/plakat/flourish vektor Fabric.
 * Loader render.ts mengambil dari templates/ + file ini.
 *
 * Token data asli: nama, predikat, tema, kategori, nomor, usia,
 * domisili, event, tanggal (sertifikat). Contoh "Bintang Kecil /
 * Aisyah" hanya pratinjau, tidak di-hardcode.
 */
import { fabric } from 'fabric'
import type { PhotoFit, TemplateType } from '../../types'
import type { ProtoObject } from './frameDesign'
import { fontStackForFamily } from './fonts'

export type AwardType = 'E_CERTIFICATE' | 'TROPHY_STICKER_1_LEG' | 'TROPHY_STICKER_2_LEGS' | 'TROPHY_STICKER_4_LEGS'
export const AWARD_TYPES: AwardType[] = ['E_CERTIFICATE', 'TROPHY_STICKER_1_LEG', 'TROPHY_STICKER_2_LEGS', 'TROPHY_STICKER_4_LEGS']
export const isAwardType = (type: TemplateType): type is AwardType => (AWARD_TYPES as string[]).includes(type)

export interface AwardInput {
  photoDataUrl?: string
  photoId?: string
  name: string
  predicate: string
  nomor?: string
  kategori?: string
  tema?: string
  usia?: string
  domisili?: string
  /** Tanggal pengumuman terformat (sertifikat), mis. "9 Januari 2027". */
  tanggal?: string
  /** Label event footer, mis. "Event Ke-5". */
  eventLabel?: string
  layerFonts?: Record<string, string>
  photoFit?: PhotoFit
}

export interface ProtoAwardDoc {
  layerOrder?: string[]
  hiddenUnits?: string[]
  lockedUnits?: string[]
}

export interface AwardArtworkDef { key: string; file: string; left: number; top: number; width: number; height: number; unit: string }
export interface AwardTextDef {
  key: string
  unit: string
  value: (input: AwardInput) => string
  /** x = tengah bila align center, tepi kiri bila align left. */
  x: number
  /** top = tengah vertikal teks (originY center) pada desain resmi. */
  top: number
  align: 'center' | 'left'
  family: string
  weight?: number
  size: number
  color: string
  maxWidth: number
  minSize: number
  /** Pecah maks N baris (nama plakat 2 baris). */
  maxLines?: number
  lineHeight?: number
  /** Spasi antar huruf px pada ukuran penuh (letterspaced resmi). */
  spacingPx?: number
  /** Stroke penebal script tema (Great Vibes ditebalkan). */
  strokeWidth?: number
  /** Rasio lebar baris 1 : baris 2 saat nama dipecah 2 baris. */
  splitRatio?: number
  /** Teks bayangan engraved (tiket grid): salinan gelap bergeser. */
  shadowDy?: number
}

export interface AwardDef {
  type: AwardType
  width: number
  height: number
  bg: string
  photo: { x: number; y: number; w: number; h: number; shape: 'arch'; radius?: number }
  photoRequired: boolean
  artwork: AwardArtworkDef[]
  texts: AwardTextDef[]
  /** Unit layer bawah → atas (editor + PSD). */
  order: string[]
  unitLabels: Record<string, string>
}

/** Palet resmi (sampel piksel poster pemenang + frame v14). */
export const RESMI = {
  bg: '#fffdf8',
  maroon: '#7c1d3e',      // arch/plakat poster pemenang
  maroonDark: '#600818',  // maroon tua tiket/plakat frame
  maroonTicket: '#6a0a1a',
  gold: '#ac7c2f',        // emas antik trim/sparkle/hati
  paleGold: '#f3d894',    // teks di atas maroon
  ink: '#46343a',
}
export const PF = '"Playfair Display", serif'
export const GV = '"Great Vibes", cursive'

export const titleCaseCategory = (v?: string): string => {
  const s = (v ?? '').trim()
  if (!s) return ''
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase()
}
export const certNomor = (v?: string): string => (v ?? '').replace(/^#/, '')
/** Nomor tampil resmi "#001" dari token asli (apa pun format masuknya). */
export const displayNomor = (v?: string): string => {
  const n = certNomor((v ?? '').trim())
  return n ? `#${n.padStart(3, '0')}` : ''
}
const eventKe = (label?: string): string => {
  const n = /(\d+)\s*$/.exec((label ?? '').trim())?.[1]
  return n ? `EVENT KE-${n}` : ''
}
const usiaDomisili = (i: AwardInput): string => {
  const usia = (i.usia ?? '').trim().replace(/^usia\s*:\s*/i, '')
  const dom = (i.domisili ?? '').trim().replace(/^domisili\s*:\s*/i, '')
  return [usia ? `Usia ${usia}` : '', dom].filter(Boolean).join(' · ')
}
const nomorKategori = (i: AwardInput): string =>
  [displayNomor(i.nomor), (i.kategori ?? '').trim().toUpperCase()].filter(Boolean).join('  ')

const art = (key: string, file: string, left: number, top: number, width: number, height: number, unit: string): AwardArtworkDef =>
  ({ key, file, left, top, width, height, unit })

type T = AwardTextDef
const txt = (t: T): T => t

/** Teks lockup (wordmark + PHOTO CONTEST) — x dirapikan saat build. */
const lockupTexts = (cx: number, wordSize: number, wordY: number, pcSize: number, pcSpacing: number, pcY: number): T[] => [
  txt({ key: 'judul_laksha', unit: 'judul', value: () => 'Laksha ', x: cx, top: wordY, align: 'center', family: PF, size: wordSize, color: RESMI.gold, maxWidth: wordSize * 5, minSize: wordSize }),
  txt({ key: 'judul_tuah', unit: 'judul', value: () => 'Tuah', x: cx, top: wordY, align: 'center', family: PF, size: wordSize, color: RESMI.maroonDark, maxWidth: wordSize * 3, minSize: wordSize }),
  txt({ key: 'subjudul', unit: 'judul', value: () => 'PHOTO CONTEST', x: cx, top: pcY, align: 'center', family: PF, weight: 700, size: pcSize, color: RESMI.maroonDark, maxWidth: pcSize * 16, minSize: pcSize, spacingPx: pcSpacing }),
]

const ORDER = ['bg_base', 'logo_lt', 'deco', 'frame_foto', 'photo', 'frame_front', 'judul', 'predikat', 'nama', 'data', 'tema', 'ttd', 'footer']
const LABELS: Record<string, string> = {
  bg_base: 'Latar floral', logo_lt: 'Logo LT', deco: 'Dekorasi', frame_foto: 'Bingkai arch',
  photo: 'Foto', frame_front: 'Plakat nama', judul: 'Judul', predikat: 'Predikat',
  nama: 'Nama pemenang', data: 'Data pemenang', tema: 'Tema', ttd: 'Tanda tangan', footer: 'Footer',
}

export const AWARD_DEFS: Record<AwardType, AwardDef> = {
  E_CERTIFICATE: {
    type: 'E_CERTIFICATE', width: 2480, height: 3508, bg: RESMI.bg,
    photo: { x: 394, y: 942, w: 1692, h: 1406, shape: 'arch' },
    photoRequired: false,
    artwork: [
      art('bg_base', 'resmi/plate-sertifikat.png', 0, 0, 2480, 3508, 'bg_base'),
      art('logo_lt', 'resmi/lt-gold.png', 1157, 52, 166, 132, 'logo_lt'),
      art('piala', 'resmi/piala.png', 1140, 2978, 201, 300, 'deco'),
    ],
    texts: [
      ...lockupTexts(1240, 96, 252, 36, 15, 338),
      txt({ key: 'judul', unit: 'judul', value: () => 'SERTIFIKAT', x: 1240, top: 498, align: 'center', family: PF, size: 206, color: RESMI.maroon, maxWidth: 2140, minSize: 110, spacingPx: 26 }),
      txt({ key: 'label_sertifikat', unit: 'judul', value: () => 'E-SERTIFIKAT · PIAGAM PENGHARGAAN', x: 1240, top: 632, align: 'center', family: PF, weight: 700, size: 50, color: RESMI.gold, maxWidth: 2000, minSize: 30, spacingPx: 11 }),
      txt({ key: 'diberikan', unit: 'judul', value: () => 'Diberikan kepada', x: 1240, top: 718, align: 'center', family: GV, size: 92, color: RESMI.maroon, maxWidth: 1100, minSize: 54, strokeWidth: 2 }),
      txt({ key: 'predikat_juara', unit: 'predikat', value: (i) => (i.predicate || 'JUARA UMUM').toUpperCase(), x: 1240, top: 820, align: 'center', family: PF, size: 150, color: RESMI.maroon, maxWidth: 1900, minSize: 60 }),
      txt({ key: 'nama_anak', unit: 'nama', value: (i) => i.name || 'Nama Peserta', x: 1240, top: 2366, align: 'center', family: PF, size: 146, color: RESMI.paleGold, maxWidth: 1560, minSize: 62, maxLines: 2, lineHeight: 1.1, splitRatio: 1.9 }),
      txt({ key: 'prestasi', unit: 'data', value: (i) => /^(peserta|sertifikat partisipasi)$/i.test((i.predicate || '').trim()) ? 'atas partisipasinya dalam Lomba Foto Anak Laksha Tuah' : 'atas prestasinya dalam Lomba Foto Anak Laksha Tuah', x: 1240, top: 2656, align: 'center', family: PF, size: 64, color: RESMI.ink, maxWidth: 2100, minSize: 38 }),
      txt({ key: 'label_tema', unit: 'tema', value: () => 'TEMA', x: 1240, top: 2774, align: 'center', family: PF, weight: 700, size: 44, color: RESMI.gold, maxWidth: 500, minSize: 44, spacingPx: 20 }),
      txt({ key: 'tema_event', unit: 'tema', value: (i) => i.tema || '', x: 1240, top: 2894, align: 'center', family: GV, size: 172, color: RESMI.maroon, maxWidth: 980, minSize: 72, strokeWidth: 3 }),
      txt({ key: 'label_kategori', unit: 'data', value: () => 'KATEGORI', x: 680, top: 3064, align: 'center', family: PF, weight: 700, size: 46, color: RESMI.gold, maxWidth: 700, minSize: 46, spacingPx: 10 }),
      txt({ key: 'kategori', unit: 'data', value: (i) => titleCaseCategory(i.kategori), x: 680, top: 3168, align: 'center', family: PF, size: 98, color: RESMI.maroon, maxWidth: 760, minSize: 52 }),
      txt({ key: 'label_nomor', unit: 'data', value: () => 'NOMOR PESERTA', x: 1800, top: 3064, align: 'center', family: PF, weight: 700, size: 46, color: RESMI.gold, maxWidth: 820, minSize: 46, spacingPx: 10 }),
      txt({ key: 'nomor_peserta', unit: 'data', value: (i) => displayNomor(i.nomor), x: 1800, top: 3168, align: 'center', family: PF, size: 98, color: RESMI.maroon, maxWidth: 760, minSize: 52 }),
      txt({ key: 'tanggal', unit: 'data', value: (i) => i.tanggal || '', x: 1240, top: 3326, align: 'center', family: PF, size: 68, color: RESMI.maroonDark, maxWidth: 900, minSize: 40 }),
      txt({ key: 'ttd_ketua', unit: 'ttd', value: () => 'Ketua Panitia', x: 660, top: 3342, align: 'center', family: PF, size: 60, color: RESMI.ink, maxWidth: 700, minSize: 60 }),
      txt({ key: 'ttd_juri', unit: 'ttd', value: () => 'Juri', x: 1820, top: 3342, align: 'center', family: PF, size: 60, color: RESMI.ink, maxWidth: 400, minSize: 60 }),
      txt({ key: 'footer', unit: 'footer', value: (i) => `Laksha Tuah Photo Contest${i.eventLabel ? ` — ${i.eventLabel}` : ''}`, x: 1240, top: 3416, align: 'center', family: PF, size: 44, color: '#78605c', maxWidth: 1900, minSize: 30, spacingPx: 3 }),
    ],
    order: ORDER, unitLabels: LABELS,
  },
  TROPHY_STICKER_1_LEG: {
    type: 'TROPHY_STICKER_1_LEG', width: 1200, height: 1600, bg: RESMI.bg,
    photo: { x: 77, y: 299, w: 1046, h: 913, shape: 'arch' },
    photoRequired: true,
    artwork: [
      art('bg_base', 'resmi/plate-stiker1.png', 0, 0, 1200, 1600, 'bg_base'),
      art('logo_lt', 'resmi/lt-gold.png', 571, 14, 58, 46, 'logo_lt'),
    ],
    texts: [
      ...lockupTexts(600, 37, 88, 15, 6, 120),
      txt({ key: 'stiker_label', unit: 'judul', value: () => 'STIKER PIALA — 1 KAKI', x: 600, top: 152, align: 'center', family: PF, weight: 700, size: 21, color: RESMI.gold, maxWidth: 700, minSize: 21, spacingPx: 5 }),
      txt({ key: 'predikat_juara', unit: 'predikat', value: (i) => (i.predicate || 'JUARA UMUM').toUpperCase(), x: 600, top: 240, align: 'center', family: PF, size: 66, color: RESMI.maroon, maxWidth: 1050, minSize: 30 }),
      txt({ key: 'nama_anak', unit: 'nama', value: (i) => i.name || 'Nama Peserta', x: 600, top: 1206, align: 'center', family: PF, size: 68, color: RESMI.paleGold, maxWidth: 820, minSize: 34, maxLines: 2, lineHeight: 1.12, splitRatio: 1.9 }),
      txt({ key: 'label_tema', unit: 'tema', value: () => 'TEMA', x: 600, top: 1314, align: 'center', family: PF, weight: 700, size: 20, color: RESMI.gold, maxWidth: 300, minSize: 20, spacingPx: 9 }),
      txt({ key: 'tema_event', unit: 'tema', value: (i) => i.tema || '', x: 600, top: 1370, align: 'center', family: GV, size: 84, color: RESMI.maroon, maxWidth: 460, minSize: 40, strokeWidth: 2 }),
      txt({ key: 'nomor_peserta', unit: 'data', value: nomorKategori, x: 600, top: 1444, align: 'center', family: PF, size: 42, color: RESMI.maroon, maxWidth: 700, minSize: 26 }),
      txt({ key: 'usia', unit: 'data', value: usiaDomisili, x: 600, top: 1492, align: 'center', family: PF, size: 31, color: RESMI.ink, maxWidth: 1020, minSize: 20 }),
      txt({ key: 'footer', unit: 'footer', value: (i) => `LAKSHA TUAH PHOTO CONTEST${eventKe(i.eventLabel) ? ` — ${eventKe(i.eventLabel)}` : ''}`, x: 600, top: 1562, align: 'center', family: PF, weight: 700, size: 19, color: RESMI.gold, maxWidth: 1050, minSize: 14, spacingPx: 4 }),
    ],
    order: ORDER, unitLabels: LABELS,
  },
  TROPHY_STICKER_2_LEGS: {
    type: 'TROPHY_STICKER_2_LEGS', width: 2400, height: 1200, bg: RESMI.bg,
    photo: { x: 102, y: 67, w: 846, h: 973, shape: 'arch' },
    photoRequired: true,
    artwork: [
      art('bg_base', 'resmi/plate-stiker2.png', 0, 0, 2400, 1200, 'bg_base'),
      art('logo_lt', 'resmi/lt-gold.png', 1665, 44, 71, 56, 'logo_lt'),
    ],
    texts: [
      ...lockupTexts(1700, 46, 140, 18, 7, 182),
      txt({ key: 'stiker_label', unit: 'judul', value: () => 'STIKER PIALA — 2 KAKI', x: 1700, top: 228, align: 'center', family: PF, weight: 700, size: 25, color: RESMI.gold, maxWidth: 800, minSize: 25, spacingPx: 6 }),
      txt({ key: 'predikat_juara', unit: 'predikat', value: (i) => (i.predicate || 'JUARA UMUM').toUpperCase(), x: 1700, top: 392, align: 'center', family: PF, size: 140, color: RESMI.maroon, maxWidth: 1260, minSize: 56, spacingPx: 10 }),
      txt({ key: 'nama_anak', unit: 'nama', value: (i) => i.name || 'Nama Peserta', x: 525, top: 1038, align: 'center', family: PF, size: 66, color: RESMI.paleGold, maxWidth: 730, minSize: 34, maxLines: 2, lineHeight: 1.12, splitRatio: 1.9 }),
      txt({ key: 'label_tema', unit: 'tema', value: () => 'TEMA', x: 1700, top: 556, align: 'center', family: PF, weight: 700, size: 24, color: RESMI.gold, maxWidth: 300, minSize: 24, spacingPx: 11 }),
      txt({ key: 'tema_event', unit: 'tema', value: (i) => i.tema || '', x: 1700, top: 648, align: 'center', family: GV, size: 128, color: RESMI.maroon, maxWidth: 720, minSize: 56, strokeWidth: 2 }),
      txt({ key: 'nomor_peserta', unit: 'data', value: nomorKategori, x: 1700, top: 792, align: 'center', family: PF, size: 62, color: RESMI.maroon, maxWidth: 800, minSize: 34 }),
      txt({ key: 'usia', unit: 'data', value: usiaDomisili, x: 1700, top: 868, align: 'center', family: PF, size: 44, color: RESMI.ink, maxWidth: 1240, minSize: 26 }),
      txt({ key: 'footer', unit: 'footer', value: (i) => `LAKSHA TUAH PHOTO CONTEST${eventKe(i.eventLabel) ? ` — ${eventKe(i.eventLabel)}` : ''}`, x: 1700, top: 1072, align: 'center', family: PF, weight: 700, size: 24, color: RESMI.gold, maxWidth: 1250, minSize: 16, spacingPx: 5 }),
    ],
    order: ORDER, unitLabels: LABELS,
  },
  TROPHY_STICKER_4_LEGS: {
    type: 'TROPHY_STICKER_4_LEGS', width: 3600, height: 1200, bg: RESMI.bg,
    photo: { x: 157, y: 67, w: 846, h: 973, shape: 'arch' },
    photoRequired: true,
    artwork: [
      art('bg_base', 'resmi/plate-stiker4.png', 0, 0, 3600, 1200, 'bg_base'),
      art('logo_lt', 'resmi/lt-gold.png', 2280, 44, 81, 64, 'logo_lt'),
    ],
    texts: [
      ...lockupTexts(2320, 52, 152, 20, 8, 198),
      txt({ key: 'stiker_label', unit: 'judul', value: () => 'STIKER PIALA — 4 KAKI', x: 2320, top: 248, align: 'center', family: PF, weight: 700, size: 28, color: RESMI.gold, maxWidth: 900, minSize: 28, spacingPx: 7 }),
      txt({ key: 'predikat_juara', unit: 'predikat', value: (i) => (i.predicate || 'JUARA UMUM').toUpperCase(), x: 2320, top: 415, align: 'center', family: PF, size: 175, color: RESMI.maroon, maxWidth: 2200, minSize: 64, spacingPx: 14 }),
      txt({ key: 'nama_anak', unit: 'nama', value: (i) => i.name || 'Nama Peserta', x: 580, top: 1038, align: 'center', family: PF, size: 66, color: RESMI.paleGold, maxWidth: 730, minSize: 34, maxLines: 2, lineHeight: 1.12, splitRatio: 1.9 }),
      txt({ key: 'label_tema', unit: 'tema', value: () => 'TEMA', x: 2320, top: 596, align: 'center', family: PF, weight: 700, size: 26, color: RESMI.gold, maxWidth: 300, minSize: 26, spacingPx: 12 }),
      txt({ key: 'tema_event', unit: 'tema', value: (i) => i.tema || '', x: 2320, top: 700, align: 'center', family: GV, size: 165, color: RESMI.maroon, maxWidth: 930, minSize: 64, strokeWidth: 3 }),
      txt({ key: 'nomor_peserta', unit: 'data', value: nomorKategori, x: 2320, top: 852, align: 'center', family: PF, size: 72, color: RESMI.maroon, maxWidth: 900, minSize: 38 }),
      txt({ key: 'usia', unit: 'data', value: usiaDomisili, x: 2320, top: 938, align: 'center', family: PF, size: 50, color: RESMI.ink, maxWidth: 2000, minSize: 30 }),
      txt({ key: 'footer', unit: 'footer', value: (i) => `LAKSHA TUAH PHOTO CONTEST${eventKe(i.eventLabel) ? ` — ${eventKe(i.eventLabel)}` : ''}`, x: 2320, top: 1105, align: 'center', family: PF, weight: 700, size: 27, color: RESMI.gold, maxWidth: 1600, minSize: 18, spacingPx: 6 }),
    ],
    order: ORDER, unitLabels: LABELS,
  },
}

/** Unit teks yang bisa di-override font-nya lewat layerFonts. */
export const awardTextUnits = (type: AwardType): string[] =>
  [...new Set(AWARD_DEFS[type].texts.map((t) => t.key))]

/**
 * Tata teks satu def: mengecil dari size sampai muat maxWidth (lantai
 * minSize); maxLines>1 memecah 2 baris dengan rasio lebar splitRatio.
 * `measure` di-inject agar logika murni teruji tanpa canvas.
 */
export const awardTextLayout = (
  def: AwardTextDef,
  value: string,
  measure: (text: string, fontSize: number) => number = (t, s) => t.length * s * 0.46,
): { lines: string[]; fontSize: number } => {
  const clean = (value || '').trim().replace(/\s+/g, ' ')
  const maxLines = def.maxLines ?? 1
  for (let size = def.size; size >= def.minSize; size -= Math.max(2, Math.round(def.size / 24))) {
    if (maxLines <= 1 || !clean.includes(' ')) {
      if (measure(clean, size) <= def.maxWidth) return { lines: [clean], fontSize: size }
    }
    if (maxLines > 1) {
      const words = clean.split(' ')
      if (words.length > 1) {
        const ratio = def.splitRatio ?? 1
        let best: [string, string] | null = null
        let bestDiff = Infinity
        for (let i = 1; i < words.length; i++) {
          const a = words.slice(0, i).join(' ')
          const b = words.slice(i).join(' ')
          const diff = Math.abs(measure(a, size) - ratio * measure(b, size))
          if (diff < bestDiff) { bestDiff = diff; best = [a, b] }
        }
        if (best && measure(best[0], size) <= def.maxWidth && measure(best[1], size) <= def.maxWidth) {
          return { lines: best, fontSize: size }
        }
      }
    }
  }
  return { lines: [clean], fontSize: def.minSize }
}

export const canvasMeasureResmi = (family: string, weight: number) => (text: string, fontSize: number): number => {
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

export const decoObj = <T extends fabric.Object>(obj: T): T => {
  ;(obj as fabric.Object).set({ selectable: false, evented: false })
  return obj
}

/** Path hati (kurva parametrik generator resmi), pusat cx,cy jari r. */
export const heartPath = (cx: number, cy: number, r: number): string => {
  const pts: string[] = []
  for (let i = 0; i <= 40; i++) {
    const t = (2 * Math.PI * i) / 40
    const x = 16 * Math.sin(t) ** 3
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)
    pts.push(`${i === 0 ? 'M' : 'L'} ${(cx + (x * r) / 16).toFixed(1)} ${(cy - (y * r) / 16).toFixed(1)}`)
  }
  return pts.join(' ') + ' Z'
}
export const heartObj = (cx: number, cy: number, r: number, fill: string): fabric.Path =>
  decoObj(new fabric.Path(heartPath(cx, cy, r), { fill }))

/** Sparkle emas 4 titik generator resmi. */
export const sparkleObj = (cx: number, cy: number, r: number, fill: string = RESMI.gold, opacity = 0.92): fabric.Path => {
  const p: [number, number][] = [
    [cx, cy - r], [cx + r * 0.18, cy - r * 0.18], [cx + r, cy], [cx + r * 0.18, cy + r * 0.18],
    [cx, cy + r], [cx - r * 0.18, cy + r * 0.18], [cx - r, cy], [cx - r * 0.18, cy - r * 0.18],
  ]
  return decoObj(new fabric.Path(p.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x} ${y}`).join(' ') + ' Z', { fill, opacity }))
}

export const lineObj = (x1: number, y1: number, x2: number, y2: number, stroke: string, width: number, opacity = 1): fabric.Line =>
  decoObj(new fabric.Line([x1, y1, x2, y2], { stroke, strokeWidth: width, opacity }))

/** Gradasi maroon permukaan plakat/tiket (stop generator resmi). */
export const maroonGradient = (w: number, h: number, stops: [number, string][]): fabric.Gradient => {
  // Diagonal generator: t = 0,62·x/w + 0,38·y/h. Vektor gradasi Fabric
  // dipilih agar proyeksi titik = t persis.
  const vx = 0.62 / w
  const vy = 0.38 / h
  const len2 = vx * vx + vy * vy
  return new fabric.Gradient({
    type: 'linear', gradientUnits: 'pixels',
    coords: { x1: 0, y1: 0, x2: vx / len2, y2: vy / len2 },
    colorStops: stops.map(([offset, color]) => ({ offset, color })),
  })
}
export const PLAQUE_STOPS: [number, string][] = [
  [0, '#8a2646'], [0.3, '#7c1d3e'], [0.55, '#681430'], [0.8, '#801e3e'], [1, '#5c102a'],
]
export const TICKET_STOPS: [number, string][] = [
  [0, '#7c1d3e'], [0.3, '#6a0a1a'], [0.55, '#600818'], [0.8, '#700e20'], [1, '#580716'],
]

/** Titik sudut bertingkat plakat nama (stepped generator resmi). */
export const steppedPoints = (x: number, y: number, w: number, h: number, step: number): [number, number][] => [
  [x + step, y], [x + w - step, y], [x + w - step, y + step], [x + w, y + step],
  [x + w, y + h - step], [x + w - step, y + h - step], [x + w - step, y + h], [x + step, y + h],
  [x + step, y + h - step], [x, y + h - step], [x, y + step], [x + step, y + step],
]
export const pointsPath = (pts: [number, number][]): string =>
  pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x} ${y}`).join(' ') + ' Z'

/**
 * Plakat nama maroon sudut bertingkat trim emas tipis + garis emas
 * atas/bawah nama + hati sisi (persis poster pemenang).
 */
export const plaqueObjs = (o: {
  x: number; y: number; w: number; h: number; step: number
  trimInset: number; trimStep: number; trimWidth: number
  innerInset: number; innerStep: number
  lineHalf: number; lineInsetY: number; lineWidth: number
  heartInsetX: number; heartR: number; shadowBlur: number; shadowDy: number
}): fabric.Object[] => {
  const plaque = decoObj(new fabric.Path(pointsPath(steppedPoints(o.x, o.y, o.w, o.h, o.step)), {
    fill: maroonGradient(o.w, o.h, PLAQUE_STOPS),
    shadow: new fabric.Shadow({ color: 'rgba(96,8,24,.22)', blur: o.shadowBlur, offsetX: 0, offsetY: o.shadowDy }),
  }))
  const trim = decoObj(new fabric.Path(
    pointsPath(steppedPoints(o.x + o.trimInset, o.y + o.trimInset, o.w - o.trimInset * 2, o.h - o.trimInset * 2, o.trimStep)),
    { fill: 'transparent', stroke: RESMI.gold, strokeWidth: o.trimWidth },
  ))
  const inner = decoObj(new fabric.Path(
    pointsPath(steppedPoints(o.x + o.innerInset, o.y + o.innerInset, o.w - o.innerInset * 2, o.h - o.innerInset * 2, o.innerStep)),
    { fill: 'transparent', stroke: 'rgba(243,216,148,.75)', strokeWidth: Math.max(1, o.trimWidth / 3) },
  ))
  const cx = o.x + o.w / 2
  const cy = o.y + o.h / 2
  return [
    plaque, trim, inner,
    lineObj(cx - o.lineHalf, o.y + o.lineInsetY, cx + o.lineHalf, o.y + o.lineInsetY, 'rgba(243,216,148,.86)', o.lineWidth),
    lineObj(cx - o.lineHalf, o.y + o.h - o.lineInsetY, cx + o.lineHalf, o.y + o.h - o.lineInsetY, 'rgba(243,216,148,.86)', o.lineWidth),
    heartObj(o.x + o.heartInsetX, cy, o.heartR, RESMI.paleGold),
    heartObj(o.x + o.w - o.heartInsetX, cy, o.heartR, RESMI.paleGold),
  ]
}

/** Path arch terisi (setengah lingkaran atas + badan persegi). */
export const archPath = (x: number, y: number, w: number, h: number): string => {
  const cy = y + w / 2
  return `M ${x} ${y + h} L ${x} ${cy} A ${w / 2} ${w / 2} 0 0 1 ${x + w} ${cy} L ${x + w} ${y + h} Z`
}

/**
 * Bingkai arch resmi: lapisan emas luar, maroon, pale-gold dalam
 * (grow generator), foto mengisi kotak inset di dalamnya.
 */
export const archFrameObjs = (photo: { x: number; y: number; w: number; h: number }, inset: number, grows: [number, string][]): fabric.Object[] => {
  const ax = photo.x - inset
  const ay = photo.y - inset
  const aw = photo.w + inset * 2
  const ah = photo.h + inset
  return grows.map(([grow, fill]) => decoObj(new fabric.Path(
    archPath(ax - grow, ay - grow, aw + grow * 2, ah + grow), { fill },
  )))
}

/** Loader artwork resmi dari situs (templates/ + file resmi/...). */
export const loadResmiArtworkDefs = async (
  defs: AwardArtworkDef[],
  loadImage: (source: string) => Promise<fabric.Image>,
): Promise<Record<string, fabric.Image>> => {
  let base = './'
  try {
    const env = (import.meta as unknown as { env?: { BASE_URL?: unknown } }).env
    if (env && typeof env.BASE_URL === 'string' && env.BASE_URL) base = env.BASE_URL
  } catch { /* bukan Vite */ }
  const out: Record<string, fabric.Image> = {}
  await Promise.all(defs.map(async (def) => {
    const res = await fetch(`${base}templates/${def.file}`)
    if (!res.ok) throw new Error(`Artwork ${def.file} tidak dapat dimuat (${res.status}).`)
    const bytes = new Uint8Array(await res.arrayBuffer())
    let bin = ''
    const CHUNK = 0x8000
    for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
    out[def.key] = await loadImage(`data:image/png;base64,${btoa(bin)}`)
  }))
  return out
}

const awardFont = (key: string, fallback: string, layerFonts?: Record<string, string>): string => {
  const override = layerFonts?.[key]
  return override ? fontStackForFamily(override) : fallback
}

/** Objek teks resmi dari def (tengah vertikal, letterspaced, script tebal). */
export const makeResmiText = (
  def: AwardTextDef, value: string, layerFonts?: Record<string, string>,
): fabric.Text => {
  const family = awardFont(def.key, def.family, layerFonts)
  const baseMeasure = canvasMeasureResmi(family, def.weight ?? 400)
  const spacing = def.spacingPx ?? 0
  const measure = (t: string, s: number): number =>
    baseMeasure(t, s) + (spacing * s / def.size) * Math.max(0, t.length - 1)
  const layout = awardTextLayout(def, value, measure)
  const t = new fabric.Text(layout.lines.join('\n'), {
    left: def.x, top: def.top,
    originX: def.align === 'center' ? 'center' : 'left',
    originY: 'center',
    textAlign: def.align,
    fontFamily: family, fontSize: layout.fontSize, fontWeight: def.weight ?? 400,
    fill: def.color, lineHeight: def.lineHeight ?? 1.16,
    charSpacing: spacing ? Math.round((spacing * layout.fontSize / def.size / layout.fontSize) * 1000) : 0,
    ...(def.strokeWidth ? { stroke: def.color, strokeWidth: def.strokeWidth * layout.fontSize / def.size } : {}),
    selectable: false, evented: false,
  })
  ;(t as ProtoObject).__kind = def.key
  return t
}

export interface ProtoAwardHandle {
  canvas: fabric.Canvas
  def: AwardDef
  bgRect: fabric.Rect
  artwork: Record<string, fabric.Image>
  /** Bentuk vektor per unit (arch/plakat/flourish/hati). */
  shapeObjs: Record<string, fabric.Object[]>
  /** Huruf predikat melengkung (sertifikat + stiker 1 kaki). */
  arcTexts: fabric.Text[]
  photo: fabric.Image | null
  photoId: string | null
  texts: Record<string, fabric.Text>
  layerOrder: string[]
  hiddenUnits: Set<string>
  input: AwardInput
  dispose: () => void
}

const ARCH_DEF: Partial<Record<AwardType, { cx: number; cy: number; radius: number; size: number; gap: number; spaceW: number; maxAngle: number }>> = {
  E_CERTIFICATE: { cx: 1240, cy: 1788, radius: 968, size: 150, gap: 62, spaceW: 90, maxAngle: 1.78 },
  TROPHY_STICKER_1_LEG: { cx: 600, cy: 822, radius: 580, size: 66, gap: 26, spaceW: 40, maxAngle: 1.5 },
}

/** Huruf predikat melengkung mengikuti arch (generator resmi). */
export const buildArcTexts = (type: AwardType, predicate: string, layerFonts?: Record<string, string>): fabric.Text[] => {
  const arc = ARCH_DEF[type]
  if (!arc) return []
  const text = (predicate || 'JUARA UMUM').trim().toUpperCase() || 'JUARA UMUM'
  const family = awardFont('predikat_juara', PF, layerFonts)
  const measure = canvasMeasureResmi(family, 400)
  const widthsAt = (size: number): number[] =>
    [...text].map((ch) => (ch === ' ' ? arc.spaceW * size / arc.size : measure(ch, size)))
  let size = arc.size
  const totalAt = (s: number): number =>
    (widthsAt(s).reduce((a, b) => a + b, 0) + arc.gap * (s / arc.size) * (text.length - 1)) / arc.radius
  while (size > 28 && totalAt(size) > arc.maxAngle) size -= Math.max(2, Math.round(arc.size / 24))
  const widths = widthsAt(size)
  const gap = arc.gap * size / arc.size
  let ang = -Math.PI / 2 - totalAt(size) / 2
  const out: fabric.Text[] = []
  ;[...text].forEach((ch, i) => {
    const wch = widths[i]
    const mid = ang + (wch / 2) / arc.radius
    if (ch !== ' ') {
      const t = new fabric.Text(ch, {
        left: arc.cx + arc.radius * Math.cos(mid),
        top: arc.cy + arc.radius * Math.sin(mid),
        originX: 'center', originY: 'center',
        angle: (mid * 180) / Math.PI + 90,
        fontFamily: family, fontSize: size, fontWeight: 400,
        fill: RESMI.maroon, selectable: false, evented: false,
      })
      ;(t as ProtoObject).__kind = 'predikat_juara'
      out.push(t)
    }
    ang += (wch + gap) / arc.radius
  })
  return out
}

/** Bentuk vektor per tipe (arch, plakat, flourish, hati tema/nomor). */
const buildShapes = (type: AwardType): Record<string, fabric.Object[]> => {
  const def = AWARD_DEFS[type]
  if (type === 'E_CERTIFICATE') {
    return {
      frame_foto: archFrameObjs(def.photo, 14, [[30, RESMI.gold], [16, RESMI.maroon], [0, RESMI.paleGold]]),
      frame_front: plaqueObjs({
        x: 250, y: 2180, w: 1980, h: 372, step: 54, trimInset: 8, trimStep: 48, trimWidth: 6,
        innerInset: 30, innerStep: 36, lineHalf: 560, lineInsetY: 42, lineWidth: 3,
        heartInsetX: 132, heartR: 36, shadowBlur: 24, shadowDy: 28,
      }),
      deco: [
        lineObj(1240, 3020, 1240, 3214, RESMI.gold, 3, 0.75),
        decoObj(new fabric.Path(pointsPath([[1240, 3104], [1252, 3116], [1240, 3128], [1228, 3116]]), { fill: RESMI.gold })),
        lineObj(360, 3268, 960, 3268, RESMI.maroon, 4),
        lineObj(1520, 3268, 2120, 3268, RESMI.maroon, 4),
        sparkleObj(1064, 3064, 20), sparkleObj(1416, 3128, 16),
        heartObj(720, 2894, 26, RESMI.gold), heartObj(1760, 2894, 26, RESMI.gold),
      ],
    }
  }
  if (type === 'TROPHY_STICKER_1_LEG') {
    return {
      frame_foto: archFrameObjs(def.photo, 7, [[15, RESMI.gold], [8, RESMI.maroon], [0, RESMI.paleGold]]),
      frame_front: plaqueObjs({
        x: 88, y: 1120, w: 1024, h: 172, step: 28, trimInset: 5, trimStep: 26, trimWidth: 4,
        innerInset: 16, innerStep: 20, lineHalf: 275, lineInsetY: 24, lineWidth: 2,
        heartInsetX: 66, heartR: 18, shadowBlur: 12, shadowDy: 14,
      }),
      deco: [
        heartObj(355, 1370, 12, RESMI.gold), heartObj(845, 1370, 12, RESMI.gold),
        heartObj(740, 1444, 10, RESMI.maroon),
      ],
    }
  }
  const rcx = type === 'TROPHY_STICKER_2_LEGS' ? 1700 : 2320
  const plaqueX = type === 'TROPHY_STICKER_2_LEGS' ? 65 : 120
  const s = type === 'TROPHY_STICKER_2_LEGS'
    ? { fy: 482, lineHalf: 290, sparkX: 322, temaHeartX: 375, temaY: 648, nomorHeartX: 205, nomorY: 792, fy2: 1002 }
    : { fy: 522, lineHalf: 365, sparkX: 400, temaHeartX: 478, temaY: 700, nomorHeartX: 238, nomorY: 852, fy2: 1038 }
  return {
    frame_foto: archFrameObjs(def.photo, 7, [[15, RESMI.gold], [8, RESMI.maroon], [0, RESMI.paleGold]]),
    frame_front: plaqueObjs({
      x: plaqueX, y: 948, w: 920, h: 180, step: 28, trimInset: 5, trimStep: 26, trimWidth: 4,
      innerInset: 16, innerStep: 20, lineHalf: 275, lineInsetY: 24, lineWidth: 2,
      heartInsetX: 66, heartR: 18, shadowBlur: 12, shadowDy: 14,
    }),
    deco: [
      lineObj(rcx - s.lineHalf, s.fy, rcx - 42, s.fy, RESMI.gold, 3),
      lineObj(rcx + 42, s.fy, rcx + s.lineHalf, s.fy, RESMI.gold, 3),
      heartObj(rcx, s.fy, 15, RESMI.maroon),
      sparkleObj(rcx - s.sparkX, s.fy, 11), sparkleObj(rcx + s.sparkX, s.fy, 11),
      heartObj(rcx - s.temaHeartX, s.temaY, 14, RESMI.gold),
      heartObj(rcx + s.temaHeartX, s.temaY, 14, RESMI.gold),
      heartObj(rcx + s.nomorHeartX, s.nomorY, 12, RESMI.maroon),
      lineObj(rcx - 230, s.fy2, rcx - 36, s.fy2, RESMI.gold, 2, 0.78),
      lineObj(rcx + 36, s.fy2, rcx + 230, s.fy2, RESMI.gold, 2, 0.78),
      heartObj(rcx, s.fy2, 11, RESMI.gold),
    ],
  }
}

export const buildProtoAward = (
  canvas: fabric.Canvas,
  type: AwardType,
  input: AwardInput,
  artwork: Record<string, fabric.Image> = {},
  doc?: ProtoAwardDoc,
): ProtoAwardHandle => {
  const def = AWARD_DEFS[type]
  canvas.backgroundColor = def.bg
  const bgRect = decoObj(new fabric.Rect({ left: 0, top: 0, width: def.width, height: def.height, fill: def.bg }))
  ;(bgRect as ProtoObject).__kind = 'bg'
  canvas.add(bgRect)
  if (artwork.bg_base) bgRect.visible = false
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
  const shapeObjs = buildShapes(type)
  for (const objs of Object.values(shapeObjs)) canvas.add(...objs)
  const arcTexts = buildArcTexts(type, input.predicate, input.layerFonts)
  canvas.add(...arcTexts)
  const texts: Record<string, fabric.Text> = {}
  for (const t of def.texts) {
    if (t.key === 'predikat_juara' && arcTexts.length) continue
    texts[t.key] = makeResmiText(t, t.value(input), input.layerFonts)
    canvas.add(texts[t.key])
  }
  if (arcTexts.length) texts.predikat_juara = arcTexts[0]
  // Wordmark lockup: "Laksha " emas + "Tuah" maroon rapat satu sumbu.
  const laksha = texts.judul_laksha
  const tuah = texts.judul_tuah
  if (laksha && tuah) {
    const cx = def.texts.find((t) => t.key === 'judul_laksha')?.x ?? def.width / 2
    const gap = (laksha.fontSize ?? 40) * 0.28
    const w1 = (laksha.width ?? 0) + gap
    const w2 = tuah.width ?? 0
    laksha.set({ left: cx - (w1 + w2) / 2, originX: 'left' })
    tuah.set({ left: cx - (w1 + w2) / 2 + w1, originX: 'left' })
    laksha.setCoords(); tuah.setCoords()
  }
  const handle: ProtoAwardHandle = {
    canvas, def, bgRect, artwork: artworkObjs, shapeObjs, arcTexts,
    photo: null, photoId: null,
    texts, layerOrder: [...def.order],
    hiddenUnits: new Set(doc?.hiddenUnits ?? []),
    input, dispose: () => { canvas.dispose() },
  }
  if (doc?.layerOrder?.length) {
    const known = doc.layerOrder.filter((k) => def.order.includes(k))
    handle.layerOrder = [...known, ...def.order.filter((k) => !known.includes(k))]
  }
  applyAwardLayerOrder(handle)
  return handle
}

export const awardUnitObjs = (h: ProtoAwardHandle, key: string): fabric.Object[] => {
  if (key === 'bg_base') return h.artwork.bg_base ? [h.artwork.bg_base] : [h.bgRect]
  if (key === 'photo') return h.photo ? [h.photo] : []
  if (key === 'predikat' && h.arcTexts.length) return h.arcTexts
  const arts = h.def.artwork.filter((a) => a.unit === key).flatMap((a) => (h.artwork[a.key] ? [h.artwork[a.key]] : []))
  const shapes = h.shapeObjs[key] ?? []
  const texts = h.def.texts
    .filter((t) => t.unit === key && !(key === 'predikat' && h.arcTexts.length))
    .map((t) => h.texts[t.key])
    .filter(Boolean)
  return [...arts, ...shapes, ...texts]
}

export const applyAwardLayerOrder = (h: ProtoAwardHandle): void => {
  const ordered: fabric.Object[] = []
  for (const key of h.layerOrder) {
    for (const o of awardUnitObjs(h, key)) {
      o.visible = !h.hiddenUnits.has(key)
      ordered.push(o)
    }
  }
  ordered.forEach((o, i) => h.canvas.moveTo(o, i))
  h.canvas.requestRenderAll()
}

/** Ganti nilai teks live di editor (nama/predikat): bangun ulang objeknya. */
export const setAwardText = (h: ProtoAwardHandle, key: string, value: string): void => {
  const def = h.def.texts.find((t) => t.key === key)
  if (!def) return
  const nextInput = key === 'nama_anak' ? { ...h.input, name: value }
    : key === 'predikat_juara' ? { ...h.input, predicate: value }
    : h.input
  h.input = nextInput
  if (key === 'predikat_juara' && ARCH_DEF[h.def.type]) {
    for (const t of h.arcTexts) h.canvas.remove(t)
    h.arcTexts = buildArcTexts(h.def.type, value, nextInput.layerFonts)
    h.texts.predikat_juara = h.arcTexts[0]
    h.canvas.add(...h.arcTexts)
  } else {
    const old = h.texts[key]
    const obj = makeResmiText(def, def.value(nextInput), nextInput.layerFonts)
    if (old) h.canvas.remove(old)
    h.texts[key] = obj
    h.canvas.add(obj)
  }
  applyAwardLayerOrder(h)
}

// ---- Foto arch (clip arch, free-transform di dalam frame) ----

export const AWARD_MAX_ZOOM_PCT = 350

export const makeAwardClip = (def: AwardDef): fabric.Object => {
  const p = def.photo
  const clip = new fabric.Path(archPath(p.x, p.y, p.w, p.h), { absolutePositioned: true })
  clip.set({ left: p.x, top: p.y, width: p.w, height: p.h })
  return clip
}

export const styleAwardPhoto = (h: ProtoAwardHandle, img: fabric.Image): fabric.Image => {
  img.set({
    lockRotation: true, lockScalingFlip: true, lockUniScaling: true, padding: 0,
    clipPath: makeAwardClip(h.def),
  })
  img.setControlsVisibility({ mt: false, mb: false, ml: false, mr: false, mtr: false })
  ;(img as ProtoObject).__kind = 'photo'
  return img
}

const extents = (photo: fabric.Image): { w: number; h: number } => {
  const rad = ((photo.angle || 0) * Math.PI) / 180
  const c = Math.abs(Math.cos(rad)), s = Math.abs(Math.sin(rad))
  return { w: (photo.width ?? 0) * c + (photo.height ?? 0) * s, h: (photo.width ?? 0) * s + (photo.height ?? 0) * c }
}
export const awardCoverScale = (h: ProtoAwardHandle, photo: fabric.Image): number => {
  const e = extents(photo)
  return Math.max(h.def.photo.w / e.w, h.def.photo.h / e.h)
}
const awardMinScale = (h: ProtoAwardHandle, photo: fabric.Image): number => {
  const e = extents(photo)
  return Math.min(h.def.photo.w / e.w, h.def.photo.h / e.h)
}
export const awardMinZoomPct = (h: ProtoAwardHandle): number =>
  h.photo ? Math.max(10, Math.floor((awardMinScale(h, h.photo) / awardCoverScale(h, h.photo)) * 100)) : 100
export const awardZoomPct = (h: ProtoAwardHandle): number =>
  h.photo ? Math.round(((h.photo.scaleX ?? 1) / awardCoverScale(h, h.photo)) * 100) : 100

const clampAxis = (pos: number, size: number, framePos: number, frameSize: number): number => {
  if (size >= frameSize) return Math.min(framePos, Math.max(framePos + frameSize - size, pos))
  return Math.min(framePos + frameSize - size, Math.max(framePos, pos))
}

export const clampAwardPhoto = (h: ProtoAwardHandle): void => {
  const photo = h.photo
  if (!photo) return
  const lo = awardMinScale(h, photo)
  const hi = (awardCoverScale(h, photo) * AWARD_MAX_ZOOM_PCT) / 100
  if ((photo.scaleX ?? 1) < lo) photo.set({ scaleX: lo, scaleY: lo })
  if ((photo.scaleX ?? 1) > hi) photo.set({ scaleX: hi, scaleY: hi })
  photo.setCoords()
  const bb = photo.getBoundingRect(true, true)
  const p = h.def.photo
  const dx = clampAxis(bb.left, bb.width, p.x, p.w) - bb.left
  const dy = clampAxis(bb.top, bb.height, p.y, p.h) - bb.top
  if (dx || dy) photo.set({ left: (photo.left ?? 0) + dx, top: (photo.top ?? 0) + dy })
  photo.setCoords()
}

export const fitAwardPhoto = (h: ProtoAwardHandle): void => {
  const photo = h.photo
  if (!photo) return
  const scale = awardCoverScale(h, photo)
  const p = h.def.photo
  photo.set({ scaleX: scale, scaleY: scale })
  photo.setPositionByOrigin(new fabric.Point(p.x + p.w / 2, p.y + p.h / 2), 'center', 'center')
  photo.setCoords()
  const bb = photo.getBoundingRect(true, true)
  let dx = 0, dy = 0
  if (bb.width <= h.def.width) {
    if (bb.left < 0) dx = -bb.left
    else if (bb.left + bb.width > h.def.width) dx = h.def.width - (bb.left + bb.width)
  }
  if (bb.height <= h.def.height) {
    if (bb.top < 0) dy = -bb.top
    else if (bb.top + bb.height > h.def.height) dy = h.def.height - (bb.top + bb.height)
  }
  if (dx || dy) photo.set({ left: (photo.left ?? 0) + dx, top: (photo.top ?? 0) + dy })
  photo.setCoords()
}

export const setAwardPhoto = (h: ProtoAwardHandle, img: fabric.Image, id: string): void => {
  if (h.photo) h.canvas.remove(h.photo)
  h.photo = img
  h.photoId = id
  styleAwardPhoto(h, img)
  h.canvas.add(img)
  applyAwardLayerOrder(h)
}

export const setAwardZoomPct = (h: ProtoAwardHandle, pct: number): void => {
  const photo = h.photo
  if (!photo) return
  const clamped = Math.min(AWARD_MAX_ZOOM_PCT, Math.max(awardMinZoomPct(h), pct))
  const center = photo.getCenterPoint()
  const newScale = (awardCoverScale(h, photo) * clamped) / 100
  photo.set({ scaleX: newScale, scaleY: newScale })
  photo.setPositionByOrigin(new fabric.Point(center.x, center.y), 'center', 'center')
  clampAwardPhoto(h)
  h.canvas.requestRenderAll()
}
