# Rendering

SKILL.md step 7 sends you here when a card, the subtitles, the encoder or the render itself needs more than the default run.

## What `render.mjs` does

It renders only the list she approved. It stops if `edl.json` changed after the last `editlist.mjs list`, or if `editlist.mjs approve` has not run since. It never writes over a source file.

1. **The encoder.** It encodes 1 s of test picture with each candidate and uses the first that works: on Windows NVIDIA (`h264_nvenc`), Intel Quick Sync (`h264_qsv`) and AMD (`h264_amf`); on macOS VideoToolbox; on Linux NVIDIA and Quick Sync; then `libx264` everywhere. A hardware encoder is several times faster on a laptop and keeps it cooler. To force one: `--encoder libx264` (or `EDIT_VIDEO_ENCODER`).
2. **The pieces.** Each kept piece is encoded once, straight from the original at its exact times: fitted to one size and frame rate (variable frame rates become constant here), with a 30 ms fade in and out of the sound at every cut, and burned-in subtitles when asked. Each piece lasts a whole number of frames, so sound and picture never drift apart over hours. Pieces wait in `<work>/tmp/render/`, named by their settings: a second run reuses every piece that did not change.
3. **The join.** The pieces are joined without encoding again (stream copy). The sound is measured, then set to -16 LUFS with peaks under -1.5 dB in one move (the voice target in `../tools/ffmpeg.md`) and written as AAC. Chapters go into the MP4 itself, so players show them on the seek bar.
4. **The outputs**, in `<work>/out/`: `<name>.mp4`, `<name>.srt` (the words at their new times), `<name>-chapters.txt` (YouTube's format: paste it into the description) and `clips/<nn>-<title>.mp4` with its own `.srt`. Clips reuse the encoded pieces, so they cost seconds.
5. **The check.** It reads the video back and prints its length, size, picture, encoder, chapters and notes. A length more than 0.5 s off the plan is a note: look at the joins.

**Chapters and subtitles only** (one file, every frame kept, no cards, nothing burned in, no clips, the same size and frame rate): it copies the picture and sound as they are, adds the chapters and writes the `.srt`, with no encoding. It takes seconds, and the loudness stays as recorded. `--encode` encodes it anyway (to even the loudness).

Space: the pieces and the outputs take about 3 times the final video. `--clean` deletes `tmp/render/` at the end; leave it until she is happy, so changes render fast.

## Subtitles

- `.srt` beside the video always works: VLC, the Windows and Mac players, YouTube and most course platforms load it.
- **Burned in:** first check this ffmpeg: `ffmpeg -hide_banner -filters | grep subtitles` (PowerShell: `| Select-String subtitles`).
  1. **Listed** (gyan.dev builds on Windows, Linux packages): `"subtitles": "burn"` and `render.mjs` does it. Nothing else to do.
  2. **Not listed** (Homebrew's ffmpeg on a Mac): `render.mjs` ships the `.srt` and says so. To burn them in anyway, use HyperFrames, if it is installed or she says yes to it ([`../tools/hyperframes.md`](../tools/hyperframes.md)). Start the project with `node "<skill>/scripts/hf-init.mjs" "<work>/captions"`. Make one composition at the video's size and fps, with `out/<name>.mp4` as its video. For the captions, run `node "<skill>/scripts/captions.mjs" --work "<work>"`: it writes `<work>/tmp/captions.html` from `out/<name>.srt`, one `.caption` clip per cue, at most 2 lines of 42 characters. Paste those clips in as they are; never join the lines or build the cues again from the words. Render it with `--video-bitrate 8M` to `<work>/tmp/captioned.mp4`, then run `node "<skill>/scripts/render.mjs" --work "<work>" --captioned tmp/captioned.mp4`. It puts back the sound and chapters of `out/<name>.mp4` and writes `out/<name>-captioned.mp4`.
     - **The size.** HyperFrames renders near-lossless, so 4 minutes come out at 200–270 MB. If the picture is more than 1.5 times the lower of the footage's rate and `out/<name>.mp4`'s, `--captioned` encodes it again at that rate at most, with libx264 CRF 20 (or the hardware encoder): about 50 MB for 4 minutes. Never ship the raw HyperFrames file. If she asks to keep it as rendered, add `--keep-size`.
  3. **Neither:** ship the `.srt` and tell her in one line why.
- Every cue keeps to at most 2 lines of 42 characters, in the `.srt` and in the caption clips.
- The words come from the transcript. Before burning them in, read the `.srt` for misheard names and terms, and fix the words in `words/<id>.json` (keep the times), then list and render again.

## Cards

A title card and an end card: plain text on a dark background, 4 s each, fading in and out.

1. **ffmpeg's `drawtext`**, when this ffmpeg has it (`ffmpeg -hide_banner -filters` lists `drawtext`) and a system font is found. Nothing to install.
2. **Else HyperFrames**, if it is already installed ([`../tools/hyperframes.md`](../tools/hyperframes.md)): make a short card composition at the video's size, render it to `<work>/cards/title.mp4`, and set `"titleFile": "cards/title.mp4"` in `cards` (`"endFile"` for the end card). A picture works too (`cards/title.png`): it is shown for `seconds`.
3. **Else skip the cards** and tell her in one line why. Don't install anything only for a card without asking.

## Problems

- **The encoder fails half way** (a driver hiccup, a laptop going to sleep): run it again; finished pieces are kept. If the same piece fails twice, `--encoder libx264` (every piece encodes again: the join needs them all from one encoder).
- **Out of space:** the render stops cleanly. Free space or move the work folder (copy it whole, then use the new `--work`), and run it again.
- **A cut clicks or clips a word:** move that piece's edge in `edl.json` (or set `"exact": true` after checking the levels), and render again: only that piece is encoded again.
- **The picture has black bars:** the files differ in shape. Set `output.width` and `output.height` to the shape most of them share.
- **A file is locked** (OneDrive syncing, or open in another program): close the program or pause the sync, or copy the files with `preflight.mjs --copy`.
