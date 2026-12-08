---
"snell-skills": minor
---

**demo-video and edit-video: safer setup, a plan first, and a yes before every render.**

- Plan gate: `check-setup.mjs` runs only with the plan the user said yes to (`--plan PLAN.md`; `--no-plan "<why>"` when there is none) and prints it back. `setup.mjs` and `preflight.mjs` copy it into the job's folder.
- Install asks: each missing tool prints a note (what it is, who makes it, its license, the download size and the exact command). The agent pastes it and waits for a clear yes. Installs go through `scripts/install.mjs`, which refuses without `--agreed` (exit 5). `tools/tools.md` lists every tool. Never `curl`, a `sudo` line is for the user to run, and HyperFrames telemetry is off.
- One HyperFrames version per job: `hf.mjs` runs it at the version saved in `demo-video.json` or `manifest.json`, and stops with exit 3 if that version is not downloaded yet. `hf-init.mjs` starts a project in a temp folder, drops the `CLAUDE.md` and `AGENTS.md` it writes, and uses a local GSAP. `read-json.mjs` reads JSON that Windows wrote with a BOM or UTF-16.
- demo-video review gate: `final.mjs` renders the final cut only after `REVIEW.md` passes, or with `--skip-review "<why>"`.
- edit-video approval: `editlist.mjs list` prints the summary and the cuts to paste in the chat, and after the yes `editlist.mjs approve` writes `edit/approved.txt`. `render.mjs` refuses a list that is not approved.
- edit-video render: a copy mode when no piece needs a re-encode, the encoder picked after the copy, a size limit for a captioned HyperFrames render, captions of at most 2 lines of 42 characters, and the chapters file named after the video.
- edit-video work folder: named after the video, never another job's folder, and locked while a step runs (`<work>/.lock`).
- `machine.mjs` suggests a frame rate for this computer, with the time at 30 and 60 fps (`references/timing.md`).
- Windows: PowerShell 5.1 file writes with `[IO.File]::WriteAllText`, Node and winget paths found after an install, OneDrive and Smart App Control notes, and Edge when there is no Chrome.
- Contributor checks: `tools-table`, `skill-rules`, `encoding` and `powershell` steps, `::error` annotations on the pull request, and `pnpm run fix`.
