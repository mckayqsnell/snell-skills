<!-- Synced from shared/media/os/windows.md by pnpm run shared: edit it there. -->
# Windows

`check-setup.mjs` sent you here. Fix what it marked `MISSING` (ask first: `../tools/install.md`), run it again until it prints `ready: yes`, then go back to the step that sent you.

## Which shell

Claude Code on Windows runs commands in Git Bash or, when Git for Windows is not installed, in PowerShell. In Git Bash every command works as written. In PowerShell the `node …` commands work too; write `$env:NAME = "value"` where a step says `export NAME=value`, and if `npm` or `npx` is refused ("running scripts is disabled"), use `npm.cmd` and `npx.cmd`. Git Bash makes the rest smoother: offer it once (`winget install -e --id Git.Git --source winget --accept-source-agreements --accept-package-agreements --disable-interactivity`, then restart Claude Code).

Quote every path: Windows user folders often have spaces (`C:\Users\First Last`). Forward slashes work in paths given to `node`.

## Install what's missing

| Missing | Install |
|---|---|
| node | `winget install -e --id OpenJS.NodeJS.LTS --source winget --accept-source-agreements --accept-package-agreements --disable-interactivity`. It installs for every user, so Windows shows an admin prompt: tell the user first; with no admin rights, IT has to install it (or allow it in Company Portal). HyperFrames needs Node 22.19 or newer; the LTS is fine. Claude Code's shell won't see the new `node` until it restarts: until then run it by its full path, `"/c/Program Files/nodejs/node.exe"` in Git Bash (`& "C:\Program Files\nodejs\node.exe"` in PowerShell). |
| ffmpeg | `winget install -e --id Gyan.FFmpeg --scope user --source winget --accept-source-agreements --accept-package-agreements --disable-interactivity` (it brings `ffprobe`; no admin needed; a few hundred MB on disk). The two `--accept` flags agree to winget's and the package's terms for the user, so say so when you ask. The scripts find it right away, with no restart: they also look in winget's own folder. |
| playwright | `npm install -g @playwright/cli@latest` (no admin needed). |
| transcriber | Only Parakeet works out of the box here: see `../tools/transcribe.md`. |
| browser | The scripts use Chrome, then Edge (always on Windows 10 and 11), then Playwright's own Chromium. If none starts: `playwright-cli install-browser chromium`. |

**winget missing, blocked or stuck?** Company laptops often turn it off. Ask the user to ask IT, or to download the "essentials" zip from gyan.dev and unzip it into `%LOCALAPPDATA%\ffmpeg` (Win+R, type `%LOCALAPPDATA%`, make an `ffmpeg` folder there). The scripts look there too.

**If you do need a restart** (a tool the scripts don't look for), tell the user plainly: "Close and reopen Claude Code; this conversation is kept, and `/resume` brings it back."

**Installing the skills themselves:** if `claude plugin …` is not available (the desktop app), type `/plugin` in the message box and add the marketplace there.

## Good to know

- Display scaling (125%, 150%) should not change the frames, since the browser runs headless at a forced scale. That is not yet checked on a scaled laptop: if a frame width is off, say so.
- HyperFrames should find Chrome or Edge by itself; a full render is not yet checked on Windows. If it can't find a browser, point it at Edge with `HYPERFRAMES_BROWSER_PATH`.
- Keep workspaces out of OneDrive. Windows backs Desktop and Documents up to it by default, so frames and takes there go to the cloud and files can be held while syncing. Suggest a folder like `C:\Users\<name>\Videos`.
- Show the user a result with `cmd //c start "" "<file>"` in Git Bash, or `Invoke-Item "<file>"` in PowerShell.
