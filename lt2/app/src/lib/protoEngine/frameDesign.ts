/**
 * Definisi desain Frame Peserta RESMI v14 (disahkan user 2026-12-20
 * "Kena, jadikan arah resmi"; bahasa desain:
 * custom-skills/laksha-tuah/references/bahasa-desain-resmi.md §3).
 * Kanvas 1254×1254, grid margin 56px: foto rounded-rectangle besar kiri
 * (focal point), plakat nama maroon sudut bertingkat trim emas MELEKAT
 * menimpa tepi bawah frame foto, biodata satu baris di bawah plakat;
 * kolom kanan TERBUKA tanpa panel/kotak/badge/pill: lockup LT asli +
 * Laksha Tuah + PHOTO CONTEST dalam margin, pita Baby & Kids maroon
 * lurus simetris, event/usia, tema script tebal besar, piala realistis
 * + Best of the Best + hadiah, DM, nomor tipografi terbuka, biaya
 * script tebal terbuka. Geometri persis generator resmi
 * sampel-frame-layout-unik-identitas-v14.py.
 *
 * SATU varian saja: varian Maroon/Pink lama dibuang. Tipe/kunci varian
 * lama dipertahankan hanya sebagai kompatibilitas dokumen tersimpan +
 * pemanggil lama (editor/layerModel) — keduanya kini memetakan ke
 * palet resmi yang sama dan applyFrameVariant tidak mengubah warna.
 *
 * Artwork raster resmi (public/templates/resmi/): plate latar floral
 * tenang, logo LT asli, piala realistis. buildProtoFrame menerima
 * artwork siap pakai (parameter ke-3, pola poster/award); bila tidak
 * diberikan, artwork dimuat async dari situs dan handle.artworkReady
 * selesai saat terpasang. Jalur utama createProtoFrame (render.ts)
 * memuat + menunggu artwork SEBELUM build, jadi editor/pratinjau/
 * generate tidak pop-in dan tidak balapan ekspor.
 *
 * Pemetaan objek lama → v14 (unit layerModel tidak berubah):
 * band = plakat nama, bandText = teks pita Baby & Kids,
 * temaRibbon = pita Baby & Kids, temaHeader = baris event/usia,
 * hadiahHeader/hadiahList = Best of the Best / nominal hadiah,
 * igHeader = "+ Piala + Piagam", igValue = DM + handle,
 * subText = "#001", nomorHeader = kategori + hati,
 * dataHeader/dataNameLabel = hati kiri/kanan plakat,
 * dataUsia = biodata satu baris, dataDomisili = kosong.
 */
import { fabric } from 'fabric'
import type { PhotoFit } from '../../types'
import { fontStackForFamily } from './fonts'
import type { FrameInfo } from './frameInfo'
import { infoDisplayValue } from './frameInfo'

export const FRAME_W = 1254
export const FRAME_H = 1254
/** Skala ekspor: 1 unit desain = 1 piksel PSD/PNG (1254×1254). */
export const FRAME_EXPORT_SCALE = 1
/** Kotak foto v14: bingkai luar x72 y72 640×924 (rim maroon + garis
 * emas), foto di dalamnya padding 9px → x81 y81 622×906 r22. */
export const FRAME_PHOTO = { x: 81, y: 81, w: 622, h: 906, r: 22 }
/** Bingkai luar foto (rim). */
export const FRAME_PHOTO_OUTER = { x: 72, y: 72, w: 640, h: 924, r: 30 }
/** Plakat nama melekat menimpa bawah frame foto (x56 y900 672×226). */
export const FRAME_PLAQUE = { x: 56, y: 900, w: 672, h: 226 }
/** Kolom kanan terbuka v14: x760–1198 (438), sumbu tengah 979. */
export const COL_RIGHT = { x: 760, w: 438 }
export const COL_RIGHT_CX = 979
/** Kolom kiri v14: x56–728 (672), sumbu 392. */
export const COL_LEFT = { x: 56, w: 672 }
/** Pita Baby & Kids lurus simetris (x799 y272 360×80, ekor di luar). */
export const RIBBON = { x: 799, y: 272, w: 360, h: 80 }
export const INFO_GAP = 35
export const RIBBON_OVERLAP = 15
export const CARD_PAD = 18
export const CARD_PAD_X = 25
/** Pengali tinggi baris Fabric 5 (`_fontSizeMult` 1.13). */
export const FABRIC_LINE_MULT = 1.13
export const FRAME_MAX_ZOOM_PCT = 350

/** Palet resmi (sampel piksel desain resmi). */
export const RESMI = {
  bg: '#FFFDF8',
  maroon: '#6A0A1A',
  maroonDark: '#560514',
  maroonScript: '#6E0B1B',
  gold: '#C9972B',
  goldAntique: '#AC7C2F',
  goldDark: '#7A5510',
  paleGold: '#F3D894',
  cream: '#FFF6E3',
} as const

/** Kunci varian lama — kompatibilitas saja, desain resmi satu varian. */
export type FrameVariantKey = 'maroon' | 'pink'
export interface FrameVariant {
  main: string
  band: string
  name: string
  sub: string
  bg: string
  script: string
}
const RESMI_VARIANT: FrameVariant = {
  main: RESMI.maroon, band: RESMI.maroon, name: RESMI.paleGold,
  sub: RESMI.maroonDark, bg: RESMI.bg, script: RESMI.maroonScript,
}
/** Satu varian resmi; kunci lama memetakan ke palet yang sama. */
export const FRAME_VARIANTS: Record<FrameVariantKey, FrameVariant> = {
  maroon: RESMI_VARIANT,
  pink: RESMI_VARIANT,
}

/**
 * Urutan layer default (bawah → atas) v14: latar → dekor/artwork →
 * foto → plakat nama (menimpa bawah foto) → nama/biodata → nomor →
 * lockup → pita Baby & Kids → tema → hadiah → DM → biaya.
 */
export const FRAME_DEFAULT_ORDER = ['bg', 'frame', 'photo', 'band', 'name', 'sub', 'title', 'titleSub', 'bandText', 'tema', 'hadiah', 'infoIg', 'biaya']
/** Kunci unit teks yang bisa di-override font-nya lewat layerFonts. */
export const FRAME_TEXT_UNITS = ['name', 'sub', 'title', 'titleSub', 'bandText', 'tema', 'hadiah', 'biaya', 'infoIg'] as const
export type FrameTextUnit = (typeof FRAME_TEXT_UNITS)[number]

