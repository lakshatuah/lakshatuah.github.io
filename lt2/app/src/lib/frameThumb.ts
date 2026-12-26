/**
 * Thumbnail kecil sampul frame untuk Galeri (audit 2026-12-26):
 * arsip frame mengirim thumbBase64 JPEG lebar ~480px, ukuran <120KB,
 * supaya kartu Galeri memakai coverThumbPhotoId dan tidak mengunduh
 * frame PNG penuh. Logika dimensi/ukuran murni (diuji); rendering
 * canvas hanya di browser.
 */

export const THUMB_TARGET_WIDTH = 480
export const THUMB_MAX_BYTES = 120 * 1024

/** Dimensi thumbnail: lebar maks 480, rasio utuh, tidak memperbesar. */
export const thumbDimensions = (
  width: number,
  height: number,
  targetWidth = THUMB_TARGET_WIDTH,
): { width: number; height: number } => {
  const w = Math.max(1, Math.round(width) || 1)
  const h = Math.max(1, Math.round(height) || 1)
  if (w <= targetWidth) return { width: w, height: h }
  return { width: targetWidth, height: Math.max(1, Math.round((h * targetWidth) / w)) }
}

/** Perkiraan byte dari panjang base64 (tanpa prefix data:). */
export const base64ByteLength = (base64: string): number => {
  const clean = base64.replace(/^data:[^;]+;base64,/, '').replace(/\s/g, '')
  if (!clean) return 0
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding)
}

/** Langkah penurunan kualitas/dimensi sampai di bawah batas ukuran. */
export const THUMB_STEPS: { width: number; quality: number }[] = [
  { width: 480, quality: 0.82 },
  { width: 480, quality: 0.7 },
  { width: 420, quality: 0.62 },
  { width: 360, quality: 0.55 },
  { width: 300, quality: 0.48 },
  { width: 240, quality: 0.42 },
]

const loadImage = (dataUrl: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const img = new Image()
  img.onload = () => resolve(img)
  img.onerror = () => reject(new Error('Gambar frame tidak bisa dibaca untuk thumbnail.'))
  img.src = dataUrl
})

/**
 * Buat thumbBase64 JPEG dari data URL frame. Mengembalikan undefined
 * bila canvas tidak tersedia / semua langkah masih >=120KB (arsip
 * frame penuh tetap jalan tanpa thumbnail).
 */
export const makeFrameThumbBase64 = async (
  dataUrl: string,
): Promise<{ thumbBase64: string; width: number; height: number; bytes: number } | undefined> => {
  if (typeof document === 'undefined') return undefined
  try {
    const img = await loadImage(dataUrl)
    const srcW = img.naturalWidth || img.width
    const srcH = img.naturalHeight || img.height
    if (!srcW || !srcH) return undefined
    for (const step of THUMB_STEPS) {
      const dims = thumbDimensions(srcW, srcH, step.width)
      const canvas = document.createElement('canvas')
      canvas.width = dims.width
      canvas.height = dims.height
      const ctx = canvas.getContext('2d')
      if (!ctx) return undefined
      // Latar putih: JPEG tidak punya transparansi.
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, dims.width, dims.height)
      ctx.drawImage(img, 0, 0, dims.width, dims.height)
      const out = canvas.toDataURL('image/jpeg', step.quality)
      const thumbBase64 = out.replace(/^data:image\/jpeg;base64,/, '')
      const bytes = base64ByteLength(thumbBase64)
      if (bytes > 0 && bytes < THUMB_MAX_BYTES) {
        return { thumbBase64, width: dims.width, height: dims.height, bytes }
      }
    }
    return undefined
  } catch {
    return undefined
  }
}
