/**
 * Proksi foto GAS (C3): foto peserta TIDAK PERNAH lagi ditampilkan lewat
 * URL Telegram bertoken. Satu-satunya jalur baca foto adalah aksi GAS
 * `getPhoto` (POST-only, mengembalikan `{photoId, mimeType, base64}`) —
 * helper ini mengubahnya menjadi data URL yang bisa dipakai `<img>`,
 * dengan cache per sesi halaman + dedup request bersamaan.
 *
 * Catatan: `getPhoto` adalah POST, jadi TIDAK BISA dipakai sebagai
 * `<img src=".../exec?action=getPhoto...">` (aksi itu tidak ada di
 * GET_SAFE_ACTIONS server). Semua render foto memakai komponen
 * `PhotoImg` (src/components/PhotoImg.tsx) yang memanggil helper ini.
 */
import { gas, isGasEnabled } from './gas'
import type { Registration, RegistrationPhoto } from '../types'

/** Cache data URL foto per photoId (hidup selama sesi halaman). */
const photoCache = new Map<string, string>()
/** Request getPhoto yang sedang berjalan (dedup: satu photoId = satu POST). */
const inflight = new Map<string, Promise<string | null>>()

/**
 * Cache foto di perangkat (percepat muat paket 2, 2026-12-11): data URL
 * hasil getPhoto disimpan IndexedDB per photoId — kunjungan berikutnya
 * foto tampil tanpa POST GAS 2–7 dtk. photoId unik dan isinya tidak
 * pernah berubah, jadi kunci aman dipakai ulang.
 *
 * Risiko yang dinilai: foto yang ditolak/dihapus (Telegram + topik
 * dibuang) masih bisa tampil dari cache perangkat yang PERNAH melihatnya
 * sampai TTL habis — halaman aplikasi tidak lagi merujuk photoId itu
 * setelah status berubah, jadi yang tersisa hanya salinan di perangkat
 * itu sendiri (sama seperti screenshot). Mitigasi: TTL 7 hari, batas
 * total 40 MB / 400 entri (eviksi tertua), dan clearPhotoCache (logout)
 * ikut mengosongkan IndexedDB.
 */
export const PHOTO_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000
export const PHOTO_CACHE_MAX_BYTES = 40 * 1024 * 1024
export const PHOTO_CACHE_MAX_ENTRIES = 400

export interface PhotoCacheEntry { dataUrl: string; savedAt: number; bytes: number }
export interface PhotoCacheBackend {
  get: (id: string) => Promise<PhotoCacheEntry | undefined>
  put: (id: string, entry: PhotoCacheEntry) => Promise<void>
  delete: (ids: string[]) => Promise<void>
  entries: () => Promise<Array<{ id: string; savedAt: number; bytes: number }>>
  clear: () => Promise<void>
}

/** Rencana eviksi murni: buang yang kedaluwarsa, lalu tertua sampai
 *  total byte + jumlah entri di bawah batas. */
export const planPhotoCacheEviction = (
  entries: Array<{ id: string; savedAt: number; bytes: number }>,
  now: number,
  limits: { maxBytes: number; maxEntries: number } = { maxBytes: PHOTO_CACHE_MAX_BYTES, maxEntries: PHOTO_CACHE_MAX_ENTRIES },
): string[] => {
  const drop: string[] = []
  const alive = entries.filter((e) => {
    if (now - e.savedAt > PHOTO_CACHE_TTL_MS) { drop.push(e.id); return false }
    return true
  }).sort((a, b) => a.savedAt - b.savedAt)
  let total = alive.reduce((sum, e) => sum + e.bytes, 0)
  while (alive.length > 0 && (total > limits.maxBytes || alive.length > limits.maxEntries)) {
    const oldest = alive.shift()!
    total -= oldest.bytes
    drop.push(oldest.id)
  }
  return drop
}

const PHOTO_DB_NAME = 'laksha-tuah-photos'
const PHOTO_STORE = 'photos'
let photoDbPromise: Promise<IDBDatabase> | null = null
const openPhotoDb = (): Promise<IDBDatabase> => {
  if (!photoDbPromise) {
    photoDbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(PHOTO_DB_NAME, 1)
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(PHOTO_STORE)) request.result.createObjectStore(PHOTO_STORE)
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  }
  return photoDbPromise
}

