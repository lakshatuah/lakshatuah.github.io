import type { AppState, ContestEvent, DesignEdit, EventTemplate, GeneratedDesign, PhotoFit, Prize, Registration, TemplateType, TextKey, Winner } from '../types'
import { resolveArtwork } from './assetStore'
import { recordAssetEvent } from './assetAudit'
import { downloadZip } from './canvasEngine'
import { loadMasterPsd, photoBoxOf, readPsdLayers, renderPsdPngFromParsedDetailed, type PsdRenderDetail } from './psdEngine'
import { generateCraftRows } from './craftEngine'
import { generateFrameRows } from './protoEngine/generateFrame'
import { generatePosterRows } from './protoEngine/generatePoster'
import { generateAwardRows } from './protoEngine/generateAward'
import { isAwardType } from './protoEngine/awardDesign'
import { generateGridRows } from './protoEngine/generateGrid'
import { isGridType } from './protoEngine/gridDesign'
import { generateBannerRows } from './protoEngine/generateBanner'
import { isBannerType } from './protoEngine/bannerDesign'
import type { AwardArtworkLoader, BannerArtworkLoader, GridArtworkLoader, PosterArtworkLoader } from './protoEngine/render'
import { bundledAssetKeyForFile, defaultMappingForLayers, designEngine, designForTemplate, designLabelFor, disabledTokensForDesign, isBundledAssetKey, loadSiteMasterBytes, masterBytesCacheKey } from '../assets/masterPsd'
import { defaultLayout, dims } from '../data/seed'
import { FRAME_FEE_LABEL, getEvent, isApprovedStatus, padNumber } from './utils'
import { frameCategoryTextOf, hasManualAge, isManualCategory, manualAgeTextOf, participantLabelOf } from './limaFitur'

/**
 * true bila template bisa dipakai generate. Desain bawaan resmi
 * (mesin prototipe, artwork templates/resmi/) SELALU bisa — tanpa
 * master PSD dan tanpa record photopea. Desain hasil upload bisa
 * bila master-nya ada (file di situs / assetKey lokal). Nama fungsi
 * dipertahankan dari masa gerbang master bawaan.
 */
export const templateHasMaster = (template: EventTemplate | undefined): boolean => {
  if (!template) return false
  const design = designForTemplate(template)
  if (!design || designEngine(design) === 'proto') return true
  return !!design.file || !!template.photopea?.assetKey
}

/**
 * Template efektif untuk satu jenis: baris tersimpan bila ada; bila
 * event belum punya baris untuk jenis itu, kembalikan baris sintetis
 * desain bawaan RESMI — supaya event lama (dibuat sebelum jenis itu
 * didaftarkan) tetap bisa generate/download tanpa Owner harus
 * memasang + menyimpan dulu di Template Designer. Baris sintetis
 * memakai desain resmi kategorinya; desain aktif (termasuk upload)
 * hanya ada di baris tersimpan yang dipilih Owner di Designer.
 * Baris sintetis hanya di memori (tidak ditulis ke server).
 */
export const effectiveTemplate = (event: ContestEvent | undefined, type: TemplateType): EventTemplate | undefined => {
  const stored = event?.templates.find((t) => t.templateType === type)
  if (stored) return stored
  if (!event) return undefined
  const [canvasWidth, canvasHeight] = dims[type]
  return {
    id: `resmi-${type}`,
    eventId: event.id,
    templateType: type,
    canvasWidth,
    canvasHeight,
    layoutConfig: defaultLayout(type),
    updatedAt: new Date().toISOString(),
  }
}

export interface AssetRow {
  key: string
  registrationId?: string
  variant?: string
  title: string
  /** Nilai teks per token (termasuk 'usia'/'domisili' untuk layer PSD — A9). */
  values: Record<string, string>
  photos: string[]
  /** Penyesuaian live-edit foto (geser + zoom) — dipakai semua slot foto baris ini. */
  photoFit?: PhotoFit
}

/** Baris yang dilewati saat membangun daftar (A7): judul + alasan jelas. */
export interface SkippedRow {
  title: string
  reason: string
}

export interface BuildRowsResult {
  rows: AssetRow[]
  skipped: SkippedRow[]
}

