<!-- Synced from shared/media/tools/transcribe.md by pnpm run shared: edit it there. -->
# Transcribing

Word times for any audio or video file, on this machine. The engine is HyperFrames' `transcribe` (`hyperframes.md`), which runs Parakeet when it is installed, else whisper. A recording is never uploaded.

## From a script

`../scripts/transcribe.mjs` (copied next to the other scripts) does it:

- `transcribe(file)` turns the file into 16 kHz mono (what both engines want, and much smaller), runs the engine, and returns `[{ text, start, end }]` in seconds. `transcribe.last` holds the engine and model that heard it. `transcribe(file, { tmpDir })` keeps its scratch files in `tmpDir` (a work folder) instead of the system's temp folder.
- `parakeetInstalled()` says whether Parakeet is downloaded; `PARAKEET_FIX` is its install line.
- `hf(args)` runs any HyperFrames command the same way (the plugin's CLI from `HYPERFRAMES_CLI`, else `npx`).

By hand: `npx hyperframes transcribe <file>`.

**The CLI downloads on first use** (the latest HyperFrames, about 30 MB; it needs Node 22.19 or newer). `check-setup.mjs` checks for it without downloading. When it is missing, ask first, then fetch it with `npx --yes -- hyperframes --version`. That is the only step that downloads it; the scripts then use the same copy.

## Engines

- **Parakeet:** better word times. `npx hyperframes models install parakeet`, one time, about 640 MB: ask first.
- **whisper:** the fallback on macOS and Linux. Its word times can be coarse; when the script warns about that, offer Parakeet, then transcribe again.
- **Windows:** only Parakeet works out of the box (whisper would be built from source, with CMake and Visual Studio's C++ tools), so install it before the first run. Windows on ARM laptops can't run it yet: say so. A skill that cuts from the words (edit-video) then has no transcript: offer to work from the user's own notes of what to keep, with times.

## Good to know

- Word times drift (0.3–0.8 s is common), so the sound decides where a cut goes: check the levels around an edge (`ffmpeg.md` "Levels").
- Whisper sometimes mishears a short line that was fine. Judge it against the transcript of the full mix before you redo it.
- To check speech in a finished video, transcribe the render and read it against the script or plan.
