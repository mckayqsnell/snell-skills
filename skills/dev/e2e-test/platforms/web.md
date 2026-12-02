# Web apps

How to run steps 5 and 8 of the e2e-test skill on anything with a page. Commands are for `playwright-cli` 0.1 / Playwright 1.64; run `playwright-cli --help <command>` when one does not behave as written here.

## The tool

Drive the browser with `playwright-cli`. It saves screenshots straight to a file you name. It has emulation commands (dark, reduced motion, offline), `requests` / `response-body`, `route` mocks, tracing, video, and `run-code` for anything else. Every action prints the Playwright code it ran, ready for a spec.

**Headless, always.** `playwright-cli open` is headless by default: keep it that way. Never pass `--headed`. Never run `playwright-cli show`, `npx playwright show-trace` or `show-report`. Run the project's suite without `--headed`, `--ui` or a plain `--debug`. Each of these opens a window that takes the user's focus and mouse. Only the user saying "let me watch" changes this.

`playwright-cli` writes a `.playwright-cli/` folder (snapshots, logs) into the folder you run it from, so run it from a scratch folder, never the project root. That also keeps it from reading a project's `.playwright/cli.config.json`. If it is not on the PATH, try `npx --no-install playwright cli`. Installing it or a browser needs the user's yes.

> **Side note: agents without a terminal.** This skill is written for terminal agents (Claude Code, Codex). With no shell, use your app's own browser: the Claude Code desktop app's Browser pane, or the Codex desktop app's in-app browser (local pages only). Claude Code on the web has a shell and Chrome for Testing at `$CHROME_PATH`: use `playwright-cli` there, pointed at it with `PLAYWRIGHT_MCP_EXECUTABLE_PATH="$CHROME_PATH"`. Skip the Playwright MCP everywhere: its stock setup opens a visible Chrome.

## Set up

```bash
SCRATCH="$(mktemp -d)"; cd "$SCRATCH"        # ledger: $SCRATCH
playwright-cli -s=e2e open http://localhost:3000   # ledger: session e2e
# loop mode: add --idle-timeout=0 (a headless session closes after an hour idle by default; step 8 closes it)
```

- **Run every `playwright-cli` command from `$SCRATCH`.** A session belongs to the folder it was opened from: from any other folder, `list` shows nothing and `close` says "not open" while the browser keeps running. Use absolute paths (`--filename="$SCRATCH/shots/x.png"`) so files land where you expect.
- Name every session (`-s=e2e`, or `-s=e2e-1`, `-s=e2e-2` for sub-agents). Other agents may run their own sessions: touch only your names.
- In zsh, a command stored in a variable does not split into words. Wrap it in a function instead: `P() { playwright-cli -s=e2e "$@"; }`.
- **Is the app already running?** `lsof -iTCP:<port> -sTCP:LISTEN -P` before you start it. If something already listens there, use it and leave it running: it is not on your ledger.
- **A static page or file:** `file://` URLs are blocked. Serve the folder: `python3 -m http.server 8765 --bind 127.0.0.1 -d <dir> &` and put its pid on the ledger.
- **Local HTTPS with a self-signed certificate** fails with `ERR_CERT_AUTHORITY_INVALID`. Write `{"browser":{"contextOptions":{"ignoreHTTPSErrors":true}}}` to `$SCRATCH/cli.json` and `open --config="$SCRATCH/cli.json" <url>`.

**Signing in**, best first:

1. A test login URL or seed user from the project (README, seed files, `.env.example`). Visit it, then `playwright-cli -s=e2e state-save "$SCRATCH/auth.json"` so later sessions start signed in with `state-load`.
2. **The user's real sign-in, carried into your headless session.** Only when the app needs their real account and there is no test login. Tell the user first, in one line: "I'll attach to your Chrome for a few seconds to copy this app's sign-in; Chrome may come to the front." This is the one step that touches a visible browser. Then:

   ```bash
   cat > "$SCRATCH"/app-state.js <<'EOF'
   async page => {
     const url = page.url(), origin = new URL(url).origin;
     return {
       cookies: await page.context().cookies([url, origin + '/']),
       origins: [{ origin, localStorage: await page.evaluate(() => Object.entries(localStorage).map(([name, value]) => ({ name, value }))) }],
     };
   }
   EOF
   PLAYWRIGHT_MCP_EXTENSION_TOKEN="${PLAYWRIGHT_MCP_EXTENSION_TOKEN:-$(cat ~/.config/playwright/extension-token 2>/dev/null)}" \
     playwright-cli attach --extension=chrome --session=e2e-real   # ledger: session e2e-real
   playwright-cli -s=e2e-real tab-new "http://localhost:3000"   # your own tab; note its index from tab-list
   (umask 077; playwright-cli -s=e2e-real --raw run-code --filename="$SCRATCH"/app-state.js > "$SCRATCH"/auth.json)   # ledger: auth.json
   playwright-cli -s=e2e-real tab-close <index>
   playwright-cli -s=e2e-real close           # ends the attach and its tab group
   node -e 'const s=require(process.argv[1]); console.log(s.origins[0].origin, s.cookies.length, "cookies,", s.origins[0].localStorage.length, "localStorage keys")' "$SCRATCH"/auth.json
   playwright-cli -s=e2e state-load "$SCRATCH/auth.json"; playwright-cli -s=e2e goto http://localhost:3000
   ```

   - **The token** comes from the Playwright Extension. The CLI reads it from `PLAYWRIGHT_MCP_EXTENSION_TOKEN` (the name says MCP, but the CLI uses it too); the command falls back to `~/.config/playwright/extension-token`, which the README shows how to save. Never print, echo or copy it. If neither is set, tell the user: they can save the token, or click Allow on the connect page Chrome shows.
   - **Save only this app.** The script saves just the cookies sent to the app's URL and that origin's localStorage. Check that the origin the `node` line prints is the app's: if the tab landed on a sign-in page on another site, the user is not signed in, so stop and ask. Never run plain `state-save` in the attached session: it writes every cookie in the user's Chrome to disk. If the app's API is on another host, add its URL to the `cookies([...])` list.
   - **Keep it short.** You are in the user's own Chrome: touch only the tab you opened, and close it and the attach as soon as the file is written.
   - **It doesn't carry** sessionStorage, IndexedDB or a sign-in tied to the device. If the app is still signed out after `state-load`, stop and ask the user for a test login, or for a yes to test in their visible Chrome.

Never type a real password. If neither way works, ask the user.

## Look at every view

For each screen in the plan, take this set and look at each image:

```bash
D="$SCRATCH/shots"; mkdir -p "$D"
playwright-cli -s=e2e resize 1280 800
playwright-cli -s=e2e set-color-scheme light
playwright-cli -s=e2e screenshot --filename="$D/export-light.png" --full-page
playwright-cli -s=e2e set-color-scheme dark
playwright-cli -s=e2e screenshot --filename="$D/export-dark.png" --full-page
playwright-cli -s=e2e set-color-scheme light
playwright-cli -s=e2e resize 390 844
playwright-cli -s=e2e screenshot --filename="$D/export-phone.png" --full-page
playwright-cli -s=e2e resize 1600 1000
playwright-cli -s=e2e screenshot --filename="$D/export-wide.png"
```

- Set `light` explicitly. `clear-color-scheme` goes back to the computer's own setting, which may be dark, so a "light" shot taken after it can be dark.
- `set-color-scheme dark` only changes `prefers-color-scheme`. If the app keeps its own theme (a toggle, a `data-theme`, a `theme` key in localStorage), check that the dark shot really is dark; if not, set that key in your own browser (`localstorage-set theme dark`, reload) rather than flip a setting the app saves on the server.
- Let the page settle before a shot: a short wait after a click, or `set-reduced-motion reduce`. A blank or half-drawn shot is usually mid-animation; retake it before you call it a bug.
- Phone: also check for side scroll: `playwright-cli -s=e2e --raw eval "document.documentElement.scrollWidth > innerWidth"` must print `false`.
- `open --device="iPhone 15"` gives a real phone (touch, user agent) when the app treats phones differently.
- Read an image with the Read tool to see it. Do this for every shot; a shot you did not look at is not evidence.

