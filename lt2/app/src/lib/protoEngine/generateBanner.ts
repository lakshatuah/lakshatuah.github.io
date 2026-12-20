/**
 * Generate banner/slide/poster RESMI #9–15 via mesin prototipe —
 * kompatibel perilaku generateType untuk desain bawaan: PNG per baris
 * (satu baris per event) → saveArtwork + meta + onSave
 * (psdStatus:'pending'), PSD latar belakang → onSave ready/failed.
 * Audit GENERATE_* sama. Tanpa foto peserta.
 * Desain hasil upload tetap jalur lama (master + mapping).
 *
 * Token dari data ASLI event (bannerInputFromRow): tema, event,
 * usia kategori aktif, total + hadiah utama + daftar predikat dari
 * hadiah event, biaya daftar awal dari paket reguler termurah,
 * harga Anti Zonk 1/2 kaki dari paket, handle IG, tanggal
 * pengumuman, syarat dari termsText event (kosong = default 8
 * master), kriteria berbobot dari criteriaText event bila berformat
 * "Nama: deskripsi 30%" (kosong/tak terurai = default 5 master).
 * Tidak ada klaim/harga/tanggal karangan: data kosong jatuh ke
 * default template resmi (contoh pratinjau).
 */
import type { EventTemplate, GeneratedDesign, Prize } from '../../types'
import { saveArtwork, saveGeneratedDesignMeta } from '../assetStore'
import { recordAssetEvent } from '../assetAudit'
import { designForTemplate, designLabelFor } from '../../assets/masterPsd'
import {
  bytesToDataUrl, enabledCategoriesOf, eventIg, formatBiayaRibu,
  monthsToYearsLabel, totalPrizeCash, uid,
} from '../utils'
import { BUILTIN_FONT_FILES, getCachedFonts, normalizeFamilyName } from '../fonts'
import type { AssetRow, GenerateTypeOptions, GenerateTypeResult } from '../assetGenerator'
import { createProtoBanner, exportBannerPng, type BannerArtworkLoader } from './render'
import { buildBannerPsd } from './psdWriter'
import { formatTanggalSertifikat } from './generateAward'
import {
  isBannerType,
  type BannerInput, type BannerKriteria, type BannerType,
} from './bannerDesign'

export interface GenerateBannerOptions extends GenerateTypeOptions {
  /** Loader artwork banner (default artwork resmi templates/resmi/) — bisa di-inject di test. */
  loadBannerArtwork?: BannerArtworkLoader
}

/** Nominal tampil resmi tanpa spasi: "Rp850.000". */
const rp = (n: number): string => `Rp${Math.round(n).toLocaleString('id-ID')}`

/** Penyerta hadiah utama: "+ Piala + Piagam" dari data hadiah. */
const hadiahPlusOf = (p: Prize): string => {
  const parts: string[] = []
  if (p.trophyText?.trim() || p.prizeType === 'PIALA') parts.push('Piala')
  if (p.certificate === 'PIAGAM') parts.push('Piagam')
  else if (p.certificate === 'E_PIAGAM') parts.push('E-Piagam')
  return parts.length ? `+ ${parts.join(' + ')}` : ''
}

/** Label usia dari kategori aktif event (banner utama). */
const usiaLabelOf = (event: GenerateBannerOptions['event']): string | undefined => {
  if (!event) return undefined
  const cats = enabledCategoriesOf(event)
  const baby = cats.includes('BABY')
  const kids = cats.includes('KIDS')
  const open = cats.includes('OPEN')
  if (open && !baby && !kids) return 'Usia 14+ Tahun'
  if (open) return 'Semua Usia'
  if (baby && kids) return `Usia 0–${monthsToYearsLabel(event.kidsMaxMonths).replace(' tahun', '')} Tahun`
  if (baby) return `Usia 0–${monthsToYearsLabel(event.babyMaxMonths).replace(' tahun', '')} Tahun`
  if (kids) return `Usia ${monthsToYearsLabel(event.babyMaxMonths + 1).replace(' tahun', '')}–${monthsToYearsLabel(event.kidsMaxMonths).replace(' tahun', '')} Tahun`
  return undefined
}

/**
 * Kriteria berbobot dari criteriaText event, hanya bila barisnya
 * memang memuat persen ("Nama: deskripsi 30%" / "Nama — desc — 30%").
 * Teks kriteria polos tanpa bobot TIDAK dikarang persennya: jatuh
 * ke default 5 master (undefined).
 */
export const kriteriaFromEventText = (lines?: string[] | null): BannerKriteria[] | undefined => {
  const rows = (lines ?? []).map((s) => s.trim()).filter(Boolean)
  if (!rows.length) return undefined
  const parsed: BannerKriteria[] = []
  for (const row of rows) {
    const m = /^(.*?)\s*[-—–:]?\s*(\d+(?:[.,]\d+)?)\s*%\s*$/.exec(row)
    if (!m) return undefined
    const head = m[1].trim()
    const split = head.split(/\s*[:—–]\s*|\s+-\s+/)
    const nama = (split[0] ?? '').trim()
    if (!nama) return undefined
    parsed.push({ nama, desc: split.slice(1).join(' — ').trim(), bobot: `${m[2]}%` })
  }
  return parsed.length ? parsed : undefined
}

