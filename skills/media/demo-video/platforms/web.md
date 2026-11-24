# Web apps

How to explore, sign in to and record a web app. The core steps are in `../SKILL.md`.

## Get the newest Playwright features first

Playwright and `playwright-cli` ship recording features often. Before you write the scene script, pull the current docs in one or two lookups: context7 `query-docs` on "page.screencast and playwright-cli video commands", or the release notes at `https://playwright.dev/docs/release-notes`. Use any newer feature that makes the video better, and note it in `NOTES.md`. If the installed version is older or newer than the one below and a call doesn't exist, adapt the workspace scripts to what that version has (`recorder.mjs` already falls back to raw CDP frames when `page.screencast` is missing). As of Playwright 1.64:

- `page.screencast.start({ onFrame, path, size, fps, quality })`: `onFrame` gets each JPEG frame with its timestamp (what `recorder.mjs` uses); `path` writes a WebM itself.
- `page.screencast.showActions({ cursor: 'none' | 'pointer', duration, position, style: { point, highlight, title } })`: draws an animated cursor, a click point, a box on the target and an action title. `hideActions()` stops it.
- `page.screencast.showChapter(title, { description, duration })`: a full-screen card over a blurred page.
- `page.screencast.showOverlay(html, { duration })`: any HTML on top of the page (`pointer-events: none`). Dispose it to remove it.

## Which tool for what

| Job | Tool | Why |
|---|---|---|
| Explore: find features, read the page, try a flow, get locators | `playwright-cli` (`open`, `snapshot`, `click e12`) | Fast to poke at, headless; snapshots give roles and names for locators. |
| Look at a screen | `playwright-cli screenshot --filename=<workspace>/look/<name>.png`, then read the file | To judge the look and pick zoom targets. |
| Record the real takes | `recorder/scenes.mjs` (Node, `recorder.mjs`) | Exact timing, 3200 px frames at 60 fps, and the event log the edit needs. `playwright-cli video-start` can't give you the log. |
| Quick mode take | `playwright-cli run-code --filename take.js` or a Node script | Playwright's own cursor and cards; see `../references/quick.md`. |

**Headless, always.** Every browser here runs headless: `playwright-cli` by default, and `launch()` in `recorder.mjs` by default (`headless: true`). Never pass `--headed` or `headless: false`, and never open `playwright-cli show` or a trace viewer, unless the user asks to watch. A window that pops up takes the user's focus and mouse. Keep one browser open at a time.

> **Side note: agents without a terminal.** This skill is written for terminal agents (Claude Code, Codex). The recorder needs Node, so with no shell there is no full take. Explore with your app's own browser instead: the Claude Code desktop app's Browser pane, or the Codex desktop app's in-app browser (local pages only). Claude Code on the web has a shell and Chrome for Testing at `$CHROME_PATH`: point `playwright-cli` at it with `PLAYWRIGHT_MCP_EXECUTABLE_PATH="$CHROME_PATH"`. Skip the Playwright MCP everywhere: its stock setup opens a visible Chrome.

