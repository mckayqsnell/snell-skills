# Windows

Setup for Windows. `check-setup.mjs` sent you here; fix what it marked `MISSING`, then go back to `../SKILL.md` step 3 (in recorded mode, `../references/recorded.md`).

## Which shell

Claude Code on Windows runs commands in Git Bash (its Bash tool) or PowerShell. In Git Bash every command in this skill works as written. In PowerShell the `node …` commands work too; write `$env:NAME = "value"` where a step says `export NAME=value`.

Quote every path. Windows user folders often have spaces (`C:\Users\First Last`). Forward slashes work in paths given to `node`.

## Install what's missing

Ask the user before you install anything, and say in one plain line what each piece is for (SKILL.md step 2).

| Missing | Install |
|---|---|
| node | `winget install -e --id OpenJS.NodeJS.LTS`. Claude Code's shell won't see the new `node` until it restarts: until then run it by its full path, `"/c/Program Files/nodejs/node.exe"` in Git Bash (`& "C:\Program Files\nodejs\node.exe"` in PowerShell). |
| ffmpeg | `winget install -e --id Gyan.FFmpeg --scope user --accept-source-agreements --accept-package-agreements` (it brings `ffprobe`; no admin needed). The two `--accept` flags agree to winget's and the package's terms for the user, so say so when you ask. The scripts find it right away, with no restart: they also look in winget's own folder. |
| playwright | `npm install -g @playwright/cli` (no admin needed). |
| browser | The recorder uses Chrome, then Edge (always on Windows 10 and 11), then Playwright's own Chromium. If none starts: `playwright-cli install-browser chromium`. |

**winget missing, blocked, or stuck?** Company laptops often turn it off. Ask the user to ask IT, or to download the "essentials" zip from gyan.dev and unzip it into `%LOCALAPPDATA%\ffmpeg` (Win+R, type `%LOCALAPPDATA%`, make an `ffmpeg` folder there). The scripts look there too.

**If you do need a restart** (a tool the scripts don't look for), tell the user plainly: "Close and reopen Claude Code; this conversation is kept, and `/resume` brings it back."

Run `node <skill>/scripts/check-setup.mjs` again until it prints `ready: yes`.

## Good to know

- The Windows window frame is bigger than on a Mac. `launch()` pins the page size over CDP, so takes still come out at 3200 px. If a take stops with "page is …, wanted …", the pin failed: show the user that error.
- Display scaling (125%, 150%) should not change the frames, since the browser runs headless at a forced scale. That is not yet checked on a scaled laptop: if the frame width isn't 3200, say so.
- HyperFrames should find Chrome or Edge by itself; a full render is not yet checked on Windows. If it can't find a browser, point it at Edge with `HYPERFRAMES_BROWSER_PATH`.
- `cleanup.mjs` closes `playwright-cli` sessions through the shell (Windows needs that for `.cmd` commands). If it says it could not close one, ask the user to close that browser by hand.
- Show the user the result with `start "" "renders\<app>-demo.mp4"` (Git Bash: `cmd //c start "" "renders\<app>-demo.mp4"`).