/** Palet swatch panel Frame (resmi). */
export const FRAME_COLORS = [RESMI.maroon, RESMI.maroonDark, RESMI.gold, RESMI.goldDark, RESMI.paleGold, RESMI.cream, '#ffffff', '#2b1418']
export const FRAME_BG_COLORS = [RESMI.bg, '#ffffff', '#f7e9e4', RESMI.cream, RESMI.maroon, RESMI.maroonDark]

export interface FilterState {
  preset: string
  brightness: number
  contrast: number
  saturation: number
  mode: 'none' | 'grayscale' | 'sepia'
}
export const FILTER_PRESETS: { key: string; label: string; brightness: number; contrast: number; saturation: number; mode: FilterState['mode'] }[] = [
  { key: 'asli', label: 'Asli', brightness: 0, contrast: 0, saturation: 0, mode: 'none' },
  { key: 'cerah', label: 'Cerah', brightness: 12, contrast: 6, saturation: 10, mode: 'none' },
  { key: 'vivid', label: 'Vivid', brightness: 4, contrast: 14, saturation: 38, mode: 'none' },
  { key: 'lembut', label: 'Lembut', brightness: 10, contrast: -14, saturation: -18, mode: 'none' },
  { key: 'hitamputih', label: 'Hitam Putih', brightness: 4, contrast: 10, saturation: 0, mode: 'grayscale' },
  { key: 'sepia', label: 'Sepia', brightness: 4, contrast: 4, saturation: 0, mode: 'sepia' },
]
export const DEFAULT_FILTER_STATE: FilterState = { preset: 'asli', brightness: 0, contrast: 0, saturation: 0, mode: 'none' }

/** Artwork raster resmi frame (public/templates/resmi/). */
export interface FrameArtworkDef { key: string; file: string; left: number; top: number; width: number; height: number }
export const FRAME_ARTWORK: FrameArtworkDef[] = [
  { key: 'bg_plate', file: 'resmi/bg-frame-1254.png', left: 0, top: 0, width: FRAME_W, height: FRAME_H },
  { key: 'logo_lt', file: 'resmi/logo-lt.png', left: 926, top: 64, width: 106, height: 84 },
  { key: 'piala', file: 'resmi/piala.png', left: 764, top: 560, width: 168, height: 250 },
]

/** Input pembangunan satu frame (dari baris generate / editor). */
export interface FrameInput {
  /** Data URL foto (bila ada). */
  photoDataUrl?: string
  photoId?: string
  name: string
  /** Baris nomor lama, mis. '#001 • KIDS' — diurai bila nomor/kategori kosong. */
  sub: string
  /** Nomor peserta mentah, mis. '#001' / '001' (token asli). */
  nomor?: string
  /** Kategori mentah, mis. 'KIDS' / 'BABY' (token asli). */
  kategori?: string
  /** Label event, mis. 'Event Ke-5' (token asli). */
  eventLabel?: string
  /** Kompatibilitas lama — diabaikan, desain resmi satu varian. */
  variant?: FrameVariantKey
  /** Font per unit teks (kunci unit → family registry). */
  layerFonts?: Record<string, string>
  /** Data asli event/pendaftaran (tema/hadiah/biaya/IG/usia/domisili). */
  info?: FrameInfo
  /** Penyesuaian foto (geser + zoom) — dipakai generate/edit. */
  photoFit?: PhotoFit
  /** Artwork siap pakai; false = jangan muat artwork sama sekali. */
  artwork?: Record<string, fabric.Image> | false
}

/** Objek Fabric tambahan yang dipakai mesin (di luar @types/fabric). */
export type ProtoObject = fabric.Object & {
  __kind?: string
  __label?: string
  __shape?: string
  __rowId?: string
  __imageId?: string
  __maskFrame?: boolean
  __clipBelow?: boolean
  __hiddenByMenu?: boolean
  __clipToken?: number
}

/** Pegangan satu dokumen frame (kanvas + objek + state urutan). */
export interface ProtoFrameHandle {
  canvas: fabric.Canvas
  bgRect: fabric.Rect
  outerStroke: fabric.Rect
  innerStroke: fabric.Rect
  photoStroke: fabric.Rect
  stars: fabric.Text[]
  title: fabric.Text
  titleSub: fabric.Text
  /** Plakat nama maroon sudut bertingkat (unit 'band'). */
  band: fabric.Object
  /** Teks pita Baby & Kids. */
  bandText: fabric.Text
  nameText: fabric.Textbox
  subText: fabric.Textbox
  /** Baris event/usia (unit 'tema', objek judul). */
  temaHeader: fabric.Textbox
  temaValue: fabric.Textbox
  /** "Best of the Best" + nominal hadiah utama. */
  hadiahHeader: fabric.Textbox
  hadiahList: fabric.Textbox
  biayaHeader: fabric.Textbox
  biayaValue: fabric.Textbox
  /** "+ Piala + Piagam" + blok DM/handle (unit 'infoIg'). */
  igHeader: fabric.Textbox
  igValue: fabric.Textbox
  /** Hati kiri plakat + hati kanan plakat + biodata + kosong (unit 'name'). */
  dataHeader: fabric.Textbox
  dataNameLabel: fabric.Textbox
  dataUsia: fabric.Textbox
  dataDomisili: fabric.Textbox
  /** Kategori + hati di samping nomor (unit 'sub'). */
  nomorHeader: fabric.Textbox
  /** Pita Baby & Kids (unit 'frame'); rect kartu lama kini kosong. */
  temaRibbon: fabric.Rect
  hadiahRibbon: fabric.Rect
  hadiahCard: fabric.Rect
  nomorRibbon: fabric.Rect
  nomorCard: fabric.Rect
  dataRibbon: fabric.Rect
  dataCard: fabric.Rect
  /** Artwork resmi terpasang (bg_plate/logo_lt/piala). */
  artwork: Record<string, fabric.Image>
  /** Dekor statis v14 (ekor pita, flourish, label TEMA, kata Laksha). */
  decorObjs: fabric.Object[]
  /** Selesai saat artwork async terpasang (langsung selesai bila siap). */
  artworkReady: Promise<void>
  photo: fabric.Image | null
  photoId: string | null
  /** Data URL foto per id (dipakai restore undo + ganti foto). */
  photoSources: Record<string, string>
  frameImg: fabric.Image | null
  importedImages: Record<string, unknown>
  layerOrder: string[]
  userStack: fabric.Object[]
  customNames: Record<string, string>
  variantKey: FrameVariantKey
  decor: { stars: boolean; inner: boolean }
  /** false setelah impor PSD: dekor vektor digantikan isi PSD. */
  vectorDecor: boolean
  frameHidden: boolean
  filterState: FilterState
  dispose: () => void
}

