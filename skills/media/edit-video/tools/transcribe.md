<!-- Synced from shared/media/tools/transcribe.md by pnpm run shared: edit it there. -->
# Transcribing

Word times for any audio or video file, on this machine. The engine is HyperFrames' `transcribe` (`hyperframes.md`), which runs Parakeet when it is installed, else whisper. A recording is never uploaded.

## Setup

1. **The HyperFrames CLI** downloads on first use (about 30 MB; Node 22.19 or newer). `check-setup.mjs` checks for it without downloading. When it is missing, `node "<skill>/scripts/install.mjs" hyperframes` prints the ask (`install.md`); after a yes, add `--agreed`. It downloads the job's version (`hyperframes.md` "One version for the whole job"). That is the only step that downloads it.
2. **Parakeet:** better word times. `node "<skill>/scripts/install.mjs" parakeet`, then `--agreed` after a yes. One time, about 640 MB. It stays when HyperFrames updates.

- **Windows:** only Parakeet works out of the box (whisper would be built from source, with CMake and Visual Studio's C++ tools), so install it before the first run. It runs on a normal x64 CPU: no GPU and no Python. Windows on ARM laptops can't run it yet: say so. A skill that cuts from the words (edit-video) then has no transcript: offer to work from the user's own notes of what to keep, with times.
- **macOS and Linux:** whisper works without Parakeet, but its word times are rougher, and it downloads a speech model (about 470 MB) the first time it runs: ask first (`install.md`), then run the step again with `--yes-download` so `transcribe` may fetch it. Never download a model file yourself (no `curl` from Hugging Face). When a script warns about coarse times, offer Parakeet, then transcribe again.

## How long it takes (rough)

| Machine | Speed | 1 hour of audio | 4 hours |
|---|---|---|---|
| Recent laptop (Apple M4 Pro) | about 18 times real time | about 3.5 min | about 14 min |
| Small cloud machine (2 cores, no GPU) | about 2.4 times real time | about 25 min | about 100 min |

Measured with Parakeet in December 2026. Other machines fall between: more cores is faster. The scripts print a better guess after the first 10-minute piece: pass it on. Keep a laptop plugged in.

## From a script

`../scripts/transcribe.mjs` (copied next to the other scripts) does it:

- `transcribe(file, { tmpDir })` turns the file into 16 kHz mono (what both engines want, and much smaller), runs the engine, and returns `[{ text, start, end }]` in seconds. `transcribe.last` holds the engine and model that heard it. `tmpDir` keeps its scratch files in a work folder instead of the system's temp folder.
- Without `{ yesDownload: true }` it downloads nothing: a missing CLI or speech model stops it with exit code 3 and its size. The scripts pass it when you add `--yes-download`, after a yes.
- `parakeetInstalled()` says whether Parakeet is downloaded; `parakeetFix()` is its install line.
- `hf(args)` runs any HyperFrames command the same way (the plugin's CLI from `HYPERFRAMES_CLI`, else `npx` with the job's version).
- `pinHyperframes(saved)` fixes one version for the job (`hyperframes.md`).

By hand: `node "<skill>/scripts/hf.mjs" transcribe <file>`.

## Good to know

- Word times drift (0.3–0.8 s is common), so the sound decides where a cut goes: check the levels around an edge (`ffmpeg.md` "Levels").
- Whisper sometimes mishears a short line that was fine. Judge it against the transcript of the full mix before you redo it.
- Names and product words get misheard. Fix them in the words file before subtitles go out.
- To check speech in a finished video, transcribe the render and read it against the script or plan.
