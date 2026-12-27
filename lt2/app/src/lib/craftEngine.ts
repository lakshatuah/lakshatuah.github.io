import type { AppState, DesignEdit, EventTemplate, GeneratedDesign, PhotoFit } from '../types'
import type { AssetRow, GenerateTypeOptions, GenerateTypeResult } from './assetGenerator'
import { resolveArtwork, saveArtwork, saveGeneratedDesignMeta } from './assetStore'
import { recordAssetEvent } from './assetAudit'
import { withDpi } from './canvasEngine'
import { bytesToDataUrl, getEvent, uid } from './utils'
import { fontPagesUrl, loadFontRegistry } from './fonts'

/**
 * Mesin editor Craft (2026-12-17) — jembatan (bridge) postMessage antara
 * aplikasi React Laksha dan editor statis di `public/craft/v1/index.html`
 * (dibangun terpisah; file itu TIDAK disentuh dari sini).
 *
 * Protokol yang disepakati:
 * - iframe src: `${BASE_URL}craft/v1/index.html?embed=1`
 * - child→parent {type:'laksha:ready', version:1}
 * - parent→child {type:'laksha:load', requestId, mode:'edit'|'generate',
 *   psdName, psdBytes:ArrayBuffer (transfer), participant?, participants?,
 *   tokenMap?}
 * - child→parent {type:'laksha:loaded', requestId, info, tokens}
 * - child→parent {type:'laksha:save', requestId, pngBlob, psdBytes}
 * - child→parent {type:'laksha:result', requestId, index, pngBlob, psdBytes}
 *   parent membalas {type:'laksha:ack', requestId, index} sesudah hasil
 *   tersimpan (backpressure: editor tidak mengirim hasil berikutnya
 *   sebelum ack).
 * - child→parent {type:'laksha:progress', requestId, done, total, title}
 * - child→parent {type:'laksha:done', requestId, count}
 * - child→parent {type:'laksha:error', requestId, message}
 * - child→parent {type:'laksha:close'}
 *
 * Semua pesan divalidasi dua arah: origin harus sama dengan origin URL
 * editor (same-origin) DAN `event.source` harus jendela iframe yang kita
 * buat; pesan keluar dikirim ke origin editor itu saja, bukan '*'.
 *
 * Impor melingkar: assetGenerator mengimpor generateCraftRows dari sini,
 * sedangkan modul ini butuh loadRenderSetup/generateType dari
 * assetGenerator dan buildEditRow dari designEdit (yang juga mengimpor
 * assetGenerator). Agar tidak ada siklus runtime, ketiganya diimpor
 * DINAMIS di dalam fungsi (type-only import di atas terhapus saat
 * kompilasi). Modul ini sendiri tidak mengimpor assetGenerator/designEdit
 * secara statis.
 */

/** Kunci token editor Craft (skema participant/tokenMap). */
export type CraftTokenKey =
  | 'nama' | 'nomor' | 'kategori' | 'predikat' | 'tema' | 'tagline'
  | 'usia' | 'domisili' | 'ig' | 'biaya' | 'foto'

/** tokenMap editor: kunci token → nama layer PSD (null = tidak terpetakan). */
export type CraftTokenMap = Record<CraftTokenKey, string | null>

/** Satu peserta dalam skema editor Craft. */
export interface CraftParticipant {
  id: string
  nama: string
  /** Angka mentah tanpa '#' dan tanpa padding (editor yang mem-pad). */
  nomor: string
  kategori: string
  tema: string
  tagline: string
  predikat: string
  usia: string
  domisili: string
  ig: string
  biaya: string
  fotoDataUrl: string
  /** Foto sebagai byte binary (transfer) — editor membuat object URL;
   *  lebih ringan daripada data URL base64 di postMessage. */
  fotoBytes?: ArrayBuffer
  fotoType?: string
}

export interface CraftReadyMessage { type: 'laksha:ready'; version: 1 }
export interface CraftLoadedMessage {
  type: 'laksha:loaded'; requestId: string
  info?: unknown; tokens?: unknown
}
export interface CraftSaveMessage {
  type: 'laksha:save'; requestId: string; pngBlob: Blob; psdBytes: ArrayBuffer
}
export interface CraftResultMessage {
  type: 'laksha:result'; requestId: string; index: number
  pngBlob: Blob; psdBytes: ArrayBuffer
}
export interface CraftProgressMessage {
  type: 'laksha:progress'; requestId: string; done: number; total: number; title: string
}
export interface CraftDoneMessage { type: 'laksha:done'; requestId: string; count: number }
export interface CraftErrorMessage { type: 'laksha:error'; requestId?: string; message: string }
export interface CraftCloseMessage { type: 'laksha:close' }

export type CraftChildMessage =
  | CraftReadyMessage | CraftLoadedMessage | CraftSaveMessage
  | CraftResultMessage | CraftProgressMessage | CraftDoneMessage
  | CraftErrorMessage | CraftCloseMessage

export interface CraftLoadMessage {
  type: 'laksha:load'
  requestId: string
  mode: 'edit' | 'generate'
  psdName: string
  psdBytes: ArrayBuffer
  participant?: CraftParticipant
  participants?: CraftParticipant[]
  tokenMap?: CraftTokenMap | null
  /** Byte master/template: hasil parse boleh di-cache IndexedDB editor. */
  psdCacheable?: boolean
  /** Font registry (bawaan + upload Owner) untuk didaftarkan bridge ke
   *  editor Craft — font desain yang sama dengan jalur psdEngine,
   *  tidak ada penggantian diam-diam di generate. */
  fonts?: CraftFontPayload[]
  /** Override font sadar Owner per nama layer (panel Font tulisan).
   *  Kosong/default tidak dikirim — font desain yang berlaku. */
  fontOverrides?: Record<string, string>
  /** Penanda pilihan font sadar Owner per layer (layoutConfig.fontIntent).
   *  Override font fallback lama tanpa penanda ini dianggap basi oleh
   *  Craft dan font desain yang menang. */
  fontOverrideIntent?: Record<string, unknown>
  /** Layer override yang dipilih sadar (turunan fontOverrideIntent). */
  fontOverrideSadar?: string[]
}

/** Saring override font tersimpan: hanya nilai family non-kosong yang
 *  benar-benar dipilih Owner. Entri kosong/default dari keadaan lama
 *  tidak boleh menimpa font desain di editor/generate. */
export const cleanFontOverrides = (
  layerFonts?: Record<string, string> | null,
): Record<string, string> | undefined => {
  if (!layerFonts) return undefined
  const out: Record<string, string> = {}
  for (const [layer, family] of Object.entries(layerFonts)) {
    if (typeof family === 'string' && family.trim()) out[layer] = family.trim()
  }
  return Object.keys(out).length ? out : undefined
}