/** Baris AssetRow + konteks event → input banner resmi. */
export const bannerInputFromRow = (
  _type: BannerType, row: AssetRow, opts: GenerateBannerOptions = {}, template?: EventTemplate,
): BannerInput => {
  const event = opts.event ?? null
  const prizes = [...(opts.prizes ?? [])].sort((a, b) =>
    a.awardGroup !== b.awardGroup
      ? a.awardGroup === 'MAIN_CATEGORY' ? -1 : 1
      : a.sortOrder - b.sortOrder)
  const totalCash = prizes.length ? totalPrizeCash(prizes, enabledCategoriesOf(event)) : 0
  const utama = prizes.find((p) => p.awardGroup === 'MAIN_CATEGORY' && p.cashAmount > 0)
    ?? prizes.find((p) => p.awardGroup === 'MAIN_CATEGORY')
  // Daftar predikat banner utama: judul hadiah selain hadiah utama,
  // tanpa nominal; "Giveaway 3 Piala Marmer" tampil "Giveaway Piala Marmer".
  const predikatTitles = prizes
    .filter((p) => p !== utama)
    .map((p) => p.title.trim().replace(/^Giveaway\s+\d+\s+/i, 'Giveaway '))
    .filter(Boolean)
  const predikatLines: string[] = []
  if (predikatTitles.length) {
    const half = Math.ceil(predikatTitles.length / 2)
    predikatLines.push(predikatTitles.slice(0, half).join(' ♥ '))
    if (predikatTitles.length > half) predikatLines.push(predikatTitles.slice(half).join(' ♥ '))
  }
  const harga = (trophyType: string) =>
    event?.packages.find((p) => p.trophyType === trophyType && p.isActive !== false)?.price
  const harga1 = harga('1_LEG')
  const harga2 = harga('2_LEGS')
  // Biaya daftar awal: paket reguler (tanpa piala) aktif termurah.
  const biayaAwal = event?.packages
    .filter((p) => p.isActive !== false && !p.includesTrophy && p.price > 0)
    .sort((a, b) => a.price - b.price)[0]?.price
  const syarat = event?.termsText?.map((s) => s.trim()).filter(Boolean)
  const kriteria = kriteriaFromEventText(event?.criteriaText)
  return {
    tema: row.values['tema_event']?.trim() || event?.theme || '',
    eventLabel: `Event Ke-${event?.eventNumber ?? template?.eventId ?? ''}`.replace(/Ke-$/, 'Ke-1'),
    usiaLabel: usiaLabelOf(event),
    tanggal: formatTanggalSertifikat(event?.announcementDate),
    ...(totalCash > 0 ? { hadiahNilai: rp(totalCash) } : {}),
    ...(utama ? {
      hadiahUtamaTitle: utama.title.trim(),
      ...(utama.cashAmount > 0 ? { hadiahUtamaNilai: rp(utama.cashAmount) } : {}),
      ...(hadiahPlusOf(utama) ? { hadiahPlus: hadiahPlusOf(utama) } : {}),
    } : {}),
    ...(predikatLines.length ? { predikatLines } : {}),
    ...(biayaAwal ? { biaya: formatBiayaRibu(biayaAwal) } : {}),
    ...(harga1 ? { harga1: rp(harga1) } : {}),
    ...(harga2 ? { harga2: rp(harga2) } : {}),
    ig: eventIg(event),
    ...(syarat?.length ? { syarat } : {}),
    ...(kriteria ? { kriteria } : {}),
  }
}

const fontWarningsFor = (template: EventTemplate, row: AssetRow): string[] => {
  const entries = getCachedFonts() ?? BUILTIN_FONT_FILES
  const known = new Set(entries.map((e) => normalizeFamilyName(e.family)))
  const warnings: string[] = []
  for (const fam of Object.values(template.layoutConfig?.layerFonts ?? {})) {
    if (fam && !known.has(normalizeFamilyName(fam))) {
      warnings.push(`${row.title}: font '${fam}' tidak ada di registry — dipakai font pengganti.`)
    }
  }
  return warnings
}

