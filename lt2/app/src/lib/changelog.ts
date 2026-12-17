/**
 * Catatan perubahan Laksha Tuah — SATU sumber yang sama untuk webapp
 * dan APK (permintaan pengguna 2026-12-16). Isi diambil dari sumber
 * nyata proyek: riwayat versi APK di ~/workspace/laksha-apk/PARITAS-100.md,
 * commit webapp di repo lt2, dan versi backend resmi yang tercatat di
 * dokumen yang sama. Jangan mengarang entri.
 *
 * Sinkronisasi APK: backend resmi mengirim `webapp.revision` +
 * `webapp.changelog` di bootstrap (konstanta WEBAPP_CHANGELOG di
 * Code.gs — WAJIB diperbarui bersama file ini setiap rilis webapp).
 * APK membandingkan revision bootstrap dengan revision yang dikenal
 * versi aplikasi terpasang; lebih besar = "ada perubahan webapp sejak
 * versi aplikasi ini". Revision naik monoton: YYYYMMDDNN.
 */

export type ChangelogScope = 'webapp' | 'backend' | 'apk'

export interface ChangelogEntry {
  /** Id stabil, mis. 'webapp-2026-12-16-folder' / 'apk-2.3.4'. */
  id: string
  date: string
  scope: ChangelogScope
  /** Label versi tampil, mis. 'APK 2.3.4' / 'Backend v35' / 'Webapp 16 Des 2026'. */
  version: string
  title: string
  items: string[]
}

/** Revisi webapp saat ini — naikkan setiap deploy webapp yang terlihat pengguna. */
export const WEBAPP_REVISION = 2026121705
export const WEBAPP_VERSION_LABEL = 'Webapp 17 Des 2026'