export const TEMPLATE_LABELS: Record<TemplateType, string> = {
  PARTICIPANT_FRAME: 'Frame Peserta',
  WINNER_SINGLE_FRAME: 'Poster Pemenang',
  GRID_20_GOLDEN_TICKET: 'Grid 20 Golden Ticket',
  GRID_20_VOUCHER: 'Grid 20 Voucher',
  E_CERTIFICATE: 'E-Sertifikat',
  TROPHY_STICKER_1_LEG: 'Stiker Piala 1 Kaki',
  TROPHY_STICKER_2_LEGS: 'Stiker Piala 2 Kaki',
  TROPHY_STICKER_4_LEGS: 'Stiker Piala 4 Kaki',
  TEASER_OPENING: 'Teaser Opening',
  MAIN_BANNER: 'Banner Utama',
  TERMS_SLIDE: 'Slide Syarat',
  CRITERIA_SLIDE: 'Slide Kriteria',
  ANTI_ZONK_POSTER: 'Poster Anti Zonk',
  GIVEAWAY_POSTER: 'Poster Giveaway',
  CLOSE_BANNER: 'Banner Penutup',
}

/**
 * Data lama bisa menyimpan info ikut di childFullName multi-baris
 * ("Nama\nUsia: 4 Bulan\nDomisili: …\nIG: …" — Alyssa 2026-12-27).
 * Token nama HANYA baris pertama; baris info menjadi cadangan token
 * usia/domisili/ig. Tanpa ini seluruh blok info tergambar di layer
 * nama_anak (font besar) menimpa baris usia/domisili dan domisili
 * tampil dua kali. Murni, diuji.
 */
export interface ChildNameInfo {
  nama: string
  usia: string
  domisili: string
  ig: string
}
export const parseChildNameInfo = (childFullName: string): ChildNameInfo => {
  const lines = String(childFullName ?? '').split(/\r\n|\r|\n/)
    .map((l) => l.trim()).filter(Boolean)
  const info: ChildNameInfo = { nama: lines[0] ?? '', usia: '', domisili: '', ig: '' }
  for (const line of lines.slice(1)) {
    const m = /^(usia|domisili|ig|instagram)\s*:\s*(.+)$/i.exec(line)
    if (!m) continue
    const key = m[1].toLowerCase()
    if (key === 'usia' && !info.usia) info.usia = m[2].trim()
    else if (key === 'domisili' && !info.domisili) info.domisili = m[2].trim()
    else if ((key === 'ig' || key === 'instagram') && !info.ig) info.ig = m[2].trim()
  }
  return info
}

export const valuesOf = (reg: Registration, state: AppState, title: string): Record<string, string> => {
  // Biaya frame TETAP 20rbu semua paket (keputusan user 2026-12-26);
  // Golden FREE. Harga paket/promo tidak ikut tertulis di frame.
  const nameInfo = parseChildNameInfo(reg.childFullName)
  const domicile = reg.domicile || nameInfo.domisili
  const igHandle = (reg.instagramHandle || nameInfo.ig).replace(/^@+/, '')
  return {
    nama_anak: nameInfo.nama,
    // Golden: token nomor = FREE (tanpa nomor). Kategori manual lama/
    // staf: token kategori = "Kategori: X" (frame tidak menampilkan
    // usia kosong). Usia manual: kategori kode biasa, usia "Usia: …".
    nomor_peserta: participantLabelOf(reg) || `#${padNumber(reg.participantNumber ?? 0)}`,
    kategori: isManualCategory(reg) ? frameCategoryTextOf(reg) : reg.category,
    kategori_kode: reg.category,
    predikat_juara: title,
    tema_event: getEvent(state.events, reg.eventId)?.theme ?? '',
    // A9: layer PSD 'usia'/'domisili' membawa data contoh anak asli bila
    // tidak terpetakan — isi dari data pendaftar agar tidak bocor.
    // Format mengikuti teks contoh master ("Usia : 5,5 th",
    // "Domisili : Jember, Jawa Timur", "20rbu").
    // Usia dari baris info nama menang atas teks kategori manual:
    // peserta data lama (Alyssa) memang punya usia tertulis.
    usia: hasManualAge(reg) ? manualAgeTextOf(reg) : reg.ageDisplay ? `Usia : ${reg.ageDisplay}` : nameInfo.usia ? `Usia : ${nameInfo.usia}` : isManualCategory(reg) ? frameCategoryTextOf(reg) : '',
    domisili: domicile ? `Domisili : ${domicile}` : '',
    // Token ig hanya tampil di master yang punya layer ig/instagram;
    // master hijau Candid tidak punya layer itu (kotak DATA PESERTA =
    // nama/usia/domisili), jadi IG tidak memaksa masuk frame.
    ig: igHandle ? `IG: ${igHandle}` : '',
    biaya_daftar: FRAME_FEE_LABEL,
  }
}

