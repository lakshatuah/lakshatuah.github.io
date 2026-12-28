import { Camera, Check, CreditCard, Crown, Home, Images, Instagram, LayoutDashboard, LayoutGrid, Megaphone, MessageCircle, Ticket, Search, Star, ImagePlus, Trophy, Truck, CalendarCog, Palette, Gavel, ChartNoAxesCombined, Wallet, Users, LogOut, ChevronDown, Menu, X, Package, Download, LogIn, FlaskConical, Type, Wand2, FileText, ShieldCheck, ScrollText, Info, Bell } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../store/store'
import { APP_VERSION } from '../lib/appUpdate'
import { Badge } from './ui'
import { NavBadge, useAttentionItems } from './attention'
import { attentionByRoute } from '../lib/attention'
import { eventIg, eventIgLink, eventWa, eventWaLink, formatDate, isTestEventTitle, rupiah } from '../lib/utils'
import { eventStatusTone, hasApprovedTestimonials, hasPublicWinners, isRegistrationOpen, publicEventFor, publicEventStatusLabel } from '../lib/publicEvent'
import {
  dismissSpecialOfferBar, dismissSpecialOfferPopup, isSpecialOfferLive,
  offerHasDisplayType, shouldShowSpecialOfferBar, shouldShowSpecialOfferPopup,
} from '../lib/specialOffer'
import { SpecialOfferBar, SpecialOfferPopup } from './SpecialOfferCard'
import ArchiveProgressStrip from './ArchiveProgressStrip'
import { WEBAPP_REVISION } from '../lib/changelog'
import type { Role } from '../types'

export interface NavItem { to: string; label: string; icon: ReactNode; group?: string }

export const NAV: Record<Role, NavItem[]> = {
  PUBLIC: [
    { to: '/public/beranda', label: 'Beranda', icon: <Home size={18} /> },
    { to: '/public/daftar', label: 'Daftar', icon: <Ticket size={20} /> },
    { to: '/public/status', label: 'Cek Status', icon: <Search size={18} /> },
    { to: '/public/galeri', label: 'Galeri Peserta', icon: <Images size={18} /> },
    { to: '/public/pemenang', label: 'Pemenang & Sertifikat', icon: <Trophy size={18} /> },
    { to: '/public/testimoni', label: 'Testimoni', icon: <Star size={18} /> },
    { to: '/public/privasi', label: 'Kebijakan Privasi', icon: <ShieldCheck size={18} /> },
    { to: '/public/syarat', label: 'Syarat & Ketentuan', icon: <ScrollText size={18} /> },
    { to: '/public/tentang', label: 'Tentang', icon: <Info size={18} /> },
  ],
  // Rapikan audit 3 ruang (2026-12-12): tiga menu aset lama (Aset Peserta,
  // Aset Pemenang, Generate Semua Aset) digabung jadi satu menu bertab
  // Peserta | Pemenang | Semua Jenis di /admin/aset-semua. Rute lama
  // /admin/aset dan /admin/pemenang redirect ke tab yang sesuai (App.tsx).
  ADMIN: [
    { to: '/admin/dashboard', label: 'Dashboard', icon: <LayoutDashboard size={18} /> },
    { to: '/admin/verifikasi', label: 'Verifikasi Pendaftar', icon: <ImagePlus size={18} /> },
    { to: '/admin/manual', label: 'Daftar Manual', icon: <Users size={18} /> },
    { to: '/admin/golden', label: 'Golden Ticket', icon: <Ticket size={18} /> },
    { to: '/admin/teks', label: 'Pusat Teks', icon: <FileText size={18} /> },
    { to: '/admin/aset-semua', label: 'Aset & Generate', icon: <Package size={18} /> },
    { to: '/admin/publikasi', label: 'Publikasi SOP', icon: <Megaphone size={18} /> },
    { to: '/admin/pengiriman', label: 'Pengiriman Hadiah', icon: <Truck size={18} /> },
    { to: '/admin/notifikasi', label: 'Pengaturan Notifikasi', icon: <Bell size={18} /> },
  ],
  // 21 menu Owner dikelompokkan (tanpa menghapus menu): Dashboard + Wizard
  // Setup tanpa grup, sisanya per grup kerja berurutan tanpa grup
  // terputus (satu grup = satu blok). Urutan di sini = urutan sidebar +
  // sheet Lainnya (lihat navGroups).
  OWNER: [
    { to: '/owner/dashboard', label: 'Dashboard', icon: <LayoutDashboard size={18} /> },
    { to: '/owner/setup', label: 'Wizard Setup', icon: <Wand2 size={18} /> },
    { to: '/owner/event', label: 'Manajemen Event', icon: <CalendarCog size={18} />, group: 'Event & Penjualan' },
    { to: '/owner/paket', label: 'Paket Pendaftaran', icon: <Package size={18} />, group: 'Event & Penjualan' },
    { to: '/owner/hadiah', label: 'Daftar Hadiah', icon: <Trophy size={18} />, group: 'Event & Penjualan' },
    { to: '/owner/kupon', label: 'Kupon & Voucher', icon: <Ticket size={18} />, group: 'Event & Penjualan' },
    { to: '/owner/verifikasi', label: 'Verifikasi Pendaftar', icon: <ImagePlus size={18} />, group: 'Event & Penjualan' },
    { to: '/owner/pengiriman', label: 'Pengiriman Hadiah', icon: <Truck size={18} />, group: 'Event & Penjualan' },
    { to: '/owner/manual', label: 'Daftar Manual', icon: <Users size={18} />, group: 'Event & Penjualan' },
    { to: '/owner/golden', label: 'Golden Ticket', icon: <Ticket size={18} />, group: 'Event & Penjualan' },
    { to: '/owner/pembayaran', label: 'Metode Pembayaran', icon: <CreditCard size={18} />, group: 'Event & Penjualan' },
    { to: '/owner/teks', label: 'Pusat Teks', icon: <FileText size={18} />, group: 'Konten & Teks' },
    { to: '/owner/konten', label: 'Konten Beranda', icon: <Images size={18} />, group: 'Konten & Teks' },
    { to: '/owner/pengumuman', label: 'Pengumuman', icon: <Megaphone size={18} />, group: 'Konten & Teks' },
    { to: '/owner/template', label: 'Template Designer', icon: <Palette size={18} />, group: 'Desain' },
    { to: '/owner/font', label: 'Kelola Font', icon: <Type size={18} />, group: 'Desain' },
    { to: '/owner/penjurian', label: 'Panel Penjurian', icon: <Gavel size={18} />, group: 'Penjurian' },
    { to: '/owner/keuangan', label: 'Keuangan', icon: <Wallet size={18} />, group: 'Uang & Data' },
    { to: '/owner/laporan-keuangan', label: 'Laporan Keuangan', icon: <FileText size={18} />, group: 'Uang & Data' },
    { to: '/owner/histori', label: 'Histori Event', icon: <ChartNoAxesCombined size={18} />, group: 'Uang & Data' },
    { to: '/owner/ekspor', label: 'Ekspor & Cadangan', icon: <Download size={18} />, group: 'Uang & Data' },
    { to: '/owner/akun', label: 'Akun & Audit', icon: <Users size={18} />, group: 'Sistem' },
    { to: '/owner/notifikasi', label: 'Pengaturan Notifikasi', icon: <Bell size={18} />, group: 'Sistem' },
    { to: '/owner/laporan-uji', label: 'Laporan Uji', icon: <FlaskConical size={18} />, group: 'Sistem' },
  ],
}

