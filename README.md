# Laksha Tuah Photo Contest — Paket Install

Paket siap install per **15 Desember 2026** (frontend service worker v84,
backend Google Apps Script v71).

## Isi paket

| Folder/file | Isi |
|---|---|
| `PANDUAN-INSTALL.md` | Panduan install lengkap langkah demi langkah (mulai dari sini) |
| `lt2/app/` | Source frontend lengkap (React 18 + Vite 5 + TypeScript + Tailwind), termasuk master PSD template, font, dan gambar QRIS bawaan preset |
| `.github/workflows/deploy.yml` | Workflow GitHub Actions untuk build + deploy ke GitHub Pages |
| `backend/Code.gs` | Backend Google Apps Script (satu file) |
| `backend/appsscript.json` | Manifest Apps Script (zona waktu Asia/Jakarta, akses Anyone) |
| `backend/SCHEMA.md` | Skema tabel Google Sheets |
| `backend/SETUP.md` | Catatan setup backend (pelengkap panduan) |
| `backend/test-gas.js` | Test backend (`node test-gas.js`) |

## Arsitektur singkat

```
Peserta/Admin/Owner (browser HP)
        │
        ▼
Frontend GitHub Pages (lt2/app, build Vite)
        │  POST JSON + token API
        ▼
Google Apps Script Web App (backend/Code.gs)
        ├── Google Sheets  = database
        └── Telegram       = penyimpanan foto (grup forum, 1 topik per peserta)
```

Semua gratis: GitHub Pages + Apps Script + Sheets + Telegram.

## Keamanan paket ini

Paket ini **tidak berisi rahasia apa pun**: tidak ada token API, token bot
Telegram, Personal Access Token GitHub, kata sandi, atau file kredensial.
Semua nilai rahasia kamu buat dan isi sendiri saat install mengikuti
`PANDUAN-INSTALL.md` (Script Properties di Apps Script dan Secrets/Variables
di GitHub).

Catatan: preset bawaan berisi kontak resmi Laksha Tuah (WhatsApp, Instagram)
dan metode pembayaran QRIS/DANA/BNI atas nama Laksha Tuah. Periksa dan ubah
di menu Owner bila install ini untuk keperluan lain.

## Mulai

Buka **`PANDUAN-INSTALL.md`** dan ikuti dari Langkah 0 sampai checklist
verifikasi akhir. Perkiraan waktu install pertama: 45–90 menit.