const deco = <T extends fabric.Object>(obj: T): T => {
  ;(obj as fabric.Object).set({ selectable: false, evented: false })
  return obj
}

/** Handle seleksi Fabric (lingkaran marun + garis emas). */
const handleStyle = (cornerSize: number, touchSize: number) => ({
  borderColor: RESMI.gold, cornerColor: RESMI.maroon, cornerStrokeColor: RESMI.paleGold,
  cornerSize, touchCornerSize: touchSize, borderScaleFactor: 2.5,
  cornerStyle: 'circle' as const, transparentCorners: false,
})

export const protoShadow = (): fabric.Shadow =>
  new fabric.Shadow({ color: 'rgba(60,10,20,.45)', blur: 6, offsetX: 2, offsetY: 3 })

const unitFont = (unit: FrameTextUnit, layerFonts?: Record<string, string>): string => {
  const override = layerFonts?.[unit]
  if (override) return fontStackForFamily(override)
  return '"Playfair Display", serif'
}

const makeInfoText = (text: string, opts: fabric.ITextboxOptions): fabric.Textbox => {
  const t = new fabric.Textbox(text, {
    originX: 'left', textAlign: 'left', padding: 0,
    lockScalingFlip: true, lockRotation: true, ...handleStyle(20, 48), ...opts,
  })
  t.setControlsVisibility({ mt: false, mb: false, ml: false, mr: false, mtr: false })
  return t
}

const infoFont = (unit: FrameTextUnit, kind: 'header' | 'value', layerFonts?: Record<string, string>): string => {
  const override = layerFonts?.[unit]
  if (override) return fontStackForFamily(override)
  if (kind === 'value' && (unit === 'tema' || unit === 'biaya')) return '"Great Vibes", cursive'
  return '"Playfair Display", serif'
}

/** Ukur teks dengan canvas 2D browser bila ada (font asli termuat). */
const measureText = (family: string, weight: number) => (text: string, fontSize: number): number => {
  try {
    const c = document.createElement('canvas')
    const ctx = c.getContext('2d')
    if (!ctx) return text.length * fontSize * 0.5
    ctx.font = `${weight} ${fontSize}px ${family}`
    return ctx.measureText(text).width
  } catch {
    return text.length * fontSize * 0.5
  }
}

/**
 * Kecilkan fontSize Textbox sampai teks muat SATU baris dalam lebar
 * kotaknya (tema/biaya/biodata v14 tidak boleh wrap menabrak blok lain).
 */
export const fitTextToOneLine = (
  box: fabric.Textbox,
  minSize = 56,
  step = 8,
): void => {
  const lines = () => (box.textLines?.length ?? 1)
  let guard = 0
  while (lines() > 1 && (box.fontSize ?? 0) > minSize && guard < 80) {
    box.set('fontSize', Math.max(minSize, (box.fontSize ?? minSize) - step))
    box.initDimensions()
    guard++
  }
}

/** Nama plakat: dua baris seimbang, font mengecil dari 79 sampai muat
 * di antara hati (520px). Nama satu kata tetap satu baris. */
export const frameNameLayout = (
  name: string,
  measure: (text: string, fontSize: number) => number = (t, s) => t.length * s * 0.5,
): { lines: string[]; fontSize: number } => {
  const clean = (name || 'Nama Peserta').trim().replace(/\s+/g, ' ')
  const maxW = 520
  const words = clean.split(' ')
  for (let size = 79; size >= 36; size -= 3) {
    if (words.length === 1) {
      if (measure(clean, size) <= maxW) return { lines: [clean], fontSize: size }
      continue
    }
    let best: [string, string] | null = null
    let bestDiff = Infinity
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(' ')
      const b = words.slice(i).join(' ')
      const diff = Math.abs(measure(a, size) - measure(b, size))
      if (diff < bestDiff) { bestDiff = diff; best = [a, b] }
    }
    if (best && measure(best[0], size) <= maxW && measure(best[1], size) <= maxW) {
      return { lines: best, fontSize: size }
    }
  }
  return { lines: words.length > 1 ? [words[0], words.slice(1).join(' ')] : [clean], fontSize: 36 }
}

/** Token biaya master "20rbu" → tampilan resmi "20 Ribu". */
export const frameFeeDisplay = (fee: string): string => {
  const t = fee.trim()
  const m = /^(\d+(?:[.,]\d+)?)\s*rbu$/i.exec(t)
  if (m) return `${m[1]} Ribu`
  return infoDisplayValue(t)
}

/** Hadiah utama dari baris hadiah FrameInfo → blok kanan v14. */
export const framePrizeBlock = (prizeLines: string[]): { title: string; amount: string; plus: string } => {
  const lines = prizeLines.filter((l) => l.trim() && l.trim() !== '-')
  if (!lines.length) return { title: '-', amount: '-', plus: '' }
  const small = new Set(['of', 'the', 'and', 'dan', 'di', 'ke'])
  const title = lines[0].toLowerCase().split(' ')
    .map((w, i) => (i > 0 && small.has(w) ? w : w.replace(/^\w/, (c) => c.toUpperCase())))
    .join(' ')
  const detail = lines[1] ?? ''
  const parts = detail.split(' + ').map((p) => p.trim()).filter(Boolean)
  const cashIdx = parts.findIndex((p) => /^[\d.]+$/.test(p))
  const amount = cashIdx >= 0 ? `Rp${parts[cashIdx]}` : (detail || '-')
  const rest = parts
    .filter((_, i) => i !== cashIdx)
    .map((p) => p.replace(/^Piala\b.*$/i, 'Piala'))
  return { title, amount, plus: rest.length ? `+ ${rest.join(' + ')}` : '' }
}

