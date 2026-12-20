/**
 * Desain RESMI Grid 20 Golden Ticket + Grid 20 Voucher (set resmi
 * 2026-12-20 #3–4, bahasa desain §5): konsep tiket — tiket raksasa
 * maroon tua trim emas tipis perforasi + takik sobekan + stub LT
 * pale-gold, grid 4×5 kartu mini stub nomor maroon, floral mungil
 * dua sudut, putih bersih. Voucher KEMBARAN PERSIS Golden Ticket,
 * hanya teks voucher. Geometri persis generator resmi
 * kerja/buat-03-v6.py + buat-04-v3.py (tiket miring -1°).
 *
 * Artwork raster hanya plate latar floral + logo LT tint dari
 * public/templates/resmi/ (plate-grid-1080x1350.png, lt-gold.png,
 * lt-pale-gold.png); tiket/kartu/stub vektor Fabric. Loader
 * render.ts mengambil dari templates/ + file ini.
 *
 * Token data asli: tema, event, judul predikat, 20 foto, 20 nomor
 * peserta (nomors; kosong = urutan #001–#020). Contoh "Bintang
 * Kecil" hanya pratinjau, tidak di-hardcode.
 */
import { fabric } from 'fabric'
import type { PhotoFit, TemplateType } from '../../types'
import type { ProtoObject } from './frameDesign'
import {
  RESMI, PF, GV, decoObj, heartObj, sparkleObj, maroonGradient,
  TICKET_STOPS, makeResmiText, displayNomor,
  type AwardArtworkDef, type AwardTextDef,
} from './awardDesign'

export type GridType = 'GRID_20_GOLDEN_TICKET' | 'GRID_20_VOUCHER'
export const GRID_TYPES: GridType[] = ['GRID_20_GOLDEN_TICKET', 'GRID_20_VOUCHER']
export const isGridType = (type: TemplateType): type is GridType => (GRID_TYPES as string[]).includes(type)

export interface GridInput {
  /** Foto per sel (maks 20); string kosong = sel kosong. */
  photoDataUrls?: string[]
  photoIds?: (string | null)[]
  /** Nomor peserta per sel (maks 20); kosong = urutan #001–#020. */
  nomors?: string[]
  /** Judul grid — nilai predikat_juara baris ("20 GOLDEN TICKET" / "20 JUARA TAMBAHAN"). */
  title: string
  tema?: string
  /** Label event, mis. "Event Ke-5". */
  eventLabel?: string
  layerFonts?: Record<string, string>
  photoFits?: PhotoFit[]
}

export interface ProtoGridDoc {
  layerOrder?: string[]
  hiddenUnits?: string[]
  lockedUnits?: string[]
  /** Foto pilihan per sel (id foto pendaftaran pemenang sel itu). */
  photoIds?: (string | null)[]
  /** Fit foto per sel. */
  photoFits?: PhotoFit[]
}

export interface GridCell { x: number; y: number; w: number; h: number }

/** Def teks grid: sama AwardTextDef, value menerima GridInput. */
export type GridTextDef = Omit<AwardTextDef, 'value'> & { value: (input: GridInput) => string }

export interface GridDef {
  type: GridType
  width: number
  height: number
  bg: string
  defaultTitle: string
  cells: GridCell[]
  artwork: AwardArtworkDef[]
  texts: GridTextDef[]
  /** Unit layer bawah → atas (editor + PSD). */
  order: string[]
  unitLabels: Record<string, string>
}

/** Kartu mini resmi: 232×154, foto 218×106 di inset 7, stub bawah. */
export const GRID_CARD = { w: 232, h: 154, mx: 54, gapX: 18, gapY: 15, top: 472 }
const cardX = (i: number): number => GRID_CARD.mx + (i % 4) * (GRID_CARD.w + GRID_CARD.gapX)
const cardY = (i: number): number => GRID_CARD.top + Math.floor(i / 4) * (GRID_CARD.h + GRID_CARD.gapY)
const cells: GridCell[] = Array.from({ length: 20 }, (_, i) => ({
  x: cardX(i) + 7, y: cardY(i) + 7, w: 218, h: 106,
}))

