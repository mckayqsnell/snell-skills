# snell-skills

## 1.4.0

### Minor Changes

- 58f8684: **demo-video and edit-video: safer setup, a plan first, and a yes before every render.**
  
  - Stops an early yes never skips: the plan, each install note and edit-video's edit list each end the turn, even after "yes to everything". The plan goes in the reply, and `PLAN.md` is saved after the answer. Never skip a step or swap in your own tool, and if a download fails or is blocked, stop and tell the user. edit-video transcribes only with `words.mjs`.
  - Plan gate: `check-setup.mjs` runs only with the plan the user said yes to (`--plan PLAN.md`; `--no-plan "<why>"` when there is none) and prints it back. `setup.mjs` and `preflight.mjs` copy it into the job's folder.
  - Install asks: each missing tool prints a note (what it is, who makes it, its license, the download size and the exact command). The agent pastes it and waits for a clear yes. Installs go through `scripts/install.mjs`, which refuses without `--agreed` (exit 5). `tools/tools.md` lists every tool. Never `curl`, a `sudo` or admin line (Windows Node and Git) is for the user to run, and HyperFrames telemetry is off.
  - One HyperFrames version per job: `hf.mjs` runs it at the version saved in `demo-video.json` or `manifest.json`, and stops with exit 3 if that version is not downloaded yet. `hf-init.mjs` starts a project in a temp folder, drops the `CLAUDE.md` and `AGENTS.md` it writes, and uses a local GSAP. `read-json.mjs` reads JSON that Windows wrote with a BOM or UTF-16, and only a missing file gets the fallback, so an unreadable lock never looks free.
  - demo-video review gate: `final.mjs` renders the final cut only after `REVIEW.md` passes, or with `--skip-review "<why>"`.
  - edit-video approval: `editlist.mjs list` prints the summary and the cuts to paste in the chat, and after the yes `editlist.mjs approve` writes `edit/approved.txt`. `render.mjs` refuses a list that is not approved. The approval covers the cuts made from the list, so new word times need a new yes.
  - edit-video render: a copy mode when no piece needs a re-encode, the encoder picked after the copy, a size limit for a captioned HyperFrames render, captions of at most 2 lines of 42 characters that never overlap (one long word, such as a URL, stays whole), and the chapters file named after the video.
  - edit-video work folder: named after the video, never another job's folder, and locked while a step runs (`<work>/.lock`).
  - `machine.mjs` suggests a frame rate for this computer, with the time at 30 and 60 fps (`references/timing.md`). edit-video keeps at most 60 fps, and the encoder probe skips VAAPI, which it could not test.
  - demo-video vertical: hold a zoom when the page is shorter than the frame, and the critics mark more than a quarter empty as a P1.
  - Windows: PowerShell 5.1 file writes with `[IO.File]::WriteAllText`, Node and winget paths found after an install, OneDrive and Smart App Control notes, and Edge when there is no Chrome.
  - Contributor checks: `tools-table`, `skill-rules`, `encoding` and `powershell` steps, `::error` annotations on the pull request, and `pnpm run fix`.

## 1.3.0

### Minor Changes

