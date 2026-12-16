/**
 * Renderer master Frame Peserta .lukis (pilot Studio Lukis Tahap 3).
 *
 * Master adalah JSON .lukis tersimpan di server (Tahap 2; master bawaan
 * statis /studio/master-frame-peserta.lukis bila belum pernah disimpan).
 * Token = id layer: nama_anak, nomor_peserta, kategori, tema_event
 * (teks/button) dan foto (image). Layer lain digambar apa adanya
 * (rect/ellipse/text/button/image) supaya hasil edit Owner di Studio
 * tampil sama di hasil generate. Jenis layer yang belum didukung
 * dilewati dengan peringatan, bukan diam-diam.
 *
 * Nama panjang mengecil otomatis sampai muat kotak layernya; bila
 * sampai ukuran minimum pun tidak muat, baris GAGAL dengan pesan jelas
 * (bukan hasil meluber/rusak).
 */
import type { EventTemplate, GeneratedDesign } from '../types'
import { saveArtwork, saveGeneratedDesignMeta } from './assetStore'
import { recordAssetEvent } from './assetAudit'
import { gasGetLukisMaster, isGasEnabled } from './gas'
import { uid } from './utils'
import type { AssetRow, GenerateTypeOptions, GenerateTypeResult } from './assetGenerator'

export interface LukisLayer {
  id: string
  kind: string
  text?: string
  x: number
  y: number
  w: number
  h: number
  fill?: string
  font?: string
  align?: string
  px?: number
  hidden?: boolean
  weight?: number
  italic?: boolean
  tracking?: number
  label?: string
  opacity?: number
  rotation?: number
}

export interface LukisScene {
  bg?: string
  layers: LukisLayer[]
}

export const LUKIS_TOKENS = ['nama_anak', 'nomor_peserta', 'kategori', 'tema_event', 'foto'] as const

/** Ukuran kanvas portrait Lukis (satu-satunya ukuran frame pilot). */
export const LUKIS_W = 1080
export const LUKIS_H = 1350

/** Parse + validasi master .lukis → scene portrait pertama. */
export const parseLukisMaster = (text: string): LukisScene => {
  let doc: unknown
  try { doc = JSON.parse(text) } catch { throw new Error('Master .lukis bukan JSON yang sah — simpan ulang dari Studio.') }
  const scenes = (doc as { scenes?: Record<string, LukisScene> })?.scenes
  if (!scenes || typeof scenes !== 'object') throw new Error('Master .lukis tidak punya scenes — simpan ulang dari Studio.')
  const scene = Object.values(scenes).find((s) => Array.isArray(s?.layers))
  if (!scene) throw new Error('Master .lukis tidak punya layer — simpan ulang dari Studio.')
  const ids = new Set(scene.layers.map((l) => l.id))
  const missing = LUKIS_TOKENS.filter((t) => !ids.has(t))
  if (missing.length) {
    throw new Error(`Master .lukis kehilangan token: ${missing.join(', ')} — perbaiki di Studio lalu unggah lagi.`)
  }
  return scene
}

let masterCache: { text: string; scene: LukisScene } | null = null

/**
 * Master efektif untuk generate: tersimpan di server bila ada (staf
 * Owner/Admin boleh membaca; simpan tetap Owner), selain itu master
 * bawaan statis. `overrideText` = seam test/verifikasi.
 */
export const loadLukisMasterScene = async (overrideText?: string): Promise<LukisScene> => {
  let text = overrideText
  if (!text && isGasEnabled()) {
    const saved = await gasGetLukisMaster()
    if (saved.exists && saved.lukis) text = saved.lukis
  }
  if (!text) {
    const res = await fetch('/studio/master-frame-peserta.lukis')
    if (!res.ok) throw new Error('Master frame Lukis bawaan tidak termuat dari situs.')
    text = await res.text()
  }
  if (masterCache?.text === text) return masterCache.scene
  const scene = parseLukisMaster(text)
  masterCache = { text, scene }
  return scene
}

