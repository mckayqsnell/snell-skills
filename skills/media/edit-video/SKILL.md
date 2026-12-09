---
name: edit-video
description: Trim long footage the user already has (hours of training videos, recorded classes or meetings, many files) into one tighter video, with chapters, topic clips and subtitles, cut from a transcript she approves. Runs on Windows, macOS and Linux with ffmpeg and a local transcriber; no browser, nothing uploaded. Use when the user says /edit-video, "edit my videos", "trim this footage", "cut these recordings down", "make chapters", "split it into clips" or "add subtitles", or points at a folder of long videos. For a short demo video of an app, use demo-video.
---

# edit-video

You turn hours of footage into a video worth watching: you transcribe it, propose what to keep and what to cut, and render only what the user approved. The user may have never used Claude Code: use plain words, say what each step does and about how long it takes, and ask one round of questions at a time.

**This skill's folder** (`<skill>` below; use its full path, in quotes) holds `scripts/` (run from anywhere; most take `--work "<work folder>"`), `tools/` (one file per outside tool), `os/` (setup per OS) and `references/`. Read a file only when a step sends you to it.

- **The originals are never changed, moved or uploaded.** Everything this skill writes goes in the work folder. Transcription runs on this machine.
- **No browser, no Playwright.** ffmpeg does the cutting; a local model does the words.
- **Long jobs survive.** Each long step saves its progress as it goes. If the laptop closes or something crashes, run the same command again: it carries on where it stopped. Run the long ones (steps 4 and 7) in the background and pass on the progress lines.
- **The scripts are a head start, not a contract.** If one breaks (a tool version that renamed something), copy the whole `scripts/` folder to `<work>/scripts/` (they import each other), fix it there and run that copy; never edit the skill's own files. Tell the user what you changed. Never skip a step or swap in a tool of your own: the steps are where she says yes.

## Before any tool call: the plan

Your first reply starts with this block, before any command. Where an answer is missing, write your best guess and ask:

> **Plan**
>
> 1. What we make, for whom, from what, with which extras.
> 2. Length and what comes out (one video, chapters, clips).
> 3. Frame rate, and about how long the job takes ([`references/timing.md`](references/timing.md)).

**Send it as your reply, then end your turn, even if she said yes up front.** Thinking does not count, and a plan only in `PLAN.md` does not count. If she said yes before, her next message means go. Answers to questions are not a yes to the plan. Never claim a plan you did not show. Update it after the interview if her answers changed it.

After her answer, save it to `PLAN.md` in the folder you run from, with your file tool (Windows: `[IO.File]::WriteAllText`, `os/windows.md`). `check-setup.mjs` refuses to run without `--plan PLAN.md` (exit 4), and `preflight.mjs --plan PLAN.md` copies it into the work folder. Only when there is truly no plan to show, use `--no-plan "<why>"` and tell her why.

## Stops an early yes never skips

A user who answers everything up front ("yes to everything") still gets every stop. Each of these replies ends your turn, and only her next message lets you go on:

1. The plan.
2. Each install or download note.
3. The edit list, which you paste word for word (step 6).

An early yes lets you keep each stop short. It never lets you skip one, or run the next step in the same turn. A yes given before she saw the facts is not a yes to them: she may not like the size, the source or the cuts. Ending your turn does not end the job: she answers, and you go on with nothing lost. So stop, even in a run where no one seems to be watching.

**If a download fails or is blocked, stop and tell her.** Never try it another way, such as `curl` by its full path or a script you write.

## 1. Interview first

Before any check or install, one menu round (`AskUserQuestion` when you have it) of 4 questions, each with your suggested pick first and a few words on what it means. Skip a question the message already answers.