const perPhoto = (reg: Registration, state: AppState, title: string, prefix: string): AssetRow[] =>
  reg.photos.map((photo, index) => ({
    key: `${prefix}-${index + 1}`,
    registrationId: reg.id,
    variant: `${prefix}-foto-${index + 1}`,
    title: `${title} · Foto ${index + 1}`,
    values: valuesOf(reg, state, title),
    photos: [photo.rawPhotoUrl],
  }))

/**
 * A5 — SATU sumber kebenaran untuk aset pemenang: SATU poster/sertifikat/
 * stiker per pemenang (bukan per foto), memakai foto terpilih. Frame
 * peserta (PARTICIPANT_FRAME) tetap per foto — itu produknya.
 * Satu sertifikat per peserta (bukan per foto) — peserta 10 foto tidak
 * lagi mendapat 10 sertifikat nyaris identik.
 */
const perWinner = (
  winner: Winner, reg: Registration, state: AppState, prefix: string,
): AssetRow => ({
  key: `${prefix}`,
  registrationId: reg.id,
  variant: `${prefix}`,
  title: `${winner.awardTitle} — ${parseChildNameInfo(reg.childFullName).nama}`,
  values: valuesOf(reg, state, winner.awardTitle),
  photos: [],
})

export interface GridWinnerEntry {
  winner: Winner
  reg: Registration
  photoId: string
}

/**
 * Entri pemenang Grid 20 dalam urutan sel (maks 20, grup sesuai tipe):
 * foto terpilih pemenang (A7: foto terpilih hilang = entri dilewati,
 * bukan jatuh ke foto lain), pendaftaran/foto hilang dilewati.
 * Dipakai buildRowsDetailed + editor grid + designEdit supaya urutan
 * sel selalu sama persis dengan baris generate.
 */
export const gridWinnerEntries = (
  state: AppState, eventId: number, type: TemplateType,
): { entries: GridWinnerEntry[]; skipped: SkippedRow[] } => {
  const group = type === 'GRID_20_GOLDEN_TICKET' ? 'GOLDEN_TICKET' : 'VOUCHER_EXTRA'
  const entries: GridWinnerEntry[] = []
  const skipped: SkippedRow[] = []
  for (const winner of state.winners.filter((w) => w.eventId === eventId && w.awardGroup === group).slice(0, 20)) {
    const reg = state.registrations.find((r) => r.id === winner.registrationId)
    if (!reg) { skipped.push({ title: winner.awardTitle, reason: `Pendaftaran pemenang '${winner.awardTitle}' tidak ditemukan.` }); continue }
    if (winner.selectedPhotoId) {
      const chosen = reg.photos.find((p) => p.id === winner.selectedPhotoId)
      if (!chosen) { skipped.push({ title: winner.awardTitle, reason: `'${winner.awardTitle} — ${parseChildNameInfo(reg.childFullName).nama}': foto terpilih tidak ditemukan (sudah dihapus?).` }); continue }
      entries.push({ winner, reg, photoId: chosen.id })
    } else if (reg.photos[0]) {
      entries.push({ winner, reg, photoId: reg.photos[0].id })
    } else {
      skipped.push({ title: winner.awardTitle, reason: `'${winner.awardTitle} — ${parseChildNameInfo(reg.childFullName).nama}': pemenang tidak punya foto.` })
    }
  }
  return { entries, skipped }
}

