import { useCallback, useEffect, useRef, useState } from 'react'

const MIN_SCALE = 1
const MAX_SCALE = 5
const DOUBLE_TAP_SCALE = 2.5

interface ZoomState {
  scale: number
  x: number
  y: number
}

const RESET: ZoomState = { scale: 1, x: 0, y: 0 }

function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale))
}

interface ZoomableImageProps {
  src: string
  alt: string
  /** Berubah saat foto berganti — zoom direset ke 1x. */
  resetKey: string | number
  /** Swipe horizontal saat zoom 1x: -1 foto sebelumnya, 1 foto berikutnya. */
  onSwipe?: (arah: -1 | 1) => void
  onError?: React.ReactEventHandler<HTMLImageElement>
}

/**
 * Gambar preview yang bisa di-zoom (2026-12-25, permintaan Owner —
 * preview webapp dan APK sama-sama belum bisa zoom): cubit dua jari
 * mengikuti titik tengah cubit, seret untuk geser saat zoom, ketuk dua
 * kali zoom masuk/keluar, roda mouse untuk desktop. Batas 1x–5x.
 * Saat zoom 1x seret horizontal tetap swipe antar foto; saat zoom >1
 * seret menggeser foto, tidak berpindah foto.
 */
export function ZoomableImage({ src, alt, resetKey, onSwipe, onError }: ZoomableImageProps) {
  const [zoom, setZoom] = useState<ZoomState>(RESET)
  const boxRef = useRef<HTMLDivElement | null>(null)
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<{
    startScale: number
    startDist: number
    startMid: { x: number; y: number }
    startZoom: ZoomState
    last: { x: number; y: number }
    moved: number
    startX: number
    startY: number
    pinched: boolean
  } | null>(null)
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null)

  useEffect(() => { setZoom(RESET) }, [resetKey])

  const clampPan = useCallback((z: ZoomState): ZoomState => {
    const box = boxRef.current
    if (!box || z.scale <= 1) return { scale: z.scale, x: 0, y: 0 }
    const maxX = (box.clientWidth * (z.scale - 1)) / 2
    const maxY = (box.clientHeight * (z.scale - 1)) / 2
    return {
      scale: z.scale,
      x: Math.min(maxX, Math.max(-maxX, z.x)),
      y: Math.min(maxY, Math.max(-maxY, z.y)),
    }
  }, [])

  const applyZoomAt = useCallback((nextScale: number, focalX: number, focalY: number) => {
    const box = boxRef.current
    if (!box) return
    const rect = box.getBoundingClientRect()
    // Koordinat titik fokus relatif ke tengah kotak.
    const fx = focalX - rect.left - rect.width / 2
    const fy = focalY - rect.top - rect.height / 2
    setZoom((prev) => {
      const scale = clampScale(nextScale)
      if (scale <= 1) return RESET
      const ratio = scale / prev.scale
      return clampPan({
        scale,
        x: fx - (fx - prev.x) * ratio,
        y: fy - (fy - prev.y) * ratio,
      })
    })
  }, [clampPan])

  // Roda mouse (desktop): listener non-passive supaya halaman tidak ikut scroll.
  useEffect(() => {
    const box = boxRef.current
    if (!box) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const factor = Math.exp(-e.deltaY * 0.0015)
      applyZoomAt(zoomRef.current.scale * factor, e.clientX, e.clientY)
    }
    box.addEventListener('wheel', onWheel, { passive: false })
    return () => box.removeEventListener('wheel', onWheel)
  }, [applyZoomAt])

  const onPointerDown = (e: React.PointerEvent) => {
    ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const pts = [...pointers.current.values()]
    if (pts.length === 2) {
      const [a, b] = pts
      gesture.current = {
        startScale: zoomRef.current.scale,
        startDist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        startMid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        startZoom: zoomRef.current,
        last: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        moved: 0,
        startX: (a.x + b.x) / 2,
        startY: (a.y + b.y) / 2,
        pinched: true,
      }
    } else if (pts.length === 1) {
      gesture.current = {
        startScale: zoomRef.current.scale,
        startDist: 0,
        startMid: { x: e.clientX, y: e.clientY },
        startZoom: zoomRef.current,
        last: { x: e.clientX, y: e.clientY },
        moved: 0,
        startX: e.clientX,
        startY: e.clientY,
        pinched: false,
      }
    }
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const g = gesture.current
    const pts = [...pointers.current.values()]
    if (pts.length === 2) {
      const [a, b] = pts
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      const box = boxRef.current
      if (!box) return
      const rect = box.getBoundingClientRect()
      const fx = g.startMid.x - rect.left - rect.width / 2
      const fy = g.startMid.y - rect.top - rect.height / 2
      const scale = clampScale(g.startScale * (dist / g.startDist))
      const ratio = scale / g.startScale
      setZoom(clampPan({
        scale,
        x: fx - (fx - g.startZoom.x) * ratio + (mid.x - g.startMid.x),
        y: fy - (fy - g.startZoom.y) * ratio + (mid.y - g.startMid.y),
      }))
      g.moved += Math.abs(mid.x - g.last.x) + Math.abs(mid.y - g.last.y)
      g.last = mid
    } else if (pts.length === 1) {
      const dx = e.clientX - g.last.x
      const dy = e.clientY - g.last.y
      g.moved += Math.abs(dx) + Math.abs(dy)
      g.last = { x: e.clientX, y: e.clientY }
      if (zoomRef.current.scale > 1) {
        setZoom((prev) => clampPan({ scale: prev.scale, x: prev.x + dx, y: prev.y + dy }))
      }
    }
  }

  const endPointer = (e: React.PointerEvent) => {
    const g = gesture.current
    pointers.current.delete(e.pointerId)
    if (!g) return
    if (pointers.current.size > 0) {
      // Satu jari terangkat dari cubit: lanjutkan sebagai seret biasa
      // dari posisi jari yang tersisa, tanpa lompat.
      const rest = [...pointers.current.values()][0]
      gesture.current = { ...g, last: { x: rest.x, y: rest.y }, startX: rest.x, startY: rest.y, pinched: true }
      return
    }
    gesture.current = null
    if (g.pinched) return
    const totalDx = e.clientX - g.startX
    const totalDy = e.clientY - g.startY
    // Ketuk dua kali: dua ketukan singkat berdekatan.
    if (g.moved < 12) {
      const now = performance.now()
      const prev = lastTap.current
      if (prev && now - prev.t < 320 && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 40) {
        lastTap.current = null
        if (zoomRef.current.scale > 1) setZoom(RESET)
        else applyZoomAt(DOUBLE_TAP_SCALE, e.clientX, e.clientY)
        return
      }
      lastTap.current = { t: now, x: e.clientX, y: e.clientY }
      return
    }
    // Swipe antar foto hanya saat zoom 1x dan gerakan dominan horizontal.
    if (zoomRef.current.scale <= 1 && Math.abs(totalDx) > 40 && Math.abs(totalDx) > Math.abs(totalDy)) {
      onSwipe?.(totalDx < 0 ? 1 : -1)
    }
  }

  return (
    <div
      ref={boxRef}
      className="flex h-full w-full touch-none items-center justify-center overflow-hidden"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endPointer}
      onPointerCancel={endPointer}
    >
      <img
        src={src}
        alt={alt}
        draggable={false}
        onError={onError}
        className="max-h-full max-w-full select-none rounded-xl object-contain"
        style={{
          transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})`,
          cursor: zoom.scale > 1 ? 'grab' : 'zoom-in',
        }}
      />
    </div>
  )
}
