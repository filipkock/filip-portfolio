# Filip Kockendal - portfolio

Personal portfolio and landing page. A parametric black and white grid system,
drawn live with p5.js: recursive quadtree subdivision, dithered noise fields,
plotter-pen aesthetic.

Plain HTML/CSS/JS. No build step, no framework. The only dependency is p5.js,
loaded from a pinned CDN.

## Run

```
python3 dev/serve.py 8137
# -> http://localhost:8137 (no-cache, edits show on plain reload)
```

Plain `python3 -m http.server` works too, but the browser will cache
js/css heuristically - you then need hard refreshes after every edit.

Opening `index.html` directly from the filesystem also works (all scripts are
classic scripts, no modules).

## Structure

```
index.html                     start page: one artwork sheet that scrolls
                               (pitch, cases, CV timeline, side quests,
                               about, contact)
work.html                      redirect to index.html#work (old links)
about.html                     bio panel, action tiles, fun-fact drawer
art.html                       generative art gallery (tag-filterable)
case-ai-journal.html           P-01 case study
case-continuous-research.html  P-04 case study
case-helfo-settlements.html    P-02 case study
case-poka-reminder.html        P-03 case study
css/style.css                  the single shared stylesheet
js/grid-engine.js              the generative engine (window.createGridSketch)
js/landing.js                  start page: composes the sheet, opening, menu,
                               hovers, exits
js/reveal.js                   start page: words and pictures switch on as
                               they scroll in
js/work.js                     case shots: embeds, stills, clips
js/about.js                    about page: cells, photo hovers, fact drawer
js/case.js                     case pages: paper channel, section index,
                               #section landing
js/interactions.js             shared: red dot cursor, sound + motion switches
js/site.js                     art page: header strips, thumbs, tag filter
assets/                        img, video, fonts (some slots still empty)
assets/icons/pixelarticons/    the icons (Pixelarticons, MIT, license inside)
dev/engine-test.html           engine playground: seeds, modes, HUD
dev/serve.py                   the no-cache server used by Run, above
```

## Edit

- Content lives directly in the HTML files.
- The one-line story, "I make digital products pretty, fun and easy",
  is said on the start page (the pitch's h1 with its `data-lines` and
  `data-lines-narrow`, and the meta and og descriptions) and on the about
  page (the first bio paragraph and the meta description). Change it in all
  of them together.
- About page fun facts: each fact is an `<li class="ff-fact">` in about.html
  (heading + one paragraph). `js/about.js` turns the list into a click-through
  deck and builds one tick per item, so adding or removing a fact is a pure
  HTML edit. Without JS the whole list just shows.
- About page photos: drop `me-01.jpg`, `me-02.jpg`, `me-03.jpg` into
  `assets/img/` - the hover cells show a checker placeholder until then.
  The RESUME tile points at the CV PDF (see the last point under Edit).
- Every generative canvas is a `data-sketch` host; its `data-seed` is the
  piece's stable identity. Seeds are curated by eye - change one and the
  thumbnail changes forever, so pick deliberately (use the playground).
- Case study media: each `.img-slot` holds a real `<img>` or `<video>` at the
  path in the markup, and falls back to a checker placeholder until that file
  exists. Still missing: `assets/img/case-research/backlog.png`. The invoice
  example in P-04 has no outcome yet: what it needs is in an HTML comment
  above the box, nothing unfinished shows on the page.
- Case study results: the three numbers under the title are
  `ul.case-metrics.case-metrics--top` (number in `<strong>`, label in
  `<span>`). They sit flush on top of the facts row, and become number and
  label rows on a phone or in a narrow column. P-04 has process numbers
  there, not outcomes. With JS each number is set in the pixel face, like
  the start page's results (`data-px` on the `<strong>`): one dot size for
  the whole strip, the one the longest result on any case page (8 MONTHS)
  needs to fit a third of it. A number with a character the face lacks
  stays type.
- Case and section titles (the `h1` and every `h2.case-h`) carry
  `data-px="words"`: with JS each word becomes a picture in the pixel face
  (`pixelLabels` in `js/interactions.js`), a whole number of px per dot, sized
  from the column so the longest word on any case page fits (SETTLEMENTS for
  a title, PRACTITIONERS for a section). Without JS they show as type. The
  facts under the results (role, team, timeline, platform) each wear a grey
  icon (Icons, below).
