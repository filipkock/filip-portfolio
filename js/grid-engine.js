/* ==========================================================================
 * grid-engine.js - parametric lattice grid engine (p5 instance mode)
 *
 * Contract:
 *   window.createGridSketch(container, opts) -> handle
 *
 *   opts: {
 *     seed: Number (required, deterministic output per seed),
 *     mode: 'landing' | 'strip' | 'card',
 *     animate: true | false | 'hover',
 *     tiles: [{id, kind?, spanFrac?}], (kind 'nav' (default) | 'text' | 'photo';
 *                                      spanFrac {x0,y0,x1,y1} places any kind
 *                                      explicitly, snapped to the lattice -
 *                                      photo cells require it)
 *     reducedMotion, touch: Boolean,  (env detected by the page layer)
 *     density: 'default' | 'low',
 *     buildIn: Boolean, variant: String (card flavor preset),
 *     interactive: Boolean (default true),
 *     rows: Number | Function -> Number (optional: an exact lattice row
 *           count instead of the one derived from the height; a page that
 *           composes a sheet taller than the screen sizes it in rows),
 *     cols: Number | Function -> Number (optional, the same for columns: a
 *           page that composes its own lattice says how many it used),
 *     cull: Boolean (the sheet is taller than the screen and scrolls with
 *           the page: only the band in view is updated and repainted, the
 *           rest keeps its last frame. The pointer, the mold and the field
 *           scale follow the screen, not the whole sheet. The field drifts
 *           gently while the page scrolls, see SCROLL_FLOW.),
 *     onTiles(rects): fired on build + resize ONLY; CSS px, container-relative,
 *                     rects include {id, kind, x, y, w, h},
 *     debug: Boolean, tune: {overrides}
 *   }
 *   tile defs may set hover: true on a 'text' tile: setTileHover(id) then
 *   reddens its frame, red running round it from where the pointer came in.
 *   On a soft sheet (NAV_PANEL) a nav tile answers the same way, so a door
 *   works like a card; elsewhere it turns over, a polarity wipe.
 *   A nav tile may set padL / padR / padY (px) to place its words away from
 *   its edges, e.g. a full-width band whose words line up with the content.
 *
 *   handle: { getTiles, setTileHover(id|null), setHover(bool), cellAt(x,y),
 *             setTileMarks(id, marks), introTile(id),
 *             regenerate(seed?), setDrift(mult), setDebug(bool),
 *             setFieldView(bool), destroy, p }
 *
 *   window.gridMotion = { paused(), set(bool) }
 *     One switch for every live sketch on the page, remembered across visits.
 *     Paused reads exactly like prefers-reduced-motion: the field stops
 *     drifting, the pointer stops rippling, and the sketches leave their
 *     animation loops, so the artwork is a still image.
 *
 * Design notes:
 *   - The composition is a uniform lattice with seeded merges; nav/text tiles
 *     ARE lattice spans, so chrome sits inside the artwork, never on top.
 *   - All textures are pure black line-work at fixed pitches, aligned to the
 *     global canvas origin, so splits/merges never make a texture jump.
 *   - Style changes crossfade through a centered window tween instead of
 *     popping between bands.
 *   - Tile base rects never move after build; hover swaps fill only.
 *   - Pointer is read from p5's window-level mouse tracking, so HTML overlay
 *     anchors do not break the ambient hover ripple.
 *   - The engine observes its container size itself (debounced rebuild).
 * ========================================================================== */