// Font Lukis yang dipakai master (Playfair sudah ada di public/fonts;
// DM Sans + JetBrains Mono disalin dari repo Lukis, lisensi OFL).
const FONT_FILES: Record<string, { family: string; file: string; italicFile?: string }> = {
  serif: { family: 'Playfair Display', file: '/fonts/PlayfairDisplay-Regular.ttf', italicFile: '/fonts/PlayfairDisplay-Italic.ttf' },
  sans: { family: 'DM Sans', file: '/fonts/DMSans.ttf', italicFile: '/fonts/DMSans-Italic.ttf' },
  mono: { family: 'JetBrains Mono', file: '/fonts/JetBrainsMono.ttf', italicFile: '/fonts/JetBrainsMono-Italic.ttf' },
}
const fontLoads = new Map<string, Promise<void>>()
const ensureFont = (fontId: string, italic: boolean): Promise<void> => {
  const spec = FONT_FILES[fontId] ?? FONT_FILES.sans
  const file = italic && spec.italicFile ? spec.italicFile : spec.file
  const key = `${spec.family}|${italic ? 'italic' : 'normal'}`
  let pending = fontLoads.get(key)
  if (!pending) {
    pending = (async () => {
      try {
        const face = new FontFace(spec.family, `url(${file})`, { style: italic ? 'italic' : 'normal' })
        await face.load()
        document.fonts.add(face)
      } catch { /* font gagal: canvas memakai font pengganti, teks tetap tampil */ }
    })()
    fontLoads.set(key, pending)
  }
  return pending
}

export const fontFamilyOf = (fontId?: string): string =>
  (FONT_FILES[fontId ?? 'sans'] ?? FONT_FILES.sans).family

/**
 * Ukuran font terbesar (≤ px awal) yang membuat teks muat lebar kotak.
 * Mengembalikan null bila sampai ukuran minimum pun tidak muat.
 * `measure(px)` = lebar teks pada ukuran itu (seam test tanpa canvas).
 */
export const fitFontPx = (
  startPx: number,
  maxWidth: number,
  measure: (px: number) => number,
  minPx = 20,
): number | null => {
  let px = Math.max(minPx, Math.floor(startPx))
  while (px > minPx && measure(px) > maxWidth) px -= 2
  return measure(px) <= maxWidth ? px : null
}

const loadImage = (src: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const img = new Image()
  img.onload = () => resolve(img)
  img.onerror = () => reject(new Error('Gambar pada master/foto gagal dimuat.'))
  img.src = src
})

const roundRectPath = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2))
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

/** Gambar cover-crop (crop-fill) ke kotak, sudut melengkung. */
const drawCover = (ctx: CanvasRenderingContext2D, img: HTMLImageElement, l: LukisLayer) => {
  const scale = Math.max(l.w / img.naturalWidth, l.h / img.naturalHeight)
  const dw = img.naturalWidth * scale
  const dh = img.naturalHeight * scale
  ctx.save()
  roundRectPath(ctx, l.x, l.y, l.w, l.h, Math.min(l.w, l.h) * 0.086)
  ctx.clip()
  ctx.drawImage(img, l.x + (l.w - dw) / 2, l.y + (l.h - dh) / 2, dw, dh)
  ctx.restore()
}

/** Gambar contain (fit) ke kotak — untuk logo/elemen gambar master. */
const drawContain = (ctx: CanvasRenderingContext2D, img: HTMLImageElement, l: LukisLayer) => {
  const scale = Math.min(l.w / img.naturalWidth, l.h / img.naturalHeight)
  const dw = img.naturalWidth * scale
  const dh = img.naturalHeight * scale
  ctx.drawImage(img, l.x + (l.w - dw) / 2, l.y + (l.h - dh) / 2, dw, dh)
}

export interface LukisRenderResult {
  dataUrl: string
  warnings: string[]
}

