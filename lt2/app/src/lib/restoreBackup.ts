/**
 * Verifikasi berkas cadangan untuk UI restore Owner (audit
 * 2026-12-26). Murni + diuji: mengenali bentuk cadangan Laksha
 * (snapshot server {exportedAt, schemaVersion, state} / tabel server
 * {tables} / cadangan lokal per event), merangkum isinya, dan menolak
 * berkas kosong/bukan cadangan. Restore HANYA ke spreadsheet target
 * kosong/baru — data live tidak pernah diubah dari UI ini.
 */

export interface BackupSummary {
  ok: boolean
  message: string
  /** Jumlah tabel/kelompok data yang dikenali. */
  tableCount: number
  events: number
  registrations: number
  winners: number
  exportedAt?: string
  shape?: 'state' | 'tables' | 'event'
}

const countOf = (v: unknown): number => (Array.isArray(v) ? v.length : 0)

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

export const verifyBackupText = (text: string): { summary: BackupSummary; parsed?: unknown } => {
  const fail = (message: string): { summary: BackupSummary } => ({
    summary: { ok: false, message, tableCount: 0, events: 0, registrations: 0, winners: 0 },
  })
  if (!text || !text.trim()) return fail('Berkas kosong — pilih berkas cadangan JSON Laksha Tuah.')
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return fail('Berkas bukan JSON yang valid — ini bukan cadangan Laksha Tuah.')
  }
  if (!isRecord(parsed)) return fail('Isi berkas tidak dikenali sebagai cadangan Laksha Tuah.')

  // Bentuk 1: snapshot state { exportedAt, schemaVersion, state: {...} }
  if (isRecord(parsed.state)) {
    const st = parsed.state
    const tables = Object.values(st).filter((v) => Array.isArray(v)).length
    const events = countOf(st.events)
    const registrations = countOf(st.registrations)
    const winners = countOf(st.winners)
    if (events === 0 && registrations === 0 && tables === 0) {
      return fail('Cadangan terbaca tetapi kosong (tidak ada event/pendaftar) — restore dibatalkan.')
    }
    return {
      parsed,
      summary: {
        ok: true, shape: 'state', tableCount: tables, events, registrations, winners,
        exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : undefined,
        message: `Cadangan valid: ${tables} kelompok data, ${events} event, ${registrations} pendaftar, ${winners} pemenang.`,
      },
    }
  }

  // Bentuk 2: tabel server { tables: { Events: [...], Registrations: [...] } }
  if (isRecord(parsed.tables)) {
    const tables = parsed.tables
    const tableCount = Object.values(tables).filter((v) => Array.isArray(v)).length
    const events = countOf(tables.Events ?? tables.events)
    const registrations = countOf(tables.Registrations ?? tables.registrations)
    const winners = countOf(tables.Winners ?? tables.winners)
    if (tableCount === 0) return fail('Cadangan tabel kosong — restore dibatalkan.')
    return {
      parsed,
      summary: {
        ok: true, shape: 'tables', tableCount, events, registrations, winners,
        exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : undefined,
        message: `Cadangan valid: ${tableCount} tabel, ${events} event, ${registrations} pendaftar, ${winners} pemenang.`,
      },
    }
  }

  // Bentuk 3: cadangan lokal per event { event, pendaftar, pemenang, ... }
  if (isRecord(parsed.event) && (Array.isArray(parsed.pendaftar) || Array.isArray(parsed.pemenang))) {
    const registrations = countOf(parsed.pendaftar)
    const winners = countOf(parsed.pemenang)
    const tableCount = Object.values(parsed).filter((v) => Array.isArray(v)).length
    return {
      parsed,
      summary: {
        ok: true, shape: 'event', tableCount, events: 1, registrations, winners,
        exportedAt: typeof parsed.dieksporPada === 'string' ? parsed.dieksporPada : undefined,
        message: `Cadangan satu event valid: ${registrations} pendaftar, ${winners} pemenang.`,
      },
    }
  }

  return fail('Bentuk berkas tidak dikenali sebagai cadangan Laksha Tuah (tidak ada state/tabel/event).')
}

/** Id spreadsheet dari teks tempelan: URL Sheets atau id mentah. */
export const spreadsheetIdOf = (text: string): string => {
  const t = text.trim()
  const m = t.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/)
  if (m) return m[1]
  return /^[a-zA-Z0-9-_]{20,}$/.test(t) ? t : ''
}
