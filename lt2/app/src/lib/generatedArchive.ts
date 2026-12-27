/**
 * Arsip hasil generate lintas device (2026-12-27): frame PNG + PSD
 * peserta tersimpan di server (Telegram lewat GAS) per foto, bukan
 * hanya di browser pembuatnya.
 *
 * Kontrak backend:
 * - Aksi staf `listGeneratedAssets {registrationId}` (atau bulk
 *   `{eventId}` semua peserta event) →
 *   `{items:[{archiveId,kind,artifactKind,photoId,registrationId,
 *   fileName,sizeBytes,status,sentAt,createdAt}]}` terbaru dulu,
 *   termasuk thumbnail FRAME_THUMB + PARTICIPANT_FRAME/PSD. Prefetch
 *   daftar memakai filter backend `kinds` + `artifactKinds` +
 *   `fields:'minimal'` (archiveId,kind,artifactKind,photoId,
 *   registrationId,winnerId,sentAt,createdAt) — backend lama yang
 *   mengabaikan param tetap toleran (item penuh, disaring lokal).
 * - `archiveTelegramFile` kind GENERATED, artifactKind
 *   PARTICIPANT_FRAME (dengan thumbBase64 sampul galeri) /
 *   PARTICIPANT_PSD, photoId terisi; server mengganti bersih arsip
 *   lama foto+jenis yang sama.
 * - `getPhoto {archiveId}` (alias photoId, backend v105) →
 *   `{mimeType,base64,fileName}` untuk mengunduh kembali
 *   frame/thumbnail/PSD dari server.
 *
 * Alur folder peserta (sinkron instan v162): buka folder →
 * listGeneratedAssets → thumbnail FRAME_THUMB diunduh dulu paralel
 * maks 2 (cache persisten IndexedDB artwork + peta localStorage per
 * registration:photo:archiveId) supaya grid langsung menampilkan
 * frame server, lalu PNG penuh satu per satu (maks 1) menyusul dengan
 * callback progres; frame server yang belum ada lokal (atau lebih
 * baru dari lokal) disimpan ke penyimpanan hasil lokal yang ada
 * (IndexedDB artwork + meta) dan langsung tampil TANPA generate
 * ulang. Daftar Aset dibuka → SATU bulk listGeneratedAssets {eventId}
 * (cache TTL + dedupe in-flight) untuk hitungan saja; thumbnail hanya
 * diunduh untuk baris halaman yang terlihat / folder yang dibuka,
 * bukan semua peserta (HP RAM 4 GB). Hasil lokal yang belum ada di
 * server (peserta lama) diunggah latar belakang lewat antrean
 * persisten di bawah. Generate ulang hanya paksa user atau arsip
 * server memang belum ada (auto-regen lama = fallback di AsetPeserta).
 * Gagal sinkron TIDAK PERNAH menghalangi Bagikan/generate lokal.
 */
import { gas, isGasEnabled, GAS_UPLOAD_TIMEOUT_MS } from './gas'
import { resolveGasRegistrationId } from './gasMap'
import { artworkObjectUrl, getArtworkBlob, resolveArtwork, saveArtwork, saveGeneratedDesignMeta } from './assetStore'
import { archiveTelegramFile, blobToBase64, writeLocalArchiveMark } from './telegramArchive'
import { makeFrameThumbBase64 } from './frameThumb'
import { framedPhotoIndex } from './participantFolders'
import { uid } from './utils'
import type { GeneratedDesign, Registration } from '../types'

export const PARTICIPANT_FRAME_ARTIFACT = 'PARTICIPANT_FRAME'
export const PARTICIPANT_PSD_ARTIFACT = 'PARTICIPANT_PSD'
export type ParticipantArtifactKind = typeof PARTICIPANT_FRAME_ARTIFACT | typeof PARTICIPANT_PSD_ARTIFACT

export const FRAME_THUMB_ARTIFACT = 'FRAME_THUMB'

export interface ServerGeneratedAsset {
  archiveId: string
  kind: string
  artifactKind: string
  photoId: string
  registrationId?: string
  winnerId?: string
  fileName: string
  sizeBytes: number
  status: string
  sentAt: string
  createdAt: string
}

/** Arsip server yang berkasnya benar-benar bisa diunduh. */
export const serverAssetReady = (item: Pick<ServerGeneratedAsset, 'status'>): boolean =>
  ['', 'SENT', 'READY'].includes((item.status ?? '').trim().toUpperCase())

const assetTime = (item: Pick<ServerGeneratedAsset, 'sentAt' | 'createdAt'>): number => {
  const t = Date.parse(item.sentAt || item.createdAt || '')
  return Number.isFinite(t) ? t : 0
}

/**
 * Arsip terbaru per (artifactKind, photoId) — murni, diuji. Server
 * mengirim terbaru dulu dan mengganti bersih arsip lama, tetapi urutan
 * tidak dipercaya membabi buta: yang menang adalah sentAt/createdAt
 * paling baru; seri = yang datang lebih dulu (terbaru menurut server).
 * Arsip gagal/dilewati tidak pernah menang atas yang terkirim.
 */
export const latestServerAssets = (
  items: ServerGeneratedAsset[],
): Map<string, ServerGeneratedAsset> => {
  const latest = new Map<string, ServerGeneratedAsset>()
  for (const item of items ?? []) {
    if (!item?.archiveId || !item.photoId) continue
    const kind = (item.kind ?? '').toUpperCase()
    if (kind && kind !== 'GENERATED' && kind !== 'FRAME_THUMB') continue
    const artifactKind = (item.artifactKind || (kind === 'FRAME_THUMB' ? FRAME_THUMB_ARTIFACT : '')).toUpperCase()
    if (!artifactKind) continue
    const key = `${artifactKind}:${item.photoId}`
    const prev = latest.get(key)
    if (!prev) { latest.set(key, item); continue }
    const prevReady = serverAssetReady(prev)
    const ready = serverAssetReady(item)
    if (ready && !prevReady) { latest.set(key, item); continue }
    if (ready === prevReady && assetTime(item) > assetTime(prev)) latest.set(key, item)
  }
  return latest
}

/** photoId slot foto satu desain frame (`<regId>-foto-N` → foto ke-N). */
export const photoIdForDesign = (
  design: Pick<GeneratedDesign, 'variant' | 'title'>,
  registration: Pick<Registration, 'photos'> | undefined,
): string | undefined => {
  if (!registration) return undefined
  const index = framedPhotoIndex(design)
  if (!Number.isFinite(index) || index < 1) return undefined
  return registration.photos[index - 1]?.id
}

