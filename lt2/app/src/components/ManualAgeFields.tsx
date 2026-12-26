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
    <div className="min-w-0">
      <p className="label mb-1.5">Usia anak {allowEmpty ? '(boleh kosong)' : '*'}</p>
      {/* Dua sel sama lebar memenuhi kolomnya; satuan di bawah kotak.
          Susunan lama [kotak] tahun [kotak] bulan dalam setengah kolom
          grid menyisakan kotak ±35px di HP — angka terpotong/tidak
          kelihatan (screenshot 2026-12-26). type="text" + inputMode
          numeric: keyboard angka tetap muncul, tanpa spinner bawaan
          type="number" yang ikut memakan lebar kotak sempit. */}
      <div className="grid grid-cols-2 gap-2">
        <label className="block min-w-0">
          <input
            type="text" inputMode="numeric" pattern="[0-9]*" aria-label="Usia tahun"
            className="input w-full min-w-0 px-1 py-2 text-center text-base font-bold"
            value={ageYears} placeholder="0"
            onChange={(e) => onAgeYears(onlyDigits(e.target.value))}
          />
          <span className="mt-0.5 block text-center text-[11px] font-semibold text-slate-600">tahun</span>
        </label>
        <label className="block min-w-0">
          <input
            type="text" inputMode="numeric" pattern="[0-9]*" aria-label="Usia bulan"
            aria-invalid={monthsTooBig || undefined}
            className={`input w-full min-w-0 px-1 py-2 text-center text-base font-bold ${monthsTooBig ? 'border-rose-400 ring-2 ring-rose-100' : ''}`}
            value={ageMonths} placeholder="0"
            onChange={(e) => onAgeMonths(onlyDigits(e.target.value))}
          />
          <span className="mt-0.5 block text-center text-[11px] font-semibold text-slate-600">bulan</span>
        </label>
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
