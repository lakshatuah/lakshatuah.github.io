import type { GeneratedDesign, Registration } from '../types'
import { padNumber } from './utils'

/**
 * Satu folder per peserta untuk tab Peserta di Aset & Generate
 * (rapikan aset 2026-12-16, tersinkron rancangan APK): foto mentah dan
 * hasil ber-frame peserta yang sama tinggal di SATU folder — bukan
 * kartu peserta di atas lalu folder Hasil Generate terpisah di bawah
 * (folder dobel). Modul ini murni supaya pengelompokan, hitungan, dan
 * saringan bisa diuji tanpa render.
 */

export type ParticipantFolderFilter = 'ALL' | 'POSTED' | 'NOT_POSTED' | 'FRAME_INCOMPLETE' | 'FRAME_READY'

export interface ParticipantFolder {
  /** Kunci folder = id pendaftaran (stabil, tidak dobel). */
  key: string
  registration: Registration
  /** Jumlah foto mentah peserta. */
  rawCount: number
  /** Hasil ber-frame (PARTICIPANT_FRAME) peserta ini, urut foto 1..N. */
  framedDesigns: GeneratedDesign[]
  /** Jumlah ber-frame yang tersimpan di browser ini. */
  framedCount: number
  /** Sudah ditandai diposting ke IG. */
  posted: boolean
  /** Semua foto mentah sudah punya hasil ber-frame tersimpan. */
  frameComplete: boolean
  /** Server menyatakan ber-frame siap (frameReady) — sumber kebenaran
   *  lintas perangkat, bukan hanya hasil generate browser ini. */
  serverFrameReady: boolean
}

/** Indeks foto dari variant hasil generate (`<regId>-foto-3` → 3). */
export const framedPhotoIndex = (design: Pick<GeneratedDesign, 'variant' | 'title'>): number => {
  const fromVariant = /-foto-(\d+)$/.exec(design.variant ?? '')
  if (fromVariant) return Number(fromVariant[1])
  const fromTitle = /foto\s*(\d+)/i.exec(design.title)
  return fromTitle ? Number(fromTitle[1]) : Number.MAX_SAFE_INTEGER
}

/**
 * Desain edit langsung untuk frame peserta yang BELUM ada di perangkat
 * ini (perbaikan 2026-12-17): tombol Edit tidak lagi menunggu generate
 * frame otomatis selesai (bisa >60 dtk di HP: resolve foto backend +
 * render semua foto + simpan aset), melainkan membuka editor Craft
 * seketika dengan desain sintetis bervarian sama persis hasil generate
 * (`<regId>-foto-N`, judul `<nama> · Foto N`). Editor memuat master/
 * desain + token + foto peserta langsung; aset PNG+PSD baru tercipta
 * saat pengguna menekan Simpan di editor (saveCraftEditedDesign →
 * saveGeneratedDesign, dedupe varian yang sama), jadi tidak ada aset
 * setengah jadi dan arsip Telegram tetap lewat jalur simpan biasa.
 * `pngKey` kosong = belum ada berkas; psdStatus 'none' supaya gerbang
 * menunggu-PSD editor tidak menahan.
 */
export const participantFrameEditDesign = (
  registration: Registration,
  photoIndex: number,
): GeneratedDesign => ({
  id: `edit-langsung-${registration.id}-foto-${photoIndex}`,
  eventId: registration.eventId,
  registrationId: registration.id,
  templateType: 'PARTICIPANT_FRAME',
  variant: `${registration.id}-foto-${photoIndex}`,
  title: `${registration.childFullName} · Foto ${photoIndex}`,
  pngKey: '',
  psdStatus: 'none',
  createdAt: new Date().toISOString(),
})

export const buildParticipantFolders = (
  registrations: Registration[],
  designs: GeneratedDesign[],
): ParticipantFolder[] => {
  const framedByReg = new Map<string, GeneratedDesign[]>()
  for (const design of designs) {
    if (design.templateType !== 'PARTICIPANT_FRAME' || !design.registrationId) continue
    const list = framedByReg.get(design.registrationId) ?? []
    list.push(design)
    framedByReg.set(design.registrationId, list)
  }
  const folders = registrations.map((registration) => {
    const framedDesigns = [...(framedByReg.get(registration.id) ?? [])]
      .sort((a, b) => framedPhotoIndex(a) - framedPhotoIndex(b) || a.createdAt.localeCompare(b.createdAt))
    const serverFramed = registration.frameReady
      ? registration.photos.length
      : registration.photos.filter((ph) => ph.frameReady).length
    const framedCount = Math.max(framedDesigns.length, serverFramed)
    return {
      key: registration.id,
      registration,
      rawCount: registration.photos.length,
      framedDesigns,
      framedCount,
      posted: registration.isPostedToIg || ['PUBLISHED', 'JUDGED', 'FULFILLED'].includes(registration.status),
      frameComplete: registration.photos.length > 0 && framedCount >= registration.photos.length,
      serverFrameReady: !!registration.frameReady || serverFramed > 0,
    }
  })
  folders.sort((a, b) => {
    const aNum = a.registration.participantNumber ?? Number.MAX_SAFE_INTEGER
    const bNum = b.registration.participantNumber ?? Number.MAX_SAFE_INTEGER
    if (aNum !== bNum) return aNum - bNum
    return a.registration.childFullName.localeCompare(b.registration.childFullName, 'id', { sensitivity: 'base' })
  })
  return folders
}

/**
 * Hasil ber-frame yang pemiliknya tidak ada di daftar peserta aktif
 * (pendaftaran terhapus / event lain). Ditampilkan terpisah apa adanya
 * supaya tidak hilang diam-diam — dan tidak jadi folder dobel untuk
 * peserta yang masih ada.
 */
export const orphanFramedDesigns = (
  registrations: Registration[],
  designs: GeneratedDesign[],
): GeneratedDesign[] => {
  const known = new Set(registrations.map((r) => r.id))
  return designs.filter((d) => d.templateType === 'PARTICIPANT_FRAME' && (!d.registrationId || !known.has(d.registrationId)))
}

export const filterParticipantFolders = (
  folders: ParticipantFolder[],
  query: string,
  filter: ParticipantFolderFilter,
  category: string,
): ParticipantFolder[] => {
  const q = query.trim().toLowerCase()
  const qNumber = q.replace(/^#/, '')
  const isNumberQuery = /^\d+$/.test(qNumber)
  return folders.filter((folder) => {
    const reg = folder.registration
    if (category !== 'ALL' && reg.category !== category) return false
    if (filter === 'POSTED' && !folder.posted) return false
    if (filter === 'NOT_POSTED' && folder.posted) return false
    if (filter === 'FRAME_INCOMPLETE' && folder.frameComplete) return false
    if (filter === 'FRAME_READY' && !folder.frameComplete) return false
    if (!q) return true
    if (reg.childFullName.toLowerCase().includes(q)) return true
    if ((reg.instagramHandle ?? '').toLowerCase().includes(q)) return true
    if (isNumberQuery && reg.participantNumber !== undefined) {
      if (padNumber(reg.participantNumber) === padNumber(Number(qNumber))) return true
      if (String(reg.participantNumber) === String(Number(qNumber))) return true
    }
    return false
  })
}

/** Folder terbuka bawaan: hanya bila peserta sedikit (halaman ringan). */
export const defaultOpenFolderKeys = (folders: ParticipantFolder[]): Set<string> =>
  folders.length <= 12 ? new Set(folders.map((f) => f.key)) : new Set()
