/**
 * Toolbar kontekstual ala Canva untuk editor Laksha: muncul di bawah
 * kanvas saat elemen terpilih, isinya mengikuti jenis elemen.
 * Dipakai bersama semua editor Proto supaya rasanya sama.
 *
 * Temuan pengamatan langsung editor Canva (2026-12-17, clean-room):
 * - tombol ✓ selesai terpaku di kanan toolbar, tidak ikut bergeser;
 * - elemen terkunci: toolbar menyusut jadi buka kunci + layer + ✓;
 * - mini-toolbar melayang di atas elemen: gandakan, hapus, kunci;
 * - panel Posisi: Atur / Rata / angka; pad panah geser presisi;
 * - pemilih font tampil dengan font-nya sendiri + centang;
 * - crop modal Batal/Selesai + putar halus + flip.
 */
import { useState, type ReactNode } from 'react'
import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical,
  AlignStartHorizontal, AlignStartVertical, Check, ChevronDown, ChevronUp, Copy,
  FlipHorizontal2, Layers, Lock, LockOpen, Search, Trash2,
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, X,
  type LucideIcon,
} from 'lucide-react'
import { Button } from './ui'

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

/**
 * Toolbar kontekstual: isi bisa digeser horizontal, tombol ✓ terpaku
 * di kanan (selesai/lepas pilihan). Bila elemen terkunci, toolbar
 * menyusut: hanya buka kunci + layer + ✓.
 */
export function CanvaToolbar({
  label, onDone, locked, onUnlock, onLayer, children,
}: {
  label: string
  onDone?: () => void
  locked?: boolean
  onUnlock?: () => void
  onLayer?: () => void
  children: ReactNode
}) {
  return (
    <div
      aria-label="Toolbar elemen terpilih"
      className="flex shrink-0 items-stretch gap-1 rounded-xl border border-brand-200 bg-brand-50/60 p-1"
    >
      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
        <span className="max-w-24 shrink-0 truncate px-1.5 text-[11px] font-bold text-brand-800">{label}</span>
        {locked ? (
          <>
            <ToolBtn label="Buka kunci" active onClick={() => onUnlock?.()}>
              <Lock size={15} /> Terkunci
            </ToolBtn>
            {onLayer && (
              <ToolBtn label="Layer" onClick={onLayer}>
                <Layers size={15} /> Layer
              </ToolBtn>
            )}
          </>
        ) : children}
      </div>
      {onDone && (
        <button
          type="button"
          aria-label="Selesai, lepas pilihan"
          title="Selesai"
          onClick={onDone}
          className="flex min-h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-white shadow-sm"
        >
          <Check size={18} />
        </button>
      )}
    </div>
  )
}

/** Mini-toolbar melayang di atas elemen terpilih: gandakan, hapus, kunci. */
export function MiniToolbar({
  style, canDuplicate, canDelete, locked, onDuplicate, onDelete, onToggleLock,
}: {
  style: React.CSSProperties
  canDuplicate: boolean
  canDelete: boolean
  locked: boolean
  onDuplicate: () => void
  onDelete: () => void
  onToggleLock: () => void
}) {
  const btn = 'flex h-10 w-10 items-center justify-center rounded-full text-brand-800 hover:bg-brand-50'
  return (
    <div
      aria-label="Aksi cepat elemen"
      className="absolute z-20 flex -translate-x-1/2 items-center gap-0.5 rounded-full border border-brand-200 bg-white/95 px-1 py-0.5 shadow-lg"
      style={style}
    >
      {canDuplicate && (
        <button type="button" aria-label="Gandakan" title="Gandakan" className={btn} onClick={onDuplicate}>
          <Copy size={16} />
        </button>
      )}
      {canDelete && (
        <button type="button" aria-label="Hapus" title="Hapus" className={`${btn} text-rose-600`} onClick={onDelete}>
          <Trash2 size={16} />
        </button>
      )}
      <button
        type="button"
        aria-label={locked ? 'Buka kunci' : 'Kunci posisi'}
        title={locked ? 'Buka kunci' : 'Kunci posisi'}
        className={btn}
        onClick={onToggleLock}
      >
        {locked ? <Lock size={16} /> : <LockOpen size={16} />}
      </button>
    </div>
  )
}