export const buildRowsDetailed = (state: AppState, eventId: number, type: TemplateType): BuildRowsResult => {
  const approved = state.registrations.filter((r) => r.eventId === eventId && isApprovedStatus(r.status))
  const winners = state.winners.filter((w) => w.eventId === eventId)
  const regOf = (id: string) => state.registrations.find((r) => r.id === id)
  const skipped: SkippedRow[] = []
  /**
   * A7 — foto pemenang: `selectedPhotoId` yang menunjuk foto yang sudah
   * tidak ada TIDAK boleh jatuh diam-diam ke foto lain; baris dilewati
   * dengan alasan. Bila belum ada foto terpilih, foto pertama dipakai
   * (perilaku lama yang sah) — dicatat sebagai pilihan default, bukan
   * sebagai foto kemenangan yang salah.
   *
   * Keberadaan foto ditentukan oleh RECORD fotonya, bukan isi
   * `rawPhotoUrl`: hidrasi GAS memetakan foto dengan rawPhotoUrl ''
   * (konten diambil lewat getPhoto saat generate, lihat gasMap
   * mapGasPhotoToLocal). Menganggap URL kosong = tidak ada foto membuat
   * kartu Aset Semua menghitung poster pemenang sah sebagai 0 aset +
   * tombol Generate nonaktif, dan Generate Semua melewatinya
   * (regresi live 2026-12-11, Event Ke-3 Uji Polos). Pemanggil generate
   * tetap wajib me-resolve foto dulu; baris yang URL-nya masih kosong
   * saat render digagalkan eksplisit di generateType/generate*Rows,
   * bukan dirender tanpa foto.
   */
  const winnerPhoto = (winner: Winner): { url: string } | { skip: string } => {
    const reg = regOf(winner.registrationId)
    if (!reg) return { skip: `Pendaftaran pemenang '${winner.awardTitle}' tidak ditemukan.` }
    if (winner.selectedPhotoId) {
      const chosen = reg.photos.find((p) => p.id === winner.selectedPhotoId)
      if (!chosen) return { skip: `'${winner.awardTitle} — ${parseChildNameInfo(reg.childFullName).nama}': foto terpilih tidak ditemukan (sudah dihapus?).` }
      return { url: chosen.rawPhotoUrl }
    }
    const first = reg.photos[0]
    if (!first) return { skip: `'${winner.awardTitle} — ${parseChildNameInfo(reg.childFullName).nama}': pemenang tidak punya foto.` }
    return { url: first.rawPhotoUrl }
  }

  if (type === 'PARTICIPANT_FRAME') {
    return { rows: approved.flatMap((reg) => perPhoto(reg, state, parseChildNameInfo(reg.childFullName).nama, reg.id)), skipped }
  }
  if (type === 'E_CERTIFICATE') {
    // Satu sertifikat per peserta (A5) — foto pertama bila ada (opsional).
    return {
      rows: approved.map((reg) => ({
        key: `cert-${reg.id}`,
        registrationId: reg.id,
        variant: `cert-${reg.id}`,
        title: `Sertifikat Partisipasi — ${parseChildNameInfo(reg.childFullName).nama}`,
        values: valuesOf(reg, state, 'Peserta'),
        photos: reg.photos[0] ? [reg.photos[0].rawPhotoUrl] : [],
      })),
      skipped,
    }
  }
  if (type === 'WINNER_SINGLE_FRAME') {
    const rows: AssetRow[] = []
    for (const winner of winners) {
      const reg = regOf(winner.registrationId)
      if (!reg) { skipped.push({ title: winner.awardTitle, reason: `Pendaftaran pemenang '${winner.awardTitle}' tidak ditemukan.` }); continue }
      const photo = winnerPhoto(winner)
      if ('skip' in photo) { skipped.push({ title: `${winner.awardTitle} — ${parseChildNameInfo(reg.childFullName).nama}`, reason: photo.skip }); continue }
      const row = perWinner(winner, reg, state, `${winner.id}-poster`)
      rows.push({ ...row, photos: [photo.url] })
    }
    return { rows, skipped }
  }
  if (type === 'GRID_20_GOLDEN_TICKET' || type === 'GRID_20_VOUCHER') {
    const { entries, skipped: gridSkipped } = gridWinnerEntries(state, eventId, type)
    skipped.push(...gridSkipped)
    // Keberadaan foto dari record (rawPhotoUrl bisa '' hasil hidrasi GAS).
    const photos = entries.map((e) => e.reg.photos.find((p) => p.id === e.photoId)?.rawPhotoUrl ?? '')
    if (!photos.length) return { rows: [], skipped }
    return {
      rows: [{
        // variant per event: dedupe store kuncinya templateType+
        // registrationId+variant TANPA eventId — tanpa variant, grid
        // dua event saling menimpa.
        key: `event-${eventId}`, variant: `grid-${eventId}`, title: type === 'GRID_20_GOLDEN_TICKET' ? '20 Golden Ticket' : '20 Juara Tambahan',
        values: {
          nama_anak: '', nomor_peserta: '', kategori: 'ALL',
          predikat_juara: type === 'GRID_20_GOLDEN_TICKET' ? '20 GOLDEN TICKET' : '20 JUARA TAMBAHAN',
          tema_event: getEvent(state.events, eventId)?.theme ?? '',
          usia: '', domisili: '', biaya_daftar: '',
          // Nomor peserta ASLI pemenang per sel (stub kartu mini grid
          // resmi) — bukan urutan sel #001–#020.
          ...Object.fromEntries(entries.map((e, i) => [
            `nomor_peserta_${i + 1}`,
            participantLabelOf(e.reg),
          ])),
        },
        photos,
      }],
      skipped,
    }
  }
  if (type.startsWith('TROPHY_STICKER')) {
    const suffix = type.replace('TROPHY_STICKER_', '')
    const event = getEvent(state.events, eventId)
    const rows: AssetRow[] = []
    for (const winner of winners.filter((w) => w.trophyType === suffix)) {
      const reg = regOf(winner.registrationId)
      if (!reg) { skipped.push({ title: winner.awardTitle, reason: `Pendaftaran pemenang '${winner.awardTitle}' tidak ditemukan.` }); continue }
      const photo = winnerPhoto(winner)
      if ('skip' in photo) { skipped.push({ title: `${winner.awardTitle} — ${parseChildNameInfo(reg.childFullName).nama}`, reason: photo.skip }); continue }
      const row = perWinner(winner, reg, state, `${winner.id}-stiker`)
      rows.push({ ...row, photos: [photo.url] })
    }
    for (const reg of approved) {
      const pkg = event?.packages.find((p) => p.id === reg.packageId)
      if (pkg?.trophyType !== suffix) continue
      // Satu stiker per peserta Anti Zonk (A5), foto pertama bila ada.
      rows.push({
        key: `anti-${reg.id}`,
        registrationId: reg.id,
        variant: `anti-${reg.id}`,
        title: `PESERTA ANTI ZONK — ${parseChildNameInfo(reg.childFullName).nama}`,
        values: valuesOf(reg, state, 'PESERTA ANTI ZONK'),
        photos: reg.photos[0] ? [reg.photos[0].rawPhotoUrl] : [],
      })
    }
    return { rows, skipped }
  }
  if (isBannerType(type)) {
    // Banner/slide (Fase 3 Tahap C): satu desain per event, tanpa foto
    // peserta. Sebelumnya tipe ini tidak punya baris sama sekali
    // (kartu Aset Semua selalu 0 aset) — kini bisa digenerate manual
    // seperti grid. variant per event: dedupe store kuncinya
    // templateType+registrationId+variant TANPA eventId.
    const event = getEvent(state.events, eventId)
    return {
      rows: [{
        key: `event-${eventId}`, variant: `banner-${eventId}`, title: TEMPLATE_LABELS[type],
        values: {
          nama_anak: '', nomor_peserta: '', kategori: 'ALL',
          predikat_juara: TEMPLATE_LABELS[type],
          tema_event: event?.theme ?? '',
          usia: '', domisili: '', biaya_daftar: '',
        },
        photos: [],
      }],
      skipped,
    }
  }
  return { rows: [], skipped }
}