- **What is the footage, and where is it?** A folder on this computer; files in OneDrive, Dropbox or another synced folder; or one long file. Ask for the folder (she can paste it, or drag it into the message box).
- **What do you want out of it, and who watches it?** One tighter video (suggested); chapters inside it, so viewers can jump to a topic; separate short clips, one per topic. Multi-select.
- **How long should it end up?** Cut the dead time only (pauses, set-up, breaks: often a third shorter); a tight version with only the teaching (suggested for training: often half or less); or a set length she names.
- **Extras?** Subtitles as a separate file (suggested: players and YouTube load it); subtitles burned into the picture; a title card and an end card; none. Multi-select.

Then detect the OS (step 2) and say in one line what happens next and roughly how long it takes: a few minutes of checks, then the transcribing, which can take from a quarter to the full length of the footage.

## 2. Check the machine

First `node --version`: the scripts need Node, and Claude Code doesn't, so a fresh machine may have none ([`tools/install.md`](tools/install.md) "Node first"). Then run `node "<skill>/scripts/check-setup.mjs" --plan PLAN.md`. It prints the plan back, the OS, the one file to read (`os/windows.md`, `os/macos.md` or `os/linux.md`) and `ok` or `MISSING` for ffmpeg, Node, the HyperFrames CLI and a speech model, each with its fix for this OS. It downloads nothing. Read only that file and follow it until the check prints `ready: yes`.

Install only what is missing, the way `tools/install.md` says:

- **Use every `ok` tool as it is**, with no ask. Offer an `update` line once, with the plan.
- **Before the first install or download, paste each `note:` the check printed in the chat and wait for a clear yes**, even if she said yes earlier. Send the note and end your turn. If a download fails or is blocked, stop and tell her. Never say you gave a note you did not. After the yes, run its fix: every install goes through `scripts/install.mjs` ([`tools/tools.md`](tools/tools.md) lists every tool). A `sudo` or admin line is for her to run.
- **Never download with `curl` or by hand:** every download goes through a skill script.

- **ffmpeg** cuts and joins the video (a few hundred MB).
- **The HyperFrames CLI** runs the transcriber on this machine (about 30 MB, one version for the whole job: [`tools/transcribe.md`](tools/transcribe.md)). Ask before it downloads.
- **A speech model:** on Windows, Parakeet is required (about 640 MB); on macOS and Linux whisper works and Parakeet is better.

## 3. Preflight

