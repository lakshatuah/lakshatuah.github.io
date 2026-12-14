# Panduan Install Laksha Tuah Photo Contest

Panduan ini untuk install **dari nol** sampai webapp bisa dipakai peserta:
bot Telegram, database Google Sheets, backend Apps Script, frontend GitHub
Pages, akun Owner pertama, sampai event pertama siap dibuka.

Perkiraan waktu: **45–90 menit** untuk pertama kali. Ikuti berurutan, jangan
melompat — urutannya memang disusun supaya tiap langkah punya bahan dari
langkah sebelumnya.

> **Aturan emas keamanan:** token, kata sandi, dan kunci apa pun jangan
> pernah ditulis di file kode, di GitHub, atau dikirim lewat chat. Tempatnya
> hanya dua: **Script Properties** di Apps Script (backend) dan
> **Secrets/Variables** di GitHub (frontend). Panduan ini menyebut *nama*
> propertinya saja; nilainya kamu buat sendiri.

---

## Langkah 0 — Siapkan akun

Kamu butuh tiga akun, semuanya gratis:

1. **Akun Google** — untuk Google Sheets + Apps Script. Pakai akun yang akan
   dipakai selamanya, karena backend berjalan "sebagai akun ini". Aktifkan
   **Verifikasi 2 Langkah** di akun ini (myaccount.google.com → Keamanan).
2. **Akun Telegram** — untuk membuat bot dan grup penyimpanan foto.
3. **Akun GitHub** — untuk repo frontend + GitHub Pages.

Catat di tempat aman (pengelola kata sandi) tiga hal yang akan kamu buat
selama install: token bot Telegram, token API (kamu buat sendiri), dan kata
sandi Owner.

---

## Langkah 1 — Telegram: buat bot

Bot adalah "petugas" yang mengunggah foto peserta ke grup Telegram.

1. Di Telegram, cari **@BotFather** (yang bercentang biru), buka, tekan
   **Start**.
2. Kirim perintah `/newbot`.
3. BotFather meminta **nama bot** (bebas, mis. `Laksha Photo Bot`), lalu
   **username bot** yang harus berakhiran `bot` dan belum dipakai orang
   (mis. `laksha_photo_bot`).
4. BotFather membalas dengan **token bot**, formatnya seperti
   `123456789:AAE...` (angka, titik dua, huruf panjang). **Salin dan simpan
   baik-baik** — ini rahasia, siapa pun yang punya token ini bisa mengendalikan
   botmu.
5. (Disarankan) Kirim `/setprivacy` ke BotFather, pilih botmu, pilih
   **Disable** — supaya bot bisa membaca pesan di grup untuk keperluan
   mengambil ID grup di langkah berikutnya.

## Langkah 2 — Telegram: buat grup forum penyimpanan foto

Foto peserta disimpan di grup Telegram privat, **satu topik per peserta**
(seperti folder). Bukti transfer, backup database, testimoni, hasil generate,
laporan keuangan, dan bukti pengiriman masing-masing punya topik sendiri yang
dibuat otomatis oleh server.

1. Di Telegram, buat **grup baru** (ikon pensil → New Group), beri nama mis.
   `Laksha — Foto Peserta (Topik)`. Tambahkan minimal satu anggota (bisa akun
   keduamu/admin) agar grup terbentuk.
2. Buka info grup → **Edit** (pensil) → aktifkan **Topics**. Grup berubah jadi
   grup forum. Bila menu Topics tidak ada, pastikan grup sudah jadi
   *supergroup* (biasanya otomatis setelah anggota bertambah / riwayat chat
   diatur terlihat untuk anggota baru).
3. Jadikan bot **admin** grup: info grup → **Administrators → Add Admin** →
   cari username botmu. Beri hak ini:
   - ✅ **Post Messages** (mengirim foto/pesan)
   - ✅ **Delete Messages** (menghapus foto saat pendaftaran ditolak/dihapus)
   - ✅ **Manage Topics** (membuat/mengganti judul/menghapus topik peserta)
   - ✅ **Pin Messages** (menyematkan info di topik arsip)
   - Hak lain tidak perlu.