/** Kompatibilitas: pemanggil lama hanya memakai `rows`. */
export const buildRows = (state: AppState, eventId: number, type: TemplateType): AssetRow[] =>
  buildRowsDetailed(state, eventId, type).rows

const photoSlots = (template: EventTemplate) => {
  const layers = template.photopea?.layers ?? {}
  return Object.keys(layers)
    .filter((key) => /^foto(_\d+)?$/i.test(key))
    .sort((a, b) => {
      const na = a === 'foto' ? 0 : Number(a.split('_')[1]) || 0
      const nb = b === 'foto' ? 0 : Number(b.split('_')[1]) || 0
      return na - nb
    })
    .map((key) => ({ key, layer: layers[key] }))
}

/** Muat byte master PSD (cache per kunci) — verbatim dari live.
 *  Dipakai generateType di bawah dan preview/uji Template Designer.
 *  Bila kunci tidak ada di IndexedDB browser ini (mis. master upload
 *  milik Owner di perangkat lain, atau kunci situs `bundled:`) dan
 *  `fallbackFileName` diisi, byte diambil dari berkas master upload
 *  di situs (`public/templates/<file>`), bukan gagal. */
const masterBytesCache = new Map<string, ArrayBuffer>()
export const loadMasterBytes = async (masterKey: string, fallbackFileName?: string, masterVersion?: string): Promise<ArrayBuffer> => {
  const cacheKey = masterBytesCacheKey(masterKey, masterVersion)
  const cached = masterBytesCache.get(cacheKey)
  if (cached) return cached
  const masterUrl = await resolveArtwork(masterKey)
  if (masterUrl) {
    const bytes = await (await fetch(masterUrl)).arrayBuffer()
    masterBytesCache.set(cacheKey, bytes)
    return bytes
  }
  if (fallbackFileName) {
    const bytes = await loadSiteMasterBytes(fallbackFileName, masterVersion)
    masterBytesCache.set(cacheKey, bytes)
    return bytes
  }
  throw new Error('Master PSD tidak ditemukan.')
}

