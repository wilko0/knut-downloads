// Knut – Release-Website: holt die neueste Version von der öffentlichen Download-Seite
// und setzt die direkten Download-Links. Ohne Antwort von GitHub bleiben die Links auf
// der Release-Seite, dort liegen dieselben Dateien.
(function () {
  'use strict';

  var REPO = 'wilko0/knut-downloads';
  var API = 'https://api.github.com/repos/' + REPO + '/releases/latest';
  var CACHE_KEY = 'knut-latest-release';
  var CACHE_MS = 30 * 60 * 1000;

  var patterns = {
    apk: /\.apk$/i,
    setup: /^Knut-Setup-.*\.exe$/i,
    zip: /-Windows\.zip$/i
  };

  function mb(bytes) {
    return (bytes / 1048576).toLocaleString('de-DE', { maximumFractionDigits: 0 }) + ' MB';
  }

  function dateDe(iso) {
    return new Date(iso).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  function readCache() {
    try {
      var raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var c = JSON.parse(raw);
      return Date.now() - c.t < CACHE_MS ? c.data : null;
    } catch (e) { return null; }
  }

  function writeCache(data) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), data: data })); } catch (e) { /* egal */ }
  }

  function apply(rel) {
    var version = (rel.tag_name || '').replace(/^v/, '');
    var found = {};
    (rel.assets || []).forEach(function (a) {
      Object.keys(patterns).forEach(function (k) {
        if (patterns[k].test(a.name)) found[k] = a;
      });
    });

    document.querySelectorAll('[data-asset]').forEach(function (el) {
      var a = found[el.getAttribute('data-asset')];
      if (a) {
        el.href = a.browser_download_url;
        el.setAttribute('download', '');
      }
    });

    var info = {
      apk: 'ab Android 10',
      setup: 'Windows 10 und 11, 64 Bit',
      zip: 'ZIP zum Entpacken'
    };
    document.querySelectorAll('[data-info]').forEach(function (el) {
      var k = el.getAttribute('data-info');
      if (found[k]) el.textContent = info[k] + ' · ' + mb(found[k].size);
    });

    var v = document.getElementById('rel-version');
    var d = document.getElementById('rel-date');
    var h = document.getElementById('hero-meta');
    if (v) v.textContent = 'Version ' + version;
    if (d && rel.published_at) d.textContent = 'veröffentlicht am ' + dateDe(rel.published_at);
    if (h) h.textContent = 'Version ' + version + (rel.published_at ? ' vom ' + dateDe(rel.published_at) : '') + ' · kostenlos · ohne Konto';

    var badge = document.querySelector('.cl-version[data-version="' + version + '"] .cl-badge');
    if (badge) badge.hidden = false;
  }

  function fallback() {
    var v = document.getElementById('rel-version');
    var h = document.getElementById('hero-meta');
    if (v) v.textContent = 'Neueste Version';
    if (h) h.textContent = 'Kostenlos · ohne Konto · Android und Windows';
  }

  var cached = readCache();
  if (cached) {
    apply(cached);
  } else if (window.fetch) {
    fetch(API, { headers: { Accept: 'application/vnd.github+json' } })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (rel) {
        var slim = {
          tag_name: rel.tag_name,
          published_at: rel.published_at,
          assets: (rel.assets || []).map(function (a) {
            return { name: a.name, size: a.size, browser_download_url: a.browser_download_url };
          })
        };
        writeCache(slim);
        apply(slim);
      })
      .catch(fallback);
  } else {
    fallback();
  }

  // Anonyme Ereignisse für die Statistik (nur wenn GoatCounter eingebunden ist)
  function track(path, title) {
    try {
      if (window.goatcounter && window.goatcounter.count) {
        window.goatcounter.count({ path: path, title: title, event: true });
      }
    } catch (e) { /* egal */ }
  }
  document.querySelectorAll('[data-asset]').forEach(function (el) {
    el.addEventListener('click', function () {
      var k = el.getAttribute('data-asset');
      track('download-' + k, { apk: 'Download Android', setup: 'Download Windows-Setup', zip: 'Download Windows-ZIP' }[k] || k);
    });
  });
  var video = document.querySelector('#video video');
  if (video) {
    var started = false;
    video.addEventListener('play', function () {
      if (!started) { started = true; track('video-start', 'Video gestartet'); }
    });
  }

  // Bilder der Anleitung vergrößern
  var box = document.getElementById('lightbox');
  if (box) {
    var img = box.querySelector('img');
    var close = function () { box.hidden = true; img.removeAttribute('src'); };
    document.querySelectorAll('.guide-shot').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var src = btn.querySelector('img');
        img.src = src.src;
        img.alt = src.alt;
        box.hidden = false;
        box.querySelector('.lightbox-close').focus();
      });
    });
    box.addEventListener('click', close);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !box.hidden) close(); });
  }
})();
