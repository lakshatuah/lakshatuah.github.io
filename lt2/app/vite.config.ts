import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { rmSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Manifest precache untuk service worker (percepatan muat 2026-12-11):
 * SW statis di public/sw.js tidak tahu nama berkas ber-hash hasil build,
 * jadi build menulis daftar JS/CSS entry ke precache-manifest.json dan
 * SW mengunduhnya saat install. Hanya entry (bukan chunk lazy Admin/
 * Owner/mesin desain) supaya code-splitting tetap menghemat unduhan awal;
 * chunk lazy ter-cache runtime saat halamannya dibuka.
 */
function precacheManifest(): Plugin {
  return {
    name: 'laksha-precache-manifest',
    generateBundle(_options, bundle) {
      const files = Object.values(bundle)
        .filter((item) =>
          (item.type === 'chunk' && item.isEntry) ||
          (item.type === 'asset' && item.fileName.endsWith('.css')))
        .map((item) => item.fileName)
        .sort()
      this.emitFile({
        type: 'asset',
        fileName: 'precache-manifest.json',
        source: JSON.stringify({ files }),
      })
    },
  }
}

/**
 * PSD mati tidak ikut dist (review 2026-12-16): master fresh v1-v5.6
 * dan sadar-kamera lama (selain v2 yang dipakai) tidak dirujuk kode
 * mana pun (terverifikasi grep src) tetapi menyalin ±90 MB ke setiap
 * deploy. Berkas sumber di public/ TIDAK dihapus (arsip), hanya
 * salinan dist yang dipangkas sesudah build.
 */
const DEAD_PSD = [
  'master-fresh-v1.psd', 'master-fresh-v2.psd', 'master-fresh-v3.psd',
  'master-fresh-v4.psd', 'master-fresh-v5.psd', 'master-fresh-v5.1.psd',
  'master-fresh-v5.2.psd', 'master-fresh-v5.3.psd', 'master-fresh-v5.4.psd',
  'master-fresh-v5.5.psd', 'master-fresh-v5.6.psd',
  'master-sadar-kamera.psd', 'master-sadar-kamera-v3.psd',
  'master-sadar-kamera-v4.psd', 'master-sadar-kamera-v5.psd',
  'master-sadar-kamera-v6.psd', 'master-sadar-kamera-v7.psd',
]
function pruneDeadPsd(): Plugin {
  let outDir = 'dist'
  return {
    name: 'laksha-prune-dead-psd',
    apply: 'build',
    configResolved(config) { outDir = config.build.outDir },
    closeBundle() {
      for (const file of DEAD_PSD) {
        rmSync(join(outDir, 'templates', file), { force: true })
      }
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), precacheManifest(), pruneDeadPsd()],
  server: { port: 5173 },
})
