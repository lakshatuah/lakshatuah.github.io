/* Bridge Laksha <-> Editor Craft (iframe same-origin).
   Protokol postMessage v1:
     child -> parent : laksha:ready | laksha:loaded | laksha:save |
                       laksha:progress | laksha:result | laksha:done |
                       laksha:close | laksha:error
     parent -> child : laksha:load | laksha:ack | laksha:cancel
   Semua pesan divalidasi origin + source (harus window.parent),
   dan dikirim dengan targetOrigin = location.origin.
   Tanpa ?embed=1 perilaku standalone editor tidak diubah, kecuali
   bridge tetap mendengarkan laksha:load dari parent bila di-iframe. */
(function () {
  'use strict';

  var EMBED = false;
  try {
    EMBED = new URLSearchParams(location.search).get('embed') === '1';
  } catch (_) { EMBED = false; }

  var TOKEN_KEYS = ['nama', 'nomor', 'kategori', 'predikat', 'tema',
    'usia', 'domisili', 'biaya', 'foto'];
  var ACK_TIMEOUT_MS = 120000;

  var state = {
    requestId: null,
    mode: null,
    busy: null, /* 'load' | 'save' | 'generate' */
    gen: null   /* {requestId, cancelled, waiters:{index:{resolve,reject,timer}}} */
  };

  /* ---------- util ---------- */
  function $(id) { return document.getElementById(id); }
  function str(v) { return v == null ? '' : String(v); }
  function errMsg(e) {
    return (e && e.message) ? String(e.message) : String(e || 'Kesalahan tidak diketahui');
  }
  function post(msg, transfer) {
    if (!window.parent || window.parent === window) return;
    try {
      window.parent.postMessage(msg, location.origin, transfer || []);
    } catch (_) {
      /* transfer gagal (mis. buffer sudah detached): kirim tanpa transfer */
      try { window.parent.postMessage(msg, location.origin); } catch (__) {}
    }
  }
  function postError(requestId, e) {
    post({ type: 'laksha:error', requestId: requestId, message: errMsg(e) });
  }
  function toArrayBuffer(bytes) {
    /* buildPsdBytes() mengembalikan Uint8Array; kirim ArrayBuffer persis
       sepanjang isinya supaya aman di-transfer. */
    if (bytes instanceof ArrayBuffer) return bytes;
    if (ArrayBuffer.isView(bytes)) {
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    }
    throw new Error('Hasil PSD tidak berupa byte');
  }
  function waitFonts() {
    if (!document.fonts || !document.fonts.ready) return Promise.resolve();
    var jobs = [document.fonts.ready];
    /* Muat font lokal editor supaya ukur/render teks tidak memakai fallback.
       FONTS adalah global dari script utama editor. */
    try {
      if (typeof FONTS !== 'undefined' && document.fonts.load) {
        FONTS.forEach(function (f) {
          jobs.push(document.fonts.load((f.weight || 400) + ' 32px "' + f.css + '"')
            .catch(function () { return null; }));
        });
      }
    } catch (_) {}
    /* Cap 15 dtk: jaringan font yang menggantung tidak boleh mengunci editor. */
    return Promise.race([
      Promise.all(jobs).then(function () { return null; }),
      new Promise(function (r) { setTimeout(r, 15000); })
    ]);
  }
  function reveal() {
    document.documentElement.classList.remove('laksha-embed-pending');
    if (document.body) document.body.style.visibility = '';
  }

  /* ---------- gaya embed + tombol + overlay ---------- */
  function injectStyle() {
    if ($('lakshaBridgeStyle')) return;
    var st = document.createElement('style');
    st.id = 'lakshaBridgeStyle';
    st.textContent =
      'html.laksha-embed-pending body{visibility:hidden!important}' +
      'html.laksha-embed-pending::after{content:"Memuat editor\\2026";position:fixed;inset:0;' +
      'display:grid;place-items:center;background:#f7f3fe;color:#6d1220;z-index:999;' +
      'font:800 14px "Plus Jakarta Sans",system-ui,sans-serif}' +
      'body.laksha-embed .tab[data-tab="produksi"],' +
      'body.laksha-embed #emptySample,' +
      'body.laksha-embed #openSample{display:none!important}' +
      '#lakshaSaveBtn{height:42px;padding:0 14px;border-radius:11px;flex:0 0 auto;' +
      'background:linear-gradient(135deg,#8a1c34,#6d1220);color:#fff;font-weight:900;' +
      'font-size:13px;border:1.5px solid #c39a3b;box-shadow:0 6px 18px rgba(109,18,32,.4)}' +
      '#lakshaSaveBtn:disabled{opacity:.55;pointer-events:none}' +
      '#lakshaCloseBtn{width:38px;height:42px;border-radius:11px;flex:0 0 auto;' +
      'border:1.5px solid var(--line,#e6e2ef);font-weight:900;font-size:15px;color:var(--ink,#191423)}' +
      '#lakshaGenOverlay{position:fixed;inset:0;z-index:90;display:none;place-items:center;' +
      'background:rgba(25,20,35,.55);padding:24px}' +
      '#lakshaGenOverlay .lkCard{background:#fff;border-radius:20px;padding:24px;' +
      'max-width:340px;width:100%;text-align:center;box-shadow:0 16px 44px rgba(25,20,35,.3)}' +
      '#lakshaGenOverlay h2{margin:0 0 6px;font-size:17px;color:#6d1220}' +
      '#lakshaGenOverlay p{margin:0 0 14px;color:#6f6a7d;font-size:13px;line-height:1.5}' +
      '#lakshaGenBarWrap{height:10px;border-radius:99px;background:#f1ebfd;overflow:hidden;margin-bottom:16px}' +
      '#lakshaGenBar{height:100%;width:0;background:linear-gradient(90deg,#6d1220,#c39a3b);' +
      'border-radius:99px;transition:width .25s}' +
      '#lakshaGenOverlay button{display:block;width:100%;height:46px;border-radius:14px;' +
      'border:1.5px solid var(--line,#e6e2ef);font-weight:800;font-size:14px;color:#6d1220;background:#fff}';
    document.head.appendChild(st);
  }

  function ensureEditButtons() {
    var topbar = $('topbar');
    if (!topbar) return;
    var save = $('lakshaSaveBtn');
    if (!save) {
      save = document.createElement('button');
      save.id = 'lakshaSaveBtn';
      save.type = 'button';
      save.textContent = 'Simpan ke Laksha';
      save.addEventListener('click', onSaveClick);
    }
    var close = $('lakshaCloseBtn');
    if (!close) {
      close = document.createElement('button');
      close.id = 'lakshaCloseBtn';
      close.type = 'button';
      close.textContent = '\u2715';
      close.setAttribute('aria-label', 'Tutup editor');
      close.addEventListener('click', function () {
        post({ type: 'laksha:close', requestId: state.requestId });
      });
    }
    /* Urutan paling kanan: Simpan, lalu ✕. Tombol "Unduh PSD" disembunyikan
       di mode edit supaya topbar muat di HP dan tidak ada dua jalan simpan. */
    topbar.appendChild(save);
    topbar.appendChild(close);
    save.style.display = '';
    close.style.display = '';
    var btnPsd = $('btnPsd');
    if (btnPsd) btnPsd.style.display = 'none';
  }
  function hideEditButtons() {
    var save = $('lakshaSaveBtn'), close = $('lakshaCloseBtn');
    if (save) save.style.display = 'none';
    if (close) close.style.display = 'none';
    var btnPsd = $('btnPsd');
    if (btnPsd) btnPsd.style.display = '';
  }

  function ensureOverlay() {
    var ov = $('lakshaGenOverlay');
    if (ov) return ov;
    ov = document.createElement('div');
    ov.id = 'lakshaGenOverlay';
    ov.innerHTML =
      '<div class="lkCard"><h2 id="lakshaGenTitle">Generate</h2>' +
      '<p id="lakshaGenTxt">Menyiapkan\u2026</p>' +
      '<div id="lakshaGenBarWrap"><div id="lakshaGenBar"></div></div>' +
      '<button type="button" id="lakshaGenCancel">Batalkan</button>' +
      '<button type="button" id="lakshaGenClose" style="display:none">Tutup</button></div>';
    document.body.appendChild(ov);
    $('lakshaGenCancel').addEventListener('click', function () { cancelGenerate(); });
    $('lakshaGenClose').addEventListener('click', function () {
      post({ type: 'laksha:close', requestId: state.requestId });
    });
    return ov;
  }
  function overlayProgress(done, total, title) {
    var ov = ensureOverlay();
    ov.style.display = 'grid';
    $('lakshaGenTitle').textContent = 'Generate';
    $('lakshaGenTxt').textContent = title;
    $('lakshaGenBar').style.width = (total ? Math.round(done / total * 100) : 0) + '%';
    $('lakshaGenCancel').style.display = '';
    $('lakshaGenClose').style.display = 'none';
  }
  function overlayTerminal(title, text, done, total) {
    var ov = ensureOverlay();
    ov.style.display = 'grid';
    $('lakshaGenTitle').textContent = title;
    $('lakshaGenTxt').textContent = text;
    $('lakshaGenBar').style.width = (total ? Math.round(done / total * 100) : 100) + '%';
    $('lakshaGenCancel').style.display = 'none';
    $('lakshaGenClose').style.display = '';
  }

  /* ---------- peserta & token ---------- */
  function normalizeParticipant(raw, idx) {
    raw = raw || {};
    return {
      id: raw.id != null && raw.id !== '' ? String(raw.id) : 'lk-' + (idx + 1),
      nama: str(raw.nama),
      nomor: str(raw.nomor),
      kategori: str(raw.kategori),
      tema: str(raw.tema),
      predikat: str(raw.predikat),
      usia: str(raw.usia),
      domisili: str(raw.domisili),
      biaya: str(raw.biaya),
      fotoDataUrl: (typeof raw.fotoDataUrl === 'string' && raw.fotoDataUrl)
        ? raw.fotoDataUrl : null
    };
  }
  function normalizeParticipants(data) {
    var list = [];
    if (Array.isArray(data.participants)) {
      list = data.participants.map(normalizeParticipant);
    }
    if (data.participant) {
      var one = normalizeParticipant(data.participant, list.length);
      var at = -1;
      for (var i = 0; i < list.length; i++) if (list[i].id === one.id) at = i;
      if (at >= 0) list[at] = one; else list.push(one);
    }
    return list;
  }
  function applyTokenMap(tokenMap) {
    if (!tokenMap || typeof tokenMap !== 'object') return;
    TOKEN_KEYS.forEach(function (key) {
      if (!(key in tokenMap)) return; /* kunci absen: biarkan auto-mapping */
      var v = tokenMap[key];
      var name = typeof v === 'string' ? v
        : (v && typeof v.name === 'string' ? v.name : null);
      if (!name) { delete prod.tokens[key]; return; } /* null = sengaja lepas */
      var found = null;
      walkEls(doc.roots, function (e) {
        if (!found && e.name === name) found = e; /* nama layer persis, yang pertama */
      });
      if (found) prod.tokens[key] = found.id;
      else delete prod.tokens[key];
    });
    if (typeof captureBaselines === 'function') captureBaselines();
  }
  function currentTokens() {
    var out = {};
    TOKEN_KEYS.forEach(function (key) {
      var e = (typeof prod !== 'undefined' && prod.tokens[key] && typeof findEl === 'function')
        ? findEl(prod.tokens[key]) : null;
      out[key] = e ? e.name : null;
    });
    return out;
  }

  /* ---------- simpan (mode edit) ---------- */
  function onSaveClick() {
    if (state.busy || typeof doc === 'undefined' || !doc) return;
    var requestId = state.requestId;
    var btn = $('lakshaSaveBtn');
    state.busy = 'save';
    if (btn) { btn.disabled = true; btn.textContent = 'Menyimpan\u2026'; }
    (async function () {
      try {
        /* Akhiri edit teks inline yang masih terbuka, lalu simpan APA ADANYA
           yang terlihat. Sengaja TIDAK restoreBaseline(): hasil edit peserta
           tidak boleh ditimpa nilai master. */
        try {
          if (typeof inlineState !== 'undefined' && inlineState &&
              typeof endInlineEdit === 'function') endInlineEdit(true);
        } catch (_) {}
        await waitFonts();
        var pngBlob = await canvasPngBlob();
        if (!pngBlob) throw new Error('Gagal membuat PNG');
        var psdBytes = toArrayBuffer(buildPsdBytes());
        post({ type: 'laksha:save', requestId: requestId,
               pngBlob: pngBlob, psdBytes: psdBytes }, [psdBytes]);
        if (btn) {
          btn.textContent = 'Tersimpan \u2713';
          setTimeout(function () {
            if (btn.textContent === 'Tersimpan \u2713') btn.textContent = 'Simpan ke Laksha';
          }, 1600);
        }
      } catch (e) {
        if (btn) btn.textContent = 'Simpan ke Laksha';
        if (typeof toast === 'function') toast('Gagal menyimpan: ' + errMsg(e));
        postError(requestId, e);
      } finally {
        state.busy = null;
        if (btn) btn.disabled = false;
      }
    })();
  }

  /* ---------- generate (mode generate) ---------- */
  function waitAck(gen, index) {
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () {
        delete gen.waiters[index];
        reject(new Error('Ack parent timeout untuk hasil ke-' + (index + 1) +
          ' (' + Math.round(ACK_TIMEOUT_MS / 1000) + ' dtk)'));
      }, ACK_TIMEOUT_MS);
      gen.waiters[index] = {
        resolve: function (v) { clearTimeout(timer); resolve(v); },
        reject: reject,
        timer: timer
      };
    });
  }
  function cancelGenerate() {
    var gen = state.gen;
    if (!gen) return;
    gen.cancelled = true;
    Object.keys(gen.waiters).forEach(function (k) {
      var w = gen.waiters[k];
      delete gen.waiters[k];
      w.resolve('cancelled'); /* bangunkan loop yang menunggu ack */
    });
  }
  async function runGenerate(requestId, participants) {
    var gen = { requestId: requestId, cancelled: false, waiters: {} };
    state.gen = gen;
    state.busy = 'generate';
    var total = participants.length;
    var completed = 0;
    try {
      for (var i = 0; i < total; i++) {
        if (gen.cancelled) break;
        var p = participants[i];
        var title = 'Membuat ' + (i + 1) + ' dari ' + total + ': ' +
          (p.nama || 'Peserta ' + (i + 1)) + '\u2026';
        overlayProgress(i, total, title);
        post({ type: 'laksha:progress', requestId: requestId,
               done: i, total: total, title: title });
        await applyParticipant(p);
        if (gen.cancelled) break;
        if (typeof nextFrame === 'function') await nextFrame();
        var pngBlob = await canvasPngBlob();
        if (!pngBlob) throw new Error('Gagal membuat PNG peserta ke-' + (i + 1));
        var psdBytes = toArrayBuffer(buildPsdBytes());
        var ackPromise = waitAck(gen, i); /* daftar sebelum kirim: tanpa race */
        post({ type: 'laksha:result', requestId: requestId, index: i,
               pngBlob: pngBlob, psdBytes: psdBytes }, [psdBytes]);
        completed++;
        var ack = await ackPromise; /* backpressure: tunggu parent */
        if (ack === 'cancelled' || gen.cancelled) break;
        var doneTitle = 'Selesai ' + (i + 1) + ' dari ' + total + ': ' +
          (p.nama || 'Peserta ' + (i + 1));
        overlayProgress(i + 1, total, doneTitle);
        post({ type: 'laksha:progress', requestId: requestId,
               done: i + 1, total: total, title: doneTitle });
      }
      if (gen.cancelled) {
        overlayTerminal('Generate dibatalkan',
          completed + ' dari ' + total + ' peserta selesai.', completed, total);
        post({ type: 'laksha:done', requestId: requestId,
               count: completed, cancelled: true });
      } else {
        overlayTerminal('Selesai', total + ' peserta selesai dibuat.', total, total);
        post({ type: 'laksha:done', requestId: requestId, count: completed });
      }
    } catch (e) {
      overlayTerminal('Generate gagal', errMsg(e), completed, total);
      postError(requestId, e);
    } finally {
      if (state.gen === gen) state.gen = null;
      if (state.busy === 'generate') state.busy = null;
    }
  }

  /* ---------- load ---------- */
  async function handleLoad(data) {
    var requestId = data.requestId;
    if (state.busy) {
      postError(requestId, new Error('Editor sedang sibuk (' + state.busy + ')'));
      return;
    }
    if (typeof loadPsdBuffer !== 'function' || typeof prod === 'undefined') {
      postError(requestId, new Error('Editor belum siap'));
      reveal();
      return;
    }
    var mode = data.mode === 'generate' ? 'generate' : 'edit';
    state.busy = 'load';
    state.requestId = requestId;
    state.mode = mode;
    var loading = $('loading');
    if (loading) loading.style.display = 'grid';
    try {
      var psdBytes = data.psdBytes;
      if (ArrayBuffer.isView(psdBytes)) psdBytes = toArrayBuffer(psdBytes);
      if (!(psdBytes instanceof ArrayBuffer) || !psdBytes.byteLength) {
        throw new Error('psdBytes kosong / bukan ArrayBuffer');
      }
      await waitFonts();
      loadPsdBuffer(psdBytes, str(data.psdName) || 'desain.psd');
      /* loadPsdBuffer -> prodOnDocLoad: auto-mapping token + baseline.
         tokenMap eksplisit parent menimpa hasil auto, lalu baseline diambil
         ulang dari nilai master untuk layer yang dipetakan. */
      if (data.tokenMap) applyTokenMap(data.tokenMap);
      var participants = normalizeParticipants(data);
      prod.participants = participants; /* ganti peserta dummy */
      prod.activeId = null;
      if (mode === 'edit') ensureEditButtons(); else hideEditButtons();
      if (data.participant) {
        var one = normalizeParticipant(data.participant, 0);
        await previewParticipant(one.id);
      }
      if (loading) loading.style.display = 'none';
      reveal();
      post({ type: 'laksha:loaded', requestId: requestId,
             info: { name: doc.name, w: doc.w, h: doc.h },
             tokens: currentTokens() });
      if (mode === 'generate') {
        state.busy = null; /* runGenerate mengambil alih status busy */
        runGenerate(requestId, participants);
      } else {
        state.busy = null;
      }
    } catch (e) {
      if (loading) loading.style.display = 'none';
      reveal(); /* jangan tinggalkan iframe kosong saat gagal */
      postError(requestId, e);
      if (state.busy === 'load') state.busy = null;
    }
  }

  /* ---------- inisialisasi embed ---------- */
  injectStyle();
  if (EMBED) {
    document.documentElement.classList.add('laksha-embed-pending');
    if (document.body) document.body.classList.add('laksha-embed');
    /* Peserta dummy tidak boleh tampil / ikut ter-generate di mode embed. */
    try {
      if (typeof prod !== 'undefined') {
        prod.participants = [];
        prod.activeId = null;
      }
    } catch (_) {}
    /* File contoh tidak ikut disalin ke repo: tombolnya disembunyikan via CSS
       (#emptySample, #openSample) dan loadSample dibuat tidak fatal. */
    try {
      var emptySample = $('emptySample');
      if (emptySample) emptySample.disabled = true;
      window.loadSample = function () {
        if (typeof toast === 'function') toast('Contoh tidak tersedia di mode embed');
        return Promise.resolve(false);
      };
    } catch (_) {}
  }

  window.addEventListener('message', function (ev) {
    if (ev.origin !== location.origin) return;
    if (!window.parent || window.parent === window || ev.source !== window.parent) return;
    var data = ev.data;
    if (!data || typeof data.type !== 'string') return;
    if (data.type === 'laksha:load') {
      handleLoad(data);
    } else if (data.type === 'laksha:ack') {
      var gen = state.gen;
      if (!gen || data.requestId !== gen.requestId) return;
      var w = gen.waiters[data.index];
      if (w) { delete gen.waiters[data.index]; w.resolve('ack'); }
    } else if (data.type === 'laksha:cancel') {
      if (data.requestId != null && state.gen &&
          data.requestId !== state.gen.requestId) return;
      cancelGenerate();
    }
  });

  post({ type: 'laksha:ready', version: 1 });
})();