export interface ParticipantPhotoSyncPlan {
  photoId: string
  /** Indeks foto 1-based. */
  index: number
  localDesign?: GeneratedDesign
  serverFrame?: ServerGeneratedAsset
  serverPsd?: ServerGeneratedAsset
  /** Thumbnail frame server (FRAME_THUMB) — tampil instan di grid. */
  serverThumb?: ServerGeneratedAsset
  /** Frame server siap unduh dan (belum ada lokal / lebih baru dari lokal). */
  downloadFrame: boolean
  /** Frame lokal ada dan server belum punya / lokal lebih baru. */
  uploadFrame: boolean
  /** PSD lokal ada dan server belum punya / lokal lebih baru. */
  uploadPsd: boolean
  /** PSD hanya ada di server — diunduh malas saat Edit dibuka. */
  psdOnServerOnly: boolean
}

/** Toleransi beda jam antar device sebelum lokal/server dianggap lebih baru. */
export const SYNC_NEWER_SKEW_MS = 60_000

const localDesignTime = (design: GeneratedDesign): number => {
  const t = Date.parse(design.editedAt || design.createdAt || '')
  return Number.isFinite(t) ? t : 0
}

/**
 * Rencana sinkron satu peserta — murni, diuji. `marks` = penanda
 * arsip yang sudah terkirim dari browser ini (kunci antrean →
 * archiveId/artworkKey): frame lokal yang archiveId-nya sama dengan
 * server tidak diunduh ulang walau sentAt server lebih baru dari
 * createdAt lokal (itu unggahan kita sendiri).
 */
export const planParticipantSync = (
  registration: Pick<Registration, 'id' | 'photos'>,
  localDesigns: GeneratedDesign[],
  items: ServerGeneratedAsset[],
  marks: Record<string, GeneratedServerMark> = {},
): ParticipantPhotoSyncPlan[] => {
  const latest = latestServerAssets(items)
  const localByIndex = new Map<number, GeneratedDesign>()
  for (const design of localDesigns) {
    if (design.templateType !== 'PARTICIPANT_FRAME' || design.registrationId !== registration.id) continue
    const index = framedPhotoIndex(design)
    if (Number.isFinite(index) && index >= 1) localByIndex.set(index, design)
  }
  return registration.photos.map((photo, i) => {
    const index = i + 1
    const localDesign = localByIndex.get(index)
    const serverFrameRaw = latest.get(`${PARTICIPANT_FRAME_ARTIFACT}:${photo.id}`)
    const serverPsdRaw = latest.get(`${PARTICIPANT_PSD_ARTIFACT}:${photo.id}`)
    const serverFrame = serverFrameRaw && serverAssetReady(serverFrameRaw) ? serverFrameRaw : undefined
    const serverPsd = serverPsdRaw && serverAssetReady(serverPsdRaw) ? serverPsdRaw : undefined
    const serverThumbRaw = latest.get(`${FRAME_THUMB_ARTIFACT}:${photo.id}`)
    const serverThumb = serverThumbRaw && serverAssetReady(serverThumbRaw) ? serverThumbRaw : undefined
    const frameMark = marks[uploadQueueKey(registration.id, photo.id, PARTICIPANT_FRAME_ARTIFACT)]
    const psdMark = marks[uploadQueueKey(registration.id, photo.id, PARTICIPANT_PSD_ARTIFACT)]
    const localTime = localDesign ? localDesignTime(localDesign) : 0
    // Lokal lebih baru = hasil edit/generate sesudah unggahan terakhir
    // (artworkKey beda dari penanda terkirim). Server lebih baru =
    // archiveId beda dari unggahan kita sendiri (device lain mengganti).
    const frameLocalNewer = !!localDesign?.pngKey && !!serverFrame
      && frameMark?.artworkKey !== localDesign.pngKey
      && localTime > assetTime(serverFrame) + SYNC_NEWER_SKEW_MS
    const frameServerNewer = !!localDesign?.pngKey && !!serverFrame
      && frameMark?.archiveId !== serverFrame.archiveId
      && assetTime(serverFrame) > localTime + SYNC_NEWER_SKEW_MS
    const psdLocalNewer = !!localDesign?.psdKey && !!serverPsd
      && psdMark?.artworkKey !== localDesign.psdKey
      && localTime > assetTime(serverPsd) + SYNC_NEWER_SKEW_MS
    return {
      photoId: photo.id,
      index,
      localDesign,
      serverFrame,
      serverPsd,
      serverThumb,
      downloadFrame: !!serverFrame && (!localDesign?.pngKey || frameServerNewer),
      uploadFrame: !!localDesign?.pngKey && (!serverFrame || frameLocalNewer)
        && frameMark?.artworkKey !== localDesign.pngKey,
      uploadPsd: !!localDesign?.psdKey && localDesign.psdStatus === 'ready'
        && (!serverPsd || psdLocalNewer)
        && psdMark?.artworkKey !== localDesign.psdKey,
      psdOnServerOnly: !!serverPsd && !localDesign?.psdKey,
    }
  })
}

// --- Antrean unggah persisten + penanda terkirim ---------------------------

export interface GeneratedUploadEntry {
  key: string
  registrationId: string
  eventId: number
  photoId: string
  artifactKind: ParticipantArtifactKind
  designId: string
  title: string
  subject: string
  /** Kunci blob lokal (pngKey/psdKey) yang diunggah. */
  artworkKey: string
  fileName: string
  status: 'pending' | 'failed'
  error?: string
  attempts: number
  updatedAt: string
}

export interface GeneratedServerMark {
  archiveId?: string
  artworkKey: string
  at: string
}

const QUEUE_KEY = 'laksha-generated-upload-queue-v1'
const MARKS_KEY = 'laksha-generated-server-marks-v1'
export const GENERATED_SYNC_EVENT = 'laksha-generated-sync-changed'

export const uploadQueueKey = (
  registrationId: string,
  photoId: string,
  artifactKind: string,
): string => `${registrationId}:${photoId}:${artifactKind}`

const readJson = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

const writeJson = (key: string, value: unknown): void => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch { /* penyimpanan penuh — antrean sesi ini tetap jalan dari memori di bawah */ }
}