export const gridCellRect = (type: GridType, index: number): GridCell =>
  GRID_DEFS[type].cells[Math.max(0, Math.min(19, index))]

/** Nama layer foto master per sel: foto, foto_2, …, foto_20. */
export const gridPhotoLayerName = (index: number): string =>
  index === 0 ? 'foto' : `foto_${index + 1}`

const eventNum = (i: GridInput): string =>
  /(\d+)\s*$/.exec((i.eventLabel ?? '').trim())?.[1] ?? ''

type T = GridTextDef
const txt = (t: T): T => t

const gridTexts = (voucher: boolean): T[] => [
  txt({ key: 'judul_laksha', unit: 'judul', value: () => 'Laksha ', x: 540, top: 66, align: 'center', family: PF, size: 44, color: RESMI.gold, maxWidth: 260, minSize: 44 }),
  txt({ key: 'judul_tuah', unit: 'judul', value: () => 'Tuah', x: 540, top: 66, align: 'center', family: PF, size: 44, color: RESMI.maroonTicket, maxWidth: 160, minSize: 44 }),
  txt({ key: 'photo_contest', unit: 'judul', value: () => 'PHOTO CONTEST', x: 540, top: 112, align: 'center', family: PF, weight: 700, size: 15, color: RESMI.maroonTicket, maxWidth: 320, minSize: 15, spacingPx: 7 }),
  txt({
    key: 'subjudul_grid', unit: 'subjudul',
    value: (i) => `PEMENANG ${voucher ? 'VOUCHER' : 'GOLDEN TICKET'}${eventNum(i) ? ` · EVENT KE-${eventNum(i)}` : ''}`,
    x: 445, top: 200, align: 'center', family: PF, weight: 700, size: 24, color: RESMI.paleGold,
    maxWidth: 700, minSize: 16, spacingPx: 3, shadowDy: 2,
  }),
  txt({
    key: 'judul_grid', unit: 'judul',
    value: (i) => i.title || (voucher ? '20 JUARA TAMBAHAN' : '20 GOLDEN TICKET'),
    x: 445, top: 270, align: 'center', family: PF, size: voucher ? 62 : 68,
    color: RESMI.paleGold, maxWidth: 700, minSize: 34, spacingPx: 2, shadowDy: 2,
  }),
  txt({
    key: 'tema_event', unit: 'tema',
    value: (i) => (voucher ? 'Voucher' : i.tema || ''),
    x: 445, top: voucher ? 350 : 356, align: 'center', family: GV, size: voucher ? 92 : 76,
    color: RESMI.paleGold, maxWidth: voucher ? 420 : 460, minSize: 40, strokeWidth: 2, shadowDy: 2,
  }),
  ...(voucher ? [txt({
    key: 'label_tema', unit: 'tema',
    value: (i) => (i.tema ? `TEMA ${i.tema.toUpperCase()}` : ''),
    x: 445, top: 402, align: 'center' as const, family: PF, weight: 700, size: 16,
    color: RESMI.paleGold, maxWidth: 520, minSize: 12, spacingPx: 4, shadowDy: 2,
  })] : []),
  txt({ key: 'stub_event', unit: 'subjudul', value: () => 'EVENT', x: 911, top: 354, align: 'center', family: PF, weight: 700, size: 27, color: RESMI.paleGold, maxWidth: 170, minSize: 27, spacingPx: 5, shadowDy: 2 }),
  txt({ key: 'stub_event_n', unit: 'subjudul', value: (i) => (eventNum(i) ? `KE-${eventNum(i)}` : ''), x: 911, top: 390, align: 'center', family: PF, weight: 700, size: 34, color: RESMI.paleGold, maxWidth: 170, minSize: 34, spacingPx: 2, shadowDy: 2 }),
]