/** Bar mode crop foto: Batal/Selesai jelas, zoom, putar halus, flip. */
export function CropBar({
  zoom, minZoom, onZoom, onFit, onDone, onCancel, angle, onAngle, onFlip,
}: {
  zoom: number
  minZoom: number
  onZoom: (pct: number) => void
  onFit: () => void
  onDone: () => void
  onCancel?: () => void
  angle?: number
  onAngle?: (deg: number) => void
  onFlip?: () => void
}) {
  return (
    <div aria-label="Mode crop foto" className="shrink-0 space-y-1 rounded-xl border border-brand-300 bg-brand-50 p-2">
      <div className="flex items-center gap-2">
        <span className="shrink-0 text-[11px] font-bold text-brand-800">Crop — seret foto</span>
        <input
          type="range" min={minZoom} max={350} value={zoom} aria-label="Zoom crop foto"
          className="min-w-0 flex-1"
          onChange={(e) => onZoom(Number(e.target.value))}
        />
        <span className="w-10 shrink-0 text-right text-[11px] font-semibold text-brand-800">{Math.round(zoom)}%</span>
      </div>
      {onAngle && (
        <div className="flex items-center gap-2">
          <span className="shrink-0 text-[11px] font-semibold text-brand-800">Putar halus</span>
          <input
            type="range" min={-45} max={45} step={0.5} value={angle ?? 0} aria-label="Putar halus foto (derajat)"
            className="min-w-0 flex-1"
            onChange={(e) => onAngle(Number(e.target.value))}
          />
          <span className="w-10 shrink-0 text-right text-[11px] font-semibold text-brand-800">{Math.round(angle ?? 0)}°</span>
        </div>
      )}
      <div className="flex items-center gap-1">
        <Button size="sm" variant="ghost" type="button" className="min-h-11 shrink-0" onClick={onFit}>Pas</Button>
        {onFlip && (
          <Button size="sm" variant="ghost" type="button" className="min-h-11 shrink-0" aria-label="Balik foto" onClick={onFlip}>
            <FlipHorizontal2 size={14} /> Balik
          </Button>
        )}
        <span className="flex-1" />
        {onCancel && (
          <Button size="sm" variant="ghost" type="button" className="min-h-11 shrink-0" onClick={onCancel}>Batal</Button>
        )}
        <Button size="sm" type="button" className="min-h-11 shrink-0" onClick={onDone}>
          <Check size={14} /> Selesai
        </Button>
      </div>
    </div>
  )
}

export interface PositionValues { x: number; y: number; w: number; h: number; angle: number }

/**
 * Panel Posisi ala Canva: Atur (urutan layer), Rata (6 arah ke halaman),
 * angka X/Y/lebar/tinggi/rotasi, pad panah geser presisi.
 */
