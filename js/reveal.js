/* reveal.js - words and pictures that switch on as they scroll in.
 *
 * The pixel words in the bands light up dot by dot the first time they
 * are on screen. This does the same for the page's own words and pictures:
 * a part waits, invisible, until it rises into the lower part of the
 * screen, then shows through a grid of squares that clear in a rough
 * sweep from the left, each square at its own moment (the same rule as the
 * engine's dotLit). Headings carry a thin front of ink squares on the
 * sweep, so they read as lighting up rather than fading in.
 *
 *   window.pixelReveal = {
 *     watch(parts, opts)  parts: [{ el, host, kind, base }]. A part below
 *                         the line waits and plays when its top passes it; a
 *                         part already above it is left alone, or plays after
 *                         opts.visibleDelay ms when that is given
 *     play(el, opts)      cover el now and clear it:
 *                         { host, delay, kind: 'text' | 'head' | 'picture',
 *                           base, dark }  base: the cell's own colour (a
 *                           grey panel); dark: the cell is ink
 *     flush()             show everything at once
 *   }
 *
 * host is the positioned cell the part sits in: the cover is drawn there,
 * over the part, in the cell's own colour (base, or the page's paper; ink
 * in a dark cell, where a head's front is paper instead). A waiting part is only
 * transparent: it keeps its place and its tab stop, screen readers read it,
 * and focusing it shows it at once. Nothing waits when the artwork is still
 * (reduced motion, or the motion switch off).
 */
