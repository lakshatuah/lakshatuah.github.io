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
export const WEBAPP_REVISION = 2026122809
export const WEBAPP_VERSION_LABEL = 'Webapp 28 Des 2026'

export const CHANGELOG: ChangelogEntry[] = [
  {
    "id": "webapp-2026-12-28-keuangan-koreksi-v176",
    "date": "2026-12-28",
    "scope": "webapp",
    "version": "Webapp 28 Des 2026",
    "title": "Keuangan: seharusnya terkumpul, sudah terkumpul, kurang dan lebih bayar",
    "items": [
      "Menu Keuangan Owner kini membuka tab Koreksi Bayar: seharusnya terkumpul, sudah terkumpul, sisa kurang bayar, dan lebih bayar untuk event yang dipilih, dihitung server dari harga akhir dan jumlah sudah dibayar hasil koreksi Edit Data — angka yang sama dengan pratinjau koreksi. Golden FREE harga akhirnya Rp0; peserta ditolak atau terhapus tidak dihitung; menunggu verifikasi tetap dihitung dan aturannya tertulis di layar.",
      "Daftar kurang bayar urut dari yang terbesar dan daftar lebih bayar terpisah, bisa dicari, dan mengetuk peserta langsung membuka Edit Data peserta itu di bagian Paket & uang. Selisih hanya catatan koreksi — bukan kredit, bukan janji refund — dan tidak menambah omzet atau laba; modal, laba, dan skenario impas campuran paket tidak berubah definisinya.",
      "Laporan Excel dan CSV keuangan menambah kolom harga akhir, sudah dibayar, selisih, dan status bayar per peserta. Backend v119 dan webapp v176 memakai kontrak koreksi keuangan yang sama; aplikasi Android menyusul dengan kontrak yang sama. Data peserta, harga, dan modal tidak diubah oleh rilis ini."
    ]
  },
  {
    "id": "webapp-2026-12-28-edit-peserta-menyeluruh-v175",
    "date": "2026-12-28",
    "scope": "webapp",
    "version": "Webapp 28 Des 2026",
    "title": "Edit Data Peserta menyeluruh dengan pratinjau koreksi",
    "items": [
      "Edit Data Peserta kini berkelompok buka-tutup Data anak, Paket & uang, Foto, Status & nomor, dan Riwayat. Sebelum simpan ada Pratinjau koreksi dari server yang menampilkan perubahan, peringatan, dan keuangan lama menjadi baru tanpa mengubah data apa pun; tombol Simpan koreksi baru menulis sesudah pratinjau diperiksa.",
      "Owner bisa mengoreksi paket, promo paket atau Special Offer yang sudah berakhir, voucher bertumpuk pasang/lepas, Golden Ticket dua arah, jumlah sudah dibayar dan selisih kurang/lebih, kategori manual, status peserta, serta tukar nomor atau pindah nomor kosong. Admin tetap bisa data anak dan foto (tambah, hapus, ganti, urut, tandai bukti); bagian Owner terkunci beralasan dan server menegakkannya.",
      "Foto melebihi kuota hanya diperingatkan, bukti bayar di luar kuota, menolak peserta memperingatkan foto/topik/arsip yang terhapus, dan snapshot pemenang tetap beku. Backend v118 dan webapp v175 memakai kontrak koreksi yang sama; aplikasi Android 2.8.36 menyusul dengan kontrak yang sama. Data peserta live tidak diubah oleh rilis ini."
    ]
  },
  {
    "id": "webapp-2026-12-28-pusat-teks-ringkas-v174",
    "date": "2026-12-28",
    "scope": "webapp",
    "version": "Webapp 28 Des 2026",
    "title": "Pusat Teks ringkas, token publik terisi bersih",
    "items": [
      "Pengumuman Beranda, syarat singkat Daftar, bagikan link, caption, dan WA kini mengisi token event, tema, dan IG resmi sebelum tampil; token kosong atau tidak dikenal dibuang bersih tanpa sisa tanda baca, jadi tidak ada lagi {…} mentah di layar peserta. Di editor Pusat Teks token tetap terlihat beserta contoh terisinya.",
      "Pusat Teks lebih ringkas: DM Rekrut dan Template Isian Peserta jadi kartu alat di atas dengan contoh satu baris serta tombol Salin dan Bagikan, tidak diulang di daftar bawah. Daftar bawah berkelompok Caption IG, WhatsApp, DM, dan Lainnya yang buka-tutup satu terbuka, ada pencarian kecil untuk lompat ke teks, dan kartu tertutup hanya judul, label Bawaan atau Diubah, dan tombol Edit besar.",
      "Edit dan tambah variasi lebih enak: editor satu layar HP dengan nama variasi, sisip token cepat di posisi kursor, contoh terisi langsung, Simpan dan jadikan aktif atau Simpan variasi, serta daftar variasi untuk mengaktifkan, mengedit, menduplikat, dan menghapus dengan tepat satu yang aktif. Perubahan belum disimpan diperingatkan saat kembali dan drafnya tersimpan di perangkat, tidak hilang pindah aplikasi atau reload, lalu dibersihkan setelah simpan atau dibuang.",
      "Template Isian Peserta tetap satu sumber server yang sama dibaca Pusat Teks dan Daftar Manual. Aplikasi Android 2.8.35 dan backend v117 memakai kontrak kelompok dan variasi yang sama. Isi teks bawaan, teks editan, data peserta, dan harga tidak berubah."
    ]
  },
  {
    "id": "webapp-2026-12-28-daftar-anti-crash-v173",
    "date": "2026-12-28",
    "scope": "webapp",
    "version": "Webapp 28 Des 2026",
    "title": "Daftar anti-crash, sinkron APK 2.8.34",
    "items": [
      "Aplikasi Android 2.8.34 memperbaiki crash saat membuka Daftar: urutan state layar pendaftaran dan pemilih pembayaran kini stabil saat data event berubah kosong menjadi terisi, event tutup menjadi buka, atau metode pembayaran berubah. Pola yang sama disisir di layar publik, Admin, dan Owner.",
      "Webapp Daftar diperiksa setara (paket, Golden Ticket, usia manual, pembayaran QRIS diperbesar, kembali Beranda) dan tidak berubah perilaku. Data peserta, harga, hadiah, kupon, dan template tidak berubah."
    ]
  },
  {
    "id": "webapp-2026-12-28-tombol-header-menu-rapi-v172",
    "date": "2026-12-28",
    "scope": "webapp",
    "version": "Webapp 28 Des 2026",
    "title": "Tombol Beranda, header, dan menu lebih rapi",
    "items": [
      "Tombol Daftar Sekarang dan Cek Status di Beranda kini sama lebar dan sama tinggi berjajar memenuhi kartu (Daftar maroon, Cek Status putih).",
      "Tombol Ruang Owner/Admin/Publik dan badge perhatian tidak lagi mepet tepi: badge berada di dalam tombol. Chip Event dan subjudul header tidak terpotong kasar di layar sempit.",
      "Menu Publik: tombol WhatsApp dan Instagram tampil utuh dengan nomor dan username lengkap, bertumpuk penuh di layar sempit. Label header dan menu Publik/Admin/Owner disisir agar tidak terpotong. Fungsi, badge, kontak, dan data tidak berubah."
    ]
  },
  {
    "id": "webapp-2026-12-28-galeri-peserta-rapi-v171",
    "date": "2026-12-28",
    "scope": "webapp",
    "version": "Webapp 28 Des 2026",
    "title": "Galeri Peserta lebih rapi",
    "items": [
      "Nama peserta di galeri hanya menampilkan nama, sampul kartu memakai frame resmi atau tanda frame sedang disiapkan, dan tinggi kartu seragam. Aplikasi Android 2.8.32 memakai tampilan yang sama. Data peserta dan harga tidak berubah."
    ]
  },
  {
    "id": "webapp-2026-12-28-footer-menu-lega-v170",
    "date": "2026-12-28",
    "scope": "webapp",
    "version": "Webapp 28 Des 2026",
    "title": "Footer menu lebih lega, ketuk peran aktif menutup menu",
    "items": [
      "Footer menu Admin/Owner dibesarkan dan diberi jarak aman dari tepi bawah: identitas Masuk sebagai lebih jelas, tombol Pindah ruang Publik/Admin/Owner lebih tinggi dan enak ditekan, area menu tetap menggulir sendiri dan menu terakhir tetap tercapai.",
      "Mengetuk peran lain langsung menampilkan menu peran tersebut di sheet yang sama; mengetuk peran yang sedang aktif sekali lagi menutup menu. Ruang Owner untuk akun Admin tampil tidak bisa dipilih dengan alasan Ruang Owner khusus akun Owner.",
      "Keluar tetap ikon kecil jauh dari tombol peran dan selalu meminta konfirmasi. Aplikasi Android 2.8.31 memakai perilaku yang sama. Data peserta, harga, hadiah, kupon, dan template tidak berubah."
    ]
  },
  {
    "id": "webapp-2026-12-28-menu-footer-aman-v169",
    "date": "2026-12-28",
    "scope": "webapp",
    "version": "Webapp 28 Des 2026",
    "title": "Menu ringkas: Keluar tidak rawan kepencet, pindah ruang langsung tampil",
    "items": [
      "Footer menu Admin/Owner tetap statis dan ringkas, tetapi tombol Keluar tidak lagi sejajar Pindah ruang. Keluar kini ikon kecil di bagian identitas dan selalu meminta konfirmasi Keluar dari akun? dengan pilihan Batal/Keluar, termasuk ikon keluar di header, jadi satu ketukan tidak sengaja tidak langsung mengeluarkan akun.",
      "Pindah ruang kembali tiga tombol berjajar penuh selebar footer: Publik, Admin, Owner. Mengetuk ruang lain langsung mengganti isi menu, judul, badge, dan peran aktif di sheet yang sama tanpa menutup lalu membuka menu lagi. Area menu tetap menggulir sendiri dan menu terakhir tetap tercapai di HP kecil.",
      "Aplikasi Android 2.8.30 memakai perilaku yang sama. Data peserta, harga, hadiah, kupon, dan template tidak berubah."
    ]
  },
  {
    "id": "webapp-2026-12-28-edit-data-peserta-v168",
    "date": "2026-12-28",
    "scope": "webapp",
    "version": "Webapp 28 Des 2026",
    "title": "Edit data peserta untuk Admin dan Owner",
    "items": [
      "Admin dan Owner kini bisa mengedit data peserta dari folder peserta di Aset dan dari Verifikasi: nama, tanggal lahir atau usia manual tahun+bulan, domisili, Instagram, dan WhatsApp. Kategori dihitung ulang server dari usia dan kategori yang dibuka event; nomor peserta, label FREE Golden, dan snapshot pemenang tidak berubah.",
      "Paket dan status bayar hanya bisa diubah Owner (Admin melihatnya terkunci beserta alasannya; server menolak perubahan Admin). Ganti paket menghitung ulang harga efektif server termasuk promo yang sedang hidup, kupon lama dipertahankan sebagai potongan nominal dibatasi harga baru tanpa mengonsumsi kupon lagi, dan keuangan terkoreksi pada baris peserta yang sama. Paket/status Golden FREE tidak bisa diubah, foto melebihi kuota paket baru hanya diperingatkan, tidak dihapus.",
      "Setiap edit tercatat riwayatnya (siapa, kapan, field lama menjadi baru, WhatsApp ter-mask). Edit nama/usia/domisili/kategori/paket menandai frame perlu generate ulang sampai generate/arsip berikutnya berhasil, arsip lama tidak ditimpa. Data yang berubah di server, kemungkinan duplikat nama+WA/IG, dan kiriman ulang edit yang sama ditangani aman tanpa dobel; edit yang gagal jaringan tersimpan di perangkat dan bisa dikirim ulang.",
      "Menu Admin dan Owner lebih ringkas dan tidak lagi memenuhi selayar: header event ringkas, grup menu rapat dua kolom ikon+label yang tidak terpotong dengan badge perhatian tetap, area menu bisa digulir, dan bagian Masuk sebagai di bawah selalu terlihat statis (identitas, versi, peran, Pindah ruang, Keluar) tanpa menutupi menu terakhir. Tidak ada menu yang dihilangkan dan urutan grup tetap sama."
    ]
  },
  {
    "id": "webapp-2026-12-27-tempel-share-peserta-v167",
    "date": "2026-12-27",
    "scope": "webapp",
    "version": "Webapp 27 Des 2026",
    "title": "Tempel data peserta di Daftar Manual + template isian di Pusat Teks",
    "items": [
      "Daftar Manual Admin/Owner webapp kini punya kotak Tempel data peserta: tempel chat peserta, tekan Baca data, formulir terisi dengan tanda Terbaca, Perlu dicek, atau Kosong per kolom. Parser membaca label Indonesia yang bervariasi (nama, kembar, usia, tanggal lahir, domisili, IG, WA, paket, kupon, kode Golden) dan tidak menebak data yang tidak tertulis. Tidak ada simpan otomatis dan teks chat asli tidak disimpan di server.",
      "Status bawaan Reguler Daftar Manual kini Sudah bayar (tetap bisa diubah), Golden tetap FREE. Foto unggah sampai 10, satu foto bisa ditandai Bukti bayar dan keluar dari kuota, foto melebihi kuota paket memberi peringatan dan menahan simpan, foto boleh menyusul. Nama, usia, domisili, dan paket wajib; IG dan WA boleh kosong. Peserta yang mungkin duplikat diperingatkan sebelum simpan dengan pilihan entri baru atau batal.",
      "Pusat Teks bertambah satu teks: Template isian peserta (kunci template_isian_peserta), bisa diedit per event, disalin, dan dibagikan ke DM/WA; berlaku untuk event lama dan baru karena teks bawaan server yang dipakai sampai variasi aktif disimpan. Simpan dobel dengan draft yang sama kini dicegah server: kiriman ulang mengembalikan peserta yang sudah tersimpan, bukan membuat peserta kedua. Data peserta, harga, dan kupon tidak berubah."
    ]
  },
  {
    "id": "webapp-2026-12-27-aset-lebih-cepat-v166",
    "date": "2026-12-27",
    "scope": "webapp",
    "version": "Webapp 27 Des 2026",
    "title": "Menu Aset dibuka lebih cepat di webapp dan aplikasi 2.8.27",
    "items": [
      "Menu Aset & Generate kini menampilkan daftar peserta dari cache lokal lebih dulu, lalu menyegarkan data server di latar dengan strip kecil; thumbnail hanya dimuat untuk baris halaman yang terlihat dan editor tidak lagi dimuat sebelum tombol Edit dipakai.",
      "Aplikasi Android 2.8.27 memakai cara yang sama: daftar tampil dari cache, thumbnail baris kecil, prefetch hanya halaman terlihat, dan editor Craft tidak dipanaskan hanya karena menu Aset dibuka. Perbaikan crash Generate ulang paksa dan diagnostik tahap tetap dipertahankan.",
      "Server ikut dipercepat: daftar arsip bisa meminta thumbnail saja, batch foto membaca arsip sekali bukan per foto, dan catatan perubahan tidak dikirim ulang ke aplikasi/webapp yang sudah tahu revisinya. Data peserta, harga, hadiah, kupon, dan template tidak berubah."
    ]
  },
  {
    "id": "webapp-2026-12-27-crash-generate-ulang-paksa-v165",
    "date": "2026-12-27",
    "scope": "webapp",
    "version": "Webapp 27 Des 2026",
    "title": "Crash Generate ulang paksa aplikasi 2.8.26 dibetulkan",
    "items": [
      "Aplikasi Android 2.8.26 membetulkan crash Generate ulang paksa: progress strip arsip tidak lagi membaca hitungan kosong saat antrean selesai.",
      "Diagnostik crash aplikasi dipasang sejak aplikasi mulai dengan jejak tahap terakhir per foto, render, PSD, dan arsip yang selalu bisa disalin. Memori generate jauh lebih ringan untuk HP RAM 4 GB seperti OPPO A17 dan Oppo F9.",
      "Webapp hanya menaikkan versi cache dan catatan perubahan ini supaya sinkron; data dan alur pendaftaran tidak berubah."
    ]
  },
  {
    "id": "webapp-2026-12-27-anti-force-close-v164",
    "date": "2026-12-27",
    "scope": "webapp",
    "version": "Webapp 27 Des 2026",
    "title": "Anti force close: generate dan unduh arsip lebih ringan di HP kecil",
    "items": [
      "Aplikasi Android 2.8.25 diperbaiki supaya tidak force close saat generate dan saat koneksi bermasalah; cache dan kerja paralelnya dibatasi, dan bila aplikasi sempat tertutup, catatan crash-nya bisa disalin untuk dilaporkan.",
      "Webapp ikut dibatasi: thumbnail frame dari server diunduh maksimal 2 bersamaan, PNG frame penuh satu per satu, dan konversi berkas ZIP/bagikan juga satu per satu, supaya memori browser tidak ditekan banyak PNG besar sekaligus — batas konservatif ini dirancang aman untuk HP RAM 4 GB seperti Oppo F9 (Android 10) dan OPPO A17.",
      "Bila unduh frame gagal, statusnya berbahasa manusia (termasuk bila memori HP penuh) dan bisa dicoba lagi, bukan pesan teknis. Data dan alur pendaftaran tidak berubah."
    ]
  },
  {
    "id": "webapp-2026-12-27-frame-rapi-voucher-tumpuk-v163",
    "date": "2026-12-27",
    "scope": "webapp",
    "version": "Webapp 27 Des 2026",
    "title": "Teks frame rapi lagi + voucher bisa ditumpuk",
    "items": [
      "Nama peserta yang tersimpan bersama baris Usia/Domisili/Instagram kini dipisah sebelum digenerate: frame hanya menampilkan nama di baris nama, usia dan domisili satu kali di barisnya, tidak bertumpuk dan tidak dobel. Nama panjang muat rapi maksimal dua baris di kotak DATA PESERTA.",
      "Voucher/kupon kini bisa ditumpuk lebih dari satu dalam satu pendaftaran: tambah kode satu per satu sebelum memilih pembayaran, lihat potongan tiap kupon dan totalnya, lepas kupon yang tidak jadi dipakai. Kupon ditumpuk di atas harga promo dan totalnya tidak melebihi harga sesudah promo. Golden Ticket FREE tetap tanpa kupon.",
      "Frame hasil unduhan arsip server tidak lagi ditandai Menunggu unggah dan tidak diunggah ulang. Tombol Arsip di kartu foto tampil utuh, tidak terpotong."
    ]
  },
  {
    "id": "webapp-2026-12-27-sinkron-arsip-instan-v162",
    "date": "2026-12-27",
    "scope": "webapp",
    "version": "Webapp 27 Des 2026",
    "title": "Frame dari HP lain langsung tampil, tanpa generate ulang",
    "items": [
      "Membuka daftar Aset kini menyiapkan thumbnail frame semua peserta dari server di latar belakang; membuka folder peserta langsung menampilkan thumbnail frame dari perangkat lain, lalu frame penuhnya menyusul terunduh dengan strip progress kecil. Tidak ada lagi label Frame belum dibuat bila arsip server sebenarnya ada.",
      "Tombol utama folder mengikuti keadaan: frame belum siap tetapi arsip server ada = Unduh frame dari server, belum ada arsip = Generate frame, frame siap = Bagikan / Unduh untuk IG. Hitungan Ber-frame menggabungkan arsip server dan hasil lokal.",
      "Header folder peserta lebih jelas: nama sebagai judul, chip FREE/nomor dan kategori, sampul kecil, serta baris Usia, Domisili, dan Instagram berlabel yang tidak terpotong di HP."
    ]
  },
  {
    "id": "webapp-2026-12-27-arsip-strip-progress-v161",
    "date": "2026-12-27",
    "scope": "webapp",
    "version": "Webapp 27 Des 2026",
    "title": "Antrean arsip jadi strip progress ringkas, tidak menutupi layar",
    "items": [
      "Banner arsip aplikasi dan webapp kini strip progress tipis: Mengarsipkan hasil generate, progress bar, Terkirim X/Y, dan satu baris peserta/foto yang sedang jalan. Daftar panjang per kiriman dibuang; rincian hanya kegagalan saat diketuk, dengan Coba lagi dan Hapus berkonfirmasi yang tidak menghapus frame peserta.",
      "Kiriman arsip lama aplikasi yang menunjuk folder kini diselesaikan ke berkas frame sebenarnya dari indeks lokal peserta+foto lalu terkirim; bila berkasnya sudah tidak ada di HP, pesannya berbahasa manusia dengan tombol Generate ulang, tanpa path teknis. Judul Pengaturan Notifikasi aplikasi muat penuh di HP sempit."
    ]
  },
  {
    "id": "webapp-2026-12-27-notifikasi-uji-fix-v160",
    "date": "2026-12-27",
    "scope": "webapp",
    "version": "Webapp 27 Des 2026",
    "title": "Notifikasi uji diperbaiki: tombol aplikasi tidak gagal lagi, pesan gagal berwarna peringatan",
    "items": [
      "Tombol Kirim notifikasi uji di aplikasi Android kini mengirim dari latar belakang dan menunggu token HP terdaftar dulu, jadi tidak gagal lagi dengan pesan teknis. Tombol terkunci selama mengirim supaya tidak dobel ketuk.",
      "Pesan hasil kirim uji kini jujur warnanya: sukses hijau, gagal merah peringatan dengan bahasa yang mudah dipahami, di aplikasi dan webapp.",
      "Judul Pengaturan Notifikasi di aplikasi tidak terpotong lagi di layar HP kecil. Antrean arsip server aplikasi kini berlabel Frame PNG + thumbnail / PSD edit, diringkas per foto dengan progres terkirim dari total, dan kiriman dobel diruntuhkan. Notifikasi pendaftaran baru sungguhan tetap lengkap dengan tombol Approve/Tolak berlabel uji yang tidak mengubah data."
    ]
  },
  {
    "id": "webapp-2026-12-27-notifikasi-uji-v159",
    "date": "2026-12-27",
    "scope": "webapp",
    "version": "Webapp 27 Des 2026",
    "title": "Pengaturan Notifikasi + tombol Kirim notifikasi uji",
    "items": [
      "Admin dan Owner kini punya menu Pengaturan Notifikasi di webapp dengan tombol Kirim notifikasi uji: contoh notifikasi pendaftaran baru berlabel uji terkirim ke HP staf akun ini, tampilannya sama seperti sungguhan dan tombol Approve/Tolak-nya tidak mengubah data apa pun.",
      "Notifikasi pendaftaran baru kini membawa nama anak, nomor/FREE, kategori, paket, jumlah foto, status bayar, dan event dari server. Bila saklar Pendaftaran baru atau izin HP mati, hasil kirim uji menyatakan alasannya dengan jujur."
    ]
  },
  {
    "id": "webapp-2026-12-27-arsip-generate-lintas-device-v158",
    "date": "2026-12-27",
    "scope": "webapp",
    "version": "Webapp 27 Des 2026",
    "title": "Hasil generate tersimpan di server, tampil di semua perangkat",
    "items": [
      "Frame dan PSD peserta kini tersimpan di server per foto: membuka folder peserta di perangkat lain langsung menampilkan hasil generate yang sama tanpa generate ulang.",
      "Hasil lama yang baru ada di satu perangkat diunggah otomatis di latar belakang saat foldernya dibuka, dengan status jujur per peserta dan per foto: Tersimpan di server, Menunggu unggah, atau Gagal unggah beserta sebab dan tombol coba lagi.",
      "Edit membuka PSD terbaru dari server bila PSD lokal tidak ada; simpan edit, generate ulang paksa, dan ganti foto mengarsipkan hasil baru menggantikan yang lama di server, termasuk thumbnail sampul galeri."
    ]
  },
  {
    "id": "webapp-2026-12-26-audit-fix-v157",
    "date": "2026-12-26",
    "scope": "webapp",
    "version": "Webapp 26 Des 2026",
    "title": "Perbaikan audit: promo habis, kupon, cek status, galeri ringan, dan menu Owner",
    "items": [
      "Promo yang habis/berakhir di tengah pendaftaran kini bisa dilanjutkan dengan harga normal yang benar di total dan saat kirim, tanpa mengulang dari awal. Daftar Lagi mengosongkan paket, Golden Ticket, kupon, metode bayar, dan promo sebelumnya.",
      "Kupon potongan kini diisi sebelum memilih metode pembayaran/QRIS, dan jelas bedanya dengan Golden Ticket FREE: kupon lama yang gratis penuh disebut kupon gratis penuh, bukan Golden Ticket.",
      "Cek Status: peserta usia manual membuka detail dengan WhatsApp + usia tahun/bulan, peserta FREE cukup WhatsApp, dan tanggal lahir diisi dd/mm/yyyy. Frame Bagikan selalu tertulis 20rbu untuk semua paket termasuk Golden.",
      "Kirim pendaftaran menampilkan progres per tahap dan per foto; bila gagal, foto yang sudah terkirim tidak diunggah ulang. Halaman publik menyegar berkala dan saat kembali fokus tanpa mengganggu isian.",
      "Pusat Teks: pengumuman aktif tampil di Beranda, syarat singkat tampil di Daftar, dan DM rekrut bisa disalin dari Pusat Teks. Golden Ticket bisa dibatalkan dan masa berlakunya diubah Admin/Owner dengan konfirmasi.",
      "Owner kini punya menu dan Aksi Cepat Verifikasi serta Pengiriman dengan badge jumlah menunggu. Galeri memakai thumbnail kecil sampul frame supaya lebih ringan, dan tautan lama seperti /public/daftar diarahkan ke halaman yang benar."
    ]
  },
  {
    "id": "webapp-2026-12-26-kupon-edit-hapus",
    "date": "2026-12-26",
    "scope": "webapp",
    "version": "Webapp 26 Des 2026",
    "title": "Tombol Edit dan Hapus kupon hidup lagi",
    "items": [
      "Kupon buatan Owner yang sudah pernah dipakai kini tetap bisa diedit (nilai potongan, paket berlaku, limit, kedaluwarsa), dinonaktifkan/diaktifkan, dan dihapus dengan konfirmasi — di aplikasi dan webapp.",
      "Perubahan kupon berlaku untuk pemakaian berikutnya; potongan peserta yang sudah daftar tidak berubah.",
      "Kupon undian/penjurian tetap hanya bisa dinonaktifkan, dengan alasan tertulis di kartunya."
    ]
  },
  {
    "id": "webapp-2026-12-26-galeri-per-peserta",
    "date": "2026-12-26",
    "scope": "webapp",
    "version": "Webapp 26 Des 2026",
    "title": "Galeri Peserta kini satu kartu per peserta",
    "items": [
      "Galeri publik menampilkan satu kartu untuk tiap peserta terposting, bukan satu kartu untuk tiap foto. Sampul kartu memakai foto ber-frame resmi peserta bila sudah tersedia; bila belum, foto pertama peserta yang tampil.",
      "Ketuk kartu peserta untuk melihat semua foto peserta itu: geser untuk berpindah foto, cubit atau ketuk dua kali untuk zoom 1–5x, dengan penanda posisi foto (misalnya 2 / 5).",
      "Tab Semua, Baby, Kids, dan Open kini menghitung peserta, bukan foto. Pencarian tetap bisa memakai nama anak, nomor peserta, atau FREE, dan peserta terbaru tampil paling atas.",
      "Hanya peserta yang sudah diposting panitia yang tampil di galeri, sama seperti sebelumnya. Data peserta dan template tidak berubah."
    ]
  },
  {
    "id": "webapp-2026-12-26-hadiah-detail-paket",
    "date": "2026-12-26",
    "scope": "webapp",
    "version": "Webapp 26 Des 2026",
    "title": "Hadiah yang diperebutkan di Detail Paket menampilkan nama predikat sebenarnya",
    "items": [
      "Baris hadiah di Detail Paket dan tab Hadiah kini menampilkan nama predikat sebenarnya dari daftar hadiah event (mis. Best of the Best, Juara Umum, Juara Harapan), dengan kategori dan jumlah slot sebagai keterangan di bawahnya — tidak lagi tampil sebagai tanda pisah dan nomor slot berulang.",
      "Hadiah uang tunai, piala, dan piagam tiap predikat tampil satu kali; label Golden Ticket dan Voucher di kanan cukup jumlah slotnya karena namanya sudah menjadi judul baris.",
      "Giveaway tidak ikut daftar hadiah yang diperebutkan. Nilai dan nama hadiah yang diatur Owner tidak berubah.",
      "Penyisiran sinkronisasi: edit FAQ, konten Beranda, paket/promo, dan slide Beranda oleh Owner kini langsung tampil di semua permukaan webapp tanpa menunggu refresh; batas usia Baby/Kids yang diatur Owner kini tersimpan di server dan dipakai klasifikasi pendaftaran.",
      "Caption pemenang, caption promo, dan teks WA pemenang/pengiriman hadiah kini membaca teks aktif Pusat Teks. Peserta Golden Ticket tampil FREE (bukan #000) di penjurian, poster pemenang, sertifikat, dan pengiriman."
    ]
  },
  {
    "id": "webapp-2026-12-26-detail-paket-promo-usia",
    "date": "2026-12-26",
    "scope": "webapp",
    "version": "Webapp 26 Des 2026",
    "title": "Detail Paket menampilkan promo dan hadiah event yang benar, kotak usia manual terbaca jelas",
    "items": [
      "Kotak usia tahun dan bulan (form daftar peserta, claim Golden Ticket, dan Daftar Manual Admin) kini dua kotak sama lebar dengan satuan di bawahnya: angka yang diketik tampil utuh di tengah kotak dan tidak terpotong lagi di layar HP.",
      "Detail Paket saat promo paket hidup kini menampilkan harga promo besar, harga normal dicoret, label PROMO, periode dan sisa kuota promo bila diatur, serta setara per foto dari harga promo — sama di langkah Paket, halaman Paket, dan Beranda. Nilai harga dan promo yang diatur Owner tidak berubah.",
      "Bagian Hadiah yang diperebutkan di Detail Paket membaca daftar hadiah event aktif yang sama dengan tab Hadiah Beranda, lengkap dengan kategori dan jumlah slot tiap predikat.",
      "Manfaat paket yang tersimpan sebagai teks berpipa kini tampil sebagai poin-poin rapi tanpa tanda pipa."
    ]
  },
  {
    "id": "webapp-2026-12-26-usia-manual",
    "date": "2026-12-26",
    "scope": "webapp",
    "version": "Webapp 26 Des 2026",
    "title": "Tidak mau isi tanggal lahir? Kini isi usia tahun dan bulan, kategori dihitung otomatis",
    "items": [
      "Pilihan \"Tidak mau isi tanggal lahir?\" di form daftar peserta (termasuk claim Golden Ticket) dan form Daftar Manual Admin kini membuka dua kotak usia tahun dan bulan, bukan lagi pilihan kategori: di bawahnya langsung tampil Masuk kategori Baby/Kids/Open sesuai batas kategori event.",
      "Bulan 12 ke atas ditolak dengan pesan Bulan maksimal 11, tambahkan ke tahun, dan usia yang masuk kategori yang tidak dibuka di event ini tidak bisa lanjut dengan pesan yang jelas.",
      "Frame peserta usia manual menampilkan Usia: 1 tahun 3 bulan (atau Usia: 8 bulan / Usia: 5 tahun), cek status menampilkan usia dan kategori, dan Admin menandai peserta ini sebagai usia pilihan sendiri serta tetap bisa memindah kategorinya.",
      "Daftar Manual Admin tetap boleh kosong usia dan tanggal lahir; isian usia sebagian divalidasi sama seperti form peserta. Data lama kategori pilihan sendiri tetap terbaca seperti sebelumnya."
    ]
  },
  {
    "id": "webapp-2026-12-26-golden-claim-apk",
    "date": "2026-12-26",
    "scope": "webapp",
    "version": "Webapp 26 Des 2026",
    "title": "Claim Golden Ticket publik di aplikasi sama seperti webapp, urutan paket dibetulkan",
    "items": [
      "Form Daftar aplikasi Android kini punya kotak Punya Golden Ticket yang sama dengan webapp di langkah Paket: masukkan kode GT-XXXX-XXXX, Cek Golden Ticket, kode sah mengunci paket 3 foto gratis label FREE tanpa nomor peserta dan pembayaran dilewati.",
      "Kode salah, sudah dipakai, atau hangus ditolak dengan pesan yang sama seperti webapp; claim bisa dibatalkan untuk kembali memilih paket biasa, dan kode Golden di draft aplikasi divalidasi ulang otomatis.",
      "Urutan kelompok paket dibetulkan di webapp dan aplikasi: Paket Reguler tampil lebih dulu, Promo Anti Zonk berikutnya, termasuk bila label kelompok tersimpan sebagai Reguler.",
      "Aplikasi Android 2.8.12 membawa alur claim yang sama; data peserta dan template tidak berubah."
    ]
  },
  {
    "id": "webapp-2026-12-26-pusat-teks-edit-jelas",
    "date": "2026-12-26",
    "scope": "webapp",
    "version": "Webapp 26 Des 2026",
    "title": "Pusat Teks: tombol Edit jelas di aplikasi, editor berlabel di webapp",
    "items": [
      "Pusat Teks di aplikasi Android kini punya tombol Edit yang jelas terlihat di tiap kartu teks; ketuk Edit membuka editor berisi teks aktif, simpan tersimpan di server dan terbaca webapp.",
      "Editor Pusat Teks webapp kini berjudul Edit teks dengan petunjuk simpan, sama seperti aplikasi: variasi bebas, tepat satu aktif, preview contoh terisi.",
      "Aplikasi Android 2.8.11 membawa tombol Edit Pusat Teks yang sama; data dan template tidak berubah."
    ]
  },
  {
    "id": "webapp-2026-12-26-menu-kategori-manual",
    "date": "2026-12-26",
    "scope": "webapp",
    "version": "Webapp 26 Des 2026",
    "title": "Menu dirapikan dan pilihan kategori manual disamakan di aplikasi dan webapp",
    "items": [
      "Pilihan \"Tidak mau isi tanggal lahir?\" kini sama di form daftar peserta dan form Daftar Manual Admin, di webapp maupun aplikasi Android: ketuk tulisan kecil itu untuk memilih kategori langsung, frame menampilkan Kategori: X.",
      "Urutan Data Anak disamakan: Nama, Tanggal Lahir, Domisili, Instagram, WhatsApp.",
      "Menu Owner dikelompokkan rapi tanpa grup terputus: Event & Penjualan, Konten & Teks (Pusat Teks, Konten Beranda, Pengumuman), Desain, Penjurian, Uang & Data, Sistem; urutan menu Publik/Admin/Owner sama di webapp dan aplikasi.",
      "Aplikasi Android 2.8.10 membawa menu dan form yang sama; menu Notifikasi tetap khusus aplikasi karena notifikasi perangkat."
    ]
  },
  {
    "id": "webapp-2026-12-26-lima-fitur",
    "date": "2026-12-26",
    "scope": "webapp",
    "version": "Webapp 26 Des 2026",
    "title": "Golden Ticket, promo paket, pusat teks, kategori manual, dan daftar manual Admin",
    "items": [
      "Golden Ticket kini tampil di webapp: Admin/Owner membuat tiket dan menyalin kode/link claim, peserta claim di form daftar untuk paket 3 foto gratis dengan label FREE tanpa nomor (termasuk di frame).",
      "Promo per paket dari Owner tampil harga coret berlabel PROMO di Beranda, Paket, langkah daftar, dan upgrade membayar selisih harga promo; kuota/periode habis kembali harga normal.",
      "Pusat Teks per event untuk Admin/Owner: 13 teks caption/WA/DM/pengumuman dengan variasi satu aktif, token, dan preview; caption Bagikan dan teks WA memakai teks aktif.",
      "Kategori manual: peserta yang tidak mau isi tanggal lahir memilih kategori terbuka, frame menampilkan Kategori: X, cek status cukup WhatsApp, Admin bisa memindah kategori.",
      "Daftar Manual Admin/Owner satu layar Reguler/Golden langsung terverifikasi: DOB/foto/WA/IG boleh kosong, Reguler boleh belum bayar lalu ditandai lunas, foto menyusul, Golden gratis berlabel FREE."
    ]
  },
  {
    "id": "webapp-2026-12-25-master-unggahan-event-baru",
    "date": "2026-12-25",
    "scope": "webapp",
    "version": "Webapp 25 Des 2026",
    "title": "Master unggahan bisa dipilih untuk event baru tanpa unggah ulang",
    "items": [
      "Master desain hasil unggahan (mis. frame hijau Candid) kini bisa dipilih untuk event baru tanpa unggah ulang: event baru mewarisi daftar desain unggahan dari event sebelumnya sebagai pilihan di Template Designer.",
      "Desain warisan tidak otomatis aktif — desain resmi tetap yang dipakai sampai Owner memilih Pakai desain ini.",
      "Baris template event yang hilang kini dipulihkan otomatis, jadi daftar desain tidak kosong lagi sesudah membuat event baru.",
      "Aplikasi Android 2.8.6 menjaga preset event tidak menimpa daftar desain unggahan yang sudah tersimpan."
    ]
  },
  {
    "id": "webapp-2026-12-25-frame-otomatis-perangkat",
    "date": "2026-12-25",
    "scope": "webapp",
    "version": "Webapp 25 Des 2026",
    "title": "Folder peserta tidak lagi kosong bila frame dibuat di aplikasi",
    "items": [
      "Frame peserta yang dibuat di aplikasi Android kini tampil juga di webapp: saat folder peserta dibuka, frame yang belum ada di browser ini dibuat ulang otomatis di perangkat ini lalu muncul di grid Ber-frame, tanpa kotak keterangan teknis.",
      "Selama pembuatan berjalan, slot foto menunjukkan status Sedang dibuat. Bila gagal, foto mentah tetap tampil dengan tombol Buat frame untuk mencoba lagi.",
      "Folder pemenang yang posternya belum ada di perangkat ini juga membuat posternya otomatis saat dibuka; tombol Buat poster kini membuat poster pemenang itu saja, bukan semua pemenang sekaligus."
    ]
  },
  {
    "id": "webapp-2026-12-25-preview-zoom",
    "date": "2026-12-25",
    "scope": "webapp",
    "version": "Webapp 25 Des 2026",
    "title": "Preview foto bisa di-zoom di webapp dan aplikasi",
    "items": [
      "Preview foto besar kini bisa di-zoom: cubit dua jari untuk memperbesar mengikuti titik cubit, seret untuk menggeser saat zoom, ketuk dua kali untuk zoom masuk/keluar, dan roda mouse di desktop. Berlaku di Aset & Generate, Galeri, dan Verifikasi.",
      "Saat zoom, seret menggeser foto dan tidak berpindah foto; saat ukuran normal, geser tetap berpindah antar foto seperti sebelumnya. Tombol panah, indikator posisi, dan aksi Edit/Unduh/Bagikan tetap ada.",
      "Zoom yang sama juga dipasang di aplikasi Android (APK 2.8.4), jadi preview di webapp dan aplikasi berperilaku sama."
    ]
  },
  {
    "id": "webapp-2026-12-25-beranda-galeri-bersih",
    "date": "2026-12-25",
    "scope": "webapp",
    "version": "Webapp 25 Des 2026",
    "title": "Beranda lebih jelas untuk pendaftar baru, galeri dibersihkan",
    "items": [
      "Galeri dibersihkan dari data uji, jadi yang tampil hanya peserta asli. Halaman Pemenang dan Testimoni disembunyikan dari publik selama masih kosong dan muncul sendiri begitu ada isinya.",
      "Pengunjung yang membuka situs selalu mendarat di Beranda publik, bukan halaman login. Menu Admin dan nomor versi tidak lagi tampil di menu publik; staf tetap masuk lewat tombol Masuk.",
      "Tulisan Beranda kini konsisten: tema Sadar Kamera, terbuka untuk Baby (0–2,5 tahun) dan Kids (2,6–sebelum 14 tahun), dan kategori Open diberi tanda tidak dibuka pada event ini.",
      "Blok harga, keterangan verifikasi, dan kontak di bawah tombol hero Beranda dicabut atas permintaan Owner supaya Beranda ringkas; harga dan cara bayar tetap ada di tab Paket, keterangan verifikasi dan refund tetap di FAQ, kontak tetap di menu Lainnya dan Tentang.",
      "FAQ ditambah: amanah dan bukti hadiah, refund, pengumuman pemenang, hak pakai foto anak, dan lama verifikasi. Form daftar kini ada penjelasan privasi data anak, dan kontak WhatsApp/Instagram lebih mudah ditemukan."
    ]
  },
  {
    "id": "webapp-2026-12-25-aset-folder-generate",
    "date": "2026-12-25",
    "scope": "webapp",
    "version": "Webapp 25 Des 2026",
    "title": "Aset semua jenis rapi per folder, generate selalu bisa jalan",
    "items": [
      "Aset Pemenang dan Semua Jenis kini tampilannya sama seperti Frame Peserta: daftar folder rapi, cari dan filter, tombol utama per folder, aksi ZIP dan grid masuk menu titik tiga, keadaan kosong bersih.",
      "Tombol generate selalu bisa dipakai: pekerjaan lama yang macet sembuh sendiri, proses berjalan dengan antrean, indikator kemajuan, dan tombol batal.",
      "Thumbnail kartu foto Aset kotak rapi dan tombolnya tidak terpotong di layar HP."
    ]
  },
  {
    "id": "webapp-2026-12-24-template-designer-bersih",
    "date": "2026-12-24",
    "scope": "webapp",
    "version": "Webapp 24 Des 2026",
    "title": "Template Designer dibersihkan, edit desain tersimpan di template yang sama",
    "items": [
      "Template Designer Owner kini inti saja: Tambah Template, pratinjau-editor desain aktif, dan daftar desain dengan Pakai/Edit/Pengaturan; sisanya masuk menu titik tiga.",
      "Mengedit desain aktif lalu Simpan kini tersimpan di template yang sama, bukan jadi template baru, dan hasil ubahannya langsung dipakai generate massal. Simpanan awet, tidak tertimpa salinan lama di perangkat.",
      "Editor mini tampil fullscreen rapi, pad geser posisi hanya ada di menu Posisi, dan panel pengaturan melayang tanpa mengecilkan kanvas.",
      "Sesi login staf persisten 30 hari dan diperbarui diam-diam, jadi tidak perlu masuk berulang-ulang di HP yang sama."
    ]
  },
  {
    "id": "webapp-2026-12-24-auto-update-font-editor",
    "date": "2026-12-24",
    "scope": "webapp",
    "version": "Webapp 24 Des 2026",
    "title": "Aplikasi memperbarui diri tanpa nyangkut, font tema editor tampil benar",
    "items": [
      "Versi baru aplikasi kini terpasang otomatis dengan benar: aplikasi mengecek update berkala dan saat dibuka lagi, memuat ulang sendiri sekali per update, dan menunda dengan pemberitahuan bila editor, generate, atau form sedang dipakai. Indikator Versi tampil di menu.",
      "Font tema pada editor mini kini tampil dengan font aslinya (mis. Yellowtail pada frame hijau Candid), termasuk sesudah font tiba terlambat karena jaringan lambat, dan ada peringatan bila font desain tidak tersedia.",
      "Tombol muat ulang editor kini benar-benar mengganti editor lama dengan yang baru."
    ]
  },
  {
    "id": "webapp-2026-12-24-frame-hijau-template-editable",
    "date": "2026-12-24",
    "scope": "webapp",
    "version": "Webapp 24 Des 2026",
    "title": "Frame hijau Candid jadi master editable, Tambah Template satu tombol",
    "items": [
      "Frame peserta hijau Candid kini master PSD editable yang terpasang resmi: foto peserta, tema, tagline, biaya, nama, usia, domisili, dan nomor peserta berkode kategori (001-K/001-B/001-O) terisi otomatis saat generate.",
      "Tambah Template kini mudah: satu tombol untuk unggah desain sendiri, font dicek dua jalur tanpa penggantian diam-diam, nama sama menimpa desain lama, dan cara lama yang membingungkan dibuang.",
      "Setiap desain punya Pengaturan sendiri: nilai seperti biaya bisa Berubah otomatis mengikuti data atau Tetap sesuai tulisan desain, diatur dengan bahasa biasa.",
      "Di editor ada Pilih desain dan pad geser posisi, pratinjau memakai foto peserta dari Aset, dan Admin bisa Generate ulang paksa per peserta atau massal sesudah mengganti template."
    ]
  },
  {
    id: "webapp-2026-12-20-template-resmi",
    date: "2026-12-20",
    scope: "webapp",
    version: "Webapp 20 Des 2026",
    title: "15 template resmi jadi satu-satunya desain default",
    items: [
      "Seluruh 15 template kini memakai set desain resmi Laksha Tuah (maroon, emas, ivory, floral) sebagai satu-satunya desain bawaan — frame peserta foto besar dengan plakat nama, poster pemenang, grid, sertifikat, stiker piala, banner, slide syarat/kriteria, anti-zonk, giveaway, dan penutup.",
      "Desain lama (termasuk varian Maroon/Pink dan master PSD bawaan lama) dibuang dari aplikasi; event lama yang masih menunjuk desain lama otomatis tampil dengan desain resmi.",
      "Fitur unggah master PSD sendiri dan edit Craft tetap ada — desain hasil unggahan Owner tetap tampil sebagai opsi tambahan di samping desain resmi.",
    ],
  },
  {
    "id": "webapp-2026-12-18-pratinjau-gembok-aset-pemenang",
    "date": "2026-12-18",
    "scope": "webapp",
    "version": "Webapp 18 Des 2026",
    "title": "Pratinjau template tergembok, Aset Pemenang folder, editor lebih instan",
    "items": [
      "Pratinjau Langsung Template Designer untuk semua jenis template (bawaan maupun master unggahan) memakai editor terbaru versi mini yang tergembok secara default — buka gembok untuk mengedit atau full screen, gembok lagi untuk mengunci; Simpan memasangnya sebagai master aktif.",
      "Aset Pemenang kini sama seperti Frame Peserta: baris aksi ZIP/grid ringkas di atas, folder per pemenang dengan jumlah hasil dan PSD siap, ZIP PNG/PSD, grid hasil dengan Bagikan dan Edit per hasil; keadaan belum ada pemenang tampil sebagai folder kosong yang jelas.",
      "Editor lebih instan: gambar desain statis di-cache selama muat, kanvas tidak di-reset ukurannya, dan desain teratas Aset disiapkan lebih awal di latar."
    ]
  },
  {
    id: "webapp-2026-12-18-edit-instan",
    date: "2026-12-18",
    scope: "webapp",
    version: "Webapp 18 Des 2026",
    title: "Edit desain tampil seketika",
    items: [
      "Ketuk Edit langsung menampilkan gambar desainnya, lalu editor hidup menyusul tanpa layar kosong — gambar yang sama dari grid Aset dipakai lagi tanpa dimuat ulang.",
      "Editor dan tiga desain teratas halaman Aset disiapkan di latar sejak halaman dibuka, hasil parse PSD tersimpan di perangkat, dan font editor jauh lebih ringan, jadi Edit pertama maupun berikutnya jauh lebih cepat.",
    ],
  },
  {
    id: "webapp-2026-12-17-foto-update-otomatis",
    date: "2026-12-17",
    scope: "webapp",
    version: "Webapp 17 Des 2026",
    title: "Foto grid lebih tahan gagal dan aplikasi memperbarui diri otomatis",
    items: [
      "Grid foto mentah dan ber-frame mengambil foto berkelompok secara bersamaan, mencoba lagi lebih lama, dan membuang salinan rusak di perangkat supaya foto tampil tanpa ketuk Coba lagi.",
      "Versi baru aplikasi kini terpasang otomatis tanpa menunggu tombol Perbarui, dan nomor revisi tampil di kepala halaman staf.",
    ],
  },
  {
    "id": "webapp-2026-12-17-free-transform-instan",
    "date": "2026-12-17",
    "scope": "webapp",
    "version": "Webapp 17 Des 2026",
    "title": "Atur foto free transform dalam bingkai dan Edit lebih instan lagi",
    "items": [
      "Mode Atur Foto kini free transform penuh: handle sudut untuk skala, handle sisi untuk lebar/tinggi terpisah, handle putar, cubit zoom-putar-geser, balik dua arah, snap tengah/tepi bingkai dengan garis pink, plus Pas bingkai, Isi penuh, dan Tengahkan. Foto bergerak bebas di dalam bingkai dan tidak pernah tampil keluar bingkai.",
      "Hasil atur foto (geser, zoom, lebar/tinggi, putar, balik) kini tersimpan utuh dan dipakai lagi persis saat desain dibuka atau dibuat ulang.",
      "Editor dipanaskan sejak staf masuk, hasil parse master PSD di-cache di perangkat, dan PSD desain tersimpan di perangkat, jadi membuka Edit berikutnya jauh lebih cepat tanpa menunggu parse ulang."
    ]
  },
  {
    id: "webapp-2026-12-17-foto-aset-cepat",
    date: "2026-12-17",
    scope: "webapp",
    version: "Webapp 17 Des 2026",
    title: "Foto peserta tampil lagi dan halaman Aset jauh lebih cepat",
    items: [
      "Foto mentah peserta kini diambil sekaligus dalam satu permintaan (bukan satu-satu), jadi grid foto tidak lagi gagal dimuat dan tampil jauh lebih cepat; foto yang sudah pernah tampil tersimpan di perangkat.",
      "Halaman Aset & Generate dan folder peserta terbuka lebih cepat: daftar tampil dari data tersimpan dulu, pemanasan editor tidak lagi berebut dengan muat foto.",
    ],
  },
  {
    id: "webapp-2026-12-17-edit-lebih-instan",
    date: "2026-12-17",
    scope: "webapp",
    version: "Webapp 17 Des 2026",
    title: "Membuka Edit kini jauh lebih instan",
    items: [
      "Editor kini dipanaskan di latar sejak halaman Aset dibuka dan dipakai ulang antar Edit, jadi ketuk Edit langsung menampilkan editor tanpa memuat ulang berkas dan font editor.",
      "Selama desain dimuat, gambar desain tampil seketika sebagai kanvas sementara; membuka desain yang sama lagi langsung bisa diedit tanpa menunggu.",
      "Font dan master PSD kini disajikan dari cache perangkat lebih dulu (diperbarui di latar), sehingga mini editor Template Owner juga terbuka jauh lebih cepat.",
    ],
  },
  {
    id: "webapp-2026-12-17-edit-instan-atur-foto",
    date: "2026-12-17",
    scope: "webapp",
    version: "Webapp 17 Des 2026",
    title: "Edit langsung instan dan atur foto dalam bingkai sebebas Canva",
    items: [
      "Ketuk Edit kini langsung membuka editor — tidak ada lagi layar menunggu PSD hasil generate selesai dibuat, dan editor tidak menunggu unduhan foto yang tidak diperlukan.",
      "Atur foto dalam bingkai kini bebas: foto bisa diseret melewati tepi bingkai, diperkecil di bawah ukuran bingkai atau diperbesar jauh, diputar halus, dibalik, dengan tombol Pas bingkai, Isi penuh, dan Tengahkan.",
    ],
  },
  {
    id: "webapp-2026-12-17-editor-rapi",
    date: "2026-12-17",
    scope: "webapp",
    version: "Webapp 17 Des 2026",
    title: "Tampilan editor di HP dirapikan: satu bar atas, satu bar bawah, desain tidak kacau lagi",
    items: [
      "Editor kini full satu layar tanpa header dan navbar aplikasi menimpa: satu bar atas (tutup, judul, undo/redo, Simpan ke Laksha) dan satu bar bawah yang bergantian antara kategori dan alat elemen terpilih, dengan tombol selesai terpaku.",
      "Desain frame tampil persis hasil generate: data peserta tidak lagi diterapkan dua kali di atas PSD yang sudah terisi, biaya terformat seperti 100rbu tidak berubah, dan font tema/biaya tampil dengan font aslinya.",
    ],
  },
  {
    id: "webapp-2026-12-17-edit-langsung",
    date: "2026-12-17",
    scope: "webapp",
    version: "Webapp 17 Des 2026",
    title: "Edit frame peserta langsung membuka editor, tanpa menunggu frame dibuat",
    items: [
      "Ketuk Edit pada folder peserta yang framenya belum ada di perangkat ini kini langsung membuka editor Craft dengan desain, data, dan foto peserta itu — tidak lagi menunggu generate frame otomatis selesai dulu.",
      "Aset PNG+PSD tercipta saat menekan Simpan di editor, sama seperti hasil generate biasa termasuk arsipnya.",
    ],
  },
  {
    id: "webapp-2026-12-17-editor-craft-cepat",
    date: "2026-12-17",
    scope: "webapp",
    version: "Webapp 17 Des 2026",
    title: "Editor Craft diperbaiki: tidak lagi lama memuat",
    items: [
      "Penyebab editor lama memuat ditemukan: service worker menjawab iframe editor dengan halaman aplikasi, sehingga editor tidak pernah siap. Kini editor Craft disajikan dari cache perangkat dan langsung tampil.",
      "Berkas editor diperkecil dan dimuat di latar sejak aplikasi dibuka; PSD, foto peserta, dan pemetaan token kini disiapkan bersamaan, bukan bergantian.",
    ],
  },
  {
    id: "webapp-2026-12-17-editor-craft",
    date: "2026-12-17",
    scope: "webapp",
    version: "Webapp 17 Des 2026",
    title: "Editor desain kini mesin Craft: edit dan generate master lewat editor baru",
    items: [
      "Tombol Edit pada semua hasil generate kini membuka editor Craft layar penuh: PSD desain dimuat apa adanya (layer teks tetap hidup), simpan mengganti PNG+PSD desain itu juga tanpa unduh-unggah manual.",
      "Generate desain master/hasil upload kini dirender editor Craft dari master PSD + pemetaan tokennya, mengembalikan PNG dan PSD editable bersamaan; desain bawaan tetap memakai mesin desain kode seperti sebelumnya.",
      "Desain lama yang PSD-nya belum ada dibuatkan PSD-nya sekali saat pertama dibuka untuk diedit, lalu langsung bisa diedit di editor Craft.",
    ],
  },
  {
    id: "webapp-2026-12-17-editor-full-satu-layar",
    date: "2026-12-17",
    scope: "webapp",
    version: "Webapp 17 Des 2026",
    title: "Editor full satu layar: kanvas terbesar, panel jadi sheet bawah",
    items: [
      "Membuka Edit kini mode editor layar penuh satu layar HP tanpa gulir halaman: bar atas satu baris (tutup, undo/redo, judul, unduh, Simpan), kanvas mengisi sisa ruang semaksimal mungkin.",
      "Bar bawah hanya satu baris: kategori (Foto/Frame/Teks/Stiker/Layer) atau toolbar elemen terpilih dengan tombol \u2713 terpaku — tidak lagi menumpuk dua-tiga baris.",
      "Panel Foto/Teks/Layer/Font/Warna/Posisi membuka sebagai sheet bawah yang menimpa sementara dengan gagang dan tombol tutup; menutupnya mengembalikan kanvas penuh. Berlaku di semua editor.",
    ],
  },
  {
    id: "webapp-2026-12-17-editor-canva-langsung",
    date: "2026-12-17",
    scope: "webapp",
    version: "Webapp 17 Des 2026",
    title: "Editor makin ala Canva: tombol selesai terpaku, mini-toolbar, panel Posisi",
    items: [
      "Toolbar elemen terpilih kini punya tombol \u2713 terpaku di kanan untuk selesai/lepas pilihan di semua editor; elemen terkunci toolbar-nya menyusut jadi buka kunci + layer + \u2713 dan handle-nya hilang.",
      "Frame Peserta: mini-toolbar melayang di atas elemen terpilih (gandakan, hapus, kunci), panel Posisi (Atur urutan layer, Rata 6 arah ke halaman, angka X/Y/lebar/tinggi/rotasi, pad panah geser presisi).",
      "Rata teks jadi satu tombol siklus tengah-kiri-kanan dengan pemberitahuan; pemilih font tampil dengan font-nya sendiri + pencarian + centang; ukuran font slider + angka; warna dokumen dengan centang.",
      "Mode Crop kini Batal/Selesai jelas, putar halus slider derajat, dan balik foto; Batal mengembalikan foto persis seperti sebelum crop. Undo/redo dan hapus elemen memberi pemberitahuan.",
    ],
  },
  {
    id: "webapp-2026-12-17-editor-canva-semua",
    date: "2026-12-17",
    scope: "webapp",
    version: "Webapp 17 Des 2026",
    title: "Editor ala Canva kini di semua desain, bukan hanya Frame Peserta",
    items: [
      "Poster Pemenang, E-Sertifikat, Stiker Piala, banner/slide, dan Grid 20 kini punya toolbar kontekstual yang sama: ketuk elemen di kanvas, toolbar muncul di bawah kanvas — ganti/crop foto, edit teks, layer naik/turun, sembunyi/tampil, dan kunci posisi yang tersimpan sesudah Simpan.",
      "Ketuk dua kali foto masuk mode Crop (seret + zoom, foto tetap di dalam frame, ketuk Selesai untuk keluar); ketuk dua kali teks nama di Poster Pemenang langsung bisa mengetik di kanvas.",
      "Snap + garis panduan pink kini juga saat mengubah ukuran elemen, bukan hanya saat menggeser. Cubit dua jari memperbesar kanvas, seret area kosong menggeser kanvas saat zoom, ketuk dua kali area kosong kembali pas layar.",
      "Toolbar teks Frame Peserta ditambah rata kiri/tengah/kanan, jarak baris, dan jarak huruf. Handle seleksi dibuat besar ramah jari di semua editor.",
    ],
  },
  {
    id: "webapp-2026-12-17-editor-psd-ala-canva",
    date: "2026-12-17",
    scope: "webapp",
    version: "Webapp 17 Des 2026",
    title: "Pilot editor terpisah dicabut, editor PSD dibuat lebih ala Canva",
    items: [
      "Pilot editor desain terpisah dicabut bersih: kartu dan halaman studio, pilihan mesin per event, dan routing Edit ke sana dihapus. Generate dan Edit Frame Peserta kembali selalu memakai mesin PSD Laksha; frame yang sudah ter-generate tetap ada dan bisa diedit di editor PSD.",
      "Editor Frame Peserta: ketuk elemen di kanvas, toolbar kontekstual muncul di bawah kanvas — teks langsung bisa diedit dan distyling, foto bisa diganti/dipasang/dibalik/diputar, elemen bisa digandakan, dikunci, dihapus, dan dipindah layer-nya.",
      "Menggeser elemen kini nempel ke tengah kanvas dan tepi elemen lain dengan garis panduan, seperti Canva. Panel Layer gaya Procraft, undo/redo, dan Simpan satu ketuk tetap seperti sebelumnya; hasil PSD tetap layer teks hidup.",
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
