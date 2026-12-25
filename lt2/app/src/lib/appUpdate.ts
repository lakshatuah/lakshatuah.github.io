// Auto-update webapp (2026-12-24): versi baru tidak boleh nyangkut.
// Naikkan APP_VERSION bersama CACHE di public/sw.js setiap deploy.
export const APP_VERSION = 'v147'
export const UPDATE_CHECK_INTERVAL_MS = 2 * 60 * 1000
// Anti-loop: reload otomatis maksimal sekali per jendela ini. Dulu
// guard-nya "sekali per sesi tab" sehingga deploy kedua dst dalam tab
// yang sama tidak pernah muat ulang — persis keluhan nyangkut versi lama.
export const RELOAD_GUARD_MS = 60 * 1000
export const RELOAD_AT_KEY = 'laksha-sw-reloaded-at'

export type UpdateAction = 'reload' | 'banner' | 'none'

export function decideUpdateAction(input: {
  hadController: boolean
  busy: boolean
  lastReloadAt: number | null
  now: number
}): UpdateAction {
  if (!input.hadController) return 'none' // install pertama, bukan update
  if (input.lastReloadAt !== null && input.now - input.lastReloadAt < RELOAD_GUARD_MS) return 'none'
  return input.busy ? 'banner' : 'reload'
}

// Registry pekerjaan yang tidak boleh hilang kena reload. Komponen yang
// punya pekerjaan berjalan (generate, upload) menandai alasannya di sini;
// heuristik DOM di bawah menutup editor Craft + form terisi.
const busyReasons = new Set<string>()
export function setUpdateBusy(reason: string, busy: boolean): void {
  if (busy) busyReasons.add(reason)
  else busyReasons.delete(reason)
}
export function updateBusyReasons(): string[] {
  return [...busyReasons]
}

type DomLike = {
  querySelector: (selector: string) => unknown
  querySelectorAll: (selector: string) => ArrayLike<{ value?: string; type?: string }>
}

export function isBusyFromDom(doc: DomLike, hash: string): boolean {
  if (busyReasons.size > 0) return true
  // Sibuk hanya bila editor benar-benar dibuka untuk edit
  // (data-laksha-busy) — iframe pratinjau tergembok di Template
  // Designer bukan pekerjaan yang bisa hilang; dulu keberadaan iframe
  // Craft saja membuat halaman itu tidak pernah auto-reload.
  if (doc.querySelector('[data-laksha-busy="1"]')) return true
  // Form pendaftaran terisi: jangan reload di tengah jalan.
  if (hash.includes('/daftar')) {
    const fields = doc.querySelectorAll('input, textarea')
    for (let i = 0; i < fields.length; i++) {
      const field = fields[i]
      if (field.type === 'hidden' || field.type === 'checkbox' || field.type === 'radio' || field.type === 'file') continue
      if ((field.value ?? '').trim()) return true
    }
  }
  return false
}