/** Buang cache byte master satu file (sesudah simpan edit di tempat). */
export const lupakanMasterBytesCache = (fileName: string): void => {
  for (const k of [...masterBytesCache.keys()]) if (k.includes(fileName)) masterBytesCache.delete(k)
}

export interface GenerateTypeResult {
  files: { name: string; dataUrl: string }[]
  /** "Judul baris — alasan" (string, agar pemanggil lama yang memakai
   *  `failed.join(', ')` tetap jalan) — A7: tiap baris gagal membawa alasan. */
  failed: string[]
  psdPending: boolean
  /** Peringatan non-gagal per baris (layer dikosongkan, font disubstitusi, latar tidak solid). */
  warnings: string[]
}

export interface GenerateTypeOptions {
  /** Nama/email pelaku untuk jejak audit (A11); default 'staf'. */
  actor?: string
  /** Penyesuaian live-edit (v1) — dicatat di desain + meta hasil generate. */
  edit?: DesignEdit
  /** Hadiah asli event — dipakai panel info Frame Peserta (mesin prototipe). */
  prizes?: Prize[]
  /** Event — dipakai panel info Frame Peserta (igHandle) + label event. */
  event?: ContestEvent | null
  /** Loader artwork poster (default dari situs) — seam test Fase 2. */
  loadArtwork?: PosterArtworkLoader
  /** Loader artwork sertifikat/stiker (default dari situs) — seam test Fase 3. */
  loadAwardArtwork?: AwardArtworkLoader
  /** Loader artwork Grid 20 (default dari situs) — seam test Fase 3. */
  loadGridArtwork?: GridArtworkLoader
  /** Loader artwork banner/slide (default dari situs) — seam test Fase 3. */
  loadBannerArtwork?: BannerArtworkLoader
}

const buildPsdValues = (row: AssetRow, mapping: Record<string, string>, disabledTokens: string[] = []): { values: Record<string, string>; missingTokens: string[] } => {
  const values: Record<string, string> = {}
  const missingTokens: string[] = []
  const off = new Set(disabledTokens)
  for (const [token, layer] of Object.entries(mapping)) {
    if (/^foto(_\d+)?$/i.test(token) || !layer) continue
    // Saklar token mati: nilai tidak dikirim, teks contoh master tampil.
    if (off.has(token)) continue
    const value = row.values[token as TextKey] ?? row.values[token]
    if (value === undefined) missingTokens.push(token)
    else values[layer] = value
  }
  // Kategori diteruskan walau master tanpa layer kategori (frame hijau
  // Candid: kode K/B nomor "001-K" dibentuk dari values.kategori).
  if (values.kategori === undefined && row.values.kategori !== undefined) values.kategori = row.values.kategori
  return { values, missingTokens }
}

const buildPsdPhotos = (row: AssetRow, slots: { key: string; layer: string | undefined }[]) =>
  slots.flatMap((slot, index) => {
    const url = row.photos[index]
    if (!url || !slot.layer) return []
    return [{ layerName: slot.layer, dataUrl: url, ...(row.photoFit ? { fit: row.photoFit } : {}) }]
  })

/**
 * Konteks render satu template (master + pemetaan + slot foto) — dipakai
 * generateType (fase PNG + PSD) DAN pratinjau live-edit, supaya keduanya
 * memakai jalur render yang sama persis.
 */
export interface RenderSetup {
  masterBytes: ArrayBuffer
  master: ReturnType<typeof loadMasterPsd>
  mapping: Record<string, string>
  slots: { key: string; layer: string | undefined }[]
  /** Id + label varian aktif (sudah termasuk override rename). */
  designId?: string
  designLabel?: string
  /** Token teks mati (saklar Template Designer) untuk desain aktif. */
  disabledTokens: string[]
  /** Kotak foto efektif slot pertama (untuk pemetaan drag di editor). */
  photoBox?: { x: number; y: number; width: number; height: number }
}