/**
 * Render satu peserta dari scene master. values = token teks AssetRow
 * (nama_anak/nomor_peserta/kategori/tema_event), photoDataUrl = foto
 * peserta yang sudah ter-resolve.
 */
export const renderLukisFrame = async (
  scene: LukisScene,
  values: Record<string, string>,
  photoDataUrl: string,
): Promise<LukisRenderResult> => {
  const warnings: string[] = []
  const canvas = document.createElement('canvas')
  canvas.width = LUKIS_W
  canvas.height = LUKIS_H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas tidak tersedia di perangkat ini.')
  ctx.fillStyle = scene.bg || '#FFFDF8'
  ctx.fillRect(0, 0, LUKIS_W, LUKIS_H)

  // Font semua layer teks dimuat dulu supaya ukuran teks akurat.
  await Promise.all(scene.layers
    .filter((l) => !l.hidden && (l.kind === 'text' || l.kind === 'button'))
    .map((l) => ensureFont(l.font ?? 'sans', !!l.italic)))

  for (const layer of scene.layers) {
    if (layer.hidden) continue
    ctx.save()
    if (layer.opacity !== undefined && layer.opacity < 100) ctx.globalAlpha = Math.max(0, layer.opacity / 100)
    if (layer.rotation) {
      ctx.translate(layer.x + layer.w / 2, layer.y + layer.h / 2)
      ctx.rotate((layer.rotation * Math.PI) / 180)
      ctx.translate(-(layer.x + layer.w / 2), -(layer.y + layer.h / 2))
    }
    try {
      if (layer.kind === 'rect') {
        ctx.fillStyle = layer.fill || '#000000'
        ctx.fillRect(layer.x, layer.y, layer.w, layer.h)
      } else if (layer.kind === 'ellipse') {
        ctx.fillStyle = layer.fill || '#000000'
        ctx.beginPath()
        ctx.ellipse(layer.x + layer.w / 2, layer.y + layer.h / 2, layer.w / 2, layer.h / 2, 0, 0, Math.PI * 2)
        ctx.fill()
      } else if (layer.kind === 'image') {
        if (layer.id === 'foto') {
          if (!photoDataUrl) throw new Error('Tidak ada foto untuk peserta ini — lewati, jangan render frame kosong.')
          drawCover(ctx, await loadImage(photoDataUrl), layer)
        } else if (layer.text) {
          drawContain(ctx, await loadImage(layer.text), layer)
        }
      } else if (layer.kind === 'text' || layer.kind === 'button') {
        // Label area foto hanya untuk master kosong; foto peserta menutupinya.
        if (layer.id === 'foto-label' && photoDataUrl) continue
        const isToken = (LUKIS_TOKENS as readonly string[]).includes(layer.id)
        const text = isToken ? (values[layer.id] ?? '') : (layer.text ?? '')
        if (!text) continue
        const family = fontFamilyOf(layer.font)
        const weight = layer.weight && layer.weight >= 600 ? '700' : '400'
        const style = layer.italic ? 'italic ' : ''
        const setFont = (px: number) => { ctx.font = `${style}${weight} ${px}px "${family}", sans-serif` }
        const tracking = layer.tracking ?? 0
        const measure = (px: number) => {
          setFont(px)
          return ctx.measureText(text).width + tracking * Math.max(0, text.length - 1)
        }
        const innerW = layer.kind === 'button' ? layer.w - 48 : layer.w
        const px = fitFontPx(layer.px || 40, innerW, measure)
        if (px === null) {
          throw new Error(
            `Teks "${text}" tidak muat di kotak ${layer.id} walau sudah dikecilkan — perlebar kotak layer itu di Studio atau perpendek teksnya.`,
          )
        }
        if (layer.kind === 'button') {
          ctx.fillStyle = layer.fill || '#7C1D3E'
          roundRectPath(ctx, layer.x, layer.y, layer.w, layer.h, layer.h / 2)
          ctx.fill()
          ctx.fillStyle = '#FFFDF8'
        } else {
          ctx.fillStyle = layer.fill || '#000000'
        }
        setFont(px)
        ctx.textBaseline = 'middle'
        const textW = measure(px)
        const align = layer.align ?? 'center'
        let tx = layer.x + (layer.w - textW) / 2
        if (align === 'left') tx = layer.x
        if (align === 'right') tx = layer.x + layer.w - textW
        const ty = layer.y + layer.h / 2
        if (tracking) {
          let cx = tx
          for (const ch of text) {
            ctx.fillText(ch, cx, ty)
            cx += ctx.measureText(ch).width + tracking
          }
        } else {
          ctx.fillText(text, tx, ty)
        }
      } else {
        warnings.push(`Layer '${layer.label || layer.id}' (${layer.kind}) belum didukung renderer Lukis — dilewati.`)
      }
    } finally {
      ctx.restore()
    }
  }
  return { dataUrl: canvas.toDataURL('image/png'), warnings }
}

