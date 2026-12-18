const CACHE = 'laksha-tuah-v113'
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-v2.svg']
// Editor Craft (mesin utama sejak 2026-12-17): precache penuh saat SW
// terpasang supaya membuka Edit tidak mengunduh apa pun lagi di HP.
// Nama berkas tidak ber-hash, tapi setiap deploy menaikkan CACHE dan
// activate menghapus cache lama — salinan basi tidak bertahan.
const CRAFT = [
  './craft/v1/index.html?embed=1',
  './craft/v1/assets/ag-psd.js',
  './craft/v1/assets/txt2-port.js',
  './craft/v1/assets/bridge.js',
  './craft/v1/assets/fonts/Cinzel-Regular.woff2',
  './craft/v1/assets/fonts/EBGaramond-Regular.woff2',
  './craft/v1/assets/fonts/Montserrat-Bold.woff2',
  './craft/v1/assets/fonts/Poppins-Bold.woff2',
  './craft/v1/assets/fonts/GreatVibes-Regular.woff2',
  './craft/v1/assets/fonts/Baloo2-ExtraBold.woff2',
  './craft/v1/assets/fonts/PlayfairDisplay-Bold.woff2',
  './craft/v1/assets/fonts/Montserrat-SemiBold.woff2',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then(async (cache) => {
        // Precache JS/CSS entry hasil build (daftar dari
        // precache-manifest.json yang ditulis Vite) + shell, supaya
        // kunjungan berikutnya tidak menunggu unduhan bundle. Gagal
        // membaca manifest tidak boleh menggagalkan install — shell
        // saja tetap dipasang, aset ter-cache runtime seperti dulu.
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
        await cache.addAll(SHELL.concat(assets))
        // Editor Craft di-precache terpisah: gagal satu berkas editor
        // tidak boleh menggagalkan install SW aplikasi.
        await Promise.allSettled(CRAFT.map((url) => cache.add(url)))
      })
      // Update OTOMATIS (2026-12-17): prompt "Perbarui" yang tidak
      // diketuk membuat HP terjebak bundle lama berhari-hari (grid foto
      // gagal padahal perbaikan sudah live). Versi baru langsung aktif;
      // halaman memuat ulang sekali lewat controllerchange (main.tsx).
      await self.skipWaiting()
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
    event.respondWith(
      caches.match(event.request, { ignoreSearch: true }).then((cached) => cached || fetch(event.request)
        .then((response) => {
          const copy = response.clone()
          caches.open(CACHE).then((cache) => cache.put(event.request, copy))
          return response
        })),
    )
    return
  }

  if (event.request.mode === 'navigate') {
    // Stale-while-revalidate (percepatan muat 2026-12-11): index.html
    // dari cache tampil seketika (splash inline + bundle precache),
    // salinan segar diambil di latar untuk kunjungan berikutnya.
    // Bundle ber-hash yang dirujuk index lama tetap ada di cache,
    // jadi pasangan index+bundle selalu konsisten.
    const network = fetch(event.request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone()
          caches.open(CACHE).then((cache) => cache.put('./index.html', copy))
        }
        return response
      })
      .catch(() => null)
    event.waitUntil(network)
    event.respondWith(
      caches.match('./index.html')
        .then((cached) => cached || network.then((response) => response || caches.match('./'))),
    )
    return
  }

  // Artwork mesin prototipe (public/templates/proto/*.png): cache-first
  // (percepat muat paket 2). Artwork hanya berubah lewat deploy, dan
  // setiap deploy menaikkan versi CACHE di atas (activate menghapus
  // cache lama) — jadi salinan basi tidak bisa bertahan melewati
  // deploy. Pratinjau Template Designer tidak lagi mengunduh ulang
  // 5,4 MB artwork tiap dibuka.
  if (url.pathname.includes('/templates/proto/')) {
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

  // Master PSD (public/templates/*.psd) TIDAK ber-hash di nama berkas:
  // cache-first membuat master lama terus disajikan walau berkas di situs
  // sudah diganti (redesign 2026-12-05: browser live merender master lama
  // padahal berkas baru sudah live, terbukti dari piksel statis yang
  // identik dengan komposit master lama). Dulu network-first; kini
  // stale-while-revalidate di bawah (aman karena CACHE naik tiap deploy).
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