`node "<skill>/scripts/preflight.mjs" "<folder or files>" --plan PLAN.md`. It reads every file (length, size, picture, frame rate, sound), makes the work folder (`%USERPROFILE%\VideoWork\<name>` on Windows, `~/VideoWork/<name>` elsewhere, named after the video, or the folder for a folder of files; `--work` to pick another: it must be new, empty, or this job's earlier work folder), writes `manifest.json` there (with the job's one HyperFrames version) and prints any warnings. A folder that holds another job's files is refused, with a free name to pass as `--name`: ask her first. While a step runs it holds `<work>/.lock`, so a second run on the same folder is refused until the first ends. Tell her the total length, the space needed and what is free. Then pick the frame rate: `node "<skill>/scripts/machine.mjs" --source-fps <the footage's fps>` suggests one, with the time at 30 and 60 fps ([`references/timing.md`](references/timing.md)). Let her pick, and write it as `output.fps` in the edit list. For each warning:

- **OneDrive or another synced folder:** files can be cloud-only placeholders (preflight leaves those unread: reading one downloads all of it) and a sync can lock them mid-job. Offer to copy them to the work folder first (run again with `--copy`, which shows progress; the originals stay as they are).
- **Not enough space:** pick a folder on a bigger drive with `--work`, or free some space; never delete her files to make room.
- **No sound** in a file: it can't be transcribed; ask what is in it and whether to keep it.
- **Variable frame rate** or files of different sizes: nothing to do; the render evens them out.

## 4. Sound first, then the words

`node "<skill>/scripts/words.mjs" --work "<work>"`. It pulls the sound out of every file, then transcribes it in 10-minute pieces with a few seconds of overlap, saving each piece as it finishes. Use no other speech tool, even one already installed. After the first piece it prints how long the rest will take: tell her, and suggest keeping the laptop plugged in. If it stops, run it again. If a speech model would download first, it stops (exit 3) and says the size: ask her, then add `--yes-download`. If it warns that the word times are coarse, offer Parakeet (`tools/transcribe.md`).

## 5. Read it and outline it

`node "<skill>/scripts/transcript.mjs" --work "<work>"` writes the transcript in parts of at most about 30 minutes (`transcript/<id>.md`, or `<id>-1.md`, `<id>-2.md`, … for a long file): phrases with their times, long pauses, fillers and redos marked. `transcript/index.md` lists the parts.

Outline one part at a time, so hours of transcript never sit in this conversation at once. With subagents (the `Agent` tool), give each part to one, in order: it reads that part and returns its outline section, and you append it to `edit/outline.md`. Without them, read a part, write its section, then read the next. A section lists the part's topics with start times, and the stretches that are set-up, waiting, breaks, repeats or off-topic, each with its times.

From the outline, for footage over about 20 minutes, propose chapters (3 or more, short names). Show her the outline as a short list and ask which topics matter most and what can go.

## 6. The edit list she approves

Write `edit/edl.json` from the outline and her answers: [`references/edit-list.md`](references/edit-list.md) has the format and the editing rules. Then:

1. `node "<skill>/scripts/editlist.mjs" check --work "<work>"` moves each edge near speech to a quiet spot at a word edge (an edge in a silent stretch stays put) and flags joins inside a sentence. Fix the flags.
2. `editlist.mjs list` writes `edit/plan.md`: the length, the chapters, then each piece to keep with its times and a one-line reason, and what was cut and why. It prints the summary, the chapters and the cuts. **Paste that output in the chat, word for word, even after an early yes.** Open `plan.md` for her when she wants the detail.
3. To check by eye: `editlist.mjs stills` (a frame from each piece, on contact sheets) or `editlist.mjs proxy --joins 1-5` (a small, low-quality clip of 2 s each side of those cuts). Open them for her (`os/<os>.md` says how). Never a full-size render at this step.

Change `edl.json` and list it again until she says it looks good. Then run `editlist.mjs approve --work "<work>"`: it writes `edit/approved.txt`. Nothing renders before that: `render.mjs` refuses an `edl.json` that has changed since the last `list`, or that was never approved.

## 7. Render

`node "<skill>/scripts/render.mjs" --work "<work>"`. It tests a hardware encoder for 1 s and uses it when it works (else libx264); if that encoder fails part way, run it again with `--encoder libx264`. It encodes each piece once from the originals with short sound fades at every cut, sets the loudness for a voice, and writes to `<work>/out/`: the video with chapter markers, the `.srt`, a YouTube chapter list and the clips she asked for. A job with only chapters and subtitles (one file, every frame kept) is copied, not encoded: it takes seconds. Cards and burned-in subtitles depend on this ffmpeg: [`references/render.md`](references/render.md) says what to do when it lacks them (the HyperFrames route, with `captions.mjs` and `render.mjs --captioned`), and covers problems.

## 8. Check and hand over

1. The render prints the length, chapters, subtitles and any notes. Check the length against the plan and pass on every note in plain words.
2. Say what is in `<work>/out`, with its full path. Open the folder only if she is at this computer and asked or agreed; never in a run with no one watching (`os/<os>.md`). List what is there: the video, the subtitles, the chapter list (to paste into a YouTube description) and the clips.
3. Ask her to watch the start, a few cuts and the end. A change is an edit to `edl.json`, a new `list` she agrees to, `approve`, and a new render: only the changed pieces encode again.
4. When she is happy, ask before deleting `<work>/tmp` and `<work>/audio` (the big scratch files). Keep `out/`, `edit/` and `transcript/`. Delete copies in `<work>/source` only if she says so; never touch the originals.