A dev server on self-signed HTTPS: headless `playwright-cli open` needs `--config=<workspace>/cli.json` with `{"browser":{"contextOptions":{"ignoreHTTPSErrors":true}}}` (keep it in the workspace, never in the app's repo). Or explore with a short Node script that calls recorder's `launch()`: it ignores certificate errors only for a local `APP_URL` (localhost, 127.0.0.1, `*.test`); pass `ignoreHTTPSErrors: true` for another self-signed host you trust. Some composers ignore `fill` then `press Enter`; type with key presses as a person would.

## Sign in and data

In this order:

1. **The app's own test login:** a test-login route, a seed or reset command, fixture users (search the repo for `test-login`, `seed`, `fixtures`, `reset`, `.env.example`). Put the reset at the top of each scene, so every take starts the same.
2. **A saved sign-in:** sign in once with `playwright-cli`, then `state-save <workspace>/auth.json` with the full path (never into the app's repo), and pass it to `launch({ storageState: … })`. Add it to the run's scratch list (`node recorder/cleanup.mjs --add-scratch auth.json`): it holds live cookies.
3. **The user's own sign-in, borrowed once** through the Playwright Extension, only when the app needs their real account and nothing above works. Tell the user first, in one line: "I'll attach to your Chrome for a few seconds to copy this app's sign-in; Chrome may come to the front." Then save **only this app's** sign-in and record headless from it:

   ```bash
   cat > <workspace>/app-state.js <<'EOF'
   async page => {
     const url = page.url(), origin = new URL(url).origin;
     return {
       cookies: await page.context().cookies([url, origin + '/']),
       origins: [{ origin, localStorage: await page.evaluate(() => Object.entries(localStorage).map(([name, value]) => ({ name, value }))) }],
     };
   }
   EOF
   PLAYWRIGHT_MCP_EXTENSION_TOKEN="${PLAYWRIGHT_MCP_EXTENSION_TOKEN:-$(cat ~/.config/playwright/extension-token 2>/dev/null)}" \
     playwright-cli attach --extension=chrome --session=demo-real   # ledger: session demo-real
   playwright-cli -s=demo-real tab-new "<app url>"   # your own tab; note its index from tab-list
   (umask 077; playwright-cli -s=demo-real --raw run-code --filename=<workspace>/app-state.js > <workspace>/auth.json)   # ledger: auth.json
   playwright-cli -s=demo-real tab-close <index>
   playwright-cli -s=demo-real close           # ends the attach and its tab group
   node -e 'const s=require(process.argv[1]); console.log(s.origins[0].origin, s.cookies.length, "cookies,", s.origins[0].localStorage.length, "localStorage keys")' <workspace>/auth.json
   ```

   Pass `<workspace>/auth.json` to `launch({ storageState: … })` and add it to the scratch list (`node recorder/cleanup.mjs --add-scratch auth.json`). The printed origin must be the app's; if it is another site's sign-in page, stop and ask. **The token** comes from the Playwright Extension. The CLI reads it from `PLAYWRIGHT_MCP_EXTENSION_TOKEN` (the name says MCP, but the CLI uses it too); the command falls back to `~/.config/playwright/extension-token`, which the README shows how to save. Never print, echo or copy it. If neither is set, tell the user: they can save the token, or click Allow on the connect page Chrome shows. Never run plain `state-save` while attached: it writes every cookie in the user's Chrome to disk. sessionStorage and IndexedDB don't carry over: if the app comes up signed out, stop and ask the user.

## Launch settings

`launch()` in `recorder.mjs` handles these; know them when something looks wrong:

- **Sharp frames need a forced scale.** Chrome sends screencast frames at CSS-pixel size unless the whole browser runs with `--force-device-scale-factor`. A context `deviceScaleFactor` alone gives 1280-wide frames. 1280×720 CSS at 2.5× gives 3200×1800 frames, enough for a 1.67× zoom with no upscaling.
- **The window frame differs by OS.** Headless keeps about 87 px for a hidden toolbar on macOS and Linux; on Windows the frame is bigger. `launch()` sizes the window from that guess, then pins the page size over CDP when it's off, and checks it. Record from the page `launch()` returns: a popup or another `newPage()` isn't pinned, and `page.setViewportSize()` undoes the pin.
- **Size the page so the app fills the frame:** the app's main column should fill 55–70% of the width at no zoom, since the zoom cap is 1.3. 1280×720 CSS suits a full-width app. A narrow, centered app (a 550 px column) wants a smaller page at a bigger scale, such as `launch({ width: 1024, height: 576, dpr: 3.125 })`, which still gives 3200 px frames. For `vertical`, use a phone-shaped page (for example 432×768 at 2.5×).
- **The frame rate follows the page.** The screencast only sends a frame when something paints, so a still page gives few frames; `recorder.mjs` holds each frame until the next one, so the MP4 is a true 60 fps. Many gaps over 40 ms are normal on a UI take (often more than half the frames, on a page that mostly sits still); check `longGapsMs` only around motion you expect to be smooth, like a scroll or an animation.
- **Theme:** `launch({ theme: 'dark' })` sets `prefers-color-scheme`; an app with its own toggle may need its saved setting (localStorage) set before the page loads.

## Driving the page like a person

- Use `rec.click()`, `rec.dblclick()`, `rec.type()`, `rec.press()` and `rec.scroll()`, never bare `page.click()` or `page.mouse` during a take: the bare calls skip the log, so the drawn cursor and the sounds miss them.
- End each take with a hold (`await rec.sleep(2500)` before `rec.stop()`): the recorder keeps the last frame on screen until `stop()`.
- `rec.type(text, { fast: true })` types a long prompt in about a second, so the edit can keep typing at 1× with key sounds in step.
- Log a `rec.box(label, locator)` for every zoom target in the shot list, after the thing is on screen and settled. Log a `rec.mark(label)` for every moment the edit cuts on (sent, done, saved).
- Wait on the app's own signal (a busy attribute, a spinner gone, a toast), not on a fixed sleep. For an animation worth syncing, call `await rec.watchAttr(selector, attr, value, label)` after the page loads: it logs a mark with the element's rect each time that attribute changes. Prove it in the 10 s test take; if it logs nothing, find the frame with `peaks.mjs`.
- Hold 1.5–3 s on every result. The edit can trim footage; it can't invent it.

## Gotchas

- **Saved state leaks between takes** (a mode left on, a draft, a dismissed tip). Reset it at the start of every scene.
- **Auto-scroll** can carry an answer past the part worth showing. Scroll back like a reader would, with `rec.scroll()`.
- **Layouts move after they load** (a canvas re-fits after every node, a list grows). Log a fresh `rec.box()` at each mark, and frame the payoff from the last frame's layout, not where things started.
- **Dev overlays** (framework error badges, prototype switchers, version tags) come back on every page load. Hide them with `page.addStyleTag` after each `goto`, not once (on an app with a strict CSP, pass `launch({ bypassCSP: true })` so this works).
- **A reload or navigation is invisible in the take:** headless Chrome holds the old paint, so "survives a reload" shows nothing changing. Mark it (`rec.mark('reload')`) and draw a short blank in the edit, or show the change another way.
- **A mark lands late** when it comes after a `waitFor` plus a settle wait: about 0.4–0.6 s after the pixels change. Time shots on frames, not on that mark.
- **A DOM signal is not the frame.** An attribute can change long before the pixels do. Check the moment on a 60 fps contact sheet before you sync sound to it.

## Clean up

- `scenes.mjs` closes its browser in a `finally`, so a failed take leaves nothing running.
- Explore with named `playwright-cli` sessions (`-s=demo-explore`), log each one (`node recorder/cleanup.mjs --add-session demo-explore`), and close them when you're done.
- Each `playwright-cli attach --extension` opens a tab in a "Playwright" tab group in the user's Chrome. Close every tab you opened there (`playwright-cli tab-list`, then `tab-close <n>`) before you finish. Leave the user's own tabs alone.
- Delete `.playwright-cli/` folders you created in the app's repo.
