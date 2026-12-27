import { Loader2 } from 'lucide-react'

/** Penanda muat chunk editor saat Edit pertama dibuka (editor tidak
 *  lagi dipanaskan di latar — daftar Aset tetap ringan di HP kecil). */
export function EditorLoading() {
  return (
    <div role="dialog" aria-label="Memuat editor" className="fixed inset-0 z-[90] flex flex-col items-center justify-center gap-3 bg-white">
      <Loader2 size={26} className="animate-spin text-brand-700" />
      <p className="text-sm font-semibold text-slate-600">Memuat editor…</p>
    </div>
  )
}
