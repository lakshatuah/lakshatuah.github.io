import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, Loader2, X } from 'lucide-react'
import { indikatorPreview, navigasiPreview } from '../lib/simpelTemplate'

export interface PhotoPreviewItem {
  id: string
  title: string
  subtitle?: string
  /** URL gambar yang sudah tersedia (object URL / data URL). */
  src?: string | null
  /** Muat URL gambar saat item ini ditampilkan (foto mentah proksi, hasil tersimpan). */
  loadSrc?: () => Promise<string | null>
}

interface PhotoPreviewProps {
  items: PhotoPreviewItem[]
  index: number
  onClose: () => void
  onIndexChange: (index: number) => void
  /** Tombol aksi untuk foto yang sedang tampil (Edit/Unduh/Bagikan). */
  actions?: (item: PhotoPreviewItem, index: number) => ReactNode
}

/**
 * Preview foto besar Aset & Generate (2026-12-24): ketuk thumbnail →
 * foto besar, geser (swipe/tombol/keyboard) antar foto dalam folder
 * peserta yang sama dengan indikator posisi, berhenti di ujung, dan
 * aksi Edit/Unduh/Bagikan langsung dari preview.
 */
export function PhotoPreview({ items, index, onClose, onIndexChange, actions }: PhotoPreviewProps) {
  const [resolved, setResolved] = useState<Record<string, string | null>>({})
  const [loadingId, setLoadingId] = useState<string | null>(null)
  const touchX = useRef<number | null>(null)
  const total = items.length
  const current = Math.max(0, Math.min(total - 1, index))
  const item = items[current]

  const go = useCallback((arah: -1 | 1) => {
    onIndexChange(navigasiPreview(current, arah, total))
  }, [current, total, onIndexChange])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowLeft') go(-1)
      if (e.key === 'ArrowRight') go(1)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [go, onClose])

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])

  useEffect(() => {
    if (!item || item.src || resolved[item.id] !== undefined || !item.loadSrc) return
    let alive = true
    setLoadingId(item.id)
    void item.loadSrc()
      .then((url) => { if (alive) setResolved((prev) => ({ ...prev, [item.id]: url })) })
      .catch(() => { if (alive) setResolved((prev) => ({ ...prev, [item.id]: null })) })
      .finally(() => { if (alive) setLoadingId(null) })
    return () => { alive = false }
  }, [item, resolved])

  if (!item) return null
  const src = item.src ?? resolved[item.id] ?? null
  const loading = loadingId === item.id && !src

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex h-[100dvh] flex-col bg-slate-950/95 text-white"
      role="dialog"
      aria-modal="true"
      aria-label={`Preview — ${item.title}`}
      onTouchStart={(e) => { touchX.current = e.touches[0].clientX }}
      onTouchEnd={(e) => {
        if (touchX.current === null) return
        const dx = e.changedTouches[0].clientX - touchX.current
        if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1)
        touchX.current = null
      }}
    >
      <div className="flex items-center justify-between px-4 py-3">
        <span className="text-sm font-semibold tabular-nums" aria-label={`Foto ${indikatorPreview(current, total)}`}>
          {indikatorPreview(current, total)}
        </span>
        <button type="button" onClick={onClose} aria-label="Tutup preview" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 hover:bg-white/20">
          <X size={20} />
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-2">
        {loading ? (
          <span className="flex items-center gap-2 text-sm font-semibold text-white/80">
            <Loader2 size={18} className="animate-spin" /> Memuat foto…
          </span>
        ) : src ? (
          <img src={src} alt={item.title} className="max-h-full max-w-full rounded-xl object-contain" draggable={false} />
        ) : (
          <p className="px-6 text-center text-sm font-medium text-white/80">
            Foto ini belum bisa ditampilkan di perangkat ini.
          </p>
        )}
        {total > 1 && (
          <>
            <button
              type="button"
              onClick={() => go(-1)}
              disabled={current <= 0}
              aria-label="Foto sebelumnya"
              className="absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-slate-900/60 hover:bg-slate-900/90 disabled:opacity-30"
            >
              <ChevronLeft size={22} />
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              disabled={current >= total - 1}
              aria-label="Foto berikutnya"
              className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-slate-900/60 hover:bg-slate-900/90 disabled:opacity-30"
            >
              <ChevronRight size={22} />
            </button>
          </>
        )}
      </div>
      <div className="px-4 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] pt-2">
        <p className="truncate text-center text-sm font-semibold">{item.title}</p>
        {item.subtitle && <p className="mt-0.5 truncate text-center text-xs text-slate-300">{item.subtitle}</p>}
        {total > 1 && (
          <div className="mt-2 flex items-center justify-center gap-1.5" aria-hidden="true">
            {items.map((it, i) => (
              <span key={it.id} className={`h-1.5 rounded-full transition-all ${i === current ? 'w-6 bg-white' : 'w-2.5 bg-white/40'}`} />
            ))}
          </div>
        )}
        {actions && (
          <div className="mt-3 grid grid-cols-3 gap-2">
            {actions(item, current)}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