let memoryQueue: GeneratedUploadEntry[] | null = null
let memoryMarks: Record<string, GeneratedServerMark> | null = null

export const readGeneratedUploadQueue = (): GeneratedUploadEntry[] => {
  const stored = readJson<GeneratedUploadEntry[]>(QUEUE_KEY, [])
  const list = Array.isArray(stored) ? stored : []
  if (memoryQueue && memoryQueue.length > list.length) return [...memoryQueue]
  return list
}

export const readGeneratedServerMarks = (): Record<string, GeneratedServerMark> => {
  const stored = readJson<Record<string, GeneratedServerMark>>(MARKS_KEY, {})
  return { ...(stored && typeof stored === 'object' ? stored : {}), ...(memoryMarks ?? {}) }
}

const saveQueue = (queue: GeneratedUploadEntry[]): void => {
  memoryQueue = queue
  writeJson(QUEUE_KEY, queue)
  emitSyncChanged()
}

const saveMarks = (marks: Record<string, GeneratedServerMark>): void => {
  memoryMarks = marks
  writeJson(MARKS_KEY, marks)
  emitSyncChanged()
}

const emitSyncChanged = (): void => {
  try {
    window.dispatchEvent(new CustomEvent(GENERATED_SYNC_EVENT))
  } catch { /* bukan browser (tes) */ }
}

/** Dengarkan perubahan antrean/penanda (UI status folder). */
export const onGeneratedSyncChanged = (listener: () => void): (() => void) => {
  try {
    window.addEventListener(GENERATED_SYNC_EVENT, listener)
    return () => window.removeEventListener(GENERATED_SYNC_EVENT, listener)
  } catch {
    return () => undefined
  }
}

const writeServerMark = (key: string, mark: GeneratedServerMark): void => {
  saveMarks({ ...readGeneratedServerMarks(), [key]: mark })
}

export interface EnqueueGeneratedUploadInput {
  registration: Pick<Registration, 'id' | 'eventId' | 'childFullName'>
  design: GeneratedDesign
  photoId: string
  artifactKind: ParticipantArtifactKind
  subject?: string
}

/**
 * Masukkan satu hasil lokal ke antrean unggah server. Hasil yang sama
 * persis (artworkKey sama) dan sudah terkirim tidak diunggah ulang;
 * hasil baru foto+jenis yang sama menggantikan entri antrean lama
 * (server mengganti bersih sesudah unggah sukses).
 */
export const enqueueGeneratedUpload = (input: EnqueueGeneratedUploadInput): 'queued' | 'already-sent' | 'no-file' => {
  const { registration, design, photoId, artifactKind } = input
  const artworkKey = artifactKind === PARTICIPANT_PSD_ARTIFACT ? design.psdKey : design.pngKey
  if (!artworkKey || !photoId) return 'no-file'
  const key = uploadQueueKey(registration.id, photoId, artifactKind)
  if (readGeneratedServerMarks()[key]?.artworkKey === artworkKey) return 'already-sent'
  const base = design.title.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '') || 'hasil-generate'
  const entry: GeneratedUploadEntry = {
    key,
    registrationId: registration.id,
    eventId: design.eventId,
    photoId,
    artifactKind,
    designId: design.id,
    title: design.title,
    subject: input.subject ?? design.title,
    artworkKey,
    fileName: artifactKind === PARTICIPANT_PSD_ARTIFACT ? `${base}.psd` : `${base}.png`,
    status: 'pending',
    attempts: 0,
    updatedAt: new Date().toISOString(),
  }
  const queue = readGeneratedUploadQueue().filter((e) => e.key !== key)
  queue.push(entry)
  saveQueue(queue)
  void processGeneratedUploadQueue()
  return 'queued'
}

/** Antrekan frame (+ PSD bila siap) satu desain peserta. */
export const enqueueParticipantDesignUploads = (
  registration: Pick<Registration, 'id' | 'eventId' | 'childFullName' | 'photos'>,
  design: GeneratedDesign,
  subject?: string,
): void => {
  if (design.templateType !== 'PARTICIPANT_FRAME' || !design.registrationId) return
  const photoId = photoIdForDesign(design, registration)
  if (!photoId) return
  enqueueGeneratedUpload({ registration, design, photoId, artifactKind: PARTICIPANT_FRAME_ARTIFACT, subject })
  if (design.psdKey && design.psdStatus === 'ready') {
    enqueueGeneratedUpload({ registration, design, photoId, artifactKind: PARTICIPANT_PSD_ARTIFACT, subject })
  }
}

let processing: Promise<void> | null = null

/** Progres batch strip arsip ringkas (done/total + yang sedang jalan). */
export interface GeneratedArchiveProgress { done: number; total: number; current: string }
let archiveProgress: GeneratedArchiveProgress | null = null
export const readGeneratedArchiveProgress = (): GeneratedArchiveProgress | null =>
  archiveProgress ? { ...archiveProgress } : null
const setArchiveProgress = (next: GeneratedArchiveProgress | null): void => {
  archiveProgress = next
  emitSyncChanged()
}

/**
 * Jalankan antrean unggah satu-satu di latar belakang. Entri gagal
 * tinggal di antrean persisten dengan sebabnya (status jujur di UI +
 * tombol coba lagi); tidak pernah melempar, tidak menghalangi alur
 * utama. Frame SELALU disertai thumbBase64 sampul galeri.
 */