const idbPhotoBackend: PhotoCacheBackend = {
  get: async (id) => {
    const db = await openPhotoDb()
    return new Promise((resolve, reject) => {
      const req = db.transaction(PHOTO_STORE, 'readonly').objectStore(PHOTO_STORE).get(id)
      req.onsuccess = () => resolve(req.result as PhotoCacheEntry | undefined)
      req.onerror = () => reject(req.error)
    })
  },
  put: async (id, entry) => {
    const db = await openPhotoDb()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(PHOTO_STORE, 'readwrite')
      tx.objectStore(PHOTO_STORE).put(entry, id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  },
  delete: async (ids) => {
    if (!ids.length) return
    const db = await openPhotoDb()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(PHOTO_STORE, 'readwrite')
      const store = tx.objectStore(PHOTO_STORE)
      ids.forEach((id) => store.delete(id))
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  },
  entries: async () => {
    const db = await openPhotoDb()
    return new Promise((resolve, reject) => {
      const out: Array<{ id: string; savedAt: number; bytes: number }> = []
      const req = db.transaction(PHOTO_STORE, 'readonly').objectStore(PHOTO_STORE).openCursor()
      req.onsuccess = () => {
        const cursor = req.result
        if (!cursor) { resolve(out); return }
        const v = cursor.value as PhotoCacheEntry
        out.push({ id: String(cursor.key), savedAt: v?.savedAt ?? 0, bytes: v?.bytes ?? 0 })
        cursor.continue()
      }
      req.onerror = () => reject(req.error)
    })
  },
  clear: async () => {
    const db = await openPhotoDb()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(PHOTO_STORE, 'readwrite')
      tx.objectStore(PHOTO_STORE).clear()
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  },
}

let photoBackendOverride: PhotoCacheBackend | null = null
/** Hanya untuk tes: ganti backend IndexedDB dengan peta di memori. */
export const setPhotoCacheBackendForTest = (backend: PhotoCacheBackend | null): void => {
  photoBackendOverride = backend
}
const photoBackend = (): PhotoCacheBackend | null =>
  photoBackendOverride ?? (typeof indexedDB !== 'undefined' ? idbPhotoBackend : null)

/** Baca cache perangkat; kedaluwarsa = hapus + null. Gagal = null. */
const readDevicePhotoCache = async (photoId: string): Promise<string | null> => {
  const backend = photoBackend()
  if (!backend) return null
  try {
    const entry = await backend.get(photoId)
    if (!entry?.dataUrl || !entry.dataUrl.startsWith('data:image/')) return null
    if (Date.now() - entry.savedAt > PHOTO_CACHE_TTL_MS) {
      void backend.delete([photoId]).catch(() => {})
      return null
    }
    return entry.dataUrl
  } catch {
    return null
  }
}

/** Simpan ke cache perangkat + eviksi (fire-and-forget, tidak menahan
 *  tampilan foto). */
const writeDevicePhotoCache = (photoId: string, dataUrl: string): void => {
  const backend = photoBackend()
  if (!backend) return
  const entry: PhotoCacheEntry = { dataUrl, savedAt: Date.now(), bytes: dataUrl.length }
  void (async () => {
    try {
      await backend.put(photoId, entry)
      const all = await backend.entries()
      const drop = planPhotoCacheEviction(all, Date.now())
      if (drop.length) await backend.delete(drop)
    } catch { /* cache perangkat gagal tidak boleh mengganggu foto */ }
  })()
}

/**
 * Pembatas konkurensi getPhoto (temuan review 2026-12-10: Foto 5, 6, 9
 * Yaya tampil placeholder). Satu hasil Cek Status / Galeri merender
 * banyak PhotoImg sekaligus; tiap getPhoto adalah POST GAS + getFile
 * Telegram (cold start berdetik-detik). Tanpa batas, belasan POST
 * bersamaan saling antre di Apps Script sampai ada yang melewati batas
 * 30 dtk → null → placeholder permanen. Maks. 3 yang berjalan; sisanya
 * antre FIFO. Batas ini sengaja kecil: foto tampil progresif, bukan
 * gagal massal.
 */
export const PHOTO_MAX_CONCURRENT = 3
let photoActive = 0
const photoWaiters: Array<() => void> = []
const acquirePhotoSlot = (): Promise<void> => {
  if (photoActive < PHOTO_MAX_CONCURRENT) {
    photoActive += 1
    return Promise.resolve()
  }
  return new Promise((resolve) => photoWaiters.push(() => {
    photoActive += 1
    resolve()
  }))
}
const releasePhotoSlot = (): void => {
  photoActive = Math.max(0, photoActive - 1)
  const next = photoWaiters.shift()
  if (next) next()
}

/** Penggabung batch getPhotos: id yang diminta dalam jendela singkat
 *  dikirim sekali (maks 20), hasil masuk cache memori + perangkat.
 *  Backend lama tanpa getPhotos → fallback getPhoto satu-satu. */
const PHOTO_BATCH_WINDOW_MS = 80
const PHOTO_BATCH_MAX = 5
let batchQueue = new Map<string, Array<(url: string | null) => void>>()
let batchTimer: ReturnType<typeof setTimeout> | undefined

const flushPhotoBatch = async (): Promise<void> => {
  const queue = batchQueue
  batchQueue = new Map()
  batchTimer = undefined
  const ids = [...queue.keys()]
  const settle = (id: string, url: string | null) => {
    if (url) {
      photoCache.set(id, url)
      writeDevicePhotoCache(id, url)
    }
    ;(queue.get(id) ?? []).forEach((resolve) => resolve(url))
  }
  const chunks: string[][] = []
  for (let i = 0; i < ids.length; i += PHOTO_BATCH_MAX) chunks.push(ids.slice(i, i + PHOTO_BATCH_MAX))
  // Chunk berjalan PARALEL (dibatasi slot): sebelumnya berurutan, grid
  // 10 foto = 2 batch x 6-8 dtk bertumpuk di HP (temuan 2026-12-17).
  await Promise.all(chunks.map(async (chunk) => {
    await acquirePhotoSlot()
    try {
      const res = await gas<{ photos: Array<{ photoId: string; mimeType: string; base64: string }>; failed: string[] }>(
        'getPhotos', { photoIds: chunk }, { timeoutMs: 90_000, withSession: 'optional' },
      )
      const got = new Set<string>()
      for (const ph of res.photos ?? []) {
        if (!ph.base64) continue
        got.add(String(ph.photoId))
        settle(String(ph.photoId), `data:${ph.mimeType || 'image/jpeg'};base64,${ph.base64}`)
      }
      chunk.forEach((id) => { if (!got.has(id)) settle(id, null) })
    } catch {
      // Backend lama / batch gagal: coba satu-satu lewat getPhoto.
      for (const id of chunk) {
        try {
          const res = await gas<{ photoId: string; mimeType: string; base64: string }>('getPhoto', { photoId: id }, { withSession: 'optional', timeoutMs: 60_000 })
          settle(id, res.base64 ? `data:${res.mimeType || 'image/jpeg'};base64,${res.base64}` : null)
        } catch {
          settle(id, null)
        }
      }
    } finally {
      releasePhotoSlot()
    }
  }))
}

const enqueuePhotoBatch = (photoId: string): Promise<string | null> =>
  new Promise((resolve) => {
    const waiters = batchQueue.get(photoId) ?? []
    waiters.push(resolve)
    batchQueue.set(photoId, waiters)
    if (batchQueue.size >= PHOTO_BATCH_MAX) {
      if (batchTimer !== undefined) clearTimeout(batchTimer)
      void flushPhotoBatch()
    } else if (batchTimer === undefined) {
      batchTimer = setTimeout(() => { void flushPhotoBatch() }, PHOTO_BATCH_WINDOW_MS)
    }
  })

/** Buang satu foto dari cache memori + perangkat (cache rusak / img
 *  error): percobaan berikutnya mengambil ulang dari backend. */
export const invalidatePhotoCache = (photoId: string): void => {
  photoCache.delete(photoId)
  inflight.delete(photoId)
  const backend = photoBackend()
  if (backend) void backend.delete([photoId]).catch(() => {})
}

/** Panaskan cache foto sekaligus (folder peserta dibuka): satu batch
 *  getPhotos untuk semua foto yang belum ter-cache. */
export const prefetchPhotos = (photoIds: string[]): void => {
  photoIds.filter(Boolean).forEach((id) => { void fetchPhotoDataUrl(id) })
}

/** Batas waktu satu foto saat dimuat progresif (editor hasil generate):
 *  lewat dari ini foto dianggap tidak tersedia untuk saat ini — editor
 *  tidak menunggu, dan percobaan ulang bisa dimulai dari tombol. */
export const PHOTO_LOAD_TIMEOUT_MS = 60_000

/** Ambil satu foto sebagai data URL lewat getPhoto (null bila gagal /
 *  mode GAS mati). Hasil di-cache; pemanggilan bersamaan digabung. */
export const fetchPhotoDataUrl = (photoId: string): Promise<string | null> => {
  if (!photoId) return Promise.resolve(null)
  const cached = photoCache.get(photoId)
  if (cached) return Promise.resolve(cached)
  const running = inflight.get(photoId)
  if (running) return running
  let p!: Promise<string | null>
  p = (async (): Promise<string | null> => {
    // Cache perangkat dulu (paket 2): tanpa slot konkurensi, tanpa POST.
    const fromDevice = await readDevicePhotoCache(photoId)
    if (fromDevice) {
      photoCache.set(photoId, fromDevice)
      return fromDevice
    }
    try {
      if (!isGasEnabled()) return null
      // Batch: permintaan foto yang datang berdekatan digabung jadi satu
      // aksi getPhotos (grid Mentah 10 foto gagal semua 2026-12-17 saat
      // tiap foto = satu eksekusi GAS 5-11 dtk + antrean timeout).
      return await enqueuePhotoBatch(photoId)
    } catch {
      return null
    } finally {
      // Slot hanya diambil flushPhotoBatch — jangan release di sini
      // (release ganda mengacaukan pembatas konkurensi).
      // Hapus hanya bila masih janji ini (janji lain untuk foto yang sama
      // bisa dimulai sesudah timeout — jangan hapus entri janji baru).
      if (inflight.get(photoId) === p) inflight.delete(photoId)
    }
  })()
  inflight.set(photoId, p)
  return p
}

/**
 * Ambil satu foto dengan batas waktu (null bila gagal / timeout).
 * Berbeda dengan fetchPhotoDataUrl: request yang timeout tidak ditunggu —
 * pemanggil langsung dapat null — dan entri inflight-nya dibersihkan
 * supaya percobaan ulang benar-benar mengirim request baru (bukan
 * menunggu janji lama yang menggantung). Request lama tetap berjalan;
 * bila akhirnya berhasil, hasilnya tetap masuk cache untuk pemakaian
 * berikutnya.
 */
export const fetchPhotoDataUrlTimed = (photoId: string, timeoutMs: number = PHOTO_LOAD_TIMEOUT_MS): Promise<string | null> => {
  if (!photoId) return Promise.resolve(null)
  const cached = photoCache.get(photoId)
  if (cached) return Promise.resolve(cached)
  const underlying = fetchPhotoDataUrl(photoId)
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      if (inflight.get(photoId) === underlying) inflight.delete(photoId)
      // Bila request masih menunggu jendela batch, kirim batch itu
      // sekarang: retry sesudah timeout harus antre di batch BARU,
      // bukan ikut waiter lama yang menggantung di antrean yang sama.
      if (batchQueue.has(photoId)) {
        if (batchTimer !== undefined) clearTimeout(batchTimer)
        void flushPhotoBatch()
      }
      resolve(null)
    }, timeoutMs)
  })
  return Promise.race([underlying, timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer)
  })
}

