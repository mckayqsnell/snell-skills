<!-- Synced from shared/media/tools/hyperframes.md by pnpm run shared: edit it there. -->
# HyperFrames

Turns HTML compositions (scenes, captions, cards, audio, GSAP timelines) into a video. It comes as a Claude plugin, the `hyperframes:hyperframes` skill, plus a CLI. It also transcribes (`transcribe.md`), measures sound, finds music beats and speaks with Kokoro.

## Install

- **The plugin:** check that the `hyperframes:hyperframes` skill is listed. If not, suggest `claude plugin marketplace add heygen-com/hyperframes`, then `claude plugin install hyperframes@hyperframes` (ask first: `install.md`).
- **The CLI** runs through `npx` and downloads the latest version on first use (about 30 MB): ask first. It needs Node 22.19 or newer.
- New features land often: skim the skill's docs and the release notes before a project (`install.md`).

## How to run it

- **Load the `hyperframes:hyperframes` skill first** and follow its contract and work loop. These files only add what this skill's videos need.
- Run the CLI the way that skill says (`node <SKILLS>/hyperframes/scripts/plugin-cli.mjs <command>` from the project folder). These files write it as `npx hyperframes`. This skill's scripts call it too: set `HYPERFRAMES_CLI=<path to plugin-cli.mjs>` so they use the plugin's copy; without it they run `npx --yes hyperframes`.
- **Nothing leaves the machine:** skip the HyperFrames skill's `events` and `usage` reports. This skill wins over it there.
- **Start a project** in an empty folder: `npx hyperframes init <dir> --non-interactive --skip-skills --skill=hyperframes`. It refuses a folder that isn't empty. It also writes `AGENTS.md`, `CLAUDE.md` and `package.json`: leave them.
- **Cards and transitions:** search the registry (`/hyperframes-registry`) before you build one by hand. Sound effects and music: the `media-use` skill.

## Check, render, preview

1. `npx hyperframes check --json > review/check.json`, then read the file (piping into `head` can cut the JSON off) and fix every error. `check` leaves a warm Chrome running for about 5 minutes; that one is expected.
2. `npx hyperframes snapshot --at <t,…>` writes PNGs at those times: look at them. It picks video frames slightly differently from a render, so check frame-exact fixes in a render.
3. **One render at a time per account:** a second render waits for the lock. Wait for it; don't report a waiting render as failed. Draft renders while you work: `npx hyperframes render --quality draft -o renders/draft-1.mp4`.
4. **The final:** `npx hyperframes render --fps 60 --video-bitrate 14M -o renders/<name>.mp4`. Leave out `--quality delivery`: it overrides the bitrate, and the default bitrate shows blocking in fast motion at 1080p60. `ffprobe` it: the length must match the root's `data-duration`, and the video bitrate should be up to about 14 Mb/s (lower is normal for mostly still frames).
5. **The Studio preview:** `npx hyperframes preview --background --no-open`, so no browser tab pops up, and give the user its URL: they can keep editing there (or in the HyperFrames desktop app). At clean-up, `preview --stop` unless the user is editing in it. Stop only what this run started.

## Other commands

- `npx hyperframes audio <file> --json`: onsets and loudness, to check sound nobody can hear.
- `npx hyperframes beats <music>`: the beats and the drop, to land cuts on.
- `npx hyperframes transcribe <file>`: word times (`transcribe.md`).

## Browser

HyperFrames downloads its own Chrome. Linux on ARM has none: point it at Playwright's Chromium with the `HYPERFRAMES_BROWSER_PATH` line `check-setup.mjs` prints. On Windows it should find Chrome or Edge; if not, set `HYPERFRAMES_BROWSER_PATH` to Edge.