export const processGeneratedUploadQueue = (): Promise<void> => {
  if (processing) return processing
  processing = (async () => {
    let done = 0
    let total = readGeneratedUploadQueue().filter((e) => e.status === 'pending').length
    for (;;) {
      const entry = readGeneratedUploadQueue().find((e) => e.status === 'pending')
      if (!entry) { setArchiveProgress(null); return }
      total = Math.max(total, done + readGeneratedUploadQueue().filter((e) => e.status === 'pending').length)
      setArchiveProgress({ done, total, current: entry.title })
      // Berkas yang sama sudah di server (penanda artworkKey sama,
      // mis. hasil unduhan server yang sempat terantre): buang entri
      // tanpa unggah ulang.
      if (readGeneratedServerMarks()[entry.key]?.artworkKey === entry.artworkKey) {
        saveQueue(readGeneratedUploadQueue().filter((e) => e.key !== entry.key))
        continue
      }
      const patch = (next: Partial<GeneratedUploadEntry>) => {
        saveQueue(readGeneratedUploadQueue().map((e) => (e.key === entry.key ? { ...e, ...next, updatedAt: new Date().toISOString() } : e)))
      }
      try {
        const blob = await getArtworkBlob(entry.artworkKey)
        if (!blob) {
          patch({ status: 'failed', attempts: entry.attempts + 1, error: 'file hasil di perangkat ini sudah tidak ada, generate ulang untuk mengarsipkan.' })
          done++; setArchiveProgress({ done, total, current: entry.title })
          continue
        }
        let thumbBase64: string | undefined
        if (entry.artifactKind === PARTICIPANT_FRAME_ARTIFACT) {
          const dataUrl = await resolveArtwork(entry.artworkKey)
          const thumb = dataUrl ? await makeFrameThumbBase64(dataUrl) : undefined
          thumbBase64 = thumb?.thumbBase64
        }
        const res = await archiveTelegramFile({
          kind: 'GENERATED',
          artifactKind: entry.artifactKind,
          eventId: entry.eventId,
          registrationId: resolveGasRegistrationId(entry.registrationId),
          photoId: entry.photoId,
          fileName: entry.fileName,
          subject: entry.subject,
          mimeType: entry.artifactKind === PARTICIPANT_PSD_ARTIFACT ? 'image/vnd.adobe.photoshop' : 'image/png',
          base64: await blobToBase64(blob),
          ...(thumbBase64 ? { thumbBase64 } : {}),
        })
        if (res.status === 'SENT') {
          saveQueue(readGeneratedUploadQueue().filter((e) => e.key !== entry.key))
          writeServerMark(entry.key, {
            archiveId: res.archiveId,
            artworkKey: entry.artworkKey,
            at: new Date().toISOString(),
          })
          writeLocalArchiveMark(entry.designId, { status: 'SENT', at: new Date().toISOString(), message: res.message })
          invalidateGeneratedAssetsCache(entry.eventId)
          done++; setArchiveProgress({ done, total, current: entry.title })
        } else {
          patch({ status: 'failed', attempts: entry.attempts + 1, error: res.message || 'Gagal mengunggah ke server.' })
          writeLocalArchiveMark(entry.designId, { status: res.status, at: new Date().toISOString(), message: res.message })
          done++; setArchiveProgress({ done, total, current: entry.title })
        }
      } catch (e) {
        patch({
          status: 'failed',
          attempts: entry.attempts + 1,
          error: humanArchiveError(e instanceof Error ? e.message : ''),
        })
        done++; setArchiveProgress({ done, total, current: entry.title })
      }
    }
  })().finally(() => { processing = null })
  return processing
}

/** Coba lagi entri gagal (satu peserta, atau semua bila tanpa id). */
/** Sebab gagal bahasa manusia; pesan teknis tidak tampil mentah. */
export const humanArchiveError = (raw: string): string => {
  const msg = (raw || '').trim()
  const low = msg.toLowerCase()
  if (!msg) return 'server belum bisa dihubungi.'
  if (low.includes('eisdir') || low.includes('is a directory') || low.includes('no such file') || low.includes('/data/user/')) {
    return 'file hasil di perangkat ini sudah tidak ada, generate ulang untuk mengarsipkan.'
  }
  if (low.includes('exception') || low.includes('failed') || low.includes('error') || low.includes('invalid') || low.includes('unable')) {
    return 'kiriman belum bisa dikirim. Coba lagi; bila tetap gagal, generate ulang lalu arsipkan.'
  }
  return msg
}

/** Buang satu kiriman gagal dari antrean (frame/server tidak dihapus). */
export const dismissGeneratedUpload = (key: string): void => {
  saveQueue(readGeneratedUploadQueue().filter((e) => e.key !== key))
}

export const retryGeneratedUploads = (registrationId?: string): void => {
  const queue = readGeneratedUploadQueue().map((e) =>
    e.status === 'failed' && (!registrationId || e.registrationId === registrationId)
      ? { ...e, status: 'pending' as const, error: undefined, updatedAt: new Date().toISOString() }
      : e)
  saveQueue(queue)
  void processGeneratedUploadQueue()
}

/** Buang entri antrean satu desain (hasil dihapus user). */
export const cancelGeneratedUploadsForDesign = (designId: string): void => {
  const queue = readGeneratedUploadQueue()
  const kept = queue.filter((e) => e.designId !== designId)
  if (kept.length !== queue.length) saveQueue(kept)
}

// --- Status jujur untuk UI --------------------------------------------------

export type GeneratedSyncStatusKind = 'server' | 'waiting' | 'failed' | 'missing'
export interface GeneratedSyncStatus {
  kind: GeneratedSyncStatusKind
  label: string
}

/** Status satu foto dari rencana + antrean — murni, diuji. */
export const photoSyncStatus = (
  plan: ParticipantPhotoSyncPlan,
  queue: GeneratedUploadEntry[],
  marks: Record<string, GeneratedServerMark> = {},
): GeneratedSyncStatus => {
  // Entri antrean yang berkasnya sudah berpenanda terkirim/unduhan
  // server bukan "Menunggu unggah" — berkas yang sama sudah di server.
  const entries = queue.filter((e) => e.photoId === plan.photoId
    && marks[e.key]?.artworkKey !== e.artworkKey)
  const failed = entries.find((e) => e.status === 'failed')
  if (failed) return { kind: 'failed', label: `Gagal unggah: ${failed.error || 'sebab tidak diketahui'}` }
  if (entries.some((e) => e.status === 'pending') || plan.uploadFrame || plan.uploadPsd) {
    return { kind: 'waiting', label: 'Menunggu unggah' }
  }
  if (plan.serverFrame) return { kind: 'server', label: 'Tersimpan di server' }
  if (plan.localDesign?.pngKey) return { kind: 'waiting', label: 'Menunggu unggah' }
  return { kind: 'missing', label: 'Belum ada frame' }
}

/** Status ringkas satu peserta dari semua fotonya — murni, diuji. */
export const participantSyncStatus = (
  plans: ParticipantPhotoSyncPlan[],
  queue: GeneratedUploadEntry[],
  marks: Record<string, GeneratedServerMark> = {},
): GeneratedSyncStatus => {
  const statuses = plans.map((plan) => photoSyncStatus(plan, queue, marks))
  const failed = statuses.find((s) => s.kind === 'failed')
  if (failed) return failed
  if (statuses.some((s) => s.kind === 'waiting')) return { kind: 'waiting', label: 'Menunggu unggah' }
  if (statuses.length > 0 && statuses.every((s) => s.kind === 'server')) {
    return { kind: 'server', label: 'Tersimpan di server' }
  }
  return { kind: 'missing', label: 'Belum lengkap di server' }
}


