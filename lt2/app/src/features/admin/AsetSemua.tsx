import { lazy, Suspense, useMemo, useRef, useState } from 'react'
import { ChevronRight, Loader2, MoreVertical, Package, Search, Sparkles, Trash2 } from 'lucide-react'
import { useStore } from '../../store/store'
import { Button, Card, ConfirmDialog, Select } from '../../components/ui'
import { useToast } from '../../components/ui'
import { cleanupOrphanArtwork, resolveArtwork } from '../../lib/assetStore'
import { GeneratedResults } from '../../components/GeneratedResults'
import { EditorLoading } from '../../components/EditorLoading'
const FabricDesignEditor = lazy(() => import('../../components/FabricDesignEditor').then((m) => ({ default: m.FabricDesignEditor })))
import { resolveRegistrationPhotos } from '../../lib/gasPhoto'
import { mapWithConcurrency, GENERATED_PNG_CONCURRENCY } from '../../lib/generatedArchive'
import { buildRowsDetailed, downloadAllZip, downloadTypeZip, effectiveTemplate, generateType, templateHasMaster, TEMPLATE_LABELS } from '../../lib/assetGenerator'
import { designForTemplate, designLabelForTemplate } from '../../assets/masterPsd'
import { getEvent } from '../../lib/utils'
import { isAwardType } from '../../lib/protoEngine/awardDesign'
import { isGridType } from '../../lib/protoEngine/gridDesign'
import { isBannerType } from '../../lib/protoEngine/bannerDesign'
import type { GeneratedDesign, TemplateType } from '../../types'

const TYPES = Object.keys(TEMPLATE_LABELS) as TemplateType[]

// A12: ZIP disimpan sebagai Blob (bukan data URL base64) di state React —
// base64 PNG utuh di state menduplikasi memori berkali lipat. Konversi ke
// dataUrl hanya sesaat saat mengunduh.
const dataUrlToBlob = async (dataUrl: string): Promise<Blob> => (await fetch(dataUrl)).blob()
const blobToDataUrl = (blob: Blob): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result))
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(blob)
})
type ZipEntry = { name: string; blob: Blob }
// Konversi blob→base64 satu per satu (PNG penuh, anti force close v164):
// Promise.all semua berkas menduplikasi memori PNG bersamaan di HP kecil.
const toZipFiles = async (entries: ZipEntry[]) => mapWithConcurrency(entries, GENERATED_PNG_CONCURRENCY, async (e) => ({ name: e.name, dataUrl: await blobToDataUrl(e.blob) }))