export const loadRenderSetup = async (template: EventTemplate): Promise<RenderSetup> => {
  // HANYA untuk desain hasil upload Owner (master PSD + mapping).
  // Desain bawaan resmi tidak punya master PSD — ia dibangun mesin
  // prototipe (generateFrameRows dkk), jadi meminta konteks master
  // untuknya adalah kesalahan routing, bukan alasan menampilkan
  // desain lama/generik.
  const design = designForTemplate(template)
  if (!design?.custom || !design.file) {
    throw new Error('Desain bawaan resmi tidak memakai master PSD — generate lewat mesin prototipe.')
  }
  // photopea lokal hanya boleh menang bila memang master desain
  // upload AKTIF (nama file-nya sama). Tanpa guard ini, photopea basi
  // (master desain upload yang sudah dihapus/disembunyikan, atau
  // master bawaan lama yang berkasnya sudah dibuang) diam-diam
  // merender artwork yang salah untuk desain aktif lain.
  const photopeaMatchesDesign = template.photopea?.fileName === design.file
  const customKey = photopeaMatchesDesign && template.photopea?.assetKey && !isBundledAssetKey(template.photopea.assetKey)
    && (!design.masterVersion || template.photopea.masterVersion === design.masterVersion)
    ? template.photopea.assetKey
    : undefined
  const masterKey = customKey ?? bundledAssetKeyForFile(design.file)
  const activeDesignId = design.id
  const activeDesignLabel = designLabelFor(design, template.layoutConfig)
  // Byte master upload: lokal (IndexedDB browser pengunggah) dulu,
  // bila tidak ada jatuh ke berkas master upload di situs
  // (public/templates/<file>, ter-deploy lewat backend).
  const masterBytes = await loadMasterBytes(masterKey, design.file, design.masterVersion)
  // Master di-parse SEKALI (composite + layer teks); semua baris memakai hasil parse ini.
  const master = loadMasterPsd(masterBytes)
  // Pemetaan: default dari layer master yang terbaca, ditimpa mapping
  // desain upload aktif, ditimpa mapping photopea yang cocok desainnya
  // (hasil instalasi manual Owner di Designer paling menang). Pemetaan
  // default selalu digabung di bawah yang tersimpan, supaya pemetaan
  // lama (dibuat sebelum token usia/domisili/biaya_daftar ada) tidak
  // membuat layer data pribadi itu dikosongkan.
  const defaultMapping = defaultMappingForLayers(readPsdLayers(masterBytes).layers.map((l) => l.name))
  const mapping = { ...defaultMapping, ...(design.mapping ?? {}), ...(photopeaMatchesDesign ? (template.photopea?.layers ?? {}) : {}) }
  const slots = photoSlots({ ...template, photopea: { assetKey: masterKey, layers: mapping } })
  const firstLayer = slots.find((s) => s.layer)?.layer
  return {
    masterBytes, master, mapping, slots,
    designId: activeDesignId, designLabel: activeDesignLabel,
    disabledTokens: disabledTokensForDesign(design),
    photoBox: firstLayer ? photoBoxOf(master, firstLayer) : undefined,
  }
}

/** Render PNG satu baris dari konteks render (dipakai generateType + pratinjau live-edit). */
export const renderRowPng = async (
  setup: RenderSetup,
  template: EventTemplate,
  row: AssetRow,
): Promise<PsdRenderDetail> => {
  const { values, missingTokens } = buildPsdValues(row, setup.mapping, setup.disabledTokens)
  if (missingTokens.length) {
    // A9: token yang dipetakan tapi tak punya nilai → gagalkan baris
    // dengan pesan, JANGAN render dengan teks contoh master.
    throw new Error(`Token belum terpetakan nilainya: ${missingTokens.join(', ')} — perbaiki mapping template sebelum generate.`)
  }
  const photos = buildPsdPhotos(row, setup.slots)
  const disabledLayers = setup.disabledTokens.map((t) => setup.mapping[t]).filter(Boolean)
  return renderPsdPngFromParsedDetailed(setup.master, values, photos, { fontOverrides: template.layoutConfig?.layerFonts, disabledLayers })
}

