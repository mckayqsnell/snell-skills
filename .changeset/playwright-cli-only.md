---
"snell-skills": patch
---

**e2e-test, demo-video, html-plan, html-explain, html-house-style:** browsers run through `playwright-cli` only, headless, so no Chrome window pops up and takes your focus.

- The skills no longer use the Playwright MCP (`browser_*` tools). They name it only to say not to use it unless you ask.
- Testing an app as you: the skill borrows your sign-in from your own Chrome once, through the Playwright Extension, then tests headless. It saves only that app's cookies and localStorage, never every cookie in your Chrome. It reads the token from `PLAYWRIGHT_MCP_EXTENSION_TOKEN`, or from a file you name.
