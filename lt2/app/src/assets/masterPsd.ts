/**
 * Registry desain template Laksha Tuah.
 *
 * Sejak 2026-12-20 set 15 template RESMI adalah satu-satunya desain
 * bawaan/default di webapp + APK (keputusan user: "semua template
 * resmi jadi default dan satu-satunya, desain lama dibuang"). Desain
 * bawaan dibangun mesin prototipe dari kode + artwork raster di
 * public/templates/resmi/ — TIDAK ada lagi master PSD bawaan
 * (public/templates/master-*.psd dan artwork proto lama sudah
 * dihapus dari repo).
 *
 * Fitur Owner upload PSD sendiri TETAP: desain hasil upload
 * (layoutConfig.customDesigns) adalah opsi tambahan per kategori,
 * di-generate editor Craft dari master PSD + pemetaan layer-nya.
 * File master upload di-commit ke situs (public/templates/<file>)
 * lewat backend, jadi perangkat lain bisa generate dari berkas itu.
 *
 * Kompatibilitas data lama: layoutConfig.designId lama Frame Peserta
 * 'maroon'/'pink' tetap resolve ke desain resmi (tidak gagal, tidak
 * menampilkan desain lama); id desain bawaan tipe lain dipertahankan.
 */

import type { CustomDesign, TemplateType } from '../types'

/**
 * Pemetaan token dinamis -> nama layer PSD yang sama dengan token.
 * Dipakai desain HASIL UPLOAD: saat template tidak punya pemetaan
 * tersimpan (mis. setelah hidrasi GAS), token dipetakan ke layer
 * master upload yang namanya sama dengan tokennya.
 */
export const MASTER_PSD_DEFAULT_LAYERS: Record<string, string> = {
  foto: "foto",
  nama_anak: "nama_anak",
  nomor_peserta: "nomor_peserta",
  kategori: "kategori",
  predikat_juara: "predikat_juara",
  tema_event: "tema_event",
  tagline: "tagline",
  usia: "usia",
  domisili: "domisili",
  ig: "ig",
  biaya_daftar: "biaya_daftar",
};

// Base URL Vite dibaca LAZILY di dalam fungsi (bukan scope modul): di bundle
// CJS Node (test), `import.meta.env` tidak ada sehingga akses langsung di
// scope modul melempar saat load. Pola sama seperti `readEnv` di lib/gas.ts.
function baseUrl(): string {
  try {
    const env = (import.meta as unknown as { env?: { BASE_URL?: unknown } }).env
    if (env && typeof env.BASE_URL === 'string' && env.BASE_URL) return env.BASE_URL
  } catch {
    // Bukan lingkungan Vite — pakai root.
  }
  return '/'
}

/**
 * Satu desain di dalam satu kategori template. Kategori template
 * TETAP 15; tiap kategori punya tepat SATU desain bawaan resmi +
 * desain hasil upload Owner bila ada.
 */
export interface TemplateDesign {
  /** Id stabil (dipakai layoutConfig.designId + hiddenDesigns). */
  id: string
  /** Nama bawaan (bisa di-override per event lewat layoutConfig.designLabels). */
  name: string
  /**
   * Berkas master PSD di public/templates/ — HANYA untuk desain hasil
   * upload. Desain bawaan resmi tidak punya berkas master (''), karena
   * dibangun mesin prototipe dari kode + artwork templates/resmi/.
   */
  file: string
  /** true bila desain hasil upload master PSD (layoutConfig.customDesigns),
   *  bukan desain bawaan resmi dari registry. */
  custom?: boolean
  /** Mesin yang memakai desain ini saat generate: 'proto' = mesin
   *  prototipe (desain bawaan resmi), 'master' = editor Craft +
   *  master PSD upload. */
  engine?: 'proto' | 'master'
  /** Mapping layer master → token untuk desain kustom (dari layoutConfig
   *  customDesigns.mapping). Kosong = defaultMappingForLayers saat generate. */
  mapping?: Record<string, string>
  /** Token teks mati (saklar Template Designer) — lihat CustomDesign. */
  disabledTokens?: string[]
  /** Versi isi master (hash) — URL ?v= anti cache lama. */
  masterVersion?: string
}

/** Token teks yang punya saklar hidup/mati di Template Designer.
 *  `craftKey` = kunci token editor Craft (tokenMap bridge). */
export const TOKEN_TOGGLES: { token: string; label: string; craftKey: string }[] = [
  { token: 'tema_event', label: 'Tema Event', craftKey: 'tema' },
  { token: 'tagline', label: 'Tagline', craftKey: 'tagline' },
  { token: 'biaya_daftar', label: 'Biaya Daftar', craftKey: 'biaya' },
  { token: 'nomor_peserta', label: 'Nomor Peserta', craftKey: 'nomor' },
  { token: 'nama_anak', label: 'Nama Anak', craftKey: 'nama' },
  { token: 'usia', label: 'Usia', craftKey: 'usia' },
  { token: 'domisili', label: 'Domisili', craftKey: 'domisili' },
  { token: 'ig', label: 'Instagram', craftKey: 'ig' },
]

