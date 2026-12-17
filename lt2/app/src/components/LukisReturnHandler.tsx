import { useEffect, useRef } from 'react'
import { useStore } from '../store/store'
import { useToast } from './ui'
import { gasSaveLukisMaster } from '../lib/gas'
import { renderEditedLukis } from '../lib/lukisEngine'
import {
  clearLukisStudioResult, readLukisStudioResult, replaceLukisAsset,
} from '../lib/lukisStudioBridge'

/**
 * Menerapkan hasil "Simpan ke Laksha" dari Studio Lukis: frame peserta
 * hasil edit menggantikan asetnya, master hasil edit tersimpan ke
 * server sebagai versi baru. Jalan saat webapp tampil lagi sesudah
 * kembali dari /studio/ (mount + fokus + state hidrasi berubah).
 */
export function LukisReturnHandler() {
  const { state, saveGeneratedDesign } = useStore()
  const toast = useToast()
  const busyRef = useRef(false)
  const designs = state.generatedDesigns
  const actor = state.currentUser?.name ?? state.currentUser?.email ?? 'staf'

  useEffect(() => {
    let alive = true
    const apply = async () => {
      if (busyRef.current) return
      const result = readLukisStudioResult()
      if (!result) return
      if (result.kind === 'asset') {
        const design = (designs ?? []).find((d) => d.id === result.designId)
        // Aset belum terhidrasi: tunggu state berikutnya, jangan buang hasil.
        if (!design) return
        busyRef.current = true
        try {
          const { dataUrl, warnings } = await renderEditedLukis(result.text)
          await replaceLukisAsset(design, dataUrl, saveGeneratedDesign, actor)
          clearLukisStudioResult()
          if (alive) {
            toast(warnings.length
              ? `Hasil edit Studio tersimpan. Peringatan: ${warnings.join('; ')}`
              : 'Hasil edit Studio tersimpan menggantikan frame peserta ini.')
          }
        } catch (err) {
          clearLukisStudioResult()
          if (alive) toast(err instanceof Error ? err.message : 'Hasil edit Studio gagal disimpan.', 'error')
        } finally { busyRef.current = false }
      } else {
        busyRef.current = true
        try {
          const saved = await gasSaveLukisMaster(result.text, 'master-frame-peserta.lukis')
          clearLukisStudioResult()
          if (alive) toast(`Master frame Lukis tersimpan sebagai v${saved.version}.`)
        } catch (err) {
          clearLukisStudioResult()
          if (alive) toast(err instanceof Error ? err.message : 'Master hasil edit gagal disimpan.', 'error')
        } finally { busyRef.current = false }
      }
    }
    void apply()
    const onFocus = () => void apply()
    window.addEventListener('focus', onFocus)
    return () => { alive = false; window.removeEventListener('focus', onFocus) }
  }, [designs, saveGeneratedDesign, actor, toast])

  return null
}