const gridArtwork: AwardArtworkDef[] = [
  { key: 'bg_base', file: 'resmi/plate-grid-1080x1350.png', left: 0, top: 0, width: 1080, height: 1350, unit: 'bg_base' },
  { key: 'logo_lt', file: 'resmi/lt-gold.png', left: 380, top: 36, width: 73, height: 58, unit: 'logo_lt' },
  { key: 'logo_stub', file: 'resmi/lt-pale-gold.png', left: 851, top: 184, width: 121, height: 96, unit: 'subjudul' },
]
const ORDER = ['bg_base', 'logo_lt', 'tiket', 'grid_frames', 'photo', 'grid_badges', 'judul', 'tema', 'subjudul']
const LABELS: Record<string, string> = {
  bg_base: 'Latar floral', logo_lt: 'Logo LT', tiket: 'Tiket raksasa',
  grid_frames: 'Kartu sel', photo: 'Foto pemenang', grid_badges: 'Stub nomor',
  judul: 'Judul', tema: 'Tema', subjudul: 'Subjudul',
}

export const GRID_DEFS: Record<GridType, GridDef> = {
  GRID_20_GOLDEN_TICKET: {
    type: 'GRID_20_GOLDEN_TICKET', width: 1080, height: 1350, bg: RESMI.bg,
    defaultTitle: '20 GOLDEN TICKET', cells, artwork: gridArtwork,
    texts: gridTexts(false), order: ORDER, unitLabels: LABELS,
  },
  GRID_20_VOUCHER: {
    type: 'GRID_20_VOUCHER', width: 1080, height: 1350, bg: RESMI.bg,
    defaultTitle: '20 JUARA TAMBAHAN', cells, artwork: gridArtwork,
    texts: gridTexts(true), order: ORDER, unitLabels: LABELS,
  },
}

/** Unit teks yang bisa di-override font-nya lewat layerFonts. */
export const gridTextUnits = (type: GridType): string[] =>
  [...new Set(GRID_DEFS[type].texts.map((t) => t.key))]

/** Tiket raksasa resmi: 944×288 di (68,142), stub mulai x=810, miring -1°. */
export const TICKET = { x: 68, y: 142, w: 944, h: 288, stubX: 810, cx: 540, cy: 286, angle: -1 }

/** Putar objek mengelilingi pusat tiket (kemiringan resmi -1°). */
const rotateTicket = <O extends fabric.Object>(obj: O): O => {
  const c = obj.getCenterPoint()
  const rad = (TICKET.angle * Math.PI) / 180
  const dx = c.x - TICKET.cx
  const dy = c.y - TICKET.cy
  const tx = TICKET.cx + dx * Math.cos(rad) - dy * Math.sin(rad)
  const ty = TICKET.cy + dx * Math.sin(rad) + dy * Math.cos(rad)
  ;(obj as fabric.Object).set({ angle: TICKET.angle, left: (obj.left ?? 0) + (tx - c.x), top: (obj.top ?? 0) + (ty - c.y) })
  obj.setCoords()
  return obj
}

/** Path tiket: rounded-rect + takik sobekan stub/sisi (generator). */
const ticketPath = (): string => {
  const { x, y, w, h, stubX } = TICKET
  const r = 24
  return [
    `M ${x + r} ${y}`, `L ${stubX - 17} ${y}`, `A 17 17 0 0 0 ${stubX + 17} ${y}`,
    `L ${x + w - r} ${y}`, `A ${r} ${r} 0 0 1 ${x + w} ${y + r}`,
    `L ${x + w} ${y + h / 2 - 15}`, `A 15 15 0 0 0 ${x + w} ${y + h / 2 + 15}`,
    `L ${x + w} ${y + h - r}`, `A ${r} ${r} 0 0 1 ${x + w - r} ${y + h}`,
    `L ${stubX + 17} ${y + h}`, `A 17 17 0 0 0 ${stubX - 17} ${y + h}`,
    `L ${x + r} ${y + h}`, `A ${r} ${r} 0 0 1 ${x} ${y + h - r}`,
    `L ${x} ${y + h / 2 + 15}`, `A 15 15 0 0 0 ${x} ${y + h / 2 - 15}`,
    `L ${x} ${y + r}`, `A ${r} ${r} 0 0 1 ${x + r} ${y}`, 'Z',
  ].join(' ')
}

