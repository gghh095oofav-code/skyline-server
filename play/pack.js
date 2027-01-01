/* ================= Skyline Spike asset pack loader =================
   The APK ships only code. Characters, the sky environment and other
   heavy assets live in an asset pack on the web server, downloaded once
   on first launch with a progress bar, then cached on the phone.        */
(function () {
  var BASE = window.SKY_PACK_BASE_OVERRIDE || 'https://gghh095oofav-code.github.io/skyline-server/assets/pack/';
  var VERSION = 'v14-1';
  var DB_NAME = 'skyline-pack', STORE = 'files';

  window.SKY_PACK_BASE = BASE;
  window.CHARS = window.CHARS || [];
  window.CHAR_LIST = window.CHAR_LIST || [];
  window.SKY_PACK = { base: BASE, version: VERSION, chars: [], sky: null, cached: false };

  /* ---------------------------------------------------------------- UI */
  var ui = null;
  function bootUI() {
    var d = document.createElement('div');
    d.id = 'pk';
    d.style.cssText = 'position:fixed;inset:0;z-index:60;display:flex;flex-direction:column;align-items:center;justify-content:center;' +
      'gap:14px;background:radial-gradient(ellipse at 50% 40%,#122236,#070c14 75%);color:#eaf2ff;' +
      "font:600 14px/1.4 system-ui,-apple-system,'Segoe UI',sans-serif;text-align:center;padding:24px";
    d.innerHTML = '<div style="font:800 22px/1.1 \'Barlow Condensed\',system-ui,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#ffd24a">Skyline Spike</div>' +
      '<div id="pkt" style="opacity:.82;font-size:13px">Downloading assets</div>' +
      '<div style="width:min(300px,72vw);height:8px;border-radius:99px;background:#ffffff1f;overflow:hidden">' +
      '<div id="pkb" style="height:100%;width:0%;border-radius:99px;background:linear-gradient(90deg,#19b8a8,#ffd24a);transition:width .18s"></div></div>' +
      '<div id="pkm" style="opacity:.55;font-size:11.5px">one time only · stays on your phone</div>' +
      '<div id="pks" style="margin-top:10px;opacity:.85;font-size:12.5px;display:none">Tap to play with built-in players</div>';
    document.body.appendChild(d);
    ui = { root: d, bar: d.querySelector('#pkb'), text: d.querySelector('#pkt'), msg: d.querySelector('#pkm'), skip: d.querySelector('#pks') };
    return ui;
  }
  function setProgress(p, label) {
    if (!ui) return;
    ui.bar.style.width = Math.max(0, Math.min(100, p * 100)).toFixed(1) + '%';
    if (label) ui.text.textContent = label;
  }
  function closeUI() { if (ui && ui.root && ui.root.parentNode) ui.root.parentNode.removeChild(ui.root); ui = null; }

  /* ------------------------------------------------------------ storage */
  var dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      var r;
      try { r = indexedDB.open(DB_NAME, 1); } catch (e) { return rej(e); }
      r.onupgradeneeded = function () { r.result.createObjectStore(STORE); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
      r.onblocked = function () { rej(new Error('idb blocked')); };
    });
    return dbp;
  }
  function idbGet(k) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction(STORE, 'readonly').objectStore(STORE).get(k);
        t.onsuccess = function () { res(t.result || null); };
        t.onerror = function () { rej(t.error); };
      });
    });
  }
  function idbPut(k, v) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var tx = d.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(v, k);
        tx.oncomplete = function () { res(true); };
        tx.onerror = function () { rej(tx.error); };
      });
    });
  }
  var memCache = {};
  var cacheKind = 'memory';
  function getCached(k) {
    if (memCache[k]) return Promise.resolve(memCache[k]);
    return idbGet(k).then(function (v) {
      if (v) { memCache[k] = v; cacheKind = 'indexeddb'; }
      return v;
    }, function () { return null; });
  }
  function putCached(k, v) {
    memCache[k] = v;
    return idbPut(k, v).then(function () { cacheKind = 'indexeddb'; }, function () { /* memory only */ });
  }

  /* ------------------------------------------------------------- fetch */
  function fetchBuf(url, onProgress) {
    return new Promise(function (res, rej) {
      var x = new XMLHttpRequest();
      x.open('GET', url, true);
      x.responseType = 'arraybuffer';
      x.onprogress = function (e) { if (onProgress) onProgress(e.loaded, e.total); };
      x.onload = function () {
        if (x.status >= 200 && x.status < 300) res(x.response);
        else rej(new Error('HTTP ' + x.status + ' ' + url));
      };
      x.onerror = function () { rej(new Error('network ' + url)); };
      x.ontimeout = function () { rej(new Error('timeout ' + url)); };
      x.send();
    });
  }
  function getFile(path, bytes, onProgress) {
    var key = VERSION + '/' + path;
    return getCached(key).then(function (hit) {
      if (hit) { if (onProgress) onProgress(bytes, bytes); return hit; }
      return fetchBuf(BASE + path, onProgress).then(function (buf) {
        putCached(key, buf);
        return buf;
      });
    });
  }
  function text(buf) {
    if (typeof buf === 'string') return buf;
    return new TextDecoder('utf-8').decode(new Uint8Array(buf));
  }

  /* -------------------------------------------------------------- main */
  function manifest() {
    return fetchBuf(BASE + 'manifest.json?v=' + VERSION).then(function (b) {
      var m = JSON.parse(text(b));
      putCached(VERSION + '/manifest.json', b);
      return m;
    }).catch(function (e) {
      return getCached(VERSION + '/manifest.json').then(function (b) {
        if (!b) throw e;
        return JSON.parse(text(b));
      });
    });
  }

  var done = 0, total = 1;

  async function load() {
    bootUI();
    setProgress(0.01, 'Checking assets');
    var fails = 0;
    try {
      var man = await manifest();
      var files = man.files || [];
      total = files.reduce(function (a, f) { return a + (f.b || 0); }, 0) || 1;
      window.CHAR_LIST = man.chars || [];
      window.SKY_PACK.manifest = man;
      for (var i = 0; i < files.length; i++) {
        var f = files[i], size = f.b || 0;
        try {
          var buf = await getFile(f.p, size, function (l) {
            setProgress(Math.min(0.999, (done + l) / total), 'Downloading assets · ' + Math.round(Math.min(1, (done + l) / total) * 100) + '%');
          });
          if (/b[0-9]+\.txt$/.test(f.p) || /c[0-9]+\.txt$/.test(f.p)) {
            /* one bundle file can carry several characters, one base64 per line */
            var txt = text(buf), slots = (window.CHAR_LIST || []).filter(function (c) { return c.f === f.p; });
            if (slots.length) {
              var parts = txt.split('\n');
              slots.sort(function (a, b) { return a.k - b.k; });
              slots.forEach(function (c, i) { if (parts[i]) window.CHARS[c.k] = parts[i]; });
            } else {
              window.CHARS[+f.p.match(/[0-9]+/)[0]] = txt;
            }
          } else if (f.p === 'sky.jpg') {
            window.SKY_PACK.skyBlob = new Blob([buf], { type: 'image/jpeg' });
          }
        } catch (e) { fails++; console.warn('pack: ' + f.p + ' ' + e.message); }
        done += size;
        setProgress(Math.min(0.999, done / total));
      }
      if (window.SKY_PACK.skyBlob) window.SKY_PACK.skyURL = URL.createObjectURL(window.SKY_PACK.skyBlob);
      window.SKY_PACK.chars = window.CHARS.filter(Boolean).length;
      window.SKY_PACK.cached = cacheKind === 'indexeddb';
      setProgress(1, 'Ready');
      setTimeout(closeUI, 300);
      return { loaded: window.SKY_PACK.chars, fails: fails };
    } catch (e) {
      console.warn('pack failed: ' + e.message);
      setTimeout(closeUI, 200);
      return { loaded: 0, fails: 1 };
    }
  }

  window.packReady = load();
  /* never leave the player stuck on the boot screen */
  setTimeout(function () { if (ui && ui.root) { setProgress(1, 'Starting'); setTimeout(closeUI, 200); } }, 70000);
})();
