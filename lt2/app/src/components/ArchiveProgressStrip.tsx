import { useEffect, useState } from 'react'
import {
  dismissGeneratedUpload,
  humanArchiveError,
  onGeneratedSyncChanged,
  readGeneratedArchiveProgress,
  readGeneratedUploadQueue,
  retryGeneratedUploads,
} from '../lib/generatedArchive'

/**
 * Strip progress arsip ringkas (keputusan user 2026-12-27): tipis di
 * bawah header, tidak menutupi/mendorong layar. Daftar panjang
 * dibuang; rincian hanya kegagalan saat diketuk.
 */
export default function ArchiveProgressStrip() {
  const [, setTick] = useState(0)
  const [expanded, setExpanded] = useState(false)
  useEffect(() => onGeneratedSyncChanged(() => setTick((t) => t + 1)), [])
  const queue = readGeneratedUploadQueue()
  if (queue.length === 0) return null
  const pending = queue.filter((e) => e.status === 'pending')
  const failed = queue.filter((e) => e.status === 'failed')
  const progress = readGeneratedArchiveProgress()
  const pct = progress && progress.total > 0
    ? Math.min(100, Math.round((progress.done / progress.total) * 100))
    : null
  const kind = (k: string) => (k === 'PARTICIPANT_PSD' ? 'PSD edit' : 'Frame PNG + thumbnail')
  return (
    <div className={`shrink-0 border-b px-3 py-1.5 print:hidden ${failed.length ? 'border-rose-200 bg-rose-50' : 'border-amber-200 bg-amber-50'}`}>
      <button
        type="button"
        className="flex w-full items-center gap-2 text-left"
        onClick={() => failed.length && setExpanded((v) => !v)}
      >
        <span className="min-w-0 flex-1 truncate text-xs font-bold text-brand-800">
          {failed.length && pending.length
            ? `Mengarsipkan hasil generate · ${failed.length} gagal`
            : failed.length
              ? `${failed.length} arsip gagal terkirim`
              : 'Mengarsipkan hasil generate'}
        </span>
        <span className="shrink-0 text-[11px] font-semibold text-slate-500">
          {progress
            ? `Terkirim ${progress.done}/${progress.total}`
            : pending.length
              ? `${pending.length} menunggu`
              : expanded ? 'Tutup rincian' : 'Ketuk rincian'}
        </span>
      </button>
      {pending.length > 0 && (
        <>
          <div className="mt-1 h-1 overflow-hidden rounded-full bg-amber-200">
            <div
              className={`h-full rounded-full bg-brand-700 ${pct === null ? 'w-1/3 animate-pulse' : ''}`}
              style={pct === null ? undefined : { width: `${pct}%` }}
            />
          </div>
          <p className="mt-0.5 truncate text-[11px] text-slate-500">
            {(progress?.current || pending[0].title)} — {kind(pending[0].artifactKind)}
          </p>
        </>
      )}
      {expanded && failed.map((e) => (
        <div key={e.key} className="mt-1 text-[11px] leading-4 text-rose-700">
          <p>• {e.title} — {kind(e.artifactKind)} — gagal: {humanArchiveError(e.error || '')}</p>
          <div className="mt-0.5 flex gap-2">
            <button type="button" className="rounded-lg border border-rose-200 bg-white px-2 py-1 font-semibold" onClick={() => retryGeneratedUploads(e.registrationId)}>Coba lagi</button>
            <button
              type="button"
              className="rounded-lg border border-rose-200 bg-white px-2 py-1 font-semibold"
              onClick={() => {
                if (window.confirm('Hapus kiriman gagal ini? Yang dihapus hanya kiriman arsip di antrean perangkat ini. Frame peserta dan arsip di server tidak dihapus.')) {
                  dismissGeneratedUpload(e.key)
                }
              }}
            >Hapus</button>
          </div>
        </div>
      ))}
    </div>
  )
}