const buildTicketShapes = (voucher: boolean): fabric.Object[] => {
  const { x, y, w, h, stubX } = TICKET
  const body = decoObj(new fabric.Path(ticketPath(), {
    fill: maroonGradient(w, h, TICKET_STOPS),
    shadow: new fabric.Shadow({ color: 'rgba(96,8,24,.20)', blur: 14, offsetX: 4, offsetY: 16 }),
  }))
  const trim = (inset: number, stroke: string, width: number, opacity = 1): fabric.Rect =>
    decoObj(new fabric.Rect({
      left: x + inset, top: y + inset, width: w - inset * 2, height: h - inset * 2,
      rx: 22 - inset / 2, ry: 22 - inset / 2, fill: 'transparent', stroke, strokeWidth: width, opacity,
    }))
  const perf = decoObj(new fabric.Line([stubX, y + 26, stubX, y + h - 20], {
    stroke: 'rgba(243,216,148,.82)', strokeWidth: 3, strokeDashArray: [11, 11],
  }))
  const temaCy = voucher ? 350 : 356
  const temaHeartX = voucher ? 185 : 252
  return [
    body, trim(3, RESMI.gold, 3), trim(16, 'rgba(243,216,148,.86)', 2), trim(23, RESMI.gold, 1, 0.59),
    perf,
    sparkleObj(x + 64, y + 64, 14, RESMI.paleGold, 0.94),
    sparkleObj(stubX - 58, y + 240, 12, RESMI.paleGold, 0.9),
    heartObj(445 - temaHeartX, temaCy, 13, RESMI.paleGold),
    heartObj(445 + temaHeartX, temaCy, 13, RESMI.paleGold),
    heartObj(911, y + 168, 15, RESMI.paleGold),
  ].map((o) => rotateTicket(o))
}

/** Path stub kartu mini: maroon bawah + takik sisi di garis perforasi. */
const stubPath = (x: number, y: number): string => {
  const w = GRID_CARD.w
  const top = y + 118
  const py = y + 120
  const bottom = y + GRID_CARD.h
  const r = 17
  return [
    `M ${x} ${top}`, `L ${x + w} ${top}`, `L ${x + w} ${py - 9}`,
    `A 9 9 0 0 0 ${x + w} ${py + 9}`,
    `L ${x + w} ${bottom - r}`, `A ${r} ${r} 0 0 1 ${x + w - r} ${bottom}`,
    `L ${x + r} ${bottom}`, `A ${r} ${r} 0 0 1 ${x} ${bottom - r}`,
    `L ${x} ${py + 9}`, `A 9 9 0 0 0 ${x} ${py - 9}`, 'Z',
  ].join(' ')
}

export interface ProtoGridHandle {
  canvas: fabric.Canvas
  def: GridDef
  bgRect: fabric.Rect
  artwork: Record<string, fabric.Image>
  /** Bentuk vektor per unit (tiket/kartu/stub/bayangan teks). */
  shapeObjs: Record<string, fabric.Object[]>
  /** Foto per sel (null = sel kosong). */
  photos: (fabric.Image | null)[]
  photoIds: (string | null)[]
  texts: Record<string, fabric.Text>
  layerOrder: string[]
  hiddenUnits: Set<string>
  input: GridInput
  dispose: () => void
}

const TICKET_TEXT_KEYS = new Set(['subjudul_grid', 'judul_grid', 'tema_event', 'label_tema', 'stub_event', 'stub_event_n'])

const makeGridText = (def: GridTextDef, input: GridInput): { main: fabric.Text; shadow: fabric.Text | null } => {
  const value = def.value(input)
  const main = makeResmiText(def as unknown as AwardTextDef, value, input.layerFonts)
  let shadow: fabric.Text | null = null
  if (def.shadowDy && value.trim()) {
    shadow = makeResmiText(
      { ...def, top: def.top + def.shadowDy, color: 'rgba(52,3,12,.75)', strokeWidth: def.strokeWidth } as unknown as AwardTextDef,
      value, input.layerFonts,
    )
    ;(shadow as ProtoObject).__kind = `${def.key}_bayangan`
  }
  if (TICKET_TEXT_KEYS.has(def.key)) {
    rotateTicket(main)
    if (shadow) rotateTicket(shadow)
  }
  return { main, shadow }
}

