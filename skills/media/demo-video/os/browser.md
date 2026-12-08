# Playwright and the browser

`check-setup.mjs` sent you here, after your OS file, because a take drives a browser. Fix what it marked `MISSING` (ask first: `../tools/install.md`) and run it again until it prints `ready: yes`.

| Missing | Install |
|---|---|
| playwright | `npm install -g @playwright/cli@latest` (no admin needed). Linux, when npm's global folder needs root: use the app's own Playwright, or `npm config set prefix ~/.npm-global` and add `~/.npm-global/bin` to PATH. |
| browser, not installed | `playwright-cli install-browser chromium`, as the user, never with sudo: the browser goes in the user's own cache. The scripts try Chrome first, then Edge (always on Windows 10 and 11), then Playwright's Chromium. |
| browser, missing libraries (Linux) | The fix line from `check-setup.mjs`: Playwright's own `install-deps` as root, for the system libraries only (it uses apt: Ubuntu and Debian). On another distro, install the library it names with that distro's package manager. |
| hyperframes-browser (Linux on ARM, Full mode only) | Google has no Chrome for Linux on ARM, so HyperFrames can't fetch one. It doesn't block `ready: yes`. For HyperFrames, use Playwright's Chromium: put the `export HYPERFRAMES_BROWSER_PATH=…` line from `check-setup.mjs` in the same command as each HyperFrames call (`hf.mjs` or a recorder script) (each command starts a fresh shell). |

## Good to know

- Browsers run headless at a forced scale, so display scaling (125%, 150%, a Retina Mac) doesn't change the frames.
- Google Chrome exists only for x86-64 Linux. On ARM (a Raspberry Pi, a Graviton server, Docker on an Apple Silicon Mac) the scripts use Playwright's Chromium, and frames come out the same.
- Alpine and other musl distros can't run Playwright's browsers. Use a Debian or Ubuntu image.
- **Docker:** Playwright starts Chromium with `--disable-dev-shm-usage`, so the small default `/dev/shm` is fine; as root it runs without its sandbox.
- **WSL:** install Playwright inside WSL too. An app running on Windows is reachable from WSL at `localhost` only with mirrored networking (`networkingMode=mirrored` in `%UserProfile%\.wslconfig`); otherwise run the app inside WSL too.
- Keep the demo workspace out of OneDrive: takes and frames there sync to the cloud.
