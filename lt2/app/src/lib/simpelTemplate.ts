/**
 * Penyederhanaan Template Designer + editor + Aset (2026-12-24) —
 * logika murni di balik permukaan bahasa awam:
 * - "Pengaturan" per desain: tiap bagian Berubah otomatis / Tetap
 *   seperti desain, dipetakan dua arah ke disabledTokens yang sudah
 *   ada (layoutConfig.customDesigns[].disabledTokens).
 * - "Pilih desain" di editor: rencana ganti desain yang mempertahankan
 *   data peserta, foto terpilih, dan posisi/zoom foto.
 * - Tombol geser posisi (nudge) editor Craft: langkah 1px/10px dan
 *   penggabungan riwayat undo supaya ketukan beruntun jadi satu langkah.
 *   Implementasi di public/craft/v1/index.html meniru aturan ini.
 * - Preview foto Aset: navigasi antar foto dalam satu folder dengan
 *   batas ujung yang jelas (tidak memutar diam-diam).
 */
import { disabledTokensForDesign } from '../assets/masterPsd'
import type { GeneratedDesign, PhotoFit } from '../types'

/** Bagian template dalam bahasa awam (urutan tampil di Pengaturan). */
export const PENGATURAN_BAGIAN: { token: string; label: string; contoh: string }[] = [
  { token: 'tema_event', label: 'Tema', contoh: 'tema event ini' },
  { token: 'tagline', label: 'Tagline', contoh: 'tagline event ini' },
  { token: 'biaya_daftar', label: 'Biaya', contoh: 'harga paket peserta' },
  { token: 'nomor_peserta', label: 'Nomor', contoh: 'nomor peserta' },
  { token: 'nama_anak', label: 'Nama', contoh: 'nama anak' },
  { token: 'usia', label: 'Usia', contoh: 'usia anak' },
  { token: 'domisili', label: 'Domisili', contoh: 'domisili anak' },
  { token: 'predikat_juara', label: 'Predikat', contoh: 'predikat juara' },
  { token: 'kategori', label: 'Kategori', contoh: 'kategori Baby/Kids/Open' },
]

/**
 * Bagian yang relevan untuk satu desain: hanya bagian yang layernya
 * ada di pemetaan desain itu (desain tanpa layer usia tidak perlu
 * saklar usia). Pemetaan kosong/tidak diketahui (desain resmi) =
 * semua bagian, karena mesin resmi mengisi semuanya.
 */
export const bagianUntukDesain = (
  mapping: Record<string, string> | undefined,
): typeof PENGATURAN_BAGIAN => {
  if (!mapping || !Object.keys(mapping).length) return PENGATURAN_BAGIAN
  return PENGATURAN_BAGIAN.filter((b) => !!mapping[b.token])
}

/** true = bagian berubah otomatis (token hidup), false = tetap seperti desain. */
export const pengaturanDariDisabled = (
  disabledTokens: string[],
): Record<string, boolean> => Object.fromEntries(
  PENGATURAN_BAGIAN.map((b) => [b.token, !disabledTokens.includes(b.token)]),
)

/**
 * Pengaturan efektif satu desain: pilihan tersimpan Owner menang;
 * belum pernah diatur mengikuti default (frame hijau: Biaya tetap).
 */
export const pengaturanUntukDesain = (
  design?: { name?: string; file?: string; disabledTokens?: string[] } | null,
): Record<string, boolean> => pengaturanDariDisabled(disabledTokensForDesign(design))

/** Ubah satu saklar Pengaturan → daftar disabledTokens baru (dua arah). */
export const disabledDariPengaturan = (
  disabledTokens: string[],
  token: string,
  berubahOtomatis: boolean,
): string[] => (berubahOtomatis
  ? disabledTokens.filter((t) => t !== token)
  : [...new Set([...disabledTokens, token])])

// ---------------------------------------------------------------------------
// Pilih desain di editor
// ---------------------------------------------------------------------------

