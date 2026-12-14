---
name: video-from-e2e
description: Turns a Playwright end-to-end test (a user story) into a short demo video of the real UI in motion, inside laptop and phone frames, with a title per step and who is using the app. Use when asked to make a demo video, a walkthrough video or a product video from an e2e test, or when invoked as /video-from-e2e.
argument-hint: "[path to the spec file of the story]"
disable-model-invocation: true
---

# Demo video from an e2e story

Records a Playwright story at a person's pace, then composes the recording into a 1920x1080, 60 fps
video: realistic device frames, one icon and label per person, a numbered title per step and a calm
camera. Nothing is faked: the video shows the app doing what the test makes it do.

A story that crosses people (staff on a laptop, a customer on a phone) makes the best video: one
test, a `test.step` per person and moment.

`${CLAUDE_SKILL_DIR}` is the folder of this file. If your agent does not replace it, use that folder.

Before step 1, run `bash ${CLAUDE_SKILL_DIR}/scripts/check-update.sh`. If it says that
`video-from-e2e` has an update, tell the user that `npx skills update video-from-e2e -g` installs it.
Then continue with this version, also when the command fails.

## Requirements

- Playwright tests that run on Chromium (the recorder uses the DevTools screencast). The skill uses
  the project's own Playwright and installs nothing.
- Node.js, Python 3 and `ffmpeg` on the PATH.
- About 7 s of rendering per second of video (a 2.5 min video renders in ~20 min).

## Style: what makes these videos work

Each rule was learnt from a viewer's correction. Keep them unless the user asks otherwise.

- **Real interactions in motion**, not screenshots: the pointer moves and clicks, text is typed,
  taps show on the phone.
- **Titles only**, in the language of the product's users: a numbered title per step ("1. Reception
  opens Saturday slots") and who is using the app (icon, name, role). **Show, don't tell:** no text
  says what the picture already shows ("on her phone", "at the computer").
- **Devices as people use them:** staff on a laptop, customers or members of the public on a phone,
  as they would in real life. Follow what the test does when it already decides.
- **Zoom the whole device**, never the content inside the screen.
- **Calm camera.** One steady framing per shot, eased (~1.4 s) to the next. Never follow the pointer
  frame by frame: it stutters and distracts.
- **Zoom out enough** that the page's structure (menu, header, form) stays readable: `zoomScale`
  0.35 in the plan, so at most ~1.25x.
- **Pace.** The laptop at ~0.94x real time. The phone slower, ~0.6x: a tap has no pointer travel
  before it, so taps come every ~0.7 s against a click every ~1.1 s. Match actions per second of
  video, not playback speed; 1.5-2.4x reads as far too fast. **No length limit:** the video takes
  what the story needs.
- **No cut inside a step.** A cut, even crossfaded, reads as an abrupt jump. Repetitive input is
  filmed at a person's pace like the rest, and the plan plays it at twice the step's speed.
- **Time to look at each outcome.** Playwright checks a result the instant it appears; a person looks
  at it. The recorder holds the first passing `expect` after an action ~2.2 s of video. Where a step
  ends on a page without an `expect`, add a `waitForTimeout` in the instrumented copy.
- **The pointer never works near the bottom of the screen.** The recorder scrolls first, so the
  element sits at ~40% of the height and the viewer sees what comes below it. Nothing to do per video.
- **Only what real users see.** No development-only UI (debug toolbars, quick-login links, test
  banners). Hide it in the app for automated browsers (`navigator.webdriver`) if you can, else cover
  it with `extra.mask`.

## Watch for UX the test hides

Filming a story also reviews it. Before recording, check that the story takes the path a user would:

- **A detour.** Tests often take a shortcut a user would not (searching for a record the app has just
  linked to, opening a URL directly). Fix the test first, or the video shows the detour as if it were
  the product's flow. When the user's path cannot be taken in the test (it is flaky in CI, say), the
  test should say why in a comment and keep its path, but **the video takes the user's path**: the
  instrumented copy follows it for real. Faking a step is a last resort, for that one video.
- **Repetition on screen.** The same input typed five times is a smell: look for the shortcut a user
  would take ("every weekday", "select all") and use it in the test.

Tell the user what you found, and improve the test along with the video.

## Workflow

