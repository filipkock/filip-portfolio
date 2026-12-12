/* work.js - 01 WORK: brings the project cards' shots to life.
 * The page shell (lattice, chrome cells, mold exits on every link) is
 * js/case.js, shared with the case studies. This file owes the canvas
 * nothing, so a dead engine still leaves working cards.
 *
 * A card's shot is one of:
 *   data-embed   a self-contained page built at a fixed size
 *                (data-embed-size, "538x403"), mounted in an iframe and scaled
 *                to cover the frame
 *   data-video   a short muted loop
 *   data-still   a picture, when there is neither
 * and data-reveal adds a short ink clip that plays over the shot once.
 * Shots mount as their card nears the viewport, so a phone never unpacks a
 * page it has not scrolled to. Under reduced motion nothing moves: every card
 * shows its data-still.
 */
(function () {
  'use strict';

  var shots = [].slice.call(document.querySelectorAll('.work-shot'));
  if (!shots.length) return;

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function still(shot) {
    var src = shot.dataset.still;
    if (!src || shot.querySelector('img')) return;
    var img = document.createElement('img');
    img.alt = '';
    img.decoding = 'async';
    img.src = src;
    shot.appendChild(img);
  }

  /* ---- embeds: a live page as the shot ------------------------------- */
  function fit(shot) {
    var el = shot.querySelector('.work-embed');
    if (!el) return;
    var bw = shot.clientWidth, bh = shot.clientHeight;
    // a frame that has not been laid out yet would bake in a scale of nothing
    if (bw < 24 || bh < 24) return;
    // cover, and one device pixel past it: the box, the scale and the pixel
    // grid are all fractional, and an exact fit can leave a hairline of the
    // ground showing along one edge
    var bleed = 1 / (window.devicePixelRatio || 1);
    var s = Math.max((bw + bleed) / el.pageW, (bh + bleed) / el.pageH);
    el.style.transform = 'translate(' + (bw - s * el.pageW) / 2 + 'px,' +
      (bh - s * el.pageH) / 2 + 'px) scale(' + s + ')';
  }

  function mountEmbed(shot) {
    var size = (shot.dataset.embedSize || '538x403').split('x');
    var el = document.createElement('iframe');
    el.className = 'work-embed';
    // decorative: the card's own words carry the project
    el.title = '';
    el.tabIndex = -1;
    el.setAttribute('aria-hidden', 'true');
    el.setAttribute('scrolling', 'no');
    el.pageW = Number(size[0]) || 538;
    el.pageH = Number(size[1]) || 403;
    el.style.width = el.pageW + 'px';
    el.style.height = el.pageH + 'px';
    if (ACCENT[shot.dataset.embedAccent]) {
      el.addEventListener('load', function () { accent(shot, el); });
    }
    shot.appendChild(el);
    fit(shot);
    el.src = shot.dataset.embed;
  }

  /* ---- a touch of colour ----------------------------------------------
     The start page shows its shots without their colour (style.css), but
     an embed can keep the colour of the one part that moves, so the eye
     goes where the action is. data-embed-accent names that part (ACCENT).
     Inside the embed a veil greys everything under it (backdrop-filter),
     with a hole over that part, moved every frame. When the embed's page
     cannot be reached (index.html opened from the disk) or the browser
     cannot grey through a veil, the shot simply stays all grey. */
  var ACCENT = {
    // P-01: the red Recording badge and the sound wave beside it
    live: function (doc) {
      var t = textNode(doc, 'Recording');
      var badge = t && t.parentElement && t.parentElement.parentElement;
      return badge ? [badge, badge.nextElementSibling] : [];
    },
    // P-02: the status of the settlement being sent (Sending, Awaiting
    // response, Acknowledged), while its row is in the list
    status: function (doc, win) {
      var t = textNode(doc, 'Darrell Steward');
      var row = t && t.parentElement;
      while (row && row.getBoundingClientRect().width < 400) row = row.parentElement;
      if (!row) return [];
      var chips = [].filter.call(row.querySelectorAll('*'), function (el) {
        return win.getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)';
      });
      return chips.slice(-1);
    },
    // P-04: the red dot going round the loop
    dot: function (doc, win) {
      return [].filter.call(doc.querySelectorAll('div'), function (el) {
        return win.getComputedStyle(el).backgroundColor === 'rgb(210, 64, 35)';
      }).slice(0, 1);
    }
  };

  function textNode(doc, text) {
    var walk = doc.createTreeWalker(doc.body, 4 /* NodeFilter.SHOW_TEXT */);
    for (var n = walk.nextNode(); n; n = walk.nextNode()) {
      if (n.nodeValue.trim() === text) return n;
    }
    return null;
  }

  // the part of el that is really on screen: none while it, or anything
  // round it, is hidden or faded out, and cut to what clips it
  function onScreen(el, win) {
    var r = el.getBoundingClientRect();
    var l = r.left, t = r.top, rt = r.right, b = r.bottom;
    for (var a = el; a && a.nodeType === 1; a = a.parentElement) {
      var cs = win.getComputedStyle(a);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.35) return null;
      if (a !== el && (cs.overflowX !== 'visible' || cs.overflowY !== 'visible')) {
        var c = a.getBoundingClientRect();
        l = Math.max(l, c.left); t = Math.max(t, c.top);
        rt = Math.min(rt, c.right); b = Math.min(b, c.bottom);
      }
    }
    return rt - l >= 1 && b - t >= 1 ? { l: l, t: t, r: rt, b: b } : null;
  }

  function accent(shot, frame) {
    var doc, win;
    try {
      doc = frame.contentDocument;
      win = frame.contentWindow;
    } catch (e) { return; }
    if (!doc || !doc.body || !win || !win.CSS || doc.querySelector('x-veil')) return;
    var css = win.CSS;
    var grey = css.supports('backdrop-filter', 'grayscale(1)') ||
      css.supports('-webkit-backdrop-filter', 'grayscale(1)');
    var hole = css.supports('mask-composite', 'exclude') ||
      css.supports('-webkit-mask-composite', 'xor');
    if (!grey || !hole) return;

    var find = ACCENT[shot.dataset.embedAccent];
    var veil = doc.createElement('x-veil');
    veil.setAttribute('aria-hidden', 'true');
    // two mask layers: the whole page, less the box over the moving part
    var full = 'linear-gradient(#000, #000)';
    veil.style.cssText = 'display:block;position:fixed;inset:0;z-index:2147483647;' +
      'pointer-events:none;-webkit-backdrop-filter:grayscale(1);backdrop-filter:grayscale(1);' +
      '-webkit-mask-image:' + full + ',' + full + ';mask-image:' + full + ',' + full + ';' +
      '-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;' +
      '-webkit-mask-position:0 0,var(--x) var(--y);mask-position:0 0,var(--x) var(--y);' +
      '-webkit-mask-size:100% 100%,var(--w) var(--h);mask-size:100% 100%,var(--w) var(--h);' +
      '-webkit-mask-composite:xor;mask-composite:exclude;' +
      '--x:0px;--y:0px;--w:0px;--h:0px';
    doc.body.appendChild(veil);
    // the veil is in place, so the shot can drop its own grey
    shot.classList.add('is-accented');

    var parts = [];
    function tick() {
      win.requestAnimationFrame(tick);
      if (!shot.inView) return;
      // the embed may rebuild its page: put the veil back, look again
      if (!veil.isConnected) doc.body.appendChild(veil);
      if (!parts.length || parts.some(function (p) { return !p.isConnected; })) {
        parts = find(doc, win).filter(Boolean);
      }
      var box = null;
      parts.forEach(function (p) {
        var r = onScreen(p, win);
        if (!r) return;
        box = box ? {
          l: Math.min(box.l, r.l), t: Math.min(box.t, r.t),
          r: Math.max(box.r, r.r), b: Math.max(box.b, r.b)
        } : r;
      });
      var s = veil.style;
      if (!box) {
        s.setProperty('--w', '0px');
        s.setProperty('--h', '0px');
        return;
      }
      // a pixel of room all round, so no grey fringe is left on its edge
      s.setProperty('--x', (box.l - 1) + 'px');
      s.setProperty('--y', (box.t - 1) + 'px');
      s.setProperty('--w', (box.r - box.l + 2) + 'px');
      s.setProperty('--h', (box.b - box.t + 2) + 'px');
    }
    tick();
  }

  function video(shot, src, cls) {
    var v = document.createElement('video');
    v.className = cls;
    v.muted = true;
    v.playsInline = true;
    v.setAttribute('muted', '');
    v.setAttribute('playsinline', '');
    v.preload = 'auto';
    v.src = src;
    shot.appendChild(v);
    return v;
  }

  /* ---- a muted loop as the shot --------------------------------------- */
  function mountLoop(shot) {
    shot.clip = video(shot, shot.dataset.video, 'work-clip');
    shot.clip.loop = true;
  }

  /* ---- the reveal: ink that passes over the shot once -----------------
     A clip of black ink on paper (Poka's card had one: blobs that gather,
     scatter, swell and clear; it now shows the app instead, so no card
     uses a reveal at the moment). It is multiplied onto the shot (see
     .work-reveal), so the paper lets the picture through and only the ink
     covers it, and it ends on bare paper, so taking it away changes
     nothing on screen. */
  function mountReveal(shot) {
    var reveal = video(shot, shot.dataset.reveal, 'work-clip work-reveal');
    reveal.hidden = true;
    var done = false;
    var timer = null;
    function clear() {
      done = true;
      clearTimeout(timer);
      reveal.hidden = true;
      if (!reveal.paused) reveal.pause();
    }
    reveal.addEventListener('ended', clear);
    reveal.addEventListener('error', clear);
    shot.playReveal = function () {
      if (done) return;
      done = true;
      var p = reveal.play();
      // shown only once frames are running, so it never starts as an empty
      // box; a refused autoplay simply means no reveal
      if (p && p.then) p.then(function () { reveal.hidden = false; }, clear);
      else reveal.hidden = false;
      // decode can stall (a backgrounded tab, a cold file): a clip that never
      // ends would sit over the shot for good
      timer = setTimeout(clear, 4000);
    };
  }

  function mount(shot) {
    if (shot.isMounted) return;
    shot.isMounted = true;
    if (reduced) { still(shot); return; }
    if (shot.dataset.embed) mountEmbed(shot);
    else if (shot.dataset.video) mountLoop(shot);
    else still(shot);
    if (shot.dataset.reveal) mountReveal(shot);
    // the two observers below report in no set order: when the page jumps
    // straight to a card (Back or a reload put you back where you were, a
    // link opens on a card, see land() in landing.js) the one that says it
    // is seen can come before the one that mounts it, and would find
    // nothing to play. A shot seen before it was mounted starts as it mounts.
    if (shot.inView) setInView(shot, true);
  }

  function setInView(shot, on) {
    shot.inView = on;
    var clip = shot.clip;
    if (on) {
      if (clip) {
        var p = clip.play();
        if (p && p.catch) {
          p.catch(function (err) {
            // autoplay refused (a phone saving power, say): the project stands
            // still instead of sitting there as an empty frame. A play() cut
            // short by scrolling away is not a refusal and changes nothing.
            if (!err || err.name !== 'NotAllowedError') return;
            clip.remove();
            shot.clip = null;
            still(shot);
          });
        }
      }
      if (shot.playReveal) shot.playReveal();
    } else if (clip && !clip.paused) {
      clip.pause();
    }
  }

  if (typeof IntersectionObserver === 'function') {
    // mount a little early, so the shot is already there when it arrives
    var near = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        mount(e.target);
        near.unobserve(e.target);
      });
    }, { rootMargin: '300px 0px' });
    var seen = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { setInView(e.target, e.isIntersecting); });
    }, { threshold: 0.35 });
    shots.forEach(function (shot) {
      near.observe(shot);
      seen.observe(shot);
    });
  } else {
    shots.forEach(function (shot) {
      mount(shot);
      setInView(shot, true);
    });
  }

  // the cards are sized by the reading column, which follows the lattice:
  // re-derive every fit when a frame changes size
  if (window.ResizeObserver) {
    var ro = new ResizeObserver(function (entries) {
      entries.forEach(function (e) { fit(e.target); });
    });
    shots.forEach(function (shot) { ro.observe(shot); });
  } else {
    window.addEventListener('resize', function () { shots.forEach(fit); });
  }
})();
