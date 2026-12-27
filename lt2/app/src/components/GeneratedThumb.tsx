import { useEffect, useRef, useState } from 'react'
import { ImageOff } from 'lucide-react'
import { artworkObjectUrl, getArtworkBlob, getArtworkObjectUrlSync, resolveArtwork } from '../lib/assetStore'
import { Lightbox } from './Lightbox'

interface GeneratedThumbProps {
  /** Kunci blob PNG di IndexedDB (`pngKey` desain). */
  pngKey: string
  alt: string
  className?: string
  /** true = muat segera; false = muat hanya saat terlihat di layar. */
  eager?: boolean
  /** Ketuk thumbnail membuka preview milik induk (navigasi antar foto +
   *  aksi) alih-alih lightbox satu foto bawaan komponen ini. */
  onPreview?: () => void
}

/**
 * Thumbnail hasil generate: blob PNG dimuat lazy dari IndexedDB
 * (object URL, dicabut saat unmount) dan ditampilkan kecil; ketuk untuk
 * melihat penuh di Lightbox. Blob hilang/rusak → placeholder yang jelas,
 * bukan baris kosong.
 */
export function GeneratedThumb({ pngKey, alt, className, eager = false, onPreview }: GeneratedThumbProps) {
  const [url, setUrl] = useState<string | null>(() => getArtworkObjectUrlSync(pngKey))
  const [failed, setFailed] = useState(false)
  const [inView, setInView] = useState(eager)
  const [fullOpen, setFullOpen] = useState(false)
  const [retryTick, setRetryTick] = useState(0)
  const ref = useRef<HTMLSpanElement | null>(null)

  useEffect(() => {
    setUrl(null)
    setFailed(false)
    setInView(eager)
  }, [pngKey, eager])

  useEffect(() => {
    if (inView) return
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true)
      return
    }
    const obs = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setInView(true)
        obs.disconnect()
      }
    }, { rootMargin: '200px' })
    obs.observe(el)
    return () => obs.disconnect()
  }, [inView])

  useEffect(() => {
    if (!inView) return
    let cancelled = false
    void (async () => {
      // Jalur utama: blob asli → object URL BERSAMA (registry assetStore)
      // supaya ketuk Edit memakai gambar yang sudah ter-decode ini
      // seketika; URL tidak dicabut saat thumbnail unmount.
      const blob = await getArtworkBlob(pngKey)
      if (cancelled) return
      if (blob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        try {
          setUrl(artworkObjectUrl(pngKey, blob))
          return
        } catch {
          // Jatuh ke data URL di bawah.
        }
      }
      const dataUrl = await resolveArtwork(pngKey)
      if (cancelled) return
      if (dataUrl) setUrl(dataUrl)
      else setFailed(true)
    })()
    return () => { cancelled = true }
  }, [inView, pngKey, retryTick])

  // className w-full (kartu foto Aset): pembungkus + tombol WAJIB ikut
  // selebar kartu. Dulu inline-flex shrink-0 membuat w-full gambar
  // mengacu lebar intrinsik PNG (1600px) -> thumbnail memanjang besar.
  const fullWidth = (className ?? '').includes('w-full')
  const placeholder = (
    <span className={fullWidth
      ? 'flex aspect-square w-full flex-col items-center justify-center gap-1 bg-slate-50 px-1 text-center text-[10px] font-medium leading-tight text-slate-400'
      : 'flex h-16 w-14 shrink-0 flex-col items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-1 text-center text-[10px] font-medium leading-tight text-slate-400'}>
      <ImageOff size={16} />
      Pratinjau tidak tersedia
      <button type="button" onClick={() => { setFailed(false); setUrl(null); setRetryTick((x) => x + 1) }}
        className="rounded-full bg-white px-1.5 py-0.5 text-[9px] font-bold text-brand-700 shadow-sm">
        Coba lagi
      </button>
    </span>
  )

  return (
    <span ref={ref} className={fullWidth ? 'block w-full' : 'inline-flex shrink-0'}>
      {failed ? placeholder : !url ? (
        <span className={fullWidth ? 'block aspect-square w-full animate-pulse bg-slate-100' : 'h-16 w-14 shrink-0 animate-pulse rounded-lg border border-slate-200 bg-slate-100'} aria-label="Memuat pratinjau…" />
      ) : (
        <>
          <button
            type="button"
            onClick={() => (onPreview ? onPreview() : setFullOpen(true))}
            title="Ketuk untuk melihat penuh"
            className={fullWidth ? 'block w-full overflow-hidden transition hover:opacity-90' : 'shrink-0 overflow-hidden rounded-lg border border-slate-200 transition hover:opacity-90'}
          >
            <img decoding="async" data-testid="generated-thumb" src={url} alt={alt} onError={() => { setUrl(null); setFailed(true) }} className={`${className ?? 'h-16 w-14 object-cover'} block`} />
          </button>
          {fullOpen && <Lightbox photos={[{ src: url, alt }]} index={0} onClose={() => setFullOpen(false)} />}
        </>
      )}
    </span>
  )
}
