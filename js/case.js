/* case.js - the case study pages: the living lattice runs
 * fixed behind a scrolling document. No lattice-pinned chrome here (cells are viewport
 * fixed, the document is not), so the bar and panels are plain HTML.
 * Mold transitions still work: the background canvas is full-viewport.
 */
(function () {
  'use strict';

  var host = document.getElementById('grid-host');
  if (!host) return;

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var coarse = window.matchMedia('(hover: none), (pointer: coarse)').matches;
  var arriving = document.documentElement.classList.contains('arriving');
  try {
    arriving = arriving || sessionStorage.getItem('grid-mold') === '1';
    sessionStorage.removeItem('grid-mold');
  } catch (e) { /* private mode */ }

  var overlays = {};
  document.querySelectorAll('.case-cell').forEach(function (el) {
    overlays[el.dataset.cell] = el;
  });

  // see landOnHash(): land a #section once, unless the reader moved first
  var hashLanded = false;
  var readerScrolled = false;
  ['wheel', 'touchstart', 'keydown'].forEach(function (t) {
    window.addEventListener(t, function () { readerScrolled = true; }, { passive: true, once: true });
  });

  // mirrors the engine's own sizing so spans can be whole lattice cells.
  // Same target as the other sheets: the chrome cells must not change size
  // when you move between pages.
  var WIDE_MIN = 1240;
  var CELL_TARGET = 190;
  function predict() {
    return {
      cols: Math.min(16, Math.max(2, Math.round(window.innerWidth / CELL_TARGET))),
      rows: Math.min(24, Math.max(1, Math.round(window.innerHeight / CELL_TARGET))),
      wide: window.innerWidth >= WIDE_MIN
    };
  }

  // The document lives in a paper channel cut into the lattice: a full-height
  // reserved column, so scrolling text is always backed by the sheet instead
  // of floating over the drawing. Chrome takes the columns either side, which
  // is also why nothing can scroll underneath it.
  // A case study keeps two columns a side: its channel is a reading measure.
  var SIDE = 2;

  function columns(L) {
    var cols = L ? L.cols : predict().cols;
    var side = SIDE;
    // a channel needs its chrome columns plus two of its own for the text
    var span = cols - side * 2;
    if (span < 2) {
      return { channel: false, start: 0, span: cols, cols: cols, side: side };
    }
    return { channel: true, start: side, span: span, cols: cols, side: side };
  }

  function tileDefs() {
    var L = predict();
    var C = columns(L);
    var defs = [];
    // corner cells are 2 lattice columns each: without a channel the lattice
    // is too coarse for them, and CSS lays them out as a flush top row
    if (C.channel) {
      defs.push({ id: 'wordmark', kind: 'text' });
      defs.push({ id: 'menu', kind: 'text', at: 'tr' });
      defs.push({
        id: 'channel', kind: 'text',
        spanFrac: { x0: C.start / C.cols, x1: (C.start + C.span) / C.cols, y0: 0, y1: 1 }
      });
      // the index sits in the left chrome column, under the wordmark. A page
      // without one leaves that column to the artwork.
      if (overlays.index) {
        defs.push({
          id: 'index', kind: 'text',
          spanFrac: {
            x0: 0, x1: C.side / C.cols,
            y0: 1 / L.rows, y1: Math.min(L.rows, 3) / L.rows
          }
        });
      }
    }
    return defs;
  }

  var sketch;
  try {
    sketch = window.createGridSketch(host, {
      mode: 'landing',
      // a page can name its own artwork (data-seed on the host); the case
      // studies share one
      seed: Number(host.dataset.seed) || 1101,
      tiles: tileDefs,
      touch: coarse,
      reducedMotion: reduced,
      buildIn: !reduced && !arriving,
      arrive: arriving,
      onArrived: function () { document.documentElement.classList.remove('arriving'); },
      onTiles: placeCells
    });
  } catch (err) {
    document.documentElement.classList.remove('arriving');
    document.documentElement.classList.add('engine-failed');
    return;
  }
  window.__grid = sketch; // debug handle
  // onTiles only fires when the page actually reserved cells; run one pass
  // regardless so the CSS fallbacks and the column alignment always apply
  placeCells([]);

  function placeCells(rects) {
    var placed = {};
    rects.forEach(function (r) {
      var el = overlays[r.id];
      if (!el) return;
      placed[r.id] = true;
      el.style.transform = 'translate(' + r.x + 'px,' + r.y + 'px)';
      el.style.width = r.w + 'px';
      el.style.height = r.h + 'px';
      el.classList.add('is-placed');
    });
    Object.keys(overlays).forEach(function (id) {
      if (placed[id]) return;
      // unplaced cells fall back to their CSS layout: clear the inline
      // geometry so it cannot fight the stylesheet
      var el = overlays[id];
      el.classList.remove('is-placed');
      el.style.transform = '';
      el.style.width = '';
      el.style.height = '';
    });
    document.body.classList.add('tiles-ready');
    // the index cell takes the height its list needs as soon as it is
    // placed, not only after a resize (sizeIndex stops once they agree)
    if (placed.index) sizeIndex();
    alignTries = 0;
    alignSoon();
  }

  // the reading column is not a tile (it outgrows the viewport), so instead
  // its edges are snapped onto the lattice's column lines: the document
  // reads as a continuation of the grid rather than a floating card
  // p5 runs setup() asynchronously, and rebuilds are debounced, so the
  // lattice may not exist yet: retry until it does
  var alignTries = 0;
  function alignSoon() {
    if (alignDocument() || alignTries++ > 12) return;
    setTimeout(alignSoon, 80);
  }

  function alignDocument() {
    var L;
    try { L = sketch.lattice(); } catch (e) { return false; }
    if (!L || !L.cols || !L.cw) return false;
    var root = document.documentElement.style;
    var C = columns(L);
    root.setProperty('--doc-x', Math.round(C.start * L.cw) + 'px');
    root.setProperty('--doc-w', Math.round(C.span * L.cw) + 'px');
    // clear the chrome: one full lattice row either way - canvas-drawn
    // cells when there is a channel, the CSS fallback row (sized by
    // --lat-ch below) when there is not, so the header is the same row
    // the artwork pages have. Flush in fallback mode: the document's first
    // hairline merges with the header's.
    var top = C.channel ? Math.round(L.ch) : Math.max(0, Math.round(L.ch) - 1);
    root.setProperty('--doc-top', top + 'px');
    root.setProperty('--lat-ch', Math.round(L.ch) + 'px');
    document.body.classList.toggle('has-channel', C.channel);
    // one-column chrome stacks its menu (CSS)
    document.body.classList.toggle('side-narrow', C.channel && C.side === 1);
    landOnHash();
    return true;
  }

  // arriving on a section (index.html#work from another page): the browser
  // jumps before the column has its top padding, so the section lands short.
  // Once the column is in place, land it again - unless the reader has
  // already moved on their own. (The flags are declared at the top: the
  // first alignment can run before this point in the file.)
  function landOnHash() {
    if (hashLanded) return;
    hashLanded = true;
    var id = window.location.hash.slice(1);
    var target = id && document.getElementById(id);
    if (!target) return;
    requestAnimationFrame(function () {
      if (!readerScrolled) target.scrollIntoView({ block: 'start' });
    });
  }

  window.addEventListener('resize', function () {
    alignDocument();          // immediate, using the current lattice
    alignTries = 0;
    setTimeout(alignSoon, 260); // again after the engine's debounced rebuild
    setTimeout(sizeIndex, 280);
  });

  // the index keeps the lattice column's width and left edge, but only the
  // height its list needs - a full cell left a tall empty box beneath it
  function sizeIndex() {
    var el = overlays.index;
    if (!el || !el.classList.contains('is-placed')) return;
    if (!el.querySelector('.ci-list')) return;
    // measure with the list at its natural height: while the cell has a
    // fixed height the list is a flex child and collapses to nothing
    el.classList.add('is-measuring');
    el.style.height = 'auto';
    var h = Math.ceil(el.getBoundingClientRect().height);
    el.style.height = h + 'px';
    el.classList.remove('is-measuring');
    // paint the canvas cell at the same height, so the two stay one object
    try { sketch.setTileHeight('index', h); } catch (e) { /* no-op */ }
  }

  /* ---- the hero: one screen at a time -------------------------------
     The switch swaps which frame is mounted, however many a page authors;
     the band holds its height, so nothing below it moves. The marks need no
     script of their own: the red cursor dot reads their data-cursor, and CSS
     shows the pill to whoever has no dot. Without JS the switch is hidden
     and the screens simply stack.                                        */
  (function heroShot() {
    var shot = document.querySelector('[data-shot]');
    var group = document.querySelector('.shot-switch');
    if (!shot || !group) return;
    var frames = [].slice.call(shot.querySelectorAll('.shot-frame'));
    var buttons = [].slice.call(group.querySelectorAll('button'));
    if (frames.length < 2 || !buttons.length) return;

    function show(view) {
      frames.forEach(function (f) { f.hidden = f.dataset.view !== view; });
      buttons.forEach(function (b) {
        b.setAttribute('aria-pressed', String(b.dataset.view === view));
      });
      // the phone gets air around it; the desktop shot stays flush
      shot.classList.toggle('is-phone', view === 'mobile');
    }

    buttons.forEach(function (b) {
      b.addEventListener('click', function () { show(b.dataset.view); });
    });

    // authored with every frame mounted, so no-JS reads them all; the first
    // one in the markup is the one this page leads with
    show(frames[0].dataset.view);
  })();

  /* ---- clips play while on screen, and stop when you ask --------------
     Four silent loops running at once is wasted work and a distraction;
     each one starts when it scrolls into view and pauses when it leaves.
     Clicking one holds it still so a detail can be read, and that choice
     outranks the observer: scrolling away and back will not restart what
     you stopped. Clicking again hands it back. The red pointer says which
     of the two a click will do.
     Under reduced motion they stay paused and keep their poster.        */
  (function inViewClips() {
    var clips = [].slice.call(document.querySelectorAll('video[data-autoplay]'));
    if (!clips.length) return;
    if (reduced || typeof IntersectionObserver !== 'function') {
      clips.forEach(function (v) { v.setAttribute('controls', ''); });
      return;
    }

    // held = stopped by hand. The flag is what the observer checks, so a
    // clip the reader stopped stays stopped however the page scrolls.
    function mark(v) {
      v.dataset.cursor = v.dataset.held ? 'PLAY' : 'PAUSE';
    }

    function toggle(v, ev) {
      if (v.dataset.held) {
        delete v.dataset.held;
        var p = v.play();
        if (p && p.catch) p.catch(function () { /* stays on its poster */ });
      } else {
        v.dataset.held = 'on';
        v.pause();
      }
      mark(v);
      // the pointer pill reads data-cursor on pointermove, so nudge one out
      // at the same spot rather than leave the old word under a still cursor
      if (ev && typeof window.PointerEvent === 'function') {
        v.dispatchEvent(new PointerEvent('pointermove', {
          bubbles: true, pointerType: 'mouse',
          clientX: ev.clientX, clientY: ev.clientY
        }));
      }
    }

    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        var v = e.target;
        if (e.isIntersecting) {
          if (v.dataset.held) return; // stopped by hand: leave it alone
          if (v.preload === 'none') v.preload = 'auto';
          var p = v.play();
          if (p && p.catch) p.catch(function () { v.setAttribute('controls', ''); });
        } else if (!v.paused) {
          v.pause();
        }
      });
    }, { threshold: 0.35 });

    clips.forEach(function (v) {
      mark(v);
      v.tabIndex = 0; // a video drawn without controls is not focusable
      v.addEventListener('click', function (ev) { toggle(v, ev); });
      v.addEventListener('keydown', function (ev) {
        if (ev.key !== 'Enter' && ev.key !== ' ') return;
        ev.preventDefault(); // space would scroll the page out from under it
        toggle(v);
      });
      io.observe(v);
    });
  })();

  /* ---- media slots: real files when present, placeholder when not ----- */
  document.querySelectorAll('.img-slot').forEach(function (slot) {
    var media = slot.querySelector('img, video');
    // only a real failure falls back to the labelled checker: a lazy image
    // or a preload="none" clip simply has not fetched yet, which is not the
    // same as missing (the clip shows its poster meanwhile)
    if (!media) { slot.classList.add('is-empty'); return; }
    function empty() { slot.classList.add('is-empty'); }
    media.addEventListener('error', empty, true);
    if (media.tagName === 'IMG' && media.complete && !media.naturalWidth) empty();
  });

  /* ---- section index: scroll-spy ------------------------------------ */
  (function buildIndex() {
    var host = document.getElementById('case-index');
    // a case study names its panels; the start page names whole sections
    var panels = Array.prototype.slice.call(document.querySelectorAll('.case-doc [data-nav]'));
    if (!host || panels.length < 2) return;

    var list = document.createElement('ol');
    list.className = 'ci-list';
    var links = panels.map(function (panel, i) {
      var li = document.createElement('li');
      var a = document.createElement('a');
      a.href = '#' + panel.id;
      a.innerHTML = '<span class="ci-num">' + String(i + 1).padStart(2, '0') + '</span>' +
        '<span class="ci-label">' + panel.dataset.nav + '</span>';
      // native anchors still work; this just adds smooth scroll + no hash
      a.addEventListener('click', function (ev) {
        if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
        ev.preventDefault();
        panel.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
      });
      li.appendChild(a);
      list.appendChild(li);
      return a;
    });
    host.appendChild(list);

    host.classList.add('is-ready');
    sizeIndex();

    // the section whose top is closest to a line ~a third down the viewport
    var current = -1;
    function update() {
      var mark = window.innerHeight * 0.33;
      var best = 0, bestDist = Infinity;
      for (var i = 0; i < panels.length; i++) {
        var top = panels[i].getBoundingClientRect().top;
        var dist = Math.abs(top - mark);
        // prefer sections already started over ones still below the mark
        if (top <= mark + 1) { best = i; bestDist = 0; }
        else if (bestDist > 0 && dist < bestDist) { bestDist = dist; best = i; }
      }
      // a short last section never reaches the mark: at the very bottom of
      // the page, it is the one being read
      var doc = document.documentElement;
      if (window.scrollY > 0 && window.scrollY + window.innerHeight >= doc.scrollHeight - 2) {
        best = panels.length - 1;
      }
      if (best !== current) {
        current = best;
        links.forEach(function (a, j) {
          a.classList.toggle('is-current', j === best);
          if (j === best) a.setAttribute('aria-current', 'true');
          else a.removeAttribute('aria-current');
        });
        // as a band along the foot (phones) the list scrolls sideways: keep
        // the current stop in view. Only the list moves, never the page.
        if (list.scrollWidth > list.clientWidth + 1) {
          var a = links[best];
          var left = list.scrollLeft + a.getBoundingClientRect().left -
            list.getBoundingClientRect().left - (list.clientWidth - a.offsetWidth) / 2;
          list.scrollTo({ left: Math.max(0, left), behavior: reduced ? 'auto' : 'smooth' });
        }
      }
    }

    var queued = false;
    function onScroll() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(function () { queued = false; update(); });
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    update();
    window.__caseIndex = { update: update }; // debug/test handle
  })();

  // links to a spot on this page glide there (the index links do the same)
  document.querySelectorAll('a[href^="#"]').forEach(function (a) {
    if (a.closest('#case-index')) return;
    var target = document.getElementById(a.getAttribute('href').slice(1));
    if (!target) return;
    a.addEventListener('click', function (ev) {
      if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
      ev.preventDefault();
      target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    });
  });

  // internal links exit through the mold, like the artwork sheets: other
  // pages, and sections of other pages (index.html#work)
  document.querySelectorAll('a[href$=".html"], a[href*=".html#"]').forEach(function (a) {
    a.addEventListener('click', function (ev) {
      if (ev.defaultPrevented || ev.button !== 0 ||
          ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
      if (a.getAttribute('target') === '_blank') return;
      if (a.getAttribute('aria-current') === 'page') {
        // the wordmark on the page it names: back to the top instead
        ev.preventDefault();
        window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
        return;
      }
      ev.preventDefault();
      document.body.classList.add('leaving');
      // the destination reads this and starts fully consumed, so the mold
      // retreats there instead of the page just appearing
      try { sessionStorage.setItem('grid-mold', '1'); } catch (e) { /* fine */ }
      // origin: the clicked link, so the ink spreads from where you pressed
      var r = a.getBoundingClientRect();
      sketch.sweepOut({ x: r.left + r.width / 2, y: r.top + r.height / 2 }, function () {
        window.location.href = a.href;
      });
    });
  });

  // restored from the back-forward cache mid-sweep: start the sheet fresh
  window.addEventListener('pageshow', function (ev) {
    if (ev.persisted) window.location.reload();
  });
})();