/** Layer yang override font-nya dipilih sadar Owner (ada penanda intent).
 *  Hanya layer ini yang boleh memakai font fallback lama sebagai pilihan;
 *  override fallback tanpa penanda = basi dari kode lama. */
export const fontOverrideSadarLayers = (
  layerFonts?: Record<string, string> | null,
  intent?: Record<string, unknown> | null,
): string[] | undefined => {
  const clean = cleanFontOverrides(layerFonts)
  if (!clean || !intent) return undefined
  const out = Object.keys(clean).filter((layer) => intent[layer] != null && intent[layer] !== '')
  return out.length ? out : undefined
}

/** Satu font yang dikirim ke editor Craft lewat bridge. */
export interface CraftFontPayload {
  family: string
  /** Nama PostScript tebakan dari family+bobot (cocok fontFromPsd editor). */
  psd: string
  weight: string
  url: string
}

const WEIGHT_NAMES: Record<string, string> = {
  '100': 'Thin', '200': 'ExtraLight', '300': 'Light', '400': 'Regular',
  '500': 'Medium', '600': 'SemiBold', '700': 'Bold', '800': 'ExtraBold', '900': 'Black',
}

/** Payload font registry untuk editor Craft (URL absolut same-origin). */
export const craftFontsPayload = async (): Promise<CraftFontPayload[]> => {
  try {
    const entries = await loadFontRegistry()
    return entries.map((e) => {
      const weight = e.variable ? '400' : (e.weight || '400')
      return {
        family: e.family,
        psd: `${e.family.replace(/[^A-Za-z0-9]/g, '')}-${WEIGHT_NAMES[weight] ?? 'Regular'}`,
        weight,
        url: typeof window !== 'undefined'
          ? new URL(fontPagesUrl(e.file), window.location.href).href
          : fontPagesUrl(e.file),
      }
    })
  } catch {
    return []
  }
}
export interface CraftAckMessage { type: 'laksha:ack'; requestId: string; index: number }
export type CraftParentMessage = CraftLoadMessage | CraftAckMessage

/**
 * URL iframe editor Craft: `${BASE_URL}craft/v1/index.html?embed=1`.
 * BASE_URL dibaca defensif (pola masterPsd.baseUrl): di bundle CJS Node
 * (test) `import.meta.env` tidak ada dan akses langsung melempar.
 */
export const craftIframeUrl = (): string => {
  let base = '/'
  try {
    const env = (import.meta as unknown as { env?: { BASE_URL?: unknown } }).env
    if (env && typeof env.BASE_URL === 'string' && env.BASE_URL) base = env.BASE_URL
  } catch {
    // Bukan lingkungan Vite — pakai root.
  }
  return `${base}craft/v1/index.html?embed=1&v=v141`
}

/** Nama cache SW versi ini (samakan dengan CACHE di public/sw.js). */
export const editorCacheName = (): string => 'laksha-tuah-v141'

/** URL kode editor yang wajib ada terverifikasi di cache versi ini. */
export const craftCodeUrls = (): { url: string; marker: string }[] => {
  const index = craftIframeUrl()
  const bridge = index.replace('index.html?embed=1&v=v141', 'assets/bridge.js?v=v141')
  return [
    { url: index, marker: 'bridge.js?v=v141' },
    { url: bridge, marker: '__lakshaBridge' },
  ]
}

/**
 * Pastikan editor versi ini BENAR-BENAR ada di Cache Storage sebelum
 * iframe dimuat ulang (kasus tombol Muat ulang editor tidak mempan,
 * 2026-12-24): ambil index+bridge dari jaringan, verifikasi penanda
 * versi, simpan exact-URL ke cache versi ini. Jaringan mati tapi cache
 * exact sudah ada = tetap true (editor baru dari precache yang tampil).
 */
export const warmCraftEditorCache = async (): Promise<boolean> => {
  if (typeof caches === 'undefined') return false
  try {
    const cache = await caches.open(editorCacheName())
    let ok = true
    for (const { url, marker } of craftCodeUrls()) {
      const exact = await cache.match(url)
      if (exact) {
        const text = await exact.clone().text().catch(() => '')
        if (text.includes(marker)) continue
      }
      try {
        const res = await fetch(url, { cache: 'no-store' })
        if (!res.ok) { ok = false; continue }
        const text = await res.clone().text()
        if (!text.includes(marker)) { ok = false; continue }
        await cache.put(url, res)
      } catch {
        ok = false
      }
    }
    return ok
  } catch {
    return false
  }
}

/**
 * Aktifkan SW menunggu (bila ada) supaya iframe berikutnya dikendalikan
 * SW versi ini, bukan SW lama yang menyajikan editor lama. Menunggu
 * controllerchange berbatas waktu; gagal pun muat ulang tetap jalan
 * karena cache exact sudah dihangatkan warmCraftEditorCache.
 */
export const activateWaitingSw = async (timeoutMs = 4000): Promise<void> => {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
  try {
    const reg = await navigator.serviceWorker.getRegistration()
    if (!reg) return
    await reg.update().catch(() => {})
    const worker = reg.waiting || reg.installing
    if (!worker) return
    const changed = new Promise<void>((resolve) => {
      const t = setTimeout(resolve, timeoutMs)
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        clearTimeout(t)
        resolve()
      }, { once: true })
    })
    worker.postMessage({ type: 'SKIP_WAITING' })
    await changed
  } catch { /* abaikan — warm cache tetap jalan */ }
}

/**
 * Origin yang sah untuk pesan dari editor: origin URL iframe itu sendiri
 * (same-origin dengan aplikasi). Di lingkungan tanpa window (test Node)
 * kembalikan null — tidak ada pesan yang sah.
 */
export const craftExpectedOrigin = (): string | null => {
  if (typeof window === 'undefined' || !window.location?.href) return null
  try {
    return new URL(craftIframeUrl(), window.location.href).origin
  } catch {
    return window.location.origin ?? null
  }
}

/**
 * Validasi pesan masuk dari editor: origin cocok DAN sumbernya jendela
 * iframe yang kita buat. `source` boleh null hanya bila pemanggil memang
 * tidak punya iframe (tidak dipakai di jalur produksi).
 */
export const isCraftMessageFrom = (
  event: MessageEvent,
  source: Window | null | undefined,
): boolean => {
  const origin = craftExpectedOrigin()
  if (!origin || event.origin !== origin) return false
  if (source && event.source !== source) return false
  const data = event.data as { type?: unknown } | null
  return !!data && typeof data.type === 'string' && data.type.startsWith('laksha:')
}

