/**
 * Interaksi kanvas ala Canva untuk semua editor Fabric Laksha
 * (clean-room: pola interaksi umum, implementasi sendiri).
 *
 * Satu tempat untuk: snap + garis panduan saat geser DAN resize,
 * ketuk dua kali teks (langsung ketik) / foto (mode crop di editor),
 * cubit dua jari zoom kanvas + geser kanvas saat zoom, handle seleksi
 * besar ramah jari, ketuk kosong melepas pilihan (bawaan Fabric).
 *
 * Zoom kanvas memakai viewportTransform; ekspor PNG/PSD dari editor
 * wajib memanggil resetZoom() (fit) dulu supaya hasil tidak terpotong.
 */
import { fabric } from 'fabric'
import { computeResizeSnap, computeSnap, type SnapGuide } from './snapGuides'

export interface CanvaCanvasOptions {
  width: number
  height: number
  onSelect?: (obj: fabric.Object) => void
  onClear?: () => void
  onModified?: () => void
  /** Ketuk dua kali foto → editor masuk mode crop. */
  onDblClickPhoto?: (obj: fabric.Object) => void
  isPhoto?: (obj: fabric.Object) => boolean
  isText?: (obj: fabric.Object) => boolean
}

export interface CanvaCanvasHandle {
  /** Kembalikan zoom/pan ke pas layar (sebelum ekspor). */
  resetZoom: () => void
  isZoomed: () => boolean
}

const defaultIsText = (o: fabric.Object) =>
  o.type === 'textbox' || o.type === 'i-text' || o.type === 'text'

/** Gaya seleksi besar ramah jari, identitas Laksha. */
export const styleCanvaSelection = (o: fabric.Object) => {
  o.set({
    transparentCorners: false,
    cornerColor: '#7c1d3e',
    cornerStrokeColor: '#ffffff',
    borderColor: '#c2185b',
    cornerSize: 28,
    touchCornerSize: 44,
    borderScaleFactor: 2,
    padding: 4,
  } as Partial<fabric.Object>)
}