/** Kelompokkan item nav mengikuti field `group` (urutan kemunculan pertama);
 *  item tanpa grup jadi kelompok label null. Satu label = satu kelompok:
 *  item grup sama yang tidak berurutan digabung ke kelompok pertamanya,
 *  tidak pernah menghasilkan grup duplikat/terputus. Dipakai sidebar +
 *  sheet Lainnya supaya pengelompokan Owner konsisten di keduanya. */
export function navGroups(items: NavItem[]): { label: string | null; items: NavItem[] }[] {
  const groups: { label: string | null; items: NavItem[] }[] = []
  for (const item of items) {
    const label = item.group ?? null
    const existing = groups.find((g) => g.label === label)
    if (existing) existing.items.push(item)
    else groups.push({ label, items: [item] })
  }
  return groups
}

export const roleHome: Record<Role, string> = {
  PUBLIC: '/public/beranda',
  ADMIN: '/admin/dashboard',
  OWNER: '/owner/dashboard',
}

// Menu yang disematkan di bilah bawah HP — maksimal 3 menu utama + tombol
// "Lainnya". Sisanya dibuka lewat bottom sheet agar bilah bawah tidak penuh
// (Publik 9 menu: 3 tab utama + Lainnya Galeri/Pemenang/Testimoni/
// Privasi/Syarat/Tentang — tanpa Catatan Perubahan & notifikasi staf;
// Admin 6 menu, Owner 18 menu).
const BOTTOM_PINNED: Record<Role, string[]> = {
  PUBLIC: ['/public/beranda', '/public/daftar', '/public/status'],
  ADMIN: ['/admin/dashboard', '/admin/verifikasi', '/admin/aset-semua'],
  OWNER: ['/owner/dashboard', '/owner/event', '/owner/penjurian'],
}

const roleLabel: Record<Role, string> = { PUBLIC: 'Publik', ADMIN: 'Admin', OWNER: 'Owner' }

/**
 * Pemindah ruang staf: satu ketukan berpindah antara Portal Publik, Ruang
 * Admin, dan Ruang Owner tanpa keluar/masuk ulang. Owner melihat ketiga
 * ruang (Owner sekaligus bisa bekerja sebagai Admin — ditegakkan juga di
 * server), Admin melihat Publik + Admin, dan tanpa sesi komponen ini tidak
 * dirender. Ruang aktif mengikuti rute yang sedang dibuka.
 */
