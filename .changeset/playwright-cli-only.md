---
"snell-skills": patch
---

**e2e-test, demo-video, html-plan, html-explain, html-house-style:** browsers run through `playwright-cli` only, and always headless, so no Chrome window pops up and takes your focus.

- The Playwright MCP is gone from the skills. A short side note covers agents with no terminal: use the app's own browser (Claude Code desktop's Browser pane, Codex desktop's in-app browser).
- Every skill now says headless outright: no `--headed`, `--ui`, plain `--debug`, or trace and report viewers, unless you ask to watch.
- Testing an app as you: the skill attaches to your Chrome once through the Playwright Extension, saves only that app's cookies and localStorage, then tests headless. It reads the token from `PLAYWRIGHT_MCP_EXTENSION_TOKEN`, or from `~/.config/playwright/extension-token` (or the file in `PLAYWRIGHT_EXTENSION_TOKEN_FILE`). The README shows how to save it.