/**
 * Baris aset Laksha → peserta skema editor. Kunci values dari valuesOf
 * (assetGenerator): nama_anak, nomor_peserta ('#001'), kategori,
 * predikat_juara, tema_event, usia ('Usia : …'), domisili
 * ('Domisili : …'), biaya_daftar ('20rbu'). Nomor dikirim angka mentah
 * tanpa '#' dan tanpa padding nol ('1') karena editor mem-pad sendiri
 * (formatTokenValue) — mengirim '#001' akan dobel-pad. Bila nomor bukan
 * angka murni, kirim apa adanya tanpa '#' di depan.
 */
export const participantFromRow = (row: AssetRow): CraftParticipant => {
  const v = row.values ?? {}
  const rawNomor = String(v['nomor_peserta'] ?? '').trim().replace(/^#/, '')
  const nomor = /^\d+$/.test(rawNomor) ? String(Number(rawNomor)) : rawNomor
  return {
    id: row.registrationId ?? row.key,
    // Nama multi-baris data lama ("Nama\nUsia: …\nIG: …") hanya
    // baris pertamanya yang masuk layer nama editor.
    nama: String(v['nama_anak'] ?? '').split(/\r\n|\r|\n/)[0]?.trim() ?? '',
    nomor,
    kategori: v['kategori'] ?? '',
    tema: v['tema_event'] ?? '',
    tagline: v['tagline'] ?? '',
    predikat: v['predikat_juara'] ?? '',
    // Prefix "Usia :"/"Domisili :" dibuang di sini: editor Craft
    // menambahkan prefix dari teks contoh layer master (formatTokenValue),
    // jadi mengirim nilai berprefix membuat prefix dobel di hasil
    // (bug frame hijau 2026-12-24). Layer tanpa prefix di contohnya
    // tetap benar: nilai polos tampil apa adanya.
    usia: String(v['usia'] ?? '').replace(/^usia\s*:\s*/i, ''),
    domisili: String(v['domisili'] ?? '').replace(/^domisili\s*:\s*/i, ''),
    ig: String(v['ig'] ?? '').replace(/^ig\s*:\s*/i, ''),
    biaya: v['biaya_daftar'] ?? '',
    fotoDataUrl: row.photos?.find(Boolean) ?? '',
  }
}

/**
 * Mapping token Laksha→layer (EventTemplate.photopea.layers /
 * loadRenderSetup().mapping) dibalik menjadi tokenMap editor.
 * foto/foto_1 (atau foto_N pertama) → foto. Kunci yang tidak terpetakan
 * bernilai null (editor melewatinya), bukan hilang.
 */
export const tokenMapFromMapping = (
  mapping: Record<string, string> | null | undefined,
  disabledTokens: string[] = [],
): CraftTokenMap => {
  // Saklar token Template Designer: token mati → null, editor tidak
  // mengganti layer-nya dan teks contoh master tampil apa adanya.
  const off = new Set(disabledTokens)
  const m = mapping ?? {}
  const pick = (...keys: string[]): string | null => {
    for (const key of keys) {
      const layer = m[key]
      if (layer) return layer
    }
    return null
  }
  const fotoKeys = Object.keys(m)
    .filter((key) => /^foto(_\d+)?$/i.test(key))
    .sort((a, b) => {
      const na = a.toLowerCase() === 'foto' ? 0 : Number(a.split('_')[1]) || 0
      const nb = b.toLowerCase() === 'foto' ? 0 : Number(b.split('_')[1]) || 0
      return na - nb
    })
  return {
    nama: off.has('nama_anak') ? null : pick('nama_anak', 'nama'),
    nomor: off.has('nomor_peserta') ? null : pick('nomor_peserta', 'nomor'),
    kategori: pick('kategori'),
    predikat: pick('predikat_juara', 'predikat'),
    tema: off.has('tema_event') ? null : pick('tema_event', 'tema'),
    tagline: off.has('tagline') ? null : pick('tagline'),
    usia: off.has('usia') ? null : pick('usia'),
    domisili: off.has('domisili') ? null : pick('domisili'),
    ig: off.has('ig') ? null : pick('ig', 'instagram'),
    biaya: off.has('biaya_daftar') ? null : pick('biaya_daftar', 'biaya'),
    foto: pick('foto', 'foto_1', ...fotoKeys),
  }
}

/** Batas diam (tanpa pesan apa pun dari editor) sebelum batch dianggap macet. */
const CRAFT_IDLE_TIMEOUT_MS = 120_000

export interface CraftGenerateBridgeOptions {
  psdName: string
  /** Byte master PSD — disalin sebelum transfer (salinan cache tidak ter-detach). */
  psdBytes: ArrayBuffer
  participants: CraftParticipant[]
  tokenMap?: CraftTokenMap | null
  fontOverrides?: Record<string, string>
  fontOverrideIntent?: Record<string, unknown>
  /** Simpan satu hasil; ack dikirim hanya sesudah promise ini selesai. */
  onResult: (index: number, pngBlob: Blob, psdBytes: ArrayBuffer) => Promise<void>
  onProgress?: (done: number, total: number, title: string) => void
  /** Info dari pesan loaded (mis. peringatan editor), bila ada. */
  onLoaded?: (info: unknown, tokens: unknown) => void
  idleTimeoutMs?: number
}

/**
 * Jalankan generate batch di iframe editor tersembunyi: buat iframe →
 * tunggu ready → kirim load (mode generate, byte master di-transfer) →
 * per result simpan lalu ack (backpressure) → done. Promise menolak bila
 * editor mengirim error, menutup diri, atau diam melewati batas waktu.
 * Iframe + listener selalu dibersihkan, sukses maupun gagal.
 */
export const runCraftGenerateBridge = (opts: CraftGenerateBridgeOptions): Promise<number> =>
  new Promise<number>((resolve, reject) => {
    if (typeof document === 'undefined' || typeof window === 'undefined') {
      reject(new Error('Editor Craft tidak tersedia di lingkungan ini (tanpa browser).'))
      return
    }
    const requestId = uid('craft')
    const iframe = document.createElement('iframe')
    iframe.src = craftIframeUrl()
    iframe.title = 'Editor Craft (generate)'
    // Tersembunyi tapi tetap ber-layout (bukan display:none) supaya
    // kanvas editor punya ukuran nyata saat me-render hasil.
    iframe.style.cssText =
      'position:fixed;left:-10000px;top:0;width:1024px;height:768px;border:0;visibility:hidden;pointer-events:none'
    iframe.setAttribute('aria-hidden', 'true')

    let settled = false
    let loadSent = false
    let idleTimer: ReturnType<typeof setTimeout> | undefined
    // Hasil diproses berurutan: ack satu hasil hanya sesudah simpan
    // selesai, dan hasil berikutnya (bila editor tetap mengirim) antre.
    let resultChain: Promise<void> = Promise.resolve()

    const cleanup = () => {
      if (idleTimer !== undefined) clearTimeout(idleTimer)
      window.removeEventListener('message', onMessage)
      iframe.remove()
    }
    const finish = (fn: () => void) => {
      if (settled) return
      settled = true
      cleanup()
      fn()
    }
    const armIdleTimer = () => {
      if (idleTimer !== undefined) clearTimeout(idleTimer)
      idleTimer = setTimeout(() => {
        finish(() => reject(new Error(
          'Editor Craft tidak merespons (batas waktu tercapai) — generate dibatalkan.',
        )))
      }, opts.idleTimeoutMs ?? CRAFT_IDLE_TIMEOUT_MS)
    }
    const postToChild = (message: CraftParentMessage, transfer?: Transferable[]) => {
      const target = iframe.contentWindow
      const origin = craftExpectedOrigin()
      if (!target || !origin) return
      target.postMessage(message, origin, transfer)
    }
    const sendLoad = () => {
      if (loadSent || settled) return
      loadSent = true
      void craftFontsPayload().then((fonts) => {
        if (settled) return
      // Salin byte master: buffer aslinya milik cache loadRenderSetup dan
      // tidak boleh ter-detach oleh transfer.
      const bytesCopy = opts.psdBytes.slice(0)
      const message: CraftLoadMessage = {
        type: 'laksha:load',
        requestId,
        mode: 'generate',
        psdName: opts.psdName,
        psdBytes: bytesCopy,
        psdCacheable: true,
        participants: opts.participants,
        tokenMap: opts.tokenMap ?? null,
        fontOverrides: cleanFontOverrides(opts.fontOverrides),
        fontOverrideSadar: fontOverrideSadarLayers(opts.fontOverrides, opts.fontOverrideIntent),
        fonts,
      }
      postToChild(message, [bytesCopy])
      armIdleTimer()
      })
    }

    const onMessage = (event: MessageEvent) => {
      if (settled) return
      if (!isCraftMessageFrom(event, iframe.contentWindow)) return
      const data = event.data as CraftChildMessage
      // ready/close tidak membawa requestId; sisanya wajib cocok.
      if (data.type !== 'laksha:ready' && data.type !== 'laksha:close') {
        if ((data as { requestId?: string }).requestId !== requestId) return
      }
      armIdleTimer()
      switch (data.type) {
        case 'laksha:ready':
          sendLoad()
          break
        case 'laksha:loaded':
          opts.onLoaded?.(data.info, data.tokens)
          break
        case 'laksha:progress':
          opts.onProgress?.(data.done, data.total, data.title)
          break
        case 'laksha:result': {
          const { index, pngBlob, psdBytes } = data
          resultChain = resultChain.then(async () => {
            try {
              await opts.onResult(index, pngBlob, psdBytes)
            } finally {
              // Ack selalu dikirim (sukses maupun gagal simpan per baris)
              // supaya batch tidak macet menunggu; kegagalan per baris
              // dicatat pemanggil di onResult.
              if (!settled) postToChild({ type: 'laksha:ack', requestId, index })
            }
          }).catch(() => { /* onResult menangani errornya sendiri */ })
          break
        }
        case 'laksha:done': {
          const count = data.count
          // Tunggu antrean simpan hasil terakhir selesai sebelum resolve.
          void resultChain.then(() => finish(() => resolve(count)))
          break
        }
        case 'laksha:error':
          finish(() => reject(new Error(data.message || 'Editor Craft gagal generate.')))
          break
        case 'laksha:close':
          finish(() => reject(new Error('Editor Craft ditutup sebelum generate selesai.')))
          break
        default:
          break
      }
    }

    window.addEventListener('message', onMessage)
    document.body.appendChild(iframe)
    armIdleTimer()
  })

const blobToDataUrl = async (blob: Blob): Promise<string> =>
  bytesToDataUrl(await blob.arrayBuffer(), blob.type || 'image/png')

/** Peringatan string dari info loaded editor (bila editor mengirimnya). */
const warningsFromInfo = (info: unknown): string[] => {
  if (!info || typeof info !== 'object') return []
  const raw = (info as { warnings?: unknown }).warnings
  if (!Array.isArray(raw)) return []
  return raw.filter((w): w is string => typeof w === 'string' && !!w)
}

/**
 * Generate jalur master/custom lewat editor Craft (pengganti
 * renderRowPng+generatePsd lama di generateType). Pola simpan PERSIS
 * jalur lama: per baris saveArtwork PNG+PSD, saveGeneratedDesignMeta
 * png+psd, onSave desain psdStatus 'ready' (PNG+PSD jadi bersamaan dari
 * editor — tidak ada fase pending), recordAssetEvent GENERATE_PNG +
 * GENERATE_PSD, files[] untuk ZIP, failed[] per baris beralasan,
 * warnings[]. Foto wajib aturan lama (semua kecuali E_CERTIFICATE, dan
 * hanya bila template punya slot foto). PNG stiker diberi stiker DPI 300.
 *
 * Kegagalan menyeluruh (editor tidak siap/error di tengah) tidak
 * melempar: baris yang belum tersimpan masuk failed[] beralasan, sama
 * seperti kegagalan per baris — pemanggil lama mengandalkan
 * files/failed, bukan exception, untuk jalur ini. (loadRenderSetup yang
 * gagal tetap melempar, sama seperti jalur lama.)
 */
export const generateCraftRows = async (
  template: EventTemplate,
  rows: AssetRow[],
  onSave: (design: GeneratedDesign) => void,
  onProgress: (done: number, total: number, title: string) => void,
  opts: GenerateTypeOptions = {},
): Promise<GenerateTypeResult> => {
  const { loadRenderSetup } = await import('./assetGenerator')
  const actor = opts.actor ?? 'staf'
  const setup = await loadRenderSetup(template)
  const files: { name: string; dataUrl: string }[] = []
  const failed: string[] = []
  const warnings: string[] = []
  const savedIndexes = new Set<number>()
  const failedIndexes = new Set<number>()

  const failRow = (index: number, reason: string) => {
    if (failedIndexes.has(index) || savedIndexes.has(index)) return
    failedIndexes.add(index)
    const row = rows[index]
    failed.push(`${row.title} — ${reason}`)
    recordAssetEvent({
      actor, action: 'GENERATE_GAGAL', templateType: template.templateType,
      registrationId: row.registrationId, title: row.title, result: 'gagal', detail: reason,
    })
  }

  // Saring baris tanpa foto SEBELUM dikirim ke editor (aturan lama):
  // foto wajib kecuali E_CERTIFICATE, dan hanya bila ada slot foto.
  const eligible: { row: AssetRow; index: number }[] = []
  rows.forEach((row, index) => {
    const photoRequired = template.templateType !== 'E_CERTIFICATE'
    if (photoRequired && !row.photos.some(Boolean) && setup.slots.length > 0) {
      failRow(index, 'Tidak ada foto untuk baris ini — lewati, jangan render poster kosong.')
    } else {
      eligible.push({ row, index })
    }
  })

  if (eligible.length) {
    const saveResult = async (eligibleIndex: number, pngBlob: Blob, psdBytes: ArrayBuffer) => {
      const entry = eligible[eligibleIndex]
      if (!entry) return
      const { row, index } = entry
      try {
        let pngDataUrl = await blobToDataUrl(pngBlob)
        let finalPngBlob = pngBlob
        if (template.templateType.startsWith('TROPHY_STICKER')) {
          pngDataUrl = withDpi(pngDataUrl, 300)
          const dpiBytes = Uint8Array.from(
            atob(pngDataUrl.split(',')[1] ?? ''),
            (ch) => ch.charCodeAt(0),
          )
          finalPngBlob = new Blob([dpiBytes], { type: 'image/png' })
        }
        const psdDataUrl = bytesToDataUrl(psdBytes, 'image/vnd.adobe.photoshop')
        const pngKey = await saveArtwork(finalPngBlob, pngDataUrl)
        const psdKey = await saveArtwork(
          new Blob([psdBytes], { type: 'image/vnd.adobe.photoshop' }),
          psdDataUrl,
        )
        const createdAt = new Date().toISOString()
        const design: GeneratedDesign = {
          id: uid('gen'), eventId: template.eventId, registrationId: row.registrationId,
          templateType: template.templateType, variant: row.variant, title: row.title,
          designId: setup.designId, designLabel: setup.designLabel,
          pngKey, psdKey,
          generatedBy: actor,
          // Editor Craft mengembalikan PNG+PSD bersamaan (PSD selalu
          // Txt2) — tidak ada fase pending seperti jalur lama.
          psdStatus: 'ready',
          ...(opts.edit ? { edit: opts.edit } : {}),
          createdAt,
        }
        const metaBase = {
          eventId: template.eventId, registrationId: row.registrationId,
          templateType: template.templateType, variant: row.variant, title: row.title,
          createdAt, designId: setup.designId, designLabel: setup.designLabel,
          ...(opts.edit ? { edit: opts.edit } : {}),
        }
        saveGeneratedDesignMeta({ key: pngKey, kind: 'png', ...metaBase })
        saveGeneratedDesignMeta({ key: psdKey, kind: 'psd', ...metaBase })
        files.push({
          name: `${String(index + 1).padStart(3, '0')}-${row.title.replace(/[^a-z0-9]+/gi, '-')}.png`,
          dataUrl: pngDataUrl,
        })
        savedIndexes.add(index)
        onSave(design)
        recordAssetEvent({
          actor, action: 'GENERATE_PNG', templateType: template.templateType,
          registrationId: row.registrationId, title: row.title, result: 'sukses',
        })
        recordAssetEvent({
          actor, action: 'GENERATE_PSD', templateType: template.templateType,
          registrationId: row.registrationId, title: row.title, result: 'sukses',
        })
      } catch (err) {
        failRow(index, err instanceof Error ? err.message : 'Gagal menyimpan hasil generate.')
      }
    }

    try {
      await runCraftGenerateBridge({
        psdName: template.photopea?.fileName ?? `${template.templateType.toLowerCase()}.psd`,
        psdBytes: setup.masterBytes,
        participants: eligible.map(({ row }) => participantFromRow(row)),
        tokenMap: tokenMapFromMapping(setup.mapping, setup.disabledTokens),
        fontOverrides: template.layoutConfig?.layerFonts,
        fontOverrideIntent: template.layoutConfig?.fontIntent,
        onResult: saveResult,
        onLoaded: (info) => { warnings.push(...warningsFromInfo(info)) },
        onProgress: (done, _total, title) => {
          // Progress editor menghitung baris yang dikirim; tampilkan
          // terhadap total baris asli supaya UI pemanggil konsisten.
          onProgress(Math.min(done + (rows.length - eligible.length), rows.length), rows.length, title)
        },
      })
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Editor Craft gagal generate.'
      for (const { index } of eligible) {
        if (!savedIndexes.has(index)) failRow(index, reason)
      }
    }
    // Editor selesai tanpa hasil untuk sebagian baris (tanpa error):
    // baris itu gagal jujur, bukan hilang diam-diam.
    for (const { index } of eligible) {
      if (!savedIndexes.has(index) && !failedIndexes.has(index)) {
        failRow(index, 'Editor Craft tidak mengembalikan hasil untuk baris ini.')
      }
    }
  }

  onProgress(rows.length, rows.length, rows[rows.length - 1]?.title ?? '')
  return { files, failed, psdPending: false, warnings }
}

/**
 * Byte PSD satu desain untuk dibuka di editor Craft.
 * - psdKey ada dan blobnya ketemu → byte itu.
 * - Tidak ada (desain lama / blob di perangkat lain) → hasilkan PSD satu
 *   baris lewat jalur generate yang ada (generateType: proto untuk desain
 *   bawaan, Craft untuk master/custom) TANPA menyimpan ke store:
 *   onSave ditangkap di sini, ditunggu sampai psdStatus 'ready', lalu
 *   byte diambil dari psdKey hasil. Meta hasil generate yang terlanjur
 *   tertulis oleh jalur itu boleh tertinggal (blob yatim dibersihkan
 *   mekanisme cleanup yang ada); desain di store tidak diubah.
 * Gagal → lempar Error berpesan jelas untuk ditampilkan editor.
 */
export interface CraftPsdSource {
  bytes: ArrayBuffer
  /**
   * true = PSD sudah berisi data peserta (hasil generate/edit/proto);
   * editor TIDAK boleh menerapkan pratinjau peserta lagi di atasnya —
   * itu yang membuat token tampil kacau (biaya 100rbu jadi Rp100
   * raksasa, tema digambar ulang font fallback) pada 2026-12-17.
   * false = byte master mentah; editor mengisi token dari participant.
   */
  alreadyFilled: boolean
}

/**
 * Cache byte PSD editor per desain (percepatan Edit 2026-12-17 malam):
 * Edit ulang desain yang sama tidak membangun ulang PSD proto
 * (render kanvas + tulis PSD) / tidak fetch ulang blob psdKey.
 * Kunci memuat psdKey+editedAt+createdAt — simpan edit atau generate
 * ulang mengubah kunci, jadi byte basi tidak pernah terpakai.
 * Batas 4 entri (PSD 0,3–4,6 MB) agar memori HP lemah aman.
 * Pemanggil WAJIB menyalin byte sebelum transfer postMessage
 * (CraftDesignEditor sudah slice(0)) supaya cache tidak ter-detach.
 */
const designPsdCache = new Map<string, CraftPsdSource>()

/** Cache persisten byte PSD desain (IndexedDB): Edit sesudah aplikasi
 *  dibuka ulang tidak membangun ulang PSD proto. Kunci sama dengan
 *  cache memori (psdKey+editedAt+createdAt) — hasil edit/generate baru
 *  mengubah kunci. Maks 6 entri; gagal IDB = abaikan. */
const designPsdIdb = (): Promise<IDBDatabase> => new Promise((resolve, reject) => {
  if (typeof indexedDB === 'undefined') { reject(new Error('no idb')); return }
  const req = indexedDB.open('laksha-design-psd-cache', 1)
  req.onupgradeneeded = () => { req.result.createObjectStore('psd') }
  req.onsuccess = () => resolve(req.result)
  req.onerror = () => reject(req.error)
})
const designPsdIdbGet = async (key: string): Promise<CraftPsdSource | null> => {
  try {
    const db = await designPsdIdb()
    const rec = await new Promise<{ bytes: ArrayBuffer; alreadyFilled: boolean } | undefined>((resolve, reject) => {
      const req = db.transaction('psd', 'readonly').objectStore('psd').get(key)
      req.onsuccess = () => resolve(req.result as { bytes: ArrayBuffer; alreadyFilled: boolean } | undefined)
      req.onerror = () => reject(req.error)
    })
    if (rec?.bytes?.byteLength) return { bytes: rec.bytes, alreadyFilled: !!rec.alreadyFilled }
  } catch { /* cache hanya optimasi */ }
  return null
}
const designPsdIdbPut = (key: string, value: CraftPsdSource): void => {
  void (async () => {
    try {
      const db = await designPsdIdb()
      const store = db.transaction('psd', 'readwrite').objectStore('psd')
      store.put({ bytes: value.bytes.slice(0), alreadyFilled: value.alreadyFilled, ts: Date.now() }, key)
      const allReq = store.getAll()
      const keysReq = store.getAllKeys()
      allReq.onsuccess = () => {
        keysReq.onsuccess = () => {
          const rows = keysReq.result.map((k, i) => ({
            k: String(k), ts: (allReq.result[i] as { ts?: number } | undefined)?.ts ?? 0,
          })).sort((a, b) => b.ts - a.ts)
          rows.slice(6).forEach((r) => store.delete(r.k))
        }
      }
    } catch { /* abaikan */ }
  })()
}
export const designPsdCacheKey = (design: GeneratedDesign): string =>
  `${design.id}|${design.psdKey ?? ''}|${design.editedAt ?? ''}|${design.createdAt}`

export const getDesignPsdBytes = async (
  state: AppState,
  design: GeneratedDesign,
): Promise<CraftPsdSource> => {
  const cacheKey = designPsdCacheKey(design)
  const cached = designPsdCache.get(cacheKey)
  if (cached) {
    // Segarkan urutan LRU.
    designPsdCache.delete(cacheKey)
    designPsdCache.set(cacheKey, cached)
    return cached
  }
  const fromIdb = await designPsdIdbGet(cacheKey)
  if (fromIdb) {
    designPsdCache.set(cacheKey, fromIdb)
    return fromIdb
  }
  const result = await buildDesignPsdBytes(state, design)
  designPsdCache.set(cacheKey, result)
  designPsdIdbPut(cacheKey, result)
  while (designPsdCache.size > 4) {
    const oldest = designPsdCache.keys().next().value
    if (oldest === undefined) break
    designPsdCache.delete(oldest)
  }
  return result
}

/**
 * PSD desain yang sama tetapi dengan desain template LAIN (fitur
 * "Pilih desain" di editor, 2026-12-24): data peserta, varian foto,
 * dan posisi/zoom foto dipertahankan; hanya desainnya yang berganti.
 * Tanpa cache — kunci cache desain asal tidak boleh tertimpa varian.
 */
export const getDesignPsdBytesForVariant = async (
  state: AppState,
  design: GeneratedDesign,
  targetDesignId: string,
  photoFit?: PhotoFit | null,
): Promise<CraftPsdSource> => buildDesignPsdBytes(state, {
  ...design,
  psdKey: undefined,
  designId: targetDesignId,
  edit: {
    ...(design.edit ?? {}),
    designId: targetDesignId,
    ...(photoFit ? { photoFit } : {}),
    protoDoc: undefined,
    protoPosterDoc: undefined,
    protoAwardDoc: undefined,
    protoGridDoc: undefined,
    protoBannerDoc: undefined,
  },
})

const buildDesignPsdBytes = async (
  state: AppState,
  design: GeneratedDesign,
): Promise<CraftPsdSource> => {
  if (design.psdKey) {
    const url = await resolveArtwork(design.psdKey)
    if (url) {
      const bytes = await (await fetch(url)).arrayBuffer()
      if (bytes.byteLength) return { bytes, alreadyFilled: true }
    }
    // Blob PSD tidak ada di browser ini — coba arsip server di bawah.
  }

  // Arsip lintas device (2026-12-27): PSD lokal tidak ada tetapi
  // server punya PARTICIPANT_PSD terbaru foto ini (dibuat/diedit di
  // perangkat lain) — unduh dan buka ITU di editor, bukan generate
  // ulang yang menghilangkan hasil edit perangkat lain. Server tidak
  // punya / unduh gagal → jatuh ke generate ulang di bawah seperti
  // sebelumnya. Simpan edit mengarsipkan PSD+PNG baru lewat
  // saveDesign → antrean unggah yang sama (store).
  if (design.templateType === 'PARTICIPANT_FRAME' && design.registrationId) {
    const reg = state.registrations.find((r) => r.id === design.registrationId)
    if (reg) {
      try {
        const { fetchServerParticipantPsd } = await import('./generatedArchive')
        const serverBytes = await fetchServerParticipantPsd(reg, design)
        if (serverBytes?.byteLength) return { bytes: serverBytes, alreadyFilled: true }
      } catch { /* unduh PSD server gagal — generate ulang di bawah */ }
    }
  }

  const [{ effectiveTemplate, generateType, gridWinnerEntries }, designEdit, { resolveRegistrationPhotos }, { isGridType }, { isBannerType }] =
    await Promise.all([
      import('./assetGenerator'),
      import('./designEdit'),
      import('./gasPhoto'),
      import('./protoEngine/gridDesign'),
      import('./protoEngine/bannerDesign'),
    ])

  const event = getEvent(state.events, design.eventId)
  const template = effectiveTemplate(event, design.templateType)
  if (!template) {
    throw new Error('Template desain ini tidak tersedia — PSD tidak bisa dibuat untuk diedit.')
  }
  const edit = designEdit.resolveEditDefaults(state, design)
  // Foto di-resolve dulu (mode GAS: rawPhotoUrl kosong), sama seperti
  // saveEditedDesign: grid = semua pendaftaran pemenang grup, banner =
  // tanpa pendaftaran, selain itu pendaftaran pemilik desain.
  const reg = designEdit.registrationOfDesign(state, design)
  const isGrid = isGridType(design.templateType)
  const isBanner = isBannerType(design.templateType)
  const regsToResolve = isGrid
    ? gridWinnerEntries(state, design.eventId, design.templateType).entries.map((e) => e.reg)
    : isBanner ? [] : reg ? [reg] : []
  const resolvedRegs = await resolveRegistrationPhotos(regsToResolve)
  const resolvedById = new Map(resolvedRegs.map((r) => [r.id, r]))
  const resolvedState: AppState = {
    ...state,
    registrations: state.registrations.map((r) => resolvedById.get(r.id) ?? r),
  }
  const row = designEdit.buildEditRow(resolvedState, design, edit)
  if (!row) {
    throw new Error(
      'PSD desain ini belum ada dan baris aslinya tidak bisa dibangun lagi (pendaftaran/foto mungkin sudah dihapus) — desain tidak bisa diedit.',
    )
  }
  // Varian desain yang diedit menang atas desain aktif event (sama
  // seperti editor lama): tanpa ini PSD Pink dibuat dari master Maroon.
  const { designForTemplate, designById, designEngine } = await import('../assets/masterPsd')
  const templateForEdit: EventTemplate =
    edit.designId && edit.designId !== designForTemplate(template)?.id
      ? { ...template, layoutConfig: { ...template.layoutConfig, designId: edit.designId } }
      : template

  // Jalur cepat Edit langsung (2026-12-17): PSD untuk editor TIDAK perlu
  // generate penuh (PNG + simpan aset + audit + PSD latar belakang —
  // persiapan frame otomatis itu terukur >60 dtk di HP peserta yy).
  // - Frame peserta desain bawaan (proto): bangun PSD-nya langsung dari
  //   baris peserta (createProtoFrame + buildProtoPsd, PSD Txt2 yang sama
  //   persis dengan hasil generate), tanpa fase PNG/simpan.
  // - Desain master/custom: kirim byte master apa adanya; editor Craft
  //   mengisi token + foto peserta dari payload participant/tokenMap
  //   (jalur yang sama dengan generate Craft), jadi render perantara
  //   tidak diperlukan. photoFit kustom hasil edit lama tetap lewat
  //   jalur generate di bawah supaya geser/zoom tersimpan tidak hilang.
  const variantDesign = designById(design.templateType, edit.designId ?? design.designId, templateForEdit.layoutConfig)
    ?? designForTemplate(templateForEdit)
  if (design.templateType === 'PARTICIPANT_FRAME' && variantDesign && designEngine(variantDesign) === 'proto') {
    const [{ frameInputFromRow }, { createProtoFrame }, { buildProtoPsd }] = await Promise.all([
      import('./protoEngine/generateFrame'),
      import('./protoEngine/render'),
      import('./protoEngine/psdWriter'),
    ])
    const input = frameInputFromRow(templateForEdit, row, {
      edit,
      eventLabel: `Event Ke-${event?.eventNumber ?? templateForEdit.eventId}`,
      prizes: state.prizes.filter((p) => p.eventId === design.eventId),
      event: event ?? null,
    })
    const handle = await createProtoFrame(document.createElement('canvas'), input, { doc: edit.protoDoc })
    try {
      return { bytes: buildProtoPsd(handle), alreadyFilled: true }
    } finally {
      handle.dispose()
    }
  }
  // Semua jenis proto lain juga langsung (2026-12-17): poster pemenang,
  // e-sertifikat/stiker, banner/slide, grid 20 — PSD editor dibangun
  // dari barisnya tanpa generate penuh + tanpa menunggu PSD latar.
  if (variantDesign && designEngine(variantDesign) === 'proto'
    && design.templateType !== 'PARTICIPANT_FRAME') {
    const genOpts = {
      edit, event: event ?? null,
      prizes: state.prizes.filter((pr) => pr.eventId === design.eventId),
    }
    const layerFonts = templateForEdit.layoutConfig?.layerFonts
    const canvas = () => document.createElement('canvas')
    if (design.templateType === 'WINNER_SINGLE_FRAME') {
      const [{ posterInputFromRow }, { createProtoPoster }, { buildPosterPsd }] = await Promise.all([
        import('./protoEngine/generatePoster'), import('./protoEngine/render'), import('./protoEngine/psdWriter'),
      ])
      const handle = await createProtoPoster(canvas(),
        { ...posterInputFromRow(row, genOpts), layerFonts }, { doc: edit.protoPosterDoc })
      try { return { bytes: buildPosterPsd(handle), alreadyFilled: true } } finally { handle.dispose() }
    }
    const { isAwardType } = await import('./protoEngine/awardDesign')
    if (isAwardType(design.templateType)) {
      const [{ awardInputFromRow }, { createProtoAward }, { buildAwardPsd }] = await Promise.all([
        import('./protoEngine/generateAward'), import('./protoEngine/render'), import('./protoEngine/psdWriter'),
      ])
      const handle = await createProtoAward(canvas(), design.templateType,
        { ...awardInputFromRow(design.templateType, row, genOpts, templateForEdit), layerFonts },
        { doc: edit.protoAwardDoc })
      try { return { bytes: buildAwardPsd(handle), alreadyFilled: true } } finally { handle.dispose() }
    }
    if (isBanner) {
      const [{ bannerInputFromRow }, { createProtoBanner }, { buildBannerPsd }] = await Promise.all([
        import('./protoEngine/generateBanner'), import('./protoEngine/render'), import('./protoEngine/psdWriter'),
      ])
      const type = design.templateType as Parameters<typeof bannerInputFromRow>[0]
      const handle = await createProtoBanner(canvas(), type,
        { ...bannerInputFromRow(type, row, genOpts, templateForEdit), layerFonts },
        { doc: edit.protoBannerDoc })
      try { return { bytes: buildBannerPsd(handle), alreadyFilled: true } } finally { handle.dispose() }
    }
    if (isGrid) {
      const [{ gridInputFromRow }, { createProtoGrid }, { buildGridPsd }] = await Promise.all([
        import('./protoEngine/generateGrid'), import('./protoEngine/render'), import('./protoEngine/psdWriter'),
      ])
      const type = design.templateType as Parameters<typeof gridInputFromRow>[0]
      const { handle } = await createProtoGrid(canvas(), type,
        { ...gridInputFromRow(type, row, genOpts, templateForEdit), layerFonts },
        { doc: edit.protoGridDoc })
      try { return { bytes: buildGridPsd(handle), alreadyFilled: true } } finally { handle.dispose() }
    }
  }
  const fit = edit.photoFit
  const fitIsDefault = !fit || ((fit.dx ?? 0) === 0 && (fit.dy ?? 0) === 0 && (fit.zoom ?? 1) === 1
    && (fit.scaleX ?? 1) === 1 && (fit.scaleY ?? 1) === 1 && (fit.rot ?? 0) === 0
    && !fit.flipX && !fit.flipY)
  if (variantDesign && designEngine(variantDesign) !== 'proto' && fitIsDefault && !isGrid && !isBanner) {
    const { loadRenderSetup } = await import('./assetGenerator')
    const setup = await loadRenderSetup(templateForEdit)
    return { bytes: setup.masterBytes.slice(0), alreadyFilled: false }
  }

  const captured = await new Promise<GeneratedDesign>((resolve, reject) => {
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      reject(new Error('PSD desain ini terlalu lama dibuat — coba lagi.'))
    }, CRAFT_IDLE_TIMEOUT_MS)
    const settle = (fn: () => void) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      fn()
    }
    void (async () => {
      try {
        const { files, failed } = await generateType(
          templateForEdit, [row],
          (generated) => {
            if (generated.psdStatus === 'ready' && generated.psdKey) {
              settle(() => resolve(generated))
            } else if (generated.psdStatus === 'failed') {
              settle(() => reject(new Error('PSD desain ini gagal dibuat — coba generate ulang desainnya dulu.')))
            }
            // psdStatus 'pending' (jalur proto): tunggu onSave berikutnya.
          },
          () => {},
          {
            actor: state.currentUser?.name ?? state.currentUser?.email ?? 'staf',
            edit,
            event: event ?? null,
            prizes: state.prizes.filter((p) => p.eventId === design.eventId),
          },
        )
        if (!files.length) {
          settle(() => reject(new Error(failed[0] ?? 'PSD desain ini gagal dibuat.')))
        }
      } catch (err) {
        settle(() => reject(err instanceof Error ? err : new Error('PSD desain ini gagal dibuat.')))
      }
    })()
  })

  if (!captured.psdKey) throw new Error('PSD desain ini gagal dibuat (tidak ada berkas PSD).')
  const url = await resolveArtwork(captured.psdKey)
  if (!url) throw new Error('PSD desain ini sudah dibuat tetapi berkasnya tidak ditemukan di browser ini.')
  const bytes = await (await fetch(url)).arrayBuffer()
  if (!bytes.byteLength) throw new Error('PSD desain ini kosong — coba generate ulang desainnya dulu.')
  return { bytes, alreadyFilled: true }
}