/** Token mati efektif sebuah desain: daftar tersimpan Owner menang;
 *  belum pernah diatur → semua hidup, KECUALI frame hijau Candid yang
 *  biaya_daftar-nya mati secara default (biaya tetap "20rbu" contoh
 *  master, keputusan user 2026-12-24). */
export const disabledTokensForDesign = (
  design?: { name?: string; file?: string; disabledTokens?: string[] } | null,
): string[] => {
  if (!design) return []
  if (design.disabledTokens) return design.disabledTokens
  const hay = `${design.name ?? ''} ${design.file ?? ''}`.toLowerCase()
  return hay.includes('hijau') ? ['biaya_daftar'] : []
}

/** Desain kustom (hasil upload) sebuah kategori sebagai TemplateDesign.
 *  Diurutkan setelah desain bawaan resmi — picker menampilkan resmi dulu. */
export const customDesignsForType = (layoutConfig?: { customDesigns?: CustomDesign[] }): TemplateDesign[] =>
  (layoutConfig?.customDesigns ?? []).map((c) => ({
    id: c.id, name: c.name, file: c.file, custom: true, engine: 'master' as const, mapping: c.mapping, disabledTokens: c.disabledTokens, masterVersion: c.masterVersion,
  }))

/** true bila desain hasil upload master PSD (bukan bawaan resmi). */
export const isCustomDesign = (design?: TemplateDesign): boolean => !!design?.custom

/** Mesin yang harus dipakai desain ini saat generate: desain bawaan
 *  SELALU mesin prototipe (set resmi); desain hasil upload selalu
 *  jalur master (editor Craft + master PSD Owner). */
export const designEngine = (design: TemplateDesign): 'proto' | 'master' =>
  design.custom ? 'master' : 'proto'

/** Slug id desain kustom dari nama tampilan: `custom-<slug>`. Aturan yang
 *  sama dipakai backend `uploadMaster` — bila diubah, ubah di sana juga. */
export const customDesignIdFromName = (name: string): string => {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'desain'
  return `custom-${slug}`
}

/**
 * Desain BAWAN yang memakai nama file master ini (bila ada) — pra-cek
 * upload. Desain bawaan resmi tidak punya berkas master lagi dan file
 * master lama sudah dihapus dari repo, jadi upload dengan nama file
 * lama (mis. master-frame-peserta-pink.psd) kini BOLEH: fungsi ini
 * selalu undefined selama registry bawaan tidak membawa file.
 */
export const bundledDesignByFile = (fileName: string): { type: TemplateType; design: TemplateDesign } | undefined => {
  const norm = fileName.toLowerCase()
  if (!norm) return undefined
  for (const [type, designs] of Object.entries(TEMPLATE_DESIGNS) as [TemplateType, TemplateDesign[]][]) {
    const design = designs.find((d) => d.file && d.file.toLowerCase() === norm)
    if (design) return { type, design }
  }
  return undefined
}

/**
 * Daftar desain bawaan per kategori — TEPAT SATU desain resmi proto
 * per tipe (set 15 resmi 2026-12-20). Frame Peserta id 'resmi';
 * tipe lain mempertahankan id lamanya supaya layoutConfig.designId
 * tersimpan tetap resolve tanpa migrasi data.
 */
export const TEMPLATE_DESIGNS: Record<TemplateType, TemplateDesign[]> = {
  PARTICIPANT_FRAME: [{ id: 'resmi', name: 'Resmi', file: '', engine: 'proto' }],
  WINNER_SINGLE_FRAME: [{ id: 'pemenang', name: 'Resmi', file: '', engine: 'proto' }],
  GRID_20_GOLDEN_TICKET: [{ id: 'golden-ticket', name: 'Resmi', file: '', engine: 'proto' }],
  GRID_20_VOUCHER: [{ id: 'voucher', name: 'Resmi', file: '', engine: 'proto' }],
  E_CERTIFICATE: [{ id: 'sertifikat', name: 'Resmi', file: '', engine: 'proto' }],
  TROPHY_STICKER_1_LEG: [{ id: 'piala-1-kaki', name: 'Resmi', file: '', engine: 'proto' }],
  TROPHY_STICKER_2_LEGS: [{ id: 'piala-2-kaki', name: 'Resmi', file: '', engine: 'proto' }],
  TROPHY_STICKER_4_LEGS: [{ id: 'piala-4-kaki', name: 'Resmi', file: '', engine: 'proto' }],
  TEASER_OPENING: [{ id: 'teaser', name: 'Resmi', file: '', engine: 'proto' }],
  MAIN_BANNER: [{ id: 'banner', name: 'Resmi', file: '', engine: 'proto' }],
  TERMS_SLIDE: [{ id: 'syarat', name: 'Resmi', file: '', engine: 'proto' }],
  CRITERIA_SLIDE: [{ id: 'kriteria', name: 'Resmi', file: '', engine: 'proto' }],
  ANTI_ZONK_POSTER: [{ id: 'anti-zonk', name: 'Resmi', file: '', engine: 'proto' }],
  GIVEAWAY_POSTER: [{ id: 'giveaway', name: 'Resmi', file: '', engine: 'proto' }],
  CLOSE_BANNER: [{ id: 'penutup', name: 'Resmi', file: '', engine: 'proto' }],
}

