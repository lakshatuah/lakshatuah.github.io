import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { parseDeepLink } from '../../lib/deepLink'
import { ArrowUpFromLine, ChevronDown, Eye, FileUp, Loader2, Save, Trash2 } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, Input, SectionTitle, Select, useFokusSorot } from '../../components/ui'
import { useToast } from '../../components/ui'
import { saveArtwork } from '../../lib/assetStore'
import { resolveRegistrationPhotos } from '../../lib/gasPhoto'
import { buildRowsDetailed, loadMasterBytes, valuesOf, type AssetRow } from '../../lib/assetGenerator'
import { bytesToDataUrl, downloadDataUrl, formatBiayaRibu, isApprovedStatus, padNumber, uid } from '../../lib/utils'
import { generateDesign, readPsdLayers, renderPsdPng, type PsdLayer } from '../../lib/psdEngine'
import { MASTER_PSD_DEFAULT_LAYERS, TOKEN_TOGGLES, bundledAssetKeyForFile, bundledDesignByFile, customDesignIdFromName, defaultDesignForType, designById, designEngine, designForTemplate, designLabelFor, designsForType, disabledTokensForDesign, isBundledAssetKey, loadSiteMasterBytes, visibleDesignsForType } from '../../assets/masterPsd'
import { gasDeleteMaster, gasGetGithubPatStatus, gasSetGithubPat, gasUploadFont, gasUploadMaster } from '../../lib/gas'
import { detectVariableFont, loadFontRegistry, registerLocalFont, validateFontFile, type FontEntry, type FontFormat } from '../../lib/fonts'
import {
  TEMPLATE_TYPE_LABELS, biayaAutoFromDisabled, bulkForceTargets, checkDesignFonts,
  disabledWithBiayaAuto, findDesignClash, guessTemplateType, templateProblems,
  type DesignFontStatus,
} from '../../lib/tambahTemplate'
import { createProtoFrame, exportProtoPng, createProtoPoster, exportPosterPng, createProtoAward, exportAwardPng, createProtoGrid, exportGridPng, createProtoBanner, exportBannerPng } from '../../lib/protoEngine/render'
import { AWARD_DEFS, awardTextUnits, isAwardType } from '../../lib/protoEngine/awardDesign'
import { awardInputFromRow, formatTanggalSertifikat } from '../../lib/protoEngine/generateAward'
import { frameInputFromRow } from '../../lib/protoEngine/generateFrame'
import { posterInputFromRow } from '../../lib/protoEngine/generatePoster'
import { gridInputFromRow } from '../../lib/protoEngine/generateGrid'
import { bannerInputFromRow } from '../../lib/protoEngine/generateBanner'
import { buildProtoPsd, buildPosterPsd, buildAwardPsd, buildGridPsd, buildBannerPsd } from '../../lib/protoEngine/psdWriter'
import { bannerTextUnits, isBannerType } from '../../lib/protoEngine/bannerDesign'
import { GRID_DEFS, gridTextUnits, isGridType } from '../../lib/protoEngine/gridDesign'
import { defaultLayout } from '../../data/seed'
import { TemplateMiniEditor, type TemplateEditorPayload } from '../../components/TemplateMiniEditor'
import { tokenMapFromMapping } from '../../lib/craftEngine'
import type { CustomDesign, EventPackage, EventTemplate, Registration, RegistrationPhoto, TextKey } from '../../types'

/** Batas upload master PSD (§B10) — sama dengan batas backend (MAX_MASTER_BYTES). */
const MAX_MASTER_BYTES = 20 * 1024 * 1024

/** ArrayBuffer → base64 (chunked btoa, pola sama seperti Font.tsx). */
const bytesToBase64 = (bytes: Uint8Array): string => {
  let s = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) s += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  return btoa(s)
}

const TYPES: { id: EventTemplate['templateType']; label: string }[] = [
  { id: 'PARTICIPANT_FRAME', label: 'Frame Peserta' },
  { id: 'WINNER_SINGLE_FRAME', label: 'Frame Pemenang' },
  { id: 'GRID_20_GOLDEN_TICKET', label: 'Grid 20 Golden Ticket' },
  { id: 'GRID_20_VOUCHER', label: 'Grid 20 Voucher' },
  { id: 'E_CERTIFICATE', label: 'E-Sertifikat' },
  { id: 'TROPHY_STICKER_1_LEG', label: 'Stiker Piala 1 Kaki' },
  { id: 'TROPHY_STICKER_2_LEGS', label: 'Stiker Piala 2 Kaki' },
  { id: 'TROPHY_STICKER_4_LEGS', label: 'Stiker Piala 4 Kaki' },
  { id: 'TEASER_OPENING', label: 'Teaser Opening' },
  { id: 'MAIN_BANNER', label: 'Banner Utama' },
  { id: 'TERMS_SLIDE', label: 'Slide Syarat' },
  { id: 'CRITERIA_SLIDE', label: 'Slide Kriteria' },
  { id: 'ANTI_ZONK_POSTER', label: 'Poster Anti Zonk' },
  { id: 'GIVEAWAY_POSTER', label: 'Poster Giveaway' },
  { id: 'CLOSE_BANNER', label: 'Banner Penutup' },
]

const TOKENS: { key: TextKey | 'foto'; label: string }[] = [
  { key: 'foto', label: 'Area Foto' },
  { key: 'nama_anak', label: 'Nama Anak' },
  { key: 'nomor_peserta', label: 'Nomor Peserta' },
  { key: 'kategori', label: 'Kategori' },
  { key: 'predikat_juara', label: 'Predikat Juara' },
  { key: 'tema_event', label: 'Tema Event' },
  { key: 'tagline', label: 'Tagline' },
  { key: 'usia', label: 'Usia' },
  { key: 'domisili', label: 'Domisili' },
  { key: 'biaya_daftar', label: 'Biaya Daftar' },
]

const SAMPLE_PHOTO = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500"><rect width="400" height="500" fill="#652d3f"/><circle cx="200" cy="200" r="80" fill="#ddb45f"/><text x="200" y="400" font-family="Arial" font-size="28" fill="white" text-anchor="middle">SAMPLE</text></svg>')}`

const dims: Partial<Record<EventTemplate['templateType'], [number, number]>> = {
  // Frame Peserta resmi v14: kanvas persegi 1254×1254. Tujuh jenis
  // SOP (teaser/banner/slide/poster) memakai ukuran baku 1080×1350.
  PARTICIPANT_FRAME: [1254, 1254], WINNER_SINGLE_FRAME: [1080, 1350],
  GRID_20_GOLDEN_TICKET: [1080, 1350], GRID_20_VOUCHER: [1080, 1350],
  E_CERTIFICATE: [2480, 3508], TROPHY_STICKER_1_LEG: [1200, 1600],
  TROPHY_STICKER_2_LEGS: [2400, 1200], TROPHY_STICKER_4_LEGS: [3600, 1200],
}

const newDraft = (eventId: number, type: EventTemplate['templateType']): EventTemplate => ({
  id: uid('tpl'), eventId, templateType: type,
  // Semua 15 kategori punya desain bawaan resmi (mesin prototipe);
  // dims memuat 8 tipe utama — 7 tipe SOP memakai ukuran baku
  // 1080×1350. Kanvas disesuaikan dari PSD saat master upload dipasang.
  canvasWidth: (dims[type] ?? [1080, 1350])[0], canvasHeight: (dims[type] ?? [1080, 1350])[1],
  layoutConfig: type === 'PARTICIPANT_FRAME'
    ? defaultLayout('PARTICIPANT_FRAME')
    : {
      photoBox: { x: 14, y: 12, width: 72, height: 66, shape: 'RECT' },
      texts: [],
    },
  updatedAt: new Date().toISOString(),
})

const autoMap = (layers: PsdLayer[]): Record<string, string> => {
  const key = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '')
  const find = (...aliases: string[]) => {
    const wanted = aliases.map(key)
    return layers.find((layer) => wanted.includes(key(layer.name)))?.name ?? ''
  }
  const result: Record<string, string> = {}
  const pairs: [string, string[]][] = [
    ['foto', ['foto', 'photo', 'foto peserta', 'sample photo']],
    ['nama_anak', ['nama_anak', 'nama', 'name', 'child name']],
    ['nomor_peserta', ['nomor_peserta', 'nomor', 'no peserta', 'number', 'no']],
    ['kategori', ['kategori', 'category']],
    ['predikat_juara', ['predikat_juara', 'predikat', 'juara', 'award']],
    ['tema_event', ['tema_event', 'tema', 'theme']],
    ['tagline', ['tagline']],
    ['usia', ['usia', 'age', 'umur']],
    ['domisili', ['domisili', 'domisile', 'kota', 'alamat']],
    ['biaya_daftar', ['biaya_daftar', 'biaya', 'fee', 'harga']],
  ]
  for (const [token, aliases] of pairs) {
    const layer = find(...aliases)
    if (layer) result[token] = layer
  }
  for (const layer of layers) {
    if (/^foto_\d+$/i.test(layer.name)) result[layer.name] = layer.name
  }
  return result
}

/** Pesan penahan "Uji & Unduh 1 Peserta" — null bila uji boleh jalan.
 *  BUG-6 (uji live 2026-12-05): pesan lama tidak menyebut syarat yang
 *  sebenarnya kurang (master ada, peserta approved ada, tapi tidak ada
 *  yang berfoto). */
export const testOneBlocker = (hasMaster: boolean, approvedCount: number, withPhotoCount: number): string | null => {
  if (!hasMaster) return 'Master PSD belum terpasang — pasang master di halaman ini dulu.'
  if (!withPhotoCount) {
    return approvedCount
      ? 'Peserta approved di event ini belum ada yang punya foto — tambahkan foto peserta dulu.'
      : 'Butuh 1 peserta approved di event ini.'
  }
  return null
}

/** Label generik untuk Pratinjau Langsung — jelas-jelas bukan nama orang, supaya
 *  preview template tidak disangka menampilkan data peserta sungguhan
 *  (sebelumnya memakai nama contoh "Cinta Aulia"). */
export const PREVIEW_LABELS: Record<string, string> = {
  nama_anak: 'Nama Anak',
  nomor_peserta: 'Nomor Peserta',
  kategori: 'Kategori',
  predikat_juara: 'Predikat Juara',
  usia: 'Usia',
  domisili: 'Domisili',
  biaya_daftar: 'Biaya Daftar',
}

/** Data teks + urutan pendaftar untuk Pratinjau Langsung Pembuat Template.
 *  Mode default (selectedRegistrationId kosong): teks generik dari
 *  PREVIEW_LABELS. Bila peserta dipilih: nama, nomor (format #NNN), dan
 *  kategori memakai data asli peserta itu; foto-fotonya didahulukan.
 *  Predikat sengaja selalu label generik — peserta terdaftar belum tentu
 *  pemenang, jadi tidak ada predikat asli yang bisa dipakai di preview;
 *  predikat asli baru muncul saat generate pemenang (testOne / Aset). */
export const buildPreviewData = (
  registrations: Registration[],
  eventId: number,
  theme: string,
  selectedRegistrationId: string,
  packages: EventPackage[] = [],
): { data: Record<string, string>; orderedRegistrations: Registration[] } => {
  const approved = registrations
    .filter((r) => r.eventId === eventId && isApprovedStatus(r.status))
    .sort((a, b) => (a.participantNumber ?? 0) - (b.participantNumber ?? 0))
  const selected = selectedRegistrationId ? approved.find((r) => r.id === selectedRegistrationId) : undefined
  const ordered = selected ? [selected, ...approved.filter((r) => r.id !== selected.id)] : approved
  // Biaya daftar peserta terpilih = harga paketnya (format master: "20rbu").
  const selectedFee = selected
    ? (packages.find((p) => p.id === selected.packageId)?.price ?? selected.finalAmount ?? selected.originalAmount ?? 0)
    : 0
  const data: Record<string, string> = {
    nama_anak: selected?.childFullName ?? PREVIEW_LABELS.nama_anak,
    nomor_peserta: selected ? `#${padNumber(selected.participantNumber ?? 0)}` : PREVIEW_LABELS.nomor_peserta,
    kategori: selected?.category ?? PREVIEW_LABELS.kategori,
    predikat_juara: PREVIEW_LABELS.predikat_juara,
    tema_event: theme,
    // Format mengikuti teks contoh master ("Usia : 5,5 th",
    // "Domisili : Jember, Jawa Timur", "20rbu").
    usia: selected?.ageDisplay ? `Usia : ${selected.ageDisplay}` : PREVIEW_LABELS.usia,
    domisili: selected?.domicile ? `Domisili : ${selected.domicile}` : PREVIEW_LABELS.domisili,
    biaya_daftar: selected ? formatBiayaRibu(selectedFee) : PREVIEW_LABELS.biaya_daftar,
  }
  return { data, orderedRegistrations: ordered }
}

/**
 * Percepat pratinjau (2026-12-11): berapa foto contoh yang benar-benar
 * dibutuhkan pratinjau. Jalur lama me-resolve SEMUA foto SEMUA peserta
 * approved lewat getPhoto (konkurensi 3, 2–7 dtk per panggilan) sebelum
 * render — itu penyebab "Menyiapkan preview…" ~15 dtk, termasuk banner
 * yang tidak memakai foto sama sekali.
 */
export const previewPhotoNeed = (
  templateType: EventTemplate['templateType'],
  isProto: boolean,
  slotCount: number,
): number => {
  if (isProto) {
    if (isBannerType(templateType)) return 0
    if (isGridType(templateType)) return 20
    return 1
  }
  return Math.max(1, slotCount)
}

/** Foto contoh pertama sebanyak `need` dari urutan pendaftar pratinjau
 *  (peserta terpilih didahulukan oleh buildPreviewData). */
export const pickPreviewPhotos = (
  orderedRegistrations: Registration[],
  need: number,
): RegistrationPhoto[] => (need <= 0 ? [] : orderedRegistrations.flatMap((r) => r.photos).slice(0, need))

/**
 * Cache pratinjau sesi halaman: buka ulang / ganti desain bolak-balik
 * tampil seketika dari hasil render terakhir untuk masukan yang sama,
 * render segar tetap berjalan di latar dan menggantinya. Kunci memuat
 * semua masukan yang memengaruhi gambar; batas 24 entri (tertua keluar).
 */
export const previewCacheKey = (parts: {
  type: string; designId: string; eventId: number; previewRegId: string; extra: string
}): string => [parts.type, parts.designId, parts.eventId, parts.previewRegId, parts.extra].join('|')

const previewCache = new Map<string, string>()
export const getCachedPreview = (key: string): string | undefined => previewCache.get(key)
export const setCachedPreview = (key: string, dataUrl: string): void => {
  previewCache.delete(key)
  previewCache.set(key, dataUrl)
  while (previewCache.size > 24) {
    const oldest = previewCache.keys().next().value
    if (oldest === undefined) break
    previewCache.delete(oldest)
  }
}

/** Seksi lipat Pembuat Template — konten sekunder (token, font, Kelola
 *  Desain) tersimpan di balik ringkasan satu baris supaya alur inti (pilih
 *  kategori → pilih desain → lihat preview → uji) muat di layar HP tanpa
 *  scroll panjang. Konten tetap ada di DOM saat tertutup (bukan
 *  di-unmount), jadi tes renderToString tetap menemukannya dan tidak ada
 *  fitur yang hilang — hanya dilipat. */
