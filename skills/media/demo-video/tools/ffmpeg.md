<!-- Synced from shared/media/tools/ffmpeg.md by pnpm run shared: edit it there. -->
# ffmpeg

Makes, cuts and measures video and audio files. `ffprobe` comes with it. Install it with the line `check-setup.mjs` prints for this OS (`../os/<os>.md`, and the table in `tools.md`); ask first (`install.md`).

## What the scripts need

- **The `libx264` encoder.** The scripts encode H.264 with it. Some builds leave it out (Fedora's `ffmpeg-free`); `check-setup.mjs` checks.
- **`drawtext` and libass are optional.** Homebrew's ffmpeg has neither. A script that wants one checks first and says what it did instead (text as a picture, a HyperFrames card, or a `.srt` beside the video).
- On Windows the scripts find a fresh install with no restart (`tool-path.mjs` reads the PATH Windows has now and winget's folders).

## Video

- **Delivery MP4:** `-c:v libx264 -preset slow -crf 16 -pix_fmt yuv420p -movflags +faststart`. Scale with `scale=1920:-2:flags=lanczos`.
- **Variable frame rate** (common from phones and QuickTime): if `ffprobe`'s `avg_frame_rate` differs from `r_frame_rate`, a script that cuts by frame needs it constant first: `ffmpeg -i <in> -r 60 -c:v libx264 -crf 16 -c:a aac <out>.mp4`. A script that encodes every piece itself (edit-video's `render.mjs`) makes it constant as it goes: nothing to do.
- **One frame:** `ffmpeg -ss <t> -i <video> -frames:v 1 -update 1 <out>.png` (`-update 1`: a `%` in the name is not read as a frame number). For an exact frame number, `-vf "select=eq(n\,N)" -frames:v 1` (`-ss` can land a frame late).
- **A strip of frames to look at:** `ffmpeg -y -ss <from> -t <len> -i <video> -vf "fps=<n>,scale=320:-2,tile=6x<rows>" -frames:v 1 <out>.png`. Tile i (from 0, left to right, top to bottom) is at `<from> + i/<n>` s.

## Text, cards and subtitles

- **Cards and captions as pictures:** draw the card in a headless page (or with HyperFrames), save a PNG, and lay it on with `overlay`. That works on every build.
- `drawtext` works where `ffmpeg -hide_banner -filters` lists it.
- **Burned-in subtitles** (`-vf subtitles=<file>.srt`) need a build with libass: check `ffmpeg -hide_banner -filters` lists `subtitles` first. Otherwise ship the `.srt` beside the video, or draw the lines as pictures.

## Sound

- **Measure:** `ffmpeg -i <file> -af ebur128=peak=true -f null -` (loudness in LUFS and the true peak). Dead stretches: `-af silencedetect=n=-50dB:d=1.5`.
- **Levels** around a moment, one per frame: `ffmpeg -ss <t-0.5> -t 1 -i <file> -af astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level -f null -`.
- **Master** to a target: gain alone clips a spiky track, so raise it through a limiter, audio only: `ffmpeg -i <in> -c:v copy -af "volume=<dB>dB,alimiter=limit=0.7:level=disabled" -c:a aac -b:a 192k <out>.mp4`, then measure again. Targets:

| Mix | Loudness | True peak |
|---|---|---|
| A voice (voiceover or the user's own) | −16 LUFS | under −1.5 dB |
| Music, no voice | about −15 LUFS | under −1 dB |
| UI sounds only | −24 to −21 LUFS, the limiter barely working (more gain only crushes clicks) | around −2 to −3 dB |

- **Duck music under a voice:** `ffmpeg -i music.mp3 -i voice.wav -filter_complex "[0:a][1:a]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=450[m]" -map "[m]" <out>.wav`. The key track must be as long as the music: pad pieces to their start with `adelay` and `amix` them.
- **Fades:** trim leading silence with `silenceremove`; give an impact about a 1.15 s exponential fade (`afade curve=exp`), or the cut-off plays as a click. A music fade-out is linear: an exponential one goes silent early.
- **Clean a voice:** `highpass=f=80,afftdn=nf=-25` takes out the rumble under 80 Hz and steady hiss. For a voice that is still noisy or echoey, offer a stronger denoiser (DeepFilterNet); ask before installing it.