(function () {
  'use strict';

  var LINE = 0.88;      // a part plays once its top is above this share of the screen
  var STAGGER_MS = 90;  // parts of one cell entering together play in turn
  // ps: square size. mix: how much a square's moment follows its place
  // from the left (the rest is chance): a head sweeps in a tighter band, so
  // its ink front reads as a line of light, not as noise
  var KINDS = {
    text: { ps: 6, ms: 620, front: 0, mix: 0.55 },
    head: { ps: 7, ms: 900, front: 0.06, mix: 0.75 },
    picture: { ps: 12, ms: 820, front: 0, mix: 0.55 }
  };

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function still() {
    return reduced || !!(window.gridMotion && window.gridMotion.paused());
  }

  var css = window.getComputedStyle(document.documentElement);
  var PAPER = (css.getPropertyValue('--paper') || '').trim() || '#fafafa';
  var INK = (css.getPropertyValue('--ink') || '').trim() || '#111111';

  var jobs = [];     // covers being cleared
  var waiting = [];  // parts waiting for the line
  var raf = 0;
  var io = null;

  // the engine's hash, so a square's moment is fixed per square
  function hash(x, y, s) {
    var h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  // the box round an element's words, line by line
  function wordsBox(el) {
    var rr = document.createRange();
    rr.selectNodeContents(el);
    var list = rr.getClientRects();
    if (!list.length) return null;
    var b = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    for (var i = 0; i < list.length; i++) {
      var q = list[i];
      if (q.width < 1 || q.height < 1) continue;
      b.left = Math.min(b.left, q.left);
      b.top = Math.min(b.top, q.top);
      b.right = Math.max(b.right, q.right);
      b.bottom = Math.max(b.bottom, q.bottom);
    }
    if (b.right - b.left < 2) return null;
    b.width = b.right - b.left;
    b.height = b.bottom - b.top;
    return b;
  }

  function cover(el, o) {
    var host = o.host || el.parentElement;
    var k = KINDS[o.kind] || KINDS.text;
    var hr = host.getBoundingClientRect(), er = el.getBoundingClientRect();
    if (er.width < 2 || er.height < 2) return null;
    // a head's ink front runs over its words only, not over the empty part
    // of its box (a centred headline, a short title)
    if (k.front) er = wordsBox(el) || er;
    // a tight headline's descenders hang below its box: the cover reaches
    // down a quarter of the type size to take them in
    var fs = parseFloat(window.getComputedStyle(el).fontSize) || 16;
    var pad = 3, below = Math.max(pad, Math.ceil(fs * 0.25));
    var w = Math.ceil(er.width) + 2 * pad, h = Math.ceil(er.height) + pad + below;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var cv = document.createElement('canvas');
    cv.className = 'rv-cover';
    cv.setAttribute('aria-hidden', 'true');
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    cv.style.left = Math.round(er.left - hr.left - pad) + 'px';
    cv.style.top = Math.round(er.top - hr.top - pad) + 'px';
    cv.style.width = w + 'px';
    cv.style.height = h + 'px';
    host.appendChild(cv);
    var ctx = cv.getContext('2d');
    ctx.scale(dpr, dpr);
    var ps = k.ps;
    var cols = Math.ceil(w / ps), rows = Math.ceil(h / ps);
    var thr = new Float32Array(cols * rows);
    var seed = (Math.round(er.top) * 31 + Math.round(er.left)) | 0;
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        thr[r * cols + c] = k.mix * ((c + 0.5) / cols) + (1 - k.mix) * hash(c, r, seed);
      }
    }
    return { el: el, cv: cv, ctx: ctx, w: w, h: h, ps: ps, cols: cols, rows: rows,
      thr: thr, front: k.front, ms: k.ms, t0: 0,
      base: o.base || (o.dark ? INK : PAPER), light: o.dark ? PAPER : INK };
  }

  // t runs 0..1+front: a square clears once t passes its own moment, and a
  // head's squares show ink for a moment first, the light running through
  function paint(j, t) {
    var ctx = j.ctx, ps = j.ps, cols = j.cols, n = j.thr.length, k, v;
    ctx.clearRect(0, 0, j.w, j.h);
    ctx.fillStyle = j.base;
    for (k = 0; k < n; k++) {
      if (j.thr[k] >= t) ctx.fillRect((k % cols) * ps, Math.floor(k / cols) * ps, ps, ps);
    }
    if (!j.front) return;
    ctx.fillStyle = j.light;
    var d = ps - 1;
    for (k = 0; k < n; k++) {
      v = j.thr[k];
      if (v < t && v >= t - j.front) ctx.fillRect((k % cols) * ps, Math.floor(k / cols) * ps, d, d);
    }
  }

  function tick() {
    raf = 0;
    if (still()) { flush(); return; }
    var now = performance.now();
    for (var i = jobs.length - 1; i >= 0; i--) {
      var j = jobs[i];
      var t = (now - j.t0) / j.ms;
      if (t <= 0) continue; // its turn has not come: it stays covered
      t *= 1 + j.front;
      if (t >= 1 + j.front) {
        j.cv.remove();
        jobs.splice(i, 1);
        continue;
      }
      paint(j, t);
    }
    if (jobs.length) raf = requestAnimationFrame(tick);
  }

  function play(el, o) {
    o = o || {};
    if (!el || el.rvDone) return;
    el.rvDone = true;
    var at = waiting.indexOf(el);
    if (at !== -1) waiting.splice(at, 1);
    if (io) io.unobserve(el);
    var j = still() ? null : cover(el, o);
    // the cover is down before the part shows, in the same frame
    el.classList.remove('rv-wait');
    if (!j) return;
    j.t0 = performance.now() + (o.delay || 0);
    paint(j, 0);
    jobs.push(j);
    if (!raf) raf = requestAnimationFrame(tick);
  }

  function flush() {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    jobs.forEach(function (j) { j.cv.remove(); });
    jobs = [];
    waiting.forEach(function (el) {
      el.rvDone = true;
      el.classList.remove('rv-wait');
    });
    waiting = [];
    if (io) io.disconnect();
  }

  // parts entering together play top to bottom, each cell in its own turn
  function onEnter(entries) {
    var now = performance.now();
    entries
      .filter(function (e) { return e.isIntersecting; })
      .sort(function (a, b) {
        return a.boundingClientRect.top - b.boundingClientRect.top ||
          a.boundingClientRect.left - b.boundingClientRect.left;
      })
      .forEach(function (e) {
        var el = e.target, o = el.rvOpts || {};
        var host = o.host || el.parentElement;
        var start = Math.max(now, host.rvNext || 0);
        host.rvNext = start + STAGGER_MS;
        play(el, { host: host, kind: o.kind, base: o.base, delay: start - now });
      });
  }

  function watch(parts, opts) {
    opts = opts || {};
    if (still()) return;
    if (!io && typeof IntersectionObserver === 'function') {
      io = new IntersectionObserver(onEnter, {
        rootMargin: '0px 0px -' + Math.round((1 - LINE) * 100) + '% 0px',
        threshold: 0
      });
    }
    var vh = window.innerHeight || document.documentElement.clientHeight;
    var now = performance.now();
    parts.forEach(function (p) {
      var el = p.el;
      if (!el || el.rvDone || el.rvOpts) return;
      el.rvOpts = p;
      var r = el.getBoundingClientRect();
      if (r.top < vh * LINE) {
        // already in view: as it is, or lit with the rest of the first screen
        if (opts.visibleDelay >= 0 && r.bottom > 0) {
          var host = p.host || el.parentElement;
          var start = Math.max(now + opts.visibleDelay, host.rvNext || 0);
          host.rvNext = start + STAGGER_MS;
          play(el, { host: host, kind: p.kind, base: p.base, delay: start - now });
        }
        return;
      }
      if (!io) return;
      el.classList.add('rv-wait');
      waiting.push(el);
      io.observe(el);
    });
  }

  // a keyboard visitor tabbing ahead of the scroll sees what they focus
  document.addEventListener('focusin', function (ev) {
    var t = ev.target;
    waiting.slice().forEach(function (el) {
      if (el.contains(t) || t.contains(el)) {
        var o = el.rvOpts || {};
        play(el, { host: o.host || el.parentElement, kind: o.kind, base: o.base });
      }
    });
  });

  window.pixelReveal = { watch: watch, play: play, flush: flush };
})();
