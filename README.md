<p>
  <a href="https://github.com/mckayqsnell/snell-skills">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="assets/banner-dark.svg">
      <source media="(prefers-color-scheme: light)" srcset="assets/banner-light.svg">
      <img alt="Snell Skills" src="assets/banner-light.svg" width="600">
    </picture>
  </a>
</p>

# Snell Skills

<!-- Static badge until skills.sh counts installs. Then switch back to the live one:
[![skills.sh](https://skills.sh/b/mckayqsnell/snell-skills)](https://skills.sh/mckayqsnell/snell-skills) -->
[![skills.sh](https://img.shields.io/badge/skills.sh-snell--skills-0a0a0a?labelColor=000000&logo=data:image/svg%2Bxml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9Ii01IC01IDM0IDM0Ij48cGF0aCBmaWxsPSJ3aGl0ZSIgZD0iTTI0IDIyLjUyNUgwTDEyIDEuNDc1bDEyIDIxLjA1eiIvPjwvc3ZnPg%3D%3D)](https://skills.sh/mckayqsnell/snell-skills)

My agent skills for turning plans and hard ideas into pages I actually want to read.

Agents write walls of Markdown. I skim them, miss the one decision that mattered, and find out later. These skills make the agent draw it out instead: one page with a picture, the choices laid out, and a box that turns my picks into one reply I paste back.

Every page is one offline HTML file. It has the same look every time, works on a phone, and prints to a PDF that matches it.

## Installation (30-second setup)

### 1. Get the skills

**Recommended: `npx skills`.** It works with Claude Code, Codex, Copilot, Gemini CLI, Cursor, OpenCode, Windsurf, Amp and more:

```bash
npx skills@latest add mckayqsnell/snell-skills
```

The [skills CLI](https://github.com/vercel-labs/skills) asks which skills and which agents you want, then copies them into each agent's skills folder. Add `-g` to install for your user instead of this project, or `-a <agent>` to skip the question. To update, run `npx skills@latest update`; re-run `add` to pick up new skills. Each html skill carries its own copy of the kit, so you can install just one.

**Or install it as a plugin** for your agent. A plugin can update itself, and its skills get a name prefix (`/snell-skills:html-plan`). Pick one way per agent: installing both gives you every skill twice.

<details>
<summary><strong>Claude Code</strong></summary>

```bash
claude plugin marketplace add mckayqsnell/snell-skills
```

```bash
claude plugin install snell-skills@snell-skills
```

Or, inside a session: `/plugin marketplace add mckayqsnell/snell-skills`, then `/plugin install snell-skills@snell-skills`.

To get updates without asking, open `/plugin`, go to **Marketplaces**, pick `snell-skills` and choose **Enable auto-update** (it is off by default for marketplaces other than Anthropic's). Without it, run `claude plugin update snell-skills@snell-skills`.

Plugin skills get a name prefix: `/snell-skills:html-plan`.

</details>

<details>
<summary><strong>Codex</strong></summary>

```bash
codex plugin marketplace add mckayqsnell/snell-skills
```

```bash
codex plugin add snell-skills@snell-skills
```

</details>

<details>
<summary><strong>GitHub Copilot</strong> (CLI)</summary>

```bash
copilot plugin marketplace add mckayqsnell/snell-skills
```

```bash
copilot plugin install snell-skills@snell-skills
```

</details>

<details>
<summary><strong>Gemini CLI</strong> (manual updates)</summary>

```bash
gemini skills install https://github.com/mckayqsnell/snell-skills.git --path skills/html
```

```bash
gemini skills install https://github.com/mckayqsnell/snell-skills.git --path skills/tools
```

```bash
gemini skills install https://github.com/mckayqsnell/snell-skills.git --path skills/dev
```

```bash
gemini skills install https://github.com/mckayqsnell/snell-skills.git --path skills/media
```

Re-run these commands to update.

</details>

### 2. Try one

In your agent:

- `/html-plan add dark mode to the settings page`: it sizes the job, asks a few questions, then writes the plan page.
- `/e2e-test` after you build something: it tests the change in the running app and tells you what broke.
- `/html-explain how Redis caching works`: a page that teaches it. Add `for:"my dad"` to write it for someone else, or `keep` to save it with a PDF.

To use `keep`, set `MY_SKILLS_KNOWLEDGE_DIR` in your shell profile to the folder where kept pages should go.

**Browsers.** e2e-test, demo-video and the page checks drive a browser with [`playwright-cli`](https://playwright.dev/agent-cli/introduction) (`npm install -g @playwright/cli`). It always runs headless, so no window pops up or takes your mouse. The skills don't use the Playwright MCP.

To test an app signed in as you, install the [Playwright Extension](https://chromewebstore.google.com/detail/playwright-mcp-bridge/mmlmfjhmonkocbjadbfplnigmagldckm) in Chrome. Then copy the token it shows and save it (macOS):

```bash
mkdir -p ~/.config/playwright && (umask 077; pbpaste > ~/.config/playwright/extension-token)
```

Or export it as `PLAYWRIGHT_MCP_EXTENSION_TOKEN`. With neither, Chrome asks you to click Allow each time. The skill tells you first, attaches to your Chrome for a moment, saves only that app's cookies and localStorage, and then tests headless.

demo-video reads two optional settings for its voiceover. `ELEVENLABS_API_KEY` turns on ElevenLabs; set it in your shell, or put the line `ELEVENLABS_API_KEY=...` in `~/.config/snell-skills/local.env` (outside the plugin, so updates never wipe it). `DEMO_VOICE_PYTHON` points at an mlx-audio Python you already have. Without them the skill uses the free local voices, and it says how to set either up when you ask for it.

## The skills

| Skill | What it does |
| :- | :- |
| [html-plan](skills/html/html-plan/SKILL.md) | Plans a coding job as one page. Sizes the job first (below S, S, M, L), so a tiny job gets a ready-to-paste prompt and a big one gets phases, a build split and risks. You pick the decisions and paste one answer back. |
| [html-explain](skills/html/html-explain/SKILL.md) | Explains a topic as one page that teaches it, in the way that suits that topic best. Draws the mechanism (3D, moving data, a scene with Play) and ends with a recap and the questions a sharp reader would ask. |
| [html-house-style](skills/html/html-house-style/SKILL.md) | The shared look, for any other page you want to read: colors, fonts, page parts, SVG drawings (flat, isometric 3D and moving), a drawing viewer and a reply box. |
| [e2e-test](skills/dev/e2e-test/SKILL.md) | Tests what you just built in the real app, headless. Works out what changed from the git diff, the plan and the chat, pushes on it (edges, errors, light and dark, phone), follows each click to the network and the server, then smoke-tests the core flows. Reports pass/fail in chat, plus a page with screenshots for a big run. |
| [to-markdown](skills/tools/to-markdown/SKILL.md) | Converts PDFs, Office files, images, audio and more into Markdown. |
| [demo-video](skills/media/demo-video/SKILL.md) | Makes a polished demo video of your app, hands-free: it finds the features, records clean takes in a headless browser, and edits them with a smooth cursor, zooms, captions and cards (HyperFrames), then has two critics review the cut. Optional voiceover from a local voice model (or ElevenLabs, or a copy of your own voice) and uisfx sound packs. Or give it your own recording (`/demo-video ~/Videos/my-demo`): it cuts it down from the transcript, with zooms, chapter labels and a face bubble, after you approve a cut plan. `/demo-video 2 minutes`. Needs ffmpeg and Playwright. |

## What a page has

- **One file, offline.** Fonts and scripts are packed in. No CDNs, nothing to install to read it.
- **Light and dark, phone and desktop.** A gear switches theme and text size.
- **Drawings that move and stand up.** Agents write plain SVG, picked for the job: boxes and arrows to point at, isometric 3D, lit packets that show traffic, and scenes you press Play on. Every drawing opens full window with zoom and pan, and wide ones use a big screen.
- **One reply to paste back.** Decisions sit next to a panel that builds your answer as you pick, and quotes your notes so the agent reads them as feedback, not orders.
- **Plain words.** A built-in checker scores the writing; the skills aim for level 80 or better.

## Repo layout

```text
.claude-plugin/      plugin.json and marketplace.json
skills/<group>/<name>/SKILL.md   one folder per skill
skills/html/*/kit/   built copies of the house-style kit (never edit by hand)
kit-src/             the kit's sources: the only place to edit it
shared/              tool notes, OS setup and scripts several skills copy (edit here)
scripts/             version sync, kit and shared syncs, and the check suite
assets/              the banner
.changeset/          pending release notes
```

## Working on it

See [CONTRIBUTING.md](CONTRIBUTING.md) for how to make a change, rebuild the kit and pick a version bump, and [docs/how-it-works.md](docs/how-it-works.md) for how installs, releases, the kit and shared syncs and the CI safety settings work.

## License

[MIT](LICENSE) © McKay Snell. The kit packs in Latin subsets of Adobe's Source Serif 4, Source Sans 3 and Source Code Pro, renamed Snell Serif, Snell Sans and Snell Mono as their license requires (SIL Open Font License, see `kit/FONTS-LICENSE.txt`). The banner lettering is traced from [Parisienne](https://github.com/google/fonts/tree/main/ofl/parisienne) by Astigmatic (SIL Open Font License).
