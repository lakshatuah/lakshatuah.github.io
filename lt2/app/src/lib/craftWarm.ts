import { craftExpectedOrigin, craftIframeUrl } from './craftEngine'

/**
 * Editor Craft DIPANASKAN + dipakai ulang (percepatan Edit 2026-12-17
 * malam). Ukuran headless throttle 1,6 Mbps + CPU 4×, 390 px:
 * iframe dibuat baru tiap Edit = siap 1,2 dtk (cache hangat) dan PSD
 * termuat 6,3–9,2 dtk karena bridge menunggu SEMUA font editor
 * (1,64 MB TTF) sebelum membuka PSD. Iframe yang sama dipakai ulang
 * sesudah dipanaskan (parse editor + ag-psd + font selesai di latar
 * sejak halaman Aset dibuka) = PSD termuat 0,28–1,7 dtk.
 *
 * Iframe TIDAK PERNAH dipindah node-nya (memindah iframe di DOM
 * memuat ulang dokumennya) — ia tinggal permanen di wadah fixed
 * layar-penuh milik modul ini; membuka Edit hanya menaikkan
 * z-index + visibility, menutup menurunkannya lagi. Ukuran wadah
 * selalu layar penuh supaya kanvas editor berukuran nyata sejak
 * pemanasan (visibility:hidden tetap ber-layout).
 *
 * Reset antar desain: loadPsdBuffer editor mengganti dokumen utuh +
 * afterDocLoad me-reset seleksi/history/view, prodOnDocLoad
 * memetakan ulang token dari nol, bridge me-reset peserta/tokenMap
 * per pesan load dan mengakhiri edit teks inline sebelum memuat.
 * Desain yang sama dibuka lagi tanpa berubah (loadedKey sama)
 * tampil seketika tanpa memuat ulang PSD — termasuk edit yang belum
 * disimpan, seperti Canva.
 */

interface WarmState {
  container: HTMLDivElement
  iframe: HTMLIFrameElement
  ready: boolean
  preloaded: boolean
  /** Kunci desain yang sedang termuat di editor (null = belum ada). */
  loadedKey: string | null
  /** Sedang dipakai sesi Edit yang terbuka. */
  inUse: boolean
}

let warm: WarmState | null = null
let warmScheduled = false

const postToWarm = (message: Record<string, unknown>) => {
  const origin = craftExpectedOrigin()
  const target = warm?.iframe.contentWindow
  if (!origin || !target) return
  try {
    target.postMessage(message, origin)
  } catch {
    // Editor belum siap menerima — pemanasan font menyusul saat ready.
  }
}

/**
 * Panaskan editor di latar (idempotent). Dipanggil sejak staf masuk (Layout Admin/Owner) dan saat halaman
 * Aset/Template dibuka. Idle sungguhan supaya parse editor tidak
 * berebut CPU/jaringan dengan muat awal aplikasi/foto Aset di HP lemah.
 */
export const ensureCraftWarm = (opts?: { urgent?: boolean }): void => {
  if (typeof document === 'undefined' || typeof window === 'undefined') return
  if (warm) return
  if (opts?.urgent) {
    // Masuk halaman Aset/Template: editor disiapkan SEKARANG (menempel
    // nyata), bukan menunggu idle yang di HP sibuk bisa 6 dtk — itu
    // sebab Edit pertama terasa ~3 dtk. Aset editor sudah precache SW,
    // jadi ini parse lokal, bukan unduhan.
    warmScheduled = false
    createCraftWarm()
    return
  }
  if (warmScheduled) return
  // Mode hemat data: jangan unduh editor+font di latar.
  const conn = (navigator as unknown as { connection?: { saveData?: boolean } }).connection
  if (conn?.saveData) return
  warmScheduled = true
  const start = () => {
    warmScheduled = false
    createCraftWarm()
  }
  // Tunda sebentar saja: muat awal aplikasi jalan dulu, tapi jangan
  // sampai pengguna sudah di Aset dan mengetuk Edit sebelum editor
  // hidup. Font editor kini woff2 kecil (~286 KB total, precache SW).
  const ric = (window as unknown as {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void
  }).requestIdleCallback
  if (ric) ric(start, { timeout: 1200 })
  else setTimeout(start, 1200)
}

const createCraftWarm = (): void => {
  if (warm || typeof document === 'undefined' || !document.body) return
  // Lingkungan tanpa DOM sungguhan (test Node): jangan crash —
  // pemanasan hanya optimasi, editor tetap dibuka lewat acquire.
  if (typeof document.createElement !== 'function'
    || typeof document.body.appendChild !== 'function') return
  try {
    createCraftWarmInner()
  } catch {
    warm = null
  }
}

