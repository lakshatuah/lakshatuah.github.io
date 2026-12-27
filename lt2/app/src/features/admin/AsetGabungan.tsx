import { lazy, Suspense, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ArrowLeft, Award, MoreVertical, Package } from 'lucide-react'
import { AsetPeserta } from './AsetPeserta'
// Jenis lain hanya dimuat saat tabnya dibuka — daftar peserta (jalur
// utama) tidak ikut mem-parse Aset Pemenang/Semua Jenis.
const AsetPemenang = lazy(() => import('./AsetPemenang').then((m) => ({ default: m.AsetPemenang })))
const AsetSemua = lazy(() => import('./AsetSemua').then((m) => ({ default: m.AsetSemua })))

/**
 * Menu "Aset & Generate" sederhana (persetujuan pengguna 2026-12-16,
 * penyederhanaan Aset gabungan 1+2+3 sinkron APK+webapp): jalur utama
 * langsung daftar peserta — tab jenis aset yang boros hilang. Jenis
 * lain (Pemenang, Semua Jenis) tetap ada rapi di tombol titik tiga
 * "Jenis lain"; tautan lama ?tab=pemenang|semua tetap membuka jenis
 * itu, dengan tombol kembali ke daftar peserta.
 */
export type AsetTab = 'peserta' | 'pemenang' | 'semua'

export function AsetGabungan() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [menuOpen, setMenuOpen] = useState(false)
  const raw = searchParams.get('tab')
  const tab: AsetTab = raw === 'pemenang' || raw === 'semua' ? raw : 'peserta'
  const go = (next: AsetTab) => {
    setMenuOpen(false)
    setSearchParams(next === 'peserta' ? {} : { tab: next }, { replace: true })
  }
  if (tab !== 'peserta') {
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => go('peserta')}
            className="app-press flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--line)] bg-white px-3 text-sm font-bold text-brand-700"
          >
            <ArrowLeft size={16} /> Peserta
          </button>
          <p className="text-sm font-bold text-slate-700">{tab === 'pemenang' ? 'Aset Pemenang' : 'Semua Jenis Aset'}</p>
        </div>
        <Suspense fallback={<p className="px-1 py-3 text-sm text-slate-500">Memuat…</p>}>{tab === 'pemenang' ? <AsetPemenang /> : <AsetSemua />}</Suspense>
      </div>
    )
  }
  return (
    <div className="relative space-y-3">
      <div className="flex items-center justify-end">
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((v) => !v)}
          className="app-press flex min-h-11 items-center gap-1 rounded-xl px-2 text-sm font-bold text-slate-500 hover:bg-brand-50 hover:text-brand-700"
        >
          <MoreVertical size={17} /> Jenis lain
        </button>
        {menuOpen && (
          <div role="menu" aria-label="Jenis aset lain" className="absolute right-0 top-12 z-20 w-56 overflow-hidden rounded-2xl border border-[var(--line)] bg-white shadow-[0_16px_40px_-16px_rgba(94,20,46,0.45)]">
            <button type="button" role="menuitem" onClick={() => go('pemenang')} className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm font-semibold text-slate-700 hover:bg-brand-50">
              <Award size={15} className="text-brand-600" /> Pemenang
            </button>
            <button type="button" role="menuitem" onClick={() => go('semua')} className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm font-semibold text-slate-700 hover:bg-brand-50">
              <Package size={15} className="text-brand-600" /> Semua Jenis
            </button>
          </div>
        )}
      </div>
      <AsetPeserta />
    </div>
  )
}
