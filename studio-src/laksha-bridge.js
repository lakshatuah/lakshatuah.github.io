// Jembatan Laksha Tuah <-> Studio Lukis (tambahan Laksha di atas editor
// Lukis AGPL-3.0; berkas ini ikut di lukis-source.zip).
//
// Webapp Laksha menaruh proyek .lukis yang sudah terisi (data + foto
// peserta, atau master tersimpan) di localStorage kunci OPEN_KEY lalu
// membuka /studio/?laksha=1. Skrip ini menunggu editor selesai boot,
// memuat proyek itu langsung ke kanvas (tanpa unduh file + Open manual),
// dan memasang tombol "Simpan ke Laksha" di header: hasil edit ditulis
// ke RESULT_KEY lalu kembali ke webapp, yang menggantikan aset/master.
// Tautan kode sumber AGPL juga dipasang di header (bukan pil melayang
// di atas toolbar bawah seperti sebelumnya).
(function () {
  var OPEN_KEY = 'laksha.studio.open.v1';
  var RESULT_KEY = 'laksha.studio.result.v1';

  function headerLink() {
    var header = document.querySelector('header');
    var exp = document.getElementById('export');
    if (!header || !exp || document.getElementById('lakshaSource')) return;
    var a = document.createElement('a');
    a.id = 'lakshaSource';
    a.href = './lukis-source.zip';
    a.setAttribute('download', '');
    a.textContent = 'Kode sumber AGPL-3.0';
    a.title = 'Unduh kode sumber Studio Lukis (AGPL-3.0)';
    a.style.cssText =
      'font:600 10px/1.15 system-ui,sans-serif;color:inherit;opacity:.72;' +
      'text-decoration:underline;text-underline-offset:2px;max-width:58px;' +
      'text-align:center;flex:none;padding:2px 0';
    // Ruang header HP sempit: tombol Connect AI disembunyikan supaya
    // tautan sumber muat di header tanpa mendorong Export keluar layar.
    var connect = document.getElementById('connectAI');
    if (connect) connect.style.display = 'none';
    header.insertBefore(a, exp);
  }

  var payload = null;
  try {
    var raw = localStorage.getItem(OPEN_KEY);
    if (raw) payload = JSON.parse(raw);
  } catch (e) { payload = null; }
  var lakshaMode = !!payload && typeof payload.text === 'string';

  function installSaveButton() {
    var header = document.querySelector('header');
    var exp = document.getElementById('export');
    if (!header || !exp || document.getElementById('lakshaSave')) return;
    // Ruang header HP sempit: sembunyikan tombol yang tidak relevan
    // selama sesi Laksha supaya tombol simpan muat tanpa menimpa UI.
    // Export disembunyikan selama sesi Laksha: Simpan ke Laksha adalah
    // jalan keluarnya, dan header HP tidak muat tiga tombol besar.
    ['connectAI', 'createDesign', 'export'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.style.display = 'none';
    });
    var b = document.createElement('button');
    b.id = 'lakshaSave';
    b.type = 'button';
    b.textContent = 'Simpan ke Laksha';
    b.title = 'Simpan hasil edit ini kembali ke Laksha Tuah';
    b.style.cssText =
      'background:#5e142e;color:#fffdf8;font:700 12px system-ui,sans-serif;' +
      'border:0;border-radius:10px;padding:9px 10px;flex:none;cursor:pointer';
    b.onclick = function () {
      try {
        var text = serializeProject();
        localStorage.setItem(RESULT_KEY, JSON.stringify({
          kind: payload.kind || 'asset',
          designId: payload.designId || '',
          title: payload.title || '',
          text: text,
          at: new Date().toISOString(),
        }));
        localStorage.removeItem(OPEN_KEY);
      } catch (e) {
        if (typeof toast === 'function') toast('Gagal menyimpan ke Laksha: ' + e.message);
        return;
      }
      location.href = payload.returnUrl || '/';
    };
    header.insertBefore(b, exp);
  }

  function boot() {
    headerLink();
    if (!lakshaMode) return;
    installSaveButton();
    var tries = 0;
    var timer = setInterval(function () {
      tries += 1;
      var booted = !document.getElementById('boot') && typeof loadProject === 'function';
      if (!booted) {
        if (tries > 200) clearInterval(timer);
        return;
      }
      clearInterval(timer);
      try {
        loadProject(JSON.parse(payload.text));
        if (typeof toast === 'function') {
          toast(payload.kind === 'master'
            ? 'Master Frame Peserta terbuka. Edit, lalu ketuk Simpan ke Laksha.'
            : 'Frame peserta terbuka sudah terisi. Edit, lalu ketuk Simpan ke Laksha.');
        }
      } catch (e) {
        if (typeof toast === 'function') toast('Proyek dari Laksha gagal dibuka: ' + e.message);
      }
    }, 100);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
