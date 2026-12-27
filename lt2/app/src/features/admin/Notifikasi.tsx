import { useState } from 'react'
import { Bell, Send } from 'lucide-react'
import { Button, Card, SectionTitle } from '../../components/ui'
import { gas, isGasEnabled } from '../../lib/gas'

interface TestResult {
  sent: boolean
  recipients: number
  reason?: string
  message: string
}

/**
 * Pengaturan Notifikasi staf (webapp): notifikasi push tampil di
 * aplikasi APK; dari webapp Admin/Owner bisa mengirim notifikasi uji
 * berlabel jelas ke HP staf akun ini untuk melihat tampilannya.
 * Saklar jenis notifikasi diatur di aplikasi pada HP tujuan dan
 * dihormati server — hasil kirim dinyatakan jujur di sini.
 */
export function Notifikasi() {
  const [sending, setSending] = useState(false)
  const [note, setNote] = useState('')
  const [ok, setOk] = useState<boolean | null>(null)

  const kirimUji = async () => {
    if (sending) return
    setSending(true)
    setNote('')
    setOk(null)
    try {
      const res = await gas<TestResult>('sendTestNotification', {}, { withSession: true })
      setOk(res.sent)
      setNote(res.message)
    } catch (e) {
      setOk(false)
      setNote(
        e instanceof Error && !/must not|thread|exception|failed to fetch|networkerror/i.test(e.message)
          ? e.message
          : 'Notifikasi uji gagal dikirim. Periksa koneksi lalu coba lagi.',
      )
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="space-y-4">
      <SectionTitle
        title="Pengaturan Notifikasi"
        subtitle="Notifikasi pendaftaran baru tampil di aplikasi APK Laksha Tuah dengan tombol Approve/Tolak"
      />
      <Card>
        <div className="space-y-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <Bell size={18} />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900">Kirim notifikasi uji</p>
              <p className="text-xs leading-relaxed text-slate-500">
                Mengirim contoh notifikasi pendaftaran baru berlabel uji ke HP staf akun ini —
                tampilan dan tombol Approve/Tolak-nya sama seperti sungguhan, tetapi dialog ujinya
                tidak mengubah data apa pun dan tidak membuat peserta palsu.
              </p>
            </div>
          </div>
          <p className="text-xs leading-relaxed text-slate-500">
            Syarat tampil di HP: login staf di aplikasi Laksha, izin notifikasi HP diizinkan,
            kanal staf aktif, dan saklar “Pendaftaran baru” menyala di Pengaturan Notifikasi
            aplikasi. Bila salah satunya mati, server tidak mengirim dan alasannya tampil di sini.
          </p>
          {!isGasEnabled() && (
            <p className="text-xs font-semibold text-amber-700">
              Backend belum terhubung di webapp ini, jadi notifikasi uji belum bisa dikirim dari sini.
            </p>
          )}
          <Button onClick={kirimUji} disabled={sending || !isGasEnabled()} className="w-full sm:w-auto">
            <Send size={16} /> {sending ? 'Mengirim notifikasi uji…' : 'Kirim notifikasi uji'}
          </Button>
          {note && (
            <p className={`text-xs font-semibold leading-relaxed ${ok ? 'text-emerald-700' : 'text-rose-700'}`}>
              {note}
            </p>
          )}
        </div>
      </Card>
    </div>
  )
}