// --- Paralel terbatas + cache thumbnail frame persisten ---------------------

/** Jalankan tugas paralel dengan batas bersamaan (murni, diuji). */
export const mapWithConcurrency = async <T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> => {
  const results = new Array<R>(items.length)
  let next = 0
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    for (;;) {
      const i = next++
      if (i >= items.length) return
      results[i] = await fn(items[i]!, i)
    }
  })
  await Promise.all(workers)
  return results
}

/** Batas unduh bersamaan thumbnail (ringan) — HP kecil, GAS lambat. */
export const GENERATED_THUMB_CONCURRENCY = 2
/** PNG penuh base64 besar: satu per satu supaya memori browser HP
 *  tidak ditekan beberapa PNG + salinan blob/data URL bersamaan
 *  (anti force close v164). */
export const GENERATED_PNG_CONCURRENCY = 1

const THUMB_CACHE_KEY = 'laksha-frame-thumb-cache-v1'

/** Kunci peta cache thumbnail: registration:photo:archiveId. */
export const frameThumbCacheKey = (
  registrationId: string,
  photoId: string,
  archiveId: string,
): string => `${registrationId}:${photoId}:${archiveId}`

let memoryThumbCache: Record<string, string> | null = null

/** Peta cache thumbnail persisten: kunci di atas → artworkKey IndexedDB. */
export const readFrameThumbCache = (): Record<string, string> => {
  const stored = readJson<Record<string, string>>(THUMB_CACHE_KEY, {})
  return { ...(stored && typeof stored === 'object' ? stored : {}), ...(memoryThumbCache ?? {}) }
}

export const cachedFrameThumbArtworkKey = (
  registrationId: string,
  photoId: string,
  archiveId: string,
): string | undefined => readFrameThumbCache()[frameThumbCacheKey(registrationId, photoId, archiveId)]

const rememberFrameThumb = (registrationId: string, photoId: string, archiveId: string, artworkKey: string): void => {
  memoryThumbCache = { ...readFrameThumbCache(), [frameThumbCacheKey(registrationId, photoId, archiveId)]: artworkKey }
  writeJson(THUMB_CACHE_KEY, memoryThumbCache)
  emitSyncChanged()
}

/** Data URL thumbnail frame dari cache persisten (tanpa jaringan). */
export const resolveCachedFrameThumb = async (
  registrationId: string,
  photoId: string,
  archiveId: string,
): Promise<string | undefined> => {
  const key = cachedFrameThumbArtworkKey(registrationId, photoId, archiveId)
  return key ? resolveArtwork(key) : undefined
}

/** Thumbnail cache sebagai object URL (tanpa decode base64/FileReader). */
export const resolveCachedFrameThumbObjectUrl = async (
  registrationId: string,
  photoId: string,
  archiveId: string,
): Promise<string | undefined> => {
  const key = cachedFrameThumbArtworkKey(registrationId, photoId, archiveId)
  if (!key) return undefined
  const blob = await getArtworkBlob(key)
  if (blob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    try { return artworkObjectUrl(key, blob) } catch { /* jatuh ke data URL */ }
  }
  return resolveArtwork(key)
}

// --- Unduh dari server ------------------------------------------------------

/** Daftar arsip hasil generate satu peserta dari server (staf). */
export const listGeneratedAssets = async (registrationId: string): Promise<ServerGeneratedAsset[]> => {
  const res = await gas<{ items: ServerGeneratedAsset[] }>(
    'listGeneratedAssets',
    { registrationId: resolveGasRegistrationId(registrationId) },
    { withSession: true, timeoutMs: GAS_UPLOAD_TIMEOUT_MS },
  )
  return Array.isArray(res.items) ? res.items : []
}

/** 'list' = prefetch daftar (minimal, tanpa PSD/status); 'full' = folder/Edit. */
export type GeneratedListScope = 'list' | 'full'

/** Daftar arsip hasil generate semua peserta satu event (staf, bulk). */
export const listGeneratedAssetsForEvent = async (
  eventId: number,
  scope: GeneratedListScope = 'full',
): Promise<ServerGeneratedAsset[]> => {
  const res = await gas<{ items: ServerGeneratedAsset[] }>(
    'listGeneratedAssets',
    scope === 'list'
      ? {
        eventId,
        kinds: ['GENERATED', 'FRAME_THUMB'],
        artifactKinds: [PARTICIPANT_FRAME_ARTIFACT, FRAME_THUMB_ARTIFACT],
        fields: 'minimal',
      }
      : { eventId },
    { withSession: true, timeoutMs: GAS_UPLOAD_TIMEOUT_MS },
  )
  const items = Array.isArray(res.items) ? res.items : []
  // Backend lama mengabaikan filter: saring lokal supaya daftar tidak
  // ikut membawa PSD, dan item minimal tetap berbentuk sama.
  return scope === 'list'
    ? items.filter((item) => [PARTICIPANT_FRAME_ARTIFACT, FRAME_THUMB_ARTIFACT]
      .includes((item.artifactKind || ((item.kind ?? '').toUpperCase() === 'FRAME_THUMB' ? FRAME_THUMB_ARTIFACT : '')).toUpperCase()))
    : items
}

// --- Cache bulk listGeneratedAssets (satu batch per event) -----------------
// Daftar Aset + folder peserta + Edit PSD dulu masing-masing memanggil
// listGeneratedAssets sendiri-sendiri. Kini satu bulk per event di-cache
// TTL singkat + dedupe in-flight: daftar tampil dari cache seketika,
// refresh latar satu request, folder memakai bulk yang masih segar
// (force = tombol coba lagi / sesudah unggah, cache dibuang).
export const GENERATED_LIST_CACHE_TTL_MS = 60_000
/** Bulk dianggap cukup segar untuk folder tanpa request baru. */
export const GENERATED_LIST_FOLDER_FRESH_MS = 30_000

interface GeneratedListCacheEntry { items: ServerGeneratedAsset[]; at: number; scope: GeneratedListScope }
const generatedListCache = new Map<number, GeneratedListCacheEntry>()
const generatedListInflight = new Map<string, Promise<ServerGeneratedAsset[]>>()