export const buildProtoGrid = (
  canvas: fabric.Canvas,
  type: GridType,
  input: GridInput,
  artwork: Record<string, fabric.Image> = {},
  doc?: ProtoGridDoc,
): ProtoGridHandle => {
  const def = GRID_DEFS[type]
  const voucher = type === 'GRID_20_VOUCHER'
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
  if (artworkObjs.logo_stub) rotateTicket(artworkObjs.logo_stub)

  // Kartu mini: alas krem di bawah foto; stub+bingkai+nomor di atas foto.
  const cardObjs: fabric.Object[] = []
  const badgeObjs: fabric.Object[] = []
  for (let i = 0; i < 20; i++) {
    const x = cardX(i)
    const y = cardY(i)
    const card = decoObj(new fabric.Rect({
      left: x, top: y, width: GRID_CARD.w, height: GRID_CARD.h, rx: 17, ry: 17,
      fill: RESMI.bg,
      shadow: new fabric.Shadow({ color: 'rgba(96,8,24,.16)', blur: 7, offsetX: 2, offsetY: 7 }),
    }))
    ;(card as ProtoObject).__kind = `kartu_${i + 1}`
    cardObjs.push(card)
    const stub = decoObj(new fabric.Path(stubPath(x, y), {
      fill: maroonGradient(GRID_CARD.w, 36, TICKET_STOPS),
    }))
    ;(stub as ProtoObject).__kind = `stub_${i + 1}`
    const outline = decoObj(new fabric.Rect({
      left: x + 2, top: y + 2, width: GRID_CARD.w - 4, height: GRID_CARD.h - 4, rx: 16, ry: 16,
      fill: 'transparent', stroke: RESMI.maroonTicket, strokeWidth: 3,
    }))
    const frame = decoObj(new fabric.Rect({
      left: x + 6, top: y + 6, width: 220, height: 108, rx: 12, ry: 12,
      fill: 'transparent', stroke: RESMI.maroonTicket, strokeWidth: 3,
    }))
    const frameInner = decoObj(new fabric.Rect({
      left: x + 10, top: y + 10, width: 212, height: 100, rx: 9, ry: 9,
      fill: 'transparent', stroke: 'rgba(243,216,148,.78)', strokeWidth: 1,
    }))
    const perf = decoObj(new fabric.Line([x + 14, y + 120, x + GRID_CARD.w - 12, y + 120], {
      stroke: 'rgba(243,216,148,.86)', strokeWidth: 2, strokeDashArray: [8, 8],
    }))
    const nomor = displayNomor(input.nomors?.[i]) || `#${String(i + 1).padStart(3, '0')}`
    const numText = new fabric.Text(nomor, {
      left: x + GRID_CARD.w / 2, top: y + 139, originX: 'center', originY: 'center',
      fontFamily: awardFontFor(input, 'nomor_peserta'), fontSize: 31, fontWeight: 400,
      fill: RESMI.paleGold, selectable: false, evented: false,
    })
    ;(numText as ProtoObject).__kind = `nomor_${i + 1}`
    badgeObjs.push(stub, outline, frame, frameInner, perf, numText,
      heartObj(x + 34, y + 139, 9, RESMI.paleGold),
      heartObj(x + GRID_CARD.w - 34, y + 139, 9, RESMI.paleGold))
  }

  const shapeObjs: Record<string, fabric.Object[]> = {
    tiket: buildTicketShapes(voucher),
    grid_frames: cardObjs,
    grid_badges: badgeObjs,
    judul: [], tema: [], subjudul: [],
  }
  for (const objs of Object.values(shapeObjs)) canvas.add(...objs)

  const texts: Record<string, fabric.Text> = {}
  for (const t of def.texts) {
    const { main, shadow } = makeGridText(t, input)
    texts[t.key] = main
    if (shadow) {
      shapeObjs[t.unit].push(shadow)
      canvas.add(shadow)
    }
    canvas.add(main)
  }
  // Lockup horizontal: logo LT + Laksha Tuah rapat, tengah 540.
  const laksha = texts.judul_laksha
  const tuah = texts.judul_tuah
  if (laksha && tuah) {
    const w1 = (laksha.width ?? 0) + 44 * 0.28
    const w2 = tuah.width ?? 0
    const logoW = 73
    const total = logoW + 16 + w1 + w2
    const x0 = 540 - total / 2
    if (artworkObjs.logo_lt) artworkObjs.logo_lt.set({ left: x0 })
    laksha.set({ left: x0 + logoW + 16, originX: 'left' })
    tuah.set({ left: x0 + logoW + 16 + w1, originX: 'left' })
    laksha.setCoords(); tuah.setCoords()
  }

  const handle: ProtoGridHandle = {
    canvas, def, bgRect, artwork: artworkObjs, shapeObjs,
    photos: Array.from({ length: 20 }, () => null),
    photoIds: Array.from({ length: 20 }, (_, i) => input.photoIds?.[i] ?? null),
    texts, layerOrder: [...def.order],
    hiddenUnits: new Set(doc?.hiddenUnits ?? []),
    input, dispose: () => { canvas.dispose() },
  }
  if (doc?.layerOrder?.length) {
    const known = doc.layerOrder.filter((k) => def.order.includes(k))
    handle.layerOrder = [...known, ...def.order.filter((k) => !known.includes(k))]
  }
  applyGridLayerOrder(handle)
  return handle
}

