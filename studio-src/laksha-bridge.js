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
//
// Tombol "Ganti Foto" (sesi aset peserta): Replace bawaan editor
// mengubah tinggi layer mengikuti aspek foto baru dan sudut melengkung
// hilang, jadi foto keluar dari frame. Tombol ini mengganti isi layer
// token `foto` dengan foto baru yang sudah di-crop-fill persis kotak
// frame yang sama (posisi/ukuran/sudut/urutan layer tidak berubah),
// dengan geser (drag) + zoom sebelum dipakai.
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
    ['connectAI', 'createDesign', 'export', 'commands', 'studioTools'].forEach(function (id) {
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

  function fotoLayerOf(docObj) {
    var scenes = (docObj && docObj.scenes) || {};
    var keys = Object.keys(scenes);
    for (var i = 0; i < keys.length; i++) {
      var layers = scenes[keys[i]] && scenes[keys[i]].layers;
      if (!Array.isArray(layers)) continue;
      for (var j = 0; j < layers.length; j++) {
        if (layers[j].id === 'foto') return { scene: scenes[keys[i]], layer: layers[j] };
      }
    }
    return null;
  }

  // Gambar foto crop-fill ke kanvas seukuran kotak frame, sudut
  // melengkung sama dengan renderer webapp (radius 8,6% sisi terpendek).
  // zoom >= 1; ox/oy = geseran pusat crop dalam fraksi kotak (-0,5..0,5),
  // dijepit supaya foto selalu menutupi seluruh kotak.
  function bakeFoto(canvas, img, layer, zoom, ox, oy) {
    var w = Math.max(2, Math.round(layer.w));
    var h = Math.max(2, Math.round(layer.h));
    canvas.width = w;
    canvas.height = h;
    var ctx = canvas.getContext('2d');
    var scale = Math.max(w / img.naturalWidth, h / img.naturalHeight) * zoom;
    var dw = img.naturalWidth * scale;
    var dh = img.naturalHeight * scale;
    var maxOx = Math.max(0, (dw - w) / 2 / w);
    var maxOy = Math.max(0, (dh - h) / 2 / h);
    ox = Math.max(-maxOx, Math.min(maxOx, ox));
    oy = Math.max(-maxOy, Math.min(maxOy, oy));
    var r = Math.min(w, h) * 0.086;
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.arcTo(w, 0, w, h, r);
    ctx.arcTo(w, h, 0, h, r);
    ctx.arcTo(0, h, 0, 0, r);
    ctx.arcTo(0, 0, w, 0, r);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(img, (w - dw) / 2 + ox * w, (h - dh) / 2 + oy * h, dw, dh);
    return { ox: ox, oy: oy };
  }

  function openGantiFoto(img, layer) {
    var zoom = 1, ox = 0, oy = 0;
    var wrap = document.createElement('div');
    wrap.id = 'lakshaGantiFoto';
    wrap.style.cssText =
      'position:fixed;inset:0;z-index:9999;background:rgba(38,16,24,.72);' +
      'display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box';
    var card = document.createElement('div');
    card.style.cssText =
      'background:#fffdf8;color:#3a2430;border-radius:16px;padding:16px;' +
      'width:min(94vw,440px);box-sizing:border-box;font-family:system-ui,sans-serif;' +
      'box-shadow:0 18px 50px rgba(0,0,0,.35)';
    var title = document.createElement('div');
    title.textContent = 'Ganti Foto — tetap di dalam frame';
    title.style.cssText = 'font:700 16px system-ui,sans-serif;margin-bottom:4px';
    var hint = document.createElement('div');
    hint.textContent = 'Seret foto untuk menggeser, geser Zoom untuk memperbesar. Kotak frame tidak berubah.';
    hint.style.cssText = 'font:400 12.5px/1.45 system-ui,sans-serif;opacity:.75;margin-bottom:10px';
    var canvas = document.createElement('canvas');
    canvas.style.cssText =
      'width:100%;display:block;border-radius:10px;background:#f3e7ea;' +
      'touch-action:none;cursor:grab';
    var zoomRow = document.createElement('label');
    zoomRow.style.cssText =
      'display:flex;align-items:center;gap:10px;margin:12px 0 4px;' +
      'font:600 13px system-ui,sans-serif';
    zoomRow.textContent = 'Zoom';
    var range = document.createElement('input');
    range.type = 'range';
    range.min = '1'; range.max = '3'; range.step = '0.01'; range.value = '1';
    range.style.cssText = 'flex:1;accent-color:#7c1d3e';
    zoomRow.appendChild(range);
    var btnRow = document.createElement('div');
    btnRow.style.cssText = 'display:flex;gap:10px;margin-top:12px';
    var batal = document.createElement('button');
    batal.type = 'button';
    batal.textContent = 'Batal';
    batal.style.cssText =
      'flex:1;padding:12px;border-radius:10px;border:1.5px solid #d8c3cb;' +
      'background:#fff;color:#5e142e;font:700 14px system-ui,sans-serif;cursor:pointer';
    var pakai = document.createElement('button');
    pakai.type = 'button';
    pakai.textContent = 'Pakai Foto Ini';
    pakai.style.cssText =
      'flex:1.4;padding:12px;border-radius:10px;border:0;background:#5e142e;' +
      'color:#fffdf8;font:700 14px system-ui,sans-serif;cursor:pointer';
    btnRow.appendChild(batal);
    btnRow.appendChild(pakai);

    function redraw() {
      var used = bakeFoto(canvas, img, layer, zoom, ox, oy);
      ox = used.ox; oy = used.oy;
    }
    range.oninput = function () { zoom = parseFloat(range.value) || 1; redraw(); };
    var drag = null;
    canvas.addEventListener('pointerdown', function (e) {
      drag = { x: e.clientX, y: e.clientY, ox: ox, oy: oy };
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'grabbing';
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var rect = canvas.getBoundingClientRect();
      ox = drag.ox + (e.clientX - drag.x) / rect.width;
      oy = drag.oy + (e.clientY - drag.y) / rect.height;
      redraw();
    });
    function endDrag() { drag = null; canvas.style.cursor = 'grab'; }
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);

    batal.onclick = function () { wrap.remove(); };
    pakai.onclick = function () {
      try {
        var out = document.createElement('canvas');
        bakeFoto(out, img, layer, zoom, ox, oy);
        var docObj = JSON.parse(serializeProject());
        var found = fotoLayerOf(docObj);
        if (!found) throw new Error('layer foto tidak ditemukan di desain ini');
        found.layer.kind = 'image';
        found.layer.text = out.toDataURL('image/png');
        found.layer.hidden = false;
        found.scene.layers.forEach(function (l) {
          if (l.id === 'foto-label') l.hidden = true;
        });
        loadProject(docObj);
        wrap.remove();
        if (typeof toast === 'function') {
          toast('Foto diganti dan tetap di dalam frame. Ketuk Simpan ke Laksha untuk menyimpan.');
        }
      } catch (e) {
        if (typeof toast === 'function') toast('Gagal mengganti foto: ' + e.message);
      }
    };

    card.appendChild(title);
    card.appendChild(hint);
    card.appendChild(canvas);
    card.appendChild(zoomRow);
    card.appendChild(btnRow);
    wrap.appendChild(card);
    document.body.appendChild(wrap);
    redraw();
  }

  function installPhotoButton() {
    if (payload.kind === 'master') return;
    var header = document.querySelector('header');
    var exp = document.getElementById('export');
    if (!header || !exp || document.getElementById('lakshaGantiFotoBtn')) return;
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.style.display = 'none';
    input.onchange = function () {
      var file = input.files && input.files[0];
      input.value = '';
      if (!file) return;
      var found = null;
      try { found = fotoLayerOf(JSON.parse(serializeProject())); } catch (e) { found = null; }
      if (!found) {
        if (typeof toast === 'function') toast('Layer foto tidak ditemukan — desain ini tidak punya kotak foto peserta.');
        return;
      }
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { openGantiFoto(img, found.layer); };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        if (typeof toast === 'function') toast('Foto itu tidak bisa dibuka. Coba foto JPG/PNG lain.');
      };
      img.src = url;
    };
    document.body.appendChild(input);
    var b = document.createElement('button');
    b.id = 'lakshaGantiFotoBtn';
    b.type = 'button';
    b.textContent = 'Ganti Foto';
    b.title = 'Ganti foto peserta, tetap di dalam kotak frame';
    b.style.cssText =
      'background:#fffdf8;color:#5e142e;font:700 12px system-ui,sans-serif;' +
      'border:1.5px solid #7c1d3e;border-radius:10px;padding:8px 9px;flex:none;cursor:pointer';
    b.onclick = function () { input.click(); };
    var save = document.getElementById('lakshaSave');
    header.insertBefore(b, save || exp);
  }

  function boot() {
    headerLink();
    if (!lakshaMode) return;
    installSaveButton();
    installPhotoButton();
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
