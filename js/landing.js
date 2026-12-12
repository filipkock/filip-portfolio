/* landing.js - the start page: one artwork sheet, several screens tall,
 * that scrolls with the page.
 *
 * Everything on the page is a cell of the lattice: the name and the menu in
 * the top corners like every other page, the pitch (an ink cell, its
 * headline a dot-matrix display), three full-width ink bands that divide
 * the page (PRODUCT DESIGN, WORK HISTORY, MORE OF ME), one card per case
 * study, the short CV as a timeline (a job per cell beside an ink spine of
 * years, ending in the way to the whole CV), three cards for the rest of
 * me (about, side quests, say hi) built like the cases, and the other ways
 * to find me. The artwork fills every cell in between, so the content sits
 * in the art instead of on top of it.
 *
 * How the sheet is composed:
 *   1. the lattice: the artwork's big cells (about 190px, never fewer than
 *      six columns) on wider screens; a fine one on phones (about 40px), so
 *      there is room for a column of art beside the cards there too;
 *   2. the cards keep to a zone in the middle with whole columns of art on
 *      both sides: they never touch the page edge. Only the two dividers
 *      and the corner chrome run to the edge;
 *   3. each card is measured at its column span and gets as many whole rows
 *      as its words need, so nothing is ever cut off;
 *   4. a small packer drops the cells in reading order (the cards zig-zag,
 *      or step down the zone when two do not fit side by side) and never
 *      lets two cells share an edge, only a corner, so there is always art
 *      between;
 *   5. the sheet is sized to that many square rows, and the engine is told
 *      the rows and the columns, so the canvas is as tall as the page and
 *      scrolls with it. The engine paints only the band on screen (opts.cull).
 *
 * Opening: every visit starts like a page change (the head script blacks
 * the page; the engine retreats the ink). Then the pitch's frame lights red
 * round its edge, its headline lights dot by dot and its words switch on,
 * and from there on everything switches on as it scrolls into view
 * (js/reveal.js).
 *
 * The menu names the page's sections. Once its corner has scrolled away it
 * docks to the top of the window and marks the section on screen.
 *
 * The anchors are real links. A plain click that leaves for another page
 * runs the mold exit from where you clicked; new tabs, modified clicks and
 * mail links stay native.
 */
