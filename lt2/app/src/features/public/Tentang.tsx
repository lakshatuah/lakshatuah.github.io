/**
 * Halaman publik Tentang (2026-12-16, sinkron menu APK): isi peserta
 * saja — apa itu Laksha Tuah, cara ikut ringkas, dan kontak panitia.
 * Catatan Perubahan + Pengaturan Notifikasi staf TIDAK tampil di menu
 * publik/peserta; keduanya hanya untuk Admin/Owner yang sudah login.
 */
import { Link } from 'react-router-dom'
import { Camera, Images, Instagram, MessageCircle, ShieldCheck, Sparkles, Star, Trophy } from 'lucide-react'
import { Badge, Card } from '../../components/ui'
import { useStore } from '../../store/store'
import { LEGAL_CONTACT_WA, LEGAL_CONTACT_WA_LINK, LEGAL_INSTAGRAM } from '../../lib/legalContent'
import { hasApprovedTestimonials, hasPublicWinners } from '../../lib/publicEvent'
import { OfflineBanner } from './OfflineBanner'

const LANGKAH = [
  'Pilih paket pendaftaran di halaman Daftar saat pendaftaran dibuka.',
  'Isi data anak dan unggah foto terbaiknya (anak kembar cukup satu pendaftaran).',
  'Selesaikan pembayaran, lalu pantau verifikasi lewat halaman Cek Status.',
  'Foto peserta tampil ber-frame di Galeri dan Instagram resmi; pemenang diumumkan di halaman Pemenang & Sertifikat.',
]

const TAUTAN = [
  { to: '/public/galeri', label: 'Galeri Peserta', icon: <Images size={16} /> },
  { to: '/public/pemenang', label: 'Pemenang & Sertifikat', icon: <Trophy size={16} /> },
  { to: '/public/testimoni', label: 'Testimoni', icon: <Star size={16} /> },
  { to: '/public/privasi', label: 'Kebijakan Privasi', icon: <ShieldCheck size={16} /> },
  { to: '/public/syarat', label: 'Syarat & Ketentuan', icon: <Sparkles size={16} /> },
]

export function Tentang() {
  const { state, session } = useStore()
  // Tautan bukti sosial kosong disembunyikan sama seperti menu publik
  // (review live 2026-12-25); staf yang masuk tetap melihatnya.
  const tautan = TAUTAN.filter((t) => {
    if (session) return true
    if (t.to === '/public/pemenang') return hasPublicWinners(state)
    if (t.to === '/public/testimoni') return hasApprovedTestimonials(state)
    return true
  })
  return (
    <div className="mx-auto max-w-3xl space-y-2.5 pb-4">
      <OfflineBanner />
      <div className="rounded-2xl border border-[var(--line)] bg-white px-3.5 py-3 sm:px-6 sm:py-4">
        <Badge tone="amber">
          <Camera size={12} /> Tentang Kami
        </Badge>
        <h1 className="mt-1.5 font-display text-lg font-bold text-slate-900 sm:mt-2 sm:text-2xl">
          Tentang Laksha Tuah
        </h1>
        <p className="mt-0.5 text-[11px] leading-snug text-slate-500 sm:mt-1 sm:text-[13px]">
          Laksha Tuah Photo Contest · lomba foto anak berkala per event
        </p>
      </div>

      <Card className="space-y-4 p-3.5 sm:p-6">
        <section>
          <h2 className="font-display text-[15px] font-bold text-brand-800 sm:text-base">Apa itu Laksha Tuah?</h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-slate-600 sm:text-sm">
            Laksha Tuah adalah lomba foto yang diadakan berkala per event, dengan tema, jadwal, paket,
            dan hadiah sendiri di setiap event. Kategori yang dibuka per event adalah Baby, Kids,
            dan/atau Open (14 tahun ke atas) — kategori aktif, jadwal, dan hadiah event yang sedang
            berjalan selalu tampil di Beranda.
          </p>
        </section>
        <section>
          <h2 className="font-display text-[15px] font-bold text-brand-800 sm:text-base">Cara ikut</h2>
          <ol className="mt-1.5 space-y-1.5">
            {LANGKAH.map((langkah, i) => (
              <li key={langkah} className="flex gap-2 text-[13px] leading-relaxed text-slate-600 sm:text-sm">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-50 text-[11px] font-bold text-brand-700">{i + 1}</span>
                <span className="min-w-0 flex-1">{langkah}</span>
              </li>
            ))}
          </ol>
        </section>
        <section>
          <h2 className="font-display text-[15px] font-bold text-brand-800 sm:text-base">Jelajahi</h2>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {tautan.map((t) => (
              <Link
                key={t.to}
                to={t.to}
                className="app-press inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-[13px] font-semibold text-slate-700 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800"
              >
                <span className="text-brand-700">{t.icon}</span> {t.label}
              </Link>
            ))}
          </div>
        </section>
      </Card>

      <Card className="p-3.5 sm:p-5">
        <p className="text-[13px] leading-relaxed text-slate-600 sm:text-sm">
          Ada pertanyaan soal pendaftaran, pembayaran, atau pengumuman? Hubungi panitia — kami
          membalas lewat WhatsApp resmi pada jam layanan.
        </p>
        <a
          href={LEGAL_CONTACT_WA_LINK}
          target="_blank"
          rel="noreferrer"
          className="app-press mt-2.5 inline-flex items-center gap-1.5 rounded-xl bg-brand-700 px-3.5 py-2 text-[13px] font-bold text-white shadow-sm transition hover:bg-brand-800"
        >
          <MessageCircle size={15} /> Tanya panitia via WhatsApp {LEGAL_CONTACT_WA}
        </a>
        <a
          href={`https://www.instagram.com/${LEGAL_INSTAGRAM.replace(/^@/, '')}`}
          target="_blank"
          rel="noreferrer"
          className="app-press ml-2 mt-2.5 inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-white px-3.5 py-2 text-[13px] font-bold text-slate-700 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800"
        >
          <Instagram size={15} /> {LEGAL_INSTAGRAM}
        </a>
      </Card>
    </div>
  )
}
