import { useRef, useState, type ChangeEvent } from 'react'
import { Download, Loader2, PencilRuler, Upload } from 'lucide-react'
import { useStore } from '../store/store'
import { Button, Modal, useToast } from './ui'
import { GeneratedThumb } from './GeneratedThumb'
import { valuesOf } from '../lib/assetGenerator'
import { fetchPhotoDataUrl } from '../lib/gasPhoto'
import {
  buildFilledLukisText, cropPhotoForLukisBox, loadLukisMasterScene,
  loadLukisMasterText, renderEditedLukis,
} from '../lib/lukisEngine'
import { openStudioWithProject, replaceLukisAsset } from '../lib/lukisStudioBridge'
import { framedPhotoIndex } from '../lib/participantFolders'
import { padNumber } from '../lib/utils'
import type { GeneratedDesign } from '../types'

/**
 * Edit hasil generate bermesin Lukis. Tombol utama membuka Studio
 * Lukis dengan desain peserta ini LANGSUNG terisi (nama/nomor/
 * kategori/tema/foto) lewat jembatan localStorage — tanpa unduh
 * file lalu Project -> Open manual (alur lama membuat Studio
 * menampilkan master mentah, keluhan HP 2026-12-17). Di Studio ada
 * tombol "Simpan ke Laksha" yang mengembalikan hasil edit untuk
 * menggantikan aset ini. Unduh/unggah file tetap ada sebagai cadangan.
 */
export function LukisDesignEditor({ design, onClose }: { design: GeneratedDesign | null; onClose: () => void }) {
  const { state, saveGeneratedDesign } = useStore()
  const toast = useToast()
  const [busy, setBusy] = useState<'buka' | 'unduh' | 'unggah' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  if (!design) return null

  const reg = state.registrations.find((r) => r.id === design.registrationId)
  const actor = state.currentUser?.name ?? state.currentUser?.email ?? 'staf'

  const buildFilled = async (): Promise<{ text: string; title: string }> => {
    if (!reg) throw new Error('Peserta pemilik hasil ini tidak ditemukan.')
    const photoIndex = framedPhotoIndex(design)
    const photo = reg.photos[photoIndex - 1] ?? reg.photos[0]
    if (!photo) throw new Error('Peserta ini tidak punya foto.')
    // rawPhotoUrl hasil hidrasi GAS adalah '' (bukan null) — wajib ||
    // supaya getPhoto benar-benar jalan, sama seperti jalur generate
    // (resolvePhotoUrls). Dengan ?? foto tidak pernah dimuat dan panel
    // selalu gagal "Foto peserta gagal dimuat" (keluhan HP 2026-12-17).
    const photoUrl = photo.rawPhotoUrl || await fetchPhotoDataUrl(photo.id)
    if (!photoUrl) throw new Error('Foto peserta gagal dimuat — coba lagi.')
    const masterText = await loadLukisMasterText()
    const scene = await loadLukisMasterScene(masterText)
    const fotoLayer = scene.layers.find((l) => l.id === 'foto')
    const cropped = await cropPhotoForLukisBox(photoUrl, Number(fotoLayer?.w) || 840, Number(fotoLayer?.h) || 512)
    const title = `Frame ${reg.childFullName} #${padNumber(reg.participantNumber ?? 0)}`
    return { text: buildFilledLukisText(masterText, valuesOf(reg, state, reg.childFullName), cropped, title), title }
  }

  const openInStudio = async () => {
    setError(null)
    setBusy('buka')
    try {
      const { text, title } = await buildFilled()
      openStudioWithProject({ kind: 'asset', designId: design.id, title, text })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuka Studio.')
      setBusy(null)
    }
  }

  const downloadFilled = async () => {
    setError(null)
    setBusy('unduh')
    try {
      const { text } = await buildFilled()
      const blob = new Blob([text], { type: 'application/json' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `frame-${padNumber(reg?.participantNumber ?? 0)}-${(reg?.childFullName ?? 'peserta').replace(/\s+/g, '-')}.lukis`
      a.click()
      URL.revokeObjectURL(a.href)
      toast('File edit terunduh (cadangan). Di Studio: Project → Open .lukis.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyiapkan file edit.')
    } finally { setBusy(null) }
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
        await replaceLukisAsset(design, dataUrl, saveGeneratedDesign, actor)
        toast(warnings.length ? `Hasil edit tersimpan. Peringatan: ${warnings.join('; ')}` : 'Hasil edit Studio tersimpan menggantikan frame peserta ini.')
      } else if (file.type.startsWith('image/')) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(String(reader.result))
          reader.onerror = () => reject(new Error('File gambar gagal dibaca.'))
          reader.readAsDataURL(file)
        })
        await replaceLukisAsset(design, dataUrl, saveGeneratedDesign, actor)
        toast('PNG hasil edit tersimpan menggantikan frame peserta ini.')
      } else {
        throw new Error('Unggah file .lukis hasil Save Studio atau PNG hasil ekspor Studio.')
      }
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan hasil edit.')
    } finally { setBusy(null) }
  }

  return (
    <Modal open onClose={onClose} title={`Edit di Studio Lukis — ${design.title}`}>
      <div className="space-y-3">
        <div className="flex items-start gap-3">
          <GeneratedThumb pngKey={design.pngKey} alt={design.title} />
          <p className="min-w-0 flex-1 text-sm leading-relaxed text-slate-600">
            Frame ini dibuat mesin <strong>Lukis</strong>. Ketuk tombol di bawah — Studio terbuka
            dengan nama, nomor, kategori, tema, dan foto peserta ini <strong>sudah terisi</strong>.
            Selesai edit, ketuk <strong>Simpan ke Laksha</strong> di Studio dan frame ini langsung terganti.
          </p>
        </div>
        {error && (
          <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-800">{error}</p>
        )}
        <div className="grid gap-2">
          <Button onClick={() => void openInStudio()} disabled={busy !== null}>
            {busy === 'buka' ? <Loader2 size={16} className="animate-spin" /> : <PencilRuler size={16} />}
            Edit di Studio Lukis
          </Button>
          <div className="flex gap-2">
            <Button variant="ghost" className="flex-1" onClick={() => void downloadFilled()} disabled={busy !== null}>
              {busy === 'unduh' ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
              Unduh file (.lukis)
            </Button>
            <Button variant="ghost" className="flex-1" onClick={() => fileRef.current?.click()} disabled={busy !== null}>
              {busy === 'unggah' ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
              Unggah hasil edit
            </Button>
          </div>
          <input ref={fileRef} type="file" accept=".lukis,image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => void onUploadEdited(e)} />
        </div>
      </div>
    </Modal>
  )
}
