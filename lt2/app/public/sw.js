const CACHE = 'laksha-tuah-v135'
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-v2.svg']
// Editor Craft (mesin utama sejak 2026-12-17): precache penuh saat SW
// terpasang supaya membuka Edit tidak mengunduh apa pun lagi di HP.
// Nama berkas tidak ber-hash, tapi setiap deploy menaikkan CACHE dan
// activate menghapus cache lama — salinan basi tidak bertahan.
const CRAFT = [
  './craft/v1/index.html?embed=1&v=v135',
  './craft/v1/assets/ag-psd.js',
  './craft/v1/assets/txt2-port.js',
  './craft/v1/assets/bridge.js?v=v135',
  './craft/v1/assets/fonts/Cinzel-Regular.woff2',
  './craft/v1/assets/fonts/EBGaramond-Regular.woff2',
  './craft/v1/assets/fonts/Montserrat-Bold.woff2',
  './craft/v1/assets/fonts/Poppins-Bold.woff2',
  './craft/v1/assets/fonts/GreatVibes-Regular.woff2',
  './craft/v1/assets/fonts/Baloo2-ExtraBold.woff2',
  './craft/v1/assets/fonts/PlayfairDisplay-Bold.woff2',
  './craft/v1/assets/fonts/Montserrat-SemiBold.woff2',
  './craft/v1/assets/fonts/Yellowtail-Regular.woff2',
]

