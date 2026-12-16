import { useRef, useState, type ChangeEvent } from 'react'
import { Download, ExternalLink, Loader2, Upload } from 'lucide-react'
import { useStore } from '../store/store'
import { Button, Modal, useToast } from './ui'
import { GeneratedThumb } from './GeneratedThumb'
import { valuesOf } from '../lib/assetGenerator'
import { saveArtwork, saveGeneratedDesignMeta } from '../lib/assetStore'
import { recordAssetEvent } from '../lib/assetAudit'
import { fetchPhotoDataUrl } from '../lib/gasPhoto'
import {
  buildFilledLukisText, cropPhotoForLukisBox, loadLukisMasterScene,
  loadLukisMasterText, renderEditedLukis,
} from '../lib/lukisEngine'
import { framedPhotoIndex } from '../lib/participantFolders'
import { padNumber, uid } from '../lib/utils'
import type { GeneratedDesign } from '../types'

/**
 * Edit hasil generate bermesin Lukis (perbaikan celah pilot
 * 2026-12-17): tombol Edit TIDAK membuka editor PSD lama, melainkan
 * panel ini — unduh file .lukis yang sudah terisi data + foto
 * peserta ini, edit di Studio Lukis, lalu unggah hasil edit
 * (PNG ekspor Studio atau file .lukis hasil Save) untuk
 * menggantikan aset frame peserta. Sesudahnya folder aset dan
 * Bagikan IG memakai hasil edit terbaru (PNG tersimpan yang sama).
 */
export function LukisDesignEditor({ design, onClose }: { design: GeneratedDesign | null; onClose: () => void }) {
  const { state, saveGeneratedDesign } = useStore()
  const toast = useToast()
  const [busy, setBusy] = useState<'unduh' | 'unggah' | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  if (!design) return null

  const reg = state.registrations.find((r) => r.id === design.registrationId)

  const downloadFilled = async () => {
    if (!reg) { toast('Peserta pemilik hasil ini tidak ditemukan.', 'error'); return }
    setBusy('unduh')
    try {
      const photoIndex = framedPhotoIndex(design)
      const photo = reg.photos[photoIndex - 1] ?? reg.photos[0]
      if (!photo) throw new Error('Peserta ini tidak punya foto.')
      const photoUrl = photo.rawPhotoUrl ?? await fetchPhotoDataUrl(photo.id)
      if (!photoUrl) throw new Error('Foto peserta gagal dimuat — coba lagi.')
      const masterText = await loadLukisMasterText()
      const scene = await loadLukisMasterScene(masterText)
      const fotoLayer = scene.layers.find((l) => l.id === 'foto')
      const cropped = await cropPhotoForLukisBox(photoUrl, Number(fotoLayer?.w) || 840, Number(fotoLayer?.h) || 512)
      const title = `Frame ${reg.childFullName} #${padNumber(reg.participantNumber ?? 0)}`
      const text = buildFilledLukisText(masterText, valuesOf(reg, state, reg.childFullName), cropped, title)
      const blob = new Blob([text], { type: 'application/json' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `frame-${padNumber(reg.participantNumber ?? 0)}-${reg.childFullName.replace(/\s+/g, '-')}.lukis`
      a.click()
      URL.revokeObjectURL(a.href)
      toast('File edit terunduh. Buka Studio, lalu Project → Open .lukis dan pilih file itu.')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal menyiapkan file edit.', 'error')
    } finally { setBusy(null) }
  }

  const replaceAsset = async (dataUrl: string) => {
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
      actor: state.currentUser?.name ?? state.currentUser?.email ?? 'staf',
      action: 'GENERATE_PNG', templateType: next.templateType,
      registrationId: next.registrationId, title: `${next.title} (hasil edit Studio)`, result: 'sukses',
    })
  }

  const onUploadEdited = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy('unggah')
    try {
      if (/\.lukis$/i.test(file.name)) {
        if (file.size > 4 * 1024 * 1024) throw new Error('File .lukis terlalu besar (maks 4 MB).')
        const { dataUrl, warnings } = await renderEditedLukis(await file.text())
        await replaceAsset(dataUrl)
        toast(warnings.length ? `Hasil edit tersimpan. Peringatan: ${warnings.join('; ')}` : 'Hasil edit Studio tersimpan menggantikan frame peserta ini.')
      } else if (file.type.startsWith('image/')) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(String(reader.result))
          reader.onerror = () => reject(new Error('File gambar gagal dibaca.'))
          reader.readAsDataURL(file)
        })
        await replaceAsset(dataUrl)
        toast('PNG hasil edit tersimpan menggantikan frame peserta ini.')
      } else {
        throw new Error('Unggah file .lukis hasil Save Studio atau PNG hasil ekspor Studio.')
      }
      onClose()
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal menyimpan hasil edit.', 'error')
    } finally { setBusy(null) }
  }

  return (
    <Modal open onClose={onClose} title={`Edit di Studio Lukis — ${design.title}`}>
      <div className="space-y-3">
        <div className="flex items-start gap-3">
          <GeneratedThumb pngKey={design.pngKey} alt={design.title} />
          <p className="min-w-0 flex-1 text-sm leading-relaxed text-slate-600">
            Frame ini dibuat mesin <strong>Lukis</strong>, jadi diedit di Studio Lukis — bukan editor PSD lama.
            File editnya sudah terisi nama, nomor, kategori, tema, dan foto peserta ini.
          </p>
        </div>
        <ol className="list-decimal space-y-1 pl-5 text-sm leading-relaxed text-slate-700">
          <li>Ketuk <strong>Unduh file edit (.lukis)</strong>.</li>
          <li>Ketuk <strong>Buka Studio Lukis</strong>, lalu di Studio: <strong>Project → Open .lukis</strong>, pilih file tadi, edit bebas.</li>
          <li>Di Studio tekan <strong>Save</strong> (atau ekspor PNG), kembali ke sini, ketuk <strong>Unggah hasil edit</strong>. Frame peserta langsung terganti hasil editmu dan siap dibagikan ke IG.</li>
        </ol>
        <div className="grid gap-2">
          <Button onClick={() => void downloadFilled()} disabled={busy !== null}>
            {busy === 'unduh' ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
            Unduh file edit (.lukis)
          </Button>
          <Button variant="ghost" onClick={() => window.open('/studio/', '_blank', 'noopener')}>
            <ExternalLink size={16} /> Buka Studio Lukis
          </Button>
          <Button variant="ghost" onClick={() => fileRef.current?.click()} disabled={busy !== null}>
            {busy === 'unggah' ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
            Unggah hasil edit (PNG / .lukis)
          </Button>
          <input ref={fileRef} type="file" accept=".lukis,image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => void onUploadEdited(e)} />
        </div>
      </div>
    </Modal>
  )
}