4. **Ambil ID grup.** Caranya:
   - Kirim satu pesan apa pun ke grup (mis. "tes").
   - Buka di browser alamat ini, ganti `<TOKEN>` dengan token botmu:
     `https://api.telegram.org/bot<TOKEN>/getUpdates`
   - Cari bagian `"chat":{"id":-100...,"type":"supergroup","is_forum":true}`.
     Angka negatif diawali `-100` itulah **ID grup** (mis. `-1001234567890`).
     Catat lengkap dengan tanda minusnya.
   - Bila hasilnya kosong `{"ok":true,"result":[]}`, kirim pesan lagi ke grup
     lalu muat ulang alamat itu. Pastikan `is_forum` bernilai `true`; bila
     tidak ada, Topics belum aktif (ulangi poin 2).
5. **Jangan pernah** menjadikan grup ini publik dan jangan undang peserta ke
   dalamnya. Isinya foto anak-anak dan bukti transfer — hanya Owner, Admin,
   dan bot.

> **Channel lama (opsional).** Versi lama memakai channel privat; backend
> masih mendukungnya lewat properti `TELEGRAM_CHANNEL_ID` sebagai arsip foto
> lama. Untuk install baru, grup forum saja cukup — properti channel boleh
> dikosongkan.

---

## Langkah 3 — Google Sheets: buat database

1. Buka **https://sheets.new** dengan akun Google dari Langkah 0.
2. Beri nama spreadsheet, mis. `Laksha Tuah — Database`.
3. Biarkan tab ini terbuka; tabel-tabelnya akan dibuat otomatis di Langkah 5.
   Jangan membuat sheet manual dan jangan mengedit header nanti — backend
   membaca kolom berdasarkan urutan.

## Langkah 4 — Apps Script: pasang backend

1. Di spreadsheet tadi, menu **Extensions → Apps Script**. Editor terbuka di
   tab baru.
2. Hapus seluruh isi file `Code.gs` bawaan, lalu **tempel seluruh isi**
   `backend/Code.gs` dari paket ini. Simpan (Ctrl+S / Cmd+S).
3. Tampilkan manifest: ikon ⚙️ **Project Settings** (kiri) → centang
   **"Show 'appsscript.json' manifest file in editor"**. Kembali ke editor,
   buka file `appsscript.json` di sidebar, ganti seluruh isinya dengan isi
   `backend/appsscript.json` dari paket ini. Simpan.
   - Manifest ini penting: zona waktu `Asia/Jakarta`, akses web app
     `ANYONE_ANONYMOUS` (siapa pun bisa membuka API, keamanan dijaga token +
     sesi staf), dan izin Sheets + permintaan eksternal (Telegram/GitHub).
     **Jangan** mengubah `ANYONE_ANONYMOUS` menjadi `ANYONE` — itu berarti
     "siapa pun yang punya akun Google" dan peserta tanpa login akan ditolak.
4. Beri nama project (klik judul di atas editor), mis. `Laksha Backend`.

## Langkah 5 — Apps Script: isi Script Properties

Di editor Apps Script: ⚙️ **Project Settings → Script Properties → Add script
property**. Tambahkan properti berikut satu per satu.

### Wajib

| Nama properti | Nilai |
|---|---|
| `API_TOKEN` | Token acak panjang buatanmu sendiri, mis. 48 karakter acak dari pengelola kata sandi. Token yang sama nanti diisi ke GitHub sebagai `VITE_GAS_API_TOKEN`. |
| `TELEGRAM_BOT_TOKEN` | Token bot dari BotFather (Langkah 1) |
| `TELEGRAM_GROUP_ID` | ID grup forum, angka `-100...` (Langkah 2) |

### Opsional

| Nama properti | Nilai / keterangan |
|---|---|
| `TELEGRAM_CHANNEL_ID` | ID channel privat lama bila punya; install baru kosongkan |
| `SPREADSHEET_ID` | Hanya bila script dibuat standalone terpisah dari Sheet. Bila script dibuat dari dalam Sheet (Langkah 4), kosongkan |
| `GITHUB_PAT` | Personal Access Token GitHub untuk unggah font/master PSD/QRIS dari menu Owner ke repo (Langkah 9). Tanpa ini fitur unggah tersebut tidak jalan, sisanya normal |
| `GITHUB_REPO` | `username/nama-repo` GitHub-mu. Wajib diisi bila repo bukan bawaan paket, supaya unggahan font/master/QRIS masuk ke repo yang benar |
| `GOOGLE_CLIENT_ID` | Cadangan Client ID login Google staf; biasanya diatur dari menu Owner → Akun, bukan di sini |