- Next project: every case ends on `a.case-nextup` (label, title, one line),
  in order P-01, P-02, P-03, P-04 and back to P-01. Add a case and you add it
  to this chain by hand. It is built like a start page card: the panel grey
  in its frame, red round the frame under the pointer, the title in the
  pixel face and a pixel arrow that steps forward.
- Case study hero: one `.shot-frame` per screen inside `[data-shot]`, one
  `.shot-switch` button per frame (matched on `data-view`), and the first
  frame in the markup is the one the page opens with. P-01 runs HERO /
  DESKTOP / MOBILE. A wide frame that is not the band's 16/9 declares its own
  `--shot-ratio` inline, so it sits narrower instead of being cropped; a phone
  frame adds `shot-frame--phone`. Marks are placed in image percentages, so
  they need no attention when the band resizes. Without JS every frame shows.
- Start page: one artwork sheet, several screens tall, that scrolls with
  the page (`js/landing.js`). Everything on it is a cell of the lattice, a
  `[data-cell]` element in index.html: the name and the menu in the top
  corners, the pitch (`.cell-hero`), centred in the first
  screen, three full-width dividers (`#work` "01 PRODUCT DESIGN", `#cv`
  "02 WORK HISTORY" and `#more` "03 MORE OF ME"), one card per case study
  (`a.cell-case`), the work in progress (`.cell-wip`), the CV timeline
  (below), three cards for the rest of me (About, Side quests, Say hi:
  `a.cell-case.cell-more`, built the same way as the cases) and the links
  at the foot. `landing.js` measures each card at its column span, gives it
  whole lattice rows (each card as many as its own words need), and packs
  the cells so two of them only ever meet at a corner, never along an edge.
  Cards and the pitch keep to a zone in the middle with whole columns of art
  on both sides, so no card ever touches the page edge; only the dividers
  and the corners run to it. The divider words line up with the cards'
  text. The artwork fills everything in between, and the engine repaints
  only the part of the sheet on screen (`cull: true`). The case studies
  step down the zone one at a time, zig-zagging left and right, each about
  540px wide and alone in its rows (`cards(..., solo)` in `landing.js`), so
  each gets its own screen; the work in progress follows the same way. The
  More of me cards zig-zag in pairs, and where two do not fit side by side
  they too step down one at a time.
