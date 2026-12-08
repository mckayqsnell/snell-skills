<!-- Synced from shared/browser/tools/playwright-cli.md by pnpm run shared: edit it there. -->
# playwright-cli

Drives a real browser from the shell: `open`, `snapshot` (the page as an accessibility tree with refs like `e15`), `click e15`, `screenshot --filename=…`, `run-code` for the full Playwright API, plus emulation, network, tracing, video and session commands. Every action prints the Playwright code it ran. `playwright-cli --help <command>` shows the installed version's options: check it when a command doesn't behave as written.

**Install** (ask first, latest version: `install.md`): `npm install -g @playwright/cli@latest`, then a browser if none starts: `playwright-cli install-browser chromium`. Not on PATH: try `npx --no-install playwright cli`. Docs: context7 `/microsoft/playwright`, or `https://playwright.dev/docs/release-notes`.

- A browser download goes in as the user, never as admin or with `sudo`.
- Windows PowerShell with scripts turned off says "running scripts is disabled": run `playwright-cli.cmd` instead.
- **No Chrome?** The video skills' scripts try Chrome first, then Edge (always there on Windows), then Playwright's Chromium. `playwright-cli open` does not: it wants Chrome, and with no Chrome (Windows Server, some work laptops) it fails with "Chromium distribution 'chrome' is not found". When `check-setup.mjs` says the browser is `msedge`, pass `--browser=msedge` to every `open`.

## Headless, always

`playwright-cli open` is headless by default: keep it that way. Never pass `--headed`, never run `playwright-cli show`, `npx playwright show-trace` or `show-report`, and run a project's suite without `--headed`, `--ui` or a plain `--debug`. Each opens a window that takes the user's focus and mouse. Only the user saying "let me watch" changes this. With a terminal, never drive a page with the Playwright MCP (its stock setup opens a visible Chrome), a browser pane, a Chrome extension or a computer-use tool. The one exception is the few-second sign-in copy in `chrome-signin.md`, after you tell the user.

> **Agents without a terminal.** These skills are written for terminal agents (Claude Code, Codex). With no shell, use your app's own browser: the Claude Code desktop app's Browser pane, or the Codex desktop app's in-app browser (local pages only). Claude Code on the web has a shell and Chrome for Testing at `$CHROME_PATH`: point `playwright-cli` at it with `PLAYWRIGHT_MCP_EXECUTABLE_PATH="$CHROME_PATH"`.

## Sessions and folders

- **Run every command from one scratch folder** (`<dir>` below). `playwright-cli` writes a `.playwright-cli/` folder (snapshots, logs) where you run it, and a session belongs to the folder it was opened from: from another folder, `list` shows nothing and `close` says "not open" while the browser keeps running. Running outside the project also keeps it from reading the project's `.playwright/cli.config.json`. Use absolute paths for files you save.
- **Name every session** (`-s=<name>`) and touch only your names: other agents may run their own. Log each one so clean-up can close it.
- In zsh, a command stored in a variable does not split into words. Wrap it in a function: `P() { playwright-cli -s=<name> "$@"; }`.
- **Local HTTPS with a self-signed certificate** fails with `ERR_CERT_AUTHORITY_INVALID`. Write `{"browser":{"contextOptions":{"ignoreHTTPSErrors":true}}}` to `<dir>/cli.json` and `open --config="<dir>/cli.json" <url>`. Keep that file in your scratch folder, never in the app's repo.
- **A static page or file:** `file://` URLs are blocked. Serve the folder: `python3 -m http.server 8765 --bind 127.0.0.1 -d <folder> &`, and log its pid.

## Signing in as the user

A test login, seed user or saved state (`state-save` / `state-load`) comes first. Only when the app needs the user's real account and none of those exist: `chrome-signin.md`.

## Clean up and prove it

```bash
cd <dir>                                     # sessions belong to this folder
playwright-cli -s=<name> close               # each session you opened, by name
playwright-cli list                          # none of your session names left
ps aux | grep cliDaemon | grep -v grep       # no daemon left with your session names
```

- `close-all` and `kill-all` end every session in that folder or on the machine, other agents' too: use them only when every session there is yours.
- An attach to the user's Chrome still open: close it as `chrome-signin.md` says.
- Delete any `.playwright-cli/` folder you created in a project.