export const generateBannerRows = async (
  template: EventTemplate,
  rows: AssetRow[],
  onSave: (design: GeneratedDesign) => void,
  onProgress: (done: number, total: number, title: string) => void,
  opts: GenerateBannerOptions = {},
): Promise<GenerateTypeResult> => {
  if (!isBannerType(template.templateType)) {
    throw new Error(`generateBannerRows hanya untuk banner/slide, bukan ${template.templateType}.`)
  }
  const type = template.templateType
  const actor = opts.actor ?? 'staf'
  const design = designForTemplate(template)
  const activeDesignId = design?.id ?? type.toLowerCase()
  const activeDesignLabel = design ? designLabelFor(design, template.layoutConfig) : type
  const files: { name: string; dataUrl: string }[] = []
  const failed: string[] = []
  const warnings: string[] = []
  const designByRow: Array<GeneratedDesign | undefined> = []
  const inputByRow: Array<BannerInput | undefined> = []

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    onProgress(i + 1, rows.length, row.title)
    try {
      warnings.push(...fontWarningsFor(template, row))
      const input: BannerInput = {
        ...bannerInputFromRow(type, row, opts, template),
        layerFonts: template.layoutConfig?.layerFonts,
      }
      inputByRow[i] = input
      const handle = await createProtoBanner(document.createElement('canvas'), type, input, {
        doc: opts.edit?.protoBannerDoc,
        loadArtwork: opts.loadBannerArtwork,
      })
      let pngDataUrl: string
      try {
        pngDataUrl = exportBannerPng(handle)
      } finally {
        handle.dispose()
      }
      files.push({ name: `${String(i + 1).padStart(3, '0')}-${row.title.replace(/[^a-z0-9]+/gi, '-')}.png`, dataUrl: pngDataUrl })
      const pngBytes = Uint8Array.from(atob(pngDataUrl.split(',')[1]), (ch) => ch.charCodeAt(0))
      const pngKey = await saveArtwork(new Blob([pngBytes], { type: 'image/png' }), pngDataUrl)
      const designRow: GeneratedDesign = {
        id: uid('gen'), eventId: template.eventId, registrationId: row.registrationId,
        templateType: template.templateType, variant: row.variant, title: row.title,
        designId: activeDesignId, designLabel: activeDesignLabel,
        pngKey, generatedBy: actor, psdStatus: 'pending',
        ...(opts.edit ? { edit: opts.edit } : {}),
        createdAt: new Date().toISOString(),
      }
      designByRow[i] = designRow
      saveGeneratedDesignMeta({
        key: pngKey, kind: 'png', eventId: template.eventId, registrationId: row.registrationId,
        templateType: template.templateType, variant: row.variant, title: row.title, createdAt: designRow.createdAt,
        designId: activeDesignId, designLabel: activeDesignLabel,
        ...(opts.edit ? { edit: opts.edit } : {}),
      })
      onSave(designRow)
      recordAssetEvent({
        actor, action: 'GENERATE_PNG', templateType: template.templateType,
        registrationId: row.registrationId, title: row.title, result: 'sukses',
      })
    } catch (err) {
      designByRow[i] = undefined
      inputByRow[i] = undefined
      const reason = err instanceof Error ? err.message : 'Gagal generate.'
      failed.push(`${row.title} — ${reason}`)
      recordAssetEvent({
        actor, action: 'GENERATE_GAGAL', templateType: template.templateType,
        registrationId: row.registrationId, title: row.title, result: 'gagal', detail: reason,
      })
    }
  }

  const psdPending = designByRow.some((d) => !!d)
  if (psdPending) {
    void (async () => {
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i]
        const designRow = designByRow[i]
        const input = inputByRow[i]
        if (!designRow || !input) continue
        try {
          const handle = await createProtoBanner(document.createElement('canvas'), type, input, {
            doc: opts.edit?.protoBannerDoc,
            loadArtwork: opts.loadBannerArtwork,
          })
          let psdBytes: ArrayBuffer
          try {
            psdBytes = buildBannerPsd(handle)
          } finally {
            handle.dispose()
          }
          const psdDataUrl = bytesToDataUrl(psdBytes, 'image/vnd.adobe.photoshop')
          const psdKey = await saveArtwork(new Blob([psdBytes], { type: 'image/vnd.adobe.photoshop' }), psdDataUrl)
          saveGeneratedDesignMeta({
            key: psdKey, kind: 'psd', eventId: template.eventId, registrationId: row.registrationId,
            templateType: template.templateType, variant: row.variant, title: row.title, createdAt: designRow.createdAt,
            designId: activeDesignId, designLabel: activeDesignLabel,
            ...(opts.edit ? { edit: opts.edit } : {}),
          })
          onSave({ ...designRow, psdKey, psdStatus: 'ready' })
          recordAssetEvent({
            actor, action: 'GENERATE_PSD', templateType: template.templateType,
            registrationId: row.registrationId, title: row.title, result: 'sukses',
          })
        } catch (err) {
          onSave({ ...designRow, psdStatus: 'failed' })
          recordAssetEvent({
            actor, action: 'PSD_GAGAL', templateType: template.templateType,
            registrationId: row.registrationId, title: row.title, result: 'gagal',
            detail: err instanceof Error ? err.message : 'Gagal generate PSD.',
          })
        }
      }
    })()
  }
  return { files, failed, psdPending, warnings }
}
