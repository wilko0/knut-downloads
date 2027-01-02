// Knut – Statistikseite. Liest statistik.json (täglich vom Workflow „Statistik“ geschrieben)
// und rechnet alles für den gewählten Zeitraum aus.
(function () {
  'use strict';

  var params = new URLSearchParams(location.search);
  var DATA_URL = params.get('daten') ||
    'https://raw.githubusercontent.com/wilko0/knut-downloads/statistik/statistik.json';

  var DAY = 86400000;
  var data = null;
  var range = { from: null, to: null, key: '30' };

  var $ = function (id) { return document.getElementById(id); };
  var nf = new Intl.NumberFormat('de-DE');
  var pf = new Intl.NumberFormat('de-DE', { style: 'percent', maximumFractionDigits: 1 });

  function iso(d) { return d.toISOString().slice(0, 10); }
  function parse(s) { return new Date(s + 'T00:00:00Z'); }
  function addDays(s, n) { return iso(new Date(parse(s).getTime() + n * DAY)); }
  function dateDe(s, opts) {
    return parse(s).toLocaleDateString('de-DE', Object.assign({ timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }, opts || {}));
  }
  function today() { return iso(new Date()); }
  function platform(name) {
    if (/\.apk$/i.test(name)) return 'apk';
    if (/Setup.*\.exe$/i.test(name)) return 'setup';
    if (/\.zip$/i.test(name)) return 'zip';
    return 'other';
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // ---------- Zeitraum ----------
  function firstDay() {
    var days = [];
    var snaps = (data.downloads && data.downloads.snapshots) || [];
    if (snaps.length) days.push(snaps[0].day);
    (data.downloads && data.downloads.releases || []).forEach(function (r) { if (r.published) days.push(r.published.slice(0, 10)); });
    Object.keys((data.visits && data.visits.days) || {}).forEach(function (d) { days.push(d); });
    days.sort();
    return days[0] || today();
  }

  function setRange(key) {
    range.key = key;
    range.to = today();
    range.from = key === 'all' ? firstDay() : addDays(range.to, -(Number(key) - 1));
    $('from').value = range.from;
    $('to').value = range.to;
    document.querySelectorAll('[data-range]').forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-range') === key ? 'true' : 'false');
    });
    try { localStorage.setItem('knut-stat-range', key); } catch (e) { /* egal */ }
    render();
  }

  function customRange() {
    var f = $('from').value, t = $('to').value;
    if (!f || !t) return;
    if (f > t) { var x = f; f = t; t = x; }
    range = { from: f, to: t, key: 'custom' };
    document.querySelectorAll('[data-range]').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
    render();
  }

  // ---------- Downloads ----------
  function snapshotAtOrBefore(day) {
    var snaps = data.downloads.snapshots, found = null;
    for (var i = 0; i < snaps.length; i++) { if (snaps[i].day <= day) found = snaps[i]; else break; }
    return found;
  }

  function downloadsInRange() {
    var snaps = (data.downloads && data.downloads.snapshots) || [];
    var res = { total: 0, byPlatform: { apk: 0, setup: 0, zip: 0, other: 0 }, byTag: {}, daily: {}, partial: false };
    if (!snaps.length) return res;
    var end = snapshotAtOrBefore(range.to);
    if (!end) return res;
    var base = snapshotAtOrBefore(addDays(range.from, -1));
    if (!base && range.from > snaps[0].day) base = snaps[0];
    if (!base && range.key !== 'all') res.partial = true; // Zeitraum beginnt vor der Aufzeichnung
    var before = base ? base.counts : {};
    Object.keys(end.counts).forEach(function (key) {
      var n = Math.max(0, end.counts[key] - (before[key] || 0));
      if (!n) return;
      var tag = key.split('/')[0], name = key.slice(tag.length + 1), p = platform(name);
      res.total += n;
      res.byPlatform[p] += n;
      res.byTag[tag] = res.byTag[tag] || { apk: 0, setup: 0, zip: 0, other: 0 };
      res.byTag[tag][p] += n;
    });
    for (var i = 1; i < snaps.length; i++) {
      var d = snaps[i].day;
      if (d < range.from || d > range.to) continue;
      var sum = 0, prev = snaps[i - 1].counts, cur = snaps[i].counts;
      Object.keys(cur).forEach(function (k) { sum += Math.max(0, cur[k] - (prev[k] || 0)); });
      // Zwischen zwei Schnappschüssen können Tage fehlen: auf den späteren Tag buchen.
      res.daily[d] = (res.daily[d] || 0) + sum;
    }
    return res;
  }

  // ---------- Besuche ----------
  function visitsInRange() {
    var days = (data.visits && data.visits.days) || {};
    var res = { has: Object.keys(days).length > 0, visitors: 0, events: {}, pages: {}, toprefs: {}, locations: {}, sizes: {}, systems: {}, browsers: {}, daily: {} };
    Object.keys(days).forEach(function (d) {
      if (d < range.from || d > range.to) return;
      var e = days[d];
      res.visitors += e.visitors || 0;
      res.daily[d] = e.visitors || 0;
      ['events', 'pages', 'toprefs', 'locations', 'sizes', 'systems', 'browsers'].forEach(function (k) {
        var src = e[k] || {};
        Object.keys(src).forEach(function (name) { res[k][name] = (res[k][name] || 0) + src[name]; });
      });
    });
    return res;
  }

  // ---------- Darstellung ----------
  var tip = $('tip');
  function showTip(text, x, y) {
    tip.textContent = text;
    tip.hidden = false;
    var w = tip.offsetWidth;
    tip.style.left = Math.min(Math.max(8, x - w / 2), window.innerWidth - w - 8) + 'px';
    tip.style.top = (y - 44) + 'px';
  }
  function hideTip() { tip.hidden = true; }

  function barChart(el, daily, label, missingBefore) {
    var days = [];
    for (var d = range.from; d <= range.to; d = addDays(d, 1)) days.push(d);
    // Lange Zeiträume wochen- bzw. monatsweise zusammenfassen, damit die Balken lesbar bleiben
    var bucket = days.length > 400 ? 'month' : days.length > 120 ? 'week' : 'day';
    var groups = [];
    days.forEach(function (d) {
      var key = bucket === 'month' ? d.slice(0, 7) : bucket === 'week' ? weekStart(d) : d;
      var g = groups[groups.length - 1];
      if (!g || g.key !== key) { g = { key: key, from: d, to: d, value: 0, known: false }; groups.push(g); }
      g.to = d;
      if (daily[d] !== undefined) { g.value += daily[d]; g.known = true; }
    });
    var any = groups.some(function (g) { return g.known; });
    if (!any) {
      el.innerHTML = '<p class="chart-empty">' + esc(missingBefore) + '</p>';
      return;
    }
    var max = Math.max.apply(null, groups.map(function (g) { return g.value; }).concat([1]));
    var step = niceStep(max), top = Math.ceil(max / step) * step;
    var W = el.clientWidth || 800, H = window.innerWidth < 560 ? 180 : 220, L = 36, B = 24, T = 8;
    var iw = W - L - 4, ih = H - B - T, bw = iw / groups.length, gap = Math.min(2, bw * 0.2);
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(label) + '">';
    svg += '<g class="grid">';
    for (var v = 0; v <= top; v += step) {
      var y = T + ih - (v / top) * ih;
      svg += '<line x1="' + L + '" x2="' + (W - 4) + '" y1="' + y + '" y2="' + y + '"/>';
    }
    svg += '</g><g class="axis">';
    for (v = 0; v <= top; v += step) {
      svg += '<text x="' + (L - 6) + '" y="' + (T + ih - (v / top) * ih + 4) + '" text-anchor="end">' + nf.format(v) + '</text>';
    }
    var labelEvery = Math.ceil(groups.length / Math.max(2, Math.floor(iw / 70)));
    groups.forEach(function (g, i) {
      if (i % labelEvery) return;
      var txt = bucket === 'month' ? dateDe(g.from, { day: undefined, year: '2-digit' }) : dateDe(g.from, { year: undefined });
      svg += '<text x="' + (L + i * bw + bw / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(txt) + '</text>';
    });
    svg += '</g>';
    groups.forEach(function (g, i) {
      var h = (g.value / top) * ih, x = L + i * bw + gap / 2, w = Math.max(1, bw - gap);
      var r = Math.min(4, w / 2, h);
      var period = bucket === 'day' ? dateDe(g.from) : dateDe(g.from, { year: undefined }) + ' – ' + dateDe(g.to);
      var text = period + ': ' + (g.known ? nf.format(g.value) : 'keine Daten');
      svg += '<rect class="hit" x="' + (L + i * bw) + '" y="' + T + '" width="' + bw + '" height="' + ih + '" data-tip="' + esc(text) + '"/>';
      if (h > 0) {
        svg += '<path class="bar" d="M' + x + ',' + (T + ih) + 'v' + (-(h - r)) + 'q0,' + (-r) + ' ' + r + ',' + (-r) +
          'h' + (w - 2 * r) + 'q' + r + ',0 ' + r + ',' + r + 'v' + (h - r) + 'z"/>';
      }
    });
    svg += '</svg>';
    el.innerHTML = svg;
    el.querySelectorAll('.hit').forEach(function (r) {
      r.addEventListener('mousemove', function (e) { showTip(r.getAttribute('data-tip'), e.clientX, e.clientY); });
      r.addEventListener('mouseleave', hideTip);
      r.addEventListener('touchstart', function (e) {
        var t = e.touches[0]; showTip(r.getAttribute('data-tip'), t.clientX, t.clientY);
      }, { passive: true });
    });
  }

  function weekStart(d) {
    var dt = parse(d), wd = (dt.getUTCDay() + 6) % 7;
    return iso(new Date(dt.getTime() - wd * DAY));
  }
  function niceStep(max) {
    var raw = max / 4, pow = Math.pow(10, Math.floor(Math.log10(raw || 1))), n = raw / pow;
    var step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
    return Math.max(1, step);
  }

  var NAMES = {
    'download-apk': 'Download-Klick Android',
    'download-setup': 'Download-Klick Windows-Setup',
    'download-zip': 'Download-Klick Windows-ZIP',
    'video-start': 'Video gestartet',
    '/': 'Startseite',
    '/knut-downloads/': 'Startseite'
  };
  var SIZES = { 'Phones': 'Handy', 'Tablets': 'Tablet', 'Computer monitors': 'PC-Bildschirm', 'Computer monitors larger than HD': 'Großer Bildschirm', '(unknown)': 'unbekannt' };

  function topList(el, obj, rename, limit) {
    var rows = Object.keys(obj).map(function (k) { return [rename ? (rename[k] || k) : k, obj[k]]; })
      .filter(function (r) { return r[1] > 0; })
      .sort(function (a, b) { return b[1] - a[1]; }).slice(0, limit || 8);
    if (!rows.length) { el.innerHTML = '<p class="none">Noch keine Daten</p>'; return; }
    var max = rows[0][1];
    el.innerHTML = rows.map(function (r) {
      return '<div class="row"><span class="name" title="' + esc(r[0]) + '">' + esc(r[0] || '(direkt)') + '</span><span class="val">' +
        nf.format(r[1]) + '</span><span class="track"><span class="fill" style="width:' + (r[1] / max * 100).toFixed(1) + '%"></span></span></div>';
    }).join('');
  }

  function render() {
    if (!data) return;
    var dl = downloadsInRange();
    var vis = visitsInRange();
    var snaps = (data.downloads && data.downloads.snapshots) || [];
    var start = snaps.length ? snaps[0].day : null;

    var notes = [];
    if (dl.partial && start) notes.push('Der Download-Verlauf wird erst seit ' + dateDe(start) + ' aufgezeichnet. Für den Zeitraum davor zählen alle Downloads bis dahin mit.');
    if (!vis.has) notes.push('Besuche werden noch nicht gezählt: GoatCounter ist noch nicht eingerichtet (siehe docs/WEBSITE.md).');
    $('notice').hidden = !notes.length;
    $('notice').textContent = notes.join(' ');

    $('k-dl').textContent = nf.format(dl.total);
    $('k-dl-sub').textContent = 'Android ' + nf.format(dl.byPlatform.apk) + ' · Windows ' + nf.format(dl.byPlatform.setup + dl.byPlatform.zip);
    $('k-vis').textContent = vis.has ? nf.format(vis.visitors) : '–';
    var visDays = Object.keys(vis.daily).length;
    $('k-vis-sub').textContent = vis.has && visDays ? 'Ø ' + nf.format(Math.round(vis.visitors / visDays * 10) / 10) + ' pro Tag' : '';
    var clicks = (vis.events['download-apk'] || 0) + (vis.events['download-setup'] || 0) + (vis.events['download-zip'] || 0);
    $('k-clicks').textContent = vis.has ? nf.format(clicks) : '–';
    $('k-clicks-sub').textContent = vis.has && vis.visitors ? pf.format(clicks / vis.visitors) + ' der Besucher' : '';
    var video = vis.events['video-start'] || 0;
    $('k-video').textContent = vis.has ? nf.format(video) : '–';
    $('k-video-sub').textContent = vis.has && vis.visitors ? pf.format(video / vis.visitors) + ' der Besucher' : '';

    barChart($('chart-dl'), dl.daily, 'Downloads pro Tag',
      start ? 'Für diesen Zeitraum gibt es noch keinen Tagesverlauf. Er beginnt am ' + dateDe(start) + '.' : 'Noch keine Daten.');
    $('dl-platform').innerHTML =
      '<div><span>Android (APK)</span> <strong>' + nf.format(dl.byPlatform.apk) + '</strong></div>' +
      '<div><span>Windows-Setup</span> <strong>' + nf.format(dl.byPlatform.setup) + '</strong></div>' +
      '<div><span>Windows-ZIP</span> <strong>' + nf.format(dl.byPlatform.zip) + '</strong></div>';

    barChart($('chart-vis'), vis.daily, 'Besucher pro Tag', vis.has ? 'Keine Besuche in diesem Zeitraum.' : 'Noch keine Daten.');
    topList($('l-refs'), vis.toprefs);
    topList($('l-locations'), vis.locations);
    topList($('l-sizes'), vis.sizes, SIZES);
    topList($('l-systems'), vis.systems);
    topList($('l-browsers'), vis.browsers);
    var pe = Object.assign({}, vis.pages, vis.events);
    topList($('l-pages'), pe, NAMES, 10);

    // Tabelle je Version
    var rels = (data.downloads && data.downloads.releases) || [];
    var tbody = $('t-versions').querySelector('tbody');
    var sum = { apk: 0, setup: 0, zip: 0 };
    var rows = rels.map(function (r) {
      var c = dl.byTag[r.tag] || { apk: 0, setup: 0, zip: 0 };
      sum.apk += c.apk; sum.setup += c.setup; sum.zip += c.zip;
      var pub = r.published ? ' <span class="muted small">' + dateDe(r.published.slice(0, 10)) + '</span>' : '';
      return '<tr><td>' + esc(r.tag.replace(/^v/, '')) + pub + '</td><td>' + nf.format(c.apk) + '</td><td>' + nf.format(c.setup) +
        '</td><td>' + nf.format(c.zip) + '</td><td><strong>' + nf.format(c.apk + c.setup + c.zip) + '</strong></td></tr>';
    });
    tbody.innerHTML = rows.join('');
    var tfoot = $('t-versions').querySelector('tfoot') || $('t-versions').appendChild(document.createElement('tfoot'));
    tfoot.innerHTML = '<tr><td>Summe</td><td>' + nf.format(sum.apk) + '</td><td>' + nf.format(sum.setup) + '</td><td>' +
      nf.format(sum.zip) + '</td><td>' + nf.format(sum.apk + sum.setup + sum.zip) + '</td></tr>';
    $('ver-note').textContent = 'Im gewählten Zeitraum (' + dateDe(range.from) + ' – ' + dateDe(range.to) + ').';
  }

  // ---------- Start ----------
  document.querySelectorAll('[data-range]').forEach(function (b) {
    b.addEventListener('click', function () { setRange(b.getAttribute('data-range')); });
  });
  $('from').addEventListener('change', customRange);
  $('to').addEventListener('change', customRange);
  var resizeTimer;
  window.addEventListener('resize', function () { clearTimeout(resizeTimer); resizeTimer = setTimeout(render, 150); });

  fetch(DATA_URL, { cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (json) {
      data = json;
      data.downloads = data.downloads || { snapshots: [], releases: [] };
      $('updated').textContent = data.updated
        ? 'Stand: ' + new Date(data.updated).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) + ' Uhr · wird täglich aktualisiert'
        : '';
      var saved = '30';
      try { saved = localStorage.getItem('knut-stat-range') || '30'; } catch (e) { /* egal */ }
      setRange(saved);
    })
    .catch(function () {
      $('updated').textContent = '';
      $('notice').hidden = false;
      $('notice').textContent = 'Die Zahlen sind noch nicht da. Der Workflow „Statistik“ legt sie beim ersten Lauf an (täglich gegen 4 Uhr oder von Hand unter Actions).';
    });
})();