export const peekGeneratedAssetsForEvent = (
  eventId: number,
  maxAgeMs: number = GENERATED_LIST_CACHE_TTL_MS,
  now: number = Date.now(),
  scope: GeneratedListScope = 'list',
): ServerGeneratedAsset[] | null => {
  const entry = generatedListCache.get(eventId)
  if (!entry || now - entry.at > maxAgeMs) return null
  // Cache 'full' adalah superset daftar; cache 'list' (minimal, tanpa
  // PSD/status) TIDAK cukup untuk folder/Edit.
  if (scope === 'full' && entry.scope !== 'full') return null
  return entry.items
}

export const invalidateGeneratedAssetsCache = (eventId?: number): void => {
  if (eventId === undefined) generatedListCache.clear()
  else generatedListCache.delete(eventId)
}

/** Hanya untuk tes. */
export const resetGeneratedListCacheForTest = (): void => {
  generatedListCache.clear()
  generatedListInflight.clear()
}

export const listGeneratedAssetsForEventCached = (
  eventId: number,
  opts: { force?: boolean; maxAgeMs?: number; scope?: GeneratedListScope } = {},
): Promise<ServerGeneratedAsset[]> => {
  if (!eventId) return Promise.resolve([])
  const scope = opts.scope ?? 'full'
  if (!opts.force) {
    const hit = peekGeneratedAssetsForEvent(eventId, opts.maxAgeMs ?? GENERATED_LIST_CACHE_TTL_MS, Date.now(), scope)
    if (hit) return Promise.resolve(hit)
  }
  const inflightKey = `${eventId}:${scope}`
  const existing = generatedListInflight.get(inflightKey)
    // Bulk full yang sedang jalan juga menjawab kebutuhan daftar.
    ?? (scope === 'list' ? generatedListInflight.get(`${eventId}:full`) : undefined)
  if (existing) return existing
  const job = listGeneratedAssetsForEvent(eventId, scope)
    .then((items) => {
      const prev = generatedListCache.get(eventId)
      // Jangan turunkan cache full segar menjadi minimal.
      if (!(scope === 'list' && prev?.scope === 'full' && Date.now() - prev.at <= GENERATED_LIST_CACHE_TTL_MS)) {
        generatedListCache.set(eventId, { items, at: Date.now(), scope })
      }
      return items
    })
    .finally(() => { generatedListInflight.delete(inflightKey) })
  generatedListInflight.set(inflightKey, job)
  return job
}

/**
 * Item bulk milik satu peserta — murni, diuji. registrationId bulk =
 * id GAS; photoId jadi jangkar cadangan bila id lokal/GAS berbeda.
 */
export const generatedAssetsForRegistration = (
  items: ServerGeneratedAsset[],
  registration: Pick<Registration, 'id' | 'photos'>,
): ServerGeneratedAsset[] => {
  const gasId = resolveGasRegistrationId(registration.id)
  const photoIds = new Set(registration.photos.map((ph) => ph.id))
  return (items ?? []).filter((item) =>
    item.registrationId === registration.id || item.registrationId === gasId || photoIds.has(item.photoId))
}

/**
 * Indeks bulk per peserta lokal sekali jalan (daftar Aset): baris tidak
 * lagi memfilter seluruh bulk tiap render. Kunci = id lokal peserta.
 */
export const indexGeneratedAssetsByRegistration = (
  items: ServerGeneratedAsset[],
  registrations: Pick<Registration, 'id' | 'photos'>[],
): Map<string, ServerGeneratedAsset[]> => {
  const byGas = new Map<string, string>()
  const byPhoto = new Map<string, string>()
  for (const reg of registrations) {
    byGas.set(reg.id, reg.id)
    byGas.set(resolveGasRegistrationId(reg.id), reg.id)
    for (const ph of reg.photos) byPhoto.set(ph.id, reg.id)
  }
  const out = new Map<string, ServerGeneratedAsset[]>()
  for (const item of items ?? []) {
    const localId = (item.registrationId ? byGas.get(item.registrationId) : undefined)
      ?? byPhoto.get(item.photoId)
    if (!localId) continue
    const list = out.get(localId)
    if (list) list.push(item)
    else out.set(localId, [item])
  }
  return out
}

const base64ToBytes = (base64: string): Uint8Array => {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/** Unduh berkas satu arsip server lewat getPhoto {archiveId}. */
export const downloadServerGeneratedAsset = async (
  item: ServerGeneratedAsset,
): Promise<{ bytes: Uint8Array; mimeType: string; fileName: string }> => {
  const res = await gas<{ mimeType: string; base64: string; fileName: string }>(
    'getPhoto',
    { archiveId: item.archiveId, photoId: item.archiveId },
    { withSession: true, timeoutMs: GAS_UPLOAD_TIMEOUT_MS },
  )
  if (!res.base64) throw new Error('Server tidak mengirim berkas arsip hasil generate.')
  return {
    bytes: base64ToBytes(res.base64),
    mimeType: res.mimeType || 'application/octet-stream',
    fileName: res.fileName || item.fileName,
  }
}


// Unduh thumbnail: dedupe per kunci cache + semaphore global maks 2,
// dipakai sinkron folder dan prefetch daftar Aset bersama-sama.
const thumbInflight = new Map<string, Promise<boolean>>()
let thumbActive = 0
const thumbWaiters: Array<() => void> = []
const acquireThumbSlot = (): Promise<void> => {
  if (thumbActive < GENERATED_THUMB_CONCURRENCY) { thumbActive++; return Promise.resolve() }
  return new Promise((resolve) => thumbWaiters.push(resolve))
}
const releaseThumbSlot = (): void => {
  const nextWaiter = thumbWaiters.shift()
  if (nextWaiter) nextWaiter()
  else thumbActive = Math.max(0, thumbActive - 1)
}

/**
 * Pastikan thumbnail satu foto ada di cache persisten. True bila
 * sesudah panggilan ini thumbnail bisa ditampilkan dari cache.
 * Tidak pernah melempar — gagal unduh = grid tetap foto mentah +
 * label Mengunduh frame, PNG penuh tetap menyusul.
 */
export const ensureFrameThumbCached = (
  registrationId: string,
  item: ServerGeneratedAsset,
): Promise<boolean> => {
  const key = frameThumbCacheKey(registrationId, item.photoId, item.archiveId)
  if (cachedFrameThumbArtworkKey(registrationId, item.photoId, item.archiveId)) {
    return Promise.resolve(true)
  }
  const existing = thumbInflight.get(key)
  if (existing) return existing
  const job = (async (): Promise<boolean> => {
    await acquireThumbSlot()
    try {
      const { bytes, mimeType } = await downloadServerGeneratedAsset(item)
      const type = mimeType.startsWith('image/') ? mimeType : 'image/jpeg'
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type })
      const artworkKey = await saveArtwork(blob)
      rememberFrameThumb(registrationId, item.photoId, item.archiveId, artworkKey)
      return true
    } catch {
      return false
    } finally {
      releaseThumbSlot()
    }
  })().finally(() => { thumbInflight.delete(key) })
  thumbInflight.set(key, job)
  return job
}