export function AsetSemua() {
  const { state, setActiveEvent, saveGeneratedDesign, removeGeneratedDesign } = useStore()
  const toast = useToast()
  // Pilihan event satu sumber global (activeEventId) — pemilih halaman
  // ini dan pemilih header selalu sinkron, tidak reset sendiri.
  const eventId = state.activeEventId ?? state.events.find((e) => e.status === 'OPEN')?.id ?? state.events[0]?.id ?? 0
  const setEventId = setActiveEvent
  const [busy, setBusy] = useState('')
  const [done, setDone] = useState(0)
  const [total, setTotal] = useState(0)
  const [label, setLabel] = useState('')
  const [zips, setZips] = useState<Partial<Record<TemplateType, ZipEntry[]>>>({})
  const [summary, setSummary] = useState('')
  const [filterType, setFilterType] = useState('ALL')
  const [confirmCleanup, setConfirmCleanup] = useState(false)
  const [cleaning, setCleaning] = useState(false)
  const [editingDesign, setEditingDesign] = useState<GeneratedDesign | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [openTypes, setOpenTypes] = useState<Set<TemplateType>>(new Set())
  // Generate selalu bisa ditekan: permintaan saat generate lain jalan
  // masuk antrean berurutan, bukan tombol terkunci (pola v138).
  const queueRef = useRef<Promise<void>>(Promise.resolve())
  const enqueue = (job: () => Promise<void>) => {
    queueRef.current = queueRef.current.then(job, job)
    return queueRef.current
  }
  const event = getEvent(state.events, eventId)

  // Baris template efektif: baris tersimpan bila ada; bila belum ada
  // dipakai baris sintetis desain resmi — event lama tetap bisa
  // generate tanpa Owner memasang dulu di Template Designer.
  const types = useMemo(() => TYPES.map((type) => {
    const template = effectiveTemplate(event, type)
    // Alasan baris dilewati ikut dihitung supaya kartu bisa menjelaskan
    // kenapa jumlahnya 0 / tombol nonaktif — bukan diam tanpa sebab
    // (temuan live 2026-12-11: poster pemenang 0 aset tanpa penjelasan).
    const detailed = template ? buildRowsDetailed(state, eventId, type) : { rows: [], skipped: [] }
    return { type, template, rows: detailed.rows.length, skipped: detailed.skipped }
  // buildRowsDetailed hanya membaca registrations/winners/events/prizes:
  // perubahan state lain (antrean, sesi) tidak menghitung ulang 15 jenis.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [event, state.registrations, state.winners, state.events, state.prizes, eventId])

  const runTypeNow = async (type: TemplateType) => {
    const template = effectiveTemplate(event, type)
    // Desain resmi selalu bisa generate — tidak wajib upload dulu.
    if (!template || !templateHasMaster(template)) { toast(`${TEMPLATE_LABELS[type]}: template belum tersedia.`, 'error'); return }
    // A1: foto di-resolve dulu (mode GAS: rawPhotoUrl kosong).
    const resolvedRegs = await resolveRegistrationPhotos(state.registrations.filter((r) => r.eventId === eventId))
    const resolvedState = {
      ...state,
      registrations: state.registrations.map((r) => resolvedRegs.find((x) => x.id === r.id) ?? r),
    }
    const { rows, skipped } = buildRowsDetailed(resolvedState, eventId, type)
    if (!rows.length) { toast(`${TEMPLATE_LABELS[type]}: tidak ada data yang digenerate.${skipped.length ? ` Dilewati: ${skipped.map((s) => `${s.title} (${s.reason})`).join('; ')}.` : ''}`, 'info'); return }
    setBusy(type); setDone(0); setTotal(rows.length); setLabel(TEMPLATE_LABELS[type]); setSummary('')
    try {
      // A11: actor diteruskan agar generatedBy berisi nama pelaku.
      const { files, failed, warnings } = await generateType(template, rows, saveGeneratedDesign, (d, t, title) => {
        setDone(d); setTotal(t); setLabel(`${TEMPLATE_LABELS[type]} · ${title}`)
      }, { actor: state.currentUser?.name ?? state.currentUser?.email ?? 'staf', event: event ?? null, prizes: state.prizes.filter((p) => p.eventId === eventId) })
      const zipEntries = await mapWithConcurrency(files, GENERATED_PNG_CONCURRENCY, async (f) => ({ name: f.name, blob: await dataUrlToBlob(f.dataUrl) }))
      setZips((prev) => ({ ...prev, [type]: zipEntries }))
      const parts = [
        `${TEMPLATE_LABELS[type]}: ${files.length}/${rows.length} berhasil`,
        failed.length ? `gagal: ${failed.join(', ')}` : '',
        skipped.length ? `dilewati: ${skipped.map((s) => s.title).join(', ')}` : '',
        warnings.length ? `peringatan: ${warnings.join('; ')}` : '',
      ].filter(Boolean)
      setSummary(parts.join(' · '))
      toast(`${files.length} aset ${TEMPLATE_LABELS[type]} siap.`, failed.length ? 'error' : 'success')
    } catch (error) {
      setSummary(error instanceof Error ? error.message : 'Gagal generate.')
      toast('Gagal generate.', 'error')
    } finally { setBusy(''); setLabel('') }
  }

  const runAllNow = async () => {
    setSummary('')
    const configured = types.filter((t) => t.template && templateHasMaster(t.template) && t.rows > 0)
    if (!configured.length) { toast('Belum ada jenis aset + data yang siap digenerate.', 'error'); return }
    const notes: string[] = []
    // A1: foto di-resolve sekali untuk semua jenis (mode GAS).
    const resolvedRegs = await resolveRegistrationPhotos(state.registrations.filter((r) => r.eventId === eventId))
    const resolvedState = {
      ...state,
      registrations: state.registrations.map((r) => resolvedRegs.find((x) => x.id === r.id) ?? r),
    }
    for (const item of configured) {
      const template = item.template!
      const { rows, skipped } = buildRowsDetailed(resolvedState, eventId, item.type)
      setBusy(item.type); setDone(0); setTotal(rows.length); setLabel(TEMPLATE_LABELS[item.type])
      try {
        const { files, failed, warnings } = await generateType(template, rows, saveGeneratedDesign, (d, t, title) => {
          setDone(d); setTotal(t); setLabel(`${TEMPLATE_LABELS[item.type]} · ${title}`)
        }, { actor: state.currentUser?.name ?? state.currentUser?.email ?? 'staf', event: event ?? null, prizes: state.prizes.filter((p) => p.eventId === eventId) })
        const zipEntries = await mapWithConcurrency(files, GENERATED_PNG_CONCURRENCY, async (f) => ({ name: f.name, blob: await dataUrlToBlob(f.dataUrl) }))
        setZips((prev) => ({ ...prev, [item.type]: zipEntries }))
        notes.push(`${TEMPLATE_LABELS[item.type]}: ${files.length}/${rows.length}${failed.length ? ` (gagal ${failed.length})` : ''}${skipped.length ? ` (dilewati ${skipped.length})` : ''}${warnings.length ? ` (peringatan ${warnings.length})` : ''}`)
      } catch (error) {
        notes.push(`${TEMPLATE_LABELS[item.type]}: gagal (${error instanceof Error ? error.message : 'error'})`)
      }
    }
    setBusy(''); setLabel(''); setSummary(notes.join(' · '))
    toast('Semua aset selesai diproses.')
  }

  const runType = (type: TemplateType) => enqueue(() => runTypeNow(type))
  const runAll = () => enqueue(runAllNow)

  const download = async (design: GeneratedDesign, key: 'pngKey' | 'psdKey') => {
    const url = await resolveArtwork(design[key])
    if (!url) return
    const a = document.createElement('a')
    a.href = url
    a.download = `${design.title.replace(/[^a-z0-9]+/gi, '-')}-${design.templateType.toLowerCase()}.${key === 'pngKey' ? 'png' : 'psd'}`
    document.body.appendChild(a); a.click(); a.remove()
  }

  // A3: hapus blob yatim (file di IndexedDB yang tidak lagi dirujuk desain
  // hasil generate, slide, QRIS, atau master PSD mana pun) — hanya atas
  // perintah eksplisit, setelah semua data termuat, agar tidak ada file
  // hidup yang ikut terhapus saat hidrasi belum selesai.
  const cleanupOrphans = async () => {
    setCleaning(true)
    try {
      const known = new Set<string>()
      for (const d of state.generatedDesigns ?? []) {
        if (d.pngKey) known.add(d.pngKey)
        if (d.psdKey) known.add(d.psdKey)
      }
      for (const s of state.homeSlides ?? []) if (s.imageKey) known.add(s.imageKey)
      for (const e of state.events) {
        if (e.qrisImageKey) known.add(e.qrisImageKey)
        for (const t of e.templates ?? []) if (t.photopea?.assetKey) known.add(t.photopea.assetKey)
      }
      for (const m of state.paymentMethods ?? []) if (m.qrisImageKey) known.add(m.qrisImageKey)
      const { removed } = await cleanupOrphanArtwork([...known])
      toast(removed.length ? `${removed.length} file yatim dihapus.` : 'Tidak ada file yatim.', removed.length ? 'success' : 'info')
    } catch {
      toast('Gagal membersihkan file yatim.', 'error')
    } finally {
      setCleaning(false)
      setConfirmCleanup(false)
    }
  }

  const menuItemClass = 'flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm font-semibold text-slate-700 hover:bg-brand-50'
  const visibleTypes = types.filter((item) =>
    (filterType === 'ALL' || item.type === filterType)
    && (!query.trim() || TEMPLATE_LABELS[item.type].toLowerCase().includes(query.trim().toLowerCase())),
  )
  const allDesigns = useMemo(() => (state.generatedDesigns ?? []).filter((d) => d.eventId === eventId), [state.generatedDesigns, eventId])

  return (
    <div className="space-y-3">
      <Card>
        {/* Pola folder sama persis Frame Peserta (keputusan user
            2026-12-25): header ringkas + event + titik tiga, cari/filter,
            daftar folder per jenis, buka folder = hasil + aksi. */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold text-slate-900">Semua Jenis Aset</h2>
            <p className="text-xs text-slate-500">{`${types.length} jenis aset · hasil siap ${allDesigns.length}`}</p>
          </div>
          <Select value={eventId} onChange={(e) => { setEventId(Number(e.target.value)); setOpenTypes(new Set()) }} className="w-36" aria-label="Pilih event">
            {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
          </Select>
          <div className="relative">
            <button type="button" aria-label="Menu lain semua jenis aset" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)} className="app-press flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-brand-50 hover:text-brand-700">
              <MoreVertical size={18} />
            </button>
            {menuOpen && (
              <div role="menu" aria-label="Menu lain" className="absolute right-0 top-12 z-20 w-64 overflow-hidden rounded-2xl border border-[var(--line)] bg-white shadow-[0_16px_40px_-16px_rgba(94,20,46,0.45)]">
                <button type="button" role="menuitem" className={menuItemClass} onClick={() => { setMenuOpen(false); void runAll() }}>
                  {busy ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} Generate Semua
                </button>
                <button type="button" role="menuitem" className={menuItemClass} onClick={async () => {
                  setMenuOpen(false)
                  const groups = await mapWithConcurrency(TYPES.filter((type) => zips[type]?.length), GENERATED_PNG_CONCURRENCY, async (type) => ({ type, files: await toZipFiles(zips[type]!) }))
                  if (!groups.length) { toast('Belum ada ZIP — generate dulu jenisnya.', 'info'); return }
                  await downloadAllZip(groups)
                }}>
                  <Package size={15} /> Unduh Semua (ZIP)
                </button>
                <button type="button" role="menuitem" className={menuItemClass} onClick={() => { setMenuOpen(false); setConfirmCleanup(true) }}>
                  <Trash2 size={15} /> {cleaning ? 'Membersihkan…' : 'Bersihkan file yatim'}
                </button>
              </div>
            )}
          </div>
        </div>
        {busy && (
          <div className="mt-2 rounded-xl bg-brand-50 p-3">
            <p className="text-xs font-semibold text-brand-800">{label} — {done}/{total}</p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white"><div className="h-full rounded-full bg-brand-500" style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></div>
          </div>
        )}
        {summary && <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">{summary}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <div className="relative min-w-44 flex-1">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari jenis aset…" aria-label="Cari jenis aset"
              className="min-h-11 w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:border-brand-400" />
          </div>
          <Select value={filterType} onChange={(e) => setFilterType(e.target.value)} className="w-40" aria-label="Saring jenis aset">
            <option value="ALL">Semua jenis</option>
            {TYPES.map((type) => <option key={type} value={type}>{TEMPLATE_LABELS[type]}</option>)}
          </Select>
        </div>
        {visibleTypes.length === 0 ? (
          <p className="mt-3 rounded-xl bg-slate-50 px-3 py-3 text-sm text-slate-500">Tidak ada jenis yang cocok. Coba kata kunci atau saringan lain.</p>
        ) : (
          <div className="mt-2 divide-y divide-slate-100">
            {visibleTypes.map((item) => {
              const open = openTypes.has(item.type)
              const typeDesigns = allDesigns.filter((d) => d.templateType === item.type)
              return (
                <div key={item.type} className="py-2.5">
                  <button type="button" onClick={() => setOpenTypes((prev) => { const next = new Set(prev); if (next.has(item.type)) next.delete(item.type); else next.add(item.type); return next })} aria-expanded={open} aria-label={`Buka folder ${TEMPLATE_LABELS[item.type]}`} className="app-press flex min-h-14 w-full items-center gap-3 text-left">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-500"><Package size={17} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-sm font-bold text-slate-900">{TEMPLATE_LABELS[item.type]}</span>
                      <span className="block text-xs text-slate-500">
                        {item.rows} aset · hasil siap {typeDesigns.length} · {item.template ? `${designForTemplate(item.template)?.custom ? 'master upload siap' : 'desain resmi'} · Desain: ${designLabelForTemplate(item.template)}` : 'template belum tersedia'}
                      </span>
                    </span>
                    <ChevronRight size={17} className={`shrink-0 text-slate-300 transition-transform ${open ? 'rotate-90' : ''}`} />
                  </button>
                  {item.skipped.length > 0 && (
                    <p className="mt-1 text-[11px] leading-snug text-amber-700">Dilewati: {item.skipped.map((sk) => sk.reason).join(' ')}</p>
                  )}
                  <button type="button" onClick={() => void runType(item.type)} aria-label={`Generate ${TEMPLATE_LABELS[item.type]}`}
                    className="app-press mt-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-brand-700 px-4 text-sm font-bold text-white shadow-[0_10px_24px_-12px_rgba(94,20,46,0.7)]">
                    {busy === item.type ? <><Loader2 size={17} className="animate-spin" /> Menggenerate…</> : <><Sparkles size={17} /> Generate</>}
                  </button>
                  {open && (
                    <div className="mt-2 space-y-2">
                      {item.skipped.length > 0 && (
                        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">Dilewati: {item.skipped.map((sk) => sk.reason).join(' ')}</p>
                      )}
                      {zips[item.type]?.length ? (
                        <Button size="sm" className="w-full" onClick={async () => downloadTypeZip(item.type, await toZipFiles(zips[item.type]!))}><Package size={14} /> Unduh ZIP {TEMPLATE_LABELS[item.type]}</Button>
                      ) : null}
                      <GeneratedResults
                        designs={typeDesigns}
                        registrations={state.registrations}
                        activeEventId={eventId}
                        events={state.events}
                        emptyText={`Belum ada hasil ${TEMPLATE_LABELS[item.type]}. Tekan Generate di atas.`}
                        canEdit={(design) => design.templateType === 'PARTICIPANT_FRAME' || design.templateType === 'WINNER_SINGLE_FRAME' || isAwardType(design.templateType) || isGridType(design.templateType) || isBannerType(design.templateType)}
                        onEdit={setEditingDesign}
                        onDownloadPng={(design) => void download(design, 'pngKey')}
                        onDownloadPsd={(design) => void download(design, 'psdKey')}
                        onDelete={(design) => { removeGeneratedDesign(design.id); toast('Hasil dihapus.') }}
                      />
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </Card>
      <ConfirmDialog
        open={confirmCleanup}
        onClose={() => setConfirmCleanup(false)}
        title="Bersihkan file yatim?"
        message="File gambar/PSD di penyimpanan browser yang tidak lagi dirujuk desain hasil generate, slide, QRIS, atau master PSD mana pun akan dihapus permanen."
        confirmLabel="Ya, bersihkan"
        danger
        onConfirm={() => void cleanupOrphans()}
      />
      {editingDesign && (<Suspense fallback={<EditorLoading />}><FabricDesignEditor design={editingDesign} onClose={() => setEditingDesign(null)} /></Suspense>)}
    </div>
  )
}
