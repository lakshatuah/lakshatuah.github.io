# Studio Lukis Laksha Tuah — kode sumber (AGPL-3.0)

Halaman studio di https://lakshatuah.web.id/studio/ adalah editor
[Lukis](https://github.com/enonforetsam/lukis-community) (open-source,
AGPL-3.0) yang dibangun sebagai satu berkas HTML statis dan ditanam
sebagai modul terpisah di Laksha Tuah Photo Contest.

- Versi yang dipakai dipin pada commit upstream
  `b68af8c` ("Redesign the README with a Volt hero, feature tiles and
  collapsible walkthroughs", 2026-12-16).
- Arsip source lengkap versi itu (termasuk skrip build `build.py`,
  kode Rust di `src/`, editor web di `web/`, font, dan aset) bisa
  diunduh di https://lakshatuah.web.id/studio/lukis-source.zip
  (salinan yang sama: `lt2/app/public/studio/lukis-source.zip` di repo ini).
- Build ulang: install Rust + target `wasm32-unknown-unknown`, lalu
  `python3 build.py` menghasilkan `dist/Lukis.html` dan
  `dist/Lukis-Starter.html`. Yang ditanam di Laksha adalah varian
  Starter (lebih ringan di HP) dengan satu tambahan skrip jembatan
  `laksha-bridge.js` (di folder ini dan di dalam arsip source):
  memuat proyek .lukis terisi dari webapp Laksha langsung ke kanvas,
  tombol "Simpan ke Laksha", tombol "Ganti Foto" (ganti foto peserta
  tetap di dalam kotak frame, dengan geser + zoom), dan tautan "Kode sumber (AGPL-3.0)"
  kecil di header editor.
- Lisensi: GNU Affero General Public License v3.0 — teks penuh di
  https://lakshatuah.web.id/studio/LICENSE.txt dan di dalam arsip
  source (`LICENSE`). Font, ikon, dan foto bawaan Lukis memakai
  lisensi masing-masing yang ikut di dalam arsip.
- Data peserta, keuangan, backend, dan rahasia Laksha Tuah tidak
  termasuk modul ini dan tidak dibuka.
