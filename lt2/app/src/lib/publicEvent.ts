import type { AppState, ContestEvent } from '../types'
import { isTestEventTitle } from './utils'

/**
 * Satu sumber kebenaran event publik + kejujuran tenggat (review
 * 2026-12-16). Event Ke-4 ditutup sesuai pengaturan event: status boleh
 * masih OPEN di server, tetapi bila tenggat tutup (23:59 WIB tanggal
 * tutup) sudah lewat — atau server mengirim registrationClosed — UI
 * publik wajib bilang "Pendaftaran ditutup" dan wizard tidak jalan.
 * Owner memperpanjang dari pengaturan event (closeDate/status) dan UI
 * membuka lagi dengan sendirinya karena hitungan ini murni dari data.
 */

/** Akhir hari tanggal tutup menurut WIB (23:59:59 Asia/Jakarta). */
export const closeDeadlineMs = (closeDate: string): number => {
  const plain = /^(\d{4})-(\d{2})-(\d{2})$/.exec((closeDate ?? '').trim())
  if (plain) return Date.UTC(Number(plain[1]), Number(plain[2]) - 1, Number(plain[3]), 16, 59, 59)
  const instant = new Date(closeDate).getTime()
  if (Number.isNaN(instant)) return Number.NaN
  const wib = new Date(instant + 7 * 3_600_000)
  return Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate(), 16, 59, 59)
}

/** Pendaftaran event ini sudah tertutup (status bukan OPEN, flag server,
 *  atau tenggat lewat). Tanggal rusak tidak menutup diam-diam. */
export const isRegistrationClosed = (
  event: Pick<ContestEvent, 'status' | 'closeDate' | 'registrationClosed'> | null | undefined,
  now: number = Date.now(),
): boolean => {
  if (!event) return true
  if (event.registrationClosed) return true
  if (event.status !== 'OPEN') return true
  const deadline = closeDeadlineMs(event.closeDate)
  return !Number.isNaN(deadline) && now > deadline
}

export const isRegistrationOpen = (
  event: Pick<ContestEvent, 'status' | 'closeDate' | 'registrationClosed'> | null | undefined,
  now: number = Date.now(),
): boolean => !!event && !isRegistrationClosed(event, now)

/**
 * Event publik yang sama untuk Beranda / Daftar / Galeri / header:
 * event aktif (pemilih staf) bila bukan DRAFT/TEST, selain itu event
 * pendaftaran-terbuka pertama, selain itu event non-DRAFT/TEST terbaru.
 * Sebelumnya tiap halaman memilih sendiri sehingga bisa beda event.
 */
export const publicEventFor = (
  events: ContestEvent[],
  activeEventId?: number,
  now: number = Date.now(),
): ContestEvent | undefined => {
  const visible = events.filter((e) => e.status !== 'DRAFT' && !isTestEventTitle(e.title))
  const active = visible.find((e) => e.id === activeEventId)
  // Event aktif yang pendaftarannya terbuka menang; bila event aktif
  // sudah tertutup tetapi ada event lain yang terbuka, publik diarahkan
  // ke yang terbuka (wizard tidak boleh tertutup oleh event lama).
  // Bila tidak ada yang terbuka, event aktif tetap ditampilkan jujur
  // tertutup (kasus Event Ke-4 sesudah tenggat).
  if (active && isRegistrationOpen(active, now)) return active
  return visible.find((e) => isRegistrationOpen(e, now))
    ?? active
    ?? [...visible].sort((a, b) => b.eventNumber - a.eventNumber)[0]
    ?? events[events.length - 1]
}

/** Tone badge status event yang konsisten di semua halaman. */
export const eventStatusTone = (
  event: Pick<ContestEvent, 'status' | 'closeDate' | 'registrationClosed'> | null | undefined,
  now: number = Date.now(),
): 'green' | 'amber' | 'blue' | 'slate' => {
  if (!event) return 'slate'
  if (isRegistrationOpen(event, now)) return 'green'
  if (event.status === 'OPEN') return 'amber' // tenggat lewat, belum diumumkan
  if (event.status === 'ANNOUNCED') return 'blue'
  if (event.status === 'CLOSED_JUDGING') return 'amber'
  return 'slate'
}

/** Label status jujur: OPEN tapi tenggat lewat = "Pendaftaran Ditutup". */
export const publicEventStatusLabel = (
  event: Pick<ContestEvent, 'status' | 'closeDate' | 'registrationClosed'> | null | undefined,
  now: number = Date.now(),
): string => {
  if (!event) return 'Belum ada event'
  if (isRegistrationOpen(event, now)) return 'Pendaftaran Dibuka'
  if (event.status === 'OPEN') return 'Pendaftaran Ditutup'
  if (event.status === 'CLOSED_JUDGING') return 'Penjurian Berlangsung'
  if (event.status === 'ANNOUNCED') return 'Pemenang Diumumkan'
  if (event.status === 'DRAFT') return 'Segera Dibuka'
  return 'Event Berakhir'
}

/**
 * Bukti sosial publik (review live 2026-12-25): menu/halaman Pemenang &
 * Testimoni hanya ditawarkan ke publik bila isinya benar-benar ada.
 * Definisi sama dengan halaman Pemenang/Testimoni: pemenang hanya dari
 * event non-TEST yang sudah diumumkan; testimoni hanya yang APPROVED
 * dan bukan dummy Mode Uji. Selama kosong, menu disembunyikan (rute
 * Pemenang dialihkan ke Beranda; formulir Testimoni tetap bisa dibuka
 * lewat tautan langsung) — tidak ada testimoni/pemenang karangan.
 */
export const hasPublicWinners = (state: Pick<AppState, 'events' | 'winners'>): boolean => {
  const announcedIds = new Set(
    state.events
      .filter((e) => (e.status === 'ANNOUNCED' || e.status === 'ARCHIVED') && !isTestEventTitle(e.title))
      .map((e) => e.id),
  )
  return state.winners.some((w) => announcedIds.has(w.eventId))
}

export const hasApprovedTestimonials = (state: Pick<AppState, 'testimonials'>): boolean =>
  state.testimonials.some(
    (t) => t.status === 'APPROVED' && t.eventLabel !== 'Event Uji' && !isTestEventTitle(t.eventLabel)
      && !!t.name?.trim() && (!!t.quote?.trim() || !!t.mediaType),
  )
