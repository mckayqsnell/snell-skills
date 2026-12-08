<!-- Synced from shared/media/os/linux.md by pnpm run shared: edit it there. -->
# Linux

Also WSL and containers. `check-setup.mjs` sent you here. Fix what it marked `MISSING` (ask first: `../tools/install.md`; the lines are in `../tools/tools.md`), run it again until it prints `ready: yes`, then go back to the step that sent you.

A fix line that starts with `sudo` needs root. If `sudo -n true` works, run it; if sudo asks for a password, give the user the line to run (`../tools/install.md` "Run a line yourself"). Never type a password for them. Already root (common in a container): the check leaves `sudo` off. No `sudo` and not root: ask the user to run the line as root.

| Missing | Install |
|---|---|
| node | The distro's `nodejs` package if it is 22.19 or newer, else nvm. |
| ffmpeg | The fix line from `check-setup.mjs` (for example `sudo apt-get install -y ffmpeg`). It needs the `libx264` encoder: Fedora's own `ffmpeg-free` lacks it, so enable RPM Fusion and swap in its `ffmpeg`. |
| hyperframes, speech model | `../tools/transcribe.md`. |

## Good to know

- Nothing needs a screen: everything runs headless, so a server or a container works.
- **Docker:** the output lands in the container: tell the user where, or work in a mounted folder.
- **WSL:** Node and ffmpeg must be installed inside WSL: the Windows ones don't count. Keep the work on the Linux side (`~/…`), not under `/mnt/c` (slow). Show results with `explorer.exe .` from their folder.
- Show the user a result with `xdg-open "<file>"` on a desktop, only when they are at this computer and asked or agreed. Otherwise give the path.