export function RoleSwitch({ current, sessionRole, onNavigate, onActiveTap, compact = false, attentionTotals }: {
  current: Role
  sessionRole: 'ADMIN' | 'OWNER'
  onNavigate?: () => void
  /** Ketuk ruang yang sedang aktif: tutup sheet/menu (permintaan user 2026-12-28). */
  onActiveTap?: () => void
  compact?: boolean
  /** Total perhatian per ruang — badge di tab ruang lain supaya Owner
   *  di Ruang Owner tetap tahu ada pendaftaran menunggu di Ruang Admin. */
  attentionTotals?: Partial<Record<Role, number>>
}) {
  const navigate = useNavigate()
  const options: { role: Role; label: string; icon: ReactNode; disabled?: boolean; reason?: string }[] = [
    { role: 'PUBLIC', label: 'Publik', icon: <Home size={17} /> },
    { role: 'ADMIN', label: 'Admin', icon: <Users size={17} /> },
    { role: 'OWNER', label: 'Owner', icon: <Crown size={17} />, disabled: sessionRole !== 'OWNER', reason: 'Ruang Owner khusus akun Owner' },
  ]
  return (
    <div>
      <p className={`px-1 ${compact ? 'pb-1.5' : 'pb-2'} text-xs font-semibold text-[var(--dim)]`}>Pindah ruang</p>
      {/* Selalu 3 opsi berjajar; Owner untuk Admin terkunci beralasan. */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-[var(--surface-alt)] p-1.5" role="tablist" aria-label="Pindah ruang">
        {options.map((o) => {
          const active = current === o.role
          return (
            <button
              key={o.role}
              type="button"
              role="tab"
              aria-selected={active}
              aria-disabled={o.disabled || undefined}
              disabled={o.disabled}
              title={o.disabled ? o.reason : active ? 'Ketuk lagi untuk menutup menu' : undefined}
              onClick={() => { if (active) { onActiveTap?.(); return } onNavigate?.(); navigate(roleHome[o.role]) }}
              className={`app-press relative flex min-h-14 min-w-0 items-center justify-center gap-1.5 rounded-xl px-1.5 py-3 text-sm font-bold transition-colors duration-200 ${active ? 'bg-brand-700 text-white shadow-[0_6px_14px_-6px_rgba(94,20,46,0.6)]' : o.disabled ? 'cursor-not-allowed text-slate-300' : 'text-slate-500 hover:bg-white hover:text-brand-700'}`}
            >
              <span className="flex shrink-0 items-center" aria-hidden="true">{o.icon}</span>
              <span className="min-w-0 break-words leading-tight">{o.label}</span>
              {/* Badge perhatian di DALAM tombol, tidak mepet/keluar tepi. */}
              {!active && <NavBadge count={attentionTotals?.[o.role] ?? 0} className="absolute right-1 top-1" />}
            </button>
          )
        })}
      </div>
      {sessionRole !== 'OWNER' && (
        <p className="px-1 pt-1.5 text-[11px] leading-relaxed text-slate-500">Ruang Owner khusus akun Owner.</p>
      )}
      {sessionRole === 'OWNER' && !compact && (
        <p className="px-1 pt-1.5 text-[11px] leading-relaxed text-slate-500">Sebagai Owner kamu bisa bekerja di semua ruang, termasuk Ruang Admin.</p>
      )}
    </div>
  )
}

const shortLabel: Record<string, string> = {
  Beranda: 'Beranda',
  Daftar: 'Daftar',
  'Cek Status': 'Status',
  Testimoni: 'Testimoni',
  'Kebijakan Privasi': 'Privasi',
  'Syarat & Ketentuan': 'Syarat',
  'Galeri Peserta': 'Galeri',
  'Pemenang & Sertifikat': 'Pemenang',
  Dashboard: 'Beranda',
  'Wizard Setup': 'Setup',
  'Verifikasi Pendaftar': 'Verifikasi',
  'Input Manual WA/DM': 'Manual',
  'Daftar Manual': 'Manual',
  'Golden Ticket': 'Golden',
  'Pusat Teks': 'Teks',
  'Aset & Generate': 'Aset',
  'Publikasi SOP': 'Publikasi',
  'Pengiriman Hadiah': 'Kirim',
  'Manajemen Event': 'Event',
  'Daftar Hadiah': 'Hadiah',
  'Paket Pendaftaran': 'Paket',
  'Metode Pembayaran': 'Bayar',
  'Kupon & Voucher': 'Kupon',
  Pengumuman: 'Info',
  'Konten Beranda': 'Konten',
  'Template Designer': 'Template',
  'Kelola Font': 'Font',
  'Panel Penjurian': 'Juri',
  'Histori Event': 'Histori',
  Keuangan: 'Uang',
  'Laporan Keuangan': 'Laporan',
  'Ekspor & Cadangan': 'Ekspor',
  'Laporan Uji': 'Uji',
  'Akun & Audit': 'Akun',
  'Pengaturan Notifikasi': 'Notifikasi',
  Tentang: 'Tentang',
}

/** Label tile menu 2 kolom (sheet Lainnya + sidebar Admin/Owner):
 *  lebih lengkap dari label bilah bawah karena kolomnya lebar —
 *  pendek, jelas, dan tidak pernah terpotong (boleh membungkus
 *  dua baris). Label yang tidak ada di sini tampil apa adanya. */
const menuLabel: Record<string, string> = {
  Dashboard: 'Dashboard',
  'Wizard Setup': 'Wizard Setup',
  'Verifikasi Pendaftar': 'Verifikasi',
  'Pengiriman Hadiah': 'Pengiriman',
  'Manajemen Event': 'Event',
  'Paket Pendaftaran': 'Paket',
  'Metode Pembayaran': 'Pembayaran',
  'Template Designer': 'Template',
  'Panel Penjurian': 'Penjurian',
  'Pengaturan Notifikasi': 'Notifikasi',
  'Aset & Generate': 'Aset',
  'Publikasi SOP': 'Publikasi',
  'Galeri Peserta': 'Galeri',
  'Pemenang & Sertifikat': 'Pemenang',
  'Kebijakan Privasi': 'Privasi',
  'Syarat & Ketentuan': 'Syarat',
  'Cek Status': 'Cek Status',
}

export function Layout({ children }: { children: ReactNode }) {
  const { state, storageError, session, signOut, setActiveEvent, gasError, gasStatus, gasRefresh, gasRefreshing } = useStore()
  const location = useLocation()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [eventMenu, setEventMenu] = useState(false)
  const [logoutConfirm, setLogoutConfirm] = useState(false)
  const keepMenuOpenRef = useRef(false)
  // Peran tampilan mengikuti rute aktif: begitu navigasi berpindah, sidebar,
  // header, dan bilah bawah langsung berganti ke peran tujuan tanpa menunggu
  // penyimpanan peran di server selesai — perpindahan peran terasa instan.
  const role: Role = location.pathname.startsWith('/admin')
    ? 'ADMIN'
    : location.pathname.startsWith('/owner')
      ? 'OWNER'
      : 'PUBLIC'
  // Bukti sosial kosong disembunyikan dari menu publik (review live
  // 2026-12-25): Pemenang/Testimoni hanya muncul bila isinya ada.
  // Staf yang sedang login tetap melihat menunya untuk memeriksa.
  const nav = NAV[role].filter((item) => {
    if (role !== 'PUBLIC' || session) return true
    if (item.to === '/public/pemenang') return hasPublicWinners(state)
    if (item.to === '/public/testimoni') return hasApprovedTestimonials(state)
    return true
  })
  const openEvent = publicEventFor(state.events, state.activeEventId)
  // Cocok terpanjang: /admin/aset-semua tidak boleh tertangkap menu yang
  // rutenya awalan darinya (dulu header menampilkan "Aset Peserta").
  const activeLabel = [...nav]
    .filter((n) => location.pathname === n.to || location.pathname.startsWith(`${n.to}/`))
    .sort((a, b) => b.to.length - a.to.length)[0]?.label ?? 'Dashboard'
  const pinnedNav = nav.filter((n) => BOTTOM_PINNED[role].includes(n.to))
  const overflowNav = nav.filter((n) => !BOTTOM_PINNED[role].includes(n.to))
  const overflowActive = overflowNav.some((n) => location.pathname.startsWith(n.to))
  // Badge perhatian semua menu (2026-12-11): dihitung dari state untuk
  // peran sesi; menu tanpa perhatian tidak menampilkan badge.
  const attentionItems = useAttentionItems()
  const attention = attentionByRoute(attentionItems)
  const attentionCount = (route: string) => attention[route]?.count ?? 0
  const overflowAttention = overflowNav.reduce((sum, n) => sum + attentionCount(n.to), 0)
  const attentionTotals: Partial<Record<Role, number>> = {
    ADMIN: attentionItems.filter((i) => i.route.startsWith('/admin')).reduce((s, i) => s + i.count, 0),
    OWNER: attentionItems.filter((i) => i.route.startsWith('/owner')).reduce((s, i) => s + i.count, 0),
  }

  // Pemanasan editor Craft sejak staf masuk (beranda Admin/Owner),
  // bukan baru saat halaman Aset dibuka: parse editor + font selesai
  // di latar (idle, tidak berebut muat awal/foto Aset) sehingga ketuk
  // Edit pertama pun instan. Publik tidak memanaskan apa pun.
  // Pratinjau tautan WA/IG: meta/OG statis di index.html membawa event
  // berjalan; sesudah data event termuat, judul + deskripsi diperbarui
  // dari data server (tema, tanggal tutup, hadiah Best of the Best)
  // supaya salinan yang dibagikan dari dalam aplikasi ikut terbaru.
  // Crawler WA/IG membaca HTML statis — karena itu index.html tetap
  // diperbarui tiap event berganti.
  useEffect(() => {
    if (!openEvent || typeof document === 'undefined' || typeof document.querySelector !== 'function') return
    const bob = state.prizes
      .filter((x) => x.eventId === openEvent.id && /best of the best/i.test(x.title))
      .sort((a, b) => b.cashAmount - a.cashAmount)[0]
    const hadiah = bob
      ? ` Hadiah Best of the Best ${bob.cashAmount > 0 ? rupiah(bob.cashAmount) : ''}${bob.trophyText ? ` + ${bob.trophyText}` : ''}${bob.certificate && bob.certificate !== 'NONE' ? ' + Piagam' : ''}.`.replace('  ', ' ')
      : ''
    const title = `Laksha Tuah Photo Contest Event Ke-${openEvent.eventNumber} — Tema ${openEvent.theme}`
    const desc = `Lomba foto anak tema ${openEvent.theme}, pendaftaran tutup ${formatDate(openEvent.closeDate)}.${hadiah}`
    document.title = title
    const setMeta = (selector: string, value: string) => {
      document.querySelector(selector)?.setAttribute('content', value)
    }
    setMeta('meta[name="description"]', desc)
    setMeta('meta[property="og:title"]', title)
    setMeta('meta[property="og:description"]', desc)
    setMeta('meta[name="twitter:title"]', title)
    setMeta('meta[name="twitter:description"]', desc)
  }, [openEvent, state.prizes])

  // Editor Craft tidak dipanaskan sejak staf masuk: iframe editor +
  // font hanya dimuat saat Edit/Template benar-benar dibuka (RAM 4 GB).
  useEffect(() => { if (keepMenuOpenRef.current) { keepMenuOpenRef.current = false; return }; setSheetOpen(false) }, [location.pathname])
  useEffect(() => { setEventMenu(false) }, [location.pathname])
  useEffect(() => {
    if (!eventMenu) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setEventMenu(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [eventMenu])

  const doSignOut = () => {
    setLogoutConfirm(false)
    signOut()
    setMobileOpen(false)
    setSheetOpen(false)
    navigate('/login')
  }

  // Blok sesi di kaki sidebar / sheet: menampilkan siapa yang login dan
  // jalan keluar/masuk. Reset data TIDAK lagi ada di sini — reset hanya
  // dari menu Ekspor & Cadangan Owner dengan cadangan + konfirmasi ketik.
  // `withSwitch` menampilkan pemindah ruang di dalam blok ini, menempel
  // pada area sesi di kaki (nama, email, pemindah ruang, Keluar). Sidebar
  // dan sheet "Lainnya" sama-sama memakainya, jadi "Pindah ruang" selalu
  // muncul tepat sekali di area sesi — tidak lagi sebagai kartu tersendiri
  // di atas sheet.
  // Footer sesi STATIS (2026-12-28): selalu terlihat di bawah area menu
  // yang scroll — identitas, versi, peran, Pindah ruang, dan Keluar
  // tidak ikut tergulir dan tidak menutupi menu terakhir (menu scroll
  // di area flex-1 min-h-0 di atasnya, footer shrink-0 di layout).
  const renderSessionBlock = (withSwitch: boolean, compact = false, onActiveRoleTap?: () => void) => (
    <div className={`shrink-0 border-t border-[var(--line)] bg-white ${compact ? 'px-4 pb-4 pt-3' : 'p-4'}`}>
      {session ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-1">
            <p className="text-xs font-semibold text-[var(--dim)]">Masuk sebagai</p>
            <button type="button" onClick={() => setLogoutConfirm(true)} title="Keluar" aria-label="Keluar" className="app-press flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"><LogOut size={17} /></button>
            {/* Versi hanya untuk staf yang masuk (penanda diagnostik) —
                publik tidak perlu melihat "Versi vXXX" di menu Lainnya
                (review live 2026-12-25). Versi + peran sebaris supaya
                footer ringkas. */}
            <p className="shrink-0 whitespace-nowrap text-xs font-semibold text-[var(--dim)]">Versi {APP_VERSION} · {session.role === 'OWNER' ? 'Owner' : 'Admin'}</p>
          </div>
          <p className="break-words px-1 pt-1 text-base font-semibold leading-snug text-slate-800">{session.name}</p>
          {/* Email panjang tampil utuh dengan break-all di barisnya
              sendiri — tidak pernah terpotong. */}
          <p className="break-all px-1 pt-0.5 text-xs leading-snug text-slate-500">{session.email}</p>
          {withSwitch && (
            <div className={compact ? 'mt-2.5' : 'mt-3'}>
              <RoleSwitch current={role} sessionRole={session.role} compact attentionTotals={attentionTotals} onNavigate={() => { keepMenuOpenRef.current = true }} onActiveTap={onActiveRoleTap} />
            </div>
          )}
        </>
      ) : (
        <>
          {/* Publik: entri Admin tidak ditampilkan di menu Lainnya
              (review live 2026-12-25) — jalur staf yang dikenal Owner
              tetap #/login langsung / tombol Masuk di header. Sebagai
              gantinya kontak panitia yang mudah ditemukan. */}
          <p className={`px-2 ${compact ? 'pb-1.5' : 'pb-2'} text-[11px] font-semibold text-[var(--dim)]`}>Hubungi panitia</p>
          {/* Kontak utuh tidak terpotong: bertumpuk penuh selebar menu
              (nomor WA + username IG selalu terbaca lengkap). */}
          <div className="grid grid-cols-1 gap-1.5 px-1">
            <a href={eventWaLink(openEvent)} target="_blank" rel="noreferrer" className="btn btn-primary w-full whitespace-nowrap px-3 py-2.5 text-xs">
              <MessageCircle size={14} className="shrink-0" /> <span>WhatsApp {eventWa(openEvent)}</span>
            </a>
            <a href={eventIgLink(openEvent)} target="_blank" rel="noreferrer" className="btn btn-ghost w-full whitespace-nowrap bg-white px-3 py-2.5 text-xs">
              <Instagram size={14} className="shrink-0" /> <span>{eventIg(openEvent)}</span>
            </a>
          </div>
          <p className={`px-2 ${compact ? 'pt-1.5' : 'pt-2'} text-[11px] leading-relaxed text-slate-500`}>Tanya pendaftaran, pembayaran, dan pengumuman lewat WhatsApp atau Instagram resmi.</p>
        </>
      )}
    </div>
  )

  // Halaman "fit" mengelola scroll-nya sendiri di dalam viewport (wizard
  // Daftar) — <main> untuk mereka tidak ikut scroll. Beranda BUKAN halaman
  // fit: hero-nya tinggi sehingga panel tab hanya tersisa seiris dan
  // kontennya tidak terjangkau; seluruh Beranda harus ikut scroll <main>.
  const isFitPage = location.pathname === '/public/daftar'

  // Special Offer popup + bar lengket (tipe tampilan pilihan Owner):
  // hanya ruang publik, event OPEN non-TEST yang sama dengan Beranda.
  // Popup hanya di Beranda; bar di halaman publik selain Daftar
  // (wizard/pembayaran tidak diganggu) dan tidak saat popup terbuka.
  const [offerPopupClosed, setOfferPopupClosed] = useState(false)
  const [offerBarClosed, setOfferBarClosed] = useState(false)
  const promoEvent = openEvent && isRegistrationOpen(openEvent) && !isTestEventTitle(openEvent.title)
    ? openEvent
    : undefined
  const liveOffer = role === 'PUBLIC' && promoEvent
    ? (state.specialOffers ?? []).find((o) => o.eventId === promoEvent.id && isSpecialOfferLive(o))
    : undefined
  const liveOfferPkg = liveOffer && promoEvent
    ? promoEvent.packages.find((x) => x.id === liveOffer.packageId && x.isActive)
    : undefined
  const offerStorage = typeof window !== 'undefined' ? window.localStorage : null
  const showOfferPopup = !!liveOffer && !!liveOfferPkg
    && location.pathname === '/public/beranda'
    && !offerPopupClosed
    && shouldShowSpecialOfferPopup(liveOffer, offerStorage)
  const showOfferBar = !!liveOffer && !!liveOfferPkg
    && location.pathname !== '/public/daftar'
    && !(location.pathname === '/public/beranda' && offerHasDisplayType(liveOffer, 'card'))
    && !showOfferPopup
    && !offerBarClosed
    && shouldShowSpecialOfferBar(liveOffer, offerStorage)
  useEffect(() => { setOfferPopupClosed(false); setOfferBarClosed(false) }, [liveOffer?.id])

  return (
    <div className="flex h-dvh overflow-hidden bg-[var(--canvas)] print:block print:h-auto print:overflow-visible">
      <a href="#main" className="absolute left-0 top-0 h-px w-px overflow-hidden whitespace-nowrap [clip-path:inset(50%)] focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:h-auto focus:w-auto focus:rounded-lg focus:bg-brand-500 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:[clip-path:none]">Lewati navigasi</a>
      {mobileOpen && <div className="animate-fade fixed inset-0 z-30 bg-slate-900/40 lg:hidden" onClick={() => setMobileOpen(false)} />}
      <aside className={`fixed z-40 flex h-full w-[260px] flex-col border-r border-[var(--line)] bg-white text-slate-600 shadow-[16px_0_40px_-24px_rgba(101,45,63,0.35)] transition-transform duration-300 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 lg:shadow-none print:hidden ${mobileOpen ? 'translate-x-0' : '-translate-x-full max-lg:hidden'}`}>
        <div className="flex shrink-0 items-center justify-between px-4 pb-2 pt-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="rounded-xl flex h-9 w-9 shrink-0 items-center justify-center bg-brand-700 text-white">
              <Camera size={18} strokeWidth={2.4} />
            </div>
            <div className="min-w-0">
              <p className="break-words font-display text-sm font-bold leading-tight text-slate-900">Laksha Tuah</p>
              <p className="break-words text-[11px] font-medium leading-tight text-[var(--dim)]">Photo Contest</p>
            </div>
          </div>
          <button className="app-press flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-brand-50 hover:text-brand-700 lg:hidden" onClick={() => setMobileOpen(false)} aria-label="Tutup menu"><X size={18} /></button>
        </div>

        {/* Header event ringkas: satu kartu pendek, judul membungkus
            (tidak terpotong), badge peran + status sebaris. */}
        <div className="mx-3 mb-2 shrink-0 rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 py-2">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <p className="text-[11px] font-medium text-[var(--dim)]">Sedang dikelola</p>
            <span className="flex flex-wrap items-center gap-1.5">
              <Badge tone={role === 'OWNER' ? 'amber' : role === 'ADMIN' ? 'blue' : 'green'}>
                {role === 'OWNER' && <Crown size={11} />}{roleLabel[role]}
              </Badge>
              <span className="break-words text-[11px] leading-tight text-slate-500">{openEvent ? publicEventStatusLabel(openEvent) : ''}</span>
            </span>
          </div>
          <p className="mt-0.5 break-words text-[13px] font-semibold leading-snug text-slate-900">{openEvent?.title ?? '-'}</p>
        </div>

        {/* Area menu scroll sendiri (flex-1 min-h-0): footer sesi di
            bawahnya statis dan menu terakhir tidak pernah tertutup.
            Admin/Owner: grup rapat 2 kolom ikon+label (pola sama
            dengan sheet Lainnya); Publik tetap daftar 1 kolom. */}
        <nav className="min-h-0 flex-1 overflow-y-auto px-3 pb-3" aria-label={`Menu ${roleLabel[role]}`}>
          <p className="px-1 pb-1 pt-1 text-[11px] font-semibold text-[var(--dim)]">Menu {roleLabel[role]}</p>
          {navGroups(nav).map((group) => (
            <div key={group.label ?? 'utama'}>
              {group.label && <p className="px-1 pb-1 pt-2.5 text-[11px] font-semibold text-[var(--dim)]">{group.label}</p>}
              {role === 'PUBLIC' ? (
                <div className="space-y-1">
                  {group.items.map((item) => (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      onClick={() => setMobileOpen(false)}
                      className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors duration-200 ${isActive ? 'bg-brand-50 font-semibold text-brand-700 shadow-[inset_0_0_0_1px_var(--color-brand-100)]' : 'text-slate-600 hover:bg-brand-50/60 hover:text-slate-900'}`}
                    >
                      <span className="flex shrink-0 items-center" aria-hidden="true">{item.icon}</span><span className="min-w-0 flex-1 break-words leading-snug">{item.label}</span>
                      <NavBadge count={attentionCount(item.to)} />
                    </NavLink>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-1.5">
                  {group.items.map((item, idx) => {
                    const isActive = location.pathname === item.to || location.pathname.startsWith(`${item.to}/`)
                    const spanLast = group.items.length % 2 === 1 && idx === group.items.length - 1
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        onClick={() => setMobileOpen(false)}
                        className={`app-press relative flex min-h-11 items-center gap-2 rounded-xl border px-2.5 py-2 transition-colors duration-200 ${spanLast ? 'col-span-2' : ''} ${isActive ? 'border-brand-200 bg-brand-50 font-semibold text-brand-700' : 'border-[var(--line)] bg-white text-slate-600 hover:border-brand-200 hover:text-slate-900'}`}
                      >
                        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg [&_svg]:h-[16px] [&_svg]:w-[16px] ${isActive ? 'bg-brand-700 text-white' : 'bg-brand-50 text-brand-600'}`}>{item.icon}</span>
                        <span className="min-w-0 flex-1 break-words text-xs font-semibold leading-tight">{menuLabel[item.label] ?? item.label}</span>
                        <NavBadge count={attentionCount(item.to)} className="absolute right-1 top-1" />
                      </NavLink>
                    )
                  })}
                </div>
              )}
            </div>
          ))}
        </nav>

        {renderSessionBlock(true, false, () => setMobileOpen(false))}
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col print:block">
        <header className="flex min-h-14 shrink-0 items-center justify-between gap-2 border-b border-[var(--line)] bg-white/95 px-2.5 py-1.5 sm:px-4 md:px-7 print:hidden">
          {role === 'PUBLIC' ? (
            <>
              <Link to="/public/beranda" className="app-press flex min-w-0 flex-1 items-center gap-2 rounded-xl sm:gap-2.5" aria-label="Ke Beranda Laksha Tuah Photo Contest">
                <span className="rounded-xl flex h-9 w-9 shrink-0 items-center justify-center bg-brand-700 text-white sm:h-10 sm:w-10"><Camera size={18} strokeWidth={2.3} /></span>
                <span className="min-w-0 leading-tight">
                  <span className="block break-words font-display text-[13px] font-bold leading-tight text-slate-900 sm:text-sm">Laksha Tuah</span>
                  <span className="block break-words text-[11px] font-medium leading-tight text-[var(--dim)]">Photo Contest</span>
                </span>
              </Link>
              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                <span className="hidden text-[11px] text-slate-500 sm:inline">
                  {openEvent ? publicEventStatusLabel(openEvent) : 'Event'}
                </span>
                <span className="shrink-0 [&_.chip]:px-2 sm:[&_.chip]:px-2.5"><Badge tone={openEvent && isRegistrationOpen(openEvent) ? 'green' : 'amber'}>{openEvent ? `Event Ke-${openEvent.eventNumber}` : 'Belum ada event'}</Badge></span>
                {session ? (
                  <Link to={roleHome[session.role]} className="app-press inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-brand-700 px-2 py-1.5 text-[11px] font-semibold text-white shadow-sm transition hover:bg-brand-800 sm:px-3" aria-label={`Kembali ke Ruang ${session.role === 'OWNER' ? 'Owner' : 'Admin'}`}>
                    {session.role === 'OWNER' ? <Crown size={12} className="shrink-0" /> : <Users size={12} className="shrink-0" />} Ruang {session.role === 'OWNER' ? 'Owner' : 'Admin'}
                    {/* Badge di dalam tombol, jauh dari tepi layar. */}
                    <NavBadge count={(attentionTotals.ADMIN ?? 0) + (attentionTotals.OWNER ?? 0)} />
                  </Link>
                ) : (
                  <Link to="/login" className="app-press inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--line)] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 shadow-sm transition hover:border-brand-300 hover:text-brand-700 sm:px-3">
                    <LogIn size={12} className="shrink-0" /> Masuk
                  </Link>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-2.5">
                <button className="app-press flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 transition hover:bg-brand-100 lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Buka menu"><Menu size={22} /></button>
                <div className="min-w-0">
                  {/* Subjudul + judul membungkus rapi di layar sempit,
                      tidak terpotong kasar (header tumbuh seperlunya). */}
                  <p className="break-words text-[11px] font-medium leading-tight text-[var(--dim)]">Laksha Tuah Photo Contest · v{WEBAPP_REVISION}</p>
                  <h1 className="break-words font-display text-[15px] font-bold leading-tight text-slate-900 md:text-lg">{activeLabel}</h1>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                <div className="relative">
                  <button onClick={() => setEventMenu(!eventMenu)} aria-expanded={eventMenu} aria-haspopup="listbox" aria-label={`Event aktif: Event Ke-${openEvent?.eventNumber ?? '-'} — ganti event`} className="app-press flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--line)] bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-100 sm:px-3">
                    <span>{openEvent ? `Event Ke-${openEvent.eventNumber}` : 'Belum ada event'}</span>
                    <ChevronDown size={14} className={`shrink-0 text-brand-700 transition-transform duration-300 ${eventMenu ? 'rotate-180' : ''}`} />
                  </button>
                  {eventMenu && (
                    <>
                      <button type="button" aria-label="Tutup menu event" className="fixed inset-0 z-30 cursor-default bg-transparent" onClick={() => setEventMenu(false)} />
                      <div role="listbox" aria-label="Pilih event" className="dropdown-panel animate-pop fit-scroll absolute right-0 top-11 z-40 max-h-[min(320px,60dvh)] w-64 max-w-[calc(100vw-2rem)] origin-top-right overflow-y-auto">
                        <p className="px-2.5 pb-1.5 pt-2 text-[11px] font-semibold text-[var(--dim)]">Pilih event</p>
                        {state.events.length === 0 && <p className="px-2.5 py-2 text-xs text-slate-500">Belum ada event.</p>}
                        {state.events.map((e) => {
                          const isActiveEvent = e.id === openEvent?.id
                          return (
                            <button key={e.id} type="button" role="option" aria-selected={isActiveEvent} data-active={isActiveEvent} onClick={() => { setActiveEvent(e.id); setEventMenu(false) }} className="dropdown-item justify-between">
                              <span className="flex min-w-0 items-center gap-2">
                                <span className={`flex h-4 w-4 shrink-0 items-center justify-center ${isActiveEvent ? 'text-brand-700' : 'text-transparent'}`}><Check size={13} strokeWidth={3} /></span>
                                <span className="min-w-0">
                                  <span className="block break-words font-semibold leading-tight text-slate-800">Event Ke-{e.eventNumber}</span>
                                  {e.title && <span className="block break-words text-[11px] font-normal leading-tight text-slate-500">{e.title}</span>}
                                </span>
                              </span>
                              <Badge tone={eventStatusTone(e)}>{publicEventStatusLabel(e)}</Badge>
                            </button>
                          )
                        })}
                      </div>
                    </>
                  )}
                </div>
                <div className="hidden min-w-0 max-w-44 items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 text-xs font-medium text-slate-600 lg:flex">
                  <span className="break-words leading-tight">{session?.name ?? state.currentUser?.name ?? 'Tamu Publik'}</span>
                </div>
                <button onClick={() => setLogoutConfirm(true)} title="Keluar" aria-label="Keluar" className="btn btn-ghost shrink-0 px-2.5 py-1.5 text-xs">
                  <LogOut size={15} />
                </button>
              </div>
            </>
          )}
        </header>
        {role !== 'PUBLIC' && <ArchiveProgressStrip />}
        {role !== 'PUBLIC' && (gasError || gasStatus === 'error') && (
          <div role="alert" className="mx-3 mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium leading-relaxed text-rose-800 lg:mx-7 print:hidden">
            <span className="min-w-0 flex-1"><strong>Gagal sinkron ke server:</strong> {gasError || 'Data terakhir di perangkat mungkin tidak terbaru.'} Perubahan belum tentu tersimpan di server.</span>
            <button type="button" onClick={() => void gasRefresh()} disabled={gasRefreshing} className="app-press shrink-0 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-bold text-rose-800 ring-1 ring-rose-200 disabled:opacity-50">
              {gasRefreshing ? 'Memuat ulang…' : 'Coba sinkron lagi'}
            </button>
          </div>
        )}
        {storageError && (
          <div role="alert" className="mx-3 mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 lg:mx-7 print:hidden">
            {storageError}
          </div>
        )}
        {new URLSearchParams(location.search).get('dari') === 'wizard' && !location.pathname.startsWith('/owner/setup') && (
          <div className="mx-3 mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-brand-100 bg-brand-50 px-3 py-2 print:hidden lg:mx-7">
            <p className="min-w-0 flex-1 text-xs font-medium text-brand-900">Anda datang dari Wizard Setup — selesaikan di sini, lalu kembali untuk melihat statusnya terbarui.</p>
            <Link to={`/owner/setup?langkah=${new URLSearchParams(location.search).get('langkah') ?? ''}`} className="btn btn-primary shrink-0 px-3 py-1.5 text-xs">Kembali ke Wizard Setup</Link>
          </div>
        )}
        <main key={location.pathname} id="main" className={`animate-page min-h-0 flex-1 print:overflow-visible print:p-0 ${isFitPage ? 'overflow-hidden' : 'fit-scroll overflow-y-auto p-2.5 pb-3 md:p-6'}`}>{children}</main>

      {/* Bar lengket Special Offer: elemen layout di atas navbar bawah
          (bukan overlay), jadi konten menyusut dan tidak tertutup. */}
      {showOfferBar && liveOffer && liveOfferPkg && (
        <SpecialOfferBar
          offer={liveOffer}
          packageName={liveOfferPkg.packageName}
          normalPrice={liveOfferPkg.price}
          onClose={() => { dismissSpecialOfferBar(liveOffer, offerStorage); setOfferBarClosed(true) }}
        />
      )}
      {/* Bilah bawah menempati ruang layout sendiri di bawah <main> (bukan
          fixed overlay): area konten menyusut sebesar tinggi navbar, jadi
          konten — termasuk tombol di baris terakhir — tidak pernah tertutup
          navbar di lebar layar berapa pun. */}
      <nav className="nav-glass shrink-0 px-2 pb-[env(safe-area-inset-bottom,0px)] pt-1 lg:hidden print:hidden" aria-label="Navigasi utama">
        <div className="mx-auto flex max-w-md items-center justify-around">
          {pinnedNav.map((item) => {
            const primary = role === 'PUBLIC' && item.label === 'Daftar' && location.pathname === item.to
            const badgeCount = attentionCount(item.to)
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className="app-press flex min-w-0 flex-1 flex-col items-center gap-0.5 py-1"
              >
                {({ isActive }) => (
                  <>
                    <span className={`relative flex h-7 w-10 items-center justify-center rounded-full transition-colors duration-300 ${primary || isActive ? 'bg-brand-700 text-white shadow-[0_6px_14px_-6px_rgba(94,20,46,0.6)]' : 'text-slate-400'}`}>
                      {item.icon}
                      <NavBadge count={badgeCount} className="absolute right-0.5 top-0.5" />
                    </span>
                    <span className={`max-w-full break-words text-center text-[10px] font-semibold leading-tight transition-colors duration-300 ${isActive || primary ? 'text-brand-700' : 'text-slate-500'}`}>{shortLabel[item.label] ?? item.label}</span>
                  </>
                )}
              </NavLink>
            )
          })}
          {overflowNav.length > 0 && (
            <button
              type="button"
              onClick={() => setSheetOpen(true)}
              aria-haspopup="dialog"
              aria-expanded={sheetOpen}
              className="app-press flex min-w-0 flex-1 flex-col items-center gap-0.5 py-1"
            >
              <span className={`relative flex h-7 w-10 items-center justify-center rounded-full transition-colors duration-300 ${overflowActive ? 'bg-brand-700 text-white' : 'text-slate-400'}`}>
                <LayoutGrid size={19} />
                <NavBadge count={overflowAttention} className="absolute right-0.5 top-0.5" />
              </span>
              <span className={`text-[10px] font-semibold transition-colors duration-300 ${overflowActive ? 'text-brand-700' : 'text-slate-500'}`}>Lainnya</span>
            </button>
          )}
        </div>
      </nav>
      </div>

      {sheetOpen && (
        <div className="fixed inset-0 z-40 lg:hidden print:hidden" role="dialog" aria-modal="true" aria-label="Menu lainnya">
          <div className="animate-fade absolute inset-0 bg-brand-900/50" onClick={() => setSheetOpen(false)} />
          <div className="animate-sheet absolute inset-x-0 bottom-0 flex max-h-[92dvh] flex-col rounded-t-3xl bg-white pt-1.5">
            <div className="mx-auto h-1 w-10 shrink-0 rounded-full bg-slate-200" aria-hidden="true" />
            <div className="flex shrink-0 items-center justify-between gap-2 px-3 pb-1 pt-1">
              <div className="min-w-0 flex-1">
                <p className="break-words font-display text-sm font-bold leading-tight text-slate-900">Menu {roleLabel[role]}</p>
                <p className="break-words text-[11px] leading-tight text-slate-500">
                  {openEvent ? `Event Ke-${openEvent.eventNumber} · ${openEvent.theme} · ${publicEventStatusLabel(openEvent)}` : 'Belum ada event'}
                </p>
              </div>
              <button onClick={() => setSheetOpen(false)} aria-label="Tutup menu lainnya" className="app-press flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition hover:bg-brand-50 hover:text-brand-700"><X size={16} /></button>
            </div>
            {/* Area menu scroll sendiri; footer sesi statis di bawahnya
                selalu terlihat dan tidak menutupi menu terakhir. */}
            <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-2">
            {navGroups(overflowNav).map((group) => (
              <div key={group.label ?? 'utama'}>
                {group.label && <p className="px-1 pb-1 pt-2.5 text-[11px] font-semibold text-[var(--dim)]">{group.label}</p>}
                {/* Grup rapat 2 kolom ikon+label pendek jelas; label
                    membungkus, tidak terpotong. Tile terakhir grup
                    ganjil melebar penuh — tidak ada slot ompong. */}
                <div className={`${group.label ? '' : 'mt-1'} grid grid-cols-2 gap-1.5`}>
              {group.items.map((item, idx) => {
                const isActive = location.pathname.startsWith(item.to)
                const badgeCount = attentionCount(item.to)
                const spanLast = group.items.length % 2 === 1 && idx === group.items.length - 1
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setSheetOpen(false)}
                    className={`app-press relative flex min-h-11 items-center gap-2 rounded-xl border px-2.5 py-2 transition-colors duration-200 ${spanLast ? 'col-span-2' : ''} ${isActive ? 'border-brand-200 bg-brand-50 text-brand-700' : 'border-[var(--line)] bg-white text-slate-600 hover:border-brand-200'}`}
                  >
                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg [&_svg]:h-[16px] [&_svg]:w-[16px] ${isActive ? 'bg-brand-700 text-white' : 'bg-brand-50 text-brand-600'}`}>{item.icon}</span>
                    <span className="min-w-0 flex-1 break-words text-xs font-semibold leading-tight">{menuLabel[item.label] ?? item.label}</span>
                    <NavBadge count={badgeCount} className="absolute right-1 top-1" />
                  </NavLink>
                )
              })}
                </div>
              </div>
            ))}
            </div>
            <div className="shrink-0 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)]">
              {renderSessionBlock(true, true, () => setSheetOpen(false))}
            </div>
          </div>
        </div>
      )}
      {logoutConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Konfirmasi keluar">
          <div className="animate-fade absolute inset-0 bg-brand-900/50" onClick={() => setLogoutConfirm(false)} />
          <div className="animate-pop relative w-full max-w-xs rounded-2xl bg-white p-4 shadow-xl">
            <p className="font-display text-base font-bold text-slate-900">Keluar dari akun?</p>
            <p className="pt-1 text-xs leading-relaxed text-slate-500">Kamu harus masuk lagi untuk membuka ruang Admin/Owner.</p>
            <div className="flex gap-2 pt-4">
              <button type="button" onClick={() => setLogoutConfirm(false)} className="btn btn-ghost flex-1 px-3 py-2 text-xs">Batal</button>
              <button type="button" onClick={doSignOut} className="btn flex-1 bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700">Keluar</button>
            </div>
          </div>
        </div>
      )}
      {showOfferPopup && liveOffer && liveOfferPkg && (
        <SpecialOfferPopup
          offer={liveOffer}
          packageName={liveOfferPkg.packageName}
          normalPrice={liveOfferPkg.price}
          onClose={() => { dismissSpecialOfferPopup(liveOffer, offerStorage); setOfferPopupClosed(true) }}
        />
      )}
    </div>
  )
}