const awardFontFor = (input: GridInput, key: string): string =>
  input.layerFonts?.[key] ? `'${input.layerFonts[key]}', serif` : PF

export const gridUnitObjs = (h: ProtoGridHandle, key: string): fabric.Object[] => {
  if (key === 'bg_base') return h.artwork.bg_base ? [h.artwork.bg_base] : [h.bgRect]
  if (key === 'photo') return h.photos.filter((p): p is fabric.Image => !!p)
  const arts = h.def.artwork.filter((a) => a.unit === key).flatMap((a) => (h.artwork[a.key] ? [h.artwork[a.key]] : []))
  const shapes = h.shapeObjs[key] ?? []
  const texts = h.def.texts.filter((t) => t.unit === key).map((t) => h.texts[t.key]).filter(Boolean)
  return [...arts, ...shapes, ...texts]
}

export const applyGridLayerOrder = (h: ProtoGridHandle): void => {
  const ordered: fabric.Object[] = []
  for (const key of h.layerOrder) {
    for (const o of gridUnitObjs(h, key)) {
      o.visible = !h.hiddenUnits.has(key)
      ordered.push(o)
    }
  }
  ordered.forEach((o, i) => h.canvas.moveTo(o, i))
  h.canvas.requestRenderAll()
}

/** Ganti nilai teks live di editor (judul/tema): bangun ulang objeknya. */
export const setGridText = (h: ProtoGridHandle, key: string, value: string): void => {
  const nextInput = key === 'judul_grid' ? { ...h.input, title: value }
    : key === 'tema_event' ? { ...h.input, tema: value }
    : h.input
  h.input = nextInput
  const keys = key === 'tema_event' ? ['tema_event', 'label_tema'] : [key]
  for (const k of keys) {
    const def = h.def.texts.find((t) => t.key === k)
    if (!def) continue
    const old = h.texts[k]
    if (old) h.canvas.remove(old)
    const shadows = (h.shapeObjs[def.unit] ?? []).filter((o) => (o as ProtoObject).__kind === `${k}_bayangan`)
    for (const s of shadows) h.canvas.remove(s)
    h.shapeObjs[def.unit] = (h.shapeObjs[def.unit] ?? []).filter((o) => !shadows.includes(o))
    const { main, shadow } = makeGridText(def, nextInput)
    h.texts[k] = main
    if (shadow) {
      h.shapeObjs[def.unit].push(shadow)
      h.canvas.add(shadow)
    }
    h.canvas.add(main)
  }
  applyGridLayerOrder(h)
}

// ---- Foto per sel (clip rounded-rect kartu mini, free-transform) ----

export const GRID_MAX_ZOOM_PCT = 350

export const makeGridClip = (cell: GridCell): fabric.Object =>
  new fabric.Rect({
    left: cell.x, top: cell.y, width: cell.w, height: cell.h,
    rx: 11, ry: 11, absolutePositioned: true,
  })

export const styleGridPhoto = (h: ProtoGridHandle, index: number, img: fabric.Image): fabric.Image => {
  img.set({
    lockRotation: true, lockScalingFlip: true, lockUniScaling: true, padding: 0,
    clipPath: makeGridClip(h.def.cells[index]),
  })
  img.setControlsVisibility({ mt: false, mb: false, ml: false, mr: false, mtr: false })
  ;(img as ProtoObject).__kind = gridPhotoLayerName(index)
  return img
}