## Use it like a person

`playwright-cli -s=e2e snapshot` gives the page as an accessibility tree with refs (`e15`). Act on refs: `click e15`, `fill e7 "text" --submit`, `select`, `check`, `drag`, `upload`, `press Enter`. A big page: `find "Export"` searches the snapshot instead of printing it all.

- **Edges:** empty fields, 300-character names, emoji and `<script>` in text, double clicks on submit, back and forward, reload mid-flow.
- **Keyboard:** `press Tab` again and again, then `--raw eval "document.activeElement.outerHTML.slice(0,120)"` to see where focus is. Every control must be reachable, focus must be visible in the screenshot, Escape must close dialogs and menus.
- **Motion and contrast:** `set-reduced-motion reduce`, `set-contrast more` when the change has animation or subtle colors.
- **Dialogs:** `dialog-accept` / `dialog-dismiss`.

**One script per plan row.** Once you know the page, put a row's steps and checks in one file and run it in one call: `playwright-cli -s=e2e --raw run-code --filename="$SCRATCH/row3.js"`. The file holds `async page => { ... return JSON.stringify(results); }` and can use the full Playwright API: `page.getByRole`, `getByTestId`, `page.on('pageerror', …)`, `page.emulateMedia({ colorScheme: 'dark' })`, `page.setViewportSize`, `page.mouse` for drags, `page.screenshot({ path })`. This is far fewer round trips than one command per click, and the results come back as data. Relative paths in it resolve against `$SCRATCH`.

- Click what a person sees. A styled checkbox or toggle often has a span on top that "intercepts pointer events": click the visible control (its label or parent), not the hidden input, and do not reach for `force: true`.
- A test id file in the project (`testIds.ts`, `data-testid` in the components) makes stable locators: use it.

## Console and network, every page

```bash
playwright-cli -s=e2e console error          # errors only; warnings with: console warning
playwright-cli -s=e2e requests               # non-static requests, numbered
playwright-cli -s=e2e requests --filter "/api/"
playwright-cli -s=e2e request 4              # headers, body and response of #4
playwright-cli -s=e2e response-body 4
```

Any console error, or any 4xx or 5xx you did not cause on purpose, is a finding, even when the screen looks fine.

- The lists keep growing across page loads (a dev server can list thousands of source-module requests). Run `requests --clear` and `console --clear` before each step, and filter to the app's API (`--filter "/api/"`).
- **Whose error is it?** A console error with no source line often comes from a third-party script (analytics, tag manager). Block those hosts and reload: `run-code "async page => { await page.route(/googletagmanager|google-analytics|hotjar|segment/, r => r.abort()); await page.reload(); }"`. If the error goes away, it is not the app's code: report it as old and outside the change.

## Read-only runs

When the data is real, or another person or agent is using the same app, make writes impossible instead of just avoiding them:

Open the session with service workers blocked (they bypass routes): add `"serviceWorkers":"block"` to `contextOptions` in `$SCRATCH/cli.json`. Then block every write on the whole context, not just `/api/` (GraphQL, tRPC, server actions and form posts are writes too, and a page route misses popups):

```bash
playwright-cli -s=e2e run-code "async page => { await page.context().route('**/*', r => ['GET','HEAD','OPTIONS'].includes(r.request().method()) ? r.continue() : r.abort()); }"
```

Prove it before you test: send one harmless write (`run-code "async page => page.evaluate(() => fetch(location.origin + '/__e2e-probe', { method: 'POST' }).then(() => 'sent', () => 'blocked'))"`) and see `blocked`. Context routes don't show in `route-list`. Log what you blocked (record `r.request().method()` and the path in the handler). Plain page views often send writes too (usage counters, "most used", lock checks), so this list is itself worth a line in the report. Error toasts and failed states that follow a blocked request are caused by you, not findings.