### Jangan diisi manual (dibuat otomatis server)

`TELEGRAM_PROOF_TOPIC_ID`, `TELEGRAM_BACKUP_TOPIC_ID`,
`TELEGRAM_TESTIMONIAL_TOPIC_ID`, `TELEGRAM_UPGRADE_PENDING_TOPIC_ID`, dan
properti `TELEGRAM_ARCHIVE_TOPIC_*` / `TELEGRAM_PINNED_INFO_*` — server
membuat topiknya sekali lalu menyimpan ID-nya sendiri. Bila sebuah topik
terhapus manual dari Telegram, hapus properti terkait supaya topik baru
dibuat otomatis.

## Langkah 6 — Apps Script: buat tabel + pasang backup harian

1. Di editor Apps Script, pada dropdown fungsi di atas editor pilih
   **`runSetupSheets`**, klik **Run ▶**.
2. Google meminta izin pertama kali: **Review permissions → pilih akun →
   Advanced → Go to Laksha Backend (unsafe) → Allow**. Ini wajar untuk script
   buatan sendiri.
3. Buka kembali Google Sheet: semua tabel sudah terbentuk (Events, Packages,
   Prizes, Registrations, Users, dst. — lihat `backend/SCHEMA.md`).
   **Belum ada event** — memang begitu: install baru bersih, preset default
   terpasang otomatis saat kamu membuat event pertama (Langkah 11).
   Menjalankan `runSetupSheets` lagi aman (idempoten) dan wajib dijalankan
   sekali setiap backend diperbarui dengan kolom baru.
4. Pasang backup harian: pilih fungsi **`installBackupTrigger`**, klik
   **Run ▶** sekali. Backup database (JSON tersaring, tanpa kata sandi/token)
   dikirim ke topik "Backup Database" di grup Telegram tiap hari pukul
   02.00 WIB.

## Langkah 7 — Apps Script: deploy sebagai Web App

1. Di editor Apps Script, klik **Deploy → New deployment**.
2. Klik ikon ⚙️ di samping "Select type" → pilih **Web app**.
3. Isi:
   - **Description:** mis. `Laksha Backend v1`
   - **Execute as:** **Me** (akun Google kamu)
   - **Who has access:** **Anyone**
4. Klik **Deploy**, salin **URL Web App** yang berakhiran `/exec`, bentuknya
   `https://script.google.com/macros/s/AKfyc.../exec`. Simpan — ini alamat
   API backend-mu, dibutuhkan di Langkah 8.
5. **Uji cepat** (opsional tapi disarankan). Ganti `URL` dan `TOKEN`:
   ```bash
   curl -s -X POST "URL" -H "Content-Type: text/plain" \
     -d '{"action":"getEvent","token":"TOKEN"}'
   ```
   Balasan JSON dengan `"ok":true` berarti backend hidup. Tanpa token harus
   ditolak `"Token API tidak valid."`.

> **Setiap memperbarui `Code.gs` nanti:** Deploy → Manage deployments →
> ✏️ (edit) → Version: **New version** → Deploy. URL `/exec` tetap sama.
> Jangan membuat deployment baru, URL-nya akan berubah dan frontend putus.

---

## Langkah 8 — GitHub: buat repo + unggah frontend

Struktur paket ini sudah sama dengan struktur repo yang diharapkan workflow:
folder `lt2/app` (frontend) dan `.github/workflows/deploy.yml` di root.

1. Di GitHub, buat **repo baru** (tombol **New**). Nama bebas, mis.
   `laksha-tuah`. Boleh publik (GitHub Pages gratis untuk repo publik).
   Jangan centang "Add a README" agar repo kosong.
2. Unggah isi paket ke repo. Pilih salah satu cara:
   - **Lewat web (tanpa git):** di halaman repo kosong klik
     **uploading an existing file**, lalu seret folder `lt2` dan `.github`
     dari paket yang sudah diekstrak. Perhatian: unggahan web GitHub dibatasi
     100 file per unggahan dan file besar bisa gagal — paket ini berisi
     ratusan file termasuk master PSD. Bila gagal, pakai cara git di bawah.
   - **Lewat git (disarankan):** ekstrak paket, buka terminal di folder hasil
     ekstrak, jalankan:
     ```bash
     git init
     git add lt2 .github
     git commit -m "Install Laksha Tuah"
     git branch -M main
     git remote add origin https://github.com/USERNAME/NAMA-REPO.git
     git push -u origin main
     ```
     Ganti `USERNAME/NAMA-REPO` dengan repo-mu. Folder `backend/` tidak perlu
     ikut ke repo frontend (boleh ikut sebagai arsip, tidak berpengaruh).