const extents = (photo: fabric.Image): { w: number; h: number } => {
  const rad = ((photo.angle || 0) * Math.PI) / 180
  const c = Math.abs(Math.cos(rad)), s = Math.abs(Math.sin(rad))
  return { w: (photo.width ?? 0) * c + (photo.height ?? 0) * s, h: (photo.width ?? 0) * s + (photo.height ?? 0) * c }
}
export const gridCoverScale = (h: ProtoGridHandle, index: number, photo: fabric.Image): number => {
  const cell = h.def.cells[index]
  const e = extents(photo)
  return Math.max(cell.w / e.w, cell.h / e.h)
}
const gridMinScale = (h: ProtoGridHandle, index: number, photo: fabric.Image): number => {
  const cell = h.def.cells[index]
  const e = extents(photo)
  return Math.min(cell.w / e.w, cell.h / e.h)
}
export const gridMinZoomPct = (h: ProtoGridHandle, index: number): number => {
  const photo = h.photos[index]
  return photo ? Math.max(10, Math.floor((gridMinScale(h, index, photo) / gridCoverScale(h, index, photo)) * 100)) : 100
}
export const gridZoomPct = (h: ProtoGridHandle, index: number): number => {
  const photo = h.photos[index]
  return photo ? Math.round(((photo.scaleX ?? 1) / gridCoverScale(h, index, photo)) * 100) : 100
}

const clampAxis = (pos: number, size: number, framePos: number, frameSize: number): number => {
  if (size >= frameSize) return Math.min(framePos, Math.max(framePos + frameSize - size, pos))
  return Math.min(framePos + frameSize - size, Math.max(framePos, pos))
}

export const clampGridPhoto = (h: ProtoGridHandle, index: number): void => {
  const photo = h.photos[index]
  if (!photo) return
  const lo = gridMinScale(h, index, photo)
  const hi = (gridCoverScale(h, index, photo) * GRID_MAX_ZOOM_PCT) / 100
  if ((photo.scaleX ?? 1) < lo) photo.set({ scaleX: lo, scaleY: lo })
  if ((photo.scaleX ?? 1) > hi) photo.set({ scaleX: hi, scaleY: hi })
  photo.setCoords()
  const bb = photo.getBoundingRect(true, true)
  const cell = h.def.cells[index]
  const dx = clampAxis(bb.left, bb.width, cell.x, cell.w) - bb.left
  const dy = clampAxis(bb.top, bb.height, cell.y, cell.h) - bb.top
  if (dx || dy) photo.set({ left: (photo.left ?? 0) + dx, top: (photo.top ?? 0) + dy })
  photo.setCoords()
}

export const fitGridPhoto = (h: ProtoGridHandle, index: number): void => {
  const photo = h.photos[index]
  if (!photo) return
  const cell = h.def.cells[index]
  const scale = gridCoverScale(h, index, photo)
  photo.set({ scaleX: scale, scaleY: scale })
  photo.setPositionByOrigin(new fabric.Point(cell.x + cell.w / 2, cell.y + cell.h / 2), 'center', 'center')
  photo.setCoords()
}

export const setGridPhoto = (h: ProtoGridHandle, index: number, img: fabric.Image, id: string): void => {
  const old = h.photos[index]
  if (old) h.canvas.remove(old)
  h.photos[index] = img
  h.photoIds[index] = id
  styleGridPhoto(h, index, img)
  h.canvas.add(img)
  applyGridLayerOrder(h)
}

export const setGridZoomPct = (h: ProtoGridHandle, index: number, pct: number): void => {
  const photo = h.photos[index]
  if (!photo) return
  const clamped = Math.min(GRID_MAX_ZOOM_PCT, Math.max(gridMinZoomPct(h, index), pct))
  const center = photo.getCenterPoint()
  const newScale = (gridCoverScale(h, index, photo) * clamped) / 100
  photo.set({ scaleX: newScale, scaleY: newScale })
  photo.setPositionByOrigin(new fabric.Point(center.x, center.y), 'center', 'center')
  clampGridPhoto(h, index)
  h.canvas.requestRenderAll()
}
