<!-- Synced from shared/media/os/linux.md by pnpm run shared: edit it there. -->
# Linux

Also WSL and containers. `check-setup.mjs` sent you here. Fix what it marked `MISSING` (ask first: `../tools/install.md`), run it again until it prints `ready: yes`, then go back to the step that sent you.

A fix line that starts with `sudo` needs root. If `sudo -n true` works, run it; if sudo asks for a password, give the user the line to run. Already root (common in a container): the check leaves `sudo` off. No `sudo` and not root: ask the user to run the line as root.

| Missing | Install |
|---|---|
| ffmpeg | The fix line from `check-setup.mjs` (for example `sudo apt-get install -y ffmpeg`). It needs the `libx264` encoder: Fedora's own `ffmpeg-free` lacks it, so enable RPM Fusion and swap in its `ffmpeg`. |
| playwright | `npm install -g @playwright/cli@latest`. If npm's global folder needs root, use the app's own Playwright, or `npm config set prefix ~/.npm-global` and add `~/.npm-global/bin` to PATH. |
| browser, not installed | `playwright-cli install-browser chromium`, as the user, not with sudo: the browser goes in the user's own cache. |
| browser, missing libraries | The fix line from `check-setup.mjs`: Playwright's own `install-deps` as root, for the system libraries only (it uses apt: Ubuntu and Debian). On another distro, install the library it names with that distro's package manager. |
| hyperframes-browser (ARM, HyperFrames only) | Google has no Chrome for Linux on ARM, so HyperFrames can't fetch one. It doesn't block `ready: yes`. For HyperFrames, use Playwright's Chromium: put the `export HYPERFRAMES_BROWSER_PATH=…` line from `check-setup.mjs` in the same command as each `npx hyperframes` call (each command starts a fresh shell). |

## Good to know

- Google Chrome exists only for x86-64 Linux. On ARM (a Raspberry Pi, a Graviton server, Docker on an Apple Silicon Mac) the scripts use Playwright's Chromium, and frames come out the same.
- Nothing needs a screen: recording, sheets and renders all run headless, so a server or a container works.
- Alpine and other musl distros can't run Playwright's browsers. Use a Debian or Ubuntu image.
- **Docker:** Playwright starts Chromium with `--disable-dev-shm-usage`, so the small default `/dev/shm` is fine; as root it runs without its sandbox. The output lands in the container: tell the user where, or work in a mounted folder.
- **WSL:** Node, ffmpeg and Playwright must be installed inside WSL: the Windows ones don't count. Keep the workspace on the Linux side (`~/…`), not under `/mnt/c` (slow). Show results with `explorer.exe .` from their folder. An app running on Windows is reachable from WSL at `localhost` only with mirrored networking (`networkingMode=mirrored` in `%UserProfile%\.wslconfig`); otherwise run the app inside WSL too.
- Show the user a result with `xdg-open <file>` on a desktop, or give the path.