function Fold({ title, summary, children }: { title: string; summary?: string; children: ReactNode }) {
  return (
    <details className="card group">
      <summary className="flex cursor-pointer list-none select-none items-center gap-2 text-sm font-semibold text-slate-700 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1 truncate">{title}{summary && <span className="ml-2 text-[11px] font-normal text-slate-500">{summary}</span>}</span>
        <ChevronDown size={16} className="shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  )
}

export function Template() {
  const location = useLocation()
  useFokusSorot(parseDeepLink(location.search).fokus)
  const { state, setActiveEvent, saveTemplate, forceRegenerateEventFrames } = useStore()
  const toast = useToast()
  // Pilihan event satu sumber global (activeEventId) — pemilih halaman
  // ini dan pemilih header selalu sinkron, tidak reset sendiri.
  const eventId = state.activeEventId ?? state.events.find((e) => e.status === 'OPEN')?.id ?? state.events[0]?.id ?? 0
  const setEventId = setActiveEvent
  const [type, setType] = useState<EventTemplate['templateType']>('PARTICIPANT_FRAME')
  const [draft, setDraft] = useState<EventTemplate>(() => newDraft(eventId, 'PARTICIPANT_FRAME'))
  const [layers, setLayers] = useState<PsdLayer[]>([])
  const [mapping, setMapping] = useState<Record<string, string>>({})
  const [preview, setPreview] = useState('')
  const [previewError, setPreviewError] = useState('')
  // Penghitung percobaan preview: tombol "Coba lagi" menaikkannya,
  // efek render bergantung padanya sehingga render benar-benar diulang
  // (bukan sekadar membersihkan pesan gagal).
  const [previewAttempt, setPreviewAttempt] = useState(0)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  // Pilihan data Pratinjau Langsung: '' = label generik, atau id peserta approved
  // di event aktif (lihat buildPreviewData). Reset saat event/jenis berubah.
  const [previewRegId, setPreviewRegId] = useState('')
  const approvedRegs = useMemo(
    () => state.registrations
      .filter((r) => r.eventId === eventId && isApprovedStatus(r.status))
      .sort((a, b) => (a.participantNumber ?? 0) - (b.participantNumber ?? 0)),
    [state.registrations, eventId],
  )
  const masterRef = useRef<HTMLInputElement>(null)
  // Objek draft persis seperti yang terakhir dimuat dari template tersimpan;
  // pemasangan otomatis PSD v2 hanya boleh menilai draft ini, bukan draft
  // awal sebelum data server selesai dimuat.
  const loadedDraftRef = useRef<EventTemplate | null>(null)
  const photoSlots = useMemo(
    () => layers.filter((l) => /^foto_\d+$/i.test(l.name)).map((l) => l.name).sort((a, b) => Number(a.split('_')[1]) - Number(b.split('_')[1])),
    [layers],
  )
  // Daftar font (bawaan + upload-an Owner) untuk pemilih font per layer.
  const [fontFamilies, setFontFamilies] = useState<string[]>([])
  useEffect(() => {
    void loadFontRegistry().then((entries) => setFontFamilies(entries.map((e) => e.family)))
  }, [])
  // Layer teks yang sudah dipetakan (satu baris per layer, bukan per token).
  const textLayers = useMemo(() => {
    const seen = new Set<string>()
    const out: { token: string; layer: string; psdFont: string }[] = []
    for (const token of TOKENS) {
      if (token.key === 'foto') continue
      const layer = mapping[token.key]
      if (!layer || seen.has(layer)) continue
      seen.add(layer)
      out.push({ token: token.key, layer, psdFont: layers.find((l) => l.name === layer)?.font ?? '' })
    }
    return out
  }, [mapping, layers])
  // Entri token untuk lipatan "Petakan Token" (dipakai juga untuk hitungan
  // "X/Y terpetakan" di ringkasan lipatan).
  const tokenEntries = useMemo(
    () => [...TOKENS, ...photoSlots.map((name) => ({ key: name, label: name }))],
    [photoSlots],
  )
  const mappedCount = tokenEntries.filter((t) => mapping[t.key]).length
  const setLayerFont = (layerName: string, family: string) => {
    setDraft((d) => {
      const layerFonts = { ...(d.layoutConfig?.layerFonts ?? {}) }
      if (family) layerFonts[layerName] = family
      else delete layerFonts[layerName]
      return { ...d, layoutConfig: { ...d.layoutConfig, layerFonts } }
    })
  }
  // Desain kategori yang dipilih (lihat TEMPLATE_DESIGNS): desain
  // aktif = designForTemplate(draft) — sudah memperhitungkan hiddenDesigns
  // (fallback ke default) dan override nama (designLabels). §B10: daftar
  // desain menyertakan desain hasil upload (layoutConfig.customDesigns).
  const allDesigns = designsForType(type, draft.layoutConfig)
  const visibleDesigns = visibleDesignsForType(type, draft.layoutConfig)
  const activeDesign = designForTemplate(draft)
  const activeDesignLabel = activeDesign ? designLabelFor(activeDesign, draft.layoutConfig) : ''
  // Desain aktif mesin prototipe (desain bawaan resmi):
  // tanpa Baca Layer + mapping token. Frame kustom tetap seperti semula.
  const isProtoActive = !!activeDesign && designEngine(activeDesign) === 'proto'
  const hideMasterTools = isProtoActive

  useEffect(() => {
    const existing = state.events.find((e) => e.id === eventId)?.templates.find((t) => t.templateType === type)
    const next = existing ? JSON.parse(JSON.stringify(existing)) as EventTemplate : newDraft(eventId, type)
    // Frame Peserta (mesin prototipe): kanvas tetap 1254×1254 — draft lama
    // dari kanvas 800×1000 (Fase 1) dinormalisasi saat dimuat (tanpa menyimpan).
    // Desain hasil upload (master, mis. frame hijau 1600x1600) tidak
    // dinormalisasi: kanvas + photoBox mengikuti PSD master.
    const loadedDesign = designForTemplate(next)
    if (type === 'PARTICIPANT_FRAME' && (!loadedDesign || designEngine(loadedDesign) === 'proto') && (next.canvasWidth !== 1254 || next.canvasHeight !== 1254)) {
      next.canvasWidth = 1254
      next.canvasHeight = 1254
      next.layoutConfig = { ...next.layoutConfig, photoBox: defaultLayout('PARTICIPANT_FRAME').photoBox }
    }
    loadedDraftRef.current = next
    setDraft(next)
    setMapping(next.photopea?.layers ?? {})
    setPreviewRegId('')
  }, [eventId, type, state.events])

  // Hidrasi daftar layer dari master yang terpasang — BUG tampilan 2026-12-06:
  // pemetaan tersimpan (`mapping`) memang dimuat dari template, tapi daftar
  // `layers` untuk opsi select selama ini hanya diisi tombol "Baca Layer"
  // manual: efek pemuat draft di atas selalu `setLayers([])` (dan jalan lagi
  // tiap `state.events` berubah identitas — mis. setelah Simpan/testOne),
  // sehingga semua select menampilkan "— tidak dipakai —" dan Master
  // "0 layer" padahal pemetaan utuh dan preview/generate benar. Efek ini
  // membaca ulang layer dari master terpasang setiap kali kunci master
  // berubah, dan DIAM saat kunci sama — Simpan/testOne/ganti event tidak
  // lagi mengosongkan select. Gagal baca (master rusak) → daftar kosong,
  // pemetaan tersimpan tidak disentuh.
  const masterKey = draft.photopea?.assetKey ?? ''
  const masterFileName = draft.photopea?.fileName ?? ''
  useEffect(() => {
    // Desain bawaan mesin baru tidak memakai master PSD sama sekali —
    // jangan unduh+parse PSD bundel (s.d. 11 MB) hanya untuk daftar layer
    // yang tidak ditampilkan; itu berebut bandwidth/CPU dengan pratinjau.
    if (!masterKey || isProtoActive) { setLayers([]); return }
    let alive = true
    void (async () => {
      try {
        const result = readPsdLayers(await loadMasterBytes(masterKey, masterFileName || (activeDesign?.custom ? activeDesign.file : undefined)))
        if (alive) setLayers(result.layers)
      } catch {
        if (alive) setLayers([])
      }
    })()
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [masterKey, masterFileName, isProtoActive])

  // Mini editor Craft menggantikan pratinjau statis (2026-12-17):
  // render gambar pratinjau tidak lagi dijalankan supaya halaman
  // Template Owner langsung instan. (Efek render lama dihapus.)

  // --- Mini editor template (2026-12-17) ---
  // PSD untuk mini editor: desain proto dibangun langsung dari data
  // pratinjau + foto contoh (tanpa resolve backend = instan), desain
  // master/custom memakai byte master + pemetaan token yang ada.
  const loadTemplateEditorPsd = async (): Promise<TemplateEditorPayload> => {
    const { data } = buildPreviewData(
      state.registrations, eventId,
      state.events.find((e) => e.id === eventId)?.theme ?? 'Bebas',
      previewRegId,
      state.events.find((e) => e.id === eventId)?.packages ?? [],
    )
    const participant = {
      id: 'preview', nama: data.nama_anak, nomor: data.nomor_peserta,
      kategori: data.kategori, predikat: data.predikat_juara, tema: data.tema_event, tagline: '',
      usia: String(data.usia ?? '').replace(/^usia\s*:\s*/i, ''),
      domisili: String(data.domisili ?? '').replace(/^domisili\s*:\s*/i, ''),
      biaya: data.biaya_daftar,
      fotoDataUrl: SAMPLE_PHOTO,
    }
    const design = designForTemplate(draft)
    const isProto = !!design && designEngine(design) === 'proto'
    const canvas = () => document.createElement('canvas')
    const previewEvent = state.events.find((e) => e.id === eventId)
    // Input pratinjau dari baris bersama (frameInputFromRow dkk) —
    // token sama persis dengan generate.
    const previewRow: AssetRow = {
      key: 'preview', title: data.nama_anak,
      values: { ...data }, photos: [SAMPLE_PHOTO],
    }
    const previewPrizes = state.prizes.filter((pr) => pr.eventId === eventId)
    if (isProto && draft.templateType === 'PARTICIPANT_FRAME') {
      const handle = await createProtoFrame(canvas(), frameInputFromRow(draft, previewRow, {
        eventLabel: previewEvent ? `Event Ke-${previewEvent.eventNumber}` : undefined,
        prizes: previewPrizes, event: previewEvent ?? null,
      }))
      try { return { bytes: buildProtoPsd(handle) } } finally { handle.dispose() }
    }
    if (isProto && draft.templateType === 'WINNER_SINGLE_FRAME') {
      const handle = await createProtoPoster(canvas(), posterInputFromRow(previewRow))
      try { return { bytes: buildPosterPsd(handle) } } finally { handle.dispose() }
    }
    if (isProto && isAwardType(draft.templateType)) {
      const handle = await createProtoAward(canvas(), draft.templateType,
        awardInputFromRow(draft.templateType, previewRow, { event: previewEvent ?? null }, draft))
      try { return { bytes: buildAwardPsd(handle) } } finally { handle.dispose() }
    }
    if (isProto && isGridType(draft.templateType)) {
      const { rows: gridRows } = buildRowsDetailed(state, eventId, draft.templateType)
      const gridRow: AssetRow = gridRows[0]
        ? { ...gridRows[0], photos: Array(20).fill(SAMPLE_PHOTO) }
        : { ...previewRow, photos: Array(20).fill(SAMPLE_PHOTO) }
      const { handle } = await createProtoGrid(canvas(), draft.templateType,
        gridInputFromRow(draft.templateType, gridRow, { event: previewEvent ?? null }, draft))
      try { return { bytes: buildGridPsd(handle) } } finally { handle.dispose() }
    }
    if (isProto && isBannerType(draft.templateType)) {
      const { rows: bannerRows } = buildRowsDetailed(state, eventId, draft.templateType)
      const bannerRow: AssetRow = bannerRows[0] ?? previewRow
      const handle = await createProtoBanner(canvas(), draft.templateType,
        bannerInputFromRow(draft.templateType, bannerRow, { event: previewEvent ?? null, prizes: previewPrizes }, draft))
      try { return { bytes: buildBannerPsd(handle) } } finally { handle.dispose() }
    }
    // Master/custom: byte dari assetKey draft bila cocok desain upload
    // aktif; bila record template dari server belum membawa assetKey
    // (layoutConfig saja), ambil file desain upload aktif langsung dari
    // situs (templates/<file>) — mini editor TIDAK boleh kosong/error
    // hanya karena assetKey belum terpasang di browser ini.
    const fileName = design?.custom ? design.file : draft.photopea?.fileName
    const key = (draft.photopea?.fileName === fileName ? draft.photopea?.assetKey : undefined)
      ?? (fileName ? bundledAssetKeyForFile(fileName) : undefined)
    if (!key || !fileName) throw new Error('Master PSD template ini belum terpasang — unggah master dulu, lalu mini editor bisa dibuka.')
    const bytes = await loadMasterBytes(key, fileName)
    const effectiveMapping = Object.keys(mapping).length ? mapping : (design?.mapping ?? {})
    return { bytes: bytes.slice(0), participant, tokenMap: tokenMapFromMapping(effectiveMapping, disabledTokensForDesign(design)), psdCacheable: true }
  }

  // Simpan hasil edit mini editor kembali ke template: PSD hasil edit
  // dipasang sebagai desain master aktif jenis ini (jalur upload master
  // yang sama, termasuk deploy ke situs + pemetaan token otomatis).
  const saveTemplateEditorPsd = async (psdBytes: ArrayBuffer) => {
    const label = TYPES.find((t) => t.id === type)?.label ?? type
    const designName = `${activeDesignLabel || label} (edit)`
    const fileName = `edit-${type.toLowerCase().replace(/_/g, '-')}-${Date.now()}.psd`
    try {
      const res = await gasUploadMaster(fileName, designName, type, bytesToBase64(new Uint8Array(psdBytes)))
      const custom: CustomDesign = { id: res.design.id, name: res.design.name, file: res.design.file }
      await installDesign({ ...custom, custom: true }, draft, false, psdBytes)
      setDeployPending({ file: res.design.file, url: res.pagesUrl })
    } catch {
      // Mode lokal/backend tidak terjangkau: pasang lokal di browser ini.
      const custom: CustomDesign = {
        id: customDesignIdFromName(designName), name: designName, file: fileName,
      }
      await installDesign({ ...custom, custom: true }, draft, false, psdBytes)
    }
    toast('Hasil edit tersimpan ke template.')
  }

  // --- Upload master PSD sebagai opsi desain (§B10) ---
  // File divalidasi lokal (PSD asli `8BPS`, ≤20 MB, layer terbaca)
  // SEBELUM dikirim; nama desain diminta dulu, lalu file di-commit ke
  // repo lewat GAS (uploadMaster) dan dipasang aktif lewat installDesign
  // dengan byte lokal — perangkat ini langsung bisa generate, perangkat
  // lain setelah deploy Pages (~2 menit). Menggantikan alur lama
  // (setMaster/onMaster) yang hanya menyimpan PSD di browser ini.
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [easyFile, setEasyFile] = useState<File | null>(null)
  const [uploadName, setUploadName] = useState('')
  const [uploadingMaster, setUploadingMaster] = useState(false)
  const [deployPending, setDeployPending] = useState<{ file: string; url: string } | null>(null)
  const [checkingDeploy, setCheckingDeploy] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null)
  // Token GitHub upload master/font: status boolean dari backend; kolom
  // token hanya tampil bila belum tersimpan. Token tidak pernah disimpan
  // di browser (tanpa localStorage) dan kolom dikosongkan sesudah simpan.
  const [githubPatSet, setGithubPatSet] = useState<boolean | null>(null)
  const [githubPatInput, setGithubPatInput] = useState('')
  const [savingGithubPat, setSavingGithubPat] = useState(false)

  useEffect(() => {
    if (!uploadFile && !easyFile) return
    let hidup = true
    gasGetGithubPatStatus()
      .then((r) => { if (hidup) setGithubPatSet(!!r.githubPatSet) })
      .catch(() => { if (hidup) setGithubPatSet(null) })
    return () => { hidup = false }
  }, [uploadFile, easyFile])

  const saveGithubPat = async () => {
    const token = githubPatInput.trim()
    if (!token) { toast('Isi token GitHub dulu.', 'error'); return }
    setSavingGithubPat(true)
    try {
      const r = await gasSetGithubPat(token)
      setGithubPatSet(!!r.githubPatSet)
      setGithubPatInput('')
      toast(r.message || 'Token GitHub tersimpan.')
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Gagal menyimpan token GitHub.', 'error')
    } finally { setSavingGithubPat(false) }
  }

  /** Pesan bila nama file sudah dipakai desain bawaan (server menolaknya)
   *  — dicek lokal supaya gagal cepat dengan pesan jelas, bukan dikirim
   *  lalu gagal di server tanpa jejak yang menetap. */
  const bundledFileClashMessage = (fileName: string): string | null => {
    const bundled = bundledDesignByFile(fileName)
    if (!bundled) return null
    const typeLabel = TYPES.find((t) => t.id === bundled.type)?.label ?? bundled.type
    return `File "${fileName}" sudah ada di situs sebagai desain bawaan "${bundled.design.name}" (${typeLabel}). Ganti nama file lalu coba lagi.`
  }

  const onUploadMasterFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!/\.psd$/i.test(file.name)) { toast('Gunakan file PSD.', 'error'); return }
    if (file.size > MAX_MASTER_BYTES) { toast('Ukuran master PSD maksimal 20 MB.', 'error'); return }
    setBusy(true)
    try {
      const bytes = await file.arrayBuffer()
      const head = new Uint8Array(bytes.slice(0, 4))
      if (!(head[0] === 0x38 && head[1] === 0x42 && head[2] === 0x50 && head[3] === 0x53)) {
        toast('File bukan PSD asli (magic 8BPS tidak ditemukan).', 'error'); return
      }
      const result = readPsdLayers(bytes)
      if (!result.layers.length) { toast('PSD tidak berisi layer.', 'error'); return }
      const bundledMsg = bundledFileClashMessage(file.name)
      if (bundledMsg) { toast(bundledMsg, 'error'); setStatus(bundledMsg); return }
      setUploadFile(file)
      setUploadName(file.name.replace(/\.psd$/i, '').replace(/[-_]+/g, ' ').trim() || 'Desain Baru')
    } catch {
      toast('Gagal membaca file PSD.', 'error')
    } finally { setBusy(false) }
  }

  const confirmUploadMaster = async () => {
    if (!uploadFile) return
    const designName = uploadName.trim()
    if (!designName) { toast('Isi nama desain dulu.', 'error'); return }
    const designId = customDesignIdFromName(designName)
    const clash = (draft.layoutConfig?.customDesigns ?? []).find((c) => c.id === designId || c.file.toLowerCase() === uploadFile.name.toLowerCase())
    if (clash) { toast(`Desain "${designName}" atau file "${uploadFile.name}" sudah ada di template ini — ganti nama desain atau nama file.`, 'error'); return }
    const bundledMsg = bundledFileClashMessage(uploadFile.name)
    if (bundledMsg) { toast(bundledMsg, 'error'); setStatus(bundledMsg); return }
    setUploadingMaster(true)
    try {
      const bytes = await uploadFile.arrayBuffer()
      const res = await gasUploadMaster(uploadFile.name, designName, type, bytesToBase64(new Uint8Array(bytes)))
      const custom: CustomDesign = { id: res.design.id, name: res.design.name, file: res.design.file }
      await installDesign({ ...custom, custom: true }, draft, false, bytes)
      setDeployPending({ file: res.design.file, url: res.pagesUrl })
      // Arsip master ke Telegram (latar belakang; gagal tidak menggagalkan upload).
      void import('../../lib/telegramArchive').then(async (m) => {
        const blob = new Blob([bytes], { type: 'image/vnd.adobe.photoshop' })
        const arc = await m.archiveTelegramFile({
          kind: 'MASTER', fileName: res.design.file,
          subject: `Master PSD ${res.design.name} · ${type} · ${new Date().toISOString().slice(0, 10)}`,
          mimeType: 'image/vnd.adobe.photoshop', base64: await m.blobToBase64(blob),
        })
        if (arc.status !== 'SENT') toast(arc.message, 'error')
      }).catch(() => undefined)
      setUploadFile(null)
      setUploadName('')
      setStatus(`Desain "${res.design.name}" terpasang & tersimpan. File master sedang di-deploy ke situs (~2 menit) — di perangkat ini sudah bisa dipakai generate; perangkat lain menunggu deploy selesai.`)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal mengunggah master PSD.'
      toast(message, 'error')
      // Toast hanya tampil 3,5 detik — kegagalan upload juga dicatat di
      // status halaman supaya tidak terlihat "gagal diam-diam" (uji live
      // 2026-12-10: tombol kembali idle tanpa pesan apa pun).
      setStatus(`Gagal mengunggah master: ${message}`)
    } finally { setUploadingMaster(false) }
  }

  const checkDeploy = async () => {
    if (!deployPending) return
    setCheckingDeploy(true)
    try {
      const res = await fetch(deployPending.url, { method: 'HEAD' })
      if (res.ok) {
        setDeployPending(null)
        setStatus(`Master ${deployPending.file} sudah tersedia di situs — semua perangkat bisa generate.`)
        toast('Master sudah tersedia di situs.')
      } else toast('Deploy belum selesai — coba lagi sebentar lagi.', 'error')
    } catch {
      toast('Deploy belum selesai — coba lagi sebentar lagi.', 'error')
    } finally { setCheckingDeploy(false) }
  }

  // --- Tambah Template mudah (2026-12-24) ---
  // Satu tombol: pilih PSD → jenis ditebak dari layer + preview data
  // contoh + cek font kedua jalur → Pasang (langsung aktif) → tawaran
  // generate ulang massal. Istilah token tidak tampil kecuali masalah.
  const easyRef = useRef<HTMLInputElement>(null)
  const easyFontRef = useRef<HTMLInputElement>(null)
  const [easyOpen, setEasyOpen] = useState(false)
  const [easyBytes, setEasyBytes] = useState<ArrayBuffer | null>(null)
  const [easyLayers, setEasyLayers] = useState<PsdLayer[]>([])
  const [easyMapping, setEasyMapping] = useState<Record<string, string>>({})
  const [easyType, setEasyType] = useState<EventTemplate['templateType']>('PARTICIPANT_FRAME')
  const [easyName, setEasyName] = useState('')
  const [easyBiayaAuto, setEasyBiayaAuto] = useState(true)
  const [easyPreview, setEasyPreview] = useState('')
  const [easyPreviewBusy, setEasyPreviewBusy] = useState(false)
  const [easyFonts, setEasyFonts] = useState<DesignFontStatus[]>([])
  const [easyFontTarget, setEasyFontTarget] = useState<DesignFontStatus | null>(null)
  const [easyInstalling, setEasyInstalling] = useState(false)
  const [easyConfirm, setEasyConfirm] = useState<'timpa' | 'font' | null>(null)
  const [easyStep, setEasyStep] = useState<'pilih' | 'preview' | 'regen' | 'selesai'>('pilih')
  const [regenProgress, setRegenProgress] = useState<{ done: number; total: number; name: string } | null>(null)
  const [regenResult, setRegenResult] = useState('')
  const regenCancelRef = useRef(false)

  const easyBaseTemplate = (): EventTemplate => {
    if (easyType === type) return draft
    const existing = state.events.find((e) => e.id === eventId)?.templates.find((t) => t.templateType === easyType)
    return existing ? JSON.parse(JSON.stringify(existing)) as EventTemplate : newDraft(eventId, easyType)
  }
  const easyClash = easyFile ? findDesignClash(easyBaseTemplate().layoutConfig?.customDesigns, easyName.trim(), easyFile.name) : undefined
  const easyProblems = easyFile ? templateProblems(easyType, easyMapping) : []
  const easyMissingFonts = easyFonts.filter((f) => !f.ready)

  const refreshEasyFonts = async (layers: PsdLayer[]) => {
    const registry: FontEntry[] = await loadFontRegistry(true).catch(() => [])
    setEasyFonts(checkDesignFonts(layers.map((l) => l.font ?? ''), registry))
  }

  const onEasyFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!/\.psd$/i.test(file.name)) { toast('Gunakan file PSD.', 'error'); return }
    if (file.size > MAX_MASTER_BYTES) { toast('Ukuran file maksimal 20 MB.', 'error'); return }
    setBusy(true)
    try {
      const bytes = await file.arrayBuffer()
      const head = new Uint8Array(bytes.slice(0, 4))
      if (!(head[0] === 0x38 && head[1] === 0x42 && head[2] === 0x50 && head[3] === 0x53)) {
        toast('File bukan PSD asli.', 'error'); return
      }
      const result = readPsdLayers(bytes)
      if (!result.layers.length) { toast('PSD tidak berisi layer.', 'error'); return }
      const bundledMsg = bundledFileClashMessage(file.name)
      if (bundledMsg) { toast(bundledMsg, 'error'); setStatus(bundledMsg); return }
      const mapped = autoMap(result.layers)
      const guessed = guessTemplateType(mapped, result.width, result.height)
      const name = file.name.replace(/\.psd$/i, '').replace(/[-_]+/g, ' ').trim() || 'Desain Baru'
      const base = guessed === type ? draft
        : state.events.find((ev) => ev.id === eventId)?.templates.find((t) => t.templateType === guessed)
      const clash = findDesignClash(base?.layoutConfig?.customDesigns, name, file.name)
      setEasyFile(file)
      setEasyBytes(bytes)
      setEasyLayers(result.layers)
      setEasyMapping(mapped)
      setEasyType(guessed)
      setEasyName(name)
      // Biaya: pertahankan pengaturan desain lama yang tertimpa; desain
      // baru mengikuti default (frame hijau mati, lain hidup).
      setEasyBiayaAuto(biayaAutoFromDisabled(
        clash?.disabledTokens ?? disabledTokensForDesign({ name, file: file.name }),
      ))
      setEasyStep('preview')
      void refreshEasyFonts(result.layers)
    } catch {
      toast('Gagal membaca file PSD.', 'error')
    } finally { setBusy(false) }
  }

  // Preview data contoh dengan font asli desain; biaya mati = tulisan
  // contoh master tampil apa adanya.
  useEffect(() => {
    if (!easyOpen || easyStep !== 'preview' || !easyBytes) return
    let alive = true
    setEasyPreviewBusy(true)
    void (async () => {
      try {
        const ev = state.events.find((e2) => e2.id === eventId)
        const fee = ev?.packages?.length ? Math.min(...ev.packages.map((p) => p.price)) : 20000
        const sample: Record<string, string> = {
          nama_anak: 'Nama Anak', nomor_peserta: '#001', kategori: 'KIDS',
          predikat_juara: 'Best of the Best', tema_event: ev?.theme ?? 'Tema Event',
          tagline: '', usia: 'Usia: 5 tahun 6 bulan', domisili: 'Domisili: Kota Contoh',
          biaya_daftar: formatBiayaRibu(fee),
        }
        const values: Record<string, string> = {}
        for (const [token, layer] of Object.entries(easyMapping)) {
          if (token === 'foto' || token.startsWith('foto_') || !layer) continue
          if (sample[token] !== undefined) values[layer] = sample[token]
        }
        if (values.kategori === undefined) values.kategori = 'KIDS'
        const photos = Object.entries(easyMapping)
          .filter(([token]) => token === 'foto' || token.startsWith('foto_'))
          .map(([, layer]) => ({ layerName: layer, dataUrl: SAMPLE_PHOTO }))
        const disabledLayers = !easyBiayaAuto && easyMapping.biaya_daftar ? [easyMapping.biaya_daftar] : []
        const png = await renderPsdPng(easyBytes.slice(0), values, photos, { disabledLayers })
        if (alive) setEasyPreview(png)
      } catch {
        if (alive) setEasyPreview('')
      } finally {
        if (alive) setEasyPreviewBusy(false)
      }
    })()
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [easyOpen, easyStep, easyBytes, easyMapping, easyBiayaAuto, eventId])

  const onEasyFontFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    const target = easyFontTarget
    setEasyFontTarget(null)
    if (!file || !target) return
    const err = validateFontFile(file.name, file.size)
    if (err) { toast(err, 'error'); return }
    const weight = /extrabold|ultrabold/i.test(target.psdName) ? '800'
      : /semibold|demibold/i.test(target.psdName) ? '600'
        : /bold/i.test(target.psdName) ? '700'
          : /medium/i.test(target.psdName) ? '500' : '400'
    setBusy(true)
    try {
      const arrayBuf = await file.arrayBuffer()
      const format = (file.name.split('.').pop() ?? '').toLowerCase() as FontFormat
      const variable = detectVariableFont(new Uint8Array(arrayBuf), format)
      const res = await gasUploadFont(file.name, target.label, weight, bytesToBase64(new Uint8Array(arrayBuf)))
      await registerLocalFont({ ...res.font, variable }, arrayBuf)
      toast(`Font ${target.label} tersimpan — desain memakai font aslinya. Perangkat lain menyusul sesudah deploy (~2 menit).`)
      await refreshEasyFonts(easyLayers)
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Gagal menyimpan font.', 'error')
    } finally { setBusy(false) }
  }

  const closeEasy = () => {
    setEasyOpen(false)
    setEasyFile(null)
    setEasyBytes(null)
    setEasyPreview('')
    setEasyStep('pilih')
    setRegenProgress(null)
    setRegenResult('')
  }

  const doEasyInstall = async () => {
    if (!easyFile || !easyBytes) return
    const designName = easyName.trim()
    if (!designName) { toast('Isi nama desain dulu.', 'error'); return }
    const base = easyBaseTemplate()
    const clash = findDesignClash(base.layoutConfig?.customDesigns, designName, easyFile.name)
    setEasyInstalling(true)
    try {
      const res = await gasUploadMaster(
        easyFile.name, designName, easyType,
        bytesToBase64(new Uint8Array(easyBytes)),
        clash ? { overwrite: true, replaceFileName: clash.file } : undefined,
      )
      const preserved = clash?.disabledTokens ?? disabledTokensForDesign({ name: designName, file: easyFile.name })
      const disabled = easyMapping.biaya_daftar
        ? disabledWithBiayaAuto(preserved, easyBiayaAuto)
        : preserved
      const ok = await installDesign(
        { id: res.design.id, name: res.design.name, file: res.design.file, custom: true },
        base, false, easyBytes.slice(0), { disabledTokensOverride: disabled },
      )
      setDeployPending({ file: res.design.file, url: res.pagesUrl })
      if (!ok) return
      setType(easyType)
      const targets = easyType === 'PARTICIPANT_FRAME' ? bulkForceTargets(state, eventId) : []
      if (targets.length) {
        setRegenResult('')
        setEasyStep('regen')
      } else {
        setStatus(`Template "${designName}" terpasang dan langsung aktif untuk ${TEMPLATE_TYPE_LABELS[easyType]} event ini.`)
        closeEasy()
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal memasang template.'
      toast(message, 'error')
      setStatus(`Gagal memasang template: ${message}`)
    } finally { setEasyInstalling(false) }
  }

  const startEasyInstall = () => {
    if (easyProblems.length) { toast(easyProblems[0], 'error'); return }
    if (easyClash) { setEasyConfirm('timpa'); return }
    if (easyMissingFonts.length) { setEasyConfirm('font'); return }
    void doEasyInstall()
  }

  const runBulkRegen = async () => {
    regenCancelRef.current = false
    setRegenProgress({ done: 0, total: bulkForceTargets(state, eventId).length, name: '' })
    const res = await forceRegenerateEventFrames(eventId, {
      onProgress: (done, total, name) => setRegenProgress({ done, total, name }),
      shouldContinue: () => !regenCancelRef.current,
    })
    setRegenResult(res.message)
    setEasyStep('selesai')
  }

  // Pasang master PSD desain HASIL UPLOAD untuk jenis template yang
  // sedang dipilih: berkas diambil dari situs itu sendiri
  // (public/templates/<file>), layer dibaca, token dinamis dipetakan
  // otomatis, lalu template disimpan ke server supaya langsung bisa
  // dipakai generate di perangkat mana pun (kunci aset
  // `bundled:<namaFile>` stabil lintas browser; byte-nya diambil dari
  // situs saat generate). Desain bawaan resmi TIDAK dipasang lewat
  // sini — ia mesin prototipe tanpa master PSD.
  const installDesign = async (design: { id: string; name: string; file: string; custom?: boolean }, base: EventTemplate, auto: boolean, bytesOverride?: ArrayBuffer, opts?: { disabledTokensOverride?: string[] }): Promise<boolean> => {
    if (!design.custom || !design.file) {
      toast('Desain bawaan resmi tidak memakai master PSD.', 'error')
      return false
    }
    setBusy(true)
    const fileName = design.file
    const label = TYPES.find((t) => t.id === base.templateType)?.label ?? base.templateType
    const designName = designLabelFor(design, base.layoutConfig)
    let step = 'mengunduh master desain upload dari situs'
    try {
      let buffer: ArrayBuffer
      let localKey: string | undefined
      if (bytesOverride) {
        // Byte dari file yang baru diunggah (belum ter-deploy): simpan
        // lokal supaya perangkat ini langsung bisa generate (§B10).
        step = 'menyimpan master ke browser ini'
        buffer = bytesOverride
        localKey = await saveArtwork(new Blob([buffer], { type: 'image/vnd.adobe.photoshop' }), bytesToDataUrl(buffer, 'image/vnd.adobe.photoshop'))
      } else if (design.custom && base.photopea?.fileName === fileName && base.photopea.assetKey && !isBundledAssetKey(base.photopea.assetKey)) {
        // Desain upload yang byte-nya masih ada di browser ini (belum
        // tentu ter-deploy): pakai byte lokal.
        step = 'memuat master dari browser ini'
        buffer = await loadMasterBytes(base.photopea.assetKey, fileName)
        localKey = base.photopea.assetKey
      } else {
        buffer = await loadSiteMasterBytes(fileName)
      }
      step = 'membaca file PSD'
      const result = readPsdLayers(buffer)
      const layerNames = new Set(result.layers.map((l) => l.name))
      const mapped = Object.fromEntries(
        Object.entries({ ...MASTER_PSD_DEFAULT_LAYERS, ...autoMap(result.layers) })
          .filter(([, layer]) => layerNames.has(layer)),
      )
      const fotoLayer = result.layers.find((l) => l.name === (mapped.foto ?? 'foto'))
      // layoutConfig menyimpan PERSEN (AGENTS.md "koordinat normalized %"):
      // bounds layer PSD (piksel) dikonversi ke persen kanvas. Dulu piksel
      // disimpan mentah sehingga pembaca kanvas membaginya lagi dengan 100
      // dan kotak foto mendarat di luar kanvas (ZIP putih, 2026-12-05).
      // Pembaca (boxToPx di canvasEngine) tetap mentolerir kotak piksel
      // lama yang sudah tersimpan di server.
      const box = fotoLayer
        ? {
          x: Math.round((fotoLayer.bounds.x / result.width) * 10000) / 100,
          y: Math.round((fotoLayer.bounds.y / result.height) * 10000) / 100,
          width: Math.round((fotoLayer.bounds.width / result.width) * 10000) / 100,
          height: Math.round((fotoLayer.bounds.height / result.height) * 10000) / 100,
          shape: 'RECT' as const,
        }
        : { ...base.layoutConfig.photoBox, shape: 'RECT' as const }
      const next: EventTemplate = {
        ...base,
        canvasWidth: result.width,
        canvasHeight: result.height,
        artworkKey: localKey ?? bundledAssetKeyForFile(fileName),
        customBackground: true,
        photopea: {
          assetKey: localKey ?? bundledAssetKeyForFile(fileName),
          layers: mapped,
          photoBounds: { x: box.x, y: box.y, width: box.width, height: box.height },
          fileName,
        },
        // §B10: desain hasil upload dicatat di layoutConfig.customDesigns
        // (beserta mapping-nya) — itulah yang membuat desain muncul di
        // pemilih desain + generate di semua perangkat.
        layoutConfig: {
          ...base.layoutConfig, photoBox: box, designId: design.id,
          ...(design.custom
            ? { customDesigns: [...(base.layoutConfig.customDesigns ?? []).filter((c) => c.id !== design.id), { id: design.id, name: design.name, file: design.file, mapping: mapped, disabledTokens: opts?.disabledTokensOverride ?? (base.layoutConfig.customDesigns ?? []).find((c) => c.id === design.id)?.disabledTokens ?? disabledTokensForDesign(design) }] }
            : {}),
        },
        updatedAt: new Date().toISOString(),
      }
      setLayers(result.layers)
      setMapping(mapped)
      setDraft(next)
      const saveRes = await saveTemplate(next)
      if (!saveRes.ok) {
        setStatus(`Desain ${designName} (${label}) terpasang di browser, tetapi gagal tersimpan ke server: ${saveRes.message}`)
        toast(saveRes.message, 'error')
        return false
      }
      setStatus(`Desain ${designName} (${label}) terpasang — ${result.width}×${result.height}px, ${result.layers.length} layer terbaca, ${Object.keys(mapped).length} token terpetakan & template tersimpan. ${bytesOverride ? 'Master tersimpan di browser ini; deploy ke situs menyusul (~2 menit).' : 'Master tersimpan di situs, jadi Admin di perangkat lain bisa langsung generate tanpa unggah.'}`)
      toast(auto ? `Desain ${designName} terpasang otomatis.` : `Desain ${designName} terpasang & tersimpan.`)
      return true
    } catch (error) {
      const detail = (error as { detail?: string } | null)?.detail
      setStatus(`Gagal memasang desain ${designName} (${label}) pada tahap ${step}: ${error instanceof Error ? error.message : 'kesalahan tidak dikenal'}${detail ? ` (${detail})` : ''}`)
      toast(`Gagal memasang desain ${designName}.`, 'error')
      return false
    } finally { setBusy(false) }
  }

  // Pasang master desain upload AKTIF jenis ini (atau desain yang
  // dipilih lewat pemilih desain). Tanpa designId → desain aktif draft.
  const installBundled = async (auto: boolean, designId?: string) => {
    const design = designById(type, designId, draft.layoutConfig) ?? designForTemplate(draft) ?? defaultDesignForType(type, draft.layoutConfig)
    if (!design) { toast('Tidak ada desain untuk jenis ini.', 'error'); return }
    await installDesign(design, draft, auto)
  }

  // Pilih desain (pemilih "Pilih desain") + SIMPAN sebagai desain
  // aktif kategori ini untuk event ini. Desain bawaan resmi (mesin
  // prototipe): TANPA memasang master; cukup catat designId + simpan.
  // Desain HASIL UPLOAD: pasang master-nya — designId dicatat
  // installDesign.
  const selectDesign = async (designId: string) => {
    const design = designById(type, designId, draft.layoutConfig)
    if (!design) return
    if (draft.layoutConfig?.hiddenDesigns?.includes(designId)) { toast('Desain ini sedang disembunyikan — pulihkan dulu di Kelola Desain.', 'error'); return }
    if (!design.custom && designEngine(design) === 'proto') {
      const next: EventTemplate = {
        ...draft,
        layoutConfig: { ...draft.layoutConfig, designId },
        updatedAt: new Date().toISOString(),
      }
      await persistDesignSettings(next, `Desain ${designLabelFor(design, draft.layoutConfig)} dipilih untuk event ini.`)
      return
    }
    await installDesign(design, draft, false)
  }

  // --- Kelola Desain (rename / sembunyikan / pulihkan varian) ---
  // Semua perubahan disimpan langsung ke server (layoutConfig baris
  // template event ini) — tidak menunggu tombol Simpan Template.
  const [renameTarget, setRenameTarget] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')

  const persistDesignSettings = async (next: EventTemplate, okMessage: string) => {
    setDraft(next)
    const res = await saveTemplate(next)
    if (res.ok) { setStatus(okMessage); toast(okMessage) }
    else { setStatus(`Gagal menyimpan pengaturan desain: ${res.message}`); toast(res.message, 'error') }
  }

  const renameDesign = async (designId: string) => {
    const design = designById(type, designId, draft.layoutConfig)
    if (!design) return
    const name = renameValue.trim()
    const labels = { ...(draft.layoutConfig?.designLabels ?? {}) }
    // Nama kosong / sama dengan nama bawaan = hapus override (pakai bawaan).
    if (!name || name === design.name) delete labels[designId]
    else labels[designId] = name
    const next: EventTemplate = {
      ...draft,
      layoutConfig: { ...draft.layoutConfig, designLabels: labels },
      updatedAt: new Date().toISOString(),
    }
    setRenameTarget(null)
    await persistDesignSettings(next, name && name !== design.name ? `Desain "${design.name}" diganti nama menjadi "${name}".` : `Nama desain "${design.name}" dikembalikan ke nama bawaan.`)
  }

  const hideDesign = async (designId: string) => {
    // Desain bawaan resmi TIDAK PERNAH bisa disembunyikan — selalu ada
    // desain resmi yang bisa dipilih + digenerate.
    const target = designById(type, designId, draft.layoutConfig)
    if (!target?.custom) { toast('Desain bawaan resmi tidak bisa disembunyikan.', 'error'); return }
    const visible = visibleDesignsForType(type, draft.layoutConfig)
    if (visible.length <= 1) { toast('Minimal satu desain harus tetap terlihat.', 'error'); return }
    if (!visible.some((d) => d.id === designId)) return
    const hidden = [...(draft.layoutConfig?.hiddenDesigns ?? []), designId]
    const remaining = visible.filter((d) => d.id !== designId)
    const fallback = remaining[0]!
    const wasActive = designForTemplate(draft)?.id === designId
    const base: EventTemplate = {
      ...draft,
      layoutConfig: { ...draft.layoutConfig, hiddenDesigns: hidden, designId: wasActive ? fallback.id : draft.layoutConfig?.designId },
      updatedAt: new Date().toISOString(),
    }
    // Bila desain upload yang disembunyikan sedang aktif → beralih ke
    // fallback: resmi cukup alihkan designId; upload lain pasang
    // master fallback-nya.
    if (wasActive && (fallback.custom || designEngine(fallback) !== 'proto')) {
      await installDesign(fallback, base, false)
      setStatus(`Desain "${designLabelFor(designById(type, designId, draft.layoutConfig)!, draft.layoutConfig)}" disembunyikan — desain aktif beralih ke "${designLabelFor(fallback, base.layoutConfig)}".`)
    } else if (wasActive) {
      await persistDesignSettings(base, `Desain "${designLabelFor(designById(type, designId, draft.layoutConfig)!, draft.layoutConfig)}" disembunyikan — desain aktif beralih ke "${designLabelFor(fallback, base.layoutConfig)}".`)
    } else {
      await persistDesignSettings(base, `Desain "${designLabelFor(designById(type, designId, draft.layoutConfig)!, draft.layoutConfig)}" disembunyikan dari pemilih desain.`)
    }
  }

  const restoreDesign = async (designId: string) => {
    const design = designById(type, designId, draft.layoutConfig)
    if (!design) return
    const next: EventTemplate = {
      ...draft,
      layoutConfig: { ...draft.layoutConfig, hiddenDesigns: (draft.layoutConfig?.hiddenDesigns ?? []).filter((id) => id !== designId) },
      updatedAt: new Date().toISOString(),
    }
    await persistDesignSettings(next, `Desain "${designLabelFor(design, draft.layoutConfig)}" dipulihkan ke pemilih desain.`)
  }

  // Hapus desain HASIL UPLOAD: hapus dari opsi template ini + hapus
  // file master dari situs (backend menolak bila masih dipakai
  // template lain — file tetap tersimpan untuk template lain, hanya
  // opsi di template ini yang hilang). Desain bawaan resmi TIDAK
  // punya tombol hapus/sembunyikan.
  const deleteDesign = async (designId: string) => {
    const design = designById(type, designId, draft.layoutConfig)
    if (!design || !design.custom) return
    setBusy(true)
    try {
      const customDesigns = (draft.layoutConfig?.customDesigns ?? []).filter((c) => c.id !== designId)
      const wasActive = designForTemplate(draft)?.id === designId
      let hiddenDesigns = [...(draft.layoutConfig?.hiddenDesigns ?? [])]
      let designIdNext = draft.layoutConfig?.designId
      let fallback: ReturnType<typeof designById> | undefined
      if (wasActive) {
        const remaining = visibleDesignsForType(type, { ...draft.layoutConfig, customDesigns }).filter((d) => d.id !== designId)
        fallback = remaining[0]
        if (fallback) designIdNext = fallback.id
        else {
          // Tidak ada desain terlihat tersisa — pulihkan desain bawaan
          // pertama supaya pemilih desain tidak kosong.
          const firstBuiltIn = designsForType(type)[0]
          if (firstBuiltIn) {
            hiddenDesigns = hiddenDesigns.filter((id) => id !== firstBuiltIn.id)
            designIdNext = firstBuiltIn.id
          }
        }
      }
      const next: EventTemplate = {
        ...draft,
        // Bila desain aktif beralih ke desain upload lain, photopea ikut
        // direset ke master fallback — kalau tidak, photopea basi (master
        // desain yang dihapus) diam-diam merender artwork yang salah.
        ...(wasActive && fallback?.custom
          ? { photopea: { assetKey: bundledAssetKeyForFile(fallback.file), layers: fallback.mapping ?? {}, fileName: fallback.file } }
          : {}),
        layoutConfig: { ...draft.layoutConfig, customDesigns, hiddenDesigns, designId: designIdNext },
        updatedAt: new Date().toISOString(),
      }
      if (wasActive && fallback) {
        // Desain aktif beralih (ke resmi atau upload lain; photopea
        // upload fallback sudah direset di `next` di atas supaya tidak
        // basi menunjuk master desain yang dihapus).
        await persistDesignSettings(next, `Desain "${designLabelFor(design, draft.layoutConfig)}" dihapus — desain aktif beralih ke "${designLabelFor(fallback, next.layoutConfig)}".`)
      } else {
        await persistDesignSettings(next, `Desain "${designLabelFor(design, draft.layoutConfig)}" dihapus dari template ini.`)
      }
      // Hapus file dari situs — backend menolak bila masih dipakai
      // template lain; itu BUKAN kegagalan: opsi di template ini sudah
      // hilang, file tetap ada untuk template lain.
      try {
        await gasDeleteMaster(design.file)
        setStatus(`Desain "${designLabelFor(design, draft.layoutConfig)}" dihapus — file master ${design.file} juga dihapus dari situs.`)
        toast('Desain dihapus.')
      } catch (error) {
        const msg = error instanceof Error ? error.message : ''
        if (msg.includes('masih dipakai')) {
          setStatus(`Desain "${designLabelFor(design, draft.layoutConfig)}" dihapus dari template ini. File master tetap tersimpan di situs karena masih dipakai template lain.`)
        } else {
          setStatus(`Desain dihapus dari template ini, tetapi file master ${design.file} gagal dihapus dari situs: ${msg || 'kesalahan tidak dikenal'}.`)
          toast('File master gagal dihapus dari situs.', 'error')
        }
      }
    } finally { setBusy(false) }
  }

  const useSample = () => { void installBundled(false) }

  // Pemasangan otomatis sekali per event: desain HASIL UPLOAD yang
  // aktif tetapi master-nya belum terpasang di draft dipasangi dari
  // situs agar langsung bisa generate. Desain bawaan resmi tidak
  // pernah dipasang apa pun (mesin prototipe).
  const bundledTriedRef = useRef<Set<string>>(new Set())
  useEffect(() => {
    if (!eventId || busy) return
    const active = designForTemplate(draft)
    if (!active?.custom) return
    if (draft !== loadedDraftRef.current) return
    if (draft.eventId !== eventId || draft.templateType !== type) return
    const key = `${eventId}:${type}:${active.id}`
    if (bundledTriedRef.current.has(key)) return
    if (draft.photopea?.fileName === active.file && draft.photopea?.assetKey) return
    bundledTriedRef.current.add(key)
    void installBundled(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId, type, draft])

  const readLayers = async () => {
    const key = draft.photopea?.assetKey ?? draft.artworkKey
    if (!key) { toast('Upload master PSD dulu.', 'error'); return }
    setBusy(true)
    try {
      const result = readPsdLayers(await loadMasterBytes(key, draft.photopea?.fileName ?? (activeDesign?.custom ? activeDesign.file : undefined)))
      const mapped = autoMap(result.layers)
      setLayers(result.layers)
      setMapping((prev) => ({ ...mapped, ...prev }))
      setDraft((d) => ({ ...d, canvasWidth: result.width, canvasHeight: result.height }))
      setStatus(result.layers.length
        ? `${Object.keys(mapped).length} token otomatis terpetakan dari ${result.layers.length} layer.`
        : 'Tidak ada layer terbaca.')
      toast(result.layers.length ? `${Object.keys(mapped).length} token terpetakan otomatis.` : 'Layer tidak ditemukan.', result.layers.length ? 'success' : 'error')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Gagal membaca PSD.')
      toast('Gagal membaca PSD.', 'error')
    } finally { setBusy(false) }
  }

  const changeMap = (token: string, layerName: string) => {
    setMapping((prev) => {
      const next = { ...prev }
      if (layerName) next[token] = layerName
      else delete next[token]
      return next
    })
  }

  // Saklar token per desain upload: token mati = mesin tidak mengganti
  // nilainya, teks contoh master tampil apa adanya. Disimpan bersama
  // desain di layoutConfig.customDesigns[].disabledTokens (pola sama
  // dengan mapping) dan langsung disimpan ke server saat saklar diubah.
  const disabledTokens = disabledTokensForDesign(activeDesign)
  const toggleToken = async (token: string, enabled: boolean) => {
    if (!activeDesign?.custom) return
    const nextDisabled = enabled
      ? disabledTokens.filter((t) => t !== token)
      : [...new Set([...disabledTokens, token])]
    const customDesigns = (draft.layoutConfig?.customDesigns ?? []).map((c) =>
      c.id === activeDesign.id ? { ...c, disabledTokens: nextDisabled } : c)
    const next: EventTemplate = {
      ...draft,
      layoutConfig: { ...draft.layoutConfig, customDesigns },
      updatedAt: new Date().toISOString(),
    }
    setDraft(next)
    const res = await saveTemplate(next)
    toast(res.ok
      ? `Token ${TOKEN_TOGGLES.find((t) => t.token === token)?.label ?? token} ${enabled ? 'dihidupkan — diganti data peserta' : 'dimatikan — teks contoh master tampil apa adanya'}.`
      : res.message, res.ok ? 'success' : 'error')
  }

  // A2: simpan template menunggu konfirmasi server sebelum toast sukses —
  // klaim "dipublikasikan ke ruang Admin" hanya tampil bila server
  // mengonfirmasi (mode GAS) atau penyimpanan lokal berhasil.
  // Frame Peserta (mesin prototipe): simpan draft apa adanya — tanpa
  // photopea/mapping (tidak ada master; layoutConfig membawa designId,
  // layerFonts per unit, dan photoBox 1254×1254).
  const save = async () => {
    if (type === 'PARTICIPANT_FRAME' || (designForTemplate(draft) && designEngine(designForTemplate(draft)!) === 'proto')) {
      const next: EventTemplate = { ...draft, updatedAt: new Date().toISOString() }
      setDraft(next)
      const res = await saveTemplate(next)
      toast(res.message, res.ok ? 'success' : 'error')
      return
    }
    const photoLayer = mapping.foto
    const photoBox = layers.find((l) => l.name === photoLayer)?.bounds
    // Persen, bukan piksel mentah (lihat installDesign di atas).
    const box = photoBox
      ? {
        x: Math.round((photoBox.x / draft.canvasWidth) * 10000) / 100,
        y: Math.round((photoBox.y / draft.canvasHeight) * 10000) / 100,
        width: Math.round((photoBox.width / draft.canvasWidth) * 10000) / 100,
        height: Math.round((photoBox.height / draft.canvasHeight) * 10000) / 100,
        shape: draft.layoutConfig.photoBox.shape,
      }
      : draft.layoutConfig.photoBox
    const next: EventTemplate = {
      ...draft,
      artworkKey: draft.photopea?.assetKey ?? draft.artworkKey,
      customBackground: true,
      photopea: { ...(draft.photopea ?? { assetKey: draft.artworkKey ?? '' }), layers: mapping, photoBounds: box },
      layoutConfig: { ...draft.layoutConfig, photoBox: box },
      updatedAt: new Date().toISOString(),
    }
    setDraft(next)
    const res = await saveTemplate(next)
    toast(res.message, res.ok ? 'success' : 'error')
  }

  const testOne = async () => {
    // BUG-6 (uji live 2026-12-05): guard lama menggabungkan dua syarat
    // dalam satu pesan ("Butuh master + 1 peserta approved.") — padahal
    // master sudah ada dan peserta approved pun ada, hanya saja tidak ada
    // yang berfoto (data uji tanpa foto). Pesan kini menyebut syarat yang
    // sebenarnya kurang (lihat testOneBlocker).
    // Frame Peserta (mesin prototipe): tanpa master — cukup 1 peserta
    // approved berfoto; render PNG + PSD lewat mesin baru, lalu unduh.
    // Desain hasil upload (§B10) memakai jalur lama di bawah (master PSD).
    const frameDesign = designForTemplate(draft)
    if (type === 'PARTICIPANT_FRAME' && (!frameDesign || designEngine(frameDesign) === 'proto')) {
      const approved = state.registrations.filter((r) => r.eventId === eventId && isApprovedStatus(r.status))
      const withPhoto = approved.filter((r) => r.photos.length).length
      const blocker = testOneBlocker(true, approved.length, withPhoto)
      if (blocker) { toast(blocker, 'error'); return }
      const registration = approved.find((r) => r.photos.length)!
      await save()
      setBusy(true); setStatus('Menguji generate 1 peserta...')
      try {
        const [resolvedReg] = await resolveRegistrationPhotos([registration])
        const reg = resolvedReg ?? registration
        const firstPhoto = reg.photos[0]
        if (!firstPhoto?.rawPhotoUrl) throw new Error('Foto peserta tidak bisa dimuat.')
        const testEvent = state.events.find((e) => e.id === eventId) ?? null
        // Input dari baris bersama — token uji sama persis generate.
        const handle = await createProtoFrame(document.createElement('canvas'), frameInputFromRow(draft, {
          key: reg.id, registrationId: reg.id, title: reg.childFullName,
          values: valuesOf(reg, state, reg.childFullName),
          photos: [firstPhoto.rawPhotoUrl],
        }, {
          eventLabel: testEvent ? `Event Ke-${testEvent.eventNumber}` : undefined,
          prizes: state.prizes.filter((p) => p.eventId === eventId),
          event: testEvent,
        }))
        let pngDataUrl: string
        let psdBytes: ArrayBuffer
        try {
          pngDataUrl = exportProtoPng(handle)
          psdBytes = buildProtoPsd(handle)
        } finally {
          handle.dispose()
        }
        const safeName = registration.childFullName.replace(/[^a-z0-9]+/gi, '-')
        setPreview(pngDataUrl)
        downloadDataUrl(pngDataUrl, `uji-${safeName}.png`)
        downloadDataUrl(bytesToDataUrl(psdBytes, 'image/vnd.adobe.photoshop'), `uji-${safeName}.psd`)
        setStatus(`Uji selesai — unduhan PNG & PSD untuk ${registration.childFullName} sudah dimulai. Cek folder unduhan perangkat ini.`)
        toast('Uji generate selesai — unduhan PNG & PSD dimulai.')
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'Gagal menguji generate.')
        toast('Gagal menguji generate.', 'error')
      } finally { setBusy(false) }
      return
    }
    // Poster Pemenang bawaan (Fase 2): uji mesin baru tanpa master.
    if (type === 'WINNER_SINGLE_FRAME' && frameDesign && designEngine(frameDesign) === 'proto') {
      const approved = state.registrations.filter((r) => r.eventId === eventId && isApprovedStatus(r.status))
      const withPhoto = approved.filter((r) => r.photos.length).length
      const blocker = testOneBlocker(true, approved.length, withPhoto)
      if (blocker) { toast(blocker, 'error'); return }
      const registration = approved.find((r) => r.photos.length)!
      await save()
      setBusy(true); setStatus('Menguji generate poster 1 peserta...')
      try {
        const [resolvedReg] = await resolveRegistrationPhotos([registration])
        const reg = resolvedReg ?? registration
        const firstPhoto = reg.photos[0]
        if (!firstPhoto?.rawPhotoUrl) throw new Error('Foto peserta tidak bisa dimuat.')
        const testEvent = state.events.find((e) => e.id === eventId) ?? null
        const handle = await createProtoPoster(document.createElement('canvas'), {
          photoDataUrl: firstPhoto.rawPhotoUrl,
          name: reg.childFullName,
          predicate: 'Best of the Best',
          nomor: `#${padNumber(reg.participantNumber ?? 0)}`,
          kategori: reg.category,
          tema: testEvent?.theme ?? '',
          usia: reg.ageDisplay ? `Usia : ${reg.ageDisplay}` : '',
          domisili: reg.domicile ? `Domisili : ${reg.domicile}` : '',
          layerFonts: draft.layoutConfig?.layerFonts,
        })
        let pngDataUrl: string
        let psdBytes: ArrayBuffer
        try {
          pngDataUrl = exportPosterPng(handle)
          psdBytes = buildPosterPsd(handle)
        } finally {
          handle.dispose()
        }
        const safeName = registration.childFullName.replace(/[^a-z0-9]+/gi, '-')
        setPreview(pngDataUrl)
        downloadDataUrl(pngDataUrl, `uji-poster-${safeName}.png`)
        downloadDataUrl(bytesToDataUrl(psdBytes, 'image/vnd.adobe.photoshop'), `uji-poster-${safeName}.psd`)
        setStatus(`Uji poster selesai — unduhan PNG & PSD untuk ${registration.childFullName} sudah dimulai.`)
        toast('Uji generate poster selesai — unduhan PNG & PSD dimulai.')
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'Gagal menguji generate poster.')
        toast('Gagal menguji generate poster.', 'error')
      } finally { setBusy(false) }
      return
    }
    // Grid 20 bawaan (Fase 3 Tahap B): uji mesin baru tanpa master —
    // foto peserta approved mengisi sel maks 20 (kurang dari 20 = sel
    // kosong, bukan foto contoh master).
    if (isGridType(type) && frameDesign && designEngine(frameDesign) === 'proto') {
      const gridType = type
      const approved = state.registrations.filter((r) => r.eventId === eventId && isApprovedStatus(r.status))
      const withPhoto = approved.filter((r) => r.photos.length).length
      const blocker = testOneBlocker(true, approved.length, withPhoto)
      if (blocker) { toast(blocker, 'error'); return }
      await save()
      setBusy(true); setStatus('Menguji generate grid...')
      try {
        const resolved = await resolveRegistrationPhotos(approved.filter((r) => r.photos.length).slice(0, 20))
        const photoDataUrls = resolved.map((r) => r.photos[0]?.rawPhotoUrl ?? '').filter(Boolean)
        if (!photoDataUrls.length) throw new Error('Foto peserta tidak bisa dimuat.')
        const testEvent = state.events.find((e) => e.id === eventId) ?? null
        const { rows: gridRows } = buildRowsDetailed(state, eventId, gridType)
        const gridRow: AssetRow = gridRows[0]
          ? { ...gridRows[0], photos: photoDataUrls }
          : { key: gridType, title: GRID_DEFS[gridType].defaultTitle, values: { tema_event: testEvent?.theme ?? '' }, photos: photoDataUrls }
        const { handle } = await createProtoGrid(document.createElement('canvas'), gridType,
          gridInputFromRow(gridType, gridRow, { event: testEvent }, draft))
        let pngDataUrl: string
        let psdBytes: ArrayBuffer
        try {
          pngDataUrl = exportGridPng(handle)
          psdBytes = buildGridPsd(handle)
        } finally {
          handle.dispose()
        }
        const base = gridType === 'GRID_20_VOUCHER' ? 'uji-grid-voucher' : 'uji-grid-golden-ticket'
        setPreview(pngDataUrl)
        downloadDataUrl(pngDataUrl, `${base}.png`)
        downloadDataUrl(bytesToDataUrl(psdBytes, 'image/vnd.adobe.photoshop'), `${base}.psd`)
        setStatus(`Uji grid selesai (${photoDataUrls.length} foto) — unduhan PNG & PSD sudah dimulai.`)
        toast('Uji generate grid selesai — unduhan PNG & PSD dimulai.')
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'Gagal menguji generate grid.')
        toast('Gagal menguji generate grid.', 'error')
      } finally { setBusy(false) }
      return
    }
    // E-Sertifikat + Stiker Piala bawaan (Fase 3): uji mesin baru tanpa
    // master. Sertifikat boleh tanpa foto; stiker wajib foto.
    if (isAwardType(type) && frameDesign && designEngine(frameDesign) === 'proto') {
      const awardType = type
      const approved = state.registrations.filter((r) => r.eventId === eventId && isApprovedStatus(r.status))
      const withPhoto = approved.filter((r) => r.photos.length).length
      const blocker = testOneBlocker(true, approved.length, AWARD_DEFS[awardType].photoRequired ? withPhoto : approved.length)
      if (blocker) { toast(blocker, 'error'); return }
      const registration = (AWARD_DEFS[awardType].photoRequired ? approved.find((r) => r.photos.length) : approved[0])!
      await save()
      setBusy(true); setStatus('Menguji generate 1 peserta...')
      try {
        const [resolvedReg] = await resolveRegistrationPhotos([registration])
        const reg = resolvedReg ?? registration
        const firstPhoto = reg.photos[0]
        if (AWARD_DEFS[awardType].photoRequired && !firstPhoto?.rawPhotoUrl) throw new Error('Foto peserta tidak bisa dimuat.')
        const testEvent = state.events.find((e) => e.id === eventId) ?? null
        const handle = await createProtoAward(document.createElement('canvas'), awardType, {
          photoDataUrl: firstPhoto?.rawPhotoUrl,
          name: reg.childFullName,
          predicate: awardType === 'E_CERTIFICATE' ? 'Peserta' : 'Juara Umum',
          nomor: `#${padNumber(reg.participantNumber ?? 0)}`,
          kategori: reg.category,
          tema: testEvent?.theme ?? '',
          usia: reg.ageDisplay ? `Usia : ${reg.ageDisplay}` : '',
          domisili: reg.domicile ? `Domisili : ${reg.domicile}` : '',
          tanggal: formatTanggalSertifikat(testEvent?.announcementDate),
          eventLabel: testEvent ? `Event Ke-${testEvent.eventNumber}` : undefined,
          layerFonts: draft.layoutConfig?.layerFonts,
        })
        let pngDataUrl: string
        let psdBytes: ArrayBuffer
        try {
          pngDataUrl = exportAwardPng(handle)
          psdBytes = buildAwardPsd(handle)
        } finally {
          handle.dispose()
        }
        const safeName = registration.childFullName.replace(/[^a-z0-9]+/gi, '-')
        setPreview(pngDataUrl)
        downloadDataUrl(pngDataUrl, `uji-${awardType.toLowerCase()}-${safeName}.png`)
        downloadDataUrl(bytesToDataUrl(psdBytes, 'image/vnd.adobe.photoshop'), `uji-${awardType.toLowerCase()}-${safeName}.psd`)
        setStatus(`Uji selesai — unduhan PNG & PSD untuk ${registration.childFullName} sudah dimulai.`)
        toast('Uji generate selesai — unduhan PNG & PSD dimulai.')
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'Gagal menguji generate.')
        toast('Gagal menguji generate.', 'error')
      } finally { setBusy(false) }
      return
    }
    // Banner/slide bawaan (Fase 3 Tahap C): uji mesin baru tanpa
    // master dan tanpa peserta — data event asli.
    if (isBannerType(type) && frameDesign && designEngine(frameDesign) === 'proto') {
      const bannerType = type
      await save()
      setBusy(true); setStatus('Menguji generate banner/slide...')
      try {
        const testEvent = state.events.find((e) => e.id === eventId) ?? null
        const { rows: bannerRows } = buildRowsDetailed(state, eventId, bannerType)
        const bannerRow: AssetRow = bannerRows[0] ?? {
          key: bannerType, title: bannerType, values: { tema_event: testEvent?.theme ?? '' }, photos: [],
        }
        const handle = await createProtoBanner(document.createElement('canvas'), bannerType,
          bannerInputFromRow(bannerType, bannerRow, {
            event: testEvent, prizes: state.prizes.filter((p) => p.eventId === eventId),
          }, draft))
        let pngDataUrl: string
        let psdBytes: ArrayBuffer
        try {
          pngDataUrl = exportBannerPng(handle)
          psdBytes = buildBannerPsd(handle)
        } finally {
          handle.dispose()
        }
        const base = `uji-${bannerType.toLowerCase().replace(/_/g, '-')}`
        setPreview(pngDataUrl)
        downloadDataUrl(pngDataUrl, `${base}.png`)
        downloadDataUrl(bytesToDataUrl(psdBytes, 'image/vnd.adobe.photoshop'), `${base}.psd`)
        setStatus('Uji banner/slide selesai — unduhan PNG & PSD sudah dimulai.')
        toast('Uji generate banner/slide selesai — unduhan PNG & PSD dimulai.')
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'Gagal menguji generate banner/slide.')
        toast('Gagal menguji generate banner/slide.', 'error')
      } finally { setBusy(false) }
      return
    }
    const key = draft.photopea?.assetKey ?? draft.artworkKey
    const approved = state.registrations.filter((r) => r.eventId === eventId && isApprovedStatus(r.status))
    const withPhoto = approved.filter((r) => r.photos.length).length
    const blocker = testOneBlocker(!!key, approved.length, withPhoto)
    if (blocker) { toast(blocker, 'error'); return }
    // Tidak terjangkau: testOneBlocker sudah menolak master kosong — baris
    // ini hanya penyempitan tipe agar `key` terbaca `string` di bawah.
    if (!key) return
    const registration = approved.find((r) => r.photos.length)!
    await save()
    setBusy(true); setStatus('Menguji generate 1 peserta (render lokal, tanpa Photopea)...')
    try {
      const values: Record<string, string> = {}
      for (const [token, layer] of Object.entries(mapping)) {
        if (token === 'foto' || !layer) continue
        if (token === 'nama_anak') values[layer] = registration.childFullName
        else if (token === 'nomor_peserta') values[layer] = `#${String(registration.participantNumber ?? 0).padStart(3, '0')}`
        else if (token === 'kategori') values[layer] = registration.category
        else if (token === 'predikat_juara') values[layer] = 'Peserta'
        else if (token === 'tema_event') values[layer] = state.events.find((e) => e.id === eventId)?.theme ?? ''
        else if (token === 'usia') values[layer] = registration.ageDisplay ? `Usia : ${registration.ageDisplay}` : ''
        else if (token === 'domisili') values[layer] = registration.domicile ? `Domisili : ${registration.domicile}` : ''
        else if (token === 'biaya_daftar') values[layer] = formatBiayaRibu(
          state.events.find((e) => e.id === eventId)?.packages.find((p) => p.id === registration.packageId)?.price
            ?? registration.finalAmount ?? registration.originalAmount ?? 0,
        )
      }
      if (values.kategori === undefined) values.kategori = registration.category // nomor berkode "001-K"
      // C3: foto di-resolve dulu lewat proksi getPhoto (mode GAS:
      // rawPhotoUrl kosong) sebelum dipakai generate uji.
      const [resolvedReg] = await resolveRegistrationPhotos([registration])
      const reg = resolvedReg ?? registration
      const firstPhoto = reg.photos[0]
      const photoList = photoSlots.length
        ? photoSlots.map((slot, i) => ({ layerName: mapping[slot] ?? slot, dataUrl: reg.photos[i]?.rawPhotoUrl ?? firstPhoto?.rawPhotoUrl ?? '' }))
        : mapping.foto && firstPhoto
          ? [{ layerName: mapping.foto, dataUrl: firstPhoto.rawPhotoUrl }]
          : []
      // Satu parse master menghasilkan PNG (dirender lokal) + PSD editable;
      // keduanya langsung diunduh sebagai bukti uji berhasil sampai download.
      // §B10: PSD desain upload disintesis Txt2-nya (seperti mesin prototipe).
      const { psdBytes, pngBytes } = await generateDesign(await loadMasterBytes(key, draft.photopea?.fileName ?? (frameDesign?.custom ? frameDesign.file : undefined)), values, photoList, { fontOverrides: draft.layoutConfig?.layerFonts, ...(designForTemplate(draft)?.custom ? { synthesizeTxt2: true } : {}) })
      const safeName = registration.childFullName.replace(/[^a-z0-9]+/gi, '-')
      setPreview(bytesToDataUrl(pngBytes, 'image/png'))
      downloadDataUrl(bytesToDataUrl(pngBytes, 'image/png'), `uji-${safeName}.png`)
      downloadDataUrl(bytesToDataUrl(psdBytes, 'image/vnd.adobe.photoshop'), `uji-${safeName}.psd`)
      setStatus(`Uji selesai — unduhan PNG & PSD untuk ${registration.childFullName} sudah dimulai. Cek folder unduhan perangkat ini.`)
      toast('Uji generate selesai — unduhan PNG & PSD dimulai.')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Gagal menguji generate.')
      toast('Gagal menguji generate.', 'error')
    } finally { setBusy(false) }
  }

  if (typeof window === 'undefined') {
    return (
      <Card>
        <SectionTitle title="Pembuat Template Visual" subtitle="15 jenis template · desain bawaan resmi tanpa master PSD, desain unggahan memakai master PSD + pemetaan layer" />
        <p className="text-sm text-slate-500">Token teks dinamis: {TOKENS.filter((t) => t.key !== 'foto').map((t) => `{{${t.key}}}`).join(', ')}. Pratinjau langsung tersedia di browser.</p>
      </Card>
    )
  }

  return (
    <div className="space-y-2" data-fokus="template-designer">
      <Card dense>
        <SectionTitle dense title="Pembuat Template Visual" subtitle="15 jenis template · desain bawaan resmi tanpa master PSD; desain unggahan master PSD + pemetaan layer" action={
          <div className="flex w-full gap-2">
            <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="min-w-0 flex-1">
              {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
            </Select>
            <Select value={type} onChange={(e) => setType(e.target.value as EventTemplate['templateType'])} className="min-w-0 flex-1">
              {TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </Select>
          </div>
        } />
      </Card>


      <Card dense>
        {!easyOpen ? (
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-700">Tambah Template</p>
              <p className="text-[11px] leading-relaxed text-slate-500">Pilih file PSD, lihat contohnya, tekan Pasang. Selesai — langsung aktif.</p>
            </div>
            <Button onClick={() => { setEasyOpen(true); setEasyStep('pilih') }} disabled={busy}><FileUp size={15} /> Tambah Template</Button>
          </div>
        ) : (
          <div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-700">Tambah Template</p>
              <Button size="sm" variant="ghost" onClick={closeEasy} disabled={easyInstalling || !!regenProgress}>Tutup</Button>
            </div>
            <input ref={easyRef} type="file" accept=".psd" hidden onChange={onEasyFile} />
            <input ref={easyFontRef} type="file" accept=".ttf,.otf,.woff,.woff2" hidden onChange={onEasyFontFile} />
            {easyStep === 'pilih' && (
              <div className="mt-2">
                <p className="text-[11px] leading-relaxed text-slate-500">Langkah 1 dari 3 — pilih file PSD desain yang sudah editable. Jenis template-nya ditebak otomatis dari isinya.</p>
                <Button className="mt-2 w-full" onClick={() => easyRef.current?.click()} disabled={busy}>
                  {busy ? <Loader2 size={15} className="animate-spin" /> : <FileUp size={15} />} Pilih File PSD
                </Button>
              </div>
            )}
            {easyStep === 'preview' && easyFile && (
              <div className="mt-2 space-y-2">
                <p className="text-[11px] leading-relaxed text-slate-500">Langkah 2 dari 3 — ini contoh tampilannya dengan data peserta contoh. Periksa, lalu tekan Pasang.</p>
                <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                  {easyPreview
                    ? <img src={easyPreview} alt="Contoh tampilan template" className="mx-auto max-h-[52dvh] w-auto max-w-full object-contain" />
                    : <p className="px-3 py-10 text-center text-xs text-slate-500">{easyPreviewBusy ? 'Menyiapkan contoh…' : 'Contoh belum bisa ditampilkan.'}</p>}
                  {easyMissingFonts.length > 0 && (
                    <p className="absolute inset-x-0 bottom-0 bg-amber-500/95 px-3 py-1.5 text-center text-[11px] font-bold text-white">Font belum ada — tampilan contoh ini belum final</p>
                  )}
                </div>
                <label className="block">
                  <span className="text-[11px] font-semibold text-slate-600">Nama desain</span>
                  <Input className="mt-1 w-full" value={easyName} onChange={(e) => setEasyName(e.target.value)} placeholder="mis. Hijau Candid" />
                </label>
                <label className="block">
                  <span className="text-[11px] font-semibold text-slate-600">Jenis template</span>
                  <Select className="mt-1 w-full" value={easyType} onChange={(e) => setEasyType(e.target.value as EventTemplate['templateType'])}>
                    {TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                  </Select>
                  <span className="mt-1 block text-[10px] text-slate-500">Ditebak otomatis dari isi file — ganti bila keliru.</span>
                </label>
                {easyMapping.biaya_daftar && (
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-2">
                    <span className="text-[11px] font-semibold text-slate-700">Biaya berubah otomatis mengikuti harga paket?</span>
                    <span className="flex shrink-0 gap-1">
                      <Button size="sm" variant={easyBiayaAuto ? undefined : 'ghost'} onClick={() => setEasyBiayaAuto(true)}>Ya</Button>
                      <Button size="sm" variant={!easyBiayaAuto ? undefined : 'ghost'} onClick={() => setEasyBiayaAuto(false)}>Tidak</Button>
                    </span>
                  </div>
                )}
                {easyFonts.length > 0 && (
                  <div className="rounded-lg bg-slate-50 px-2.5 py-2">
                    <p className="text-[11px] font-semibold text-slate-700">Font desain</p>
                    <div className="mt-1 space-y-1">
                      {easyFonts.map((f) => (
                        <div key={f.psdName} className="flex flex-wrap items-center gap-2">
                          <span className="min-w-0 flex-1 text-[11px] text-slate-600">
                            {f.label} — {f.ready
                              ? <span className="font-semibold text-emerald-700">siap, tampil seperti aslinya</span>
                              : <span className="font-semibold text-amber-700">belum ada, akan diganti {f.substitute}</span>}
                          </span>
                          {!f.ready && (
                            <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setEasyFontTarget(f); easyFontRef.current?.click() }}>
                              Tambah font ini
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                    {easyMissingFonts.length > 0 && (
                      <p className="mt-1 text-[10px] leading-relaxed text-amber-700">Upload file font aslinya (.ttf/.otf/.woff2) supaya desain tidak berubah. Font tersimpan dan dipakai di semua hasil generate.</p>
                    )}
                  </div>
                )}
                {easyProblems.map((problem) => (
                  <p key={problem} className="rounded-lg bg-rose-50 px-2.5 py-2 text-[11px] leading-relaxed text-rose-700">
                    {problem} Perbaiki lewat bagian Petakan Token di bawah, atau kirim file-nya untuk dibikin editable dulu.
                  </p>
                ))}
                {easyClash && (
                  <p className="rounded-lg bg-amber-50 px-2.5 py-2 text-[11px] leading-relaxed text-amber-800">
                    Desain “{easyClash.name}” sudah ada — Pasang akan menimpa versi lamanya. Pengaturan yang sudah ada dipertahankan, tidak jadi desain dobel.
                  </p>
                )}
                {githubPatSet === false && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-2">
                    <p className="text-[11px] leading-relaxed text-amber-800">Token GitHub belum diatur — pasang template butuh token sekali simpan.</p>
                    <label className="mt-2 block">
                      <span className="text-[11px] font-semibold text-slate-600">Token GitHub</span>
                      <Input className="mt-1 w-full" type="password" autoComplete="off" value={githubPatInput} onChange={(e) => setGithubPatInput(e.target.value)} placeholder="github_pat_…" />
                    </label>
                    <div className="mt-2">
                      <Button size="sm" onClick={() => void saveGithubPat()} disabled={savingGithubPat || !githubPatInput.trim()}>{savingGithubPat ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Simpan Token</Button>
                    </div>
                  </div>
                )}
                <div className="flex gap-2">
                  <Button className="min-w-0 flex-1" onClick={startEasyInstall} disabled={easyInstalling || !easyName.trim() || easyProblems.length > 0 || githubPatSet === false}>
                    {easyInstalling ? <Loader2 size={15} className="animate-spin" /> : null} Pasang
                  </Button>
                  <Button variant="ghost" onClick={() => easyRef.current?.click()} disabled={easyInstalling || busy}>Ganti file</Button>
                </div>
              </div>
            )}
            {easyStep === 'regen' && (
              <div className="mt-2 space-y-2">
                <p className="text-sm font-semibold text-slate-700">Template terpasang dan langsung aktif.</p>
                {!regenProgress ? (
                  <>
                    <p className="text-[11px] leading-relaxed text-slate-500">
                      Generate ulang frame {bulkForceTargets(state, eventId).length} peserta lama pakai template ini? Frame lama mereka ditimpa hasil baru, status posting tidak berubah.
                    </p>
                    <div className="flex gap-2">
                      <Button className="min-w-0 flex-1" onClick={() => void runBulkRegen()}>Ya, generate ulang</Button>
                      <Button variant="ghost" onClick={closeEasy}>Tidak</Button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="text-[11px] text-slate-600">
                      Membuat ulang {regenProgress.done} dari {regenProgress.total} peserta{regenProgress.name ? ` — ${regenProgress.name}` : ''}…
                    </p>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full bg-emerald-600 transition-all" style={{ width: `${regenProgress.total ? Math.round((regenProgress.done / regenProgress.total) * 100) : 0}%` }} />
                    </div>
                    <Button variant="ghost" className="w-full" onClick={() => { regenCancelRef.current = true }}>Batalkan</Button>
                  </>
                )}
              </div>
            )}
            {easyStep === 'selesai' && (
              <div className="mt-2 space-y-2">
                <p className="rounded-lg bg-emerald-50 px-2.5 py-2 text-[11px] leading-relaxed text-emerald-800">{regenResult}</p>
                <Button className="w-full" onClick={closeEasy}>Selesai</Button>
              </div>
            )}
            <ConfirmDialog
              open={easyConfirm === 'timpa'}
              title="Timpa desain lama?"
              message={easyClash ? `Desain "${easyClash.name}" versi lama diganti file baru ini. Pengaturan yang sudah ada dipertahankan.` : ''}
              confirmLabel="Ya, timpa"
              onConfirm={() => {
                setEasyConfirm(null)
                if (easyMissingFonts.length) setEasyConfirm('font')
                else void doEasyInstall()
              }}
              onClose={() => setEasyConfirm(null)}
            />
            <ConfirmDialog
              open={easyConfirm === 'font'}
              title="Font desain belum ada"
              message={`Font ${easyMissingFonts.map((f) => f.label).join(', ')} belum tersedia, jadi tulisan akan diganti ${easyMissingFonts[0]?.substitute ?? 'font pengganti'} dan desain berubah dari aslinya. Tambah font aslinya dulu, atau tetap pasang dengan font pengganti?`}
              confirmLabel="Tetap pasang, ganti font"
              danger
              onConfirm={() => { setEasyConfirm(null); void doEasyInstall() }}
              onClose={() => setEasyConfirm(null)}
            />
          </div>
        )}
      </Card>

      <div className="grid gap-2 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-2">
          <Card dense>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-700">Master Desain</p>
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="ghost" onClick={() => masterRef.current?.click()} disabled={busy || uploadingMaster}><FileUp size={14} /> Cara lama</Button>
                {!hideMasterTools && (
                  <>
                    <Button size="sm" variant="ghost" onClick={useSample} disabled={busy}><FileUp size={14} /> Pasang Master Upload</Button>
                    <Button size="sm" onClick={readLayers} disabled={busy || !draft.photopea?.assetKey}>{busy ? <Loader2 size={14} className="animate-spin" /> : <ArrowUpFromLine size={14} />} Baca Layer</Button>
                  </>
                )}
              </div>
            </div>
            <input ref={masterRef} type="file" accept=".psd" hidden onChange={onUploadMasterFile} />
            {uploadFile && (
              <div className="mb-2 rounded-xl border border-brand-200 bg-brand-50/50 p-3">
                <p className="text-xs font-semibold text-slate-700">Unggah master PSD baru</p>
                <p className="mt-0.5 text-[11px] text-slate-500">{uploadFile.name} · {(uploadFile.size / 1024 / 1024).toFixed(1)} MB · layer sudah terbaca, siap diunggah ke situs.</p>
                <label className="mt-2 block">
                  <span className="text-[11px] font-semibold text-slate-600">Nama desain</span>
                  <Input className="mt-1 w-full" value={uploadName} onChange={(e) => setUploadName(e.target.value)} placeholder="mis. Biru Langit" />
                </label>
                {githubPatSet === false && (
                  <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2">
                    <p className="text-[11px] leading-relaxed text-amber-800">Token GitHub belum diatur — unggah master butuh token sekali simpan. Buat fine-grained token di GitHub (hanya repo lakshatuah.github.io, Contents: Read and write), lalu tempel di sini.</p>
                    <label className="mt-2 block">
                      <span className="text-[11px] font-semibold text-slate-600">Token GitHub</span>
                      <Input className="mt-1 w-full" type="password" autoComplete="off" value={githubPatInput} onChange={(e) => setGithubPatInput(e.target.value)} placeholder="github_pat_…" />
                    </label>
                    <div className="mt-2">
                      <Button size="sm" onClick={() => void saveGithubPat()} disabled={savingGithubPat || !githubPatInput.trim()}>{savingGithubPat ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Simpan Token</Button>
                    </div>
                  </div>
                )}
                {githubPatSet === true && (
                  <p className="mt-2 text-[11px] font-semibold text-emerald-700">Token GitHub tersimpan — siap Unggah &amp; Pasang.</p>
                )}
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => void confirmUploadMaster()} disabled={uploadingMaster || !uploadName.trim() || githubPatSet === false}>{uploadingMaster ? <Loader2 size={14} className="animate-spin" /> : <FileUp size={14} />} Unggah &amp; Pasang</Button>
                  <Button size="sm" variant="ghost" onClick={() => { setUploadFile(null); setUploadName('') }} disabled={uploadingMaster}>Batal</Button>
                </div>
                <p className="mt-2 text-[10px] leading-relaxed text-slate-500">File PSD di-commit ke situs (lt2/app/public/templates/) dan tercatat sebagai opsi desain baru di template ini. Desain hasil upload di-generate dari master PSD + pemetaan layer, dan pratinjaunya memakai mini editor terbaru yang sama.</p>
              </div>
            )}
            {deployPending && (
              <div className="mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
                <p className="min-w-0 flex-1 text-[11px] leading-relaxed text-amber-800">Master {deployPending.file} sedang di-deploy ke situs (~2 menit). Di perangkat ini sudah bisa dipakai; perangkat lain menunggu deploy selesai.</p>
                <Button size="sm" variant="ghost" onClick={() => void checkDeploy()} disabled={checkingDeploy}>{checkingDeploy ? <Loader2 size={14} className="animate-spin" /> : null} Periksa deploy</Button>
              </div>
            )}
            {allDesigns.length > 1 && activeDesign && (
              <div className="mb-2">
                <p className="text-[11px] text-slate-600">Desain aktif: <strong className="text-slate-800">{activeDesignLabel}</strong></p>
                {visibleDesigns.filter((d) => d.id !== activeDesign.id).length > 0 && (
                  <details className="group mt-1">
                    <summary className="flex cursor-pointer list-none select-none items-center gap-1 text-[11px] font-semibold text-brand-600 [&::-webkit-details-marker]:hidden">
                      Desain lain ({visibleDesigns.filter((d) => d.id !== activeDesign.id).length})
                      <ChevronDown size={13} className="text-slate-400 transition-transform group-open:rotate-180" />
                    </summary>
                    <div className="mt-1.5 space-y-1.5">
                      {visibleDesigns.filter((d) => d.id !== activeDesign.id).map((d) => (
                        <div key={d.id} className="flex items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5">
                          <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-slate-700">{designLabelFor(d, draft.layoutConfig)}</span>
                          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void selectDesign(d.id)}>Pakai desain ini</Button>
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            )}
            {isProtoActive || (type === 'PARTICIPANT_FRAME' && activeDesign?.custom) ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
                {activeDesign?.custom ? (
                  <>
                    Master: <strong>{activeDesign.file}</strong> <span className="text-xs text-slate-500">(desain unggahan — master PSD)</span>
                    <p className="mt-1 text-xs text-slate-500">{draft.canvasWidth} × {draft.canvasHeight} px · {layers.length} layer</p>
                    <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">Master hasil unggahan sudah di-commit ke situs (deploy Pages ~2 menit); di browser ini langsung bisa dipakai generate.</p>
                  </>
                ) : (
                  <>
                    <p className="text-[11px] leading-relaxed text-slate-500">{type === 'WINNER_SINGLE_FRAME'
                      ? 'Desain resmi — poster desain resmi (kanvas 1080×1350, foto arch, artwork resmi), tanpa master PSD dan tanpa pemetaan token. Font diatur per unit teks di bawah.'
                      : isGridType(type)
                        ? 'Desain resmi — grid desain resmi (kanvas 1080×1350, 20 sel foto, artwork resmi), tanpa master PSD dan tanpa pemetaan token. Font diatur per unit teks di bawah.'
                        : isAwardType(type)
                          ? `Desain resmi — desain resmi (kanvas ${AWARD_DEFS[type].width}×${AWARD_DEFS[type].height}, artwork resmi), tanpa master PSD dan tanpa pemetaan token. Font diatur per unit teks di bawah.`
                          : isBannerType(type)
                            ? 'Desain resmi — banner/slide desain resmi (kanvas 1080×1350, artwork resmi, data event asli), tanpa master PSD dan tanpa pemetaan token. Font diatur per unit teks di bawah.'
                        : 'Desain resmi v14 — frame desain resmi (kanvas 1254×1254, foto besar + plakat nama + kolom kanan terbuka), tanpa master PSD dan tanpa pemetaan token. Font diatur per unit teks di bawah.'}</p>
                    <p className="mt-1 text-xs text-slate-500">{draft.canvasWidth} × {draft.canvasHeight} px · desain resmi</p>
                  </>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
                {draft.photopea?.fileName ? <>Master: <strong>{draft.photopea.fileName}</strong></> : 'Belum ada master PSD desain upload. Unggah file PSD untuk membuat opsi desain sendiri.'}
                <p className="mt-1 text-xs text-slate-500">{draft.canvasWidth} × {draft.canvasHeight} px · {layers.length} layer</p>
                {/* Label jujur: master hasil upload sudah di-commit ke
                    situs (deploy Pages ~2 menit), bukan hanya di
                    browser ini. */}
                {draft.photopea?.assetKey ? (
                  <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">Master hasil unggahan sudah di-commit ke situs (deploy Pages ~2 menit); di browser ini langsung bisa dipakai generate.</p>
                ) : null}
              </div>
            )}
            {status && <p className="mt-2 rounded-lg bg-brand-50 px-3 py-2 text-[11px] text-brand-800">{status}</p>}
            {!hideMasterTools && (
              <details className="group mt-2">
              <summary className="flex cursor-pointer list-none select-none items-center justify-between gap-2 text-[11px] font-semibold text-brand-600 [&::-webkit-details-marker]:hidden">
                <span>Detail master & ukuran kanvas</span>
                <ChevronDown size={14} className="shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
              </summary>
              <div className="mt-2 space-y-2">
                <p className="text-[11px] leading-relaxed text-slate-500">Semua proses lokal di browser: layer dibaca dari file PSD, pratinjau & generate PNG dirender langsung dari layer PSD (tanpa Photopea, tanpa internet), dan PSD editable ditulis dari parse yang sama — jauh lebih cepat.</p>
                <div className="grid grid-cols-2 gap-2">
                  <Input label="Lebar" type="number" value={draft.canvasWidth} onChange={(e) => setDraft({ ...draft, canvasWidth: Number(e.target.value) })} />
                  <Input label="Tinggi" type="number" value={draft.canvasHeight} onChange={(e) => setDraft({ ...draft, canvasHeight: Number(e.target.value) })} />
                </div>
                <Button variant="ghost" size="sm" className="w-full" onClick={() => { setDraft(newDraft(eventId, type)); setMapping({}); setLayers([]) }}><Trash2 size={14} /> Kosongkan</Button>
              </div>
              </details>
            )}
          </Card>

          <Card dense>
            <p className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-700"><Eye size={15} /> Pratinjau Langsung</p>
            <p className="mb-2 text-[10px] text-slate-500">{hideMasterTools ? 'Dari desain bawaan resmi (tanpa master PSD)' : draft.photopea?.assetKey ? 'Dari master PSD asli (desain unggahan)' : 'Unggah PSD untuk pratinjau desain unggahan'}</p>
            <label className="mb-2 block">
              <span className="text-[11px] font-semibold text-slate-600">Data pratinjau</span>
              <Select className="mt-1 w-full" value={previewRegId} onChange={(e) => setPreviewRegId(e.target.value)}>
                <option value="">Label contoh</option>
                {approvedRegs.map((r) => (
                  <option key={r.id} value={r.id}>{r.childFullName} — #{padNumber(r.participantNumber ?? 0)} ({r.category})</option>
                ))}
              </Select>
            </label>
            <p className="mb-2 text-[10px] leading-relaxed text-slate-500">Label contoh = teks generik; pilih peserta untuk melihat data aslinya. Mini editor terbaru di bawah tergembok secara default — buka gemboknya untuk mengedit, Full screen untuk layar penuh.</p>
            <TemplateMiniEditor
              title={`${TYPES.find((t) => t.id === type)?.label ?? type}${activeDesignLabel ? ` — ${activeDesignLabel}` : ''}`}
              loadKey={`${eventId}|${type}|${activeDesign?.id ?? ''}|${draft.photopea?.assetKey ?? ''}|${previewRegId}|${previewAttempt}`}
              loadPsd={loadTemplateEditorPsd}
              onSavePsd={saveTemplateEditorPsd}
            />
            <p className="mt-1 text-center text-[10px] text-slate-400">Pratinjau memakai editor terbaru versi mini dan tergembok — buka gembok untuk edit, Full screen untuk layar penuh, lalu Simpan ke Laksha untuk memasangnya sebagai master aktif template ini.</p>
            {allDesigns.length > 1 && activeDesign && (
              <p className="mt-2 text-[11px] font-semibold text-slate-600">Desain: {activeDesignLabel}</p>
            )}
            {preview && previewError && (
              <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-rose-50 px-2 py-1.5">
                <p className="min-w-0 flex-1 text-[11px] text-rose-700">{previewError}</p>
                <Button size="sm" variant="ghost" onClick={() => { setPreviewError(''); setPreviewAttempt((a) => a + 1) }}>Coba lagi</Button>
              </div>
            )}
            <div className="mt-2"><Badge tone="slate">{draft.canvasWidth} × {draft.canvasHeight}</Badge></div>
          </Card>
        </div>

        <div className="min-w-0 space-y-2">
          {!hideMasterTools && (
            <>
          <Fold title="Petakan Token → Layer" summary={`${mappedCount}/${tokenEntries.length} terpetakan`}>
            <div className="flex items-center justify-end">
              <button className="text-[11px] font-semibold text-brand-600 underline" onClick={() => setMapping(autoMap(layers))}>petakan otomatis</button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {tokenEntries.map((token) => (
                <span key={token.key} className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${mapping[token.key] ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                  {mapping[token.key] ? `✓ ${token.label}` : `○ ${token.label}`}
                </span>
              ))}
            </div>
            <div className="mt-3 space-y-2">
              {tokenEntries.map((token) => (
                <label key={token.key} className="block">
                  <span className="text-[11px] font-semibold text-slate-600">{token.key.startsWith('foto_') ? `Slot ${token.label}` : token.label}</span>
                  <Select className="mt-1 w-full" value={mapping[token.key] ?? ''} onChange={(e) => changeMap(token.key, e.target.value)}>
                    <option value="">— tidak dipakai —</option>
                    {layers.map((layer) => <option key={layer.name} value={layer.name}>{layer.name} · {layer.kind}{layer.text ? ` "${layer.text.slice(0, 14)}"` : ''}</option>)}
                  </Select>
                </label>
              ))}
            </div>
            {activeDesign?.custom && (
              <div className="mt-4 border-t border-slate-100 pt-3">
                <p className="text-[11px] font-semibold text-slate-700">Saklar Token</p>
                <p className="mt-0.5 text-[10px] leading-relaxed text-slate-500">Hidup = diganti data peserta saat generate. Mati = teks contoh di master tampil apa adanya (tetap bisa diedit di PSD).</p>
                <div className="mt-2 space-y-1.5">
                  {TOKEN_TOGGLES.map(({ token, label }) => {
                    const enabled = !disabledTokens.includes(token)
                    return (
                      <label key={token} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-2">
                        <span className="text-[11px] font-semibold text-slate-700">{label} <span className={enabled ? 'text-emerald-700' : 'text-slate-400'}>· {enabled ? 'Hidup' : 'Mati'}</span></span>
                        <input
                          type="checkbox"
                          className="h-5 w-5 accent-emerald-700"
                          checked={enabled}
                          onChange={(e) => void toggleToken(token, e.target.checked)}
                          aria-label={`Saklar token ${label}`}
                        />
                      </label>
                    )
                  })}
                </div>
              </div>
            )}
          </Fold>

          <Fold title="Font per Layer Teks" summary={textLayers.length ? `${textLayers.length} layer teks` : 'Belum ada layer teks'}>
            <p className="text-[10px] leading-relaxed text-slate-500">Pilih font untuk tiap layer teks — font bawaan + font yang diunggah di <Link to="/owner/font" className="font-bold text-brand-700 underline">Kelola Font</Link>. Kosong = font asli PSD. Teks melengkung (arc) tetap memakai font master.</p>
            {textLayers.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">Belum ada layer teks yang dipetakan — petakan token ke layer dulu.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {textLayers.map(({ layer, psdFont }) => (
                  <label key={layer} className="block">
                    <span className="text-[11px] font-semibold text-slate-600">{layer}{psdFont ? ` · PSD: ${psdFont}` : ''}</span>
                    <Select className="mt-1 w-full" value={draft.layoutConfig?.layerFonts?.[layer] ?? ''} onChange={(e) => setLayerFont(layer, e.target.value)}>
                      <option value="">{psdFont ? `Font PSD (${psdFont})` : 'Font PSD bawaan'}</option>
                      {fontFamilies.map((f) => <option key={f} value={f}>{f}</option>)}
                    </Select>
                  </label>
                ))}
              </div>
            )}
          </Fold>
            </>
          )}

          {type === 'WINNER_SINGLE_FRAME' && isProtoActive && (
            <Fold title="Font per Unit Teks" summary="4 unit teks">
              <p className="text-[10px] leading-relaxed text-slate-500">Pilih font untuk tiap unit teks poster — font bawaan + font yang diunggah di <Link to="/owner/font" className="font-bold text-brand-700 underline">Kelola Font</Link>. Kosong = font default mesin (predikat: Cinzel; nama/judul: EB Garamond; subjudul: Montserrat).</p>
              <div className="mt-3 space-y-2">
                {([
                  ['nama_anak', 'Nama pemenang'],
                  ['predikat_juara', 'Predikat melengkung'],
                  ['judul', 'Judul Laksha Tuah'],
                  ['subjudul', 'Subjudul'],
                ] as const).map(([unit, label]) => (
                  <label key={unit} className="block">
                    <span className="text-[11px] font-semibold text-slate-600">{label}</span>
                    <Select className="mt-1 w-full" value={draft.layoutConfig?.layerFonts?.[unit] ?? ''} onChange={(e) => setLayerFont(unit, e.target.value)}>
                      <option value="">Font default mesin</option>
                      {fontFamilies.map((f) => <option key={f} value={f}>{f}</option>)}
                    </Select>
                  </label>
                ))}
              </div>
            </Fold>
          )}

          {type === 'PARTICIPANT_FRAME' && (
            <Fold title="Font per Unit Teks" summary="5 unit teks">
              <p className="text-[10px] leading-relaxed text-slate-500">Pilih font untuk tiap unit teks frame — font bawaan + font yang diunggah di <Link to="/owner/font" className="font-bold text-brand-700 underline">Kelola Font</Link>. Kosong = font default mesin (judul/pita: Playfair Display; nama/nomor/keterangan: Montserrat).</p>
              <div className="mt-3 space-y-2">
                {([
                  ['name', 'Nama peserta'],
                  ['sub', 'Nomor peserta'],
                  ['title', 'Judul'],
                  ['titleSub', 'Subjudul'],
                  ['bandText', 'Teks pita'],
                ] as const).map(([unit, label]) => (
                  <label key={unit} className="block">
                    <span className="text-[11px] font-semibold text-slate-600">{label}</span>
                    <Select className="mt-1 w-full" value={draft.layoutConfig?.layerFonts?.[unit] ?? ''} onChange={(e) => setLayerFont(unit, e.target.value)}>
                      <option value="">Font default mesin</option>
                      {fontFamilies.map((f) => <option key={f} value={f}>{f}</option>)}
                    </Select>
                  </label>
                ))}
              </div>
            </Fold>
          )}

          {isAwardType(type) && isProtoActive && (
            <Fold title="Font per Unit Teks" summary={`${awardTextUnits(type).length} unit teks`}>
              <p className="text-[10px] leading-relaxed text-slate-500">Pilih font untuk tiap unit teks — font bawaan + font yang diunggah di <Link to="/owner/font" className="font-bold text-brand-700 underline">Kelola Font</Link>. Kosong = font default mesin (Cinzel/EB Garamond/Montserrat/Dancing Script).</p>
              <div className="mt-3 space-y-2">
                {awardTextUnits(type).map((unit) => (
                  <label key={unit} className="block">
                    <span className="text-[11px] font-semibold text-slate-600">{unit.replace(/_/g, ' ')}</span>
                    <Select className="mt-1 w-full" value={draft.layoutConfig?.layerFonts?.[unit] ?? ''} onChange={(e) => setLayerFont(unit, e.target.value)}>
                      <option value="">Font default mesin</option>
                      {fontFamilies.map((f) => <option key={f} value={f}>{f}</option>)}
                    </Select>
                  </label>
                ))}
              </div>
            </Fold>
          )}

          {isGridType(type) && isProtoActive && (
            <Fold title="Font per Unit Teks" summary={`${gridTextUnits(type).length} unit teks`}>
              <p className="text-[10px] leading-relaxed text-slate-500">Pilih font untuk tiap unit teks grid — font bawaan + font yang diunggah di <Link to="/owner/font" className="font-bold text-brand-700 underline">Kelola Font</Link>. Kosong = font default mesin (judul/label: Cinzel; tema: EB Garamond; subjudul: Montserrat).</p>
              <div className="mt-3 space-y-2">
                {gridTextUnits(type).map((unit) => (
                  <label key={unit} className="block">
                    <span className="text-[11px] font-semibold text-slate-600">{unit.replace(/_/g, ' ')}</span>
                    <Select className="mt-1 w-full" value={draft.layoutConfig?.layerFonts?.[unit] ?? ''} onChange={(e) => setLayerFont(unit, e.target.value)}>
                      <option value="">Font default mesin</option>
                      {fontFamilies.map((f) => <option key={f} value={f}>{f}</option>)}
                    </Select>
                  </label>
                ))}
              </div>
            </Fold>
          )}

          {isBannerType(type) && isProtoActive && (
            <Fold title="Font per Unit Teks" summary={`${bannerTextUnits(type).length} unit teks`}>
              <p className="text-[10px] leading-relaxed text-slate-500">Pilih font untuk tiap unit teks — font bawaan + font yang diunggah di <Link to="/owner/font" className="font-bold text-brand-700 underline">Kelola Font</Link>. Kosong = font default mesin (Cinzel/EB Garamond/Montserrat/Dancing Script).</p>
              <div className="mt-3 space-y-2">
                {bannerTextUnits(type).map((unit) => (
                  <label key={unit} className="block">
                    <span className="text-[11px] font-semibold text-slate-600">{unit.replace(/_/g, ' ')}</span>
                    <Select className="mt-1 w-full" value={draft.layoutConfig?.layerFonts?.[unit] ?? ''} onChange={(e) => setLayerFont(unit, e.target.value)}>
                      <option value="">Font default mesin</option>
                      {fontFamilies.map((f) => <option key={f} value={f}>{f}</option>)}
                    </Select>
                  </label>
                ))}
              </div>
            </Fold>
          )}

          <div data-fokus="kelola-desain" /><Fold title="Kelola Desain" summary={`Aktif: ${activeDesignLabel}`}>
            <p className="text-[10px] leading-relaxed text-slate-500">Desain bawaan resmi selalu ada dan tidak bisa disembunyikan/dihapus. Desain hasil upload bisa diganti nama, disembunyikan dari pemilih (file master-nya tetap di situs, bisa dipulihkan), atau dihapus (file master ikut dihapus dari situs bila tidak dipakai template lain). Bila desain upload aktif disembunyikan/dihapus, desain aktif beralih ke desain resmi.</p>
            <div className="mt-3 space-y-2">
              {allDesigns.map((d) => {
                const hidden = draft.layoutConfig?.hiddenDesigns?.includes(d.id)
                const label = designLabelFor(d, draft.layoutConfig)
                const isActive = activeDesign?.id === d.id
                return (
                  <div key={d.id} className="rounded-xl border border-slate-100 p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-700">{label}</p>
                      {isActive && <Badge tone="green">Aktif</Badge>}
                      {d.custom && <Badge tone="amber">Upload</Badge>}
                      {hidden && <Badge tone="slate">Tersembunyi</Badge>}
                    </div>
                    {renameTarget === d.id ? (
                      <div className="mt-2 flex gap-2">
                        <Input className="min-w-0 flex-1" value={renameValue} onChange={(e) => setRenameValue(e.target.value)} placeholder={d.name} />
                        <Button size="sm" onClick={() => void renameDesign(d.id)} disabled={busy}>Simpan</Button>
                        <Button size="sm" variant="ghost" onClick={() => setRenameTarget(null)}>Batal</Button>
                      </div>
                    ) : (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Button size="sm" variant="ghost" onClick={() => { setRenameTarget(d.id); setRenameValue(label) }} disabled={busy}>Ganti nama</Button>
                        {d.custom && (hidden
                          ? <Button size="sm" variant="ghost" onClick={() => void restoreDesign(d.id)} disabled={busy}>Pulihkan</Button>
                          : <Button size="sm" variant="ghost" onClick={() => void hideDesign(d.id)} disabled={busy || visibleDesigns.length <= 1}>Sembunyikan</Button>)}
                        {d.custom && <Button size="sm" variant="ghost" onClick={() => setDeleteTarget(d.id)} disabled={busy}><Trash2 size={14} /> Hapus</Button>}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
            {allDesigns.length <= 1 && <p className="mt-2 text-[11px] text-slate-500">Kategori ini memakai desain bawaan resmi. Unggah master PSD untuk menambah opsi desain sendiri.</p>}
            <ConfirmDialog
              open={deleteTarget !== null}
              title="Hapus desain?"
              message={deleteTarget ? `Desain "${designLabelFor(designById(type, deleteTarget, draft.layoutConfig) ?? { id: deleteTarget, name: deleteTarget, file: '' }, draft.layoutConfig)}" dihapus dari opsi template ini. File master-nya juga dihapus dari situs bila tidak dipakai template lain.` : ''}
              confirmLabel="Ya, hapus desain"
              danger
              onConfirm={() => { const id = deleteTarget; setDeleteTarget(null); if (id) void deleteDesign(id) }}
              onClose={() => setDeleteTarget(null)}
            />
          </Fold>

        </div>
      </div>

      {/* Ruang gulir di bawah konten (≥ tinggi bar aksi + safe-area):
          bar aksi menempel (sticky bottom-0) sehingga tanpa ruang ini
          bagian bawah konten terakhir — mis. bawah Pratinjau Langsung — tetap
          tertutup bar saat preview selesai dirender setelah scroll
          (placeholder h-32 tumbuh jadi gambar 224px). Dengan ruang ini,
          scroll mentok menempatkan konten terakhir jelas di atas bar. */}
      <div aria-hidden="true" className="h-[calc(4rem+env(safe-area-inset-bottom,0px))]" />

      {/* Bar aksi menempel di bawah area konten: tombol utama selalu
          terjangkau tanpa scroll ke ujung halaman. Bar ini sticky di dalam
          <main> (tepat di atas nav bawah), bukan fixed di viewport, jadi
          tidak pernah menutupi nav; konten tetap bisa di-scroll sampai
          terlihat semua. */}
      <div data-testid="template-actionbar" className="sticky bottom-0 z-10 -mx-2.5 border-t border-[var(--line)] bg-white/95 px-2.5 py-2 shadow-[0_-4px_16px_rgba(94,20,46,0.08)] backdrop-blur md:-mx-6 md:px-6">
        <div className="flex gap-2">
          {/* Desain bawaan resmi: tanpa master — tombol aktif selalu;
              desain upload tetap butuh master terpasang. */}
          <Button variant="ghost" onClick={save} disabled={!hideMasterTools && !draft.photopea?.assetKey}><Save size={16} /> Simpan Template</Button>
          <Button className="min-w-0 flex-1" onClick={testOne} disabled={busy || (!hideMasterTools && !draft.photopea?.assetKey)}><Eye size={14} /> Simpan, Uji & Unduh 1 Peserta</Button>
        </div>
      </div>
    </div>
  )
}
