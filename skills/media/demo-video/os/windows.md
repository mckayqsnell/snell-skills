# Windows

Setup for Windows. `check-setup.mjs` sent you here; fix what it marked `MISSING`, then go back to `../SKILL.md` step 3 (in recorded mode, `../references/recorded.md`).

## Which shell

Claude Code on Windows runs commands in Git Bash (its Bash tool) or, when Git for Windows is not installed, in PowerShell. In Git Bash every command in this skill works as written. In PowerShell the `node …` commands work too; write `$env:NAME = "value"` where a step says `export NAME=value`, and if `npm` or `npx` is refused ("running scripts is disabled"), use `npm.cmd` and `npx.cmd`.

PowerShell only works, but Git Bash makes the rest smoother. Offer it once: `winget install -e --id Git.Git --source winget --accept-source-agreements --accept-package-agreements --disable-interactivity`, then restart Claude Code (see below).

Quote every path. Windows user folders often have spaces (`C:\Users\First Last`). Forward slashes work in paths given to `node`.

## Install what's missing

Ask the user before you install anything, and say in one plain line what each piece is for (SKILL.md step 2).

| Missing | Install |
|---|---|
| node | `winget install -e --id OpenJS.NodeJS.LTS --source winget --accept-source-agreements --accept-package-agreements --disable-interactivity`. It installs for every user, so Windows shows an admin prompt: tell the user before, and if they have no admin rights, IT has to install it (or allow it in Company Portal). HyperFrames needs Node 22.19 or newer; the LTS is fine. Claude Code's shell won't see the new `node` until it restarts: until then run it by its full path, `"/c/Program Files/nodejs/node.exe"` in Git Bash (`& "C:\Program Files\nodejs\node.exe"` in PowerShell). |
| ffmpeg | `winget install -e --id Gyan.FFmpeg --scope user --source winget --accept-source-agreements --accept-package-agreements --disable-interactivity` (it brings `ffprobe`; no admin needed; a few hundred MB on disk). The two `--accept` flags agree to winget's and the package's terms for the user, so say so when you ask. The scripts find it right away, with no restart: they also look in winget's own folder. |
| playwright | `npm install -g @playwright/cli@latest` (no admin needed). |
| transcriber | Recorded mode and voiceover listen to the audio with HyperFrames. On Windows only its Parakeet model works out of the box (the other, whisper, would be built from source): `npx hyperframes models install parakeet`, one time, about 640 MB. Windows on ARM laptops can't run it yet: say so and skip the steps that transcribe. |
| browser | The recorder uses Chrome, then Edge (always on Windows 10 and 11), then Playwright's own Chromium. If none starts: `playwright-cli install-browser chromium`. |

**winget missing, blocked, or stuck?** Company laptops often turn it off. Ask the user to ask IT, or to download the "essentials" zip from gyan.dev and unzip it into `%LOCALAPPDATA%\ffmpeg` (Win+R, type `%LOCALAPPDATA%`, make an `ffmpeg` folder there). The scripts look there too.

**If you do need a restart** (a tool the scripts don't look for), tell the user plainly: "Close and reopen Claude Code; this conversation is kept, and `/resume` brings it back."

Run `node <skill>/scripts/check-setup.mjs` again until it prints `ready: yes`.

**Installing the skills themselves:** if `claude plugin …` is not available (the desktop app), type `/plugin` in the message box and add the marketplace there.

## Good to know

- The Windows window frame is bigger than on a Mac. `launch()` pins the page size over CDP, so takes still come out at 3200 px. If a take stops with "page is …, wanted …", the pin failed: show the user that error.
- Display scaling (125%, 150%) should not change the frames, since the browser runs headless at a forced scale. That is not yet checked on a scaled laptop: if the frame width isn't 3200, say so.
- HyperFrames should find Chrome or Edge by itself; a full render is not yet checked on Windows. If it can't find a browser, point it at Edge with `HYPERFRAMES_BROWSER_PATH`.
- `cleanup.mjs` closes `playwright-cli` sessions through the shell (Windows needs that for `.cmd` commands). If it says it could not close one, ask the user to close that browser by hand.
- Show the user the result with `cmd //c start "" "renders\<app>-demo.mp4"` in Git Bash, or `Invoke-Item "renders\<app>-demo.mp4"` in PowerShell.
- Keep the workspace out of OneDrive. Windows backs Desktop and Documents up to it by default, so frames and takes there go to the cloud and files can be held while syncing. `setup.mjs` warns; suggest a folder like `C:\Users\<name>\DemoVideos`.
