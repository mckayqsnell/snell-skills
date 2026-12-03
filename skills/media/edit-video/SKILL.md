---
name: edit-video
description: Trim long footage the user already has (hours of training videos, recorded classes or meetings, many files) into one tighter video, with chapters, topic clips and subtitles, cut from a transcript she approves. Runs on Windows, macOS and Linux with ffmpeg and a local transcriber; no browser, nothing uploaded. Use when the user says /edit-video, "edit my videos", "trim this footage", "cut these recordings down", "make chapters", "split it into clips" or "add subtitles", or points at a folder of long videos. For a short demo video of an app, use demo-video.
---

# edit-video

You turn hours of footage into a video worth watching: you transcribe it, propose what to keep and what to cut, and render only what the user approved. The user may have never used Claude Code: use plain words, say what each step does and about how long it takes, and ask one round of questions at a time.

**This skill's folder** (`<skill>` below; use its full path, in quotes: Windows user folders often have spaces) holds `scripts/` (run from anywhere; each takes `--work "<work folder>"`), `tools/` (one file per outside tool), `os/` (setup per OS) and `references/`. Read a file only when a step sends you to it.

- **The originals are never changed, moved or uploaded.** Everything this skill writes goes in the work folder. Transcription runs on this machine.
- **No browser, no Playwright.** ffmpeg does the cutting; a local model does the words.
- **Long jobs survive.** Each long step saves its progress as it goes. If the laptop closes or something crashes, run the same command again: it carries on where it stopped. Run long commands in the background and pass on the progress lines.
- **The scripts are a head start, not a contract.** If one breaks (a tool version that renamed something), read the error, check that tool's docs, and fix a copy in `<work>/scripts/`; never edit the skill's own files. Tell the user what you changed.

## 1. Interview first

Before any check or install, one menu round (`AskUserQuestion` when you have it) of 4 questions, each with your suggested pick first and a few words on what it means. Skip a question the message already answers.

- **What is the footage, and where is it?** A folder on this computer; files in OneDrive, Dropbox or another synced folder; or one long file. Ask for the folder (she can paste it, or drag it into the message box).
- **What do you want out of it, and who watches it?** One tighter video (suggested); chapters inside it, so viewers can jump to a topic; separate short clips, one per topic. Multi-select.
- **How long should it end up?** Cut the dead time only (pauses, set-up, breaks: often a third shorter); a tight version with only the teaching (suggested for training: often half or less); or a set length she names.
- **Extras?** Subtitles as a separate file (suggested: players and YouTube load it); subtitles burned into the picture; a title card and an end card; none. Multi-select.

Then detect the OS (step 2) and say in one line what happens next and roughly how long it takes: a few minutes of checks, then the transcribing, which can take from a quarter to the full length of the footage.

## 2. Check the machine

Run `node "<skill>/scripts/check-setup.mjs" --no-browser`. It prints the OS, the one file to read (`os/windows.md`, `os/macos.md` or `os/linux.md`) and `ok` or `MISSING` for ffmpeg, with the fix for this OS. Read only that file and follow it until the check prints `ready: yes`.

- Install only what this path needs, the way [`tools/install.md`](tools/install.md) says: ask before every install, in plain words, and install the latest release. In plain words: ffmpeg cuts and joins the video (a few hundred MB); the transcriber turns speech into text, on this machine.
- The transcriber: [`tools/transcribe.md`](tools/transcribe.md). On Windows, Parakeet is required (about 640 MB, ask first); on macOS and Linux whisper works, Parakeet is better. It needs Node (`tools/install.md` "Node first").

## 3. Preflight

`node "<skill>/scripts/preflight.mjs" "<folder or files>"`. It reads every file (length, size, picture, frame rate, sound), makes the work folder (`C:\VideoWork\<name>` on Windows, `~/VideoWork/<name>` elsewhere; `--work` to pick another), writes `manifest.json` there and prints any warnings. Tell her the total length, the space needed and what is free. For each warning:

- **OneDrive or another synced folder:** files can be cloud-only placeholders and a sync can lock them mid-job. Offer to copy them to the work folder first (run again with `--copy`; the originals stay as they are).
- **Not enough space:** pick a folder on a bigger drive with `--work`, or free some space; never delete her files to make room.
- **No sound** in a file: it can't be transcribed; ask what is in it and whether to keep it.
- **Variable frame rate** or files of different sizes: nothing to do; the render evens them out.

## 4. Sound first, then the words

`node "<skill>/scripts/words.mjs" --work "<work>"` (in the background). It pulls the sound out of every file, then transcribes it in 10-minute pieces with a few seconds of overlap, saving each piece as it finishes. After the first piece it prints how long the rest will take: tell her, and suggest keeping the laptop plugged in. If it stops, run it again. If a line warns that the word times are coarse, offer Parakeet ([`tools/transcribe.md`](tools/transcribe.md)).

## 5. Read it and outline it

`node "<skill>/scripts/transcript.mjs" --work "<work>"` writes `transcript/<id>.md` for each file: phrases with their times, long pauses, fillers and redos marked. Read `transcript/index.md`, then each file (a long one in parts). Write `edit/outline.md`: for each file, its topics with start times, and the stretches that are set-up, waiting, breaks, repeats or off-topic. For footage over about 20 minutes, propose chapters (3 or more, short names). Show her the outline as a short list and ask which topics matter most and what can go.

## 6. The edit list she approves

Write `edit/edl.json` from the outline and her answers: [`references/edit-list.md`](references/edit-list.md) has the format and the editing rules. Then:

1. `node "<skill>/scripts/editlist.mjs" check --work "<work>"` moves every edge to a quiet spot near a word edge and flags joins inside a sentence. Fix the flags.
2. `editlist.mjs list` writes `edit/plan.md`: each piece to keep with its times and a one-line reason, then what was cut and why, the chapters and the final length. Show it to her (for a long list, the chapters with their lengths first, then the detail if she wants it).
3. To check by eye: `editlist.mjs stills` (a frame from each piece, on contact sheets) or `editlist.mjs proxy --joins 1-5` (a small, low-quality clip of 2 s each side of those cuts). Open them for her (`os/<os>.md` says how). Never a full-size render at this step.

Change `edl.json` and list it again until she says it looks good. Nothing renders before that.

## 7. Render

`node "<skill>/scripts/render.mjs" --work "<work>"` (in the background). It tests a hardware encoder for 1 s and uses it when it works (else libx264), encodes each piece once from the originals with short sound fades at every cut, sets the loudness for a voice, and writes to `<work>/out/`: the video with chapter markers, the `.srt`, a YouTube chapter list and the clips she asked for. Cards and burned-in subtitles depend on this ffmpeg: [`references/render.md`](references/render.md) says what to do when it lacks them, and covers problems.

## 8. Check and hand over

1. The render prints the length, chapters, subtitles and any notes. Check the length against the plan and pass on every note in plain words.
2. Open the `out` folder for her. List what is there: the video, the subtitles, the chapter list (to paste into a YouTube description) and the clips.
3. Ask her to watch the start, a few cuts and the end. A change is an edit to `edl.json` and a new render: only the changed pieces encode again.
4. When she is happy, ask before deleting `<work>/tmp` and `<work>/audio` (the big scratch files). Keep `out/`, `edit/` and `transcript/`. Delete copies in `<work>/source` only if she says so; never touch the originals.