(function () {
  'use strict';

  /* ------------------------------------------------------------------ *
   * 0. motion switch - page-wide, remembered                            *
   * ------------------------------------------------------------------ *
   * Visitors can freeze the artwork (the switch next to the sound one).
   * The flag lives here rather than in the toggle's script because a
   * sketch has to know before its first frame: read late, the page would
   * animate in and then stop. Each live sketch registers a listener.     */
  var MOTION_KEY = 'grid-motion';
  var PAUSED = false;
  var listeners = [];

  try { PAUSED = localStorage.getItem(MOTION_KEY) === 'off'; } catch (e) { /* private mode */ }

  window.gridMotion = {
    paused: function () { return PAUSED; },
    set: function (on) {
      on = !!on;
      if (on === PAUSED) return;
      PAUSED = on;
      try { localStorage.setItem(MOTION_KEY, on ? 'off' : 'on'); } catch (e) { /* fine */ }
      for (var i = 0; i < listeners.length; i++) listeners[i]();
    }
  };

  /* ------------------------------------------------------------------ *
   * 1. TUNE - every constant that shapes the composition.               *
   * ------------------------------------------------------------------ */
  var TUNE = {
    // palette: cold, high contrast; textures do the shading
    PAPER: '#fafafa',
    INK: '#111111',
    PANEL: '#fafafa',         // content panels: the field's own paper, unless a sheet asks for a soft grey
    ACCENT: '#d71921',        // keep in step with --accent in css/style.css
    STROKE_PX: 1,
    // a soft sheet (every page: the CSS sets --line, see sheetTune) draws its
    // lattice in LINE, a dark grey instead of the ink, and the frames of the
    // cells that hold its words in FRAME, a step darker, so the content
    // leads. Those cells are filled with a PANEL a step darker than the
    // paper. NAV_PANEL: its nav tiles (the bands, the year spine, the doors)
    // rest on that panel with ink words and, under the pointer, keep it and
    // light their frame red like a card, instead of resting on ink and
    // turning over. Null: the ink.
    LINE: null,
    FRAME: null,
    NAV_PANEL: false,
    // the textures inside the art's cells are drawn HATCH_MIX of the way
    // from the ground to the line colour: the structure crisp, the shading
    // soft (1: full strength)
    HATCH_MIX: 1,
    // a dark sheet is the negative: INK is the ground, LINE_DARK draws the
    // lattice, FRAME_DARK the frames of the cells that hold words (a step
    // brighter), and every cell, panel or ink, is filled with the ground
    DARK: false,
    LINE_DARK: '#b4b4b4',
    FRAME_DARK: '#dcdcdc',

    // lattice
    CELL_TARGET_PX: 190,      // super-cell size the lattice aims for
    MERGE_P: 0.28,            // chance a lattice cell tries to merge a block
    NAV_SPAN: 2,              // nav tiles span NxN lattice cells (desktop)

    // field (values are post-remap 0..1)
    FIELD_FEATURE_FRAC: 0.35, // blob size as a fraction of min(w,h)
    FIELD_FEATURE_PX: 0,      // when > 0, overrides the fraction (strips)
    FBM_OCTAVES: 4,
    FBM_GAIN: 0.5,
    DIAG_SHEAR: 0.35,         // elongates features along the main diagonal
    DIAG_BIAS: 0.08,          // intensity flows corner to corner
    NOISE_REMAP_LO: 0.44,     // contrast stretch: fBm output is center-biased,
    NOISE_REMAP_HI: 0.74,     // asymmetric on purpose: most of the canvas stays calm
    DRIFT_PER_SEC: 0.012,     // visible but unhurried evolution

    // style bands: 0 EMPTY < 1 < 2 < 3 < 4, textures come from STYLE_LADDER
    T_B1: 0.50,
    T_B2: 0.62,
    T_B3: 0.74,
    T_B4: 0.86,
    REFINE_THRESHOLDS: [0.50, 0.74], // subdivide on silhouette + dense-core edge
    STYLE_LADDER: ['empty', 'lines', 'grid_m', 'grid_f', 'grid_x'],

    // texture pitches (px, aligned to the canvas origin)
    LINES_PITCH: 7,
    GRID_M_PITCH: 9,
    GRID_F_PITCH: 4.5,
    GRID_X_PITCH: 2.5,
    CHECKER_PITCH: 8,
    MAX_LINES_PER_CELL: 240,  // density cap: pitch doubles until under this

    // nav tiles: labels are a 5x7 pixel face built from grid squares;
    // hover is a left-to-right polarity wipe (ink cell -> paper cell)
    TILE_HOVER_EASE_MS: 140,
    TILE_LABEL_PS_MIN: 2,
    TILE_LABEL_PS_MAX: 10,

    // displays: on a scrolling sheet the pixel words and the dot-matrix
    // numbers switch on the first time they are on screen, dot by dot. A
    // case frame lights up round its edge from where the pointer came in.
    LIGHT_ON_MS: 900,
    LED_OFF: '#c9c9c9',       // an unlit dot on a panel (a small one)
    LED_OFF_INK: '#2e2e2e',   // an unlit dot on an ink tile
    FRAME_RUN_MS: 560,
    // the first thing a visitor sees: the pitch's frame lights red round
    // from its top-left corner, holds a moment, then settles back to ink
    INTRO_RUN_MS: 950,
    INTRO_HOLD_MS: 350,
    INTRO_FADE_MS: 700,

    // motion smoothing
    STYLE_TWEEN_MS: 280,      // crossfade window for band changes
    H_SPLIT_ENTER: 0.012,
    H_SPLIT_EXIT: 0.03,       // exit needs more margin than enter (Schmitt)
    SPLIT_MIN_DWELL_MS: 450,
    H_STYLE: 0.012,
    STYLE_MIN_DWELL_MS: 300,

    // structural caps
    MAX_DEPTH: 5,
    MIN_CELL_PX: 6,
    MAX_LEAVES_SOFT: 4500,
    MAX_LEAVES_HARD: 6000,
    DEGRADE_STEP_MS: 1000,
    DEGRADE_MAX: 3,
    DEGRADE_RECOVER_FRAC: 0.7,
    DEGRADE_RECOVER_CHECKS: 3,

    // hover energy: gentle attack, slow relax
    HOVER_RADIUS_PX: 170,
    HOVER_MAX_EXTRA_DEPTH: 2,
    ENERGY_ATTACK_TAU_MS: 120,
    ENERGY_DECAY_TAU_MS: 500,

    // environment
    MOBILE_MAX_W: 700,
    MOBILE_CELL_SCALE: 1.2,
    MOBILE_MAX_LEAVES: 2500,
    MOBILE_MAX_DEPTH: 4,
    RESIZE_DEBOUNCE_MS: 200,
    PIXEL_DENSITY_CAP: 2,
    CULL_MARGIN_FRAC: 0.25,   // culled sheet: work this much of a screen above and below the view
    // a culled sheet's field drifts against the page while it scrolls, so
    // scrolling plays the artwork, gently: at SCROLL_FLOW of the page's
    // speed, never faster than SCROLL_FLOW_MAX_PX_S, easing in and out. A
    // fast fling stays as calm as a slow read. (It was 0.3 with no limit:
    // the whole sheet flickered while scrolling.)
    SCROLL_FLOW: 0.06,
    SCROLL_FLOW_MAX_PX_S: 20,
    SCROLL_FLOW_TAU_MS: 500,
    DT_CLAMP_MS: 100,
    BUILD_IN_MS: 500,

    // page transition: ink spreads cell by cell from the click, mold-like,
    // until the sheet is black with paper grid lines; the destination page
    // starts in that state and the mold retreats to reveal it
    MOLD_OUT_MS: 700,
    MOLD_IN_MS: 600,
    MOLD_DIST_W: 0.62,        // wavefront: distance share of the threshold
    MOLD_NOISE_W: 0.38,       // organic fingers: noise share, scaled by distance
    MOLD_NOISE_PX: 130,       // finger size

    // card mode extras
    CARD_T_RETURN_TAU_MS: 400
  };

  // Mode presets narrow budgets and densities for small canvases.
  var MODES = {
    landing: {},
    strip: {
      CELL_TARGET_PX: 46,
      MERGE_P: 0.35,
      MAX_DEPTH: 3, MAX_LEAVES_SOFT: 1400, MAX_LEAVES_HARD: 2000,
      FIELD_FEATURE_PX: 220,  // strip height is too small for fractional sizing
      NOISE_REMAP_LO: 0.40, NOISE_REMAP_HI: 0.68, DIAG_BIAS: 0,
      HOVER_RADIUS_PX: 70,
      DRIFT_PER_SEC: 0.014
    },
    card: {
      CELL_TARGET_PX: 90,
      MERGE_P: 0.30,
      MAX_DEPTH: 5, MAX_LEAVES_SOFT: 800, MAX_LEAVES_HARD: 1200,
      FIELD_FEATURE_FRAC: 0.45,
      HOVER_RADIUS_PX: 90,
      DRIFT_PER_SEC: 0.02    // hover animation should visibly breathe
    }
  };

  // Variants: per-piece flavors, mostly for card thumbnails.
  var VARIANTS = {
    quadtree: {
      STYLE_LADDER: ['empty', 'grid_m', 'grid_f', 'checker', 'solid']
    },
    dither: {
      STYLE_LADDER: ['empty', 'grid_f', 'checker', 'checker', 'solid'],
      T_B1: 0.50, T_B2: 0.58, T_B3: 0.62, T_B4: 0.90,
      REFINE_THRESHOLDS: [0.50, 0.62]
    },
    flow: {
      STYLE_LADDER: ['empty', 'lines', 'grid_m', 'grid_f', 'solid'],
      DIAG_SHEAR: 0.85, FIELD_FEATURE_FRAC: 0.32, FBM_OCTAVES: 3
    },
    field: {
      STYLE_LADDER: ['empty', 'lines', 'grid_m', 'grid_x', 'solid'],
      FBM_OCTAVES: 3,
      T_B1: 0.50, T_B2: 0.60, T_B3: 0.70, T_B4: 0.78,
      REFINE_THRESHOLDS: [0.78]
    },
    blocks: {
      STYLE_LADDER: ['empty', 'grid_m', 'grid_f', 'solid', 'solid'],
      CELL_TARGET_PX: 120, MAX_DEPTH: 3,
      T_B1: 0.52, T_B2: 0.62, T_B3: 0.70, T_B4: 0.78,
      REFINE_THRESHOLDS: [0.52, 0.78]
    }
  };

  /* ------------------------------------------------------------------ *
   * 2. utils                                                            *
   * ------------------------------------------------------------------ */
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function easeOutCubic(t) { var u = 1 - t; return 1 - u * u * u; }

  function moldMaxDist(origin, p) {
    var ox = origin ? origin.x : p.width / 2, oy = origin ? origin.y : p.height / 2;
    var fx = Math.max(ox, p.width - ox), fy = Math.max(oy, p.height - oy);
    return Math.max(60, Math.sqrt(fx * fx + fy * fy));
  }

  function merge() {
    var out = {};
    for (var i = 0; i < arguments.length; i++) {
      var src = arguments[i];
      if (!src) continue;
      for (var k in src) if (Object.prototype.hasOwnProperty.call(src, k)) out[k] = src[k];
    }
    return out;
  }

  // the page's own greys: a page whose CSS sets --line (css/style.css does,
  // for every page) is a soft sheet, its lattice, frames and panels drawn in
  // the CSS's colours, so the artwork and the HTML never disagree and every
  // page reads like the start page. A page can still pass its own tune.
  function sheetTune() {
    var cs = null;
    try { cs = window.getComputedStyle(document.body || document.documentElement); } catch (e) { /* no DOM */ }
    if (!cs) return null;
    var get = function (name) { return (cs.getPropertyValue(name) || '').trim(); };
    var line = get('--line');
    if (!line) return null;
    var t = { LINE: line, NAV_PANEL: true, HATCH_MIX: 0.35 };
    var panel = get('--panel'), frame = get('--frame');
    if (panel) t.PANEL = panel;
    if (frame) t.FRAME = frame;
    return t;
  }

  /* ------------------------------------------------------------------ *
   * 3. noise - own seeded value-noise fBm.                              *
   *    p5's noise table is a module-level singleton shared across ALL   *
   *    instances, so p.noiseSeed() per sketch is unsafe on pages with   *
   *    many sketches (cards). This one is per-instance and exact.       *
   * ------------------------------------------------------------------ */
  function hash3(x, y, z, seed) {
    var h = seed | 0;
    h = Math.imul(h ^ x, 0x27d4eb2d);
    h = Math.imul(h ^ y, 0x165667b1);
    h = Math.imul(h ^ z, 0x9e3779b1);
    h ^= h >>> 15;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    return (h >>> 0) / 4294967296;
  }

  function fade(t) { return t * t * (3 - 2 * t); }

  function vnoise(x, y, z, seed) {
    var xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    var u = fade(x - xi), v = fade(y - yi), w = fade(z - zi);
    var c000 = hash3(xi, yi, zi, seed), c100 = hash3(xi + 1, yi, zi, seed);
    var c010 = hash3(xi, yi + 1, zi, seed), c110 = hash3(xi + 1, yi + 1, zi, seed);
    var c001 = hash3(xi, yi, zi + 1, seed), c101 = hash3(xi + 1, yi, zi + 1, seed);
    var c011 = hash3(xi, yi + 1, zi + 1, seed), c111 = hash3(xi + 1, yi + 1, zi + 1, seed);
    var x00 = c000 + (c100 - c000) * u, x10 = c010 + (c110 - c010) * u;
    var x01 = c001 + (c101 - c001) * u, x11 = c011 + (c111 - c011) * u;
    var y0 = x00 + (x10 - x00) * v, y1 = x01 + (x11 - x01) * v;
    return y0 + (y1 - y0) * w;
  }

  function makeFbm(seed, octaves, gain) {
    var n = Math.max(1, octaves | 0);
    return function (x, y, z) {
      var total = 0, amp = 1, freq = 1, norm = 0;
      for (var i = 0; i < n; i++) {
        total += amp * vnoise(x * freq, y * freq, z * freq, seed + i * 131);
        norm += amp;
        amp *= gain;
        freq *= 2;
      }
      return total / norm;
    };
  }

  /* ------------------------------------------------------------------ *
   * 4. field - remapped, sheared, biased scalar field with slow drift.  *
   * ------------------------------------------------------------------ */
  function makeField(fbm, cfg) {
    var t = 0;
    var flow = 0; // px the noise is shifted down the sheet (scroll flow)
    var k = 1 / cfg.featurePx;
    var span = 1 / (cfg.hi - cfg.lo);
    return {
      getT: function () { return t; },
      setT: function (v) { t = v; },
      advance: function (dtMs) { t += cfg.drift * dtMs / 1000; },
      getFlow: function () { return flow; },
      setFlow: function (v) { flow = v; },
      sample: function (x, y) {
        var yf = y + flow;
        var u = (x + cfg.shear * yf) * k + cfg.ox;
        var v = (yf + cfg.shear * x) * k + cfg.oy;
        var n = (fbm(u, v, t) - cfg.lo) * span;
        n += cfg.bias * ((x + y) / cfg.wph - 0.5);
        return n < 0 ? 0 : n > 1 ? 1 : n;
      }
    };
  }

  /* ------------------------------------------------------------------ *
   * 5. lattice - uniform grid + seeded merges; tiles claim spans first. *
   *    Tile spans get no roots at all: the chrome IS those cells.       *
   * ------------------------------------------------------------------ */
  function normLines(lines) {
    return (lines || []).map(function (l) {
      return {
        t: String(l.t).toUpperCase(),
        h: l.h === 'right' ? 'right' : 'left',
        v: l.v === 'bottom' ? 'bottom' : 'top',
        row: l.row | 0,
        scale: l.scale > 0 ? clamp(l.scale, 0.3, 1) : 1 // sub-line size, e.g. 0.5
      };
    });
  }

  function makeTile(def, c0, r0, cs, rs, cw, ch) {
    return {
      id: def.id,
      kind: def.kind === 'text' ? 'text' : def.kind === 'photo' ? 'photo' : 'nav',
      panel: !!def.panel, // content, not chrome: filled with PANEL
      // a text tile set in ink (the start page's pitch): its words are the
      // page's, in paper; its displays light paper dots on dark ones
      ink: def.kind === 'text' && !!def.ink,
      hoverable: def.kind === 'text' && !!def.hover, // frame answers setTileHover
      // a wide tile would otherwise shout: cap its label to match the others
      labelMax: def.labelMax > 0 ? def.labelMax : 0,
      // where its words sit, in px from its edges (null: the usual inset)
      padL: def.padL >= 0 ? def.padL : null,
      padR: def.padR >= 0 ? def.padR : null,
      padY: def.padY >= 0 ? def.padY : null,
      lines: normLines(def.lines),
      rect: {
        x: Math.round(c0 * cw), y: Math.round(r0 * ch),
        w: Math.round(cs * cw), h: Math.round(rs * ch)
      },
      span: { c0: c0, r0: r0, cs: cs, rs: rs },
      hovered: false,
      hoverT: 0,
      hoverFrom: 0, // where on the frame a lit frame starts (perimeter px)
      marks: null,  // dot-matrix displays inside a text tile (setTileMarks)
      intro: null,  // { at } while its first-load frame runs (introTile)
      anim: null // set by setTileState: eases the cell from one span to another
    };
  }

  // Nav tiles get one horizontal bin each (never overlapping); text cells pin
  // to the top-left (wordmark) and bottom-left (contact) lattice corners.
  // layout 'column' stacks nav tiles down one lattice column instead - the
  // same artwork read as an index (project pages).
  function placeTiles(defs, cols, rows, rng, T, stacked, cw, ch, layout) {
    var tiles = [];
    var navDefs = [], textDefs = [];

    // pass 1: an explicit spanFrac wins for EVERY kind - nav tiles placed
    // this way keep their labels and hover; photo cells require a span.
    // This pass consumes no rng, so auto-placed pages stay bit-identical.
    function snapSpan(def) {
      var f = def.spanFrac;
      var c0 = clamp(Math.round((f.x0 || 0) * cols), 0, cols - 1);
      var c1 = clamp(Math.round((f.x1 || 1) * cols), c0 + 1, cols);
      var r0 = clamp(Math.round((f.y0 || 0) * rows), 0, rows - 1);
      var r1 = clamp(Math.round((f.y1 || 1) * rows), r0 + 1, rows);
      tiles.push(makeTile(def, c0, r0, c1 - c0, r1 - r0, cw, ch));
    }
    for (var i = 0; i < defs.length; i++) {
      var d = defs[i];
      if (d.spanFrac) { snapSpan(d); continue; }
      if (d.kind === 'text') textDefs.push(d);
      else if (d.kind === 'photo') continue; // photo without a span: skipped
      else navDefs.push(d);
    }

    if (stacked) {
      // full-width bands with an empty lattice row between each
      var firstRow = 2;
      for (var s = 0; s < navDefs.length; s++) {
        var r = Math.min(firstRow + s * 2, rows - 2);
        tiles.push(makeTile(navDefs[s], 0, r, cols, 1, cw, ch));
      }
    } else if (layout === 'column') {
      var ccs = Math.min(2, Math.max(1, cols - 2));
      var cc0 = clamp(Math.round(cols * 0.4), 1, Math.max(1, cols - ccs - 1));
      for (var q = 0; q < navDefs.length; q++) {
        var cr = Math.min(1 + q * 2, Math.max(1, rows - 2));
        tiles.push(makeTile(navDefs[q], cc0, cr, ccs, 1, cw, ch));
      }
    } else {
      var n = navDefs.length;
      var cs = cols >= 6 ? Math.min(T.NAV_SPAN, Math.floor(cols / n)) : 1;
      var rs = rows >= 6 ? T.NAV_SPAN : 1;
      var minR = 1;
      var maxR = Math.max(minR, rows - 1 - rs); // keep top + bottom rows clear
      for (var j = 0; j < n; j++) {
        var binLo = Math.floor(j * cols / n);
        var binHi = Math.floor((j + 1) * cols / n) - cs;
        var c0 = clamp(binLo + Math.floor(rng() * Math.max(1, binHi - binLo + 1)), 0, cols - cs);
        var r0 = clamp(minR + Math.floor(rng() * Math.max(1, maxR - minR + 1)), minR, maxR);
        tiles.push(makeTile(navDefs[j], c0, r0, cs, rs, cw, ch));
      }
    }

    // how many auto-placed text cells share each corner row: when two do
    // (wordmark tl + menu tr) on a lattice too narrow for two 2-col spans,
    // they take one column each, or a phone paints the menu exactly over
    // the wordmark. A lone cell keeps the full 2-col span.
    var textTop = 0, textBottom = 0;
    for (var tc = 0; tc < textDefs.length; tc++) {
      var atc = textDefs[tc].at || (textDefs[tc].id === 'contact' ? 'bl' : 'tl');
      if (atc === 'bl' || atc === 'br') textBottom++; else textTop++;
    }
    for (var t = 0; t < textDefs.length; t++) {
      var def = textDefs[t];
      var at = def.at || (def.id === 'contact' ? 'bl' : 'tl');
      var crowded = (at === 'bl' || at === 'br') ? textBottom > 1 : textTop > 1;
      var span = (cols >= 4 || !crowded) ? Math.min(2, cols) : 1;
      var tc0 = (at === 'tr' || at === 'br') ? cols - span : 0;
      var tr0 = (at === 'bl' || at === 'br') ? rows - 1 : 0;
      tiles.push(makeTile(def, tc0, tr0, span, 1, cw, ch));
    }
    return tiles;
  }

  /* ------------------------------------------------------------------ *
   * 6. quadtree - persistent nodes, reclassified every frame.           *
   *    Hysteresis + hover energy live on the nodes; style changes       *
   *    crossfade through a centered-window tween.                       *
   * ------------------------------------------------------------------ */
  function makeNode(x, y, w, h, depth) {
    return {
      x: x, y: y, w: w, h: h, depth: depth,
      children: null,
      style: 0,
      prevStyle: 0,
      styleT: 1,
      lastStyleChangeMs: 0,
      lastSplitChangeMs: 0,
      energy: 0
    };
  }

  function bandFor(v, T) {
    if (v >= T.T_B4) return 4;
    if (v >= T.T_B3) return 3;
    if (v >= T.T_B2) return 2;
    if (v >= T.T_B1) return 1;
    return 0;
  }

  // move ONE band per change, gated by margin + dwell; the renderer tweens it
  function classifyLeafStyle(n, v, S) {
    var T = S.tune;
    var target = bandFor(v, T);
    if (S.initialPass) { n.style = target; n.prevStyle = target; n.styleT = 1; return; }
    if (target === n.style) return;
    var up = target > n.style;
    var boundary = S.bounds[up ? n.style : n.style - 1];
    if (Math.abs(v - boundary) > T.H_STYLE && S.nowMs - n.lastStyleChangeMs > T.STYLE_MIN_DWELL_MS) {
      n.prevStyle = n.style;
      n.style += up ? 1 : -1;
      n.styleT = 0;
      n.lastStyleChangeMs = S.nowMs;
    }
  }

  function crossMargin(vMin, vMax, thresholds) {
    var best = -Infinity;
    for (var i = 0; i < thresholds.length; i++) {
      var t = thresholds[i];
      var d = (vMax - t) < (t - vMin) ? (vMax - t) : (t - vMin); // >0: straddles t
      if (d > best) best = d;
    }
    return best;
  }

  function splitNode(n, S) {
    var hw = n.w / 2, hh = n.h / 2, d = n.depth + 1;
    var kids = [
      makeNode(n.x, n.y, hw, hh, d),
      makeNode(n.x + hw, n.y, hw, hh, d),
      makeNode(n.x, n.y + hh, hw, hh, d),
      makeNode(n.x + hw, n.y + hh, hw, hh, d)
    ];
    for (var i = 0; i < 4; i++) {
      var k = kids[i];
      k.energy = n.energy;
      k.style = n.style;
      k.prevStyle = n.prevStyle;
      k.styleT = n.styleT;       // a mid-tween split keeps morphing seamlessly
      k.lastStyleChangeMs = n.lastStyleChangeMs;
      k.lastSplitChangeMs = S.nowMs;
    }
    n.children = kids;
    n.lastSplitChangeMs = S.nowMs;
  }

  // corners (c00,c10,c01,c11) are passed down so each node samples only its
  // center (leaf) or center + 4 edge midpoints (internal): ~2.4x fewer samples
  function updateNode(n, S, c00, c10, c01, c11) {
    var T = S.tune;

    // hover energy: gaussian target, eased attack/decay, relaxes in place
    var target = 0;
    if (S.pointerOn) {
      var dx = n.x + n.w / 2 - S.px, dy = n.y + n.h / 2 - S.py;
      var d2 = dx * dx + dy * dy, R = T.HOVER_RADIUS_PX;
      if (d2 < 6.25 * R * R) target = Math.exp(-d2 / (0.5 * R * R));
    }
    if (target > 0 || n.energy > 0) {
      var tau = target > n.energy ? T.ENERGY_ATTACK_TAU_MS : T.ENERGY_DECAY_TAU_MS;
      n.energy += (target - n.energy) * (1 - Math.exp(-S.dt / tau));
      if (n.energy < 0.001) n.energy = 0; else S.anyEnergy = true;
    }
    var hoverDepth = n.energy >= 0.2 ? Math.round(n.energy * T.HOVER_MAX_EXTRA_DEPTH) : 0;

    var vc = S.field.sample(n.x + n.w / 2, n.y + n.h / 2);
    var vMin = c00, vMax = c00;
    if (c10 < vMin) vMin = c10; if (c10 > vMax) vMax = c10;
    if (c01 < vMin) vMin = c01; if (c01 > vMax) vMax = c01;
    if (c11 < vMin) vMin = c11; if (c11 > vMax) vMax = c11;
    if (vc < vMin) vMin = vc; if (vc > vMax) vMax = vc;
    var cross = crossMargin(vMin, vMax, T.REFINE_THRESHOLDS);

    var maxDepth = S.maxDepth - S.degradeLevel;
    var minCell = T.MIN_CELL_PX * Math.pow(1.25, S.degradeLevel);
    var canSplit = n.depth < maxDepth &&
      n.w * 0.5 >= minCell && n.h * 0.5 >= minCell &&
      S.leafCount + 3 < S.maxLeavesHard;

    if (!n.children) {
      var wantSplit = cross > T.H_SPLIT_ENTER * (1 + S.degradeLevel) || n.depth < hoverDepth;
      if (wantSplit && canSplit) {
        splitNode(n, S);
        // cascade resolves within this same pass (frame-1 determinism)
        recurseChildren(n, S, c00, c10, c01, c11, vc);
      } else {
        classifyLeafStyle(n, vc, S);
        S.leafCount++;
      }
      return;
    }

    var tooDeep = n.depth + 1 > maxDepth;
    var stillNeeded = !tooDeep && (cross > -T.H_SPLIT_EXIT || n.depth < hoverDepth);
    // initialPass resolves to the exact steady state at once: no dwell, no
    // tween. Used on build, and when the motion switch freezes the sheet.
    if (!stillNeeded && (S.initialPass || S.nowMs - n.lastSplitChangeMs > T.SPLIT_MIN_DWELL_MS)) {
      n.children = null;
      n.lastSplitChangeMs = S.nowMs;
      classifyLeafStyle(n, vc, S);
      S.leafCount++;
    } else {
      recurseChildren(n, S, c00, c10, c01, c11, vc);
    }
  }

  function recurseChildren(n, S, c00, c10, c01, c11, vc) {
    var f = S.field.sample;
    var mx = n.x + n.w / 2, my = n.y + n.h / 2;
    var vT = f(mx, n.y), vB = f(mx, n.y + n.h);
    var vL = f(n.x, my), vR = f(n.x + n.w, my);
    var ch = n.children;
    updateNode(ch[0], S, c00, vT, vL, vc);
    updateNode(ch[1], S, vT, c10, vc, vR);
    updateNode(ch[2], S, vL, vc, c01, vB);
    updateNode(ch[3], S, vc, vR, vB, c11);
  }

  function updateTree(S) {
    S.anyEnergy = false;
    S.leafCount = 0;
    var f = S.field.sample;
    var roots = S.roots;
    // a culled sheet works only the band in view. The pass that follows a
    // build resolves every root, so the whole sheet has a finished frame to
    // show before any of it scrolls into the band.
    var band = S.cull && !S.initialPass ? S.view : null;
    // Nobody watches the band's margins. A root off screen, or one the last
    // pass did not work (it was out of the band, or the page jumped), settles
    // at once, as on a build: art scrolls in already settled instead of
    // reshuffling on screen to catch up with where the field has moved.
    var scr = band && S.screen, pass = ++S.passNo;
    for (var i = 0; i < roots.length; i++) {
      var n = roots[i];
      if (band && (n.y + n.h < band.y0 || n.y > band.y1)) continue;
      var snap = !!scr && (n.pass !== pass - 1 || n.y + n.h <= scr.y0 || n.y >= scr.y1);
      if (snap) S.initialPass = true;
      updateNode(n, S, f(n.x, n.y), f(n.x + n.w, n.y), f(n.x, n.y + n.h), f(n.x + n.w, n.y + n.h));
      if (snap) S.initialPass = false;
      n.pass = pass;
    }
  }

  // the leaf budget is a per-screen figure: a culled sheet scales it by how
  // many screens the current pass covers, so every screen keeps the detail
  // a one-screen page has
  function setCaps(S, screens) {
    var k = Math.max(1, screens || 1);
    S.maxLeavesSoft = Math.round(S.leavesSoft0 * k);
    S.maxLeavesHard = Math.round(S.leavesHard0 * k);
  }

  function moldMaxDistRect(o, r) {
    var fx = Math.max(o.x - r.x0, r.x1 - o.x), fy = Math.max(o.y - r.y0, r.y1 - o.y);
    return Math.max(60, Math.sqrt(fx * fx + fy * fy));
  }

  function adjustBudget(S) {
    if (S.nowMs - S.lastBudgetMs < S.tune.DEGRADE_STEP_MS) return;
    S.lastBudgetMs = S.nowMs;
    if (S.leafCount > S.maxLeavesSoft) {
      if (S.degradeLevel < S.tune.DEGRADE_MAX) S.degradeLevel++;
      S.recoverStreak = 0;
    } else if (S.leafCount < S.maxLeavesSoft * S.tune.DEGRADE_RECOVER_FRAC) {
      if (++S.recoverStreak >= S.tune.DEGRADE_RECOVER_CHECKS && S.degradeLevel > 0) {
        S.degradeLevel--;
        S.recoverStreak = 0;
      }
    } else {
      S.recoverStreak = 0;
    }
  }

  /* ------------------------------------------------------------------ *
   * 7. render - pure black line-work at global-aligned pitches.         *
   * ------------------------------------------------------------------ */

  // 5x7 pixel face for tile labels: type built from the same squares as
  // the artwork. Uppercase A-Z, digits and the few marks the labels and the
  // result numbers use. Glyphs are 7 rows; most are 5 wide, punctuation
  // narrower, and every glyph is followed by one empty column.
  var PIXEL_FONT = {
    A: ['.XXX.', 'X...X', 'X...X', 'XXXXX', 'X...X', 'X...X', 'X...X'],
    B: ['XXXX.', 'X...X', 'X...X', 'XXXX.', 'X...X', 'X...X', 'XXXX.'],
    C: ['.XXX.', 'X...X', 'X....', 'X....', 'X....', 'X...X', '.XXX.'],
    D: ['XXXX.', 'X...X', 'X...X', 'X...X', 'X...X', 'X...X', 'XXXX.'],
    E: ['XXXXX', 'X....', 'X....', 'XXXX.', 'X....', 'X....', 'XXXXX'],
    F: ['XXXXX', 'X....', 'X....', 'XXXX.', 'X....', 'X....', 'X....'],
    G: ['.XXX.', 'X...X', 'X....', 'X.XXX', 'X...X', 'X...X', '.XXX.'],
    H: ['X...X', 'X...X', 'X...X', 'XXXXX', 'X...X', 'X...X', 'X...X'],
    I: ['XXXXX', '..X..', '..X..', '..X..', '..X..', '..X..', 'XXXXX'],
    J: ['..XXX', '...X.', '...X.', '...X.', '...X.', 'X..X.', '.XX..'],
    K: ['X...X', 'X..X.', 'X.X..', 'XX...', 'X.X..', 'X..X.', 'X...X'],
    L: ['X....', 'X....', 'X....', 'X....', 'X....', 'X....', 'XXXXX'],
    M: ['X...X', 'XX.XX', 'X.X.X', 'X.X.X', 'X...X', 'X...X', 'X...X'],
    N: ['X...X', 'XX..X', 'X.X.X', 'X..XX', 'X...X', 'X...X', 'X...X'],
    O: ['.XXX.', 'X...X', 'X...X', 'X...X', 'X...X', 'X...X', '.XXX.'],
    P: ['XXXX.', 'X...X', 'X...X', 'XXXX.', 'X....', 'X....', 'X....'],
    Q: ['.XXX.', 'X...X', 'X...X', 'X...X', 'X.X.X', 'X..X.', '.XX.X'],
    R: ['XXXX.', 'X...X', 'X...X', 'XXXX.', 'X.X..', 'X..X.', 'X...X'],
    S: ['.XXXX', 'X....', 'X....', '.XXX.', '....X', '....X', 'XXXX.'],
    T: ['XXXXX', '..X..', '..X..', '..X..', '..X..', '..X..', '..X..'],
    U: ['X...X', 'X...X', 'X...X', 'X...X', 'X...X', 'X...X', '.XXX.'],
    V: ['X...X', 'X...X', 'X...X', 'X...X', 'X...X', '.X.X.', '..X..'],
    W: ['X...X', 'X...X', 'X...X', 'X.X.X', 'X.X.X', 'XX.XX', 'X...X'],
    X: ['X...X', 'X...X', '.X.X.', '..X..', '.X.X.', 'X...X', 'X...X'],
    Y: ['X...X', 'X...X', '.X.X.', '..X..', '..X..', '..X..', '..X..'],
    Z: ['XXXXX', '....X', '...X.', '..X..', '.X...', 'X....', 'XXXXX'],
    '&': ['.XX..', 'X..X.', 'X.X..', '.X...', 'X.X.X', 'X..X.', '.XX.X'],
    '0': ['.XXX.', 'X...X', 'X..XX', 'X.X.X', 'XX..X', 'X...X', '.XXX.'],
    '1': ['..X..', '.XX..', '..X..', '..X..', '..X..', '..X..', 'XXXXX'],
    '2': ['.XXX.', 'X...X', '....X', '...X.', '..X..', '.X...', 'XXXXX'],
    '3': ['.XXX.', 'X...X', '....X', '..XX.', '....X', 'X...X', '.XXX.'],
    '4': ['...X.', '..XX.', '.X.X.', 'X..X.', 'XXXXX', '...X.', '...X.'],
    '5': ['XXXXX', 'X....', 'XXXX.', '....X', '....X', 'X...X', '.XXX.'],
    '6': ['.XXX.', 'X....', 'X....', 'XXXX.', 'X...X', 'X...X', '.XXX.'],
    '7': ['XXXXX', '....X', '...X.', '..X..', '.X...', '.X...', '.X...'],
    '8': ['.XXX.', 'X...X', 'X...X', '.XXX.', 'X...X', 'X...X', '.XXX.'],
    '9': ['.XXX.', 'X...X', 'X...X', '.XXXX', '....X', '....X', '.XXX.'],
    '-': ['.....', '.....', '.....', 'XXXXX', '.....', '.....', '.....'],
    '+': ['.....', '..X..', '..X..', 'XXXXX', '..X..', '..X..', '.....'],
    '.': ['..', '..', '..', '..', '..', 'XX', 'XX'],
    ',': ['..', '..', '..', '..', 'XX', '.X', 'X.'],
    ':': ['..', 'XX', 'XX', '..', 'XX', 'XX', '..'],
    '(': ['..X', '.X.', 'X..', 'X..', 'X..', '.X.', '..X'],
    ')': ['X..', '.X.', '..X', '..X', '..X', '.X.', 'X..'],
    // for the case pages' headings and results ("EXACTLY?", "66%")
    '?': ['.XXX.', 'X...X', '....X', '...X.', '..X..', '.....', '..X..'],
    '%': ['XX...', 'XX..X', '...X.', '..X..', '.X...', 'X..XX', '...XX']
  };

  function glyphW(g) { return g ? g[0].length : 5; }

  // columns a word occupies: each glyph's width + 1 gap, spaces advance 4
  function wordCols(text) {
    var c = 0;
    for (var i = 0; i < text.length; i++) {
      c += text[i] === ' ' ? 4 : glyphW(PIXEL_FONT[text[i]]) + 1;
    }
    return c - 1;
  }

  // the same face for the HTML chrome: a label rendered as an inline SVG,
  // one unit per pixel, fill left to currentColor so hover and
  // aria-current states keep painting it. Returns null when the text needs
  // a glyph the face lacks - the caller keeps its plain text then.
  function pixelWordSVG(text) {
    var t = String(text).toUpperCase();
    var d = '';
    var cx = 0;
    for (var i = 0; i < t.length; i++) {
      var ch = t[i];
      if (ch === ' ') { cx += 4; continue; }
      var g = PIXEL_FONT[ch];
      if (!g) return null;
      var gw = glyphW(g);
      for (var row = 0; row < 7; row++) {
        for (var col = 0; col < gw; col++) {
          if (g[row].charCodeAt(col) === 88) { // 'X'
            d += 'M' + (cx + col) + ' ' + row + 'h1v1h-1z';
          }
        }
      }
      cx += gw + 1;
    }
    if (!d) return null;
    return '<svg class="px-word" viewBox="0 0 ' + Math.max(1, cx - 1) + ' 7"' +
      ' shape-rendering="crispEdges" aria-hidden="true" focusable="false">' +
      '<path fill="currentColor" d="' + d + '"/></svg>';
  }

  // every 'on' pixel picks its color from which side of the wipe edge it
  // sits on, so the label inverts in perfect sync with the tile fill.
  // light (optional): { t, x0, w } while the label is switching on; a pixel
  // shows once t passes its own threshold (see dotLit)
  function drawPixelWord(p, S, text, x, y, ps, edgeX, light) {
    p.noStroke();
    var cx = x;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (ch === ' ') { cx += 4 * ps; continue; }
      var g = PIXEL_FONT[ch];
      if (!g) { cx += 6 * ps; continue; }
      var gw = glyphW(g);
      for (var row = 0; row < 7; row++) {
        var line = g[row];
        for (var col = 0; col < gw; col++) {
          if (line.charCodeAt(col) !== 88) continue; // 'X'
          var sx = cx + col * ps, sy = y + row * ps;
          if (light && !dotLit(light.t, (sx - light.x0) / light.w, sx, sy, S.seed)) continue;
          p.fill(sx + ps / 2 < edgeX ? S.col.navOnWord : S.col.navRestWord);
          p.rect(sx, sy, ps, ps);
        }
      }
      cx += (gw + 1) * ps;
    }
  }

  /* ---- displays ------------------------------------------------------- *
   * A display switches on once, the first time all of it is on screen
   * (whichever way the page got there: scrolling down, up, or a jump): its
   * dots light in a rough sweep from the left, each at its own moment,
   * like a dot-matrix panel waking up. Still pages, and pages that are not
   * a scrolling sheet, show every display lit from the start.              */
  function dotLit(t, fx, hx, hy, seed) {
    return t >= 1 || t > 0.55 * fx + 0.45 * hash3(hx | 0, hy | 0, 11, seed);
  }

  // now: switch on whatever the screen says (a pointer on it, for one);
  // ms: how long it takes (LIGHT_ON_MS when not given)
  function litProgress(S, key, y0, y1, now, ms) {
    if (!S.cull || S.isStill) return 1;
    var at = S.litAt[key];
    if (at === undefined) {
      var sc = S.screen;
      if (!sc || S.trans || S.buildProgress < 1) return 0;
      // all of it on screen; something taller than the screen, its middle
      var seen = (y0 >= sc.y0 && y1 <= sc.y1) ||
        (y1 - y0 > sc.y1 - sc.y0 && (y0 + y1) / 2 > sc.y0 && (y0 + y1) / 2 < sc.y1);
      if (!now && !seen) return 0;
      at = S.litAt[key] = S.nowMs;
    }
    var t = (S.nowMs - at) / (ms || S.tune.LIGHT_ON_MS);
    if (t >= 1) return 1;
    S.anyTween = true;
    return t < 0 ? 0 : t;
  }

  // a result number as a small dot-matrix display: the whole matrix is
  // there, a dot of margin round the figure, unlit dots pale. Null when the
  // text needs a glyph the face lacks (the page then keeps its own text).
  // minCols / minRows make a bigger panel with the words in its middle.
  function markGrid(text, minCols, minRows) {
    return markLines([text], minCols, minRows);
  }

  // several lines as one display (the pitch's headline): each line centred,
  // gap unlit rows between them, the block in the middle of the panel
  function markLines(lines, minCols, minRows, gap) {
    var widths = lines.map(wordCols);
    var w = Math.max.apply(null, widths);
    var g = gap >= 0 ? gap | 0 : 3;
    var hText = lines.length * 7 + (lines.length - 1) * g;
    var cols = Math.max(w + 2, minCols | 0), rows = Math.max(hText + 2, minRows | 0);
    var on = new Uint8Array(cols * rows);
    var cy = Math.floor((rows - hText) / 2);
    for (var li = 0; li < lines.length; li++) {
      var text = lines[li];
      var cx = Math.floor((cols - widths[li]) / 2);
      for (var i = 0; i < text.length; i++) {
        var ch = text[i];
        if (ch === ' ') { cx += 4; continue; }
        var gl = PIXEL_FONT[ch];
        if (!gl) return null;
        var gw = glyphW(gl);
        for (var r = 0; r < 7; r++) {
          for (var c = 0; c < gw; c++) {
            if (gl[r].charCodeAt(c) === 88) on[(r + cy) * cols + cx + c] = 1;
          }
        }
        cx += gw + 1;
      }
      cy += 7 + g;
    }
    return { cols: cols, rows: rows, on: on };
  }

  function drawMarks(p, S, tile) {
    var r = tile.rect, ctx = p.drawingContext;
    // a panel can hold a thousand dots: they go straight to the canvas, not
    // through p5 one by one. p5 remembers the fill it last set, so the
    // canvas gets that fill back afterwards (see restoreKeepingStyle).
    var keep = ctx.fillStyle;
    // on an ink tile (every tile of a dark sheet) the lit dots are paper
    // and the unlit ones a dark grey
    var onInk = tile.ink || S.dark;
    var offC = onInk ? S.tune.LED_OFF_INK : S.tune.LED_OFF;
    var onC = onInk ? S.tune.PAPER : S.tune.INK;
    for (var i = 0; i < tile.marks.length; i++) {
      var m = tile.marks[i], g = m.grid;
      // never wider than the cell: a narrow one gets smaller dots
      var ps = Math.max(2, Math.min(m.ps, Math.floor((r.w - 2 * m.x) / g.cols)));
      var d = ps >= 4 ? ps - 1 : ps; // a hairline between lit dots once they are big enough
      // an unlit dot is a small square in the middle of its place: the
      // display reads as a dot grid with the figure lit up on it
      var u = Math.max(1, Math.round(ps * 0.3)), uo = Math.floor((d - u) / 2);
      var x0 = r.x + m.x, y0 = r.y + m.y;
      var lit = litProgress(S, tile.id + ':' + i, y0, y0 + g.rows * ps, tile.hovered, m.ms);
      var row, col, k, x, y;
      // the dark dots first, then the lit ones: two fills, not one per dot
      ctx.fillStyle = offC;
      for (row = 0; row < g.rows; row++) {
        for (col = 0; col < g.cols; col++) {
          k = row * g.cols + col;
          x = x0 + col * ps;
          y = y0 + row * ps;
          if (g.on[k] && dotLit(lit, col / g.cols, x, y, S.seed)) continue;
          ctx.fillRect(x + uo, y + uo, u, u);
        }
      }
      ctx.fillStyle = onC;
      for (row = 0; row < g.rows; row++) {
        for (col = 0; col < g.cols; col++) {
          k = row * g.cols + col;
          x = x0 + col * ps;
          y = y0 + row * ps;
          if (g.on[k] && dotLit(lit, col / g.cols, x, y, S.seed)) ctx.fillRect(x, y, d, d);
        }
      }
    }
    ctx.fillStyle = keep;
  }

  /* ---- the lit frame ---------------------------------------------------- *
   * A case frame lights like a strip of LEDs: red runs both ways round the
   * edge from the point the pointer came in until the two ends meet, and
   * runs back the same way when it leaves. Positions on the frame are
   * measured clockwise from the top-left corner.                           */
  function perimPt(r, s) {
    var w = r.w, h = r.h, P = 2 * (w + h);
    s = ((s % P) + P) % P;
    if (s <= w) return [r.x + s, r.y];
    if (s <= w + h) return [r.x + w, r.y + s - w];
    if (s <= 2 * w + h) return [r.x + w - (s - w - h), r.y + h];
    return [r.x, r.y + h - (s - 2 * w - h)];
  }

  // the part of the frame between a and b (b > a; either may wrap)
  function strokePerim(p, r, a, b) {
    var w = r.w, h = r.h, P = 2 * (w + h);
    var corners = [0, w, w + h, 2 * w + h];
    var prev = perimPt(r, a), pt;
    for (var k = Math.floor(a / P); k <= Math.floor(b / P); k++) {
      for (var i = 0; i < 4; i++) {
        var c = corners[i] + k * P;
        if (c <= a || c >= b) continue;
        pt = perimPt(r, c);
        p.line(prev[0], prev[1], pt[0], pt[1]);
        prev = pt;
      }
    }
    pt = perimPt(r, b);
    p.line(prev[0], prev[1], pt[0], pt[1]);
  }

  // where on the frame a point outside or inside it is nearest
  function perimNearest(r, px, py) {
    var w = r.w, h = r.h;
    var cx = clamp(px, r.x, r.x + w), cy = clamp(py, r.y, r.y + h);
    var dl = cx - r.x, dr = r.x + w - cx, dt = cy - r.y, db = r.y + h - cy;
    var m = Math.min(dl, dr, dt, db);
    if (m === dt) return cx - r.x;
    if (m === dr) return w + (cy - r.y);
    if (m === db) return w + h + (r.x + w - cx);
    return 2 * w + h + (r.y + h - cy);
  }

  // the part of the frame lit at e (0..1) when the light runs both ways
  // from s0. outer: the frame's colour; inner: the hairline just inside it
  function litFrame(p, r, s0, e, outer, inner, heads) {
    var P = 2 * (r.w + r.h), half = e * P / 2;
    var ri = { x: r.x + 1, y: r.y + 1, w: r.w - 2, h: r.h - 2 };
    var k = 2 * (ri.w + ri.h) / P;
    p.noFill();
    // two hairlines, the frame and one just inside it, so the red reads at
    // a glance without the cell growing a heavier border at rest
    p.stroke(outer);
    strokePerim(p, r, s0 - half, s0 + half);
    p.stroke(inner);
    strokePerim(p, ri, (s0 - half) * k, (s0 + half) * k);
    if (heads) {
      // the running ends carry a brighter head, the light itself
      p.noStroke();
      p.fill(outer);
      var a = perimPt(r, s0 - half), b = perimPt(r, s0 + half);
      p.rect(a[0] - 2, a[1] - 2, 5, 5);
      p.rect(b[0] - 2, b[1] - 2, 5, 5);
    }
  }

  function drawLitFrame(p, S, tile, e) {
    litFrame(p, tile.rect, tile.hoverFrom || 0, e, S.col.accent, S.col.accent, e < 0.995);
  }

  // a cell that answers the pointer with its frame (red runs round it from
  // where the pointer came in) rather than turning over: a hoverable text
  // cell, and on a soft sheet every nav tile, so a door works like a card
  function framesHover(tile, S) {
    return tile.hoverable || (tile.kind === 'nav' && !!S.navCard);
  }

  // what a text cell is filled with: ink for an ink cell, the panel colour
  // for a content panel, the ground for the rest (on a dark sheet all three
  // are the ground: a cell reads by its frame)
  function tileFill(tile, C) {
    return tile.ink ? C.ink : tile.panel ? C.panel : C.ground;
  }

  // first load: the light runs round from the top-left corner until the two
  // ends meet in the opposite one, holds, then the frame cools back to its
  // line colour and the inner hairline fades into the panel
  function drawIntroFrame(p, S, tile) {
    var T = S.tune, it = tile.intro;
    if (it.at === null) it.at = S.nowMs;
    var t = S.nowMs - it.at;
    var cool = T.INTRO_RUN_MS + T.INTRO_HOLD_MS;
    if (t >= cool + T.INTRO_FADE_MS) { tile.intro = null; return; }
    S.anyTween = true;
    var e = t < T.INTRO_RUN_MS ? easeOutCubic(t / T.INTRO_RUN_MS) : 1;
    var k = t > cool ? (t - cool) / T.INTRO_FADE_MS : 0;
    var outer = k > 0 ? p.lerpColor(S.col.accent, S.col.frame, k) : S.col.accent;
    var inner = k > 0 ? p.lerpColor(S.col.accent, tileFill(tile, S.col), k) : S.col.accent;
    litFrame(p, tile.rect, 0, e, outer, inner, e < 0.995);
  }

  // vertical/horizontal rules at a fixed pitch, aligned to the canvas origin
  // so parent and child cells share the exact same lines
  function gridLines(p, S, x, y, w, h, pitch, vertical, horizontal) {
    var est = (vertical ? w / pitch : 0) + (horizontal ? h / pitch : 0);
    var guard = 0;
    while (est > S.tune.MAX_LINES_PER_CELL && guard++ < 3) { pitch *= 2; est /= 2; }
    p.stroke(S.col.hatch);
    var g;
    if (vertical) {
      for (g = Math.ceil(x / pitch) * pitch; g < x + w; g += pitch) p.line(g, y, g, y + h);
    }
    if (horizontal) {
      for (g = Math.ceil(y / pitch) * pitch; g < y + h; g += pitch) p.line(x, g, x + w, g);
    }
  }

  // 'lines' orientation is stable per lattice cell across all depths
  function lineOrientation(n, S) {
    var c = Math.floor((n.x + 1) / S.latCW), r = Math.floor((n.y + 1) / S.latCH);
    return hash3(c, r, 7, S.seed) < 0.5;
  }

  function drawBandTexture(p, S, n, band, x, y, w, h) {
    if (w < 2 || h < 2) return;
    var T = S.tune, C = S.col;
    switch (S.ladder[band]) {
      case 'empty':
        break;
      case 'lines':
        if (lineOrientation(n, S)) gridLines(p, S, x, y, w, h, T.LINES_PITCH, true, false);
        else gridLines(p, S, x, y, w, h, T.LINES_PITCH, false, true);
        break;
      case 'grid_m':
        gridLines(p, S, x, y, w, h, T.GRID_M_PITCH, true, true);
        break;
      case 'grid_f':
        gridLines(p, S, x, y, w, h, T.GRID_F_PITCH, true, true);
        break;
      case 'grid_x':
        gridLines(p, S, x, y, w, h, T.GRID_X_PITCH, true, true);
        break;
      case 'checker': {
        var k = T.CHECKER_PITCH;
        var est = (w / k) * (h / k), guard = 0;
        while (est > T.MAX_LINES_PER_CELL && guard++ < 3) { k *= 2; est /= 4; }
        p.noStroke();
        p.fill(C.line);
        var gy0 = Math.floor(y / k), gy1 = Math.floor((y + h) / k);
        var gx0 = Math.floor(x / k), gx1 = Math.floor((x + w) / k);
        for (var gy = gy0; gy <= gy1; gy++) {
          for (var gx = gx0; gx <= gx1; gx++) {
            if (((gx + gy) & 1) !== 0) continue;
            var sx = Math.max(x, gx * k), sy = Math.max(y, gy * k);
            var ex = Math.min(x + w, gx * k + k), ey = Math.min(y + h, gy * k + k);
            if (ex > sx && ey > sy) p.rect(sx, sy, ex - sx, ey - sy);
          }
        }
        break;
      }
      case 'dot':
        p.noStroke();
        p.fill(C.line);
        p.rect(x, y, w, h);
        if (w >= 9) {
          p.fill(C.ground);
          var s = w / 5;
          p.rect(x + (w - s) / 2, y + (h - s) / 2, s, s);
        }
        break;
      case 'solid':
        p.noStroke();
        p.fill(C.line);
        p.rect(x, y, w, h);
        break;
    }
  }

  function drawLeaf(p, n, S) {
    p.stroke(S.col.line);
    p.noFill();
    p.rect(n.x, n.y, n.w, n.h);

    if (n.styleT < 1) {
      n.styleT = Math.min(1, n.styleT + S.dt / S.tune.STYLE_TWEEN_MS);
      var eIn = easeOutCubic(n.styleT);
      var eOut = 1 - eIn;
      if (eOut > 0.05) {
        var ow = n.w * eOut, oh = n.h * eOut;
        drawBandTexture(p, S, n, n.prevStyle, n.x + (n.w - ow) / 2, n.y + (n.h - oh) / 2, ow, oh);
      }
      if (eIn > 0.05) {
        var iw = n.w * eIn, ih = n.h * eIn;
        drawBandTexture(p, S, n, n.style, n.x + (n.w - iw) / 2, n.y + (n.h - ih) / 2, iw, ih);
      }
      S.anyTween = true;
    } else {
      drawBandTexture(p, S, n, n.style, n.x, n.y, n.w, n.h);
    }
  }

  function drawNode(p, n, S, limit) {
    if (n.x > limit) return;
    if (n.children) {
      var ch = n.children;
      drawNode(p, ch[0], S, limit);
      drawNode(p, ch[1], S, limit);
      drawNode(p, ch[2], S, limit);
      drawNode(p, ch[3], S, limit);
    } else {
      drawLeaf(p, n, S);
    }
  }

  // nav tiles are lattice cells: flush solid ink, no inset chrome, no growth.
  // Hover is a polarity wipe: paper sweeps in from the left and every label
  // pixel flips as the edge passes it - the cell simply changes sign. On a
  // soft sheet (NAV_PANEL) they rest on the panel grey with ink words and
  // answer like a card instead: the panel stays and red runs round the frame.
  function drawTile(p, tile, S) {
    var r = tile.rect, C = S.col, T = S.tune;
    p.strokeWeight(T.STROKE_PX);
    if (tile.kind === 'text') {
      // no special chrome: a content panel is just another lattice box, a
      // hairline and a fill, so it sits in the artwork instead of on top.
      // A hoverable cell (a project on the start page) answers the pointer
      // with its frame: red runs round it from where the pointer came in.
      // Its result number is a display drawn here, in the artwork's squares.
      // a gentler ease than the doors' wipe, so the light is seen running
      var he = tile.hoverable ? 1 - (1 - tile.hoverT) * (1 - tile.hoverT) : 0;
      p.stroke(C.frame);
      p.fill(tileFill(tile, C));
      p.rect(r.x, r.y, r.w, r.h);
      if (tile.marks) drawMarks(p, S, tile);
      if (he > 0.001) drawLitFrame(p, S, tile, he);
      else if (tile.intro) drawIntroFrame(p, S, tile);
      return;
    }
    if (tile.kind === 'photo') {
      // a quiet cell holding a photo: paper + outline + a crop-mark tick
      // in the corner as the only hint that it responds to hover. The tick
      // is accent red - the pointer's own colour, so the mark reads as
      // something the cursor can act on rather than more lattice.
      p.stroke(C.line);
      p.fill(C.ground);
      p.rect(r.x, r.y, r.w, r.h);
      p.stroke(C.accent);
      p.line(r.x + 6, r.y + r.h - 6, r.x + 14, r.y + r.h - 6);
      p.line(r.x + 6, r.y + r.h - 14, r.x + 6, r.y + r.h - 6);
      return;
    }

    var card = framesHover(tile, S);
    var e = card ? 0 : easeOutCubic(tile.hoverT);
    var edge = r.x + r.w * e;
    p.noStroke();
    if (e > 0.001) { p.fill(C.navOn); p.rect(r.x, r.y, r.w * e, r.h); }
    if (e < 0.999) { p.fill(C.navRest); p.rect(edge, r.y, r.x + r.w - edge, r.h); }
    p.noFill();
    // the frame reddens with the wipe: the frame colour at rest (on a dark
    // sheet that is what tells the ink cell from the ink ground), the
    // pointer's own accent once the tile has turned over, so the hover
    // reads as a live edge
    p.stroke(e > 0.001 ? p.lerpColor(C.frame, C.accent, e) : C.frame);
    p.rect(r.x, r.y, r.w, r.h);
    // a door on a soft sheet: the card's light, with the card's gentler ease
    if (card) {
      var he = 1 - (1 - tile.hoverT) * (1 - tile.hoverT);
      if (he > 0.001) drawLitFrame(p, S, tile, he);
    }

    if (!tile.lines.length) return;
    // on a scrolling sheet the label switches on when it first comes in
    var light = null;
    if (S.cull) {
      var lt = litProgress(S, tile.id, r.y, r.y + r.h, tile.hovered);
      if (lt < 1) light = { t: lt, x0: r.x, w: r.w };
    }
    var maxCols = 1;
    for (var i = 0; i < tile.lines.length; i++) {
      maxCols = Math.max(maxCols, wordCols(tile.lines[i].t) * tile.lines[i].scale);
    }
    // pixel size fits the longest (scaled) line plus generous margins (the
    // mock keeps air around the labels), capped by tile height
    var ps = clamp(Math.min(Math.floor(r.w / (maxCols + 9)), Math.floor(r.h / 24)),
      T.TILE_LABEL_PS_MIN, tile.labelMax || T.TILE_LABEL_PS_MAX);
    var inset = 2 * ps;
    var padL = tile.padL !== null ? tile.padL : inset;
    var padR = tile.padR !== null ? tile.padR : inset;
    var padY = tile.padY !== null ? tile.padY : inset;
    for (var j = 0; j < tile.lines.length; j++) {
      var l = tile.lines[j];
      var lps = Math.max(2, Math.round(ps * l.scale));
      var wpx = wordCols(l.t) * lps;
      var x = l.h === 'right' ? r.x + r.w - padR - wpx : r.x + padL;
      var rowOff = l.row * 10 * ps; // stacking unit stays in base ps
      var y = l.v === 'bottom' ? r.y + r.h - padY - 7 * lps - rowOff : r.y + padY + rowOff;
      drawPixelWord(p, S, l.t, x, y, lps, edge, light);
    }
  }

  function drawFieldView(p, S) {
    var s = 16;
    p.noStroke();
    for (var y = 0; y < p.height; y += s) {
      for (var x = 0; x < p.width; x += s) {
        p.fill(p.lerpColor(S.col.ground, S.col.line, S.field.sample(x + s / 2, y + s / 2)));
        p.rect(x, y, s, s);
      }
    }
  }

  function drawHUD(p, S) {
    var lines = [
      'fps ' + p.frameRate().toFixed(0),
      'leaves ' + S.leafCount,
      'degrade ' + S.degradeLevel,
      't ' + S.field.getT().toFixed(3),
      'drift x' + S.driftMult,
      'flow ' + S.field.getFlow().toFixed(0)
    ];
    p.noStroke();
    p.fill(S.col.ink);
    p.rect(8, 8, 116, 14 * lines.length + 12);
    p.fill(S.col.paper);
    p.textFont('monospace');
    p.textSize(11);
    p.textAlign(p.LEFT, p.TOP);
    for (var i = 0; i < lines.length; i++) p.text(lines[i], 14, 15 + i * 14);
  }

  // p5 remembers the stroke and fill it last set and skips setting the same
  // one again. The band's clip is undone with ctx.restore(), which would put
  // back an older colour behind p5's back: after an ink arrival p5 believed
  // it was drawing ink while the canvas drew paper on paper. Carry the
  // colours over the restore so the canvas stays what p5 thinks it is.
  function restoreKeepingStyle(ctx) {
    var ss = ctx.strokeStyle, fs = ctx.fillStyle, lw = ctx.lineWidth;
    ctx.restore();
    ctx.strokeStyle = ss;
    ctx.fillStyle = fs;
    ctx.lineWidth = lw;
  }

  function renderFrame(p, S) {
    // a culled sheet repaints only the band in view, clipped, so the rest
    // of the canvas keeps its last finished frame until it scrolls back in
    var band = S.cull && !S.fullPaint ? S.view : null;
    var ctx = p.drawingContext;
    if (band) {
      var pd = p.pixelDensity();
      ctx.save();
      ctx.setTransform(pd, 0, 0, pd, 0, 0);
      ctx.beginPath();
      ctx.rect(0, band.y0, p.width, Math.max(0, band.y1 - band.y0));
      ctx.clip();
    }
    var wasBuilding = S.buildProgress < 1, hadIn = !!(S.trans && S.trans.mode === 'in');

    p.background(S.col.ground);
    if (S.fieldView) {
      drawFieldView(p, S);
      if (S.debug) drawHUD(p, S);
      if (band) restoreKeepingStyle(ctx);
      return;
    }
    p.strokeWeight(S.tune.STROKE_PX);
    S.anyTween = false;

    var limit = Infinity;
    if (S.buildProgress < 1) {
      // driven by accumulated frame time, not wall clock: a tab hidden
      // mid-sweep resumes the reveal instead of skipping it
      S.buildProgress = Math.min(1, S.buildProgress + S.dt / S.tune.BUILD_IN_MS);
      if (S.buildProgress < 1) limit = easeOutCubic(S.buildProgress) * (p.width + 80);
    }

    for (var i = 0; i < S.roots.length; i++) {
      var n = S.roots[i];
      if (band && (n.y + n.h < band.y0 || n.y > band.y1)) continue;
      drawNode(p, n, S, limit);
    }
    for (var t = 0; t < S.tiles.length; t++) {
      var tr = S.tiles[t].rect;
      if (band && (tr.y + tr.h < band.y0 || tr.y > band.y1)) continue;
      if (tr.x <= limit) drawTile(p, S.tiles[t], S);
    }

    if (S.trans) drawMoldPass(p, S, band);

    if (S.debug) drawHUD(p, S);
    if (band) restoreKeepingStyle(ctx);

    // the sheet outside the band was last painted mid-sweep (or never, while
    // arriving black): once the build-in or the arrival ends, paint it all
    S.fullPaint = S.cull && ((wasBuilding && S.buildProgress >= 1) || (hadIn && !S.trans));
  }

  /* mold transition: a cell is consumed once the wavefront passes its
     threshold = dist * (DIST_W + NOISE_W * smooth-noise). Noise grows with
     distance, so the frontier breaks into organic fingers. Consumed cells
     are solid ink with paper grid lines. 'in' runs the same field with
     progress inverted: the last cells consumed are the first to clear. */
  function moldThreshold(cx, cy, S) {
    var tr = S.trans, T = S.tune;
    var dx = cx - tr.origin.x, dy = cy - tr.origin.y;
    var dNorm = Math.sqrt(dx * dx + dy * dy) / tr.maxDist;
    var n = vnoise(cx / T.MOLD_NOISE_PX, cy / T.MOLD_NOISE_PX, 3.7, S.seed);
    return dNorm * (T.MOLD_DIST_W + T.MOLD_NOISE_W * n);
  }

  function drawMoldRect(p, S, prog, x, y, w, h) {
    if (prog >= moldThreshold(x + w / 2, y + h / 2, S)) {
      p.stroke(S.col.paper);
      p.fill(S.col.ink);
      p.rect(x, y, w, h);
    }
  }

  function drawMoldNode(p, S, prog, n) {
    if (n.children) {
      var ch = n.children;
      drawMoldNode(p, S, prog, ch[0]);
      drawMoldNode(p, S, prog, ch[1]);
      drawMoldNode(p, S, prog, ch[2]);
      drawMoldNode(p, S, prog, ch[3]);
    } else {
      drawMoldRect(p, S, prog, n.x, n.y, n.w, n.h);
    }
  }

  function drawMoldPass(p, S, band) {
    var tr = S.trans, T = S.tune;
    if (!tr.origin) {
      // a culled sheet centres its transition on what is on screen, which
      // is only known once frames run (the page may jump to an anchor first)
      var sc = S.screen || { y0: 0, y1: p.height };
      var vr = { x0: 0, x1: p.width, y0: sc.y0, y1: sc.y1 };
      tr.origin = { x: p.width / 2, y: (vr.y0 + vr.y1) / 2 };
      tr.maxDist = moldMaxDistRect(tr.origin, vr);
    }
    tr.t = Math.min(1, tr.t + S.dt / (tr.mode === 'out' ? T.MOLD_OUT_MS : T.MOLD_IN_MS));
    var prog = tr.mode === 'out' ? tr.t : 1 - tr.t;

    p.strokeWeight(T.STROKE_PX);
    var i;
    for (i = 0; i < S.roots.length; i++) {
      var n = S.roots[i];
      if (band && (n.y + n.h < band.y0 || n.y > band.y1)) continue;
      drawMoldNode(p, S, prog, n);
    }
    // reserved tile spans have no quadtree cells: consume them in
    // lattice-cell chunks so panels get eaten organically too. A tile
    // painted shorter than its span (setTileHeight) still owns the rest of
    // the span, which nothing else paints: consume the whole span, or that
    // strip stays paper while everything around it goes black.
    for (i = 0; i < S.tiles.length; i++) {
      var r = S.tiles[i].rect, sp = S.tiles[i].span;
      if (sp && !S.tiles[i].anim) {
        var spanH = Math.round(sp.rs * S.latCH);
        if (spanH > r.h) r = { x: r.x, y: r.y, w: r.w, h: spanH };
      }
      if (band && (r.y + r.h < band.y0 || r.y > band.y1)) continue;
      for (var gy = r.y; gy < r.y + r.h - 1; gy += S.latCH) {
        for (var gx = r.x; gx < r.x + r.w - 1; gx += S.latCW) {
          drawMoldRect(p, S, prog, gx, gy,
            Math.min(S.latCW, r.x + r.w - gx), Math.min(S.latCH, r.y + r.h - gy));
        }
      }
    }

    if (tr.t >= 1) {
      var cb = tr.cb;
      tr.cb = null;
      clearTimeout(S.sweepTimer);
      // 'out' keeps the sheet fully black until navigation; 'in' is done
      if (tr.mode === 'in') S.trans = null;
      if (cb) cb();
    }
  }

  /* ------------------------------------------------------------------ *
   * 8. factory                                                          *
   * ------------------------------------------------------------------ */
  function createGridSketch(container, opts) {
    if (!container || typeof container.appendChild !== 'function') {
      throw new Error('grid-engine: container element required');
    }
    opts = opts || {};
    if (typeof opts.seed !== 'number' || !isFinite(opts.seed)) {
      throw new Error('grid-engine: numeric seed required');
    }
    if (typeof window.p5 !== 'function') {
      throw new Error('grid-engine: p5 is not loaded');
    }
    window.p5.disableFriendlyErrors = true; // FES is a real perf drag

    var mode = MODES[opts.mode] ? opts.mode : 'landing';
    var tune = merge(TUNE, MODES[mode], VARIANTS[opts.variant] || null, sheetTune(), opts.tune || null);

    var S = {
      tune: tune,
      mode: mode,
      seed: opts.seed,
      animate: opts.animate === undefined ? (mode === 'card' ? 'hover' : true) : opts.animate,
      interactive: opts.interactive !== false,
      reducedMotion: !!opts.reducedMotion,
      touch: !!opts.touch,
      density: opts.density === 'low' ? 'low' : 'default',
      buildIn: !!opts.buildIn && !opts.reducedMotion && !PAUSED,
      debug: !!opts.debug,
      fieldView: false,
      driftMult: 1,
      ladder: tune.STYLE_LADDER,
      bounds: [tune.T_B1, tune.T_B2, tune.T_B3, tune.T_B4],
      roots: [], tiles: [], field: null, col: null,
      latCW: 1, latCH: 1,
      leafCount: 0, degradeLevel: 0, recoverStreak: 0, lastBudgetMs: 0,
      pointerSeen: false, pointerOn: false, px: 0, py: 0,
      anyEnergy: false, anyTween: false, initialPass: false,
      cardHover: false, looping: false, loopWanted: false, hidden: false,
      buildProgress: 1,
      trans: null, arrivedOnce: false,
      maxDepth: tune.MAX_DEPTH, maxLeavesSoft: tune.MAX_LEAVES_SOFT, maxLeavesHard: tune.MAX_LEAVES_HARD,
      leavesSoft0: tune.MAX_LEAVES_SOFT, leavesHard0: tune.MAX_LEAVES_HARD,
      // culled (scrolling) sheet: the band being worked, the part actually
      // on screen, and the pointer in client coordinates (a page scrolling
      // under a still mouse moves the pointer across the sheet)
      cull: !!opts.cull, view: null, screen: null, fullPaint: false, passNo: 0,
      clientX: -1, clientY: -1, pointerIn: false,
      scrollPos: 0,       // how far the sheet has scrolled up past the screen top
      lastScrollPos: null, scrollV: 0, // the page's smoothed scroll speed (px/ms), see p.draw
      isStill: false,     // still() as of this frame, for the module-level painters
      // displays outlive rebuilds: the numbers a page set, and when each
      // display switched on (a resize must not switch them on again)
      marks: {}, litAt: {},
      nowMs: 0, dt: 16,
      resizeTimer: null,
      dead: false,
      p: null
    };

    // still: nothing may move, whether the visitor asked the OS or the switch
    function still() {
      return S.reducedMotion || PAUSED;
    }

    function envProfile(w) {
      var small = mode !== 'card' && w < tune.MOBILE_MAX_W;
      var low = S.density === 'low';
      S.cellScale = (small || low) ? tune.MOBILE_CELL_SCALE : 1;
      S.maxDepth = small ? Math.min(tune.MOBILE_MAX_DEPTH, tune.MAX_DEPTH) : tune.MAX_DEPTH;
      S.leavesSoft0 = small ? Math.min(tune.MOBILE_MAX_LEAVES, tune.MAX_LEAVES_SOFT) : tune.MAX_LEAVES_SOFT;
      S.leavesHard0 = small ? Math.round(S.leavesSoft0 * 1.33) : tune.MAX_LEAVES_HARD;
      setCaps(S, 1);
    }

    function screenH() {
      return window.innerHeight || document.documentElement.clientHeight || 800;
    }

    // which part of a culled sheet is on screen, plus a margin above and
    // below so the art just out of view is already current when it scrolls
    // in. One layout read per frame.
    function updateView(p) {
      var r = container.getBoundingClientRect();
      var vh = screenH();
      var y0 = clamp(-r.top, 0, p.height), y1 = clamp(vh - r.top, 0, p.height);
      var m = vh * tune.CULL_MARGIN_FRAC;
      S.screen = { y0: y0, y1: y1 };
      S.view = { y0: Math.max(0, y0 - m), y1: Math.min(p.height, y1 + m) };
      S.scrollPos = -r.top;
      S.px = S.clientX - r.left;
      S.py = S.clientY - r.top;
      setCaps(S, (S.view.y1 - S.view.y0) / vh);
    }

    // a sheet several screens tall is one canvas: keep it inside what
    // browsers will allocate (iOS stops near 16.7M pixels per canvas) and
    // under a GPU's texture height, trading a little sharpness if it must
    function densityFor(w, h) {
      var d = Math.min(tune.PIXEL_DENSITY_CAP, window.devicePixelRatio || 1);
      if (!S.cull) return d;
      var budget = S.touch ? 16e6 : 36e6;
      d = Math.min(d, Math.sqrt(budget / Math.max(1, w * h)), 16000 / Math.max(1, h));
      return Math.max(0.5, d);
    }

    function fireTiles() {
      if (typeof opts.onTiles === 'function' && S.tiles.length) {
        opts.onTiles(S.tiles.map(function (t) {
          return { id: t.id, kind: t.kind, x: t.rect.x, y: t.rect.y, w: t.rect.w, h: t.rect.h };
        }));
      }
    }

    function build(p) {
      var w = p.width, h = p.height;
      var rng = mulberry32(S.seed);
      var fbm = makeFbm(S.seed, tune.FBM_OCTAVES, tune.FBM_GAIN);
      envProfile(w);

      // a culled sheet sizes its blobs by the screen, not by its own height,
      // so each screenful reads like a one-screen page
      var featurePx = tune.FIELD_FEATURE_PX > 0
        ? tune.FIELD_FEATURE_PX
        : Math.max(60, tune.FIELD_FEATURE_FRAC * Math.min(w, S.cull ? Math.min(h, screenH()) : h));
      S.field = makeField(fbm, {
        featurePx: featurePx,
        shear: tune.DIAG_SHEAR,
        bias: tune.DIAG_BIAS,
        lo: tune.NOISE_REMAP_LO,
        hi: tune.NOISE_REMAP_HI,
        drift: tune.DRIFT_PER_SEC,
        wph: w + h,
        ox: rng() * 64,
        oy: rng() * 64
      });
      // a sheet built part way down the page starts with its field already
      // where the scroll has taken it (still pages keep the seeded frame)
      if (S.cull && !still()) {
        S.scrollPos = -container.getBoundingClientRect().top;
        S.field.setFlow(-tune.SCROLL_FLOW * S.scrollPos);
      }

      // lattice dims first, tiles claim spans, then the rest becomes roots;
      // rng call order is the contract that keeps a seed reproducible
      var target = tune.CELL_TARGET_PX * ((S.touch || w < tune.MOBILE_MAX_W) && mode !== 'card'
        ? tune.MOBILE_CELL_SCALE : (S.density === 'low' ? tune.MOBILE_CELL_SCALE : 1));
      var cols = clamp(Math.round(w / target), 2, 16);
      var rows = clamp(Math.round(h / target), 1, 24);
      // a page that composed its sheet on its own lattice says how many
      // columns it used (the start page uses a finer one on phones)
      var wantCols = typeof opts.cols === 'function' ? opts.cols() : opts.cols;
      if (wantCols > 0) cols = clamp(Math.round(wantCols), 2, 48);
      var stacked = (S.touch || w < tune.MOBILE_MAX_W) && mode === 'landing';
      // tiles may be a function so pages can re-derive spans per rebuild
      var tileDefs = typeof opts.tiles === 'function' ? opts.tiles() : opts.tiles;
      var navCount = (tileDefs || []).filter(function (t) { return t.kind !== 'text' && t.kind !== 'photo'; }).length;
      if (stacked && navCount) rows = Math.max(rows, 2 + navCount * 2);
      // a page that composed its sheet in rows says how many; it sized the
      // container to match, so the cells stay square
      var wantRows = typeof opts.rows === 'function' ? opts.rows() : opts.rows;
      if (wantRows > 0) rows = clamp(Math.round(wantRows), 1, 400);
      var cw = w / cols, ch = h / rows;
      S.latCW = cw;
      S.latCH = ch;
      S.latCols = cols;
      S.latRows = rows;

      S.tiles = (tileDefs && tileDefs.length)
        ? placeTiles(tileDefs, cols, rows, rng, tune, stacked, cw, ch, opts.layout)
        : [];
      // until the page measures them again, displays keep their last place
      for (var mi = 0; mi < S.tiles.length; mi++) S.tiles[mi].marks = S.marks[S.tiles[mi].id] || null;

      var lattice = makeLatticeAt(w, h, cols, rows, cw, ch, rng, tune, S.tiles);
      S.roots = lattice.roots;

      // initial full pass: exact styles, full cascade, no dwell smoothing
      S.nowMs = p.millis();
      S.dt = 16;
      S.pointerOn = false;
      S.degradeLevel = 0;
      S.recoverStreak = 0;
      // a culled sheet resolves all of itself once, with a budget for every
      // screen it holds; the first frame paints all of it
      if (S.cull) setCaps(S, h / screenH());
      S.initialPass = true;
      updateTree(S);
      S.initialPass = false;
      S.fullPaint = S.cull;

      // a rebuild while frozen must land on the finished sheet: with no loop
      // running there are no frames to carry a build-in to 1
      S.buildProgress = (S.buildIn && !still()) ? 0 : 1;

      // arriving from a mold exit: start fully consumed and retreat.
      // Only on the first build - resize rebuilds must not replay it.
      if (opts.arrive && !still() && !S.arrivedOnce && w > 2) {
        S.arrivedOnce = true;
        S.buildProgress = 1;
        S.trans = {
          mode: 'in',
          t: 0,
          // culled: centred on the screen once the first frame knows it
          origin: S.cull ? null : { x: w / 2, y: h / 2 },
          maxDist: S.cull ? 0 : moldMaxDist(null, { width: w, height: h }),
          cb: typeof opts.onArrived === 'function' ? opts.onArrived : null
        };
        // overlays must never stay hidden if frames stall before reveal ends
        clearTimeout(S.arriveTimer);
        S.arriveTimer = setTimeout(function () {
          if (S.dead || !S.trans || S.trans.mode !== 'in') return;
          var cb = S.trans.cb;
          S.trans = null;
          // a culled sheet still holds ink off screen: clear it all at once
          S.fullPaint = S.cull;
          if (cb) cb();
          if (S.p && !S.looping) S.p.redraw();
        }, tune.MOLD_IN_MS + 400);
      } else if (opts.arrive && !S.arrivedOnce && w > 2) {
        // reduced motion: no animation, but the page must still un-hide
        S.arrivedOnce = true;
        if (typeof opts.onArrived === 'function') opts.onArrived();
      }

      fireTiles();
    }

    // wrapper keeps makeLattice pure while build() controls the dims
    function makeLatticeAt(w, h, cols, rows, cw, ch, rng, T, tiles) {
      var taken = [];
      for (var r = 0; r < rows; r++) taken.push(new Array(cols).fill(false));
      tiles.forEach(function (tile) {
        var sp = tile.span;
        for (var rr = sp.r0; rr < Math.min(rows, sp.r0 + sp.rs); rr++) {
          for (var cc = sp.c0; cc < Math.min(cols, sp.c0 + sp.cs); cc++) taken[rr][cc] = true;
        }
      });
      var roots = [];
      function isFree(r, c) { return r < rows && c < cols && !taken[r][c]; }
      function claim(r0, c0, rs, cs) {
        for (var r = r0; r < r0 + rs; r++) for (var c = c0; c < c0 + cs; c++) taken[r][c] = true;
        roots.push(makeNode(c0 * cw, r0 * ch, cs * cw, rs * ch, 0));
      }
      for (var rr = 0; rr < rows; rr++) {
        for (var cc = 0; cc < cols; cc++) {
          if (taken[rr][cc]) continue;
          if (rng() < T.MERGE_P) {
            var shape = rng();
            if (shape < 0.4 && isFree(rr, cc + 1)) { claim(rr, cc, 1, 2); continue; }
            if (shape < 0.7 && isFree(rr + 1, cc)) { claim(rr, cc, 2, 1); continue; }
            if (isFree(rr, cc + 1) && isFree(rr + 1, cc) && isFree(rr + 1, cc + 1)) { claim(rr, cc, 2, 2); continue; }
          }
          claim(rr, cc, 1, 1);
        }
      }
      return { roots: roots };
    }

    function safeRedraw() {
      if (!S.dead && S.p && !S.looping && !S.loopWanted) S.p.redraw();
    }

    var sketchFn = function (p) {
      S.p = p;

      p.setup = function () {
        p.pixelDensity(densityFor(Math.max(2, container.clientWidth), Math.max(2, container.clientHeight)));
        var renderer = p.createCanvas(Math.max(2, container.clientWidth), Math.max(2, container.clientHeight));
        renderer.elt.setAttribute('aria-hidden', 'true'); // hosts carry semantics
        // paper and ink are the two inks; ground and line say which is the
        // sheet and which draws on it (swapped on a dark sheet)
        var dark = !!tune.DARK;
        var paper = p.color(tune.PAPER), ink = p.color(tune.INK);
        var ground = dark ? ink : paper;
        var line = p.color(dark ? tune.LINE_DARK : tune.LINE || tune.INK);
        var panel = dark ? ink : p.color(tune.PANEL);
        // a nav tile at rest and turned over, each with its words in the
        // other colour: ink turning to paper. On a soft sheet it never turns
        // over: it rests on the panel with ink words and answers the pointer
        // with its frame, like a card (navCard)
        var navPanel = !!tune.NAV_PANEL && !dark;
        S.dark = dark;
        S.navCard = navPanel;
        S.col = {
          paper: paper, ink: ink, panel: panel, accent: p.color(tune.ACCENT),
          ledOff: p.color(tune.LED_OFF),
          ground: ground, line: line,
          frame: p.color(dark ? tune.FRAME_DARK : tune.FRAME || tune.LINE || tune.INK),
          hatch: p.lerpColor(ground, line, clamp(tune.HATCH_MIX, 0, 1)),
          navRest: navPanel ? panel : ink, navRestWord: navPanel ? ink : paper,
          navOn: navPanel ? panel : paper, navOnWord: ink
        };
        build(p);
        if (S.animate === true && !still()) {
          S.loopWanted = true;
          S.looping = true;
        } else {
          p.noLoop(); // p5 still runs draw() once after setup
        }
      };

      p.draw = function () {
        // built at 0x0 (hidden/detached tab): heal on the first live frame
        if ((p.width <= 2 || p.height <= 2) && container.clientWidth > 2) {
          rebuildToContainer();
        }
        // own frame clock: p5's deltaTime is unreliable under manual
        // redraw() pumping, and wall time is what animations should follow
        var nowMs = p.millis();
        var dt = S.lastFrameMs === undefined ? 16 : nowMs - S.lastFrameMs;
        S.lastFrameMs = nowMs;
        dt = Math.max(0.01, Math.min(dt, tune.DT_CLAMP_MS));
        S.dt = dt;
        S.nowMs = nowMs;
        S.isStill = still();

        // time evolution
        if (mode === 'card') {
          if (S.cardHover && !still()) {
            S.field.advance(dt * S.driftMult);
          } else {
            var t = S.field.getT();
            if (t !== 0) { // settle back to the seeded identity frame
              t += -t * (1 - Math.exp(-dt / tune.CARD_T_RETURN_TAU_MS));
              if (Math.abs(t) < 0.0004) t = 0;
              S.field.setT(t);
            }
          }
        } else if (S.animate === true && !still()) {
          S.field.advance(dt * S.driftMult);
        }

        // ambient pointer (window-level tracking; overlays cannot block it).
        // A culled sheet reads it fresh against where the sheet is now, so
        // scrolling under a still mouse ripples the art passing beneath it.
        if (S.cull) {
          updateView(p);
          S.pointerOn = S.interactive && !still() && !S.touch && S.pointerIn &&
            S.px >= 0 && S.py >= 0 && S.px <= p.width && S.py <= p.height;
          // scrolling plays the field: it drifts at a share of the page's
          // speed, capped, and eases in and out, so it carries on a moment
          // after the page stops (the off-screen parts settle in updateTree)
          if (!still() && tune.SCROLL_FLOW) {
            var moved = S.lastScrollPos === null ? 0 : S.scrollPos - S.lastScrollPos;
            // a jump (a restored scroll, a resize) is not scrolling
            if (Math.abs(moved) > screenH()) moved = 0;
            // wheels and trackpads scroll in steps: smooth the page's speed
            // first, then cap what the field takes from it
            // (held to what the cap lets through, so a fast fling is not
            // remembered: the field eases out as soon as the page stops)
            var vMax = tune.SCROLL_FLOW_MAX_PX_S / 1000, sMax = vMax / tune.SCROLL_FLOW;
            S.scrollV += (moved / dt - S.scrollV) * (1 - Math.exp(-dt / tune.SCROLL_FLOW_TAU_MS));
            S.scrollV = clamp(S.scrollV, -sMax, sMax);
            if (moved === 0 && Math.abs(S.scrollV) < 1e-3) S.scrollV = 0;
            if (S.scrollV) S.field.setFlow(S.field.getFlow() - tune.SCROLL_FLOW * S.scrollV * dt);
          }
          S.lastScrollPos = S.scrollPos;
        } else {
          S.pointerOn = S.interactive && !still() && !S.touch && S.pointerSeen &&
            p.mouseX >= 0 && p.mouseY >= 0 && p.mouseX <= p.width && p.mouseY <= p.height;
          S.px = p.mouseX;
          S.py = p.mouseY;
        }

        // tile hover wipe (reduced motion snaps; setTileHover repaints)
        var tilesAnimating = false;
        for (var i = 0; i < S.tiles.length; i++) {
          var tl = S.tiles[i];
          if (tl.kind !== 'nav' && !tl.hoverable) continue;
          var tt = tl.hovered ? 1 : 0;
          // a frame lights from where the pointer came in; from the
          // top-left corner when focus came from the keyboard
          if (framesHover(tl, S) && tl.hovered && tl.hoverT === 0) {
            var rr = tl.rect;
            var near = S.pointerOn && S.px > rr.x - 40 && S.px < rr.x + rr.w + 40 &&
              S.py > rr.y - 40 && S.py < rr.y + rr.h + 40;
            tl.hoverFrom = near ? perimNearest(rr, S.px, S.py) : 0;
          }
          if (still()) {
            tl.hoverT = tt;
          } else if (tl.hoverT !== tt) {
            var step = dt / (framesHover(tl, S) ? tune.FRAME_RUN_MS : tune.TILE_HOVER_EASE_MS);
            tl.hoverT = tt > tl.hoverT ? Math.min(1, tl.hoverT + step) : Math.max(0, tl.hoverT - step);
            if (tl.hoverT !== tt) tilesAnimating = true;
          }
        }

        // a tile changing span (the about page's fun-fact deck) eases from
        // its old cell to the new one; overlays follow via onTiles per frame
        var tileMoving = false;
        for (var ti = 0; ti < S.tiles.length; ti++) {
          var tl2 = S.tiles[ti];
          if (!tl2.anim) continue;
          tl2.anim.t = Math.min(1, tl2.anim.t + dt / tl2.anim.ms);
          var e2 = easeOutCubic(tl2.anim.t);
          var a = tl2.anim.from, b = tl2.anim.to;
          tl2.rect = {
            x: Math.round(a.x + (b.x - a.x) * e2),
            y: Math.round(a.y + (b.y - a.y) * e2),
            w: Math.round(a.w + (b.w - a.w) * e2),
            h: Math.round(a.h + (b.h - a.h) * e2)
          };
          if (tl2.anim.t >= 1) { tl2.rect = b; tl2.anim = null; }
          tileMoving = true;
        }

        updateTree(S);
        adjustBudget(S);
        renderFrame(p, S);
        if (tileMoving) fireTiles();

        // card mode: stop looping once fully settled
        if (S.animate === 'hover' && S.looping && !S.cardHover &&
            S.field.getT() === 0 && !S.anyEnergy && !S.anyTween && !tilesAnimating) {
          S.looping = false;
          p.noLoop();
        }
      };

      p.mouseMoved = function () { S.pointerSeen = true; };
    };

    var instance = new window.p5(sketchFn, container);

    function rebuildToContainer() {
      if (S.dead || !S.p) return;
      var w2 = Math.max(2, container.clientWidth), h2 = Math.max(2, container.clientHeight);
      if (S.cull) {
        var d2 = densityFor(w2, h2);
        if (Math.abs(d2 - S.p.pixelDensity()) > 0.01) S.p.pixelDensity(d2);
      }
      S.p.resizeCanvas(w2, h2, true);
      build(S.p);
      if (!S.looping) S.p.redraw();
    }

    function scheduleRebuildIfResized() {
      if (S.dead || !S.p) return;
      var w = container.clientWidth, h = container.clientHeight;
      if (!w || !h) return;
      if (w === S.p.width && h === S.p.height) return;
      clearTimeout(S.resizeTimer);
      // a canvas built while the tab had no dimensions heals immediately;
      // the debounce only exists to coalesce real drag-resizes
      if (S.p.width <= 2 || S.p.height <= 2) { rebuildToContainer(); return; }
      S.resizeTimer = setTimeout(rebuildToContainer, tune.RESIZE_DEBOUNCE_MS);
    }

    /* the page-wide switch flipped. Freezing snaps rather than eases: with
       the loop stopped there are no frames to decay a ripple, so the hover
       energy and any running tween are settled by hand, then painted once. */
    function onMotion() {
      if (S.dead || !S.p) return;
      if (still()) {
        S.loopWanted = false;
        S.looping = false;
        S.p.noLoop();
        S.pointerOn = false;
        S.cardHover = false;
        dropEnergy(S.roots);
        var moved = false;
        for (var i = 0; i < S.tiles.length; i++) {
          var t = S.tiles[i];
          t.hoverT = t.hovered ? 1 : 0;
          t.intro = null; // a frame frozen mid-run would stay red
          if (t.anim) { t.rect = t.anim.to; t.anim = null; moved = true; }
        }
        S.buildProgress = 1;
        // the tree still holds hover splits and mid-flight style tweens:
        // resolve both to their steady state, then paint that one frame
        // (a culled sheet settles and paints all of itself: no frames will
        // follow to bring the parts out of view up to date)
        S.nowMs = S.p.millis();
        S.dt = 16;
        if (S.cull) setCaps(S, S.p.height / screenH());
        S.initialPass = true;
        updateTree(S);
        S.initialPass = false;
        S.fullPaint = S.cull;
        S.p.redraw();
        if (moved) fireTiles();
      } else if (S.animate === true) {
        S.loopWanted = true;
        S.looping = true;
        if (!S.hidden) S.p.loop();
      } else {
        safeRedraw();
      }
    }
    listeners.push(onMotion);

    function dropEnergy(nodes) {
      for (var i = 0; i < nodes.length; i++) {
        nodes[i].energy = 0;
        if (nodes[i].children) dropEnergy(nodes[i].children);
      }
    }

    function onVisibility() {
      if (S.dead) return;
      S.hidden = document.hidden;
      if (S.hidden) {
        if (S.p) S.p.noLoop();
      } else {
        if (S.p && (S.loopWanted || S.looping)) S.p.loop();
        // ResizeObserver does not deliver while a tab is not rendering, so a
        // resize that happened in the background is caught here instead
        scheduleRebuildIfResized();
      }
    }
    document.addEventListener('visibilitychange', onVisibility);

    var ro = null;
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(scheduleRebuildIfResized);
      ro.observe(container);
    }

    // a culled sheet keeps the pointer in client coordinates (see p.draw)
    function onPointerMove(ev) {
      S.clientX = ev.clientX;
      S.clientY = ev.clientY;
      S.pointerIn = true;
    }
    function onPointerOut(ev) {
      if (!ev.relatedTarget) S.pointerIn = false;
    }
    if (S.cull) {
      window.addEventListener('mousemove', onPointerMove, { passive: true });
      document.addEventListener('mouseout', onPointerOut);
    }

    var handle = {
      p: instance,

      getTiles: function () {
        return S.tiles.map(function (t) {
          return { id: t.id, kind: t.kind, x: t.rect.x, y: t.rect.y, w: t.rect.w, h: t.rect.h, hovered: t.hovered };
        });
      },

      // move a tile to another lattice span, easing the cell open or shut.
      // { spanFrac, lines, animateMs } - lines replace the pixel-face label,
      // so an expanded cell can drop its title and show HTML content instead
      setTileState: function (id, opts) {
        if (S.dead || !S.p) return;
        opts = opts || {};
        var tile = null, i;
        for (i = 0; i < S.tiles.length; i++) if (S.tiles[i].id === id) tile = S.tiles[i];
        if (!tile) return;
        if (opts.lines !== undefined) tile.lines = normLines(opts.lines);
        if (opts.spanFrac && S.latCols) {
          var f = opts.spanFrac;
          var c0 = clamp(Math.round((f.x0 || 0) * S.latCols), 0, S.latCols - 1);
          var c1 = clamp(Math.round((f.x1 || 1) * S.latCols), c0 + 1, S.latCols);
          var r0 = clamp(Math.round((f.y0 || 0) * S.latRows), 0, S.latRows - 1);
          var r1 = clamp(Math.round((f.y1 || 1) * S.latRows), r0 + 1, S.latRows);
          var next = {
            x: Math.round(c0 * S.latCW), y: Math.round(r0 * S.latCH),
            w: Math.round((c1 - c0) * S.latCW), h: Math.round((r1 - r0) * S.latCH)
          };
          tile.span = { c0: c0, r0: r0, cs: c1 - c0, rs: r1 - r0 };
          var ms = opts.animateMs | 0;
          if (ms > 0 && !still()) {
            tile.anim = { from: tile.rect, to: next, t: 0, ms: ms };
          } else {
            tile.rect = next;
            tile.anim = null;
            fireTiles();
          }
        }
        if (!still() && !S.looping && !S.hidden) { S.looping = true; S.p.loop(); }
        if (still() || S.animate === false) safeRedraw();
      },

      // paint a cell shorter than its span: a list that hugs its content
      // should not leave an empty box below it. Width/x stay lattice-true.
      setTileHeight: function (id, px) {
        if (S.dead || !S.p || !(px > 0)) return;
        for (var i = 0; i < S.tiles.length; i++) {
          if (S.tiles[i].id !== id) continue;
          var t = S.tiles[i];
          if (t.rect.h === Math.round(px)) return;
          t.rect = { x: t.rect.x, y: t.rect.y, w: t.rect.w, h: Math.round(px) };
          t.anim = null;
          fireTiles();
          if (!S.looping) safeRedraw();
          return;
        }
      },

      // dot-matrix displays inside a text tile, e.g. a case's result:
      // [{ t: '500+', x, y, ps, cols?, rows? }], x/y in px from the tile's
      // corner, ps the dot pitch; cols/rows ask for a bigger panel with the
      // words in its middle. They are kept through rebuilds until set again.
      // Returns how many it can draw: a text with a glyph the face lacks is
      // skipped, and the page should keep showing its own text for that one.
      setTileMarks: function (id, marks) {
        if (S.dead) return 0;
        var list = [];
        (marks || []).forEach(function (m) {
          // lines: several lines in one display, gap unlit rows apart
          var lines = (m.lines || [m.t]).map(function (s) {
            return String(s || '').toUpperCase().trim();
          }).filter(Boolean);
          var grid = lines.length ? markLines(lines, m.cols, m.rows, m.gap) : null;
          if (!grid) return;
          list.push({
            t: lines.join(' '), grid: grid, x: Math.round(m.x), y: Math.round(m.y),
            ps: Math.max(2, Math.round(m.ps) || 5),
            ms: m.ms > 0 ? m.ms : 0 // how long it takes to switch on
          });
        });
        S.marks[id] = list.length ? list : null;
        for (var i = 0; i < S.tiles.length; i++) {
          if (S.tiles[i].id === id) S.tiles[i].marks = S.marks[id];
        }
        // a still sheet only paints when asked, and all of itself
        if (S.cull && S.isStill) S.fullPaint = true;
        safeRedraw();
        return list.length;
      },

      // a text tile's first-load moment: its frame lights red round from
      // the top-left corner, holds, and cools back to ink. Nothing when the
      // artwork is still (reduced motion, or the motion switch).
      introTile: function (id) {
        if (S.dead || !S.p || still()) return false;
        var hit = false;
        for (var i = 0; i < S.tiles.length; i++) {
          if (S.tiles[i].id === id && S.tiles[i].kind === 'text') {
            S.tiles[i].intro = { at: null };
            hit = true;
          }
        }
        if (hit && !S.looping && !S.hidden) { S.looping = true; S.p.loop(); }
        return hit;
      },

      setTileHover: function (id) {
        var changed = false;
        for (var i = 0; i < S.tiles.length; i++) {
          if (S.tiles[i].kind !== 'nav' && !S.tiles[i].hoverable) continue;
          var hov = S.tiles[i].id === id;
          if (S.tiles[i].hovered !== hov) { S.tiles[i].hovered = hov; changed = true; }
        }
        // a state change must paint even under reduced motion / paused / noLoop
        if (changed && (still() || S.animate === false)) safeRedraw();
      },

      setHover: function (on) {
        if (S.dead || S.animate !== 'hover') return;
        S.cardHover = !!on;
        if (!S.hidden && !S.looping && S.p && !still()) {
          S.looping = true;
          S.p.loop(); // drawFrame stops itself once settled
        }
      },

      // leaf cell under a canvas-space point; null over tiles / outside.
      // minW (optional) stops the descent before cells get narrower than
      // that, so dense artwork still answers with a usable block
      cellAt: function (x, y, minW) {
        for (var i = 0; i < S.roots.length; i++) {
          var n = S.roots[i];
          if (x < n.x || y < n.y || x >= n.x + n.w || y >= n.y + n.h) continue;
          while (n.children) {
            if (minW && n.w / 2 < minW) break;
            var idx = (x >= n.x + n.w / 2 ? 1 : 0) + (y >= n.y + n.h / 2 ? 2 : 0);
            n = n.children[idx];
          }
          return { x: n.x, y: n.y, w: n.w, h: n.h };
        }
        return null;
      },

      regenerate: function (seed) {
        if (S.dead || !S.p) return;
        if (typeof seed === 'number' && isFinite(seed)) S.seed = seed;
        build(S.p);
        if (!S.looping) S.p.redraw();
      },

      // consume the sheet from `origin` (canvas px; defaults to center),
      // then hand control back (used for page exits); under reduced motion
      // the callback fires immediately
      sweepOut: function (origin, onDone) {
        if (typeof origin === 'function') { onDone = origin; origin = null; }
        if (S.dead || still() || S.hidden || !S.p) {
          if (onDone) onDone();
          return;
        }
        if (S.trans) return; // already transitioning
        // a culled sheet only has to fill the screen: measure the reach to
        // its far corner, not to the bottom of the whole sheet
        var sc = S.cull && S.screen ? { x0: 0, x1: S.p.width, y0: S.screen.y0, y1: S.screen.y1 } : null;
        S.trans = {
          mode: 'out',
          t: 0,
          origin: origin || (sc ? null : { x: S.p.width / 2, y: S.p.height / 2 }),
          maxDist: sc ? (origin ? moldMaxDistRect(origin, sc) : 0) : moldMaxDist(origin, S.p),
          cb: onDone || null
        };
        if (!S.looping && !S.loopWanted) { S.looping = true; S.p.loop(); }
        // navigation must never depend on frames actually running: if rAF
        // stalls (tab hidden mid-click), a timer completes the exit anyway
        clearTimeout(S.sweepTimer);
        S.sweepTimer = setTimeout(function () {
          if (S.dead || !S.trans || !S.trans.cb) return;
          var cb = S.trans.cb;
          S.trans.cb = null;
          cb();
        }, tune.MOLD_OUT_MS + 300);
      },

      // 'out' | 'in' | null - what transition is running (debug/tests)
      transition: function () { return S.trans ? S.trans.mode : null; },

      // the lattice this build settled on, so pages can align their own
      // (non-tile) content to the same column and row lines
      lattice: function () {
        return { cols: S.latCols, rows: S.latRows, cw: S.latCW, ch: S.latCH };
      },

      setDrift: function (mult) { S.driftMult = clamp(+mult || 1, 0, 50); },
      setDebug: function (on) { S.debug = !!on; safeRedraw(); },
      setFieldView: function (on) { S.fieldView = !!on; safeRedraw(); },

      destroy: function () {
        if (S.dead) return;
        S.dead = true;
        clearTimeout(S.resizeTimer);
        clearTimeout(S.sweepTimer);
        clearTimeout(S.arriveTimer);
        if (ro) ro.disconnect();
        var li = listeners.indexOf(onMotion);
        if (li !== -1) listeners.splice(li, 1);
        document.removeEventListener('visibilitychange', onVisibility);
        window.removeEventListener('mousemove', onPointerMove);
        document.removeEventListener('mouseout', onPointerOut);
        instance.remove();
        S.p = null;
      }
    };

    return handle;
  }

  window.createGridSketch = createGridSketch;
  window.pixelWordSVG = pixelWordSVG;
  // how many dot columns a word takes in the pixel face (pages that fit a
  // display to a box, the start page's headline)
  window.pixelWordCols = function (text) { return wordCols(String(text).toUpperCase()); };
})();