export function PositionPanel({
  values, onValues, onAlign, onOrder, onNudge, canOrder,
}: {
  values: PositionValues
  onValues: (v: PositionValues) => void
  onAlign: (dir: 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom') => void
  onOrder: (dir: 'front' | 'up' | 'down' | 'back') => void
  onNudge: (dx: number, dy: number) => void
  canOrder: boolean
}) {
  const num = (label: string, key: keyof PositionValues) => (
    <label className="block text-[11px] font-semibold text-slate-600">
      {label}
      <input
        type="number"
        aria-label={label}
        value={Math.round(values[key])}
        onChange={(e) => onValues({ ...values, [key]: Number(e.target.value) || 0 })}
        className="mt-0.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm"
      />
    </label>
  )
  const alignBtn = (dir: Parameters<typeof onAlign>[0], label: string, icon: ReactNode) => (
    <ToolBtn label={label} onClick={() => onAlign(dir)}>{icon}</ToolBtn>
  )
  return (
    <div aria-label="Panel posisi" className="shrink-0 space-y-2 rounded-xl border border-brand-200 bg-white p-2">
      <div className="flex flex-wrap items-center gap-1">
        <span className="w-12 shrink-0 text-[11px] font-bold text-brand-800">Atur</span>
        <ToolBtn label="Paling depan" disabled={!canOrder} onClick={() => onOrder('front')}>Depan</ToolBtn>
        <ToolBtn label="Layer naik" disabled={!canOrder} onClick={() => onOrder('up')}><ChevronUp size={15} /></ToolBtn>
        <ToolBtn label="Layer turun" disabled={!canOrder} onClick={() => onOrder('down')}><ChevronDown size={15} /></ToolBtn>
        <ToolBtn label="Paling belakang" disabled={!canOrder} onClick={() => onOrder('back')}>Belakang</ToolBtn>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <span className="w-12 shrink-0 text-[11px] font-bold text-brand-800">Rata</span>
        {alignBtn('left', 'Rata kiri halaman', <AlignStartVertical size={15} />)}
        {alignBtn('centerX', 'Tengah kiri-kanan', <AlignCenterVertical size={15} />)}
        {alignBtn('right', 'Rata kanan halaman', <AlignEndVertical size={15} />)}
        {alignBtn('top', 'Rata atas halaman', <AlignStartHorizontal size={15} />)}
        {alignBtn('centerY', 'Tengah atas-bawah', <AlignCenterHorizontal size={15} />)}
        {alignBtn('bottom', 'Rata bawah halaman', <AlignEndHorizontal size={15} />)}
      </div>
      <div className="grid grid-cols-5 gap-1.5">
        {num('X', 'x')}{num('Y', 'y')}{num('Lebar', 'w')}{num('Tinggi', 'h')}{num('Putar°', 'angle')}
      </div>
      <div className="flex items-center gap-2">
        <span className="w-12 shrink-0 text-[11px] font-bold text-brand-800">Geser</span>
        <div className="grid grid-cols-3 gap-0.5" aria-label="Pad panah geser presisi">
          <span />
          <ToolBtn label="Geser atas" onClick={() => onNudge(0, -5)}><ArrowUp size={15} /></ToolBtn>
          <span />
          <ToolBtn label="Geser kiri" onClick={() => onNudge(-5, 0)}><ArrowLeft size={15} /></ToolBtn>
          <ToolBtn label="Geser bawah" onClick={() => onNudge(0, 5)}><ArrowDown size={15} /></ToolBtn>
          <ToolBtn label="Geser kanan" onClick={() => onNudge(5, 0)}><ArrowRight size={15} /></ToolBtn>
        </div>
        <span className="text-[11px] text-slate-400">5px sekali ketuk</span>
      </div>
    </div>
  )
}

/** Pemilih font: daftar tampil dengan font-nya sendiri + pencarian + centang. */
export function FontPicker({
  families, value, onPick,
}: {
  families: string[]
  value: string
  onPick: (family: string) => void
}) {
  const [q, setQ] = useState('')
  const shown = families.filter((f) => f.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <div aria-label="Pilih font" className="shrink-0 rounded-xl border border-brand-200 bg-white p-2">
      <label className="flex items-center gap-2 rounded-lg border border-slate-300 px-2">
        <Search size={14} className="shrink-0 text-slate-400" />
        <input
          type="search"
          aria-label="Cari font"
          placeholder="Cari font…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="min-h-11 min-w-0 flex-1 bg-transparent text-sm outline-none"
        />
      </label>
      <ul className="mt-1 max-h-44 overflow-y-auto overscroll-contain">
        {shown.map((f) => (
          <li key={f}>
            <button
              type="button"
              aria-label={`Font ${f}`}
              aria-pressed={f === value}
              onClick={() => onPick(f)}
              className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-3 text-left text-base ${f === value ? 'bg-brand-50 font-bold text-brand-800' : 'text-slate-700 hover:bg-slate-50'}`}
              style={{ fontFamily: `'${f}', sans-serif` }}
            >
              <span className="truncate">{f}</span>
              {f === value && <Check size={16} className="shrink-0 text-brand-600" />}
            </button>
          </li>
        ))}
        {shown.length === 0 && <li className="px-3 py-2 text-xs text-slate-400">Font tidak ditemukan.</li>}
      </ul>
    </div>
  )
}

/** Swatch warna dengan centang pada warna aktif. */
export function ColorSwatches({
  colors, value, onPick, labelPrefix,
}: {
  colors: string[]
  value: string
  onPick: (color: string) => void
  labelPrefix: string
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {colors.map((c) => {
        const active = value.toLowerCase() === c.toLowerCase()
        return (
          <button
            key={c}
            type="button"
            aria-label={`${labelPrefix} ${c}`}
            aria-pressed={active}
            onClick={() => onPick(c)}
            className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 ${active ? 'border-brand-600' : 'border-slate-300'}`}
            style={{ backgroundColor: c }}
          >
            {active && <Check size={16} className={c.toLowerCase() === '#ffffff' || c.toLowerCase() === '#fdf6ea' ? 'text-brand-700' : 'text-white'} />}
          </button>
        )
      })}
    </div>
  )
}