export const CHANGELOG: ChangelogEntry[] = [
  {
    id: "webapp-2026-12-17-ganti-foto-studio",
    date: "2026-12-17",
    scope: "webapp",
    version: "Webapp 17 Des 2026",
    title: "Ganti foto di Studio Lukis tetap di dalam frame",
    items: [
      "Saat mengedit frame peserta di Studio Lukis kini ada tombol Ganti Foto di header: pilih foto dari galeri, seret untuk menggeser dan atur Zoom, lalu Pakai Foto Ini. Foto baru otomatis terpotong pas mengisi kotak frame yang sama (sudut melengkung utuh, elemen lain tidak bergeser), lalu Simpan ke Laksha seperti biasa.",
    ],
  },
  {
    id: "webapp-2026-12-17-pilih-foto-edit-lukis",
    date: "2026-12-17",
    scope: "webapp",
    version: "Webapp 17 Des 2026",
    title: "Edit frame tertentu + foto peserta terisi di Studio",
    items: [
      "Folder peserta: tiap frame ber-frame kini punya tombol Edit berlabel Foto 1, Foto 2, dan seterusnya; tombol Edit besar membuka pemilih frame. Yang diedit dan diganti hasil Simpan ke Laksha adalah foto yang dipilih, bukan selalu Foto 1.",
      "Perbaikan foto gagal dimuat di panel Edit Studio Lukis: foto peserta kini dimuat lewat jalur yang sama dengan generate, jadi Studio terbuka dengan foto peserta terpasang. Pesan gagal tampil di dalam panel, tidak lagi menimpa tombol utama.",
    ],
  },
  {
    id: "webapp-2026-12-17-studio-langsung-terisi",
    date: "2026-12-17",
    scope: "webapp",
    version: "Webapp 17 Des 2026",
    title: "Edit frame Lukis langsung terbuka terisi di Studio",
    items: [
      "Tombol Edit pada hasil generate bermesin Lukis kini membuka Studio Lukis dengan nama, nomor, kategori, tema, dan foto peserta sudah terisi — tanpa unduh file dan tanpa Project → Open manual yang membuat Studio menampilkan master mentah.",
      "Di Studio ada tombol Simpan ke Laksha: hasil edit langsung menggantikan frame peserta (atau master tersimpan naik versi) dan siap dibagikan ke IG. Unduh/unggah file tetap tersedia sebagai cadangan.",
      "Tautan Kode sumber (AGPL-3.0) di Studio pindah ke header kecil, tidak lagi melayang menimpa toolbar editor.",
    ],
  },
  {
    id: "webapp-2026-12-17-edit-lukis-aset-lama",
    date: "2026-12-17",
    scope: "webapp",
    version: "Webapp 17 Des 2026",
    title: "Edit frame Lukis lama kini membuka Studio Lukis",
    items: [
      "Frame Peserta hasil mesin Lukis yang dibuat sebelum panel Edit Studio ada (atau yang metadata mesinnya hilang sesudah muat ulang) kini tetap membuka panel Edit di Studio Lukis, disimpulkan dari mesin event-nya. Tidak perlu generate ulang.",
      "Badge Lukis pada hasil generate juga tidak hilang lagi sesudah halaman dimuat ulang. Event mesin PSD dan template lain tetap editor lama seperti sebelumnya.",
    ],
  },
  {
    id: "webapp-2026-12-17-edit-lukis-studio",
    date: "2026-12-17",
    scope: "webapp",
    version: "Webapp 17 Des 2026",
    title: "Edit hasil generate Lukis membuka Studio Lukis",
    items: [
      "Hasil Frame Peserta bermesin Lukis (badge Lukis) bila diedit kini membuka panel Studio Lukis, bukan editor PSD lama: unduh file .lukis yang sudah terisi nama/nomor/kategori/tema/foto peserta, edit di Studio, lalu unggah hasil edit (PNG ekspor atau file .lukis hasil Save) untuk menggantikan frame peserta.",
      "Sesudah hasil edit tersimpan, folder aset dan Bagikan IG memakai frame terbaru. Hasil mesin PSD tetap membuka editor lama seperti sebelumnya.",
    ],
  },
  {
    id: "webapp-2026-12-16-generate-lukis",
    date: "2026-12-16",
    scope: "webapp",
    version: "Webapp 16 Des 2026",
    title: "Generate Frame Peserta dari master Lukis (pilot Tahap 3)",
    items: [
      "Template Designer: Owner memilih Mesin Frame Peserta per event — PSD (lama, bawaan) atau Lukis (pilot). Event yang tidak diubah tetap persis seperti sebelumnya.",
      "Event bermesin Lukis: Generate Semua, generate per peserta, dan unduh frame memakai master .lukis tersimpan; nama/nomor/kategori/tema/foto terisi otomatis, nama panjang mengecil sampai muat.",
      "Template lain (poster pemenang, sertifikat, stiker, banner) tetap mesin lama.",
    ],
  },
  {
    id: "webapp-2026-12-16-master-frame-lukis",
    date: "2026-12-16",
    scope: "webapp",
    version: "Webapp 16 Des 2026",
    title: "Master Frame Peserta versi Lukis bisa diedit di Studio dan disimpan ke Laksha",
    items: [
      "Template Designer: kartu Studio Lukis kini punya Edit Master Frame — master frame .lukis bertoken (nama, nomor, kategori, tema, foto) diunduh, dibuka di Studio, diedit, lalu file hasil Save diunggah kembali dan tersimpan di server dengan versi dan waktu simpan.",
      "Server memvalidasi file .lukis dan token wajibnya; file rusak atau token hilang ditolak dengan pesan jelas. Hanya Owner yang bisa menyimpan master.",
      "Ini pilot Tahap 2: generate peserta tetap memakai mesin PSD yang ada, belum berubah.",
    ],
  },
  {
    id: "webapp-2026-12-16-studio-lukis",
    date: "2026-12-16",
    scope: "webapp",
    version: "Webapp 16 Des 2026",
    title: "Studio Lukis (pilot) bisa dibuka dari Template Designer",
    items: [
      "Template Designer punya tombol Buka Studio Lukis: editor desain ala Canva sebagai halaman terpisah di /studio/, lengkap contoh poster .lukis yang bisa diimpor.",
      "Ini pilot Tahap 1: mesin PSD dan generate yang ada tidak berubah sama sekali.",
      "Studio adalah editor open-source Lukis (AGPL-3.0); tautan Kode sumber tersedia di Template Designer dan di halaman studio.",
    ],
  },
  {
    id: "webapp-2026-12-16-bagikan-ig-utama",
    date: "2026-12-16",
    scope: "webapp",
    version: "Webapp 16 Des 2026",
    title: "Bagikan untuk IG jadi tombol utama Aset, langsung dari daftar peserta",
    items: [
      "Daftar peserta Aset: tiap peserta punya tombol utama marun Bagikan untuk IG yang langsung terlihat — ketuk membagikan semua foto ber-frame (frame belum ada dibuat saat itu juga) dengan caption tersalin; Web Share bila didukung, jatuh ke ZIP jujur bila tidak.",
      "Folder peserta: Bagikan / Unduh untuk IG paling atas lebar penuh, Tandai Diposting dan Edit di bawahnya; panel centang foto tepat di bawah tombolnya.",
      "Menu titik tiga hanya lainnya: salin caption, ZIP, generate ulang, interaksi IG, arsip, hapus. Aksi utama tidak lagi tersembunyi di menu atau di bawah grid foto.",
    ],
  },
  {
    id: "apk-2.4.4",
    date: "2026-12-16",
    scope: "apk",
    version: "APK 2.4.4",
    title: "Bagikan ke IG tombol utama di daftar dan folder peserta",
    items: [
      "Daftar peserta Aset: tombol marun Bagikan ke IG selalu terlihat di tiap kartu peserta tanpa membuka folder atau titik tiga — semua foto ber-frame ke feed IG, frame belum lengkap dibuat dulu, caption tersalin.",
      "Folder peserta: Bagikan ke IG lebar penuh paling menonjol di atas Tandai Diposting dan Edit.",
      "Menu titik tiga hanya lainnya: Story, kolase, WhatsApp/Telegram, salin caption, ZIP, generate ulang, arsip, hapus.",
    ],
  },
  {
    id: "webapp-2026-12-16-aset-sederhana",
    date: "2026-12-16",
    scope: "webapp",
    version: "Webapp 16 Des 2026",
    title: "Aset sederhana 1+2+3: daftar peserta satu layar, folder tiga tombol, frame otomatis saat disetujui",
    items: [
      "Menu Aset langsung daftar peserta satu layar (foto kecil, nomor+nama, Belum/Sudah posting, ringkasan satu baris, cari/filter ringkas) — tab jenis aset hilang dari jalur utama; Pemenang dan Semua Jenis ada di titik tiga \"Jenis lain\".",
      "Folder peserta tiga tombol besar: Bagikan / Unduh untuk IG, Tandai Diposting, Edit; saklar kecil Mentah/Ber-frame (bawaan Ber-frame); caption, ZIP, interaksi IG, arsip, dan Generate Semua di titik tiga.",
      "Frame dibuat otomatis saat peserta disetujui (satuan dan massal) dan tetap saat Tandai Diposting bila belum ada; status siap tersimpan di server (frameReady), gagal tampil jujur dan bisa dicoba lagi dari folder peserta.",
      "Batas web tetap jujur: bagikan membuka menu bagikan perangkat atau mengunduh ZIP dengan caption tersalin — web tidak bisa posting langsung ke Instagram.",
      "Tampilan Metode Pembayaran dan field kupon dirapikan: penjelasan dipadatkan, field ketik tidak terjepit di HP.",
    ],
  },
  {
    id: "apk-2.4.3",
    date: "2026-12-16",
    scope: "apk",
    version: "APK 2.4.3",
    title: "Aset sederhana 1+2+3 sinkron webapp + perbaikan tampilan",
    items: [
      "Aset sederhana 1+2+3 sama seperti webapp: daftar peserta satu layar, folder tiga tombol besar (Bagikan, Tandai Diposting, Edit) dengan saklar Mentah/Ber-frame, frame otomatis saat peserta disetujui.",
      "Perbaikan tampilan APK: Metode Pembayaran dan field ketik (termasuk kupon) tidak lagi boros/terpotong.",
    ],
  },
  {
    id: 'webapp-2026-12-16-label-status-staf',
    date: '2026-12-16',
    scope: 'webapp',
    version: WEBAPP_VERSION_LABEL,
    title: 'Label status event staf jujur sesudah tenggat tutup + menu publik per peran',
    items: [
      'Badge status event di pemilih event staf, Dashboard Admin/Owner, Histori, Konten, Laporan Uji, dan Daftar kini membaca tenggat: event OPEN yang tanggal tutupnya sudah lewat tampil "Pendaftaran Ditutup" (kuning), sama seperti Beranda publik — bukan lagi hijau "Pendaftaran Dibuka".',
      'Pratinjau hero di Konten mengikuti keadaan efektif: sesudah tenggat tombolnya "Cek Status", bukan "Daftar Sekarang".',
      'Memperpanjang tanggal tutup di pengaturan event membuka label lagi dengan sendirinya; tanggal, status, dan data event tidak diubah.',
      'Menu publik/peserta disesuaikan per peran (sinkron APK): tab utama Beranda/Daftar/Cek Status, menu Lainnya hanya Galeri, Pemenang & Sertifikat, Testimoni, Privasi, Syarat, dan Tentang baru. Catatan Perubahan hanya tampil untuk Admin/Owner yang sudah login; publik tidak melihat catatan/rencana update maupun pengaturan notifikasi staf.',
    ],
  },
  {
    id: 'webapp-2026-12-16-perbaikan-review',
    date: '2026-12-16',
    scope: 'webapp',
    version: WEBAPP_VERSION_LABEL,
    title: 'Perbaikan review: pendaftaran ditutup jujur, Cek Status ringkas/detail, resi Anti Zonk server',
    items: [
      'Sesudah tenggat tutup, Beranda/Daftar/Galeri jujur menampilkan "Pendaftaran ditutup" dengan tanggal pengumuman; wizard tidak jalan dan membuka lagi otomatis bila Owner memperpanjang tanggal tutup.',
      'Cek Status nomor hanya ringkasan; detail lengkap dan form alamat pemenang dibuka dengan nomor WhatsApp + tanggal lahir anak, alamat tersimpan tampil kembali.',
      'Status ber-frame dan e-sertifikat mengikuti data server; resi Anti Zonk tersimpan di server.',
      'Aset tidak membuka semua folder saat cari/filter dan berpaginasi; Keuangan mengikuti pemilih event; galeri event lama dimuat dan berpaginasi.',
      'Prompt versi baru, judul/manifest benar, dan Catatan Perubahan dari backend tampil di dashboard Owner dan Admin.',
    ],
  },
  {
    id: 'webapp-2026-12-16-folder-peserta',
    date: '2026-12-16',
    scope: 'webapp',
    version: WEBAPP_VERSION_LABEL,
    title: 'Aset & Generate: satu folder per peserta + catatan perubahan',
    items: [
      'Tab Peserta kini satu folder per peserta (nomor, nama, kategori, status posting, jumlah Mentah/Ber-frame) dengan cari dan saringan — tidak ada lagi folder dobel.',
      'Folder dibuka berisi dua kelompok Mentah dan Ber-frame dengan pratinjau.',
      'Tombol Bagikan di folder: pilih Ber-frame (bawaan) atau Mentah, centang foto, bagikan lewat menu perangkat atau unduh ZIP; caption tersalin untuk ditempel manual di Instagram.',
      'Tandai Diposting membuat frame otomatis bila belum ada; statusnya tampil di folder dan gagal bisa dicoba lagi.',
      'Catatan perubahan ini tampil sama di webapp dan APK; backend mengirim revisi webapp di bootstrap agar APK tahu ada perubahan webapp.',
    ],
  },
  {
    id: 'apk-2.4.0',
    date: '2026-12-16',
    scope: 'apk',
    version: 'APK 2.4.0',
    title: 'Folder peserta satu pintu, auto-generate, maks foto, Catatan Perubahan',
    items: [
      'Aset tab Peserta: satu folder per peserta berisi Mentah dan Ber-frame, cari/filter, bagikan Ber-frame (bawaan) atau Mentah dengan centang foto.',
      'Tandai Diposting memicu auto-generate frame yang belum ada, status terlihat, gagal bisa dicoba lagi.',
      'Kuota foto jadi maksimal persis webapp: minimum 1, di bawah maksimal konfirmasi "Foto belum penuh".',
      'Halaman Catatan Perubahan dengan riwayat versi dan deteksi perubahan webapp.',
    ],
  },
  {
    id: 'backend-v41',
    date: '2026-12-16',
    scope: 'backend',
    version: 'Backend v41',
    title: 'Bootstrap membawa revisi + catatan perubahan webapp',
    items: ['Bootstrap publik dan staf kini membawa webapp.revision dan webapp.changelog agar APK mendeteksi perubahan webapp sejak versi aplikasi terpasang.'],
  },
  {
    id: 'apk-2.3.4',
    date: '2026-12-16',
    scope: 'apk',
    version: 'APK 2.3.4',
    title: 'Bug TEST, widget padat, feed IG semua foto',
    items: [
      'Judul event "…Photo Contest…" tidak lagi terbaca event TEST — pemasukan hari ini dan menunggu verifikasi di widget kembali benar.',
      'Widget tanpa ruang kosong berlebih dan baris keuangan tidak terpotong.',
      'Tombol "Feed IG (semua foto)" mengirim semua foto terpilih (maks 20) ke Instagram dalam satu intent, caption tersalin; foto juga tersimpan di galeri Pictures/Laksha Tuah sebagai cadangan.',
    ],
  },
  {
    id: 'apk-2.3.3',
    date: '2026-12-16',
    scope: 'apk',
    version: 'APK 2.3.3',
    title: 'Master widget pantau semua + thumbnail widget',
    items: [
      'Satu master widget "Laksha — Lengkap": peserta, keuangan, target 100, aksi cepat, dengan pratinjau isi sungguhan di pemilih widget.',
    ],
  },
  {
    id: 'apk-2.3.2',
    date: '2026-12-16',
    scope: 'apk',
    version: 'APK 2.3.2',
    title: 'Widget error total diperbaiki',
    items: ['Layout widget memakai kelas yang diizinkan RemoteViews — widget tidak lagi menampilkan error saat dimuat.'],
  },
  {
    id: 'apk-2.3.1',
    date: '2026-12-16',
    scope: 'apk',
    version: 'APK 2.3.1',
    title: 'Tata letak widget diperbaiki',
    items: ['Empat angka widget tampil semua, status tidak terpotong, judul tidak pecah, ukuran kecil ringkas.'],
  },
  {
    id: 'apk-2.3.0',
    date: '2026-12-16',
    scope: 'apk',
    version: 'APK 2.3.0',
    title: 'Satu widget lengkap',
    items: ['Widget mengambil data sendiri dan menampilkan event, hitung mundur, empat angka peserta, target 100, dan aksi cepat.'],
  },
  {
    id: 'webapp-2026-12-15-kuota-foto',
    date: '2026-12-15',
    scope: 'webapp',
    version: 'Webapp 15 Des 2026',
    title: 'Kuota foto jadi maksimal, bukan harus penuh',
    items: [
      'Boleh unggah di bawah maksimal paket (minimum 1 foto); di bawah maksimal muncul konfirmasi "Foto belum penuh".',
      'Sisa hasil generate peserta terhapus ikut dibersihkan.',
      'Nomor event adalah identitas asli — judul disusun sistem dari nomor event.',
    ],
  },
  {
    id: 'backend-v35',
    date: '2026-12-15',
    scope: 'backend',
    version: 'Backend v35',
    title: 'Bunyi notifikasi khas Laksha',
    items: ['Backend memilih kanal bunyi khas per perangkat untuk aplikasi 2.1.0 ke atas; aplikasi lama tetap kanal lama.'],
  },
  {
    id: 'apk-2.2.0',
    date: '2026-12-15',
    scope: 'apk',
    version: 'APK 2.2.0',
    title: 'QR peserta, live wallpaper pemenang, generate lebih cepat',
    items: [
      'QR peserta di Cek Status dan pindai QR oleh Admin membuka detail peserta.',
      'Live wallpaper pemenang berganti tiap 15 menit.',
      'Generate batch paralel CPU (bukan GPU) dengan cache foto dan master.',
    ],
  },
  {
    id: 'apk-2.1.0',
    date: '2026-12-15',
    scope: 'apk',
    version: 'APK 2.1.0',
    title: 'Kamera panduan, penjurian swipe, bunyi khas, aset pemenang, widget peserta',
    items: [
      'Kamera panduan 3:4 dengan peringatan buram/gelap/terang berlebih.',
      'Penjurian Mode Fokus geser kanan Kandidat, kiri Lewati, dengan getaran.',
      'Bunyi notifikasi khas peserta dan staf; sertifikat/wallpaper pemenang ke galeri; widget hitung mundur peserta.',
    ],
  },
  {
    id: 'backend-v34',
    date: '2026-12-15',
    scope: 'backend',
    version: 'Backend v34',
    title: 'Setujui/Tolak dari notifikasi',
    items: ['Notifikasi pendaftaran baru staf dikirim data-only agar aplikasi bisa menampilkan tombol Setujui/Tolak.'],
  },
  {
    id: 'apk-2.0.0',
    date: '2026-12-15',
    scope: 'apk',
    version: 'APK 2.0.0',
    title: 'Widget, aksi notifikasi, kunci biometrik, offline, bagikan IG',
    items: [
      'Widget layar utama staf; Setujui/Tolak dari notifikasi pendaftaran baru.',
      'Kunci sidik jari/wajah + PIN ruang staf; mode offline penuh staf dengan antrean kirim.',
      'Bagikan ke Instagram dari hasil generate dan poster, caption tersalin.',
    ],
  },
  {
    id: 'apk-1.9.0',
    date: '2026-12-15',
    scope: 'apk',
    version: 'APK 1.9.0',
    title: 'Semua push berguna',
    items: ['Push staf dan peserta untuk pendaftaran, verifikasi, pemenang, upgrade, testimoni, ringkasan harian, dan lainnya, dengan saklar per jenis.'],
  },
  {
    id: 'backend-v28',
    date: '2026-12-15',
    scope: 'backend',
    version: 'Backend v28',
    title: 'Pemicu push staf dan peserta',
    items: ['Backend mengirim push per pemicu dengan anti-spam dedupe; ringkasan harian 07.00 WIB.'],
  },
]

export const CHANGELOG_SCOPE_LABELS: Record<ChangelogScope, string> = {
  webapp: 'Webapp',
  backend: 'Backend',
  apk: 'APK',
}

/** Entri terbaru per lingkup (untuk ringkasan sinkronisasi). */
export const latestChangelogByScope = (scope: ChangelogScope): ChangelogEntry | undefined =>
  CHANGELOG.find((e) => e.scope === scope)