- cdbc0c6: **demo-video** can now talk, has new sounds, and edits demos you recorded yourself:
  
  - **Voiceover** (opt-in, asked in the interview): `voice.mjs check` says which voices this machine can run, with sizes, memory and license. Ming-3.0 (free, MIT) and Fish Drama 3 (the best free voice, 32 GB+ Macs, free for business use only under $500k revenue) run locally through mlx-audio; Kokoro runs anywhere; ElevenLabs (`eleven_v4`) is opt-in with a key in `ELEVENLABS_API_KEY` or `~/.config/snell-skills/local.env`, never printed. `samples` makes a page to pick a voice by ear. Fish and Ming can copy the user's own voice from a 20-second recording, which never leaves the machine.
  - The script comes first and the edit fits the voice: `make` keeps the best of 2 takes per line (it transcribes each and checks it says the words), and `place` lays the lines on the cut and says which need a longer beat. Videos with a voice master to −16 LUFS.
  - **Sound packs** (opt-in): `sfx-packs.mjs get soft` fetches the latest uisfx pack (12 packs, CC0) from GitHub, one fixed repo, MP3 files only, nothing run. `sfx.mjs --pack soft` uses it for clicks and keys, and any mark named `sfx:<cue>` (or `--at cue@t`) plays that cue. HyperFrames' own sounds stay the default. `sfx.mjs` now reads each sound once, so long takes stay one short ffmpeg command (and works with ffmpeg 9).
  - **Recorded mode**: give `/demo-video` a video file or a folder of takes. It transcribes them locally, interviews the user for the vital features, drafts a cut, and shows a cut plan page to approve (`cutplan.mjs`). `edl.mjs` cuts several takes on whole words, at the quietest point near each word edge, with 30 ms fades, flags any join inside a phrase, speeds up waits, and cleans the voice. `kit.face()` puts the user's face in a round bubble that never zooms, and hides the webcam baked into the recording. A recording guide covers OBS, Loom, Cap, Screen Studio and QuickTime.
  - **Interview first:** before any check or install, one menu round asks what we start from (record the app hands-free, a recording you made, or long footage, which goes to `edit-video`), what the video is for, how long, and the feel (Full or Quick). Each question has a suggested pick and its trade-off.
  - **Only the tools that path needs:** `check-setup.mjs --recorded` checks ffmpeg only (no Playwright, no browser), and Quick mode never asks for the HyperFrames plugin.
  - the setup step installs each tool's latest release (it looks the version up first) and offers updates; versions in the skill are minimums, never pins.
- c66454a: **New skill: edit-video.** Trims hours of footage you already have (training videos, recorded classes) into one tighter video, with chapters, topic clips and subtitles. Works on Windows, macOS and Linux with ffmpeg and a local transcriber; no browser, nothing uploaded.
  
  - Asks four plain questions first, then checks only the tools this job needs (ffmpeg, Node, the HyperFrames CLI and a speech model, downloading nothing) and asks before every install.
  - Looks at every file before the heavy work: length, picture, sound, variable frame rate, the disk space needed, and files in OneDrive or another synced folder (with an offer to copy them to a local work folder). The originals are never changed.
  - Pulls the sound out first, then transcribes it in 10-minute pieces with a little overlap. Progress is saved after each piece, so a closed laptop or a crash picks up where it stopped.
  - Writes a readable transcript with pauses, fillers and redos marked, an outline with chapters, and an edit list you approve (keeps and cuts, each with a reason) before anything renders. Stills and a small proxy clip let you check the cuts.
  - Renders with a hardware encoder when one works, cuts at quiet spots with short sound fades, sets the loudness for a voice, and writes the video with chapter markers, a YouTube chapter list, topic clips and `.srt` subtitles (burned in where ffmpeg can). A second render only redoes the pieces that changed.
  - demo-video: its cut helpers (`snap.mjs`, `phrases.mjs`) are now shared with edit-video, and it hands long footage to edit-video. Same behavior.
  - The shared Playwright and Chrome sign-in notes moved to their own `browser` group, and `find-playwright.mjs` and the browser setup rows now live in demo-video only (`os/browser.md`), so skills that drive no browser don't carry them. `check-setup.mjs --recorded` now also checks the transcriber.
- 1be9d29: **e2e-test, demo-video, html-plan, html-explain, html-house-style:** browsers run through `playwright-cli` only, and always headless, so no Chrome window pops up and takes your focus.
  
  - The Playwright MCP is gone from the skills. A short side note covers agents with no terminal: use the app's own browser (Claude Code desktop's Browser pane, Codex desktop's in-app browser).
  - Every skill now says headless outright: no `--headed`, `--ui`, plain `--debug`, trace or report viewers, and the HyperFrames preview starts with `--no-open`, unless you ask to watch.
  - Testing an app as you: the skill attaches to your Chrome once through the Playwright Extension, saves only that app's cookies and localStorage, then tests headless. It reads the token from `PLAYWRIGHT_MCP_EXTENSION_TOKEN`, or from `~/.config/playwright/extension-token`. The README shows how to save it.