export interface EventThumbPrefetchResult {
  items: ServerGeneratedAsset[]
  /** Thumbnail yang baru terunduh ke cache pada panggilan ini. */
  downloaded: number
}

const prefetchInflight = new Map<string, Promise<EventThumbPrefetchResult>>()

export interface PrefetchEventFrameThumbsOptions {
  /**
   * Peserta yang thumbnail sampulnya boleh diunduh (baris halaman
   * terlihat). Kosong/tidak diisi = TIDAK ada thumbnail diunduh —
   * hanya daftar bulk untuk hitungan. Dulu semua peserta × semua foto
   * diunduh saat daftar dibuka dan berebut GAS/CPU dengan foto baris.
   */
  thumbRegistrationIds?: string[]
  /** Paksa bulk segar (abaikan cache TTL). */
  force?: boolean
}

/**
 * Daftar arsip event untuk menu Aset: satu bulk listGeneratedAssets
 * {eventId} lewat cache TTL/dedupe, `onItems` segera sesudah daftar
 * tiba (hitungan Ber-frame server langsung benar). Thumbnail hanya
 * untuk peserta di `thumbRegistrationIds` (halaman terlihat), foto
 * pertama saja, antrean latar maks 2. Gagal = items kosong (cache
 * lama bila ada), tidak melempar.
 */
export const prefetchEventFrameThumbs = (
  eventId: number,
  registrations: Pick<Registration, 'id' | 'photos'>[] = [],
  onItems?: (items: ServerGeneratedAsset[]) => void,
  opts: PrefetchEventFrameThumbsOptions = {},
): Promise<EventThumbPrefetchResult> => {
  if (!isGasEnabled() || !eventId) return Promise.resolve({ items: [], downloaded: 0 })
  const thumbIds = [...new Set(opts.thumbRegistrationIds ?? [])].sort()
  const inflightKey = `${eventId}:${thumbIds.join(',')}:${opts.force ? 'force' : 'cache'}`
  const existing = prefetchInflight.get(inflightKey)
  if (existing) return existing
  const job = (async (): Promise<EventThumbPrefetchResult> => {
    let items: ServerGeneratedAsset[] = []
    try {
      items = await listGeneratedAssetsForEventCached(eventId, { force: opts.force, scope: 'list' })
    } catch {
      return { items: peekGeneratedAssetsForEvent(eventId, Number.POSITIVE_INFINITY) ?? [], downloaded: 0 }
    }
    onItems?.(items)
    if (!thumbIds.length) return { items, downloaded: 0 }
    const wanted = new Set(thumbIds)
    const byReg = indexGeneratedAssetsByRegistration(items, registrations)
    const jobs: Array<{ registrationId: string; item: ServerGeneratedAsset }> = []
    for (const reg of registrations) {
      if (!wanted.has(reg.id) || !reg.photos[0]) continue
      const cover = (byReg.get(reg.id) ?? [])
        .filter((item) => item.photoId === reg.photos[0]!.id
          && ((item.kind ?? '').toUpperCase() === 'FRAME_THUMB'
            || (item.artifactKind || '').toUpperCase() === FRAME_THUMB_ARTIFACT)
          && serverAssetReady(item))
        .sort((a, b) => assetTime(b) - assetTime(a))[0]
      if (cover) jobs.push({ registrationId: reg.id, item: cover })
    }
    let downloaded = 0
    await mapWithConcurrency(jobs, GENERATED_THUMB_CONCURRENCY, async ({ registrationId, item }) => {
      const wasCached = !!cachedFrameThumbArtworkKey(registrationId, item.photoId, item.archiveId)
      if (await ensureFrameThumbCached(registrationId, item)) {
        if (!wasCached) downloaded++
      }
    })
    return { items, downloaded }
  })().finally(() => { prefetchInflight.delete(inflightKey) })
  prefetchInflight.set(inflightKey, job)
  return job
}

export interface ParticipantSyncResult {
  items: ServerGeneratedAsset[]
  plans: ParticipantPhotoSyncPlan[]
  downloadedIndexes: number[]
  downloadErrors: string[]
}

export interface ParticipantSyncProgress {
  phase: 'thumb' | 'frame'
  done: number
  total: number
  /** Indeks foto 1-based yang baru selesai. */
  index: number
}

const syncInflight = new Map<string, Promise<ParticipantSyncResult>>()

/**
 * Sinkron folder peserta saat dibuka (instan v162): thumbnail
 * FRAME_THUMB server diunduh dulu paralel maks 2 ke cache persisten
 * (grid langsung menampilkan frame server, bukan "Frame belum
 * dibuat"), lalu PNG penuh yang belum ada lokal / lebih baru
 * diunduh satu per satu (maks 1, anti force close v164) menyusul
 * dengan callback progres dan
 * disimpan ke IndexedDB artwork + meta (saveDesign per foto selesai
 * supaya langsung tampil TANPA generate ulang). Hasil lokal yang
 * belum ada di server diantrekan unggah latar belakang. Panggilan
 * bersamaan peserta yang sama di-dedupe ke janji yang sama.
 * Melempar hanya bila daftar server gagal diambil — pemanggil
 * menampilkan sebab + coba lagi.
 */