export function attachCanvaCanvas(canvas: fabric.Canvas, opts: CanvaCanvasOptions): CanvaCanvasHandle {
  let guides: SnapGuide[] = []
  let baseZoom: number | null = null
  let panStart: { x: number; y: number; vpt: number[] } | null = null

  const currentBase = () => {
    if (baseZoom == null) baseZoom = canvas.getZoom() || 1
    return baseZoom
  }
  const resetZoom = () => {
    const z = currentBase()
    canvas.setViewportTransform([z, 0, 0, z, 0, 0])
    canvas.requestRenderAll()
  }
  const isZoomed = () => (canvas.getZoom() || 1) > currentBase() * 1.02

  for (const o of canvas.getObjects()) styleCanvaSelection(o)

  canvas.on('selection:created', (e: fabric.IEvent) => {
    if (e.target) { styleCanvaSelection(e.target); opts.onSelect?.(e.target) }
  })
  canvas.on('selection:updated', (e: fabric.IEvent) => {
    if (e.target) { styleCanvaSelection(e.target); opts.onSelect?.(e.target) }
  })
  canvas.on('selection:cleared', () => { guides = []; opts.onClear?.() })
  canvas.on('object:modified', () => { guides = []; opts.onModified?.() })
  canvas.on('mouse:up', () => { guides = []; panStart = null; canvas.requestRenderAll() })

  const targetsFor = (target: fabric.Object) => {
    const targets = [{ left: 0, top: 0, width: opts.width, height: opts.height }]
    for (const o of canvas.getObjects()) {
      if (o === target || o.visible === false || o.selectable === false) continue
      targets.push(o.getBoundingRect(true, true))
    }
    return targets
  }

  // Snap saat geser: nempel tengah/tepi kanvas + elemen lain.
  canvas.on('object:moving', (e: fabric.IEvent) => {
    const target = e.target
    if (!target || target.lockMovementX) return
    const snap = computeSnap(target.getBoundingRect(true, true), targetsFor(target))
    if (snap.dx || snap.dy) {
      target.set({ left: (target.left ?? 0) + snap.dx, top: (target.top ?? 0) + snap.dy })
      target.setCoords()
    }
    guides = snap.guides
  })

  // Snap saat resize: tepi elemen nempel tengah/tepi lain + garis panduan.
  canvas.on('object:scaling', (e: fabric.IEvent) => {
    const target = e.target
    if (!target || target.lockScalingX) return
    const box = target.getBoundingRect(true, true)
    const snap = computeResizeSnap(box, targetsFor(target))
    if ((snap.dw && box.width > 0) || (snap.dh && box.height > 0)) {
      const sx = target.scaleX ?? 1
      const sy = target.scaleY ?? 1
      target.set({
        scaleX: snap.dw ? sx * ((box.width + snap.dw) / box.width) : sx,
        scaleY: snap.dh ? sy * ((box.height + snap.dh) / box.height) : sy,
      })
      target.setCoords()
    }
    guides = snap.guides
  })

  canvas.on('after:render', (e: fabric.IEvent) => {
    const ctx = (e as unknown as { ctx?: CanvasRenderingContext2D }).ctx ?? canvas.getContext()
    if (!ctx || guides.length === 0) return
    const zoom = canvas.getZoom() || 1
    ctx.save()
    ctx.strokeStyle = '#c2185b'
    ctx.lineWidth = 1.5 / zoom
    ctx.setLineDash([8 / zoom, 6 / zoom])
    for (const g of guides) {
      ctx.beginPath()
      if (g.axis === 'x') { ctx.moveTo(g.at, 0); ctx.lineTo(g.at, opts.height) }
      else { ctx.moveTo(0, g.at); ctx.lineTo(opts.width, g.at) }
      ctx.stroke()
    }
    ctx.restore()
  })

  // Ketuk dua kali: teks langsung ketik, foto masuk mode crop editor.
  canvas.on('mouse:dblclick', (e: fabric.IEvent) => {
    const t = e.target
    if (!t) { resetZoom(); return }
    if (opts.isPhoto?.(t)) { canvas.setActiveObject(t); opts.onDblClickPhoto?.(t); return }
    const isText = opts.isText ? opts.isText(t) : defaultIsText(t)
    const tb = t as fabric.Textbox
    if (isText && typeof tb.enterEditing === 'function') {
      canvas.setActiveObject(t)
      tb.enterEditing()
      tb.selectAll()
    }
  })

  // Geser kanvas saat zoom: seret area kosong.
  canvas.on('mouse:down', (e: fabric.IEvent) => {
    if (!e.target && isZoomed()) {
      const ev = e.e as MouseEvent | TouchEvent
      const p = 'touches' in ev ? ev.touches[0] : ev
      if (p) panStart = { x: p.clientX, y: p.clientY, vpt: [...(canvas.viewportTransform ?? [1, 0, 0, 1, 0, 0])] }
    }
  })
  canvas.on('mouse:move', (e: fabric.IEvent) => {
    if (!panStart) return
    const ev = e.e as MouseEvent | TouchEvent
    const p = 'touches' in ev ? ev.touches[0] : ev
    if (!p) return
    const vpt = [...panStart.vpt]
    vpt[4] += p.clientX - panStart.x
    vpt[5] += p.clientY - panStart.y
    canvas.setViewportTransform(vpt)
    canvas.requestRenderAll()
  })

  // Cubit dua jari = zoom kanvas (bukan foto), titik tengah jadi jangkar.
  const el = canvas.getElement()?.parentElement
  if (el && typeof el.addEventListener === 'function') {
    let pinch: { dist: number; zoom: number; mid: { x: number; y: number } } | null = null
    el.addEventListener('touchstart', (ev: TouchEvent) => {
      if (ev.touches.length === 2) {
        ev.preventDefault()
        ev.stopPropagation()
        const [a, b] = [ev.touches[0], ev.touches[1]]
        pinch = {
          dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
          zoom: canvas.getZoom() || 1,
          mid: { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 },
        }
        canvas.discardActiveObject()
      }
    }, { capture: true, passive: false })
    el.addEventListener('touchmove', (ev: TouchEvent) => {
      if (pinch && ev.touches.length === 2) {
        ev.preventDefault()
        ev.stopPropagation()
        const [a, b] = [ev.touches[0], ev.touches[1]]
        const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
        const base = currentBase()
        const zoom = Math.min(base * 4, Math.max(base, pinch.zoom * (dist / Math.max(1, pinch.dist))))
        const rect = el.getBoundingClientRect()
        canvas.zoomToPoint(new fabric.Point(pinch.mid.x - rect.left, pinch.mid.y - rect.top), zoom)
        canvas.requestRenderAll()
      }
    }, { capture: true, passive: false })
    const end = (ev: TouchEvent) => {
      if (pinch && ev.touches.length < 2) pinch = null
    }
    el.addEventListener('touchend', end, { capture: true })
    el.addEventListener('touchcancel', end, { capture: true })
  }

  // Desktop: Ctrl + roda = zoom kanvas.
  canvas.on('mouse:wheel', (e: fabric.IEvent) => {
    const ev = e.e as WheelEvent
    if (!ev.ctrlKey) return
    ev.preventDefault()
    const base = currentBase()
    const zoom = Math.min(base * 4, Math.max(base, (canvas.getZoom() || 1) * (ev.deltaY < 0 ? 1.1 : 0.9)))
    canvas.zoomToPoint(new fabric.Point(ev.offsetX, ev.offsetY), zoom)
    canvas.requestRenderAll()
  })

  return { resetZoom, isZoomed }
}

/** Kunci unit dari objek terpilih (cari di peta unit editor). */
export function unitKeyOf(
  obj: fabric.Object,
  layerOrder: string[],
  unitObjs: (key: string) => fabric.Object[],
): string | null {
  for (const k of layerOrder) if (unitObjs(k).includes(obj)) return k
  return null
}

/**
 * Buat unit-unit editor bisa diketuk untuk toolbar kontekstual.
 * Unit yang posisinya tidak tersimpan di model (teks/artwork template)
 * dikunci geraknya — tetap bisa dipilih, distyling lewat toolbar/panel,
 * tapi tidak bisa digeser ke posisi yang akan hilang saat Simpan.
 */
export function makeUnitsSelectable(
  layerOrder: string[],
  unitObjs: (key: string) => fabric.Object[],
  movableKeys: string[],
  lockedUnits: string[] = [],
) {
  for (const k of layerOrder) {
    if (k === 'data' || k === 'bg_base') continue
    const movable = movableKeys.includes(k) && !lockedUnits.includes(k)
    for (const o of unitObjs(k)) {
      if (o.visible === false) continue
      o.set({
        selectable: true, evented: true,
        lockMovementX: !movable, lockMovementY: !movable,
        lockScalingX: !movable, lockScalingY: !movable,
        lockRotation: true,
      })
      styleCanvaSelection(o)
    }
  }
}
