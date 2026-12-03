# Voiceover

A voice that talks over the demo. Only when the user said yes in SKILL.md step 3. `recorder/voice.mjs` does the work: run it from the workspace. The user's own live voice, recorded with the demo, is a different path: [`recorded.md`](recorded.md).

## Pick the voice

1. `node recorder/voice.mjs check` prints what this machine can run, the download size and memory each needs, the license, and the setup commands if something is missing. It never prints the ElevenLabs key, only whether it found one.
2. Offer only what `offer` lists, with your pick first. Each engine has its own file; read only the one you use.

| Voice | What it is | Needs | Cost and license | File |
|---|---|---|---|---|
| **Ming-3.0** (default on a Mac) | Clear and natural. 5 presets, a voice made from a description, or a copy of the user's voice | Apple Silicon, about 6 GB download, 4–5 GB memory | Free, MIT | [`tts/mlx-audio.md`](tts/mlx-audio.md) |
| **Fish Drama 3** | The best-sounding free voice. Copies a voice: a Ming preset or the user's own | Apple Silicon with 32 GB or more, 22 GB download, about 28 GB in MLX (about 36 GB for the whole process) while it runs | Free to try. Business use is free only under $500k a year in revenue; say this before offering it for work videos | [`tts/mlx-audio.md`](tts/mlx-audio.md) |
| **Kokoro** | Small and fast, a little flatter. 8 good English voices | Any OS, about 330 MB | Free, Apache-2.0 | [`tts/kokoro.md`](tts/kokoro.md) |
| **ElevenLabs** | The best overall, and paid | `ELEVENLABS_API_KEY` | The free plan (10k characters a month) is for personal use with credit to ElevenLabs; work videos need a paid plan | [`tts/elevenlabs.md`](tts/elevenlabs.md) |

3. **Set it up** if `check` printed `setup` (the engine's file says what it installs). Ask first and say the sizes.
4. **Let the user listen.** `node recorder/voice.mjs samples <provider> [voice,voice,...]` makes one line per voice and `voice/samples.html`. Open it for the user, and let them pick by ear.

A new engine: a file in `tts/`, a row here, and a provider in `voice.mjs`.

## Write the script first

The edit fits the voice, not the other way round. Write `voice/script.json` from the shot list before you cut:

```json
{ "provider": "ming", "voice": "US_Emma",
  "lines": [
    { "id": "v01", "track": "title", "t": 0.4, "text": "Every report, in one place." },
    { "id": "v02", "track": "story-cut", "mark": "export-start", "offset": 0.2, "text": "Pick the ones you need and export them in one go." },
    { "id": "v03", "track": "story-cut", "at": 41.5, "text": "Done. Nothing to fix by hand.", "max": 2.5 }
  ] }
```

- `track` is the scene the line plays in: a cut's name, or a card. `t` is a time in that scene; `at` (a time in the raw take) and `mark` (a mark from the take) follow the cut when you re-time it. Prefer `mark`: pin each line to the mark of the screen it talks about, so it never starts over the screen before.
- One idea per line, at most about 2.5 words a second of its beat. Say what the picture can't: the why, not "now I click Export".
- `say` overrides how a line is spoken without changing the caption: `"text": "Export to SQL", "say": "Export to sequel"`. Write numbers and short forms the way people say them.

## Make, check, place

1. `node recorder/voice.mjs make` makes 2 takes of every line (Kokoro: 1), trims the silence, levels each to −18 LUFS, transcribes it (`../tools/transcribe.md`), and keeps the take that says the words and fits. It writes `assets/voice/<id>.wav` and `<id>.words.json` (word times, for captions). A line with `warn` dropped or swapped words: listen, reword it, or spell it out with `say`, then `make --only <id>`. Whisper sometimes mishears a short line that was fine: if it sounds right in the transcript of the full mix, keep it. Each model loads once per `make` and once per `samples`; checking each take adds about 2–3 s.
2. After each cut: `node recorder/voice.mjs place <track>` (a card has no cut data: `place title --duration 3`). It puts each line at its time, checks that every line ends 0.25 s before the next starts, and writes `assets/audio/<track>-voice.wav` and `voice/<track>-fit.json`. A line that is `short_by` some seconds needs room: hold its beat longer (a freeze `t~hold`, or a slower span in the cut), or shorten the line. Then make and place again until `fits` is true.
3. Play `assets/audio/<track>-voice.wav` as an `<audio>` from that scene's start, next to the UI sounds.

## Mix

The voice leads. With a voice:

- UI sounds go quieter: `sfx.mjs <cut> --gain 0.35`.
- Music is a bed under the voice, about −28 LUFS, ducked while the voice talks. Make the ducked bed before the render (`../tools/ffmpeg.md` "Duck music under a voice"), keyed on a voice track as long as the music: pad each scene's voice wav to its scene start with `adelay` and `amix` them.
- Master the render for a voice (`../tools/ffmpeg.md` "Master"). Check the voice with `npx hyperframes transcribe` on the render: every line should come back word for word.
