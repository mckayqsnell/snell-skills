<!-- Synced from shared/media/os/macos.md by pnpm run shared: edit it there. -->
# macOS

`check-setup.mjs` sent you here. Fix what it marked `MISSING` (ask first: `../tools/install.md`), run it again until it prints `ready: yes`, then go back to the step that sent you.

| Missing | Install |
|---|---|
| node | `brew install node` |
| ffmpeg | `brew install ffmpeg` (it brings `ffprobe`). No Homebrew: ask the user to install it from brew.sh first. It asks for their Mac password and installs Apple's command-line tools (a few minutes), so they run it themselves. |
| hyperframes, speech model | `../tools/transcribe.md`. |

## Good to know

- Homebrew's ffmpeg has no `drawtext` filter and no libass (`subtitles`) (`../tools/ffmpeg.md`).
- Show the user a result with `open <file>`.
