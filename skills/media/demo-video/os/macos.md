<!-- Synced from shared/media/os/macos.md by pnpm run shared: edit it there. -->
# macOS

`check-setup.mjs` sent you here. Fix what it marked `MISSING` (ask first: `../tools/install.md`; the lines are in `../tools/tools.md`), run it again until it prints `ready: yes`, then go back to the step that sent you.

| Missing | Install |
|---|---|
| node | `brew install node`. The scripts need Node to run, so this is the one line you run without `install.mjs`: give the note first (`../tools/install.md`). |
| ffmpeg | `node "<skill>/scripts/install.mjs" ffmpeg` (Homebrew; it brings `ffprobe`). No Homebrew: ask the user to install it from brew.sh first. It asks for their Mac password and installs Apple's command-line tools (a few minutes), so they run it themselves. |
| hyperframes, speech model | `../tools/transcribe.md`. |

## Good to know

- Homebrew's ffmpeg has no `drawtext` filter and no libass (`subtitles`) (`../tools/ffmpeg.md`).
- Show the user a result with `open "<file>"`, only when they are at this computer and asked or agreed; never in a run with no one watching. Otherwise give the path.
- **Codex's sandbox** (`CODEX_SANDBOX` is set) stops the Chrome app from starting: it crashes and macOS shows "quit unexpectedly". Never start Chrome or Edge yourself. The scripts use a headless browser instead. If `check-setup.mjs` says the sandbox hides a tool, it is installed: install nothing, not even a browser into the work folder (`playwright-cli install-browser` downloads one). Stop and ask the user to let the skill's commands run outside the sandbox.