- cc0093f: **html-plan, html-explain, html-house-style:** hard words get a hover card, and pages use fewer of them.
  
  - A hard word stays in the sentence. It is orange, with an orange dotted line. Point at it, Tab to it or tap it: a card shows the word, what it means and one example.
  - The old box for a word is gone. The word check warns when a page still has one. It also warns when a page has more than 8 hover words, or a card has no example.
  - The reader is an engineer. Pages never explain app, cron, migration or webhook. Short forms every engineer knows (API, PR, CI, MCP, AWS, SQL) are fine as they are. Others, like SDK or OAuth, still get a card.
  - A glossary only when a page has 5 or more hover words.
  - Each block in a section now has a gap above it. A note no longer sits right on a table.

### Patch Changes

- aa89d7e: **demo-video** now works on Windows and Linux, and picks the setup for the machine it's on:
  
  - a new `check-setup.mjs` says which OS this is, which `os/macos.md`, `os/windows.md` or `os/linux.md` to read, and whether ffmpeg (with libx264), Playwright and a browser it really starts are ready, with the fix for that OS; SKILL.md step 1 runs it and reads only that file;
  - on Linux it gives the right fixes for Playwright's Chromium and its system libraries, Fedora's ffmpeg, Alpine (no browsers) and HyperFrames on ARM (no Chrome download there, so it points HyperFrames at Playwright's Chromium);
  - the recorder and `sheet.mjs` try Chrome, then Edge on Windows, then Playwright's Chromium;
  - it finds a global `playwright-cli` on Windows too (it used to need `sh`), reading npm's and pnpm's `.cmd` shims (and newer pnpm's sh shim on macOS and Linux), with npm's global folder as a fallback;
  - cleanup closes its browser sessions on Windows (Node won't start the `.cmd` shim without a shell, so the error was hidden and browsers stayed open), and says so when it can't close one; session names are now checked to be plain names;
  - the recorder gets the page size right on Windows: when the window frame doesn't match the built-in guess (on Windows it's bigger, so every take stopped with "page is 624x353"), it pins the page size over CDP and keeps the forced scale, so frames stay full size;
  - the ffmpeg frame list uses bare file names, so Windows drive letters and backslashes never reach it;
  - `platforms/web.md` says how the page size is pinned, and to record from the page `launch()` returns;
  - the setup table gives the Windows install for ffmpeg (`winget install Gyan.FFmpeg`) and the Playwright install command, and says to quote paths with spaces;
  - tools installed a moment ago work without a restart: the scripts read the PATH Windows has now and also look in winget's own package folder (where ffmpeg goes on a laptop without admin rights), npm's global folder and an ffmpeg unzipped into `%LOCALAPPDATA%\ffmpeg`;
  - the winget lines accept the first-run terms and never stop for a prompt; Node's line warns it needs an admin OK (IT may have to install it);
  - on Windows, transcribing uses HyperFrames' Parakeet model (whisper there would be built from source), and the check says when it is missing; Kokoro's venv uses Windows' `Scripts\python.exe` and gets setup lines off a Mac;
  - `os/windows.md` covers PowerShell only (offers Git for Windows, `npm.cmd`, `Invoke-Item`), installing the plugin with `/plugin`, and keeping the workspace out of OneDrive, which `setup.mjs` now warns about; `setup.mjs` also expands a leading `~`;
  - deletes retry when Windows briefly holds a file, and each script knows it was run directly even through a junction or a drive letter in other case;
  - takes no longer fail now and then with "Invalid data found when processing input": screencast frames can arrive out of order, so the recorder sorts them before writing the ffmpeg list.
- ee3bed5: All skills: a cleanup pass. Same behavior, shorter files. demo-video installs the latest mlx-audio instead of a pinned version, and the skills check current tool docs instead of quoting versions.

## 1.2.0

### Minor Changes

- 0d3d516: New skill: **demo-video** (`/demo-video`, optionally with a length like `2 minutes` or `vertical`). It makes a polished demo video of an app you built, with no hands on the mouse:
  
  - asks a few questions first (length, audience, music), then finds the app's main features and plans a story and a shot list;
  - records clean 60 fps takes in a headless browser with Playwright's screencast feed (3200 px frames, no OS cursor) and logs every move, click and key;
  - edits in HyperFrames with a smooth drawn cursor, punch-in zooms aimed from the log, captions, title and end cards and UI sounds, with music on beat when you want it; Quick mode uses Playwright's own cursor and cards when HyperFrames isn't installed;
  - has two critic sub-agents review the frames, fixes what they find (2 rounds at most), and cleans up its browsers and scratch files.
  
  Web apps first: other platforms get their own file later. Needs ffmpeg and Playwright (the global `playwright-cli` is enough); HyperFrames is suggested when missing.
- a6516f8: New skill: **e2e-test**, in a new `dev` group. Run `/e2e-test` after you build something. It works out what changed from the git diff, the plan and the chat, then tests it in the real app with a headless browser: happy path, edges, error states (with request mocks), light and dark, phone and wide, console errors, failed requests and keyboard reach. It follows each click to the network request, the server log and a read-only look at the data, then smoke-tests the app's core flows (and offers to save them as `e2e-flows.md`). It fixes bugs in code the session wrote, asks before touching older code, reports pass/fail in chat (plus an html-house-style page with screenshots for a big run) and closes every browser, tab and scratch file it opened. Web apps and APIs have their own guides; iOS points to the iOS Simulator tool for now.
  
  Gemini CLI users: install the new group with `gemini skills install https://github.com/mckayqsnell/snell-skills.git --path skills/dev`.

## 1.1.1

### Patch Changes

- 3a0c68e: Fix Play on scene drawings: it stopped partway with an error and later steps never showed, because the hover-term code reused the scene's function name. Every html skill's kit is fixed.

## 1.1.0

### Minor Changes

- 4df0e3e: html-explain now has far more room to teach. Instead of a fixed recipe, its "Write the page" step hands the agent a toolbox and a way to choose: watch it run (a scene with Play), build it up, picture then the real thing (ELI5 layers, now one option among several), side by side, follow the numbers, or a tour of the map. It pushes the agent to draw the mechanism, with at least one moving or playable drawing when the topic has moving parts, and says two explain pages should not look alike.
  
  - **"Questions you might have"** replaces the "What's still unclear?" box: 4–8 questions a sharp reader would ask, each a fold that opens to a short answer and one evidence line (a `path:line` or a source link). No input boxes, no copy-back. Questions print open.
  - The `.unclear` part, its script, its CSS and `data-no-unclear` are gone.
  - `house-style.html` shows the new questions part and a scene that builds its picture step by step with `data-show`.
- 98376b2: Pages now define words the way a good textbook does, and stop defining words every engineer knows.
  
  - **Hover terms** (`<dfn class="term">` and `<abbr class="term">` with a `.term-def` card): a light dotted line under the word. Hover, Tab or a tap on a phone shows a small card with the meaning; moving off, tapping again or Escape closes it. The page adds the ids, `role="tooltip"` and `aria-describedby`. In print and the PDF the meaning shows in small type in brackets after the word. The `.vocab` line stays as a fallback for the one term a section is about.
  - **The reader is a software engineer by default** (`vocab.reader: engineer` in `settings.md`). `vocab-check.mjs` counts the new `vocab-engineer.txt` list (about 410 everyday software words: app, ticket, deploy, endpoint, customer, client, dashboard, email…) as common words. A page for a non-technical reader sets `<meta name="vocab-reader" content="general">`, or run the checker with `--reader general`.
  - The guidance in HOUSE-STYLE.md, PARTS.md and the html-plan and html-explain skills: define only real jargon, always spell out an acronym the first time, never define basic engineering words. `--verbose` lists acronyms nothing spells out.
  - **Fix:** inline `<code>` after "is" or "are" ("the default is `30`") no longer counts as passive voice.
  - A hover term's card is scored as its own sentence and glosses nothing, so a long definition can't lift the score.
- b8508c2: Drawings are now hand-written SVG only, with far more room to explain. Rough.js and the sketch look are gone (old pages keep working, since each one carries its own copy). New in the kit, all offline:
  
  - **Isometric 3D** (`svg.iso`): blocks, cylinders, stacked layers and routes written in floor units; the page draws the faces.
  - **Moving data** (`data-flow`): lit packets run along an edge while the drawing is on screen.
  - **Scenes** (`.scene`): Play, Back and Next through a system at work; a numbered list without the script and in print.
  - **Linked words** (`data-hl`): a word and a shape light up together.
  - **Expand** on every drawing (full window, zoom and pan), **wide** drawings (`data-span="wide"`) that use a big screen, and tap-to-expand on a phone.
  - **Five diagram hues** (teal, violet, ochre, rose, slate) plus a glow color, tuned for light and dark.
  - **Removed settings:** `drawings.own_pages`, `customer_pages` and `methods` are gone with the sketch look, along with the gear's drawing-style switch. A copy of `settings.md` that still sets them is ignored for those keys; nothing else changes.
  - HOUSE-STYLE.md now starts drawings with "reference or intuition?" and a toolbox; `house-style.html` shows every new kind live.

## 1.0.3

### Patch Changes

- 768a07c: New `data-width="full"` on `<html>`: running text, callouts and figures share one edge, for pages that are mostly drawings. Without it, text and callouts stop at `--measure` (61ch) while figures fill `main`, so every drawing overhangs the paragraph above it. Prose-led pages are unchanged — 61ch stays the default, because the wider column runs about 90 characters a line.
  
  `.lede` had its measure hard-coded at 60ch, so a page that widened `--measure` got everything except its opening line. It now reads a new `--measure-lede` token, which keeps the same default and moves with the rest.
- 25886c7: Rounded boxes in sketch drawings no longer get loops and doubled lines on their corners. They now draw with one stroke, with the corners pinned, so pill-shaped labels and rounded cards look clean. Square boxes, lines and arrows keep the hand-drawn double stroke.

## 1.0.2

### Patch Changes

- 8cc5c0b: Fixes from a first real install of the plugin:
  
  - **Snell Mono** is now the Regular weight. The packed copy was the ExtraLight cut labeled as Regular, so code and labels looked faint.
  - **New `kit/page.html`**, a plain starter for any page that isn't a plan or an explainer. html-house-style now points to it.
  - **Every placeholder is named.** html-plan and html-explain list the `<title>` and top-bar tag placeholders, and both check with `grep '{{'` before handing over.
  - **Fairer word check.** `vocab-check.mjs` counts a term as explained only where the page defines it in place (`<dfn>`, `<abbr>` or `.term`), plurals included. Glossary entries alone no longer raise the score. Technical pages pass by defining their few core terms in place.
  - **Removed pointers to things that don't exist yet:** `/anatomy` and the `/setup-snell-skills` wizard.
  - **Clearer git step:** the git check before writing `plans/` or `explain/` uses the page's own path, so it works before the folder exists.

## 1.0.1

### Patch Changes

- a516381: The kit's packed fonts are now named Snell Serif, Snell Sans and Snell Mono. They are the same Adobe Source Serif 4, Source Sans 3 and Source Code Pro letters, renamed because the fonts' license reserves the name "Source" for unmodified copies. Pages look the same. If you wrote your own CSS that names `"Source Serif 4"`, `"Source Sans 3"` or `"Source Code Pro"`, switch it to the new names.

## 1.0.0

### Major Changes

- 3efcab2: First release as snell-skills. Install with `npx skills add mckayqsnell/snell-skills`, or as a Claude Code plugin from the snell-skills marketplace.
  
  It ships four skills:
  
  - **html-plan**: plans a coding job as one page. It sizes the job (below S to L), asks a few questions, then you pick the decisions and paste one answer back.
  - **html-explain**: explains a topic as one page that teaches it, for you or for someone else (`for:"…"`), and can save a PDF (`keep`).
  - **html-house-style**: the shared look for any other page: colors, fonts, page parts, sketch drawings, a drawing viewer and a reply box.
  - **to-markdown**: converts PDFs, Office files, images, audio and more into Markdown.
  
  The learning-doc skill and its /learning-pdf command are removed. html-explain covers what they did.
