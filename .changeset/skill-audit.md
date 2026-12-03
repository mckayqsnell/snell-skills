---
"snell-skills": patch
---

**All skills:** a cleanup pass. Same behavior, shorter files, and each fact in one place.

- New `tools/` notes in e2e-test and demo-video, one file per outside tool: `install.md` (ask first, install the latest release, read the release notes), `playwright-cli.md`, and for demo-video `ffmpeg.md`, `hyperframes.md` and `transcribe.md`. SKILL.md files point to them instead of repeating them.
- The steps for borrowing your Chrome sign-in now live once, in `tools/chrome-signin.md`, for both e2e-test and demo-video.
- demo-video: `references/hyperframes.md` is now `references/full.md` (the demo edit only), and each voice engine has its own file under `references/tts/`. The OS setup files are general, so other media skills can share them. `check-setup.mjs` takes `--no-browser` (the same as `--recorded`).
- demo-video's voice setup installs the latest mlx-audio (0.6.8 or newer) instead of a pinned version.
- html skills: the browser check, the word check and the hover-term rules are in HOUSE-STYLE.md once; the skills point to them. settings.md drops old design-round notes.
- Skills no longer quote tool versions for features; they say to check the current docs.
