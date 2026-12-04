---
"snell-skills": minor
---

**New skill: edit-video.** Trims hours of footage you already have (training videos, recorded classes) into one tighter video, with chapters, topic clips and subtitles. Works on Windows, macOS and Linux with ffmpeg and a local transcriber; no browser, nothing uploaded.

- Asks four plain questions first, then checks only the tools this job needs (ffmpeg, Node, the HyperFrames CLI and a speech model, downloading nothing) and asks before every install.
- Looks at every file before the heavy work: length, picture, sound, variable frame rate, the disk space needed, and files in OneDrive or another synced folder (with an offer to copy them to a local work folder). The originals are never changed.
- Pulls the sound out first, then transcribes it in 10-minute pieces with a little overlap. Progress is saved after each piece, so a closed laptop or a crash picks up where it stopped.
- Writes a readable transcript with pauses, fillers and redos marked, an outline with chapters, and an edit list you approve (keeps and cuts, each with a reason) before anything renders. Stills and a small proxy clip let you check the cuts.
- Renders with a hardware encoder when one works, cuts at quiet spots with short sound fades, sets the loudness for a voice, and writes the video with chapter markers, a YouTube chapter list, topic clips and `.srt` subtitles (burned in where ffmpeg can). A second render only redoes the pieces that changed.
- demo-video: its cut helpers (`snap.mjs`, `phrases.mjs`) are now shared with edit-video, and it hands long footage to edit-video. Same behavior.
- The shared Playwright and Chrome sign-in notes moved to their own `browser` group, and `find-playwright.mjs` and the browser setup rows now live in demo-video only (`os/browser.md`), so skills that drive no browser don't carry them. `check-setup.mjs --recorded` now also checks the transcriber.
