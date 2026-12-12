# Assets

Drop files at these paths and they appear automatically. Until a file
exists, the page shows a labelled checker placeholder in its place - so
missing media never breaks the layout.

## Case study: AI journaling assistant (case-ai-journal.html)

| Path | What it is |
|---|---|
| `img/case-ai/hero.jpg` | Hero: the assistant panel inside the journal (wide crop) |
| `img/case-ai/discovery.jpg` | Workflow map / exploration from discovery |
| `video/case-ai/walkthrough.mp4` | Full walkthrough: calendar → record → draft → save |
| `img/case-ai/walkthrough-poster.jpg` | Poster frame shown before the video plays |
| `img/case-ai/step-1.jpg` | Starting a session from the calendar |
| `img/case-ai/step-2.jpg` | Recording + transcription states |
| `img/case-ai/step-3.jpg` | SOAP draft in review / edit mode |
| `img/case-ai/step-4.jpg` | Second document from the same transcript |
| `img/case-ai/adoption.jpg` | Adoption over time (optional) |

Images are `object-fit: contain`, so screenshots are never cropped - any
aspect ratio is safe. The slot's own ratio is set inline in the HTML
(`--slot-ratio`) if you want to change the reserved space.

To add a slot elsewhere, copy the markup pattern:

```html
<div class="img-slot" data-slot="my-slot" style="--slot-ratio: 16 / 9">
  <img src="assets/img/…" alt="…" loading="lazy" decoding="async">
  <span class="slot-label">IMAGE · WHAT IT SHOULD SHOW</span>
</div>
```

## Case study: Poka Reminder (case-poka-reminder.html)

All assets below already exist, processed from the originals in
`~/Downloads` (screenshots scaled to 780px, clips cut from the full
screen recording, H.264 for web). The iOS status bar, including the
red screen-recording pill, is cropped off every screenshot and clip.
The settings screenshot has the account email pixelated.
`card-reveal.mp4` is processed but currently unused on the page.

| Path | What it is |
|---|---|
| `img/case-poka/home-taken.png` | Hero: home screen, dose taken, streak alive |
| `img/case-poka/splash.png` | Splash screen with the character |
| `img/case-poka/home-tomorrow.png` | Tomorrow's schedule, dose still open |
| `img/case-poka/meds-list.png` | Medications list |
| `img/case-poka/med-detail.png` | Medication detail: interval, times, dates |
| `img/case-poka/collection.png` | Card collection, Poka's Hats |
| `img/case-poka/settings.png` | Settings (email pixelated) |
| `img/case-poka/appstore.jpg` | Live App Store listing |
| `img/case-poka/*-poster.jpg` | Poster frames for the clips below |
| `video/case-poka/brand-splash.mp4` | Wordmark inking itself in |
| `video/case-poka/poka-melting.mp4` | Character melting loop |
| `video/case-poka/card-reveal.mp4` | Blob-to-card morph |
| `video/case-poka/clip-onboarding.mp4` | First open: splash, hello, sign up |
| `video/case-poka/clip-create.mp4` | Create medication flow, 2x speed |
| `video/case-poka/clip-take.mp4` | Take a dose: celebration + new card |
| `video/case-poka/clip-collection.mp4` | Collection and card personality |
| `video/case-poka/clip-paywall.mp4` | Premium paywall |
| `video/case-poka/marketing.mp4` | App Store preview video (has sound) |

## Case shots (the case cells on index.html)

The picture inside each case cell on the start page (`.work-shot`, 4/3). An
embed or a loop plays when the case is on screen; the still is what shows under reduced
motion, when autoplay is refused, and without JS. Stills are
`object-fit: cover`: they fill the shot and crop, so favour a composition
that survives losing its edges. On the start page every shot shows in black
and white (`filter: grayscale(1)` on `.page-home .work-shot`), so a shot
needs no grey version of its own; the case pages show the same files in
colour.

| Path | What it is |
|---|---|
| `video/hero/Nora Live Transcription.html` | P-01 `data-embed`: the assistant transcribing, 538x403 |
| `img/case-ai/nora-hero.jpg` | P-01 `data-still`: the assistant mid-draft |
| `video/hero/Helfo hero animation.html` | P-02 `data-embed`: the settlement list, 538x403 |
| `img/helfo/Create-settlement-queue.png` | P-02 `data-still`: the settlement queue |
| `video/case-poka/app-4x3.mp4` | P-03 `data-video`: adding a medication, the app only. Cut from `clip-create.mp4` after its mascot screen (1.5s to the end, 22s), made black and white, in a black phone on the paper ground, 1076x806 |
| `img/case-poka/app-4x3.jpg` | P-03 `data-still`: a frame of that loop, "How often do you take this medication?" |
| `video/hero/Continuous Research Hero.html` | P-04 `data-embed`: the research loop, 538x403 |
| `img/case-research/loop.svg` | P-04 `data-still`: the two week cadence, drawn in the site's language - the project has no product screen of its own |

Not used by any page right now: `video/case-poka/onboarding-4x3.mp4` (the
mascot loop the old work preview played), `video/case-poka/card-reveal-4x3.mp4`
(the ink blobs that played over P-03's old mascot still, until its card
switched to the app) and `video/hero/Modernisation Hero (standalone).html` (waiting for a
P-05 case page). `img/case-poka/hero.jpg` (Meet Poka, the mascot and the
schedule) is the Poka case page's hero, no longer its card's still.

## Side quests page (art.html)

These four hide in the artwork on the side quests page and show when you
hover their spot. The start page has no pictures of its own besides the
case shots: its SIDE QUESTS door leads here.

| Path | What it is |
|---|---|
| `img/art/marble.jpg` | My first marble sculpture, in progress (`--crop: 35%`) |
| `img/art/flower-reveal-poster.jpg` | A generative flower, p5.js |
| `img/art/noise-poster.jpg` | Noise drawn in ASCII |
| `img/art/p5-oscillator-poster.jpg` | An oscillator, p5.js |

## About page

| Path | What it is |
|---|---|
| `img/me-01.jpg` … `me-04.jpg` | Photo cells revealed on hover (cropped to fill; tune the per-image `--crop` in `about.html` to move the crop up or down) |
| `img/ff-01.jpg` … | Optional image per fun fact (`data-img` on the fact) |

## Icons

`icons/pixelarticons/` holds the few icons the pages use, copied as they
ship from the Pixelarticons package (version 2.4.2, by Gerrit Halfmann, MIT
license in the same folder). Each is a 24x24 SVG drawn on 2-unit square
dots, which the CSS shows at 12px as a mask (`.ico-<name>`), so a file's own
colour does not matter. To add one, copy the SVG from the package
(`svg/<name>.svg`), add an `.ico-<name>` rule next to the others in
`css/style.css`, and keep the license file with them.

| File | Where it shows |
|---|---|
| `arrow-right.svg`, `arrow-left.svg`, `arrow-down.svg` | Card feet, See the work, the fun facts steps, a case's next project and its bottom links |
| `external-link.svg` | Links that open a new tab (and the cursor label on them) |
| `mail.svg` | Mail links, the Say hi kicker |
| `monitor.svg`, `smartphone.svg`, `users.svg`, `grid-2x2-2.svg` | Start page kickers: web app, iOS app, research, design system |
| `map-pin.svg`, `sparkle.svg`, `message.svg` | Gothenburg, art and code, languages |
| `user.svg`, `calendar.svg`, `reload.svg`, `briefcase.svg` | Case facts: role, timeline, cadence, context (team uses `users.svg`, platform `monitor.svg` or `smartphone.svg`) |
| `close.svg` | The fun facts drawer's close button |