- Every page is the soft sheet: bright paper, with every cell that holds
  words (the pitch, the cards, the dividers, the year spine, the doors, the
  bio, a case's document) a step darker (`--panel`, `#f0f0f0`), the
  lattice in a mid grey (`--line`) instead of ink, and the frames round the
  words a step darker than that (`--frame`). The three are set once in
  `:root` in the CSS, and the engine reads them back from the page
  (`sheetTune()` in `js/grid-engine.js`; the start page's `softTune()` in
  `js/landing.js` does the same) with `NAV_PANEL` and `HATCH_MIX` 0.35, so the art's shading sits a third of the way from ground to line and
  the words lead. `NAV_PANEL` makes a door (a nav tile: the CV door, the
  About page's CONTACT ME, RESUME and LINKEDIN) work like a card: under the
  pointer the panel stays and red runs round its frame. Ink is for what is
  current, pressed or under the pointer (the menu's current item, a pressed
  tab, a button under the pointer), never a resting block. The dark
  version is one switch away: add `theme-dark` to the `<html>` class in
  index.html and the tokens and the engine (`DARK`) turn the start page
  into the negative, an ink ground with light lines (not checked again since
  every page took the soft sheet). The page change stays black on every
  page (`--night`), and `--on-accent` is the colour of words on the red.
- Phones get a finer lattice (about 40px cells, the engine's `cols` option)
  so there is a column of art beside the cards there too.
- Every visit opens like a page change: the head script in index.html
  starts the page black, the engine pulls the ink back towards the middle,
  then the pitch's frame runs red round its edge, holds and cools to the
  frame colour (`introTile`) while its headline lights dot by dot and its
  button switches on under covers in the cell's own grey (`base` in
  `js/reveal.js`). Not under reduced motion or with the motion switch off.
- Words and pictures switch on as they scroll into view, the way the pixel
  words in the dividers do (`js/reveal.js`): a part waits, transparent,
  until it rises into the lower part of the screen, then shows through a
  grid of squares in the colour of the cell behind it (the panel grey in
  the start page's word cells, otherwise `--paper`: `base` in
  `js/reveal.js`) that clear in a rough sweep from the left. Headings get a thin
  front of squares in the type's colour on the sweep. A waiting part
  keeps its place, its tab stop and its words for screen readers, and
  tabbing to it shows it at once.
- The menu names the start page's sections (01 WORK, 02 CV, 03 MORE OF ME,
  04 SAY HI). Once its corner has scrolled away it docks to the top of the window
  (a framed strip on a laptop, a bar across the top on a phone) and inks in
  the section on screen (`aria-current="location"`).
- A card holds its picture and its words in one frame: a kicker, the shot,
  the title, one line on what it is, one result (`.case-result`: the number
  in `<strong>`, its label in `<span>`) and a foot with the way in, kept at
  the bottom of the card (`margin-top: auto` on `.case-foot`) so a tall
  card's spare room sits above it. Hovering
  a card lights its frame on the canvas like a strip of LEDs: red runs both
  ways round it from where the pointer came in until the ends meet (the
  engine's tile hover). The way in ("Read the case" and a pixel arrow) does not fill
  like a button: its words underline from the left and the arrow steps
  forward.
  "Say hi" has a dot panel instead of a picture (`.hi-led`, drawn by the
  engine with `setTileMarks`) and the address in big type; the whole card
  is the mail link. To add a case, add an `a.cell-case` with the next
  `data-cell` (`case-5`) and put that id in `CASES` in `js/landing.js`.
- Card copy is short and says each thing once. The kicker is the type and
  the year (or the place), the line is one plain sentence of about 15 words
  on what it is, the result is one number with a label of a few words, and
  the foot is the role, in the same format on every case (`Sole designer`,
  `Designer + session lead`), then the way in. The way in always sits at the
  foot's right end (`margin-left: auto` on `.case-go`), so a foot can be just
  the way in: About me has no number, and Side quests and Say hi have no
  role. The whole story lives on the case and about pages, so a second fact
  goes there, not on the card.
- Type has three voices on every page, and new parts keep to them: the
  pixel face for the big things (the headline, the dividers, the years, the
  results, the menu, and on a case page its title, section titles, results
  and the next case's title); the sans for titles (sentence case, medium
  weight) and body text; the small uppercase mono for labels (kickers,
  feet, captions, buttons). Links inside a cell (`.cell-links`) underline
  from the left on hover, like a card's way in. A button is a white box in a
  hairline frame that inks in under the pointer (See the work, the sound
  and motion switches, the fun facts steps).
- Icons: a few from Pixelarticons (MIT, by Gerrit Halfmann), kept as SVG
  files in `assets/icons/pixelarticons/` with the license. They are drawn on
  square dots like the pixel face. Each is a 12px CSS mask (`.ico` plus one
  `.ico-<name>` class per file), so one icon dot lands on one CSS pixel and
  stays crisp on a retina screen. Beside a label an icon is grey
  (`--gray-2`), a hint: the card kickers (web app, iOS app, research,
  design system, place, art, email), the case facts and the About basics.
  In a link or a button it takes the words' colour: the arrows in the card
  feet, on See the work and on the fun facts steps, and the external and
  mail marks on links. Icons only decorate, so each is `aria-hidden`; the
  words beside it say everything. To add one, copy its SVG from the
  package into that folder and add an `.ico-<name>` rule. A label gets one
  icon at most, and the canvas-drawn doors get none (their words are sized
  to fill the cell, so a fixed icon could land on them).
- A case's result number is a small dot-matrix display the engine draws in
  the art's own squares, lit on a fine grid of unlit dots
  (`setTileMarks`). `landing.js` measures where the `<strong>` sits and
  hands the engine its text; the CSS gives that box the display's height
  (nine dots of 5px) and turns the text transparent once the display is
  there, so screen readers and copying still get it. The pixel face has
  A-Z, 0-9 and `& - + . , : ( ) ? %`. A number with any other character keeps
  showing as type, and so does every number without JS.
- Scrolling plays the start page's artwork, gently: the field drifts
  against the page at a small share of its speed (`SCROLL_FLOW`), never
  faster than `SCROLL_FLOW_MAX_PX_S`, and eases out within a second of the
  page stopping (`SCROLL_FLOW_TAU_MS`, all in `TUNE`). Raise the cap for a
  livelier scroll, lower it for a calmer one. Art just off screen settles
  at once, so it scrolls in already settled instead of reshuffling. The
  pixel words in the dividers and the spine and the result displays switch on dot by
  dot the first time all of them is on screen; still pages show them lit.
- Links to `index.html#work` from other pages land on the work divider once
  the sheet is composed, and Back from a case returns to the same place.
- A case's shot (`.work-shot`, always 4/3) takes one of: `data-embed`, a
  self-contained HTML animation from `assets/video/hero/` mounted as a scaled
  iframe (give its page size in `data-embed-size`); `data-video`, a muted
  loop; or only `data-still`, an image. Every shot needs `data-still` either
  way: it is what shows under reduced motion, when autoplay is refused, and
  without JS (the `<noscript>` copy). `--shot-bg` is the colour behind an
  embed, `--shot-pos` the crop anchor of a still. A loop plays while about a
  third of its shot is on screen and pauses when it leaves, also when the
  page jumps straight to it (Back, a reload, a link to a card). On the start page every shot shows in
  black and white (`filter: grayscale(1)` on `.page-home .work-shot`): the
  products, the clips and the About photo carry no colour, so the red of
  the pointer and the frames is the page's one colour. The one exception is
  the part that moves in a live page, which keeps its own colour so the eye
  goes where the action is: `data-embed-accent` on the shot names it (the
  finders are `ACCENT` in `js/work.js`): `live` for P-01's red Recording
  badge and its sound wave, `status` for P-02's settlement status (blue,
  orange, then green) and `dot` for the red dot going round P-04's loop. A
  veil inside the embed greys everything else (`backdrop-filter` with a
  mask that has a hole over that part, moved every frame), and only once
  it is in place does the shot drop its own grey (`.is-accented`). Where
  that cannot run (index.html opened from the disk, a browser without
  `backdrop-filter`) the shot stays all grey. P-03's app is black and white
  itself and the Side quests clip moves everywhere at once, so neither has
  an accent. Tested in Chromium only. The case pages keep their colour. P-03 shows the app itself, not its mascot:
  `assets/video/case-poka/app-4x3.mp4`, adding a medication, with
  `app-4x3.jpg` as its still (how it was made is in `assets/README.md`).
- A shot can also carry `data-reveal`, a short clip multiplied over the still
  the first time the case scrolls into view: ink gathers, swells and clears,
  and the shot is there when it goes. No card uses one now (P-03 had one over
  its old mascot still, until its card switched to the app). Skipped under reduced
  motion, and if the clip stalls or autoplay is refused the shot is simply
  shown.
- The pitch: one sentence on the panel grey, as wide as the content zone,
  and one button (See the work, with a pixel arrow), a white box in a
  hairline frame that inks in under the pointer or on focus while its
  arrow drops a step. No greeting and no second line: the
  sentence says what I do. The CV is in the timeline and getting in touch
  in Say hi, so the first screen has a single way on. With the engine
  running the headline is a dot-matrix display drawn in the box
  `fitHeadline` (`js/landing.js`) gives the h1: the line breaks are
  `data-lines` on the h1 (four lines), with `data-lines-narrow` (five) for a
  phone's narrow column. The first set is the one to show; the narrow one
  takes over only when its dots come out `HEAD_SWITCH` (1.25) times as big,
  so every screen wider than a phone keeps the four lines. The dots are as
  big as the first screen allows, up to `HEAD_PS_MAX` (8px, bigger reads as
  shouting), so the whole pitch, button included, is on screen. The h1
  keeps the words, transparent, for screen readers; without JS it shows
  them as type. Change the sentence and you change all three (the h1's
  words and both line sets).
- The CV timeline: one `li.cell-job` per job in `ol.cv-list`, newest
  first (kicker with the place and the dates, the role as the title, one
  line). Beside each job the engine draws a grey cell with the year in the
  pixel face (`data-year`, then `data-until` small under it, only the
  characters the face has); the year cells touch, so they read as one
  spine, while art sits between the jobs. On a phone the spine is plain
  and the dates show in the cells. The spine ends in `a.cell-door`
  (`cv-full`), the way to the PDF. It works like a card: under the pointer
  or on focus the panel stays and red runs round its frame, and focus adds
  the cards' dashed ink ring inside it; without the canvas the ring takes
  the words' colour.
- About bio: the greeting line also holds the basics (`.bio-basics`: where,
  remote, languages), each with a grey icon (a map pin, a speech bubble). On a four-row desktop sheet (a window about 665 to 855px
  tall, so many laptops) the
  bio takes two lattice rows and the fun-fact tile moves to the last row
  (`deckRow` in `js/about.js`), so the text is never cut off there. On
  narrow laptop windows (about 1100px wide) the text is still taller than
  its box, so the bio scrolls inside it there.
- P-04 has no product screen to show, so its hero is drawn:
  `assets/img/case-research/loop.svg` is the two week cadence in the site's own
  language (hairline grid, ink sessions, hatched synthesis, the accent red
  loop), authored at 4/3 so it fills a case cell's shot exactly.
- Sound and cursor live in `js/interactions.js`. Hovering the artwork sounds
  one note per lattice cell entered, pitched by cell size; the toggle sits in
  the wordmark cell and remembers its state. `--accent` in the tokens is the
  cursor red, the only colour on the site. An element can say what it does
  in `data-cursor` (the cards, the About doors, the next case): the red dot
  grows into that word, a link that opens a new tab gets the pixel arrow
  icon after it, and a click that changes what is under a still pointer
  (the fun facts drawer opening) updates the word at once.
- The motion switch sits beside the sound one and freezes the artwork into a
  still image: the field stops drifting and no longer moves with the
  scroll, the pointer stops rippling, every display shows lit, and the
  sketches leave their animation loops. The flag is `window.gridMotion` in
  `js/grid-engine.js` (remembered, read before the first frame), so a paused
  visit never animates in and then stops. It is hidden when the OS already
  asks for reduced motion, which is the same still state.
- Composition tunables live in the `TUNE` block at the top of
  `js/grid-engine.js`.
- The case pages follow the start page: the document's panels on the
  panel grey in `--frame` hairlines, the results band and the facts on the
  panel, the P-04 diagrams in greys with no black blocks (a solid grey cell
  with an ink dot marks a session day, hatching the processing days, the
  loop's way back is a reload icon), and the next case built like a card.
  Their pictures keep their colour, since the flow diagrams are colour
  coded. The P-04 research animation's stage uses the paper grey, like its
  still.
- The CV lives only as `assets/Resume Filip - 2026.pdf`, linked from the
  start page's timeline door, its footer and the RESUME tile on the about
  page. The timeline is a short version of it, written by hand: when the CV
  changes, update both.

## Mobile

The sheets simplify rather than shrink on a phone:

- Chrome splits the top row: wordmark left, menu stacked down the right edge
  (the engine gives corner text cells one column each when two share a row on
  a narrow lattice). Case pages wrap their flush-row menu to a second
  right-aligned line instead.
- The sound switch does not exist on touch: the sound is played by hovering
  the artwork, and touch cannot hover. The motion switch remains.
- Start page: the name and the menu fill the top row and the pitch hangs
  under them, so the first screen is the pitch, its headline broken into
  six lines. The cards follow one at a time with art between them and a
  thin column of art on both sides. A tablet steps the cards down the
  middle with art beside them. The dividers' pixel words shrink a size
  where a narrow phone has no room for them (`fitLabel`).
- About: the sheet grows past the viewport and the page scrolls it -
  `js/about.js` sizes the stage so the bio's rows hold the whole text, and
  anchors funfact / contact / resume / linkedin to the foot with an artwork
  row between each. The fun-fact drawer opens upward over the bio (which
  steps aside while covered).
- Side quests: the spots arrive revealed - the hover hunt has no hover on
  touch, and empty cells read as broken rather than hidden.
- Case studies: without a lattice channel (phones, small tablets) the chrome
  becomes a top row - wordmark cell left, menu cell right, a hairline
  between them - only as tall as its content (8rem), not a whole lattice
  row, and it scrolls away with the page. The document runs full width flush beneath
  it, no artwork in the margins. The section index keeps its fixed bar at
  the foot. On wide screens the fixed chrome and the centered channel are
  unchanged. A band of two phone screens (`.case-figure--phones`) sits side
  by side on a phone instead of stacking; a screen alone in its band keeps
  the full hand size.
