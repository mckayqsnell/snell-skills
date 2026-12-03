# Ming and Fish (mlx-audio, Apple Silicon)

Two local voices that run through mlx-audio on an Apple Silicon Mac. Providers `ming` and `fish` in `voice/script.json`.

- **Ming-3.0:** 5 tested presets (`US_Emma`, `US_James`, `US_Stella`, `UK_George`, `UK_Charlotte`), or a voice from a description: put `"instruct": "A calm man in his forties, warm and unhurried"` in the script instead of `voice`. About 3× faster than real time after a 3 s load.
- **Fish Drama 3:** no presets of its own; it copies a voice: `"voice": "ming:UK_Charlotte"` (a Ming preset) or `"me"`. Takes a delivery style: `"style": "warm, friendly narrator"`. A style can't set an accent: for one, copy a voice that has it. 1–2× real time after a 10 s load. Say its license (free for business only under $500k a year in revenue) before offering it for work videos.

## Set up

`voice.mjs check` prints the commands when they are needed. They make one venv at `~/.cache/snell-skills/mlx-audio/` that every video reuses: about 1 GB of Python packages, then each model downloads on first use (6 GB Ming, 22 GB Fish). Ask first and say the sizes. An mlx-audio venv the user already has works too: `DEMO_VOICE_PYTHON=<its python>`. Install mlx-audio's latest release; if `voice_mlx.py` breaks on it, check mlx-audio's release notes and fix the workspace copy.

Samples: `node recorder/voice.mjs samples ming US_Emma,UK_George` (or `samples fish`).

## Your own voice

The user can have the demo read in their own voice without recording the whole thing:

1. They read the paragraph below for 15 to 20 seconds, in a quiet room, about a hand's width from the mic, at their normal pace. On a Mac: QuickTime → New Audio Recording, or `ffmpeg -f avfoundation -i ":0" -t 20 -ac 1 voice/me.wav`.
2. Save it as `voice/me.wav`, and what they said, word for word, as `voice/me.txt`. From a longer recording, cut 15–20 s of clean talk with no long pause: `ffmpeg -ss <start> -t 18 -i take.mov -vn -ac 1 -ar 48000 voice/me.wav`, run `npx hyperframes transcribe voice/me.wav`, and put what it heard in `me.txt` (fix only words it got plainly wrong). Delete any longer audio you pulled out of their recording when you are done.
3. Set `"voice": "me"` with `fish` (closest copy) or `ming`.

> Hi, thanks for joining. In the next minute I'll walk you through a small tool that saves a lot of clicking, and I think you're going to like it.

A copy of a voice never leaves the machine: `voice.mjs` refuses to send a recording to ElevenLabs. Use only the user's own voice, or one whose owner said yes.