/**
 * Generate Frame Peserta via master .lukis — perilaku sama dengan
 * generateFrameRows (PNG → folder aset peserta + meta + audit), tanpa
 * PSD menyusul (psdStatus 'none'; file .lukis per peserta tidak dibuat).
 */
export const generateLukisRows = async (
  template: EventTemplate,
  rows: AssetRow[],
  onSave: (design: GeneratedDesign) => void,
  onProgress: (done: number, total: number, title: string) => void,
  opts: GenerateTypeOptions = {},
): Promise<GenerateTypeResult> => {
  const actor = opts.actor ?? 'staf'
  const scene = await loadLukisMasterScene(opts.lukisMasterText)
  const files: { name: string; dataUrl: string }[] = []
  const failed: string[] = []
  const warnings: string[] = []
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    onProgress(i + 1, rows.length, row.title)
    try {
      if (!row.photos[0]) {
        throw new Error('Tidak ada foto untuk baris ini — lewati, jangan render frame kosong.')
      }
      const { dataUrl, warnings: rowWarnings } = await renderLukisFrame(scene, row.values, row.photos[0])
      for (const w of rowWarnings) warnings.push(`${row.title}: ${w}`)
      files.push({ name: `${String(i + 1).padStart(3, '0')}-${row.title.replace(/[^a-z0-9]+/gi, '-')}.png`, dataUrl })
      const pngBytes = Uint8Array.from(atob(dataUrl.split(',')[1]), (ch) => ch.charCodeAt(0))
      const pngKey = await saveArtwork(new Blob([pngBytes], { type: 'image/png' }), dataUrl)
      const design: GeneratedDesign = {
        id: uid('gen'), eventId: template.eventId, registrationId: row.registrationId,
        templateType: template.templateType, variant: row.variant, title: row.title,
        designId: 'lukis', designLabel: 'Frame Lukis (pilot)',
        pngKey, generatedBy: actor, psdStatus: 'none',
        createdAt: new Date().toISOString(),
      }
      saveGeneratedDesignMeta({
        key: pngKey, kind: 'png', eventId: template.eventId, registrationId: row.registrationId,
        templateType: template.templateType, variant: row.variant, title: row.title, createdAt: design.createdAt,
        designId: 'lukis', designLabel: 'Frame Lukis (pilot)',
      })
      onSave(design)
      recordAssetEvent({
        actor, action: 'GENERATE_PNG', templateType: template.templateType,
        registrationId: row.registrationId, title: row.title, result: 'sukses',
      })
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Gagal generate.'
      failed.push(`${row.title} — ${reason}`)
      recordAssetEvent({
        actor, action: 'GENERATE_GAGAL', templateType: template.templateType,
        registrationId: row.registrationId, title: row.title, result: 'gagal', detail: reason,
      })
    }
  }
  return { files, failed, psdPending: false, warnings }
}
