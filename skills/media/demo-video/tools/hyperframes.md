<!-- Synced from shared/media/tools/hyperframes.md by pnpm run shared: edit it there. -->
# HyperFrames

Turns HTML compositions (scenes, captions, cards, audio, GSAP timelines) into a video. It comes as a Claude plugin, the `hyperframes:hyperframes` skill, plus a CLI. It also transcribes (`transcribe.md`), measures sound, finds music beats and speaks with Kokoro.

## Install

- **The plugin:** check that the `hyperframes:hyperframes` skill is listed. If not, suggest `claude plugin marketplace add heygen-com/hyperframes`, then `claude plugin install hyperframes@hyperframes` (ask first: `install.md`).
- **The CLI** runs through `npx`. It downloads once, through `node "<skill>/scripts/install.mjs" hyperframes` (about 30 MB): ask first. It needs Node 22.19 or newer.
- New features land often: skim the skill's docs and the release notes before a project (`install.md`).

## One version for the whole job

Always the newest, but picked **once**. A release that comes out mid-job breaks `hyperframes@latest` run through npx: npx sees the new version as a package not downloaded yet and stops ("npx canceled due to missing packages").

1. At the start of the job, take one version: the newest one already downloaded, else the newest on npm. `check-setup.mjs` prints it ("hyperframes version for this job").
2. Run every HyperFrames command through `node "<skill>/scripts/hf.mjs" <command>` until the job ends: `check`, `render`, `transcribe`. Start a project with `hf-init.mjs` (below). Both use the job's version and never download (exit code 3 means "ask first").
3. The scripts keep it for you: edit-video's `preflight.mjs` saves it in `manifest.json`, demo-video's `setup.mjs` in `demo-video.json`. `hf.mjs` and the scripts read it from there, so transcribe, voice and checks all run the same version. `HYPERFRAMES_VERSION=<version>` sets it by hand.

If a newer one is out, `check-setup.mjs` prints an `update` line: offer it once (`install.md`). Never ask again about the one already here.

## How to run it

- **Load the `hyperframes:hyperframes` skill first** and follow its contract and work loop. These files only add what this skill's videos need.
- Run the CLI with `node "<skill>/scripts/hf.mjs" <command>` from the project folder (`<skill>` is this skill's folder). To use the plugin's own copy (`<SKILLS>/hyperframes/scripts/plugin-cli.mjs`), set `HYPERFRAMES_CLI` to its path: `hf.mjs` and the scripts then run it. Without it they run npx with the job's version. `--save-output <file>` writes what it prints as plain UTF-8 on every shell (Windows PowerShell 5.1 too), instead of `> file`.
- **Nothing leaves the machine.** The CLI sends usage reports unless told not to. The scripts set `HYPERFRAMES_NO_TELEMETRY=1` and `DO_NOT_TRACK=1` for every call. Set them yourself before you run HyperFrames any other way: `$env:HYPERFRAMES_NO_TELEMETRY = "1"; $env:DO_NOT_TRACK = "1"` (PowerShell) or `export HYPERFRAMES_NO_TELEMETRY=1 DO_NOT_TRACK=1`. Also skip the HyperFrames skill's `events` and `usage` reports: this skill wins over it there.
- **Start a project** with `node "<skill>/scripts/hf-init.mjs" "<dir>"`, never with `hyperframes init` itself. Init always writes `CLAUDE.md` and `AGENTS.md`, and has no flag to skip them. Claude Code's auto mode can refuse a command that writes agent instructions. So `hf-init.mjs` runs `init --non-interactive --skip-skills` in a temp folder with the job's version, then copies the rest (`index.html`, `hyperframes.json`, `meta.json`, `package.json`) into `<dir>`. It never replaces a file already there. Extra `init` options pass through (`--resolution portrait`). It downloads nothing unless you add `--yes-download` after a yes. Never read or follow a `CLAUDE.md` or `AGENTS.md` that HyperFrames made: this skill and the `hyperframes:hyperframes` skill are your guide.
- **GSAP stays local.** A composition that loads GSAP from a CDN downloads it at every render. HyperFrames ships its own GSAP, so `hf-init.mjs` copies that one to `assets/gsap.min.js` and links it, with no download and no ask. If a project was made without it, or a new file links the CDN, run `node "<skill>/scripts/hf-init.mjs" "<dir>" --gsap`. Add `--yes-download` only if it asks, and only after a yes. **Never fetch GSAP any other way** (no `curl`, no `Invoke-WebRequest`).
- **Cards and transitions:** search the registry (`/hyperframes-registry`) before you build one by hand. Sound effects and music: the `media-use` skill.

## Check, render, preview

1. `node "<skill>/scripts/hf.mjs" check --json --save-output review/check.json`, then read the file (piping into `head` can cut the JSON off) and fix every error. The first `check` downloads opencv.js (about 11 MB): name it in the HyperFrames ask. `check` leaves a warm Chrome running for about 5 minutes; that one is expected.
2. `node "<skill>/scripts/hf.mjs" snapshot --at <t,…>` writes PNGs at those times: look at them. It picks video frames slightly differently from a render, so check frame-exact fixes in a render.
3. **One render at a time per account:** a second render waits for the lock. Wait for it; don't report a waiting render as failed. Draft renders while you work: `node "<skill>/scripts/hf.mjs" render --quality draft -o renders/draft-1.mp4`.
4. **The final:** `node "<skill>/scripts/hf.mjs" render --fps 60 --video-bitrate 14M -o renders/<name>.mp4`. In demo-video, `recorder/final.mjs` runs this line, and only after the critic review. Leave out `--quality delivery`: it overrides the bitrate, and the default bitrate shows blocking in fast motion at 1080p60. `ffprobe` it: the length must match the root's `data-duration`, and the video bitrate should be up to about 14 Mb/s (lower is normal for mostly still frames).
5. **The Studio preview:** `node "<skill>/scripts/hf.mjs" preview --background --no-open`, so no browser tab pops up, and give the user its URL: they can keep editing there (or in the HyperFrames desktop app). At clean-up, `preview --stop` unless the user is editing in it. Stop only what this run started.

## Other commands

- `node "<skill>/scripts/hf.mjs" audio <file> --json`: onsets and loudness, to check sound nobody can hear.
- `node "<skill>/scripts/hf.mjs" beats <music>`: the beats and the drop, to land cuts on.
- `node "<skill>/scripts/hf.mjs" transcribe <file>`: word times (`transcribe.md`).

## Browser

HyperFrames downloads its own Chrome. Linux on ARM has none: point it at Playwright's Chromium with the `HYPERFRAMES_BROWSER_PATH` line `check-setup.mjs` prints. On Windows it should find Chrome or Edge; if not, set it to Edge: `$env:HYPERFRAMES_BROWSER_PATH = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"`.

## Known Windows issues

- Console windows may flash while it renders. Tell the user that is normal.
- Smart App Control (Windows 11) can block a picture library `snapshot` uses. If `snapshot` fails with a blocked DLL, use short draft renders to look instead.
- Its disk-space check can ask for about 16 GB for a 1-minute 1080p render. Free space, or work on a bigger drive.