3. Pastikan di repo terlihat folder `lt2/app` dan `.github/workflows/deploy.yml`.

## Langkah 9 — GitHub: isi Variables/Secrets + aktifkan Pages

Frontend butuh dua nilai saat build: alamat backend dan token API.

1. Di repo GitHub: **Settings → Secrets and variables → Actions**.
2. Tab **Variables → New repository variable**:
   - Nama: `VITE_GAS_API_URL` — Nilai: URL `/exec` dari Langkah 7.
3. Tab **Secrets → New repository secret**:
   - Nama: `VITE_GAS_API_TOKEN` — Nilai: token yang sama persis dengan
     `API_TOKEN` di Script Properties (Langkah 5).
   > Catatan jujur: token ini ikut terbawa ke bundle JavaScript publik dan
   > bisa dilihat siapa pun lewat DevTools. Itu trade-off yang disadari —
   > token ini bukan kata sandi; aksi sensitif tetap butuh sesi login staf
   > dan peran Owner/Admin. Tetap simpan sebagai Secret agar tidak tertulis
   > di riwayat repo.
4. Aktifkan Pages: **Settings → Pages → Build and deployment → Source:**
   pilih **GitHub Actions**.
5. Jalankan deploy pertama: tab **Actions** → workflow
   **"Deploy Laksha ke GitHub Pages"** → **Run workflow** (atau push commit
   apa pun ke branch `main`). Tunggu sampai centang hijau (±1–3 menit).
6. Alamat situsmu: `https://USERNAME.github.io/NAMA-REPO/`. Buka — Beranda
   Laksha Tuah harus tampil. Muat pertama setelah deploy kadang masih versi
   lama (cache service worker); tutup tab dan buka lagi, atau muat ulang
   1–2 kali sebelum menyimpulkan ada yang hilang.

### (Opsional) Token GitHub untuk unggah font/master/QRIS

Menu Owner bisa mengunggah font, master PSD, dan gambar QRIS langsung ke
repo. Untuk itu backend butuh Personal Access Token:

1. GitHub → foto profil → **Settings → Developer settings → Personal access
   tokens → Fine-grained tokens → Generate new token**.
2. **Repository access:** Only select repositories → pilih repo Laksha-mu.
3. **Permissions → Repository permissions → Contents: Read and write.**
   Izin lain tidak perlu.
4. Atur masa berlaku (mis. 1 tahun) dan **catat tanggal kedaluwarsanya** —
   unggahan berhenti bekerja bila token kedaluwarsa.
5. Salin tokennya, isi ke Script Property `GITHUB_PAT` (Langkah 5), dan isi
   `GITHUB_REPO` dengan `USERNAME/NAMA-REPO`.

### (Opsional) Domain sendiri

1. Repo → **Settings → Pages → Custom domain**, isi domainmu
   (mis. `lakshatuah.web.id`), simpan.
2. Di pengelola DNS domain, buat record yang diminta GitHub (untuk domain
   utama: empat record A ke IP GitHub Pages; untuk subdomain: CNAME ke
   `USERNAME.github.io`). Tunggu propagasi, lalu centang **Enforce HTTPS**
   setelah tersedia.
3. Perbarui alamat lama yang masih tertulis di kode (lihat Langkah 12).

---

## Langkah 10 — Buat akun Owner pertama

1. Buka situsmu, masuk ke halaman **Login staf** (menu Lainnya / Pindah
   Ruang). Karena belum ada Owner, form **setup Owner pertama** tampil.
2. Isi nama, email, dan **kata sandi minimal 8 karakter**. Ini akun Owner
   utama — simpan kata sandinya di pengelola kata sandi.
3. Login dengan akun itu. Segera buat **kode pemulihan** di menu Owner →
   Akun & Keamanan, dan simpan kodenya di tempat aman terpisah. Kode ini
   satu-satunya jalan masuk bila kata sandi lupa dan login Google belum
   diatur.