/** Urai nomor/kategori dari sub lama "#001 • KIDS" bila token kosong. */
const parseSub = (input: FrameInput): { nomor: string; kategori: string; kategoriText: string } => {
  let nomor = (input.nomor ?? '').trim()
  let kategori = (input.kategori ?? '').trim()
  if (!nomor || !kategori) {
    const m = /#?\s*(\d+)\s*(?:[•·|-]\s*([A-Za-z]+))?/.exec(input.sub ?? '')
    if (m) {
      if (!nomor) nomor = m[1]
      if (!kategori && m[2]) kategori = m[2]
    }
  }
  const upper = kategori.toUpperCase()
  // Kategori manual "Kategori: Baby": header nomor cukup kode BABY
  // (teks panjang meluber), biodata tetap "Kategori: Baby".
  const code = upper.includes('BABY') ? 'BABY' : upper.includes('KIDS') ? 'KIDS' : upper.includes('OPEN') ? 'OPEN' : upper
  return { nomor: nomor.replace(/^#/, ''), kategori: code, kategoriText: upper.startsWith('KATEGORI:') ? kategori : '' }
}

const titleCase = (s: string): string =>
  s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())

/** Flourish garis emas–hati–garis emas (pemisah tipografi terbuka). */
const flourishObjs = (cx: number, y: number, width: number): fabric.Object[] => {
  const line = (x: number, w: number) => deco(new fabric.Rect({
    left: x, top: y, width: w, height: 2.5, fill: RESMI.gold, opacity: 0.85,
  }))
  const heart = deco(new fabric.Text('♥', {
    left: cx, top: y + 1, originX: 'center', originY: 'center',
    fontSize: 22, fill: RESMI.maroonScript,
  }))
  const half = width / 2
  return [line(cx - half, half - 26), line(cx + 26, half - 26), heart]
}

/** Path plakat sudut bertingkat (polygon SVG resmi, diskala ke kanvas). */
const plaquePath = (): fabric.Path => {
  const pts: [number, number][] = [
    [34, 3], [638, 3], [638, 28], [666, 28], [666, 198], [638, 198],
    [638, 223], [34, 223], [34, 198], [6, 198], [6, 28], [34, 28],
  ]
  const d = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${FRAME_PLAQUE.x + x} ${FRAME_PLAQUE.y + y}`).join(' ') + ' Z'
  return deco(new fabric.Path(d, {
    fill: RESMI.maroon, stroke: RESMI.gold, strokeWidth: 3,
    shadow: new fabric.Shadow({ color: 'rgba(86,5,20,.30)', blur: 18, offsetX: 0, offsetY: 8 }),
  }))
}

/**
 * Bangun objek-objek frame resmi v14 di kanvas yang diberikan (foto
 * belum dimuat — pakai setFramePhoto setelah gambar siap).
 */
export const buildProtoFrame = (
  canvas: fabric.Canvas,
  input: FrameInput,
  artworkArg?: Record<string, fabric.Image>,
): ProtoFrameHandle => {
  const layerFonts = input.layerFonts
  const info = input.info
  canvas.backgroundColor = RESMI.bg

  const bgRect = deco(new fabric.Rect({ left: 0, top: 0, width: FRAME_W, height: FRAME_H, fill: RESMI.bg }))
  ;(bgRect as ProtoObject).__kind = 'bg'
  canvas.add(bgRect)

  // Rim foto: maroon penuh di belakang foto + garis emas luar; garis
  // emas dalam (photoStroke) dipin di atas foto oleh reorderStack.
  const outerStroke = deco(new fabric.Rect({
    left: FRAME_PHOTO_OUTER.x, top: FRAME_PHOTO_OUTER.y,
    width: FRAME_PHOTO_OUTER.w, height: FRAME_PHOTO_OUTER.h,
    rx: FRAME_PHOTO_OUTER.r, ry: FRAME_PHOTO_OUTER.r,
    fill: RESMI.maroon,
    shadow: new fabric.Shadow({ color: 'rgba(86,5,20,.28)', blur: 30, offsetX: 0, offsetY: 12 }),
  }))
  const innerStroke = deco(new fabric.Rect({
    left: FRAME_PHOTO_OUTER.x, top: FRAME_PHOTO_OUTER.y,
    width: FRAME_PHOTO_OUTER.w, height: FRAME_PHOTO_OUTER.h,
    rx: FRAME_PHOTO_OUTER.r, ry: FRAME_PHOTO_OUTER.r,
    fill: 'transparent', stroke: RESMI.gold, strokeWidth: 2.5,
  }))
  const photoStroke = deco(new fabric.Rect({
    left: FRAME_PHOTO.x, top: FRAME_PHOTO.y, width: FRAME_PHOTO.w, height: FRAME_PHOTO.h,
    rx: FRAME_PHOTO.r, ry: FRAME_PHOTO.r, fill: 'transparent', stroke: RESMI.gold, strokeWidth: 2,
  }))
  const stars: fabric.Text[] = []

  // Pita Baby & Kids: ekor simetris + badan maroon garis emas, lurus.
  const tailL = deco(new fabric.Polygon(
    [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 44 }, { x: 0, y: 44 }, { x: 19, y: 22 }],
    { left: RIBBON.x - 22, top: RIBBON.y + 18, fill: '#42060F' },
  ))
  const tailR = deco(new fabric.Polygon(
    [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 31, y: 22 }, { x: 50, y: 44 }, { x: 0, y: 44 }],
    { left: RIBBON.x + RIBBON.w - 28, top: RIBBON.y + 18, fill: '#42060F' },
  ))
  const temaRibbon = deco(new fabric.Rect({
    left: RIBBON.x, top: RIBBON.y, width: RIBBON.w, height: RIBBON.h,
    fill: RESMI.maroon, stroke: RESMI.gold, strokeWidth: 2,
    shadow: new fabric.Shadow({ color: 'rgba(86,5,20,.28)', blur: 18, offsetX: 0, offsetY: 8 }),
  }))
  const emptyRect = () => deco(new fabric.Rect({ left: 0, top: 0, width: 0, height: 0, fill: 'transparent' }))
  const hadiahRibbon = emptyRect()
  const hadiahCard = emptyRect()
  const nomorRibbon = emptyRect()
  const nomorCard = emptyRect()
  const dataRibbon = emptyRect()
  const dataCard = emptyRect()

  // Halo lembut di belakang piala.
  const halo = deco(new fabric.Circle({
    left: 848, top: 685, radius: 108, originX: 'center', originY: 'center',
    fill: 'rgba(243,216,148,.08)',
  }))

  // Kata "Laksha" emas gelap (title = "Tuah" maroon) + label TEMA.
  const lakshaWord = deco(new fabric.Text('Laksha', {
    left: 819, top: 150, fontFamily: unitFont('title', layerFonts),
    fontWeight: 400, fontSize: 60, fill: RESMI.goldDark,
  }))
  const temaLabel = makeInfoText('TEMA', {
    left: COL_RIGHT.x, top: 416, width: COL_RIGHT.w, textAlign: 'center',
    fontFamily: infoFont('tema', 'header', layerFonts), fontWeight: 700,
    fontSize: 25, fill: RESMI.goldDark, charSpacing: 400,
  })
  deco(temaLabel)

  const decorObjs: fabric.Object[] = [
    tailL, tailR, halo, lakshaWord, temaLabel,
    ...flourishObjs(COL_RIGHT_CX, 545, 360),
    ...flourishObjs(COL_RIGHT_CX, 968, 320),
    ...flourishObjs(COL_RIGHT_CX, 1148, 300),
  ]
  canvas.add(outerStroke, innerStroke, photoStroke, temaRibbon, ...decorObjs)

  // Lockup kanan: Laksha Tuah + PHOTO CONTEST di dalam margin.
  const title = deco(new fabric.Text('Tuah', {
    left: 1005, top: 150, fontFamily: unitFont('title', layerFonts),
    fontWeight: 400, fontSize: 60, fill: RESMI.maroonDark,
  }))
  // Rata tengah gabungan dua kata pada sumbu kolom kanan.
  const lakshaW = lakshaWord.width ?? 175
  const tuahW = title.width ?? 130
  const lockupLeft = COL_RIGHT_CX - (lakshaW + 14 + tuahW) / 2
  lakshaWord.set('left', lockupLeft)
  title.set('left', lockupLeft + lakshaW + 14)
  const titleSub = deco(new fabric.Text('PHOTO CONTEST', {
    left: COL_RIGHT_CX, top: 222, originX: 'center',
    fontFamily: unitFont('titleSub', layerFonts), fontWeight: 700, fontSize: 18,
    fill: RESMI.goldDark, charSpacing: 333,
  }))
  const bandText = deco(new fabric.Text('Baby & Kids ♥', {
    left: COL_RIGHT_CX, top: RIBBON.y + 13, originX: 'center',
    fontFamily: unitFont('bandText', layerFonts), fontWeight: 700, fontSize: 42,
    fill: RESMI.cream,
  }))
  ;(title as ProtoObject).__kind = 'title'
  ;(titleSub as ProtoObject).__kind = 'titleSub'
  ;(bandText as ProtoObject).__kind = 'bandText'

  // Plakat nama (unit 'band') menimpa bawah frame foto.
  const band = plaquePath()
  ;(band as ProtoObject).__kind = 'band'
  canvas.add(band, title, titleSub, bandText)

  // Nama dua baris pale-gold besar + hati sisi + biodata satu baris.
  const nameFamily = unitFont('name', layerFonts)
  const nameLayout = frameNameLayout(input.name, measureText(nameFamily, 400))
  const nameH = nameLayout.lines.length * nameLayout.fontSize * 1.14
  const nameText = makeInfoText(nameLayout.lines.join('\n'), {
    left: FRAME_PLAQUE.x, top: FRAME_PLAQUE.y + (FRAME_PLAQUE.h - nameH) / 2,
    width: FRAME_PLAQUE.w, textAlign: 'center',
    fontFamily: nameFamily, fontWeight: 400, fontSize: nameLayout.fontSize,
    fill: RESMI.paleGold, lineHeight: 1.14,
  })
  ;(nameText as ProtoObject).__kind = 'name'
  const heartAt = (cx: number) => makeInfoText('♥', {
    left: cx - 20, top: FRAME_PLAQUE.y + FRAME_PLAQUE.h / 2 - 24, width: 40,
    textAlign: 'center', fontFamily: nameFamily, fontWeight: 400,
    fontSize: 34, fill: RESMI.paleGold,
  })
  const dataHeader = heartAt(FRAME_PLAQUE.x + 52)
  const dataNameLabel = heartAt(FRAME_PLAQUE.x + FRAME_PLAQUE.w - 52)
  const { nomor, kategori, kategoriText } = parseSub(input)
  const kategoriManual = kategoriText !== ''
  const biodataParts = [
    kategoriManual ? kategoriText : info?.usia?.trim() ? `Usia ${info.usia.trim()}` : '',
    kategori && !kategoriManual ? titleCase(kategori) : '',
    info?.domisili?.trim() ?? '',
  ].filter(Boolean)
  const dataUsia = makeInfoText(biodataParts.join(' · '), {
    left: COL_LEFT.x, top: 1138, width: COL_LEFT.w, textAlign: 'center',
    fontFamily: nameFamily, fontWeight: 700, fontSize: 34, fill: RESMI.maroonDark,
  })
  fitTextToOneLine(dataUsia, 20, 2)
  const dataDomisili = makeInfoText('', {
    left: COL_LEFT.x, top: 1180, width: COL_LEFT.w, textAlign: 'center',
    fontFamily: nameFamily, fontWeight: 700, fontSize: 20, fill: RESMI.maroonDark,
  })

  // Nomor terbuka "#001 KIDS ♥" satu sumbu.
  const subFamily = unitFont('sub', layerFonts)
  const nomorText = nomor.toUpperCase() === 'FREE' ? 'FREE' : nomor ? `#${nomor.padStart(3, '0')}` : '#---'
  const subText = makeInfoText(nomorText, {
    left: COL_RIGHT.x, top: 846, width: 240, textAlign: 'left',
    fontFamily: subFamily, fontWeight: 700, fontSize: 94, fill: RESMI.maroonDark,
    lineHeight: 1.0,
  })
  ;(subText as ProtoObject).__kind = 'sub'
  const nomorHeader = makeInfoText(kategori ? `${kategori} ♥` : '♥', {
    left: COL_RIGHT.x + 260, top: 900, width: 180, textAlign: 'left',
    fontFamily: subFamily, fontWeight: 700, fontSize: 34, fill: RESMI.goldDark,
    charSpacing: 176,
  })
  const nomorMeasure = measureText(subFamily, 700)
  const nomorW = nomorMeasure(nomorText, 94)
  const kategoriW = nomorMeasure(kategori ? `${kategori} ♥` : '♥', 34) + (kategori ? kategori.length * 6 : 0)
  const nomorLeft = COL_RIGHT_CX - (nomorW + 18 + kategoriW) / 2
  subText.set({ left: nomorLeft, width: Math.ceil(nomorW) + 8 })
  nomorHeader.set({ left: nomorLeft + nomorW + 18, width: Math.ceil(kategoriW) + 8 })

  // Kolom kanan terbuka: event/usia, tema, hadiah, DM, biaya.
  const eventLine = [input.eventLabel?.trim() ?? '', 'Usia 0–13 Tahun'].filter(Boolean).join(' · ')
  const temaHeader = makeInfoText(eventLine, {
    left: COL_RIGHT.x, top: 364, width: COL_RIGHT.w, textAlign: 'center',
    fontFamily: infoFont('tema', 'header', layerFonts), fontWeight: 700,
    fontSize: 32, fill: RESMI.maroonDark,
  })
  fitTextToOneLine(temaHeader, 22, 2)
  const temaValue = makeInfoText(infoDisplayValue(info?.theme ?? ''), {
    left: COL_RIGHT.x, top: 444, width: COL_RIGHT.w, textAlign: 'center',
    fontFamily: infoFont('tema', 'value', layerFonts), fontWeight: 400,
    fontSize: 78, fill: RESMI.maroonScript, lineHeight: 1.1,
    stroke: RESMI.maroonScript, strokeWidth: 2.2, paintFirst: 'stroke',
  })
  fitTextToOneLine(temaValue, 30, 3)

  const prize = framePrizeBlock(info?.prizeLines ?? ['-'])
  const hadiahHeader = makeInfoText(prize.title, {
    left: 948, top: 586, width: 250, textAlign: 'left',
    fontFamily: infoFont('hadiah', 'header', layerFonts), fontWeight: 700,
    fontSize: 29, fill: RESMI.goldDark,
  })
  fitTextToOneLine(hadiahHeader, 20, 2)
  const hadiahList = makeInfoText(prize.amount, {
    left: 948, top: 618, width: 250, textAlign: 'left',
    fontFamily: infoFont('hadiah', 'value', layerFonts), fontWeight: 700,
    fontSize: 48, fill: RESMI.maroonDark, lineHeight: 1.14,
  })
  fitTextToOneLine(hadiahList, 28, 3)
  const igHeader = makeInfoText(prize.plus, {
    left: 948, top: 676, width: 250, textAlign: 'left',
    fontFamily: infoFont('infoIg', 'header', layerFonts), fontWeight: 700,
    fontSize: 30, fill: RESMI.maroonScript,
  })
  fitTextToOneLine(igHeader, 20, 2)
  const igValue = makeInfoText(`Daftar via DM\n${info?.ig ?? '@lakshaphotocontest'}`, {
    left: 948, top: 724, width: 250, textAlign: 'left',
    fontFamily: infoFont('infoIg', 'value', layerFonts), fontWeight: 700,
    fontSize: 25, fill: RESMI.maroonScript, lineHeight: 1.4,
  })
  fitTextToOneLine(igValue, 18, 2)

  const biayaHeader = makeInfoText('BIAYA DAFTAR AWAL CUMA', {
    left: COL_RIGHT.x, top: 1006, width: COL_RIGHT.w, textAlign: 'center',
    fontFamily: infoFont('biaya', 'header', layerFonts), fontWeight: 700,
    fontSize: 21, fill: RESMI.maroonDark, charSpacing: 95,
    stroke: RESMI.maroonDark, strokeWidth: 0.6, paintFirst: 'stroke',
  })
  const biayaValue = makeInfoText(frameFeeDisplay(info?.fee ?? ''), {
    left: COL_RIGHT.x, top: 1032, width: COL_RIGHT.w, textAlign: 'center',
    fontFamily: infoFont('biaya', 'value', layerFonts), fontWeight: 400,
    fontSize: 86, fill: RESMI.maroonScript, lineHeight: 1.08,
    stroke: RESMI.maroonScript, strokeWidth: 2.4, paintFirst: 'stroke',
  })
  fitTextToOneLine(biayaValue, 36, 4)

  for (const o of [temaHeader, temaValue, hadiahHeader, hadiahList, nomorHeader, dataHeader, dataNameLabel, dataUsia, dataDomisili, biayaHeader, biayaValue, igHeader, igValue]) {
    ;(o as ProtoObject).__kind = 'text'
  }
  canvas.add(nameText, dataHeader, dataNameLabel, dataUsia, dataDomisili,
    subText, nomorHeader, temaHeader, temaValue, hadiahHeader, hadiahList,
    igHeader, igValue, biayaHeader, biayaValue)

  const handle: ProtoFrameHandle = {
    canvas, bgRect, outerStroke, innerStroke, photoStroke, stars, title, titleSub, band, bandText,
    nameText, subText, temaHeader, temaValue, hadiahHeader, hadiahList, biayaHeader, biayaValue, igHeader, igValue,
    dataHeader, dataNameLabel, dataUsia, dataDomisili, nomorHeader,
    temaRibbon, hadiahRibbon, hadiahCard, nomorRibbon, nomorCard, dataRibbon, dataCard,
    artwork: {}, decorObjs, artworkReady: Promise.resolve(),
    photo: null, photoId: null, photoSources: {}, frameImg: null, importedImages: {},
    layerOrder: FRAME_DEFAULT_ORDER.filter((k) => k !== 'photo'),
    userStack: [nameText, subText], customNames: {},
    variantKey: 'maroon', decor: { stars: true, inner: true }, vectorDecor: true, frameHidden: false,
    filterState: { ...DEFAULT_FILTER_STATE },
    dispose: () => { canvas.dispose() },
  }
  const artwork = artworkArg ?? (input.artwork === false ? undefined : input.artwork)
  if (artwork) {
    attachFrameArtwork(handle, artwork)
  } else if (input.artwork !== false) {
    handle.artworkReady = loadFrameArtworkFromSite()
      .then((loaded) => { attachFrameArtwork(handle, loaded) })
      .catch(() => { /* artwork gagal: desain vektor tetap tampil */ })
  }
  return handle
}

/** Pasang artwork resmi ke handle + susun ulang objek desain. */
export const attachFrameArtwork = (h: ProtoFrameHandle, artwork: Record<string, fabric.Image>): void => {
  for (const def of FRAME_ARTWORK) {
    const img = artwork[def.key]
    if (!img) continue
    img.set({
      left: def.left, top: def.top,
      scaleX: def.width / (img.width || def.width),
      scaleY: def.height / (img.height || def.height),
      selectable: false, evented: false,
    })
    ;(img as ProtoObject).__kind = def.key
    h.artwork[def.key] = img
    if (!h.canvas.getObjects().includes(img)) h.canvas.add(img)
  }
  applyFrameVisibility(h)
  restackFrameDesign(h)
}

/** Susun objek desain mengikuti FRAME_DEFAULT_ORDER (ekstra pengguna
 * tetap di atas objek desain — artwork awal dimuat sebelum edit). */
export const restackFrameDesign = (h: ProtoFrameHandle): void => {
  const unitObjsLocal = (key: string): fabric.Object[] => {
    switch (key) {
      case 'bg': return [h.bgRect]
      case 'frame': return frameObjs(h)
      case 'photo': return h.photo ? [h.photo, h.photoStroke] : []
      case 'band': return [h.band]
      case 'name': return [h.nameText, h.dataHeader, h.dataNameLabel, h.dataUsia, h.dataDomisili]
      case 'sub': return [h.subText, h.nomorHeader]
      case 'title': return [h.title]
      case 'titleSub': return [h.titleSub]
      case 'bandText': return [h.bandText]
      case 'tema': return [h.temaHeader, h.temaValue]
      case 'hadiah': return [h.hadiahHeader, h.hadiahList]
      case 'infoIg': return [h.igHeader, h.igValue]
      case 'biaya': return [h.biayaHeader, h.biayaValue]
      default: return []
    }
  }
  const flat: fabric.Object[] = []
  for (const key of FRAME_DEFAULT_ORDER) {
    for (const o of unitObjsLocal(key)) if (!flat.includes(o)) flat.push(o)
  }
  flat.forEach((o, i) => h.canvas.moveTo(o, i))
  h.canvas.requestRenderAll()
}

const artworkDataUrlCache = new Map<string, string>()

/** Muat artwork resmi frame dari situs (public/templates/resmi/). */
export const loadFrameArtworkFromSite = async (): Promise<Record<string, fabric.Image>> => {
  let base = './'
  try {
    const env = (import.meta as unknown as { env?: { BASE_URL?: unknown } }).env
    if (env && typeof env.BASE_URL === 'string' && env.BASE_URL) base = env.BASE_URL
  } catch { /* bukan Vite */ }
  const out: Record<string, fabric.Image> = {}
  await Promise.all(FRAME_ARTWORK.map(async (def) => {
    let url = artworkDataUrlCache.get(def.file)
    if (!url) {
      const res = await fetch(`${base}templates/${def.file}`)
      if (!res.ok) throw new Error(`Artwork frame ${def.file} tidak dapat dimuat (${res.status}).`)
      const bytes = new Uint8Array(await res.arrayBuffer())
      let bin = ''
      const CHUNK = 0x8000
      for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
      url = `data:image/png;base64,${btoa(bin)}`
      artworkDataUrlCache.set(def.file, url)
    }
    out[def.key] = await new Promise<fabric.Image>((resolve, reject) => {
      fabric.Image.fromURL(url, (img) => {
        if (img) resolve(img)
        else reject(new Error(`Artwork frame ${def.file} tidak dapat dimuat.`))
      })
    })
  }))
  return out
}

/** Warna latar kanvas mengikuti bgRect. */
export const syncCanvasBg = (h: ProtoFrameHandle): void => {
  h.canvas.backgroundColor = ((h.bgRect.visible === false) ? null : ((h.bgRect.fill as string) || RESMI.bg)) as unknown as string
}

/** Objek-objek unit 'frame': plate latar, rim foto, pita, dekor,
 * logo, piala (di bawah foto; plakat/nama unit terpisah di atas foto). */
export const frameObjs = (h: ProtoFrameHandle): fabric.Object[] =>
  h.frameImg ? [h.frameImg] : [
    ...(h.artwork.bg_plate ? [h.artwork.bg_plate] : []),
    h.outerStroke, h.innerStroke, h.photoStroke,
    ...h.decorObjs, h.temaRibbon,
    ...(h.artwork.logo_lt ? [h.artwork.logo_lt] : []),
    ...(h.artwork.piala ? [h.artwork.piala] : []),
  ]

export const frameVisible = (h: ProtoFrameHandle): boolean =>
  h.frameImg ? h.frameImg.visible !== false : !h.frameHidden

export const setFrameVisible = (h: ProtoFrameHandle, v: boolean): void => {
  if (h.frameImg) h.frameImg.visible = v
  else h.frameHidden = !v
  applyFrameVisibility(h)
}

/** Satu-satunya tempat yang mengatur visible dekor/artwork frame. */
export const applyFrameVisibility = (h: ProtoFrameHandle): void => {
  const show = !h.frameHidden
  if (h.frameImg) {
    h.frameImg.visible = show
    for (const o of [...Object.values(h.artwork), ...h.decorObjs, h.outerStroke, h.innerStroke, h.photoStroke, h.temaRibbon]) {
      o.visible = false
    }
  } else {
    const v = h.vectorDecor && show
    for (const o of Object.values(h.artwork)) o.visible = v
    for (const o of h.decorObjs) o.visible = v
    h.outerStroke.visible = v
    h.photoStroke.visible = v
    h.innerStroke.visible = v && h.decor.inner
    h.temaRibbon.visible = v
    h.stars.forEach((s) => { s.visible = v && h.decor.stars })
  }
}

export const applyDecor = (h: ProtoFrameHandle): void => {
  applyFrameVisibility(h)
  h.canvas.requestRenderAll()
}

/**
 * Kompatibilitas varian lama: desain resmi SATU varian, jadi ini hanya
 * mencatat kunci (dokumen lama/editor lama) tanpa mengubah warna.
 */
export const applyFrameVariant = (h: ProtoFrameHandle, key: FrameVariantKey): void => {
  h.variantKey = key
  h.canvas.requestRenderAll()
}

// ---- Foto ----

/** Gaya foto (clip rounded-rect dalam rim + handle). */
export const styleFramePhoto = (img: fabric.Image): fabric.Image => {
  img.set({
    lockRotation: true, lockScalingFlip: true, lockUniScaling: true, padding: 0,
    clipPath: new fabric.Rect({
      left: FRAME_PHOTO.x, top: FRAME_PHOTO.y, width: FRAME_PHOTO.w, height: FRAME_PHOTO.h,
      rx: FRAME_PHOTO.r, ry: FRAME_PHOTO.r, absolutePositioned: true,
    }),
    ...handleStyle(24, 56),
  })
  img.setControlsVisibility({ mt: false, mb: false, ml: false, mr: false, mtr: false })
  ;(img as ProtoObject).__kind = 'photo'
  return img
}

/** Ukuran foto ter-rotasi (dipakai cover/min scale). */
export const photoExtents = (photo: fabric.Image): { w: number; h: number } => {
  const rad = ((photo.angle || 0) * Math.PI) / 180
  const c = Math.abs(Math.cos(rad)), s = Math.abs(Math.sin(rad))
  return { w: (photo.width ?? 0) * c + (photo.height ?? 0) * s, h: (photo.width ?? 0) * s + (photo.height ?? 0) * c }
}

export const coverScaleFor = (photo: fabric.Image): number => {
  const e = photoExtents(photo)
  return Math.max(FRAME_PHOTO.w / e.w, FRAME_PHOTO.h / e.h)
}

export const minScaleFor = (photo: fabric.Image): number => {
  const e = photoExtents(photo)
  return Math.min(FRAME_PHOTO.w / e.w, FRAME_PHOTO.h / e.h)
}

/** Lantai zoom (%) — foto terlihat utuh di dalam kotak. */
export const minZoomPctFor = (h: ProtoFrameHandle): number => {
  if (!h.photo) return 100
  return Math.max(10, Math.floor((minScaleFor(h.photo) / coverScaleFor(h.photo)) * 100))
}

export const photoZoomPct = (h: ProtoFrameHandle): number => {
  if (!h.photo) return 100
  return Math.round((h.photo.scaleX ?? 1) / coverScaleFor(h.photo) * 100)
}

const clampAxis = (pos: number, size: number, framePos: number, frameSize: number): number => {
  if (size >= frameSize) return Math.min(framePos, Math.max(framePos + frameSize - size, pos))
  return Math.min(framePos + frameSize - size, Math.max(framePos, pos))
}

/** Jaga foto tetap menutupi kotak (skala + posisi). */
export const clampFramePhoto = (h: ProtoFrameHandle): void => {
  const photo = h.photo
  if (!photo) return
  const lo = minScaleFor(photo), hi = (coverScaleFor(photo) * FRAME_MAX_ZOOM_PCT) / 100
  if ((photo.scaleX ?? 1) < lo) photo.set({ scaleX: lo, scaleY: lo })
  if ((photo.scaleX ?? 1) > hi) photo.set({ scaleX: hi, scaleY: hi })
  photo.setCoords()
  const bb = photo.getBoundingRect(true, true)
  const dx = clampAxis(bb.left, bb.width, FRAME_PHOTO.x, FRAME_PHOTO.w) - bb.left
  const dy = clampAxis(bb.top, bb.height, FRAME_PHOTO.y, FRAME_PHOTO.h) - bb.top
  if (dx || dy) photo.set({ left: (photo.left ?? 0) + dx, top: (photo.top ?? 0) + dy })
  photo.setCoords()
}

/** Cover-fit foto ke tengah kotak; jaga bbox di dalam dokumen. */
export const fitFramePhoto = (h: ProtoFrameHandle): void => {
  const photo = h.photo
  if (!photo) return
  const scale = coverScaleFor(photo)
  photo.set({ scaleX: scale, scaleY: scale })
  photo.setPositionByOrigin(
    new fabric.Point(FRAME_PHOTO.x + FRAME_PHOTO.w / 2, FRAME_PHOTO.y + FRAME_PHOTO.h / 2), 'center', 'center')
  photo.setCoords()
  const bb = photo.getBoundingRect(true, true)
  let dx = 0, dy = 0
  if (bb.width <= FRAME_W) {
    if (bb.left < 0) dx = -bb.left
    else if (bb.left + bb.width > FRAME_W) dx = FRAME_W - (bb.left + bb.width)
  }
  if (bb.height <= FRAME_H) {
    if (bb.top < 0) dy = -bb.top
    else if (bb.top + bb.height > FRAME_H) dy = FRAME_H - (bb.top + bb.height)
  }
  if (dx || dy) photo.set({ left: (photo.left ?? 0) + dx, top: (photo.top ?? 0) + dy })
  photo.setCoords()
}

/** Pasang foto (mengganti yang lama). */
export const setFramePhoto = (h: ProtoFrameHandle, img: fabric.Image, id: string): void => {
  const idx = h.photo ? h.userStack.indexOf(h.photo) : -1
  if (h.photo) h.canvas.remove(h.photo)
  h.photo = img
  h.photoId = id
  ;(img as ProtoObject).__kind = 'photo'
  styleFramePhoto(h.photo)
  h.canvas.add(h.photo)
  if (idx >= 0) h.userStack[idx] = h.photo
  else h.userStack.unshift(h.photo)
  if (!h.layerOrder.includes('photo')) {
    const fi = h.layerOrder.indexOf('frame')
    h.layerOrder.splice(fi >= 0 ? fi + 1 : 0, 0, 'photo')
  }
}

/** Zoom foto ke persen tertentu (jangkar = tengah foto bila tanpa anchor). */
export const setPhotoZoomPct = (h: ProtoFrameHandle, pct: number, anchor?: { x: number; y: number }): void => {
  const photo = h.photo
  if (!photo) return
  const clamped = Math.min(FRAME_MAX_ZOOM_PCT, Math.max(minZoomPctFor(h), pct))
  const center = photo.getCenterPoint()
  const ax = anchor ? anchor.x : center.x
  const ay = anchor ? anchor.y : center.y
  const newScale = (coverScaleFor(photo) * clamped) / 100
  const ratio = newScale / (photo.scaleX ?? 1)
  photo.set({ scaleX: newScale, scaleY: newScale })
  photo.setPositionByOrigin(new fabric.Point(
    ax + (center.x - ax) * ratio, ay + (center.y - ay) * ratio), 'center', 'center')
  clampFramePhoto(h)
  h.canvas.requestRenderAll()
}

// ---- Filter foto ----

export const applyPhotoFilters = (h: ProtoFrameHandle): void => {
  const photo = h.photo
  if (!photo) return
  const F = fabric.Image.filters
  const arr: fabric.IBaseFilter[] = []
  if (h.filterState.mode === 'grayscale') arr.push(new F.Grayscale())
  if (h.filterState.mode === 'sepia') arr.push(new F.Sepia())
  if (h.filterState.brightness) arr.push(new F.Brightness({ brightness: h.filterState.brightness / 100 }))
  if (h.filterState.contrast) arr.push(new F.Contrast({ contrast: h.filterState.contrast / 100 }))
  if (h.filterState.saturation) arr.push(new F.Saturation({ saturation: h.filterState.saturation / 100 }))
  photo.filters = arr
  photo.applyFilters()
  h.canvas.requestRenderAll()
}