/** Cache data URL media testimoni per testimonialId (hidup selama sesi halaman). */
const testimonialMediaCache = new Map<string, string>()
/** Request getTestimonialMedia yang sedang berjalan (dedup). */
const testimonialMediaInflight = new Map<string, Promise<string | null>>()

/**
 * Ambil media testimoni (foto/video) sebagai data URL lewat aksi GAS
 * `getTestimonialMedia` — base64 lewat getFile segar; token Telegram
 * tidak pernah sampai ke klien. `withSession` = true untuk preview
 * moderasi item PENDING (Owner saja; APPROVED bisa dibaca publik).
 * Gagal / mode GAS mati → null (komponen menampilkan fallback).
 */
export const fetchTestimonialMediaDataUrl = (testimonialId: string, opts: { withSession?: boolean } = {}): Promise<string | null> => {
  if (!testimonialId) return Promise.resolve(null)
  const cached = testimonialMediaCache.get(testimonialId)
  if (cached) return Promise.resolve(cached)
  const running = testimonialMediaInflight.get(testimonialId)
  if (running) return running
  let p!: Promise<string | null>
  p = (async (): Promise<string | null> => {
    await acquirePhotoSlot()
    try {
      if (!isGasEnabled()) return null
      const res = await gas<{ mediaType: string; mimeType: string; base64: string }>('getTestimonialMedia', { testimonialId }, { withSession: opts.withSession ?? false })
      if (!res.base64) return null
      const url = `data:${res.mimeType || 'application/octet-stream'};base64,${res.base64}`
      testimonialMediaCache.set(testimonialId, url)
      return url
    } catch {
      return null
    } finally {
      releasePhotoSlot()
      // Hapus hanya bila masih janji ini (lihat fetchPhotoDataUrl).
      if (testimonialMediaInflight.get(testimonialId) === p) testimonialMediaInflight.delete(testimonialId)
    }
  })()
  testimonialMediaInflight.set(testimonialId, p)
  return p
}

