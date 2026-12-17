/**
 * Snap + garis panduan ala Canva untuk editor Fabric Laksha.
 *
 * Saat elemen digeser, tepi/tengahnya nempel ke tengah kanvas dan
 * tepi/tengah elemen lain bila jaraknya dalam ambang; garis panduan
 * digambar selama nempel. Murni geometri (tanpa Fabric) supaya bisa
 * dites; penempelan ke objek + menggambar garis ada di editor.
 */
export interface SnapBox { left: number; top: number; width: number; height: number }
export interface SnapGuide { axis: 'x' | 'y'; at: number }
export interface SnapResult { dx: number; dy: number; guides: SnapGuide[] }

/** Ambang nempel dalam unit desain (kanvas frame 1254). */
export const SNAP_THRESHOLD = 14

const xPoints = (b: SnapBox) => [b.left, b.left + b.width / 2, b.left + b.width]
const yPoints = (b: SnapBox) => [b.top, b.top + b.height / 2, b.top + b.height]

/**
 * Hitung geseran penempelan terkecil untuk `box` terhadap target-target
 * (kotak elemen lain + kotak kanvas). dx/dy ditambahkan ke posisi objek.
 */
export function computeSnap(box: SnapBox, targets: SnapBox[], threshold = SNAP_THRESHOLD): SnapResult {
  let bestX: { delta: number; at: number } | null = null
  let bestY: { delta: number; at: number } | null = null
  for (const t of targets) {
    for (const tp of xPoints(t)) {
      for (const bp of xPoints(box)) {
        const delta = tp - bp
        if (Math.abs(delta) <= threshold && (!bestX || Math.abs(delta) < Math.abs(bestX.delta))) {
          bestX = { delta, at: tp }
        }
      }
    }
    for (const tp of yPoints(t)) {
      for (const bp of yPoints(box)) {
        const delta = tp - bp
        if (Math.abs(delta) <= threshold && (!bestY || Math.abs(delta) < Math.abs(bestY.delta))) {
          bestY = { delta, at: tp }
        }
      }
    }
  }
  const guides: SnapGuide[] = []
  if (bestX) guides.push({ axis: 'x', at: bestX.at })
  if (bestY) guides.push({ axis: 'y', at: bestY.at })
  return { dx: bestX?.delta ?? 0, dy: bestY?.delta ?? 0, guides }
}

export interface ResizeSnapResult { dw: number; dh: number; guides: SnapGuide[] }

/**
 * Snap saat resize: tepi kanan/bawah (dan tengah) kotak yang sedang
 * diubah ukurannya nempel ke tepi/tengah target. dw/dh ditambahkan ke
 * lebar/tinggi kotak (editor menerjemahkannya ke scaleX/scaleY).
 */
export function computeResizeSnap(box: SnapBox, targets: SnapBox[], threshold = SNAP_THRESHOLD): ResizeSnapResult {
  let bestX: { delta: number; at: number } | null = null
  let bestY: { delta: number; at: number } | null = null
  const right = box.left + box.width
  const bottom = box.top + box.height
  for (const t of targets) {
    for (const tp of xPoints(t)) {
      const delta = tp - right
      if (Math.abs(delta) <= threshold && (!bestX || Math.abs(delta) < Math.abs(bestX.delta))) {
        bestX = { delta, at: tp }
      }
    }
    for (const tp of yPoints(t)) {
      const delta = tp - bottom
      if (Math.abs(delta) <= threshold && (!bestY || Math.abs(delta) < Math.abs(bestY.delta))) {
        bestY = { delta, at: tp }
      }
    }
  }
  const guides: SnapGuide[] = []
  if (bestX) guides.push({ axis: 'x', at: bestX.at })
  if (bestY) guides.push({ axis: 'y', at: bestY.at })
  return { dw: bestX?.delta ?? 0, dh: bestY?.delta ?? 0, guides }
}