self.addEventListener('install', (event) => {
  // AKTIF DULU, precache menyusul (2026-12-24, kasus tombol Muat ulang
  // editor tidak mempan): dulu skipWaiting di-await SESUDAH precache
  // addAll shell+aset; di jaringan HP sangat lambat satu berkas gagal/
  // lama = install gagal, SW baru tidak pernah aktif, SW lama terus
  // menyajikan editor lama dari cache dan tombol muat ulang sia-sia.
  self.skipWaiting()
  event.waitUntil(
    caches.open(CACHE)
      .then(async (cache) => {
        let assets = []
        try {
          const res = await fetch('./precache-manifest.json', { cache: 'no-store' })
          if (res.ok) {
            const manifest = await res.json()
            if (Array.isArray(manifest.files)) {
              assets = manifest.files.map((file) => './' + file)
            }
          }
        } catch (e) { /* manifest tidak ada — shell saja */ }
        // Satu per satu, bukan addAll atomik: satu berkas gagal tidak
        // boleh menggagalkan seluruh precache/install.
        await Promise.allSettled(SHELL.concat(assets).map((url) => cache.add(new Request(url, { cache: 'reload' }))))
        // Editor Craft: index+bridge TERVERIFIKASI isinya memuat penanda
        // versi ini, dicoba ulang — precache editor baru wajib sudah ada
        // sebelum dibutuhkan, supaya muat ulang editor bekerja walau
        // jaringan mati. Berkas lain (ag-psd/font) best-effort.
        const kritis = [
          ['./craft/v1/index.html?embed=1&v=v135', 'bridge.js?v=v135'],
          ['./craft/v1/assets/bridge.js?v=v135', '__lakshaBridge'],
        ]
        for (const [url, marker] of kritis) {
          for (let coba = 0; coba < 3; coba++) {
            try {
              const res = await fetch(url, { cache: 'reload' })
              if (!res.ok) continue
              const text = await res.clone().text()
              if (!text.includes(marker)) continue
              await cache.put(url, res)
              break
            } catch (e) { /* coba lagi */ }
          }
        }
        const sisa = CRAFT.filter((url) => !kritis.some(([k]) => k === url))
        await Promise.allSettled(sisa.map((url) => cache.add(new Request(url, { cache: 'reload' }))))
      })
      .catch(() => { /* precache gagal total pun SW tetap aktif */ }),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return
  const url = new URL(event.request.url)
  if (url.origin !== self.location.origin) return

  // Halaman studio pilot sudah dicabut: jangan sajikan dari cache,
  // biarkan jaringan menjawab apa adanya (404).
  if (url.pathname.includes('/studio/')) { event.respondWith(fetch(event.request)); return }

  // Editor Craft di iframe: navigasi ke /craft/... TIDAK boleh dijawab
  // index aplikasi (bug 2026-12-17: iframe editor berisi splash
  // "Memuat data dari server…" dan editor tidak pernah siap di HP yang
  // SW-nya sudah aktif). Cache-first dari precache di atas.
  if (url.pathname.includes('/craft/')) {
    // Kode editor (index/bridge/js) NETWORK-FIRST: cache-first membuat
    // bridge/font registry lama bertahan sesudah deploy (kasus
    // Yellowtail/roots basi). Font woff2 stale-while-revalidate.
    // Offline tetap jalan dari precache.
    const isFont = url.pathname.endsWith('.woff2')
    if (isFont) {
      const network = fetch(event.request, { cache: 'no-store' })
        .then((response) => {
          if (response.ok) {
            const copy = response.clone()
            caches.open(CACHE).then((cache) => cache.put(event.request, copy))
          }
          return response
        })
        .catch(() => null)
      event.waitUntil(network)
      event.respondWith(
        caches.match(event.request, { ignoreSearch: true })
          .then((cached) => cached || network.then((response) => response || caches.match(event.request, { ignoreSearch: true }))),
      )
    } else {
      // Kode editor berversi (?v=v135): CACHE EXACT dulu — salinan
      // precache terverifikasi versi ini yang menjawab, walau jaringan
      // mati/lambat. TIDAK PERNAH ignoreSearch: dulu parameter fresh
      // diabaikan cache dan editor lama yang tampil lagi (kasus tombol
      // Muat ulang editor 2026-12-24). Belum ada di cache = jaringan,
      // simpan exact; jaringan gagal = exact saja, bukan versi lain.
      event.respondWith(
        caches.match(event.request).then((exact) => {
          if (exact) return exact
          return fetch(event.request, { cache: 'no-store' })
            .then((response) => {
              if (response.ok) {
                const copy = response.clone()
                caches.open(CACHE).then((cache) => cache.put(event.request, copy))
              }
              return response
            })
            .catch(() => caches.match(event.request))
        }),
      )
    }
    return
  }

  if (event.request.mode === 'navigate') {
    // NETWORK-FIRST (auto-update 2026-12-24): index dari cache dulu
    // membuat HP nyangkut versi lama sesudah deploy. Jaringan dulu
    // (no-store, lewati HTTP cache), cache hanya cadangan offline.
    event.respondWith(
      fetch(event.request, { cache: 'no-store' })
        .then((response) => {
          if (response.ok) {
            const copy = response.clone()
            caches.open(CACHE).then((cache) => cache.put('./index.html', copy))
          }
          return response
        })
        .catch(() => caches.match('./index.html').then((cached) => cached || caches.match('./'))),
    )
    return
  }

  // Artwork resmi mesin prototipe (public/templates/resmi/*.png):
  // cache-first. Artwork hanya berubah lewat deploy, dan setiap
  // deploy menaikkan versi CACHE di atas (activate menghapus cache
  // lama) — jadi salinan basi tidak bisa bertahan melewati deploy.
  if (url.pathname.includes('/templates/resmi/')) {
    event.respondWith(
      caches.match(event.request).then((cached) => cached || fetch(event.request)
        .then((response) => {
          const copy = response.clone()
          caches.open(CACHE).then((cache) => cache.put(event.request, copy))
          return response
        })),
    )
    return
  }

  // Master PSD desain upload (public/templates/*.psd) TIDAK ber-hash
  // di nama berkas: cache-first membuat master lama terus disajikan
  // walau berkas di situs sudah diganti. Stale-while-revalidate di
  // bawah (aman karena CACHE naik tiap deploy).
  if (url.pathname.includes('/templates/') && url.pathname.endsWith('.psd')) {
    // Stale-while-revalidate (percepatan Edit 2026-12-17 malam): master
    // 1,1–4,6 MB network-first membuat mini editor/Edit master menunggu
    // unduhan penuh tiap dibuka (terukur 19–21 dtk di 1,6 Mbps). Cache
    // tampil seketika, salinan segar diambil di latar. Master hanya
    // berubah lewat deploy dan setiap deploy menaikkan CACHE (activate
    // menghapus cache lama), jadi master lama tidak bertahan melewati
    // rilis — kekhawatiran redesign 2026-12-05 tetap tertutup.
    const network = fetch(event.request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone()
          caches.open(CACHE).then((cache) => cache.put(event.request, copy))
        }
        return response
      })
      .catch(() => null)
    event.waitUntil(network)
    event.respondWith(
      caches.match(event.request)
        .then((cached) => cached || network.then((response) => response || caches.match(event.request))),
    )
    return
  }

  // Font upload-an (public/fonts/*) juga TIDAK ber-hash di nama berkas:
  // font baru yang di-deploy memakai nama file yang sama dengan font
  // lama — stale-while-revalidate di bawah mengambil salinan segarnya
  // di latar, dan CACHE yang naik tiap deploy membuang salinan lama.
  // CATATAN: pemeriksaan status "Menunggu deploy" memakai HEAD (bukan GET)
  // sehingga tidak pernah melewati service worker ini (hanya GET yang
  // dicegat di atas).
  if (url.pathname.includes('/fonts/')) {
    // Stale-while-revalidate (percepatan Edit 2026-12-17 malam): font
    // editor Craft (4 TTF = 1,64 MB) network-first membuat bridge
    // editor menunggu unduhan font sebelum membuka PSD — bottleneck
    // terbesar terukur (PSD termuat 6,3–9,2 dtk). Cache tampil
    // seketika + refresh latar; font hanya berubah lewat deploy yang
    // menaikkan CACHE, jadi salinan basi tidak bertahan melewati rilis.
    const network = fetch(event.request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone()
          caches.open(CACHE).then((cache) => cache.put(event.request, copy))
        }
        return response
      })
      .catch(() => null)
    event.waitUntil(network)
    event.respondWith(
      caches.match(event.request)
        .then((cached) => cached || network.then((response) => response || caches.match(event.request))),
    )
    return
  }

  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request)
      .then((response) => {
        const copy = response.clone()
        caches.open(CACHE).then((cache) => cache.put(event.request, copy))
        return response
      })),
  )
})

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting()
})