/** Isi `rawPhotoUrl` foto-foto yang masih kosong lewat getPhoto (mode GAS).
 *  Foto lokal (data URL sudah terisi) dibiarkan apa adanya. Dipakai jalur
 *  yang butuh URL mentah: generator aset, sertifikat, Lightbox. */
export const resolvePhotoUrls = async (photos: RegistrationPhoto[]): Promise<RegistrationPhoto[]> => {
  if (!isGasEnabled()) return photos
  return Promise.all(photos.map(async (p) => {
    if (p.rawPhotoUrl) return p
    const url = await fetchPhotoDataUrl(p.id)
    return url ? { ...p, rawPhotoUrl: url } : p
  }))
}

/** Sama, untuk daftar pendaftaran utuh (generator aset / sertifikat). */
export const resolveRegistrationPhotos = async (regs: Registration[]): Promise<Registration[]> => {
  if (!isGasEnabled()) return regs
  return Promise.all(regs.map(async (r) => ({ ...r, photos: await resolvePhotoUrls(r.photos) })))
}

/** Kosongkan cache memori saja (cache perangkat tetap) — mensimulasikan
 *  kunjungan berikutnya; dipakai tes. */
export const resetPhotoMemoryCache = (): void => {
  batchQueue.forEach((waiters) => waiters.forEach((resolve) => resolve(null)))
  batchQueue = new Map()
  if (batchTimer !== undefined) clearTimeout(batchTimer)
  batchTimer = undefined
  photoCache.clear()
  inflight.clear()
  testimonialMediaCache.clear()
  testimonialMediaInflight.clear()
  photoActive = 0
  photoWaiters.length = 0
}

/** Kosongkan cache foto (dipakai saat logout / ganti sesi), termasuk
 *  cache perangkat IndexedDB. Pembatas konkurensi ikut direset: janji
 *  getPhoto sesi lama yang masih menggantung (mis. timeout) tidak boleh
 *  menahan slot selamanya — pemanggilnya sudah tidak menunggu lagi. */
export const clearPhotoCache = (): void => {
  resetPhotoMemoryCache()
  const backend = photoBackend()
  if (backend) void backend.clear().catch(() => {})
}
