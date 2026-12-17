/**
 * Toolbar kontekstual ala Canva untuk editor Laksha: muncul di bawah
 * kanvas saat elemen terpilih, isinya mengikuti jenis elemen.
 * Dipakai bersama semua editor Proto supaya rasanya sama.
 */
import type { ReactNode } from 'react'
import { Button } from './ui'

export function CanvaToolbar({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      aria-label="Toolbar elemen terpilih"
      className="flex shrink-0 items-center gap-1 overflow-x-auto rounded-xl border border-brand-200 bg-brand-50/60 p-1"
    >
      <span className="max-w-24 shrink-0 truncate px-1.5 text-[11px] font-bold text-brand-800">{label}</span>
      {children}
    </div>
  )
}

export function ToolBtn({
  label, active, disabled, danger, onClick, children,
}: {
  label: string
  active?: boolean
  disabled?: boolean
  danger?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Button
      size="sm"
      variant={active ? 'primary' : 'ghost'}
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={`min-h-11 shrink-0 ${danger ? 'text-rose-600' : ''}`}
    >
      {children}
    </Button>
  )
}

/** Bar mode crop foto: geser/zoom di dalam frame, Selesai untuk keluar. */
export function CropBar({
  zoom, minZoom, onZoom, onFit, onDone,
}: {
  zoom: number
  minZoom: number
  onZoom: (pct: number) => void
  onFit: () => void
  onDone: () => void
}) {
  return (
    <div aria-label="Mode crop foto" className="flex shrink-0 items-center gap-2 rounded-xl border border-brand-300 bg-brand-50 p-2">
      <span className="shrink-0 text-[11px] font-bold text-brand-800">Crop — seret foto, atur zoom</span>
      <input
        type="range" min={minZoom} max={350} value={zoom} aria-label="Zoom crop foto"
        className="min-w-0 flex-1"
        onChange={(e) => onZoom(Number(e.target.value))}
      />
      <Button size="sm" variant="ghost" type="button" className="min-h-11 shrink-0" onClick={onFit}>Pas</Button>
      <Button size="sm" type="button" className="min-h-11 shrink-0" onClick={onDone}>Selesai</Button>
    </div>
  )
}
