import { useState } from 'react'
import { ChevronDown, ChevronRight, History } from 'lucide-react'
import { Badge, Card, SectionTitle } from './ui'
import { CHANGELOG, CHANGELOG_SCOPE_LABELS, WEBAPP_REVISION, WEBAPP_VERSION_LABEL, type ChangelogScope } from '../lib/changelog'
import { useStore } from '../store/store'

const scopeTone: Record<ChangelogScope, 'green' | 'blue' | 'purple'> = {
  webapp: 'green',
  backend: 'blue',
  apk: 'purple',
}

/**
 * Catatan perubahan yang sama di webapp dan APK (2026-12-16): riwayat
 * versi aplikasi + perubahan webapp/backend terakhir dari satu sumber
 * lib/changelog.ts. Revisi webapp yang sama dikirim backend di
 * bootstrap supaya APK bisa mendeteksi perubahan webapp.
 */
export function ChangelogCard() {
  const { state, session } = useStore()
  const [open, setOpen] = useState(false)
  // Satu sumber: changelog dari backend (bootstrap webapp.changelog),
  // sama yang dibaca APK. Bundel lokal hanya cadangan backend lama/offline.
  const backendEntries = state.webapp?.changelog?.filter((e) => e && e.id && Array.isArray(e.items))
  const entries = backendEntries && backendEntries.length > 0 ? backendEntries : CHANGELOG
  const revision = state.webapp?.revision ?? WEBAPP_REVISION
  const visible = open ? entries : entries.slice(0, 3)
  // Catatan perubahan adalah urusan staf (2026-12-16, sinkron APK):
  // tanpa sesi Admin/Owner yang login, kartu ini tidak tampil di mana
  // pun — publik/peserta tidak melihat catatan/rencana update.
  if (!session) return null
  return (
    <Card>
      <SectionTitle
        dense
        title="Catatan Perubahan"
        subtitle={`${WEBAPP_VERSION_LABEL} · revisi ${revision} — dari backend, riwayat yang sama tampil di APK`}
        action={<History size={18} className="text-brand-500" />}
      />
      <div className="space-y-3">
        {visible.map((entry) => (
          <div key={entry.id} className="rounded-xl border border-slate-100 p-3">
            <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-slate-800">
              {entry.version}
              <Badge tone={scopeTone[entry.scope]}>{CHANGELOG_SCOPE_LABELS[entry.scope]}</Badge>
              <span className="text-[11px] font-medium text-slate-400">{entry.date}</span>
            </p>
            <p className="mt-0.5 text-xs font-semibold text-slate-600">{entry.title}</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs leading-relaxed text-slate-500">
              {entry.items.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="mt-3 flex min-h-11 items-center gap-1 text-xs font-bold text-brand-700"
      >
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        {open ? 'Sembunyikan riwayat lama' : `Lihat semua riwayat (${entries.length} catatan)`}
      </button>
    </Card>
  )
}
