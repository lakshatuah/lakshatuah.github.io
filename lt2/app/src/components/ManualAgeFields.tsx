/** Isian USIA MANUAL bersama form Daftar publik (termasuk claim Golden
 *  Ticket) dan Daftar Manual staf — UI sama persis di kedua form:
 *  dua kotak kecil berdampingan [tahun] tahun [bulan] bulan, di
 *  bawahnya langsung "Masuk kategori: Baby/Kids/Open" dihitung dari
 *  usia + batas kategori event yang sama dengan aturan tanggal lahir,
 *  atau pesan jelas bila kategori itu tidak dibuka / bulan ≥12.
 *  Kategori TIDAK dipilih peserta — server menghitungnya dari
 *  ageYears + ageMonths (categorySource MANUAL, birthDate kosong). */
import type { Category } from '../types'
import { categoryLabel, classifyManualAge, manualAgeDisplay } from '../lib/utils'

export interface ManualAgeFieldsProps {
  ageYears: string
  ageMonths: string
  onAgeYears: (value: string) => void
  onAgeMonths: (value: string) => void
  babyMaxMonths?: number
  kidsMaxMonths?: number
  enabledCategories: readonly Category[]
  /** Error validasi dari form (tampil bila belum ada pesan langsung). */
  error?: string
  /** Daftar Manual staf: usia boleh kosong (dua kotak kosong). */
  allowEmpty?: boolean
  onBackToBirthDate: () => void
}

const onlyDigits = (value: string): string => value.replace(/\D/g, '').slice(0, 3)

export function ManualAgeFields({
  ageYears, ageMonths, onAgeYears, onAgeMonths,
  babyMaxMonths, kidsMaxMonths, enabledCategories,
  error, allowEmpty = false, onBackToBirthDate,
}: ManualAgeFieldsProps) {
  const yearsFilled = ageYears.trim() !== ''
  const monthsFilled = ageMonths.trim() !== ''
  const bothFilled = yearsFilled && monthsFilled
  const months = Number(ageMonths)
  const monthsTooBig = monthsFilled && Number.isInteger(months) && months >= 12
  const age = bothFilled && !monthsTooBig
    ? classifyManualAge(Number(ageYears), months, { babyMaxMonths, kidsMaxMonths, enabledCategories })
    : null
  const liveMessage = monthsTooBig
    ? 'Bulan maksimal 11, tambahkan ke tahun'
    : age && !age.eligible
      ? `Usia ini masuk ${categoryLabel(age.category)}, kategori ${categoryLabel(age.category)} tidak dibuka di event ini`
      : ''
  const shownError = liveMessage || error || ''

  return (
    <div>
      <p className="label mb-1.5">Usia {allowEmpty ? '(boleh kosong)' : '*'}</p>
      <div className="flex items-center gap-1.5">
        <input
          type="number" inputMode="numeric" min={0} aria-label="Usia tahun"
          className="input min-w-0 flex-1 px-2 text-center"
          value={ageYears} placeholder="0"
          onChange={(e) => onAgeYears(onlyDigits(e.target.value))}
        />
        <span className="shrink-0 text-xs font-semibold text-slate-600">tahun</span>
        <input
          type="number" inputMode="numeric" min={0} max={11} aria-label="Usia bulan"
          aria-invalid={monthsTooBig || undefined}
          className={`input min-w-0 flex-1 px-2 text-center ${monthsTooBig ? 'border-rose-400 ring-2 ring-rose-100' : ''}`}
          value={ageMonths} placeholder="0"
          onChange={(e) => onAgeMonths(onlyDigits(e.target.value))}
        />
        <span className="shrink-0 text-xs font-semibold text-slate-600">bulan</span>
      </div>
      {age && age.eligible && (
        <p className="mt-1.5 text-[11px] font-bold text-brand-800" role="status">
          Masuk kategori: {categoryLabel(age.category)}
        </p>
      )}
      {shownError && (
        <p className="mt-1.5 text-[11px] font-medium text-rose-600" role="alert">{shownError}</p>
      )}
      <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
        Tanpa tanggal lahir{age && age.eligible ? ` — frame menampilkan Usia: ${manualAgeDisplay(Number(ageYears), months)}` : ''}, cek status cukup nomor WhatsApp.
      </p>
      <button type="button" className="mt-1 text-[11px] font-semibold text-brand-700 underline" onClick={onBackToBirthDate}>
        Isi tanggal lahir saja
      </button>
    </div>
  )
}
