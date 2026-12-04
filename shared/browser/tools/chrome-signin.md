<!-- Synced from shared/browser/tools/chrome-signin.md by pnpm run shared: edit it there. -->
# Borrow the user's Chrome sign-in

Copies one app's sign-in from the user's own Chrome through the Playwright Extension, so the rest of the run stays headless. `<dir>` is your scratch folder (`playwright-cli.md`).

Only when the app needs the user's real account and there is no test login, seed user or saved state. Tell the user first, in one line: "I'll attach to your Chrome for a few seconds to copy this app's sign-in; Chrome may come to the front." Then save **only this app's** cookies and localStorage, and go on headless:

```bash
cat > <dir>/app-state.js <<'EOF'
async page => {
  const want = '<app origin>';   // e.g. https://app.example.com
  const url = page.url(), origin = new URL(url).origin;
  if (origin !== want) throw new Error(`landed on ${origin}, not the app: the user isn't signed in`);   // never copy a sign-in provider's cookies
  return {
    cookies: await page.context().cookies([url, origin + '/']),
    origins: [{ origin, localStorage: await page.evaluate(() => Object.entries(localStorage).map(([name, value]) => ({ name, value }))) }],
  };
}
EOF
PLAYWRIGHT_MCP_EXTENSION_TOKEN="${PLAYWRIGHT_MCP_EXTENSION_TOKEN:-$(cat ~/.config/playwright/extension-token 2>/dev/null)}" \
  playwright-cli attach --extension=chrome --session=real   # log: session real
playwright-cli -s=real tab-new "<app url>"   # your own tab; note its index from tab-list
(umask 077; playwright-cli -s=real --raw run-code --filename=<dir>/app-state.js > <dir>/auth.json)   # log: auth.json
playwright-cli -s=real tab-close <index>
playwright-cli -s=real close           # ends the attach and its tab group
node -e 'const s=require(process.argv[1]); console.log(s.origins[0].origin, s.cookies.length, "cookies,", s.origins[0].localStorage.length, "localStorage keys")' <dir>/auth.json
```

Then load `<dir>/auth.json` headless (`playwright-cli -s=<name> state-load <dir>/auth.json`, or `storageState` in a script).

- **The token** comes from the Playwright Extension. The CLI reads it from `PLAYWRIGHT_MCP_EXTENSION_TOKEN` (the name says MCP, but the CLI uses it too); the command falls back to `~/.config/playwright/extension-token`, which the README shows how to save. Never print, echo or copy it. If neither is set, tell the user: they can save the token, or click Allow on the connect page Chrome shows.
- **Set `<app origin>`** in the script to the app's origin. If the tab lands anywhere else (often a Google, Okta or GitHub sign-in page), the script stops before copying anything: delete `<dir>/auth.json` at once, and ask the user to sign in to the app in Chrome or give a test login. If the app's API is on another host, add its URL to the `cookies([...])` list.
- **Never run plain `state-save` while attached:** it writes every cookie in the user's Chrome to disk.
- **Keep it short.** Touch only the tab you opened, and close it and the attach as soon as the file is written.
- **It doesn't carry** sessionStorage, IndexedDB or a sign-in tied to the device. Still signed out after loading it: stop and ask the user for a test login, or for a yes to test in their visible Chrome.
- `auth.json` holds live cookies: delete it at clean-up unless the user asks to keep it, and never put it in a report or the repo.
- Each `attach --extension` opens a tab in a "Playwright" tab group in the user's Chrome. Close every tab you opened there (`tab-list`, then `tab-close <n>`), then the attach; leave the user's own tabs alone.