/** Id desain bawaan lama yang kini memetakan ke desain resmi kategorinya
 *  (data tersimpan lama tidak boleh gagal / menampilkan desain lama). */
const LEGACY_DESIGN_IDS: Partial<Record<TemplateType, string[]>> = {
  PARTICIPANT_FRAME: ['maroon', 'pink'],
}

/** true bila id ini desain bawaan resmi kategori itu (termasuk id lama). */
export const isBuiltinDesignId = (type: TemplateType, id?: string): boolean =>
  !!id && (TEMPLATE_DESIGNS[type]?.some((d) => d.id === id) || (LEGACY_DESIGN_IDS[type] ?? []).includes(id))

/** Semua desain sebuah kategori (termasuk yang disembunyikan): desain
 *  bawaan resmi + desain hasil upload dari layoutConfig.customDesigns. */
export const designsForType = (type: TemplateType, layoutConfig?: { customDesigns?: CustomDesign[] }): TemplateDesign[] => [
  ...(TEMPLATE_DESIGNS[type] ?? []),
  ...customDesignsForType(layoutConfig),
]

/** Desain default sebuah kategori: desain bawaan resmi. */
export const defaultDesignForType = (type: TemplateType, layoutConfig?: { customDesigns?: CustomDesign[] }): TemplateDesign | undefined => designsForType(type, layoutConfig)[0]

/** Desain berdasarkan id (undefined bila id tidak dikenal di kategori
 *  itu). Id lama Frame Peserta 'maroon'/'pink' resolve ke resmi. */
export const designById = (type: TemplateType, id?: string, layoutConfig?: { customDesigns?: CustomDesign[] }): TemplateDesign | undefined => {
  if (!id) return undefined
  const found = designsForType(type, layoutConfig).find((d) => d.id === id)
  if (found) return found
  if ((LEGACY_DESIGN_IDS[type] ?? []).includes(id)) return defaultDesignForType(type, layoutConfig)
  return undefined
}

/**
 * Desain yang TERLIHAT di pemilih desain (di luar hiddenDesigns).
 * Desain bawaan resmi TIDAK PERNAH tersembunyi: hiddenDesigns lama
 * yang memuat id resmi/id lama diabaikan supaya selalu ada desain
 * resmi yang bisa dipilih + digenerate.
 */
export const visibleDesignsForType = (type: TemplateType, layoutConfig?: { hiddenDesigns?: string[]; customDesigns?: CustomDesign[] }): TemplateDesign[] => {
  const hidden = new Set(layoutConfig?.hiddenDesigns ?? [])
  return designsForType(type, layoutConfig).filter((d) => !d.custom || !hidden.has(d.id))
}

/** Nama tampilan desain — override rename Kelola Desain menang atas nama
 *  bawaan. Rename lama Frame Peserta (kunci maroon/pink) tetap terbaca
 *  untuk desain resmi bila belum ada rename baru. */
export const designLabelFor = (design: TemplateDesign, layoutConfig?: { designLabels?: Record<string, string> }): string => {
  const labels = layoutConfig?.designLabels ?? {}
  return labels[design.id]?.trim()
    || (design.id === 'resmi' ? (labels.maroon?.trim() || labels.pink?.trim()) : undefined)
    || design.name
}

/**
 * Desain AKTIF sebuah baris template: layoutConfig.designId bila desain
 * itu masih ada DAN masih terlihat (id lama maroon/pink → resmi); bila
 * tidak (belum dipilih / id tidak dikenal / custom disembunyikan),
 * fallback ke desain bawaan resmi — generate TIDAK PERNAH gagal karena
 * desain aktif hilang, dan tidak pernah jatuh ke desain lama.
 */