Work in a scratch folder `W`. Copy `${CLAUDE_SKILL_DIR}/tools/*` there, and
`${CLAUDE_SKILL_DIR}/examples/plan.js` as a starting point. `E` is the folder of the e2e project (the
one with Playwright's `node_modules` and config).

1. **Read the story** and its helpers. List its steps and who does each one, and check the path it
   takes (see above). If the suite runs against shared or parallel environments, use one no other
   run is using, and tear it down at the end.
2. **Instrument a copy of the spec.** Copy `tools/recorder.ts` next to the spec files as
   `zz-demo-recorder.ts` (where the spec's relative imports resolve). Write a script like
   `examples/instrument.py`: string replacements that assert they matched, producing
   `zz-demo-motion.spec.ts` next to the original. Never edit the spec itself. The copy adds:
   - `const expect = humanExpect(baseExpect)`, wrapping whatever `expect` the spec imports;
   - `test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })` for laptop pages
     (the laptop frame's shape); phone pages keep their device (e.g. `devices['Pixel 7']`; any page
     narrower than 600 px is filmed as a phone);
   - `installHuman(page.locator('body'))` once: it patches the Locator prototype (click, check,
     uncheck, selectOption, fill) to move the pointer, scroll and type like a person;
   - `await record(page, '<id>')` for every page to film, popups included
     (`context.on('page', p => void record(p, '<id>'))`);
   - `mark('<name>')` before each `test.step`, and wherever the plan needs a landmark;
   - `setHuman(true)` / `setHuman(false)` around what a viewer should see. Turn it off only for setup
     no one should watch (logins, clean-up), between steps, and leave those spans out of the plan: at
     machine speed the page scrolls back and forth every few frames;
   - `test.setTimeout(600_000)`: the human pace makes the story ~3x longer.
3. **Record**, from `E`: `DEMO_DIRECTORY=$W/motion npx playwright test zz-demo-motion --workers=1
   --reporter=line --project=<a Chromium project>`. Frames land in `motion/<page>/<t>.jpg`, events
   in `motion/log.json`. Then delete the two `zz-demo*` files and their `test-results` folders.
4. **Timeline:** `python3 $W/make_timeline.py` writes `motion/timeline.js`.
5. **Plan** (`$W/plan.js`, see `examples/plan.js`): language, site title and URL, personas, phone
   pages, intro and outro texts, steps with clips `c(page, from, to, speed, zoom, focus, extra)`,
   times in seconds from the log's start. List the marks first (`human-on`/`human-off`, step names,
   `look`) and pick windows inside human spans. Within a step use **contiguous** windows (no cuts);
   split long ones into 3-5 s shots so each gets its own framing. Speeds are explicit per clip.
6. **Check before rendering:** `PROJECT=$E node $W/keys.mjs` prints the camera keyframes and the
   largest per-frame jump (only device switches, at zoom 1, may jump). Then stills:
   `PROJECT=$E node $W/render.mjs x 10,17.6,30` writes `still-<t>.png`. Look at them.
7. **Render** in the background: `PROJECT=$E node $W/render.mjs $W/out.mp4` (6 pages in parallel,
   `WORKERS=<n>` to change it, each piped to ffmpeg libx264 crf 14, then concatenated). Check it with
   `ffprobe -v error -show_entries stream=width,height,r_frame_rate,nb_frames:format=duration out.mp4`.
8. **Review frame by frame** wherever anything changes fast:
   `ffmpeg -ss <t> -t 2.4 -i out.mp4 -vf "fps=10,scale=480:-1,tile=4x6" sheet.png`, then read the
   sheet. Fix the plan and render again. Give the user the video's path, and what the filming taught
   about the story.

## How the scene works (`tools/scene.html`)

- `render(t)` draws the frame at time `t` and resolves when the images are decoded; `render.mjs`
  steps it at 60 fps in headless Chromium and screenshots each frame.
- Each device has two layers for 0.28 s crossfades between clips; each layer has the frame image, a
  mask, a ripple and the pointer (laptop) or tap circle (phone).
- Camera: `clipFraming()` takes the box the pointer (or the taps) covers during the clip, centres on
  it and zooms no more than fits it in ~1000x760 px; keyframes hold each framing and ease between
  them; the camera is at zoom 1 when a device comes in or leaves. A frosted panel behind the titles
  appears when zoomed. The background is tinted by the persona on screen.
- Pointer: from the logged `move` events (0.5 s eased moves) and `click` ripples; phone: `tap`
  events. Positions are logged in the screenshot's pixels (`window.visualViewport`), not the page's:
  a phone shows a page wider than its screen zoomed out.

## Known limits

- Phone screencast frames may come at 1x although the recorder asks for 2x, so zoomed phone shots are
  soft. Try a larger `deviceScaleFactor` for the phone context.
- The recorder's `fill` types with `pressSequentially` (40 ms per key) and falls back to `fill` if the
  field disagrees; a field that loses focus mid-typing (a popup opening) waits up to 20 s.
- Only `click`, `check`, `uncheck`, `selectOption` and `fill` on locators are shown. `page.click()`,
  `keyboard.press()` and drag and drop happen without a pointer: rewrite them in the instrumented copy
  if the viewer should see them.
- The laptop frame expects 1440x900 pages; other sizes are scaled to its width.