export const generateType = async (
  template: EventTemplate,
  rows: AssetRow[],
  onSave: (design: GeneratedDesign) => void,
  onProgress: (done: number, total: number, title: string) => void,
  opts: GenerateTypeOptions = {},
): Promise<GenerateTypeResult> => {
  // Mesin editor Craft (2026-12-17): jalur master/custom di bawah kini
  // digenerate editor Craft (generateCraftRows, bridge iframe) yang
  // mengembalikan PNG+PSD Txt2 bersamaan — synthesizeTxt2 jalur lama
  // tidak relevan lagi di sana (editor selalu Txt2).
  // Jalur proto bawaan (generateFrameRows dkk) TETAP untuk desain kode
  // bawaan: desain itu dibangun dari kode (bukan master PSD) dan PSD-nya
  // sudah Txt2 dari writer prototipe, jadi tidak lewat Craft.
  // Frame Peserta desain bawaan resmi memakai mesin prototipe
  // (generateFrameRows) — tanpa master PSD, tanpa loadRenderSetup.
  // Mesin prototipe HANYA untuk desain bawaan resmi. Desain hasil
  // upload master PSD dirutekan ke jalur master/custom
  // di bawah — mesin baru dibangun dari kode dan tidak membaca master
  // PSD, jadi generate dari master upload hanya bisa lewat editor Craft
  // + master itu + mapping-nya. loadRenderSetup menurunkan master dari
  // desain aktif (designForTemplate), bukan dari photopea saja.
  if (template.templateType === 'PARTICIPANT_FRAME') {
    const activeDesign = designForTemplate(template)
    if (activeDesign && designEngine(activeDesign) === 'proto') {
      return generateFrameRows(template, rows, onSave, onProgress, {
        ...opts,
        eventLabel: `Event Ke-${opts.event?.eventNumber ?? template.eventId}`,
      })
    }
  }
  // Fase 2 (2026-12-11): Poster Pemenang desain bawaan memakai mesin
  // prototipe (generatePosterRows, artwork ekstraksi + arc di kode).
  // Desain hasil upload tetap jalur master/custom di bawah (editor Craft).
  if (template.templateType === 'WINNER_SINGLE_FRAME') {
    const activeDesign = designForTemplate(template)
    if (activeDesign && designEngine(activeDesign) === 'proto') {
      return generatePosterRows(template, rows, onSave, onProgress, opts)
    }
  }
  // Fase 3 Tahap A (2026-12-11): E-Sertifikat + Stiker Piala desain
  // bawaan memakai mesin prototipe (generateAwardRows). Desain hasil
  // upload tetap jalur master/custom di bawah (editor Craft).
  if (isAwardType(template.templateType)) {
    const activeDesign = designForTemplate(template)
    if (activeDesign && designEngine(activeDesign) === 'proto') {
      return generateAwardRows(template, rows, onSave, onProgress, opts)
    }
  }
  // Fase 3 Tahap B (2026-12-11): Grid 20 desain bawaan memakai mesin
  // prototipe (generateGridRows). Desain hasil upload tetap jalur lama
  // di bawah (master + mapping foto_2..foto_20).
  if (isGridType(template.templateType)) {
    const activeDesign = designForTemplate(template)
    if (activeDesign && designEngine(activeDesign) === 'proto') {
      return generateGridRows(template, rows, onSave, onProgress, opts)
    }
  }
  // Fase 3 Tahap C (2026-12-11): banner/slide desain bawaan memakai
  // mesin prototipe (generateBannerRows) — 15/15 tipe bawaan kini di
  // mesin baru. Desain hasil upload tetap jalur master/custom di bawah (editor Craft).
  if (isBannerType(template.templateType)) {
    const activeDesign = designForTemplate(template)
    if (activeDesign && designEngine(activeDesign) === 'proto') {
      return generateBannerRows(template, rows, onSave, onProgress, opts)
    }
  }
  // Jalur master/custom: editor Craft me-render PNG+PSD per baris dari
  // master PSD + mapping (lihat craftEngine.generateCraftRows untuk pola
  // simpan/audit/ZIP yang sama persis dengan jalur lama).
  return generateCraftRows(template, rows, onSave, onProgress, opts)
}

export const downloadTypeZip = async (type: TemplateType, files: { name: string; dataUrl: string }[]) => {
  if (!files.length) return { parts: 0, files: 0, totalBytes: 0 }
  const slug = type.toLowerCase()
  const result = await downloadZip(files, `laksha-${slug}.zip`)
  recordAssetEvent({ actor: 'staf', action: 'UNDUH_ZIP', templateType: type, result: 'sukses', detail: `${files.length} file, ${result.parts} ZIP.` })
  return result
}

export const downloadAllZip = async (groups: { type: TemplateType; files: { name: string; dataUrl: string }[] }[]) => {
  const files = groups.flatMap((group) => group.files.map((file) => ({ ...file, name: `${group.type}/${file.name}` })))
  if (!files.length) return { parts: 0, files: 0, totalBytes: 0 }
  const result = await downloadZip(files, 'laksha-semua-aset.zip')
  recordAssetEvent({ actor: 'staf', action: 'UNDUH_ZIP', result: 'sukses', detail: `${files.length} file, ${result.parts} ZIP.` })
  return result
}
