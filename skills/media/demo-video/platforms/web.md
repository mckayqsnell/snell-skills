# Web apps

How to explore, sign in to and record a web app. The core steps are in `../SKILL.md`; `playwright-cli` itself (headless rules, sessions, a self-signed dev server, clean-up) is in `../tools/playwright-cli.md`: read it too.

## Which tool for what

| Job | Tool | Why |
|---|---|---|
| Explore: find features, read the page, try a flow, get locators | `playwright-cli` (`open`, `snapshot`, `click e12`) | Fast to poke at; snapshots give roles and names for locators. |
| Look at a screen | `playwright-cli screenshot --filename=<workspace>/look/<name>.png`, then read the file | To judge the look and pick zoom targets. |
| Record the real takes | `recorder/scenes.mjs` (Node, `recorder.mjs`) | Exact timing, 3200 px frames at 60 fps, and the event log the edit needs. `playwright-cli video-start` can't give you the log. |
| Quick mode take | `playwright-cli run-code --filename take.js` or a Node script | Playwright's own cursor and cards; see `../references/quick.md`. |

Keep one browser open at a time. `launch()` in `recorder.mjs` is headless by default: never pass `headless: false`. Explore with named sessions (`-s=demo-explore`) run from the workspace, and log each one: `node recorder/cleanup.mjs --add-session demo-explore`. The recorder needs Node, so an agent with no shell gets no full take.

**What the recorder and Quick mode use** (Playwright 1.64 or newer; note any newer feature you use in `NOTES.md`):

- `page.screencast.start({ onFrame, path, size, fps, quality })`: `onFrame` gets each JPEG frame with its time (what `recorder.mjs` uses; it falls back to raw CDP frames when `page.screencast` is missing); `path` writes a WebM itself.
- `page.screencast.showActions({ cursor, duration, position, style })`, `showChapter(title, { description, duration })` and `showOverlay(html, { duration })`: Playwright's own cursor (`cursor: 'none' | 'pointer'`, `style: { point, highlight, title }`; `hideActions()` stops it), a full-screen chapter card over a blurred page, and any HTML on top of the page (`pointer-events: none`; dispose it to remove it). Quick mode uses them.

A dev server on self-signed HTTPS: besides `cli.json` for exploring, recorder's `launch()` ignores certificate errors only for a local `APP_URL` (localhost, 127.0.0.1, `*.test`); pass `ignoreHTTPSErrors: true` for another self-signed host you trust. Some composers ignore `fill` then `press Enter`; type with key presses as a person would.

## Sign in and data

In this order:

1. **The app's own test login:** a test-login route, a seed or reset command, fixture users (search the repo for `test-login`, `seed`, `fixtures`, `reset`, `.env.example`). Put the reset at the top of each scene, so every take starts the same.
2. **A saved sign-in:** sign in once with `playwright-cli`, then `state-save <workspace>/auth.json` with the full path (never into the app's repo), and pass it to `launch({ storageState: … })`.
3. **The user's own sign-in, borrowed once** (`../tools/chrome-signin.md`, with `<dir>` = the workspace), only when the app needs their real account and nothing above works. Pass `<workspace>/auth.json` to `launch({ storageState: … })`.

Either `auth.json` holds live cookies: add it to the scratch list (`node recorder/cleanup.mjs --add-scratch auth.json`).

## Launch settings

`launch()` in `recorder.mjs` handles these; know them when something looks wrong:

- **Sharp frames need a forced scale.** Chrome sends screencast frames at CSS-pixel size unless the whole browser runs with `--force-device-scale-factor`; a context `deviceScaleFactor` alone gives 1280-wide frames. 1280×720 CSS at 2.5× gives 3200×1800 frames, enough for a 1.67× zoom with no upscaling.
- **The window frame differs by OS.** Headless keeps about 87 px for a hidden toolbar on macOS and Linux; on Windows the frame is bigger. `launch()` sizes the window from that guess, pins the page size over CDP when it's off, and checks it. If a take stops with "page is …, wanted …", the pin failed: show the user that error. Record from the page `launch()` returns: a popup or another `newPage()` isn't pinned, and `page.setViewportSize()` undoes the pin.
- **Size the page so the app fills the frame:** the app's main column should fill 55–70% of the width at no zoom, since the zoom cap is 1.3. 1280×720 CSS suits a full-width app. A narrow, centered app (a 550 px column) wants a smaller page at a bigger scale, such as `launch({ width: 1024, height: 576, dpr: 3.125 })`, which still gives 3200 px frames. For `vertical`, a phone-shaped page (for example 432×768 at 2.5×). If the app fills less of the page than the frame, hold a zoom on the part in use, so empty page is at most a quarter of the frame.
- **The frame rate follows the page.** The screencast sends a frame only when something paints; `recorder.mjs` holds each frame until the next, so the MP4 is a true 60 fps. Many gaps over 40 ms are normal on a UI take (often more than half the frames); check `longGapsMs` only around motion you expect to be smooth, like a scroll or an animation.
- **Theme:** `launch({ theme: 'dark' })` sets `prefers-color-scheme`; an app with its own toggle may need its saved setting (localStorage) set before the page loads.

## Driving the page like a person

- Use `rec.click()`, `rec.dblclick()`, `rec.type()`, `rec.press()` and `rec.scroll()`, never bare `page.click()` or `page.mouse` during a take: the bare calls skip the log, so the drawn cursor and the sounds miss them.
- End each take with a hold (`await rec.sleep(2500)` before `rec.stop()`): the recorder keeps the last frame on screen until `stop()`.
- `rec.type(text, { fast: true })` types a long prompt in about a second, so the edit can keep typing at 1× with key sounds in step.
- Log a `rec.box(label, locator)` for every zoom target in the shot list, after the thing is on screen and settled. Log a `rec.mark(label)` for every moment the edit cuts on (sent, done, saved).
- Wait on the app's own signal (a busy attribute, a spinner gone, a toast), not a fixed sleep. For an animation worth syncing, call `await rec.watchAttr(selector, attr, value, label)` after the page loads: it logs a mark with the element's rect each time that attribute changes. Prove it in the 10 s test take; if it logs nothing, find the frame with `peaks.mjs`.
- Hold 1.5–3 s on every result. The edit can trim footage; it can't invent it.

## Gotchas

- **Saved state leaks between takes** (a mode left on, a draft, a dismissed tip). Reset it at the start of every scene.
- **Auto-scroll** can carry an answer past the part worth showing. Scroll back like a reader would, with `rec.scroll()`.
- **Layouts move after they load** (a canvas re-fits after every node, a list grows). Log a fresh `rec.box()` at each mark, and frame the payoff from the last frame's layout, not where things started.
- **Dev overlays** (framework error badges, prototype switchers, version tags) come back on every page load. Hide them with `page.addStyleTag` after each `goto`, not once (on an app with a strict CSP, pass `launch({ bypassCSP: true })`).
- **A reload or navigation is invisible in the take:** headless Chrome holds the old paint, so "survives a reload" shows nothing changing. Mark it (`rec.mark('reload')`) and draw a short blank in the edit, or show the change another way.
- **A mark lands late** when it comes after a `waitFor` plus a settle wait: about 0.4–0.6 s after the pixels change. Time shots on frames, not on that mark.
- **A DOM signal is not the frame.** An attribute can change long before the pixels do. Check the moment on a 60 fps contact sheet before you sync sound to it.

## Clean up

- `scenes.mjs` closes its browser in a `finally`, so a failed take leaves nothing running.
- `cleanup.mjs` closes the logged `playwright-cli` sessions (through the shell, which Windows needs for `.cmd` commands). If it says it could not close one, ask the user to close that browser by hand.
- The rest (`.playwright-cli/` folders, the attach's tabs) is in `../tools/playwright-cli.md` "Clean up and prove it".