(function () {
  'use strict';

  var host = document.getElementById('grid-host');
  var stage = host && host.parentElement;
  if (!host || !stage) return;

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var coarse = window.matchMedia('(hover: none), (pointer: coarse)').matches;
  // the sheet is bright with soft greys, its three greys set in the CSS
  // (--panel, --line, --frame on .page-home) so the engine draws with the
  // same ones. With theme-dark on <html> it is the site's negative instead:
  // the engine draws it ink with light lines
  var DARK = document.documentElement.classList.contains('theme-dark');
  var tokens = window.getComputedStyle(document.body);
  function token(name) { return (tokens.getPropertyValue(name) || '').trim(); }
  // the colour of the cells that hold words: the reveal's covers match it
  var PANEL = token('--panel') || '#efefef';
  // the inline head script decides whether the page opens black; the old
  // exit flag only matters to it, so it is cleared here
  try { sessionStorage.removeItem('grid-mold'); } catch (e) { /* private mode */ }

  function paused() { return !!(window.gridMotion && window.gridMotion.paused()); }

  var els = {};
  stage.querySelectorAll('[data-cell]').forEach(function (el) {
    els[el.dataset.cell] = el;
  });
  function only(ids) { return ids.filter(function (id) { return els[id]; }); }
  var CASES = only(['case-1', 'case-2', 'case-3', 'case-4']);
  var MORE = only(['about', 'art', 'hi']);
  var CARDS = CASES.concat(MORE);
  // the short CV, newest first, in page order
  var JOBS = [].map.call(stage.querySelectorAll('.cell-job[data-cell]'), function (el) {
    return el.dataset.cell;
  });
  // the content that switches on as it scrolls in (the pitch has its own
  // opening; the corners are chrome; the canvas lights its own ink cells)
  var REVEAL = CARDS.concat(JOBS, only(['wip', 'contact']));
  // the menu's sections, in page order
  var SECTIONS = only(['work', 'cv', 'more', 'hi']);

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  /* ---- the dividers ------------------------------------------------------
     Full-width grey bands, the words in the engine's 5x7 face lined up with
     the cards' text, the section's number at the other end. A phone stacks
     the title and shortens the small line so nothing collides. */
  var DIVIDERS = {
    work: { big: ['PRODUCT', 'DESIGN'], num: '01' },
    cv: { big: ['WORK', 'HISTORY'], small: 'JOBS AND SCHOOL, 2020 TO NOW', smallPhone: 'JOBS AND SCHOOL', num: '02' },
    more: { big: ['MORE OF', 'ME'], small: 'ABOUT, SIDE QUESTS, SAY HI', smallPhone: 'ABOUT, ART, SAY HI', num: '03' }
  };

  function dividerLines(id, phone) {
    var d = DIVIDERS[id];
    var small = id === 'work' ? 'CASE STUDIES (' + CASES.length + ')' : phone ? d.smallPhone : d.small;
    var lines = phone
      ? [{ t: d.big[0], h: 'left', v: 'top', row: 0 }, { t: d.big[1], h: 'left', v: 'top', row: 1 }]
      : [{ t: d.big[0] + ' ' + d.big[1], h: 'left', v: 'top', row: 0 }];
    lines.push({ t: small, h: 'left', v: 'bottom', row: 0, scale: 0.5 });
    lines.push({ t: d.num, h: 'right', v: 'top', row: 0, scale: phone ? 0.5 : 1 });
    return lines;
  }

  // the timeline's spine cells: a job's year beside it on the spine
  // ("yr-job-1"), and the way to the whole CV where the spine ends
  var YEAR = 'yr-';
  var DOOR = 'cv-full';

  // the biggest dots, up to max, at which a band's words fit the room
  // between its pads: every line, and a title with the number on its row
  // clear of it (a 320px phone has room for less than the usual size)
  function fitLabel(lines, room, max) {
    var cols = window.pixelWordCols;
    if (typeof cols !== 'function') return max;
    for (var ps = max; ps > 2; ps--) {
      var ok = true, left = {}, right = {};
      lines.forEach(function (l) {
        var w = cols(l.t) * Math.max(2, Math.round(ps * (l.scale || 1)));
        var key = l.v + (l.row || 0), side = l.h === 'right' ? right : left;
        if (w > room) ok = false;
        side[key] = Math.max(side[key] || 0, w);
      });
      Object.keys(right).forEach(function (k) {
        if ((left[k] || 0) + right[k] + 3 * ps > room) ok = false;
      });
      if (ok) return ps;
    }
    return 2;
  }

  function defFor(id, lay) {
    // the cards' own padding (css: space-4, space-3 on a phone), so the
    // pixel words share their edge
    var inner = lay.phone ? 16 : 24;
    if (DIVIDERS[id]) {
      // the pixel words stay a size below the pitch's headline
      var padL = Math.round(lay.z0 * lay.cw) + inner;
      var padR = Math.round((lay.cols - lay.z0 - lay.Z) * lay.cw) + inner;
      var lines = dividerLines(id, lay.phone);
      return {
        id: id, kind: 'nav', lines: lines,
        labelMax: fitLabel(lines, lay.w - padL - padR, lay.phone ? 5 : 6),
        padL: padL, padR: padR,
        padY: lay.phone ? 16 : Math.round(clamp(lay.cw * 0.13, 16, 26))
      };
    }
    if (id.indexOf(YEAR) === 0) {
      // the year in big dots, the end of the stint small under it, level
      // with the job's own first line. A phone's spine is one narrow column:
      // plain there, the years are in the cells
      var job = els[id.slice(YEAR.length)];
      var yr = job ? job.dataset.year || '' : '', until = job ? job.dataset.until || '' : '';
      return {
        id: id, kind: 'nav', labelMax: 5, padL: inner, padY: inner,
        lines: lay.phone || !yr ? [] : [
          { t: yr, h: 'left', v: 'top', row: 0 },
          { t: until, h: 'left', v: 'top', row: 1, scale: 0.5 }
        ]
      };
    }
    if (id === DOOR) {
      // a door that works like a card: under the pointer the panel stays
      // and red runs round its frame (setTileHover, see wire)
      return {
        id: id, kind: 'nav', labelMax: lay.phone ? 4 : 5, padL: inner, padY: lay.phone ? 12 : inner,
        lines: [
          { t: 'VIEW FULL CV', h: 'left', v: 'top', row: 0 },
          { t: 'PDF', h: 'left', v: 'bottom', row: 0, scale: 0.5 }
        ]
      };
    }
    // every cell that holds words sits on the panel grey, a step darker
    // than the art's paper; the cards answer the pointer. The corners and
    // the links at the foot stay on the paper
    if (CARDS.indexOf(id) !== -1) return { id: id, kind: 'text', panel: true, hover: true };
    if (isPanel(id)) return { id: id, kind: 'text', panel: true };
    return { id: id, kind: 'text' };
  }

  function isPanel(id) {
    return id === 'hero' || id === 'wip' || CARDS.indexOf(id) !== -1 || JOBS.indexOf(id) !== -1;
  }

  // the soft sheet for the engine: the lattice and the frames in the CSS's
  // greys instead of ink, the cells with words (the bands and the spine
  // too) on the panel grey, and the art's shading about a third as strong
  // as its lines, so the page reads soft and bright and the words lead
  function softTune() {
    var t = { PANEL: PANEL, NAV_PANEL: true, HATCH_MIX: 0.35 };
    var line = token('--line'), frame = token('--frame');
    if (line) t.LINE = line;
    if (frame) t.FRAME = frame;
    return t;
  }

  /* ---- the headline ------------------------------------------------------
     The pitch's sentence as a dot-matrix display, as big as the first
     screen lets it be, up to HEAD_PS_MAX (bigger reads as shouting, not as
     a title): the h1 gets the display's box, the canvas draws the dots in
     it (measureMarks). The h1 names its line sets (data-lines, then
     data-lines-narrow): the first is the sentence as it should read, and a
     later one takes over only when its dots come out HEAD_SWITCH times as
     big, which in practice means a phone's narrow column. One pixel more is
     not worth a taller stack. The display spans the cell's width; the words
     sit in its middle, HEAD_MARGIN unlit rows above and below them. */
  var HEAD_PS_MIN = 3, HEAD_PS_MAX = 8, HEAD_GAP = 3, HEAD_MARGIN = 2;
  var HEAD_SWITCH = 1.25;
  var HEAD_LIGHT_MS = 1500; // a slower switch-on than a card's number
  var headFit = null;

  function fitHeadline(cs, cw, maxRows) {
    var hero = els.hero, head = hero && hero.querySelector('.hero-title');
    headFit = null;
    if (!head || typeof window.pixelWordCols !== 'function') return;
    head.style.width = '';
    head.style.height = '';
    var sets = ['data-lines', 'data-lines-narrow'].map(function (a) {
      return (head.getAttribute(a) || '').split('|').filter(Boolean);
    }).filter(function (s) { return s.length; });
    if (!sets.length) return;
    // the cell without the headline: what the rest of it needs
    var s = hero.style, ow = s.width, oh = s.height;
    s.width = Math.floor(cs * cw) - 1 + 'px';
    s.height = 'auto';
    head.style.height = '0px';
    var st = window.getComputedStyle(hero);
    var inner = hero.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight);
    var room = maxRows * cw - 4 - hero.offsetHeight;
    s.width = ow;
    s.height = oh;
    var best = null;
    sets.forEach(function (lines) {
      var w = Math.max.apply(null, lines.map(window.pixelWordCols));
      var rows = lines.length * 7 + (lines.length - 1) * HEAD_GAP + 2 * HEAD_MARGIN;
      var ps = Math.min(HEAD_PS_MAX, Math.floor(inner / (w + 2)), Math.floor(room / rows));
      if (!best || ps >= best.ps * HEAD_SWITCH) best = { lines: lines, ps: ps, rows: rows };
    });
    best.ps = Math.max(HEAD_PS_MIN, best.ps);
    best.cols = Math.floor(inner / best.ps);
    head.style.width = best.cols * best.ps + 'px';
    head.style.height = best.rows * best.ps + 'px';
    headFit = best;
  }

  /* ---- composing ------------------------------------------------------- */

  // the lattice for this width
  function columns(w) {
    if (w < 700) {
      var pc = clamp(Math.round(w / 40), 8, 18);
      return { cols: pc, cw: w / pc, phone: true };
    }
    var cols = clamp(Math.max(6, Math.round(w / 190)), 6, 16);
    return { cols: cols, cw: w / cols, phone: false };
  }

  // the content zone: whole columns of art on both sides, centred (same
  // parity as the lattice, so it can be). On a big screen it stops at six or
  // seven columns, with art all around it
  function zoneFor(C, phone) {
    var Z = C - 2;
    if (!phone) while (Z > 7 || (Z > 6 && C % 2 === 0)) Z -= 2;
    return { z0: (C - Z) / 2, Z: Z };
  }

  // whole rows a cell needs for its content at this column span
  function rowsFor(id, cs, cw, min) {
    var el = els[id];
    if (!el) return min || 1;
    var s = el.style, ow = s.width, oh = s.height;
    s.width = Math.floor(cs * cw) - 1 + 'px';
    s.height = 'auto';
    var h = el.offsetHeight;
    s.width = ow;
    s.height = oh;
    return Math.max(min || 1, Math.ceil((h + 2) / cw));
  }

  // cells on a grid of lattice cells. place() takes the first row at or
  // below minRow where the cell is free and shares no edge with another
  // (corners may meet); members of one group, and the friends named, may
  // touch it.
  function packer(cols) {
    var grid = [];
    function at(r, c) { return r >= 0 && grid[r] ? grid[r][c] : null; }
    function fits(c0, r0, cs, rs, group) {
      if (c0 < 0 || c0 + cs > cols || r0 < 0) return false;
      for (var r = r0 - 1; r <= r0 + rs; r++) {
        for (var c = c0 - 1; c <= c0 + cs; c++) {
          if (c < 0 || c >= cols) continue;
          var edgeR = r === r0 - 1 || r === r0 + rs;
          var edgeC = c === c0 - 1 || c === c0 + cs;
          if (edgeR && edgeC) continue;
          var who = at(r, c);
          if (!who) continue;
          var inside = !edgeR && !edgeC;
          if (inside || !group || group.indexOf(who) === -1) return false;
        }
      }
      return true;
    }
    function mark(id, c0, r0, cs, rs) {
      for (var r = r0; r < r0 + rs; r++) {
        grid[r] = grid[r] || [];
        for (var c = c0; c < c0 + cs; c++) grid[r][c] = id;
      }
      return { id: id, c0: c0, r0: r0, cs: cs, rs: rs, r1: r0 + rs };
    }
    return {
      // chrome sits where it sits
      put: mark,
      // members: [{ id, dc, dr, cs, rs }] relative to the group's corner;
      // friends: cells already placed that the group may touch
      place: function (members, c0, minRow, friends) {
        var ids = members.map(function (m) { return m.id; }).concat(friends || []);
        var w = 0;
        members.forEach(function (m) { w = Math.max(w, m.dc + m.cs); });
        c0 = clamp(c0, 0, Math.max(0, cols - w));
        for (var r = Math.max(0, minRow); ; r++) {
          var ok = members.every(function (m) {
            return fits(c0 + m.dc, r + m.dr, m.cs, m.rs, ids);
          });
          if (ok) {
            return members.map(function (m) {
              return mark(m.id, c0 + m.dc, r + m.dr, m.cs, m.rs);
            });
          }
        }
      },
      rows: function () { return grid.length; }
    };
  }

  function compose(w) {
    var L = columns(w), C = L.cols, cw = L.cw, phone = L.phone;
    var zn = zoneFor(C, phone), z0 = zn.z0, Z = zn.Z;
    var P = packer(C);
    var rects = [];
    // rows of art between one thing and the next
    var gap = phone ? 2 : 1;
    function keep(list) {
      list.forEach(function (r) { rects.push(r); });
      return list[0];
    }
    function one(id, c0, minRow, cs, rs, friends) {
      return keep(P.place([{ id: id, dc: 0, dr: 0, cs: cs, rs: rs }], c0, minRow, friends));
    }
    function band(id, minRow) {
      return one(id, 0, minRow, C, phone ? Math.max(3, Math.round(150 / cw)) : 1);
    }

    // cards in reading order, zig-zagging from one side of the zone to the
    // other (where two fit side by side with a column of art between, the
    // second of a pair goes on the far side, and each pair a column over).
    // solo: one card at a time, each starting a row of art below the last
    // one's foot, so they come into view one by one as the page scrolls
    // (the case studies). Otherwise the second of a pair starts a row below
    // the first one's top (the rest of me). A phone stacks them down the
    // middle.
    function cards(ids, minRow, solo) {
      // a card alone gets the room to show its picture: about 540px, and
      // always a column of the zone left over to zig-zag in
      var cs = phone ? Z : solo ? clamp(Math.round(540 / cw), 2, Z - 1) : Math.min(Z, 2 * cw >= 300 ? 2 : 3);
      var slack = Z - 2 * cs - 1;
      var last = null, next = minRow;
      ids.forEach(function (id, i) {
        var c0 = z0;
        if (!phone && slack >= 0) {
          c0 = z0 + (Math.floor(i / 2) % 2 ? slack : 0) + (i % 2 ? cs + 1 : 0);
        } else if (!phone) {
          c0 = i % 2 ? z0 + Z - cs : z0;
        }
        // each card as tall as its own words: no two sit level, so there
        // is nothing to line up, and a short one keeps no empty rows
        last = one(id, c0, next, cs, rowsFor(id, cs, cw, 2));
        next = phone || solo ? last.r1 + gap : last.r0 + 1;
      });
      return last;
    }
    // a cell after a run of cards: on the side the last card left free,
    // beside it, or under it after a row of art when the run was solo
    function after(id, prev, cs, solo) {
      var c0 = phone ? z0 : (prev.c0 > z0 ? z0 : z0 + Z - cs);
      return one(id, c0, phone || solo ? prev.r1 + gap : prev.r0 + 1, cs, rowsFor(id, cs, cw, 1));
    }

    // the short CV: one column of ink down the left (the spine), each job a
    // cell beside it. A job's year cell runs on past its job down to the
    // next one, so the spine is unbroken while art sits between the jobs;
    // it ends in the door to the whole CV, as wide as the timeline. On a
    // big screen the timeline is four columns, in the middle of the zone.
    function timeline(minRow) {
      var T = phone ? Z : Math.min(Z, 4);
      var c0 = phone ? z0 : z0 + Math.floor((Z - T) / 2);
      var row = minRow, spine = null, end = null;
      JOBS.forEach(function (id) {
        var rs = rowsFor(id, T - 1, cw, phone ? 2 : 1);
        var got = P.place([
          { id: YEAR + id, dc: 0, dr: 0, cs: 1, rs: rs + gap },
          { id: id, dc: 1, dr: 0, cs: T - 1, rs: rs }
        ], c0, row, spine ? [spine] : null);
        keep(got);
        spine = got[0].id;
        row = got[0].r1;
        end = got[0];
      });
      if (els[DOOR]) {
        end = one(DOOR, c0, row, T, phone ? Math.max(2, Math.round(80 / cw)) : 1, spine ? [spine] : null);
      }
      return end;
    }

    // the menu's rows at a span, measured as it will sit in its corner (a
    // narrow one stacks its links down its edge), not as the docked strip
    function menuRows(cs, min) {
      var m = els.menu;
      if (!m) return min;
      var docked = m.classList.contains('is-docked');
      m.classList.remove('is-docked');
      m.classList.toggle('is-narrow', cs * cw < 260);
      var rs = rowsFor('menu', cs, cw, min);
      m.classList.toggle('is-docked', docked);
      return rs;
    }

    // the corners
    var chromeRows = 1;
    if (phone) {
      var wc = Math.ceil(C / 2), mc = C - wc;
      chromeRows = Math.max(rowsFor('wordmark', wc, cw, 2), menuRows(mc, 2));
      keep([P.put('wordmark', 0, 0, wc, chromeRows)]);
      keep([P.put('menu', wc, 0, mc, chromeRows)]);
    } else {
      // on a fine lattice the stacked links can need a second row
      keep([P.put('wordmark', 0, 0, 2, 1)]);
      keep([P.put('menu', C - 1, 0, 1, menuRows(1, 1))]);
    }

    // the pitch fills the zone, centred in the first screen, and stays
    // inside it: its headline is as big as the rows under the corners allow
    // (right under the corners on a phone)
    var hw = Z;
    var screenRows = (window.innerHeight || 800) / cw;
    var top = phone ? chromeRows + 1 : 1;
    fitHeadline(hw, cw, Math.max(2, Math.floor(screenRows) - top - (phone ? 1 : 0)));
    var hr = rowsFor('hero', hw, cw, 2);
    var heroRow = phone ? top : Math.max(1, Math.floor((screenRows - hr) / 2));
    var hero = one('hero', z0, heroRow, hw, hr, ['wordmark', 'menu']);

    // 01: the work, one case at a time
    var work = band('work', hero.r1 + gap);
    var last = cards(CASES, work.r1 + gap, true);
    // the work in progress is a footnote to the four: a wide, low strip
    if (els.wip) last = after('wip', last, phone ? Z : Math.min(Z, 4), true);

    // 02: the short CV, as a timeline
    if (els.cv && JOBS.length) {
      var cv = band('cv', P.rows() + gap);
      timeline(cv.r1 + gap);
    }

    // 03: more of me, built like the work, then the other ways to find me
    var more = band('more', P.rows() + gap);
    last = cards(MORE, more.r1 + gap);
    if (els.contact) last = after('contact', last, phone ? Z : Math.min(Z, 3));

    // art under the last cell, so the sheet ends in the artwork
    var R = P.rows() + gap;
    var lay = { w: w, cols: C, cw: cw, phone: phone, z0: z0, Z: Z };
    var defs = rects.map(function (rc) {
      var d = defFor(rc.id, lay);
      d.spanFrac = { x0: rc.c0 / C, y0: rc.r0 / R, x1: (rc.c0 + rc.cs) / C, y1: (rc.r0 + rc.rs) / R };
      return d;
    });
    lay.rows = R;
    lay.height = Math.round(R * cw);
    lay.defs = defs;
    lay.rects = rects;
    return lay;
  }

  /* ---- the sheet -------------------------------------------------------- */

  var layoutNow = null;
  function sheetWidth() {
    return stage.clientWidth || document.documentElement.clientWidth;
  }
  function layout() {
    var w = sheetWidth();
    if (!layoutNow || layoutNow.w !== w) layoutNow = compose(w);
    return layoutNow;
  }
  // the canvas is as tall as the composition; the engine notices the new
  // size itself and rebuilds onto it
  function sizeSheet() {
    var lay = layout();
    stage.style.height = lay.height + 'px';
    // a scrollbar that just appeared takes width: settle once more
    if (sheetWidth() !== lay.w) {
      lay = layout();
      stage.style.height = lay.height + 'px';
    }
    return lay;
  }

  function tileById(id) {
    if (!sketch) return null;
    return sketch.getTiles().filter(function (t) { return t.id === id; })[0] || null;
  }

  // where each cell sits on the sheet, as the engine last placed it. The
  // first placing happens inside createGridSketch, before it has returned,
  // so this, not the sketch, is what the first jump to an anchor reads.
  var cellRects = {};
  var placedOnce = false;

  function placeCells(rects) {
    // build + resize only, never per frame; transform = no layout shift
    var placed = {};
    cellRects = {};
    rects.forEach(function (r) {
      cellRects[r.id] = r;
      var el = els[r.id];
      if (!el) return;
      placed[r.id] = true;
      el.style.transform = 'translate(' + r.x + 'px,' + r.y + 'px)';
      el.style.width = r.w + 'px';
      el.style.height = r.h + 'px';
      el.classList.add('is-placed');
      // a one-column cell (the menu) stacks its links
      el.classList.toggle('is-narrow', r.w < 260);
    });
    Object.keys(els).forEach(function (id) {
      if (!placed[id]) els[id].classList.remove('is-placed');
    });
    // a phone's timeline shows the years in its cells (see defFor)
    stage.classList.toggle('sheet-phone', !!(layoutNow && layoutNow.phone));
    document.body.classList.add('tiles-ready');
    land();
    measureMarks();
    spy();
    if (!placedOnce) {
      placedOnce = true;
      // arriving: the reveal starts when the ink has gone (onArrived)
      if (!arriveNow) watchReveal(-1);
    }
  }

  /* ---- the displays -------------------------------------------------------
     Each card's result is drawn by the engine as a small dot-matrix display,
     in the artwork's own squares, in the box where the number stands. The
     CSS gives that box the display's height (nine dots); the dot size is
     read back from it. The number stays in the page as transparent text,
     for screen readers and copying, and shows as type whenever the engine
     cannot draw it (no engine, or a character the pixel face lacks).
     A box marked data-led is a whole panel of dots with its words in the
     middle ("Say hi" has one for a picture). */
  function measureMarks() {
    if (!sketch || typeof sketch.setTileMarks !== 'function') return;
    CARDS.forEach(function (id) {
      var el = els[id];
      if (!el || !el.classList.contains('is-placed')) return;
      var cr = el.getBoundingClientRect();
      var marks = [];
      var num = el.querySelector('.case-result strong');
      if (num) {
        var nr = num.getBoundingClientRect();
        marks.push({ t: num.textContent, x: nr.left - cr.left, y: nr.top - cr.top, ps: Math.floor(nr.height / 9) });
      }
      var led = el.querySelector('[data-led]');
      if (led) {
        var lr = led.getBoundingClientRect();
        var words = led.getAttribute('data-led');
        // the words fill about four fifths of the panel's width
        var ps = Math.max(4, Math.floor(0.8 * lr.width / (words.length * 6)));
        var cols = Math.floor((lr.width - 2) / ps), rows = Math.floor((lr.height - 2) / ps);
        marks.push({
          t: words, ps: ps, cols: cols, rows: rows,
          x: lr.left - cr.left + Math.floor((lr.width - cols * ps) / 2),
          y: lr.top - cr.top + Math.floor((lr.height - rows * ps) / 2)
        });
      }
      var n = sketch.setTileMarks(id, marks);
      el.classList.toggle('has-led', marks.length > 0 && n === marks.length);
    });
    // the pitch's headline: one display of several lines, in the box
    // fitHeadline gave the h1
    var hero = els.hero, head = hero && hero.querySelector('.hero-title');
    if (head && headFit && hero.classList.contains('is-placed')) {
      var cr = hero.getBoundingClientRect(), hr = head.getBoundingClientRect();
      // floored: the engine keeps a display as far from the cell's right
      // edge as from its left, and the box is centred, so a half pixel
      // rounded up would cost the dots a size
      var n = sketch.setTileMarks('hero', [{
        lines: headFit.lines, ps: headFit.ps, cols: headFit.cols, rows: headFit.rows,
        gap: HEAD_GAP, ms: HEAD_LIGHT_MS,
        x: Math.floor(hr.left - cr.left), y: Math.floor(hr.top - cr.top)
      }]);
      hero.classList.toggle('has-led', n === 1);
    }
  }

  /* ---- landing where the visitor meant to ----------------------------------
     The page is only this tall once it is composed, so the browser's own
     anchor jump and scroll restore both happen too early. They are done here,
     once, unless the visitor has already started scrolling. */
  var landed = false, touched = false;
  ['wheel', 'touchstart', 'keydown'].forEach(function (type) {
    window.addEventListener(type, function () { touched = true; }, { once: true, passive: true });
  });
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.addEventListener('pagehide', function () {
    try { sessionStorage.setItem('home-scroll', String(Math.round(window.scrollY))); } catch (e) { /* fine */ }
  });

  function anchorY(id) {
    var t = cellRects[id] || tileById(id);
    if (!t) return null;
    // the cell lands a little below the top edge, with art above it and
    // room for the docked menu
    return Math.max(0, t.y + stage.offsetTop - Math.round(Math.min(t.h, 180) / 3));
  }

  function land() {
    if (landed) return;
    landed = true;
    var y = null;
    var saved = null;
    try {
      saved = sessionStorage.getItem('home-scroll');
      sessionStorage.removeItem('home-scroll');
    } catch (e) { /* private mode */ }
    var nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
    var again = nav && (nav.type === 'back_forward' || nav.type === 'reload');
    if (again && saved !== null) y = Number(saved);
    else if (location.hash.length > 1) y = anchorY(location.hash.slice(1));
    if (y !== null && !touched) window.scrollTo(0, y);
  }

  /* ---- the opening and the reveal -------------------------------------------
     When the ink has retreated, the pitch's frame lights red round its edge
     (the engine) and its headline lights dot by dot (the engine's display),
     then its button switches on under covers of the cell's own grey.
     Everything else switches on the first time it rises into view, the way
     the pixel words in the bands do. */
  var arriveNow = false;
  var opened = false;

  function opening() {
    var hero = els.hero;
    if (!hero || !window.pixelReveal || reduced || paused()) return;
    var r = hero.getBoundingClientRect();
    if (r.bottom < 0 || r.top > (window.innerHeight || 800)) return; // reloaded further down
    var parts = [['.hero-cta', 'text', 1100]];
    // a headline the display could not draw shows as type, lit like a head
    if (!hero.classList.contains('has-led')) parts.unshift(['.hero-title', 'head', 160]);
    parts.forEach(function (s) {
      var el = hero.querySelector(s[0]);
      if (el) window.pixelReveal.play(el, { host: hero, kind: s[1], delay: s[2], base: PANEL });
    });
    if (sketch && sketch.introTile) sketch.introTile('hero');
    hero.classList.add('is-opening');
  }

  function revealParts() {
    var parts = [];
    REVEAL.forEach(function (id) {
      var cell = els[id];
      if (!cell || !cell.classList.contains('is-placed')) return;
      // the covers are the cell's own colour: the panel grey, or the paper
      var base = isPanel(id) ? PANEL : undefined;
      [].forEach.call(cell.children, function (ch) {
        // the engine lights its own displays
        if (ch.matches('noscript, .rv-cover, [data-led]')) return;
        if (ch.matches('.case-result')) {
          var label = ch.querySelector('span');
          if (label) parts.push({ el: label, host: cell, kind: 'text', base: base });
          return;
        }
        var kind = ch.matches('.work-shot') ? 'picture' : ch.matches('h2, h3, .hi-mail') ? 'head' : 'text';
        parts.push({ el: ch, host: cell, kind: kind, base: base });
      });
    });
    return parts;
  }

  // visibleDelay: what is already on screen lights up after this long
  // (after an arrival), or stays as it is (-1)
  function watchReveal(visibleDelay) {
    if (!window.pixelReveal || reduced || paused()) return;
    window.pixelReveal.watch(revealParts(), { visibleDelay: visibleDelay });
  }

  function arrived() {
    // a slow first load: the head script may have shown the page already,
    // and covering words that are already there would flash them
    var hidden = document.documentElement.classList.contains('arriving');
    if (!opened && cellRects.hero) {
      opened = true;
      if (hidden) opening();
      watchReveal(hidden ? 700 : -1);
    }
    document.documentElement.classList.remove('arriving');
  }

  /* ---- the menu follows the page ---------------------------------------------
     Its links are the page's sections. Once the corner it lives in has
     scrolled away it docks to the top of the window, and the section on
     screen is marked: the last one whose top has passed 40% of the screen
     (the last one, too, once the page cannot scroll further). */
  var menu = els.menu;
  var spyLinks = menu ? [].slice.call(menu.querySelectorAll('a[href^="#"]')) : [];
  var spyQueued = 0;

  function spy() {
    if (!menu) return;
    var y = window.scrollY || window.pageYOffset || 0;
    var vh = window.innerHeight || 800;
    var top = stage.offsetTop;
    var mr = cellRects.menu;
    var docked = !!mr && y > top + mr.y + mr.h;
    if (docked !== menu.classList.contains('is-docked')) {
      menu.classList.toggle('is-docked', docked);
      document.body.classList.toggle('menu-docked', docked);
    }
    var current = null;
    SECTIONS.forEach(function (id) {
      var r = cellRects[id];
      if (r && top + r.y <= y + vh * 0.4) current = id;
    });
    if (SECTIONS.length && y + vh >= document.documentElement.scrollHeight - 4 && y > 0) {
      current = SECTIONS[SECTIONS.length - 1];
    }
    spyLinks.forEach(function (a) {
      var on = a.getAttribute('href') === '#' + current;
      if (on) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    });
  }

  window.addEventListener('scroll', function () {
    if (spyQueued) return;
    spyQueued = requestAnimationFrame(function () { spyQueued = 0; spy(); });
  }, { passive: true });

  /* ---- the engine ------------------------------------------------------- */

  var sketch = null;

  function start() {
    if (sketch) return;
    // the head script may already have given up waiting and shown the page
    arriveNow = document.documentElement.classList.contains('arriving') && !reduced && !paused();
    sizeSheet();
    try {
      sketch = window.createGridSketch(host, {
        mode: 'landing',
        seed: 20260706,
        cull: true,
        cols: function () { return layout().cols; },
        rows: function () { return layout().rows; },
        tiles: function () { return layout().defs; },
        density: coarse ? 'low' : 'default',
        touch: coarse,
        // the dark sheet: the art's shading well under its lines
        tune: DARK ? { DARK: true, HATCH_MIX: 0.4 } : softTune(),
        reducedMotion: reduced,
        buildIn: !reduced && !arriveNow,
        arrive: arriveNow,
        onArrived: arrived,
        onTiles: placeCells
      });
    } catch (err) {
      // no p5, engine crash: the static CSS layout takes over
      stage.style.height = '';
      document.documentElement.classList.remove('arriving');
      document.documentElement.classList.add('engine-failed');
      return;
    }
    window.__grid = sketch; // debug handle, and the sound reads cells from it
    wire();
    // the first placing ran inside createGridSketch, before there was a
    // sketch to hand the numbers to
    measureMarks();
  }

  // the cells are measured in the page's own type: compose once the web
  // font is in, but never wait long for it. Asking for each weight starts
  // the downloads now instead of whenever the hidden cells get laid out.
  var fontsIn = null;
  if (document.fonts && document.fonts.load) {
    fontsIn = Promise.all(['400', '500', '700', '900'].map(function (wt) {
      return document.fonts.load(wt + ' 16px Satoshi');
    })).then(function () { return document.fonts.ready; }, function () { return null; });
  }
  if (fontsIn) {
    var go = setTimeout(start, 700);
    fontsIn.then(function () {
      if (!sketch) { clearTimeout(go); start(); return; }
      // the font came late: measure again; a new height rebuilds the sheet,
      // new spans at the same height need asking for
      var before = JSON.stringify(layoutNow && layoutNow.rects);
      layoutNow = null;
      var h0 = stage.style.height;
      var lay = sizeSheet();
      if (JSON.stringify(lay.rects) !== before && stage.style.height === h0) sketch.regenerate();
      // the same cells can still hold their words a few px higher or lower
      measureMarks();
    });
  } else {
    start();
  }

  // a new width recomposes; a new height alone (a phone's URL bar) does not
  var resizeQueued = 0;
  window.addEventListener('resize', function () {
    if (resizeQueued || !sketch) return;
    resizeQueued = requestAnimationFrame(function () {
      resizeQueued = 0;
      if (!layoutNow || sheetWidth() !== layoutNow.w) sizeSheet();
    });
  });

  // restored from the back-forward cache mid-sweep: start the sheet fresh
  window.addEventListener('pageshow', function (ev) {
    if (ev.persisted) window.location.reload();
  });

  /* ---- hover, focus, links ------------------------------------------------ */

  function wire() {
    // a card lights its frame: the engine's tile hover, so the art draws
    // the response
    CARDS.forEach(function (id) {
      var el = els[id];
      if (!el) return;
      if (!coarse) {
        el.addEventListener('pointerenter', function () { sketch.setTileHover(id); });
        el.addEventListener('pointerleave', function () { sketch.setTileHover(null); });
      }
      // focus implies the hover, so the dashed focus ring always has a
      // defined field to sit on
      el.addEventListener('focus', function () { sketch.setTileHover(id); });
      el.addEventListener('blur', function () { sketch.setTileHover(null); });
    });
    // the door to the whole CV answers the same way
    var door = els[DOOR];
    if (door) {
      if (!coarse) {
        door.addEventListener('pointerenter', function () { sketch.setTileHover(DOOR); });
        door.addEventListener('pointerleave', function () { sketch.setTileHover(null); });
      }
      door.addEventListener('focus', function () { sketch.setTileHover(DOOR); });
      door.addEventListener('blur', function () { sketch.setTileHover(null); });
    }

    stage.addEventListener('click', function (ev) {
      var a = ev.target.closest && ev.target.closest('a[href]');
      if (!a || ev.defaultPrevented || ev.button !== 0 ||
          ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
      if (a.target === '_blank') return;
      var href = a.getAttribute('href') || '';

      // in-page stops glide (or jump, under reduced motion)
      if (href.charAt(0) === '#') {
        var y = anchorY(href.slice(1));
        if (y === null) return;
        ev.preventDefault();
        window.scrollTo({ top: y, behavior: reduced ? 'auto' : 'smooth' });
        if (history.replaceState) history.replaceState(null, '', href);
        return;
      }
      // the name on its own page goes back to the top
      if (a.getAttribute('aria-current') === 'page') {
        ev.preventDefault();
        window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
        return;
      }
      var url;
      try { url = new URL(a.href, location.href); } catch (e) { return; }
      if (url.origin !== location.origin || !/^https?:$/.test(url.protocol)) return;

      // exit gesture: ink spreads from the click until the screen is
      // consumed, then the next page retreats it
      ev.preventDefault();
      document.body.classList.add('leaving');
      try { sessionStorage.setItem('grid-mold', '1'); } catch (e) { /* fine */ }
      var r = host.getBoundingClientRect();
      var origin = null;
      if (ev.detail > 0) {
        origin = { x: ev.clientX - r.left, y: ev.clientY - r.top };
      } else {
        var cell = a.closest('[data-cell]');
        var t = cell && tileById(cell.dataset.cell);
        if (t) origin = { x: t.x + t.w / 2, y: Math.max(t.y, -r.top) + Math.min(t.h, window.innerHeight) / 2 };
      }
      sketch.sweepOut(origin, function () { window.location.href = a.href; });
    });
  }
})();