**The app's own mock mode** is better still when it has one (a `?mock=1` flag, a fake backend, a `MOCK_` env var: search the transport or API client code). It lets you send messages, submit forms and see error states with nothing reaching the server. Then check in real mode, read-only, what you can: that the real responses have the same shape the mock returns. A mock that drifted from the real backend (a renamed field, an old option list) is a finding.

## Trace a click

Follow one user action all the way down:

1. **UI:** the screenshot after the click.
2. **Request:** `requests --filter "/api/"`, then `request <n>`: method, URL, status, request body, response body. Does the response match what the UI shows?
3. **Server log** (local backend only): the log file the project writes, or the output of the server you started. Find the line for that request; look for stack traces and warnings.
4. **Data** (local backend only, read-only): the row, file or queue message the action should have made. See `api.md` for read-only database and queue commands.

A remote backend (staging, a SaaS API): stop at step 2.

## Error states with mocks

Make the backend fail without touching it:

```bash
playwright-cli -s=e2e route "**/api/pipelines" --status=500 --body='{"error":"boom"}' --content-type=application/json
playwright-cli -s=e2e route "**/api/pipelines" --body='[]' --content-type=application/json     # empty state
playwright-cli -s=e2e network-state-set offline                                              # then: online
playwright-cli -s=e2e run-code "async page => { await page.route('**/api/slow', async r => { await new Promise(f => setTimeout(f, 4000)); await r.continue(); }); }"   # loading state
playwright-cli -s=e2e route-list
playwright-cli -s=e2e unroute                # remove every mock before the next row
```

Check that the UI says something useful for each: an error message, an empty state, a spinner that ends, a retry.

## Evidence for hard failures

- **Trace:** `tracing-start` before the steps, `tracing-stop` after; files land in `.playwright-cli/traces/`. Open with `npx playwright show-trace <file>` (it opens a window, so only when the user asks). Since 1.63 a trace can also hold an aria snapshot and a screenshot per action, which the trace viewer shows side by side: in a run-code script, `await page.context().tracing.start({ snapshots: { dom: true, aria: true, screen: true } })`, the steps, then `await page.context().tracing.stop({ path: 'bug-trace.zip' })`.
- **Video:** `video-start "$SCRATCH/bug.webm"`, the steps, `video-stop`. Worth it for a bug that needs timing to see.

## Turn flows into specs (only on a yes)

When the project has `playwright.config.*` and the user said yes:

1. Put the spec where the existing specs live, in their style (fixtures, helpers, naming).
2. Build it from the code `playwright-cli` printed for each action. Prefer `getByRole` / `getByLabel` / `getByTestId`; add `expect(...).toBeVisible()`, `toHaveText`, `toHaveURL`, and `toMatchAriaSnapshot` for a whole region. `locator.within(dialog)` (1.64) scopes a locator inside another.
3. Run only it: `PLAYWRIGHT_HTML_OPEN=never npx playwright test <file> --reporter=line`. Run it with `--repeat-each=3` (and `--shuffle` for a file of several tests, 1.64) to catch flakes.
4. A failing spec: `PLAYWRIGHT_HTML_OPEN=never npx playwright test <file> --debug=cli` in the background, then `playwright-cli attach <session it prints>` to explore the paused page. Stop the background run when done.

## Clean up and prove it

```bash
cd "$SCRATCH"                                # sessions belong to this folder
playwright-cli -s=e2e close                  # each session you opened, by name
# if an attach to the user's Chrome is still open (signing in closes it): tab-close <your index>, then close
playwright-cli list                          # none of your session names left
ps aux | grep cliDaemon | grep -v grep       # no daemon left with your session names
kill <pid of each server you started>
rm -rf "$SCRATCH"                            # after moving the report and its shots out
```

`close-all` and `kill-all` end every session in that folder or on the machine, other agents' too: use them only when you know every session there is yours. Delete `auth.json` with the scratch folder: it holds live cookies. Check that no `.playwright-cli/` folder is left in the project: `git status --short` should show only the files the session meant to change.