export interface SaveCraftEditedDesignDeps {
  /** store.saveGeneratedDesign — mengganti desain lama (varian sama). */
  saveDesign: (design: GeneratedDesign) => void
  /** Nama/email pelaku untuk jejak audit. */
  actor: string
  /** Posisi foto di bingkai dari mode Atur Foto editor (bila diatur). */
  photoFit?: { dx: number; dy: number; zoom: number; scaleX?: number; scaleY?: number; rot?: number; flipX?: boolean; flipY?: boolean }
  /** Desain tujuan "Pilih desain" — hasil simpan dicatat sebagai desain ini. */
  designId?: string
  designLabel?: string
  /** Penyesuaian edit hasil rencana ganti desain (foto/posisi tetap). */
  edit?: DesignEdit
}

/**
 * Simpan hasil edit editor Craft: PNG+PSD dari editor disimpan sebagai
 * artwork baru, meta png+psd ditulis (edit lama dipertahankan supaya
 * penyesuaian tersimpan tidak hilang), desain diganti lewat saveDesign
 * dengan pngKey/psdKey baru + psdStatus 'ready' + generatedBy actor,
 * dan jejak EDIT_DESAIN dicatat. Mengembalikan ok/message seperti
 * saveEditedDesign lama.
 */
export const saveCraftEditedDesign = async (
  state: AppState,
  design: GeneratedDesign,
  pngBlob: Blob,
  psdBytes: ArrayBuffer,
  deps: SaveCraftEditedDesignDeps,
): Promise<{ ok: boolean; message: string }> => {
  void state // State tidak dibutuhkan hari ini; dipertahankan di tanda tangan untuk paritas saveEditedDesign.
  try {
    if (!pngBlob?.size) return { ok: false, message: 'Hasil edit kosong (PNG tidak diterima) — desain tidak berubah.' }
    if (!psdBytes?.byteLength) return { ok: false, message: 'Hasil edit kosong (PSD tidak diterima) — desain tidak berubah.' }
    let pngDataUrl = await blobToDataUrl(pngBlob)
    let finalPngBlob = pngBlob
    if (design.templateType.startsWith('TROPHY_STICKER')) {
      pngDataUrl = withDpi(pngDataUrl, 300)
      const dpiBytes = Uint8Array.from(
        atob(pngDataUrl.split(',')[1] ?? ''),
        (ch) => ch.charCodeAt(0),
      )
      finalPngBlob = new Blob([dpiBytes], { type: 'image/png' })
    }
    const psdDataUrl = bytesToDataUrl(psdBytes, 'image/vnd.adobe.photoshop')
    const pngKey = await saveArtwork(finalPngBlob, pngDataUrl)
    const psdKey = await saveArtwork(
      new Blob([psdBytes], { type: 'image/vnd.adobe.photoshop' }),
      psdDataUrl,
    )
    const editedAt = new Date().toISOString()
    const edit = deps.photoFit
      ? { ...(deps.edit ?? design.edit ?? {}), photoFit: deps.photoFit }
      : (deps.edit ?? design.edit)
    const metaBase = {
      eventId: design.eventId, registrationId: design.registrationId,
      templateType: design.templateType, variant: design.variant, title: design.title,
      createdAt: design.createdAt,
      designId: deps.designId ?? design.designId, designLabel: deps.designLabel ?? design.designLabel,
      ...(edit ? { edit } : {}),
    }
    saveGeneratedDesignMeta({ key: pngKey, kind: 'png', ...metaBase })
    saveGeneratedDesignMeta({ key: psdKey, kind: 'psd', ...metaBase })
    deps.saveDesign({
      ...design,
      ...(deps.designId ? { designId: deps.designId } : {}),
      ...(deps.designLabel ? { designLabel: deps.designLabel } : {}),
      pngKey,
      psdKey,
      psdStatus: 'ready',
      generatedBy: deps.actor,
      editedAt,
      ...(edit ? { edit } : {}),
    })
    recordAssetEvent({
      actor: deps.actor, action: 'EDIT_DESAIN', templateType: design.templateType,
      registrationId: design.registrationId, title: design.title, result: 'sukses',
      detail: `Edit disimpan lewat editor Craft (varian ${design.variant ?? '-'}).`,
    })
    return { ok: true, message: 'Hasil edit tersimpan.' }
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Gagal menyimpan hasil edit.',
    }
  }
}
