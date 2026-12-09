---
name: demo-video
description: Make a polished demo video of an app the user built. Hands-free (a script drives the app, with a smooth drawn cursor, punch-in zooms, captions, title and end cards, optional voiceover, UI sounds and music), or from a demo the user recorded themselves with their own voice and face (cut down from the transcript, with zooms, chapter labels and a face bubble). Use when the user says /demo-video, "make a demo video", "record a walkthrough", "show off this app", or "edit my demo recording". Takes an optional length ("3 minutes", "2 to 5 minutes"), "vertical", and a video file or folder of takes. For editing long footage the user already has (hours of training videos, many recordings to tighten, chapter or split), use edit-video instead.
---

# demo-video

You make a demo video of the user's app with no hands on the mouse. A script drives a real browser like a person, records clean takes with no OS cursor, and logs every move. The edit plays the app full-screen, draws its own smooth cursor and aims gentle zooms from that log. Two critics review the cut before the user sees it.

**This skill's folder** (`<skill>` below; use its full path from elsewhere) holds `scripts/` (copied into each video's workspace), `os/` (setup per OS), `tools/` (one file per outside tool: install, versions, how to run it), `platforms/` (each kind of app) and `references/` (the edit and the review). Read a file only when a step sends you to it.

**The scripts are a head start, not a contract.** Run them first: they usually just work. If one breaks (a tool version that renamed or dropped something, an app the script didn't expect), read the error, check that tool's docs for the version installed (`node recorder/find-playwright.mjs` prints Playwright's path and version), and fix the workspace copy in `recorder/` or write your own script for the same job. Keep what each script is for: the event log (`raw/<clip>.events.json`) that `cut.mjs` and `demo-kit.js` read, 3200 px frames, a closed browser at the end. Note what you changed in `NOTES.md`; never edit the skill's own copies. Never skip a step or swap in a tool of your own: the steps are where the user says yes.

**Headless, always** (`tools/playwright-cli.md`). Drive the app with the recorder's headless browser or headless `playwright-cli`, never a window on the user's screen.

**Nothing leaves the machine** but what the user turned on (ElevenLabs, a uisfx pack download).

## Before any tool call: the plan

Your first reply starts with this block, before any command. Where an answer is missing, write your best guess and ask:

> **Plan**
>
> 1. What we make, for whom, from what (hands-free, or the user's recording), and which extras.
> 2. Length, shape and mode (Full or Quick).
> 3. Frame rate, the render time at 30 and 60 fps ([`references/timing.md`](references/timing.md)), and that it uses a fair share of their usage (recording, rendering, two critic sub-agents).

**Send it as your reply, then end your turn, even if they said yes up front.** Thinking does not count, and a plan only in `PLAN.md` does not count. If they said yes before, their next message means go. Answers to questions are not a yes to the plan. Never claim a plan you did not show. Update it after the interview (step 1) if the answers changed it.

After their answer, save it as `PLAN.md` next to the app's folder, never inside it, with your file tool (Windows: `[IO.File]::WriteAllText`, `os/windows.md`). Pass `--plan <that file>` to `check-setup.mjs` and `setup.mjs`: `check-setup.mjs` refuses to run without it (exit 4), and `setup.mjs` copies it into the workspace. Only when there is truly no plan to show (a re-run to check one tool), use `--no-plan "<why>"` and tell the user why.

## Stops an early yes never skips

A user who answers everything up front ("yes to everything") still gets every stop. Each of these replies ends your turn, and only their next message lets you go on:

1. The plan.
2. Each install or download note.

An early yes lets you keep each stop short. It never lets you skip one, or run the next step in the same turn. A yes given before the user saw the facts is not a yes to them: they may not like the size or the source. Ending your turn does not end the job: they answer, and you go on with nothing lost. So stop, even in a run where no one seems to be watching.

**If a download fails or is blocked, stop and tell the user.** Never try it another way, such as `curl` by its full path or a script you write.

## 1. Interview first

Before any check or install, line up with the user, like a good producer: one menu round (`AskUserQuestion` when you have it) of 3–4 questions, each with your suggested pick first and one line on what each option costs. Skip any question the call already answers. Ask more only where the answers or the app leave a real gap; for a big app, suggest the `grilling` skill. Plain words: many users are not technical.

- **What do we start from?**
  - Nothing yet: you record the app yourself, hands-free (suggest this for an app you can run).
  - A recording the user made of the app, talking it through, to turn into a short demo: **recorded mode**.
  - Long footage to edit: over about 30 minutes in all, or the goal is a tighter long video, chapters or topic clips. That is an editing job: hand it to the `edit-video` skill with the answers so far, and stop here.
- **What is it for, and who watches?** One sentence on what they should think or do at the end; it becomes the goal line in `SPEC.md`.
- **How long?** Suggest one from the app (step 3, "Length") or from the takes.
- **The feel:** polished, with zooms, cards and sound (**Full** mode, HyperFrames), or plain and fast (**Quick** mode: simple cards and captions; no plugin). This decides which tools step 2 checks.

Then follow the path. **Recorded mode:** step 2 with `--recorded`, then [`references/recorded.md`](references/recorded.md), then step 10. Asked how to record one: show [`references/recording-guide.md`](references/recording-guide.md). **Hands-free:** steps 2 to 10.

## 2. Check the machine and the tools

Install only what the path and mode from step 1 need, the way [`tools/install.md`](tools/install.md) says (Node first). In plain words: ffmpeg makes and cuts the video files (a few hundred MB); Playwright drives a browser out of sight; HyperFrames does the polished edit.

Run `node "<skill>/scripts/check-setup.mjs" --plan <PLAN.md>` from the app's folder, so it finds the app's own Playwright (quote the path: Windows user folders often have spaces). In recorded mode add `--recorded`: nothing drives an app, so it checks ffmpeg and the transcriber instead of a browser. It prints the OS, the setup file to read (`os/macos.md`, `os/windows.md` or `os/linux.md`, plus `os/browser.md` when it checks a browser), and `ok` or `MISSING` for each piece with the fix for this OS. Read only those files and follow them until the check prints `ready: yes`.

- **Use every `ok` tool as it is**, with no ask. Offer an `update` line once, with the plan.
- **Before the first install or download, paste each `note:` in the chat and wait for a clear yes**, even if they said yes earlier. Send the note and end your turn. Never say you gave a note you did not. After the yes, run its fix: installs go through `scripts/install.mjs` ([`tools/tools.md`](tools/tools.md) lists every tool). A `sudo` or admin line is for the user to run.
- **Never download with `curl` or by hand:** every download goes through a skill script (`install.mjs`, `hf-init.mjs`, `sfx-packs.mjs`, `voice.mjs`), and a script that would download stops (exit 3) until you add `--yes-download` after a yes.

- **Full** mode needs the HyperFrames plugin: [`tools/hyperframes.md`](tools/hyperframes.md) "Install". Until it is there, offer **Quick** mode, which never needs it.
- **Recorded mode** transcribes the takes: [`tools/transcribe.md`](tools/transcribe.md) (a download on first use, and Parakeet first on Windows).

## 3. Settle the details

Step 1 settled the path, the goal and the feel. Ask the rest before you record, the same way: round 1 is the length and what to show; round 2 is the sound (voice, sounds, music) once you know the story. Skip what the call, the repo or step 1 already answered.

- **Length.** Given in the call: it wins. Otherwise add up how long each feature takes to show (3–6 s for a click-and-see feature, 10–20 s for a hero flow that builds something) plus about 8 s of title and end cards, and cap it at 2.5 min. A small app honestly lands at 30–45 s; don't pad it. Never cut below the sum for the features the user said must show: a 20 s film that drops them is a fail, not a tight edit. Ask only when the app has more than 8 features worth showing.
- **Voiceover** (opt-in, always ask): none (the default: captions carry it); an AI voice; or the user's own voice, copied from a 20-second recording. Run `node "<skill>/scripts/voice.mjs" check` first and offer only what this machine can run, with sizes and costs: [`references/voice.md`](references/voice.md).
- **UI sounds:** HyperFrames' own soft clicks and keys (the default); a uisfx pack (12 free packs: `soft`, `glass`, `minimal`, `mechanical`, `organic`, `studio`, `zen`, `dreamy`, `rubber`, `arcade`, `scifi`, `cinematic`), downloaded fresh from GitHub when chosen; or silence. To pick by ear: `node recorder/sfx-packs.mjs listen` makes `sfx-listen/index.html` with the same few sounds from every pack (about 300 KB); open it for the user.
- **Music** (opt-in, always ask): none; a track from HeyGen's catalog (needs a free HeyGen sign-in); a free track from Pixabay the user downloads; or a generated one.
- **Must show, must hide:** features, screens or data that must or must not appear.
- **Sign-in:** only if you could not find a test login, seed or reset command in the repo.
- **Shape:** 1920×1080 by default; `vertical` gives 1080×1920.
- **Frame rate:** run `node "<skill>/scripts/machine.mjs"`, suggest what it says (60 fps on a strong machine, 30 on a light one) with the render time at both ([`references/timing.md`](references/timing.md)), and let the user pick.

## 4. Read the platform file

- **Web app** (a page in a browser, local or deployed): [`platforms/web.md`](platforms/web.md).
- **Anything else** (iPhone, desktop, a CLI): no platform file yet. Say so, and offer to record what has a web face. An iPhone file would use Claude's iOS Simulator tool.

## 5. Find the features

Explore the running app live (the platform file names the tools). Read the README, routes, nav and recent commits for what the app is proud of; a hosted app with no repo, explore live only. Host chrome that isn't the app (a "this is a demo" bar, a cookie banner) may be hidden with an injected style; say so in `SPEC.md`. Write a ranked feature list into `SPEC.md`: what each one does for the viewer, where it lives, and how long it takes to show.

Rank by what makes a viewer lean in: the one moment that looks like magic first, then the core job the app exists for, then what sets it apart. Cut what the length can't hold. A feature that needs a long wait is shown at speed, not dropped. Check that the demo data tells the story the goal line claims (a "bulk export" demo where half the rows fail, a dashboard with one row undercuts it): fix the seed or pick other records before you record.

**Real or test data?** Seed data, demo accounts and obvious fakes are fine. If it looks like real customers (real names, emails, amounts, a production host), stop and ask before you record. On real data or a production host, the run never writes while exploring or recording (save, submit, send, delete, pay) unless the user approves each one, or the writes go to the app's mock or sandbox.

## 6. Write the story and the shot list

In the workspace (step 7 makes it):

1. `STORYLINES.md`: 3 short storylines that are different films, each with its first 2 seconds. Pick one and say why. Don't stop for the user unless they asked to pick.
2. `SPEC.md`: the goal line, the look (the app's own colors, fonts and logo, read from its code), then the **shot list**: one row per beat with its time, what the take does, the caption, and every **zoom target**. A zoom target names a thing on screen (typing into a chat zooms on the input, an answer on the answer). Each becomes a `rec.box()` in the scene script, so the camera frames real pixels.

Open on the strongest moment, not on an empty form. End on a claim and an end card.

With a voiceover, write `voice/script.json` now from the shot list and make the lines before you cut: the edit then fits the voice ([`references/voice.md`](references/voice.md)). Mark each line's moment in the scene script (`rec.mark('export-start')`) so the line can follow the cut.

## 7. Record the takes

1. Make the workspace next to the app's folder (never inside it, even for a plain HTML app), `<parent of app>/<app>-demo-video/`: `node "<skill>/scripts/setup.mjs" <app-folder> --plan <PLAN.md>` (`--name <name>` overrides the folder name; `--print-path` only prints the path and makes nothing; `--help` makes nothing). A hosted app with no code here: `--workspace <folder>` is that exact folder, and it must be new, empty or an earlier workspace (`setup.mjs --workspace ~/Videos/<app>-demo-video`). Full mode: do [`references/full.md`](references/full.md) "Set up" instead. It saves the job's one HyperFrames version in `demo-video.json`, and keeps any copy you edited when run again.
2. Write `recorder/scenes.mjs` from `recorder/scenes.example.mjs` and the shot list. Before the long take, run a 10 s test take of the trickiest beat and check its marks and boxes arrived in `raw/<clip>.events.json`. Prefer **one long take** through the whole story: the edit then moves the camera between beats instead of hard-cutting, and the app's state carries over. An app or demo server that remembers state (a name typed last time, a failed run) must start fresh for every take: restart it or use its reset first.
3. Run it: `node recorder/scenes.mjs story`. It prints the engine, frame width, frames and marks.
4. **The take passes** when `raw/<clip>.events.json` shows `frameWidth` 3200 (a 1280-wide page at 2.5×), every mark you expected, and no `timeout` mark. Then look at a contact sheet: `node recorder/sheet.mjs raw/story.mp4 sheets/story.png 0 <end> 1 6 320` (0 s to the take's length, one frame a second, 6 across, 320 px tiles). A wrong screen, a stuck spinner or an error toast means a retake, not a fix in the edit. A `missing-box` mark means a zoom target matched nothing: fix the locator and retake.

## 8. Cut, then compose

- **Cut:** `node recorder/cut.mjs story story-cut "0-4.5@1,4.5-20@6,20-31@1,31.2~0.5"`. Waiting runs at 3–6× (faster reads as a glitch); the hero action and anything the viewer reads runs at 1×, and a beat the viewer must read gets at least 2 s on screen. `t~hold` freezes a frame (under a zoom-through, so the pressed button stays on screen). The cut writes the clip and the event log with its times moved to match.
- **Sound:** `node recorder/sfx.mjs story-cut` places key ticks and clicks on the right frames. With a uisfx pack: `node recorder/sfx-packs.mjs get soft` once, then `sfx.mjs story-cut --pack soft`; if the download fails, tell the user and leave out `--pack` (HyperFrames' own sounds). Named moments get their own cue: `rec.mark('sfx:success')` in the take, right after the app's signal with no wait between, or `--at "success@12.4"` (a time in the cut). If it lands off the frame, check with a 20 fps strip and shift it in the label: `sfx:success+0.5`, `sfx:connect-0.3`. Animation impacts: find the real frame with `node recorder/peaks.mjs`; DOM signals often fire early.
- **Voice:** `node recorder/voice.mjs place story-cut` after every cut; fix each `short_by` with a longer hold, then place again.
- **Compose:** Full mode → [`references/full.md`](references/full.md). Quick mode → [`references/quick.md`](references/quick.md).

## 9. Review with two critics

Follow [`references/critics.md`](references/critics.md): two critic sub-agents (motion and timing; story and clarity), a third only for videos over 2 minutes. Fix every P0 and P1, re-render, and run the critics again. Stop after 2 fix rounds and list what is left.

**A hard gate, at every effort.** Never skip the critics to save time or usage. Write each round in `REVIEW.md`. In Full mode `node recorder/final.mjs` renders the final only after `REVIEW.md` has a round with every P0 and P1 ending in `fixed` or `told`.

## 10. Hand over and clean up

1. Make the hand-over sheet from the final render, before cleanup: `node recorder/sheet.mjs renders/<app>-demo.mp4 renders/<app>-sheet.png 0 <end> 1 6 320`. Give the user the MP4 path, that sheet, the length, and one line on the storyline you picked. Ask them to listen once: the critics measure the sound but can't hear it. Full mode: offer the HyperFrames preview or desktop app for edits.
2. Clean up, even when a step failed: `node recorder/cleanup.mjs` closes this run's browser sessions and deletes scratch (frame folders, `sheets/`, `review/scratch/`, HyperFrames snapshots, anything you listed with `--add-scratch`). Stop any server you started, and the HyperFrames preview unless the user is editing in it. Close every tab you opened in the user's Chrome. Close only what this run opened: another project's preview or server stays.
3. Ask before deleting anything worth running again: the scene script, raw takes and the composition stay unless the user says so.