4. (Opsional) Aktifkan **login Google** untuk staf: buat OAuth Client ID di
   Google Cloud Console (tipe Web application, Authorized JavaScript origin
   = alamat situsmu tanpa path, mis. `https://USERNAME.github.io`), lalu
   tempel Client ID-nya di menu Owner → Akun. Email staf harus terdaftar
   dulu di menu Akun agar bisa masuk.
5. Buat akun **Admin** untuk staf yang membantu verifikasi (menu Owner →
   Akun). Admin tidak bisa melihat keuangan/kupon/buku modal.

## Langkah 11 — Wizard Setup + event pertama

1. Sebagai Owner, buka **Wizard Setup** (7 langkah, bisa dilewati, tidak
   pernah mengunci). Ikuti petunjuknya; tombol tiap langkah langsung membuka
   halaman/tab yang benar.
2. **Buat event pertama** di menu Owner → Event. Begitu event baru dibuat
   (tanpa duplikat), **preset default terpasang otomatis**:
   - 5 paket (Reguler 1/3/6 foto; Anti Zonk 10 foto + Piala 1 Kaki;
     Anti Zonk + Piala 2 Kaki)
   - Hadiah lengkap (Best of the Best, Juara Umum, Harapan dan Favorite
     tunai-atau-Piala-1-Kaki, Best Popular, Giveaway Piala Marmer,
     Golden Ticket, Voucher) dengan slot/kategori bebas diatur
   - Kategori Baby + Kids + Open 14+ aktif (bisa di-on/off per event)
   - Metode pembayaran QRIS/DANA/BNI, FAQ, 15 template, syarat & kriteria,
     kontak resmi, dan katalog hadiah (buku modal)
   Tugasmu tinggal **mengecek, menambah, atau mengurangi** — bukan mengisi
   dari nol. Event yang sudah ada tidak pernah ditimpa preset.
3. **Periksa pembayaran** di menu Owner → Pembayaran: pastikan QRIS, nomor
   DANA, dan nomor BNI benar-benar milikmu (preset membawa data Laksha Tuah).
   Unggah gambar QRIS-mu sendiri bila berbeda. Coba pindai QRIS dari HP lain.
4. **Isi harga katalog hadiah** di Keuangan → Biaya (buku modal): harga modal
   per piala/varian, Golden Ticket, Voucher, piagam. Selama masih Rp0,
   laporan keuangan memberi peringatan kuning dan laba tidak bisa dipercaya.
5. Atur tanggal buka/tutup/pengumuman, tema, dan kontak di Edit Event.
   Tanggal yang diedit sama persis dengan yang tampil publik; pendaftaran
   tutup pukul 23.59 WIB pada tanggal tutup.
6. Buat **kupon** bila mau (menu Owner → Kupon) — kupon memang tidak dibuatkan
   preset, kodenya kamu tentukan sendiri.
7. Selesaikan Wizard sampai cek akhir hijau, termasuk **backup pertama**
   (menu Ekspor & Cadangan → backup ke Telegram) agar peringatan backup basi
   tidak muncul.

## Langkah 12 — Sesuaikan alamat lama di kode (bila pindah repo/domain)

Paket ini berasal dari install yang berjalan di `Kimikuid.github.io/laksha-tuah`.
Bila install barumu memakai username/repo/domain berbeda, perbarui tulisan
alamat lama berikut, lalu push ulang (deploy otomatis):

| File | Yang diubah |
|---|---|
| `lt2/app/src/lib/fonts.ts` | `FONT_PAGES_BASE` → alamat situsmu + `/fonts/` |
| `lt2/app/src/lib/shareFrame.ts` | Link daftar di teks bagikan |
| `lt2/app/src/lib/legalContent.ts` | Homepage, Privasi, Syarat |
| `lt2/app/src/features/owner/Akun.tsx` | Contoh Authorized JavaScript origin login Google |
| `backend/Code.gs` | `TESTIMONIAL_MAGIC_LINK_BASE_` → alamat situsmu; `GITHUB_REPO` cukup dioverride lewat Script Property |
| Script Properties | `GITHUB_REPO` = `USERNAME/NAMA-REPO` |

Setelah mengubah `Code.gs`, deploy versi baru (Langkah 7 catatan) — URL
`/exec` tetap sama.

---

## Checklist verifikasi akhir

Centang semua sebelum mengumumkan event ke publik:

