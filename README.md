<p>
  <picture>
      <source media="(prefers-color-scheme: dark)" srcset="assets/banner-dark.svg">
      <source media="(prefers-color-scheme: light)" srcset="assets/banner-light.svg">
      <img alt="Snell Skills" src="assets/banner-light.svg" width="480">
    </picture>
</p>

# Snell Skills

[![skills.sh](https://img.shields.io/badge/skills.sh-snell--skills-0a0a0a?labelColor=000000)](https://skills.sh/mckayqsnell/snell-skills)
[![MIT license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Agent skills for the jobs I kept asking Claude to do.

When I catch myself asking an agent for the same thing again and again, I write it down once as a skill and put it here. It started with plans and explainers I can actually read. Now it covers testing, demo videos and file conversion. They're free: take what helps.

## The skills

| Skill | What it does |
| :- | :- |
| **Plan and explain** | |
| [html-plan](skills/html/html-plan/SKILL.md) | Plans a coding job as one page where you pick the decisions and paste one answer back. |
| [html-explain](skills/html/html-explain/SKILL.md) | Explains a topic as one page that teaches it, with drawings that move. |
| [html-house-style](skills/html/html-house-style/SKILL.md) | Gives any other page you want to read, like a review or report, the same clean look. |
| **Build and test** | |
| [e2e-test](skills/dev/e2e-test/SKILL.md) | Tests what you just built in the real app, headless, and reports pass/fail with screenshots. |
| **Video** | |
| [demo-video](skills/media/demo-video/SKILL.md) | Makes a polished demo video of your app, hands-free, or from a recording you made. |
| edit-video *(coming soon)* | Interviews you first, then turns long footage into a trimmed video, chapters, clips and subtitles, on Windows, macOS or Linux. |
| **Tools** | |
| [to-markdown](skills/tools/to-markdown/SKILL.md) | Turns PDFs, Office files, images and audio into Markdown an agent can read. |

Every html page is one offline file with the same look: light and dark, works on a phone, prints to a matching PDF, and has a box that turns your picks and notes into one reply to paste back.

## Install (30 seconds)

**Any agent** (Claude Code, Codex, Copilot, Gemini CLI, Cursor, OpenCode, Windsurf, Amp and more):

```bash
npx skills@latest add mckayqsnell/snell-skills
```

It asks which skills and which agents you want. Add `-g` to install for your user, or `-a <agent>` to skip the question. Update with `npx skills@latest update`; re-run `add` for new skills. Each skill works on its own.

**Or as a plugin**, which can update itself. Pick one way per agent: both gives you every skill twice. Plugin skills get a prefix, like `/snell-skills:html-plan`.

<details>
<summary><strong>Claude Code</strong></summary>

```bash
claude plugin marketplace add mckayqsnell/snell-skills
claude plugin install snell-skills@snell-skills
```

Or in a session: `/plugin marketplace add mckayqsnell/snell-skills`, then `/plugin install snell-skills@snell-skills`. For updates, open `/plugin` → **Marketplaces** → `snell-skills` → **Enable auto-update** (off by default for marketplaces other than Anthropic's), or run `claude plugin update snell-skills@snell-skills`.

</details>

<details>
<summary><strong>Codex</strong></summary>

```bash
codex plugin marketplace add mckayqsnell/snell-skills
codex plugin add snell-skills@snell-skills
```

</details>

<details>
<summary><strong>GitHub Copilot</strong> (CLI)</summary>

```bash
copilot plugin marketplace add mckayqsnell/snell-skills
copilot plugin install snell-skills@snell-skills
```

</details>

<details>
<summary><strong>Gemini CLI</strong> (manual updates)</summary>

```bash
gemini skills install https://github.com/mckayqsnell/snell-skills.git --path skills/html
gemini skills install https://github.com/mckayqsnell/snell-skills.git --path skills/dev
gemini skills install https://github.com/mckayqsnell/snell-skills.git --path skills/media
gemini skills install https://github.com/mckayqsnell/snell-skills.git --path skills/tools
```

Re-run them to update.

</details>

## Use

Ask in plain words, or call a skill by name:

- `/html-plan add dark mode to the settings page`
- `/html-explain how Redis caching works` (add `for:"my dad"` to write for someone else, or `keep` to save it with a PDF)
- `/e2e-test` after you build something
- `/demo-video 2 minutes`, or `/demo-video ~/Videos/my-demo` to cut your own recording

## Requirements

- **An agent that reads skills.** Most skills are just instructions.
- **Node.js** for the skills' helper scripts.
- **[`playwright-cli`](https://playwright.dev/agent-cli/introduction)** (`npm install -g @playwright/cli`) for e2e-test, demo-video and the page checks. It always runs headless, so no window takes your mouse.
- **ffmpeg** for demo-video, and **uv** for to-markdown. The skills check for these and ask before installing anything.

<details>
<summary><strong>Optional settings</strong></summary>

- **`MY_SKILLS_KNOWLEDGE_DIR`**: where html-explain's `keep` saves pages.
- **Signed-in testing:** install the [Playwright Extension](https://chromewebstore.google.com/detail/playwright-mcp-bridge/mmlmfjhmonkocbjadbfplnigmagldckm) in Chrome and save its token (macOS):

  ```bash
  mkdir -p ~/.config/playwright && (umask 077; pbpaste > ~/.config/playwright/extension-token)
  ```

  Or export it as `PLAYWRIGHT_MCP_EXTENSION_TOKEN`. With neither, Chrome asks you to click Allow. The skill tells you first, copies only that app's cookies and localStorage, then tests headless.
- **demo-video voices:** `ELEVENLABS_API_KEY` (in your shell or `~/.config/snell-skills/local.env`) turns on ElevenLabs; `DEMO_VOICE_PYTHON` points at an mlx-audio Python you already have. Without them it uses free local voices.

</details>

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) to add a skill, change the shared kit or pick a version bump, and [docs/how-it-works.md](docs/how-it-works.md) for installs, releases and CI.

<details>
<summary><strong>Repo layout</strong></summary>

```text
skills/<group>/<name>/SKILL.md   one folder per skill
skills/html/*/kit/               built copies of the house-style kit (never edit by hand)
kit-src/                         the kit's sources: the only place to edit it
shared/                          tool notes, OS setup and scripts several skills copy (edit here)
scripts/                         version sync, kit and shared syncs, and the check suite
.claude-plugin/                  plugin.json and marketplace.json
.changeset/                      pending release notes
```

</details>

## License

[MIT](LICENSE). The html kit packs in Adobe's Source Serif 4, Source Sans 3 and Source Code Pro, renamed Snell Serif, Snell Sans and Snell Mono as their license requires (SIL Open Font License). The banner lettering is traced from [Parisienne](https://github.com/google/fonts/tree/main/ofl/parisienne) by Astigmatic (SIL Open Font License).