/**
 * Sheet bawah editor full satu layar (2026-12-17): panel menimpa
 * sementara di atas bar bawah dengan gagang + tombol tutup; kanvas di
 * belakangnya tidak menyusut, menutup sheet mengembalikan kanvas penuh.
 * Wadah editor harus `relative`.
 */
export function EditorSheet({
  title, onClose, children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  return (
    <div
      role="dialog"
      aria-label={`Panel ${title}`}
      className="absolute inset-x-0 bottom-14 z-30 flex max-h-[46dvh] flex-col rounded-t-2xl border border-slate-200 bg-white px-3 pb-3 pt-1.5 shadow-[0_-10px_30px_rgba(0,0,0,0.18)]"
    >
      <div aria-hidden="true" className="mx-auto mb-1 h-1 w-10 shrink-0 rounded-full bg-slate-300" />
      <div className="flex shrink-0 items-center justify-between gap-2">
        <p className="text-xs font-bold text-brand-800">{title}</p>
        <button
          type="button"
          aria-label={`Tutup panel ${title}`}
          onClick={onClose}
          className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-500 hover:bg-brand-50 hover:text-brand-700"
        >
          <X size={17} />
        </button>
      </div>
      <div className="min-h-0 overflow-y-auto overscroll-contain">{children}</div>
    </div>
  )
}

/**
 * Bar kategori bawah editor: SATU baris. Ketuk kategori membuka sheet-nya,
 * ketuk lagi menutup. Saat elemen terpilih bar ini digantikan toolbar
 * kontekstual (pemanggil yang mengatur), jadi tidak pernah dua baris.
 */
export function EditorTabBar<T extends string>({
  tabs, active, panelOpen, onPick,
}: {
  tabs: { id: T; label: string; icon: LucideIcon }[]
  active: T
  panelOpen: boolean
  onPick: (id: T) => void
}) {
  return (
    <div role="tablist" aria-label="Panel edit" className="grid shrink-0 gap-1 rounded-xl bg-slate-100 p-1" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={panelOpen && active === t.id}
          onClick={() => onPick(t.id)}
          className={`flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-1 py-1.5 text-[11px] font-semibold transition ${panelOpen && active === t.id ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
        >
          <t.icon size={16} /> {t.label}
        </button>
      ))}
    </div>
  )
}