- [ ] Beranda tampil, kategori Baby/Kids/Open benar, hadiah dan paket sesuai
- [ ] Hitungan mundur tutup pendaftaran benar (sampai 23.59 tanggal tutup)
- [ ] Daftar percobaan 1 peserta sampai selesai: foto terunggah, bukti bayar
      masuk, status bisa dicek dengan nomor WA dan nomor peserta
- [ ] Foto peserta percobaan muncul di topiknya di grup Telegram; bukti
      transfer masuk topik "Bukti Transfer", bukan topik peserta
- [ ] Admin bisa verifikasi; peserta terverifikasi tampil di galeri setelah
      diposting
- [ ] QRIS terpindai dari HP lain dan nominal/nomor DANA/BNI benar
- [ ] Login Owner + Admin jalan; kode pemulihan Owner sudah dibuat dan disimpan
- [ ] Wizard Setup 7/7, backup Telegram pertama terkirim
- [ ] Keuangan: harga katalog terisi (tidak ada peringatan Rp0), titik impas
      masuk akal
- [ ] Generate satu frame peserta berhasil dan PNG terunduh
- [ ] Hapus/tolak data percobaan (foto dan topik Telegram ikut terhapus)

## Perawatan

- **Backup:** otomatis harian 02.00 WIB ke topik "Backup Database". Wizard
  memperingatkan bila backup terakhir lebih dari 3 hari. Backup manual kapan
  saja dari menu Ekspor & Cadangan. Jangan pernah mereset database tanpa
  backup — reset menghapus kata sandi Owner dan kode pemulihan.
- **Update frontend:** ubah kode di `lt2/app`, push ke branch `main`, GitHub
  Actions build + deploy otomatis. Naikkan versi cache di
  `lt2/app/public/sw.js` setiap rilis agar HP peserta mengambil versi baru.
- **Update backend:** tempel `Code.gs` baru di editor Apps Script, jalankan
  `runSetupSheets` sekali (kolom baru), lalu Deploy → Manage deployments →
  edit → New version. URL `/exec` tidak berubah.
- **Ganti token bot** (bila bocor): @BotFather → `/revoke` → token baru →
  perbarui Script Property `TELEGRAM_BOT_TOKEN`. Foto lama tetap tampil
  (memakai file_id tersimpan).
- **Ganti token API:** ubah `API_TOKEN` di Script Properties dan
  `VITE_GAS_API_TOKEN` di GitHub Secrets, lalu jalankan ulang workflow
  Actions agar frontend ter-build dengan token baru.
- **PAT GitHub kedaluwarsa:** unggah font/master/QRIS berhenti; buat token
  baru (Langkah 9) dan perbarui `GITHUB_PAT`.
- **Kuota gratis:** Apps Script dan Sheets cukup untuk skala ratusan peserta
  per event. Pengiriman foto ke Telegram beruntun dalam jumlah besar bisa
  kena batas laju Telegram — sistem mengantre dan memproses bertahap; jangan
  memaksa unggah massal sekaligus.
- **Test sebelum rilis:** di `lt2/app` jalankan `npm ci`, `npm test`,
  `npm run test:smoke`, `npm run build`; backend `node backend/test-gas.js`.
  Semua harus hijau sebelum push/deploy.

## Bila ada masalah

| Gejala | Penyebab tersering |
|---|---|
| Situs tampil tapi data kosong / mode demo | `VITE_GAS_API_URL`/`VITE_GAS_API_TOKEN` belum diisi atau workflow belum dijalankan ulang setelah mengisi |
| "Token API tidak valid" | `API_TOKEN` di Script Properties tidak sama persis dengan `VITE_GAS_API_TOKEN` di GitHub |
| Peserta ditolak backend | Akses deployment bukan **Anyone**, atau manifest `ANYONE` bukan `ANYONE_ANONYMOUS` |
| Foto tidak masuk Telegram | Bot belum admin grup, hak Manage Topics kurang, `TELEGRAM_GROUP_ID` salah/kurang tanda minus, atau Topics belum aktif |
| Unggah font/master/QRIS gagal | `GITHUB_PAT` kosong/kedaluwarsa atau `GITHUB_REPO` salah |
| Perubahan tidak tampil di HP | Cache service worker: tutup tab, buka lagi, muat ulang 1–2 kali |
| Login Google tidak muncul | Client ID belum diatur di menu Akun, atau origin di Google Cloud tidak sama persis dengan alamat situs |