export interface RencanaGantiDesain {
  /** Desain tujuan yang akan dimuat editor. */
  designId: string
  designLabel: string
  /** Data peserta yang WAJIB tetap sama sesudah ganti desain. */
  registrationId?: string
  variant?: string
  photoId?: string
  /** Posisi/zoom foto dipertahankan sebisa mungkin (fraksi kotak foto). */
  photoFit?: PhotoFit
  /** Penyesuaian edit yang dibawa ke desain tujuan. */
  edit: NonNullable<GeneratedDesign['edit']>
}

/**
 * Rencana ganti desain hasil generate yang sedang diedit: hanya
 * designId/label yang berubah — peserta, varian foto, foto terpilih,
 * dan posisi/zoom foto (termasuk yang baru diatur di editor dan belum
 * disimpan, lewat currentPhotoFit) dipertahankan. Dokumen layer mesin
 * prototipe desain lama dibuang karena tidak berlaku di desain tujuan.
 */
export const rencanaGantiDesain = (
  design: GeneratedDesign,
  target: { id: string; label: string },
  currentPhotoFit?: PhotoFit | null,
): RencanaGantiDesain => {
  const photoFit = currentPhotoFit ?? design.edit?.photoFit
  const edit: NonNullable<GeneratedDesign['edit']> = {
    ...(design.edit ?? {}),
    designId: target.id,
    ...(photoFit ? { photoFit: { ...photoFit } } : {}),
  }
  delete edit.protoDoc
  delete edit.protoPosterDoc
  delete edit.protoAwardDoc
  delete edit.protoGridDoc
  delete edit.protoBannerDoc
  return {
    designId: target.id,
    designLabel: target.label,
    registrationId: design.registrationId,
    variant: design.variant,
    photoId: design.edit?.photoId,
    photoFit: photoFit ? { ...photoFit } : undefined,
    edit,
  }
}

// ---------------------------------------------------------------------------
// Geser posisi elemen (nudge) editor Craft
// ---------------------------------------------------------------------------

export type ArahGeser = 'kiri' | 'atas' | 'bawah' | 'kanan'
export type ModeGeser = 'halus' | 'besar'

/** Langkah geser: halus = 1px, besar = 10px (kanvas desain). */
export const langkahGeser = (mode: ModeGeser): number => (mode === 'besar' ? 10 : 1)

export const deltaGeser = (
  arah: ArahGeser,
  mode: ModeGeser,
): { dx: number; dy: number } => {
  const s = langkahGeser(mode)
  switch (arah) {
    case 'kiri': return { dx: -s, dy: 0 }
    case 'kanan': return { dx: s, dy: 0 }
    case 'atas': return { dx: 0, dy: -s }
    case 'bawah': return { dx: 0, dy: s }
  }
}

/** Jendela penggabungan ketukan geser menjadi satu langkah undo (ms). */
export const GESER_GABUNG_MS = 700

/**
 * Riwayat undo geser: ketukan beruntun dalam jendela gabung mengganti
 * snapshot teratas (satu langkah undo untuk seluruh rentetan), ketukan
 * sesudah jeda menambah langkah baru. Mengembalikan tumpukan baru +
 * waktu ketukan terakhir.
 */
export const riwayatGeser = (
  stack: string[],
  snapshot: string,
  now: number,
  lastAt: number | null,
): { stack: string[]; lastAt: number } => {
  if (lastAt !== null && now - lastAt <= GESER_GABUNG_MS && stack.length > 1) {
    return { stack: [...stack.slice(0, -1), snapshot], lastAt: now }
  }
  return { stack: [...stack, snapshot], lastAt: now }
}

// ---------------------------------------------------------------------------
// Preview foto Aset & Generate
// ---------------------------------------------------------------------------

/**
 * Navigasi preview antar foto dalam satu folder: berhenti di ujung
 * (tidak memutar ke awal), supaya indikator posisi selalu jujur.
 */
export const navigasiPreview = (
  index: number,
  arah: -1 | 1,
  total: number,
): number => {
  if (total <= 0) return 0
  return Math.max(0, Math.min(total - 1, index + arah))
}

export const indikatorPreview = (index: number, total: number): string =>
  total <= 0 ? '0 / 0' : `${Math.max(0, Math.min(total - 1, index)) + 1} / ${total}`