export const designForTemplate = (template: { templateType: TemplateType; layoutConfig?: { designId?: string; hiddenDesigns?: string[]; customDesigns?: CustomDesign[] } }): TemplateDesign | undefined => {
  const visible = visibleDesignsForType(template.templateType, template.layoutConfig)
  const wanted = designById(template.templateType, template.layoutConfig?.designId, template.layoutConfig)
  if (wanted && visible.some((d) => d.id === wanted.id)) return wanted
  return visible[0] ?? defaultDesignForType(template.templateType, template.layoutConfig)
}

/** Label desain untuk badge hasil generate — tampil hanya bila bukan
 *  desain resmi tanpa rename (hasil resmi biasa tidak perlu label
 *  tambahan; hasil lama berlabel Maroon/Pink juga tidak). */
export const designBadgeLabel = (type: TemplateType, designId?: string, designLabel?: string): string | undefined => {
  if (!designLabel) return undefined
  const def = defaultDesignForType(type)
  const isDefault = designId === def?.id || (LEGACY_DESIGN_IDS[type] ?? []).includes(designId ?? '')
  if (isDefault && (designLabel === def?.name || designLabel === 'Maroon' || designLabel === 'Pink')) return undefined
  return designLabel
}

/** Nama tampilan desain aktif sebuah baris template (dengan override rename). */
export const designLabelForTemplate = (template: { templateType: TemplateType; layoutConfig?: { designId?: string; designLabels?: Record<string, string>; hiddenDesigns?: string[]; customDesigns?: CustomDesign[] } }): string | undefined => {
  const design = designForTemplate(template)
  return design ? designLabelFor(design, template.layoutConfig) : undefined
}

/**
 * Prefix kunci aset untuk master PSD yang berkasnya ada di situs
 * (desain hasil upload yang sudah ter-deploy): stabil lintas browser
 * (bukan kunci acak dari saveArtwork), sehingga resolveArtwork yang
 * gagal bisa jatuh ke fetch berkas dari situs. Kunci lama 'bundled:'
 * dari masa master bawaan tetap dikenali bentuknya; berkasnya hanya
 * ada bila itu file upload Owner yang masih di situs.
 */
export const BUNDLED_ASSET_KEY_PREFIX = 'bundled:'

/** Kunci aset situs dari nama berkas master upload. */
export const bundledAssetKeyForFile = (fileName: string): string =>
  `${BUNDLED_ASSET_KEY_PREFIX}${fileName}`

export const isBundledAssetKey = (key?: string): key is string =>
  !!key && key.startsWith(BUNDLED_ASSET_KEY_PREFIX)

/** Nama file master dari kunci aset situsnya (undefined bila bukan kunci itu). */
export const bundledFileFromKey = (key?: string): string | undefined =>
  isBundledAssetKey(key) ? key.slice(BUNDLED_ASSET_KEY_PREFIX.length) : undefined

/** URL berkas master upload di situs (public/templates/<file>). */
export const siteMasterUrl = (fileName: string, masterVersion?: string): string =>
  `${baseUrl()}templates/${fileName}${masterVersion ? `?v=${encodeURIComponent(masterVersion)}` : ''}`

/** Kunci cache byte master: file sama isi baru = kunci beda. */
export const masterBytesCacheKey = (masterKey: string, masterVersion?: string): string =>
  masterVersion ? `${masterKey}@${masterVersion}` : masterKey

/** Versi isi dari byte PSD (SHA-256, 16 hex pertama). */
export const masterVersionOfBytes = async (bytes: ArrayBuffer): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16)
}

/** Unduh byte master PSD (hasil upload Owner) dari situs itu sendiri. */
export function loadSiteMasterBytes(fileName: string, masterVersion?: string): Promise<ArrayBuffer> {
  return fetch(siteMasterUrl(fileName, masterVersion), masterVersion ? undefined : { cache: 'no-cache' }).then((res) => {
    if (!res.ok) throw new Error(`Master ${fileName} tidak dapat dimuat dari situs (${res.status}).`);
    return res.arrayBuffer();
  });
}

/**
 * Pemetaan token default dari nama-nama layer master upload yang
 * terbaca: 9 token dinamis bila layer-nya ada, plus slot foto grid
 * (foto_1..foto_N) apa adanya. Dipakai saat template custom tidak
 * punya pemetaan tersimpan (mis. setelah hidrasi GAS) — hanya layer
 * yang benar-benar ada di master yang dipetakan, supaya token tanpa
 * layer tidak menggagalkan baris generate.
 */
export const defaultMappingForLayers = (layerNames: string[]): Record<string, string> => {
  const mapping: Record<string, string> = {}
  for (const [token, layer] of Object.entries(MASTER_PSD_DEFAULT_LAYERS)) {
    if (layerNames.includes(layer)) mapping[token] = layer
  }
  for (const name of layerNames) {
    if (/^foto_\d+$/i.test(name)) mapping[name] = name
  }
  return mapping
}