const createCraftWarmInner = (): void => {
  const container = document.createElement('div')
  container.setAttribute('aria-hidden', 'true')
  container.style.cssText =
    'position:fixed;inset:0;height:100dvh;z-index:-1;visibility:hidden;pointer-events:none;background:#fff'
  const iframe = document.createElement('iframe')
  iframe.src = craftIframeUrl()
  iframe.title = 'Editor Craft'
  iframe.style.cssText = 'width:100%;height:100%;border:0;display:block'
  container.appendChild(iframe)
  document.body.appendChild(container)
  const state: WarmState = {
    container, iframe, ready: false, preloaded: false, loadedKey: null, inUse: false,
  }
  warm = state
  const onMessage = (event: MessageEvent) => {
    if (warm !== state) return
    if (event.origin !== craftExpectedOrigin()) return
    if (event.source !== iframe.contentWindow) return
    const data = event.data as { type?: string } | null
    if (data?.type === 'laksha:ready') {
      state.ready = true
      // Muat semua font editor SEKARANG (di latar), bukan saat
      // ketuk Edit — bridge menunggu font sebelum membuka PSD.
      postToWarm({ type: 'laksha:preload' })
    } else if (data?.type === 'laksha:preloaded') {
      state.preloaded = true
    }
  }
  window.addEventListener('message', onMessage)
}

export interface CraftWarmSession {
  iframe: HTMLIFrameElement
  /** Editor sudah menyatakan ready (parse selesai). */
  ready: boolean
  /** Desain berkunci ini sudah termuat di editor — tampil seketika. */
  alreadyLoaded: boolean
}

/**
 * Ambil editor hangat untuk sesi Edit: wadah ditampilkan layar penuh
 * SEKETIKA (tanpa memuat ulang apa pun). Bila pemanasan belum sempat
 * jalan (pengguna sangat cepat), iframe dibuat saat itu juga —
 * tetap lebih cepat daripada jalur lama karena font/PSD tidak lagi
 * menunggu jaringan (cache SW).
 */
export const acquireCraftWarm = (designKey: string): CraftWarmSession | null => {
  if (typeof document === 'undefined' || typeof window === 'undefined') return null
  if (!warm) {
    // Paksa mulai sekarang (lewati penundaan idle).
    warmScheduled = false
    createCraftWarm()
  }
  if (!warm) return null
  warm.inUse = true
  warm.container.removeAttribute('aria-hidden')
  warm.container.style.zIndex = '90'
  warm.container.style.visibility = 'visible'
  warm.container.style.pointerEvents = 'auto'
  return {
    iframe: warm.iframe,
    ready: warm.ready,
    alreadyLoaded: warm.loadedKey === designKey,
  }
}

/** Tandai desain berkunci ini sudah termuat (sesudah laksha:loaded). */
export const markCraftWarmLoaded = (designKey: string): void => {
  if (warm) warm.loadedKey = designKey
}

/** Lupakan desain termuat (sesudah simpan/gagal) — Edit berikutnya memuat ulang. */
export const clearCraftWarmLoaded = (): void => {
  if (warm) warm.loadedKey = null
}

/**
 * Tutup sesi Edit: editor disembunyikan tetapi TIDAK dihancurkan —
 * dokumen terakhir tetap termuat untuk dibuka lagi seketika, dan
 * Edit desain lain tinggal mengirim PSD baru ke editor yang sama.
 */
export const releaseCraftWarm = (): void => {
  if (!warm) return
  warm.inUse = false
  warm.container.setAttribute('aria-hidden', 'true')
  warm.container.style.zIndex = '-1'
  warm.container.style.visibility = 'hidden'
  warm.container.style.pointerEvents = 'none'
}

/**
 * Hancurkan editor hangat (jalur coba-lagi sesudah error): Edit
 * berikutnya membuat iframe segar. Dipakai hanya bila editor
 * benar-benar macet/rusak, bukan penutupan biasa.
 */
export const destroyCraftWarm = (): void => {
  if (!warm) return
  warm.container.remove()
  warm = null
}

/** Kunci identitas desain untuk alreadyLoaded + cache byte PSD. */
export const craftDesignKey = (design: {
  id: string
  psdKey?: string
  editedAt?: string
  createdAt: string
}): string => `${design.id}|${design.psdKey ?? ''}|${design.editedAt ?? ''}|${design.createdAt}`

/** Editor hangat sudah ready menerima pesan (preparse/load). */
export const isCraftWarmReady = (): boolean => !!warm?.ready

/** Editor sedang dipakai sesi Edit terbuka — jangan preparse di atasnya. */
export const isCraftWarmInUse = (): boolean => !!warm?.inUse

/**
 * Kirim pesan ke editor hangat (preparse desain teratas Aset).
 * Mengembalikan false bila editor belum ada/belum ready.
 */
export const postCraftWarm = (
  message: Record<string, unknown>,
  transfer?: Transferable[],
): boolean => {
  const origin = craftExpectedOrigin()
  const target = warm?.iframe.contentWindow
  if (!origin || !target || !warm?.ready) return false
  try {
    target.postMessage(message, origin, transfer)
    return true
  } catch {
    return false
  }
}
