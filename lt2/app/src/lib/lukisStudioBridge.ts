import { saveArtwork, saveGeneratedDesignMeta } from './assetStore'
import { recordAssetEvent } from './assetAudit'
import { uid } from './utils'
import type { GeneratedDesign } from '../types'

/**
 * Jembatan webapp <-> Studio Lukis (perbaikan keluhan HP 2026-12-17:
 * Studio menampilkan master mentah karena alur unduh file lalu
 * Project -> Open manual mudah terlewat, dan pil AGPL melayang).
 *
 * Webapp menaruh proyek .lukis yang SUDAH TERISI di localStorage
 * (domain sama), lalu membuka /studio/?laksha=1 di tab yang sama.
 * Skrip jembatan di halaman studio (studio-src/laksha-bridge.js)
 * memuat proyek itu langsung ke kanvas dan memasang tombol
 * "Simpan ke Laksha"; hasil edit ditulis balik ke RESULT_KEY dan
 * diterapkan LukisReturnHandler saat webapp tampil lagi.
 */
export const LUKIS_OPEN_KEY = 'laksha.studio.open.v1'
export const LUKIS_RESULT_KEY = 'laksha.studio.result.v1'

export interface LukisStudioOpen {
  kind: 'asset' | 'master'
  /** Id GeneratedDesign yang diganti (kind asset). */
  designId?: string
  title: string
  /** Teks proyek .lukis terisi. */
  text: string
  /** URL webapp tujuan sesudah Simpan ke Laksha. */
  returnUrl: string
}

export interface LukisStudioResult {
  kind: 'asset' | 'master'
  designId: string
  title: string
  text: string
  at: string
}

/** Buka Studio Lukis dengan proyek terisi langsung tampil. */
export const openStudioWithProject = (payload: Omit<LukisStudioOpen, 'returnUrl'>): void => {
  const full: LukisStudioOpen = {
    ...payload,
    returnUrl: `${location.pathname}${location.hash || '#/'}`,
  }
  localStorage.setItem(LUKIS_OPEN_KEY, JSON.stringify(full))
  location.assign('/studio/?laksha=1')
}

export const readLukisStudioResult = (): LukisStudioResult | null => {
  try {
    const raw = localStorage.getItem(LUKIS_RESULT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<LukisStudioResult>
    if (typeof parsed.text !== 'string' || !parsed.text) return null
    return {
      kind: parsed.kind === 'master' ? 'master' : 'asset',
      designId: typeof parsed.designId === 'string' ? parsed.designId : '',
      title: typeof parsed.title === 'string' ? parsed.title : '',
      text: parsed.text,
      at: typeof parsed.at === 'string' ? parsed.at : '',
    }
  } catch {
    return null
  }
}

export const clearLukisStudioResult = (): void => {
  try { localStorage.removeItem(LUKIS_RESULT_KEY) } catch { /* abaikan */ }
}

/**
 * Ganti aset frame peserta dengan PNG hasil edit Studio. Dipakai
 * panel Edit (unggah manual) dan LukisReturnHandler (simpan langsung).
 */
export const replaceLukisAsset = async (
  design: GeneratedDesign,
  dataUrl: string,
  saveGeneratedDesign: (design: GeneratedDesign) => void,
  actor: string,
): Promise<void> => {
  const pngBytes = Uint8Array.from(atob(dataUrl.split(',')[1]), (ch) => ch.charCodeAt(0))
  const pngKey = await saveArtwork(new Blob([pngBytes], { type: 'image/png' }), dataUrl)
  const next: GeneratedDesign = {
    ...design, id: uid('gen'), pngKey, psdKey: undefined, psdStatus: 'none',
    designId: 'lukis', designLabel: 'Frame Lukis (pilot)',
    createdAt: new Date().toISOString(),
  }
  saveGeneratedDesignMeta({
    key: pngKey, kind: 'png', eventId: next.eventId, registrationId: next.registrationId,
    templateType: next.templateType, variant: next.variant, title: next.title,
    createdAt: next.createdAt, designId: 'lukis', designLabel: 'Frame Lukis (pilot)',
  })
  saveGeneratedDesign(next)
  recordAssetEvent({
    actor,
    action: 'GENERATE_PNG', templateType: next.templateType,
    registrationId: next.registrationId, title: `${next.title} (hasil edit Studio)`, result: 'sukses',
  })
}