export const syncParticipantGeneratedAssets = (
  registration: Registration,
  localDesigns: GeneratedDesign[],
  saveDesign: (design: GeneratedDesign) => void,
  onProgress?: (progress: ParticipantSyncProgress) => void,
  opts: { forceFreshList?: boolean } = {},
): Promise<ParticipantSyncResult> => {
  if (!isGasEnabled()) return Promise.resolve({ items: [], plans: [], downloadedIndexes: [], downloadErrors: [] })
  const existing = syncInflight.get(registration.id)
  if (existing) return existing
  const job = (async (): Promise<ParticipantSyncResult> => {
    // Folder memakai bulk event yang masih segar (daftar Aset baru saja
    // mengambilnya) — tanpa request listGeneratedAssets kedua. Bulk
    // basi/force = satu bulk segar yang sekaligus menyegarkan daftar.
    const bulk = await listGeneratedAssetsForEventCached(registration.eventId, {
      force: opts.forceFreshList,
      maxAgeMs: GENERATED_LIST_FOLDER_FRESH_MS,
    })
    const items = generatedAssetsForRegistration(bulk, registration)
    const plans = planParticipantSync(registration, localDesigns, items, readGeneratedServerMarks())
    const downloadedIndexes: number[] = []
    const downloadErrors: string[] = []

    // 1) Thumbnail dulu: hanya foto yang frame penuhnya belum tampil
    // lokal (atau akan diganti versi server) — grid instan.
    const thumbPlans = plans.filter((plan) => plan.serverThumb && (plan.downloadFrame || !plan.localDesign?.pngKey))
    let thumbDone = 0
    await mapWithConcurrency(thumbPlans, GENERATED_THUMB_CONCURRENCY, async (plan) => {
      await ensureFrameThumbCached(registration.id, plan.serverThumb!)
      thumbDone++
      onProgress?.({ phase: 'thumb', done: thumbDone, total: thumbPlans.length, index: plan.index })
    })

    // 2) PNG penuh menyusul satu per satu (maks 1); tiap selesai langsung
    // disimpan + ditampilkan, progres dilaporkan per foto.
    const framePlans = plans.filter((plan) => plan.downloadFrame && plan.serverFrame)
    let frameDone = 0
    await mapWithConcurrency(framePlans, GENERATED_PNG_CONCURRENCY, async (plan) => {
      try {
        const { bytes } = await downloadServerGeneratedAsset(plan.serverFrame!)
        const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'image/png' })
        const pngKey = await saveArtwork(blob)
        const local = plan.localDesign
        const design: GeneratedDesign = {
          id: uid('gen'),
          eventId: registration.eventId,
          registrationId: registration.id,
          templateType: 'PARTICIPANT_FRAME',
          variant: `${registration.id}-foto-${plan.index}`,
          title: local?.title ?? `${registration.childFullName} · Foto ${plan.index}`,
          designId: local?.designId,
          designLabel: local?.designLabel,
          pngKey,
          // PSD lokal lama tidak lagi sejalan dengan frame server yang
          // lebih baru — Edit akan mengambil PARTICIPANT_PSD server.
          psdStatus: plan.serverPsd ? 'none' : local?.psdStatus === 'ready' ? 'none' : local?.psdStatus,
          createdAt: plan.serverFrame!.sentAt || plan.serverFrame!.createdAt || new Date().toISOString(),
        }
        saveGeneratedDesignMeta({
          key: pngKey, kind: 'png', eventId: design.eventId, registrationId: registration.id,
          templateType: design.templateType, variant: design.variant, title: design.title,
          createdAt: design.createdAt, designId: design.designId, designLabel: design.designLabel,
        })
        // Penanda DULU sebelum saveDesign: simpan hasil unduhan tidak
        // boleh memicu unggah balik berkas yang sama ke server.
        writeServerMark(uploadQueueKey(registration.id, plan.photoId, PARTICIPANT_FRAME_ARTIFACT), {
          archiveId: plan.serverFrame!.archiveId,
          artworkKey: pngKey,
          at: new Date().toISOString(),
        })
        saveDesign(design)
        downloadedIndexes.push(plan.index)
        plan.localDesign = design
        plan.downloadFrame = false
        plan.uploadFrame = false
      } catch (e) {
        // Status manusia: kegagalan memori/kuota jangan tampil teknis.
        const raw = e instanceof Error ? e.message : ''
        const friendly = /memory|quota|allocation|out of/i.test(raw)
          ? 'memori HP penuh saat mengunduh frame, coba lagi sebentar lagi'
          : raw || 'gagal mengunduh dari server, coba lagi'
        downloadErrors.push(`Foto ${plan.index}: ${friendly}`)
      } finally {
        frameDone++
        onProgress?.({ phase: 'frame', done: frameDone, total: framePlans.length, index: plan.index })
      }
    })

    // 3) Hasil lokal lama yang belum ada di server: unggah latar.
    for (const plan of plans) {
      const local = plan.localDesign
      if (local && (plan.uploadFrame || plan.uploadPsd)) {
        if (plan.uploadFrame) {
          enqueueGeneratedUpload({ registration, design: local, photoId: plan.photoId, artifactKind: PARTICIPANT_FRAME_ARTIFACT })
        }
        if (plan.uploadPsd) {
          enqueueGeneratedUpload({ registration, design: local, photoId: plan.photoId, artifactKind: PARTICIPANT_PSD_ARTIFACT })
        }
      }
    }
    return { items, plans, downloadedIndexes, downloadErrors }
  })().finally(() => { syncInflight.delete(registration.id) })
  syncInflight.set(registration.id, job)
  return job
}

/**
 * PSD peserta terbaru dari server untuk Edit (PSD lokal tidak ada):
 * listGeneratedAssets → PARTICIPANT_PSD terbaru foto ini → getPhoto.
 * Null bila server tidak punya / mode lokal; melempar hanya untuk
 * kegagalan jaringan sesudah arsipnya diketahui ada.
 */
export const fetchServerParticipantPsd = async (
  registration: Pick<Registration, 'id' | 'photos'> & { eventId?: number },
  design: Pick<GeneratedDesign, 'variant' | 'title'>,
): Promise<ArrayBuffer | null> => {
  if (!isGasEnabled()) return null
  const photoId = photoIdForDesign(design, registration)
  if (!photoId) return null
  const items = registration.eventId
    ? generatedAssetsForRegistration(
      await listGeneratedAssetsForEventCached(registration.eventId, { maxAgeMs: GENERATED_LIST_FOLDER_FRESH_MS }),
      registration,
    )
    : await listGeneratedAssets(registration.id)
  const latest = latestServerAssets(items).get(`${PARTICIPANT_PSD_ARTIFACT}:${photoId}`)
  if (!latest || !serverAssetReady(latest)) return null
  const { bytes } = await downloadServerGeneratedAsset(latest)
  return bytes.buffer as ArrayBuffer
}
