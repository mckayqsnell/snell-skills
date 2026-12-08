<!-- Synced from shared/media/os/windows.md by pnpm run shared: edit it there. -->
# Windows

`check-setup.mjs` sent you here. Fix what it marked `MISSING` (ask first: `../tools/install.md`; the lines are in `../tools/tools.md`), run it again until it prints `ready: yes`, then go back to the step that sent you.

## Which shell

Claude Code on Windows runs commands in Git Bash or, when Git for Windows is not installed, in PowerShell. Many users have only PowerShell: write each command for it first.

| Job | PowerShell | Git Bash |
|---|---|---|
| Set a variable | `$env:NAME = "value"` | `export NAME=value` |
| Run a skill script | `node "<skill>\scripts\check-setup.mjs" --plan PLAN.md` | `node "<skill>/scripts/check-setup.mjs" --plan PLAN.md` |
| Open a file or folder | `Invoke-Item "<path>"` | `cmd //c start "" "<path>"` |
| Home folder | `$HOME` or `$env:USERPROFILE` | `~` |

- **Open a file or folder** only when the user is at this computer and asked or agreed; never in a run with no one watching. Otherwise give the path.
- `npm` or `npx` refused ("running scripts is disabled")? Use `npm.cmd` and `npx.cmd`. Don't change the execution policy.
- **Quote every path.** User folders often have spaces (`C:\Users\First Last`). Forward slashes work in paths given to `node`.
- **Writing a file in Windows PowerShell 5.1** (the built-in one): `>` writes UTF-16, and `Out-File` set to UTF-8 adds a BOM. JSON readers and Python choke on both. Use your file-writing tool, or `[IO.File]::WriteAllText("$PWD\<file>", $text)` (UTF-8, no BOM; give a full path, as .NET ignores `cd`). For HyperFrames output, `hf.mjs` has `--save-output <file>` (`../tools/hyperframes.md`). For another command's output: `[IO.File]::WriteAllText("$PWD\<file>", (<command> | Out-String))`. The skills' scripts read JSON with a BOM or in UTF-16 (`scripts/read-json.mjs`), but other tools don't.
- **Python on this console** prints in cp1252 and crashes on other Unicode. Set `$env:PYTHONUTF8 = "1"` first.
- Git Bash makes bash lines run as written. Offer it once if many bash steps fail (`../tools/tools.md`, then restart Claude Code).

## Installs

- **Look before you install.** A tool can be there but off PATH (often on Windows Server, or under a service account):
  - Node: `Get-ChildItem "$env:LOCALAPPDATA\nodejs", "$env:LOCALAPPDATA\Programs\nodejs", "$env:ProgramFiles\nodejs" -Filter node.exe -Recurse -Depth 1 -ErrorAction SilentlyContinue`. Found: `$env:PATH = "<its folder>;$env:PATH"` in each command. Don't install it again.
  - winget: `Test-Path "$env:LOCALAPPDATA\Microsoft\WindowsApps\winget.exe"`. There: run it by that full path.
  - The scripts look in all these folders by themselves (`scripts/tool-path.mjs`).
- **winget with `--scope user`** needs no admin (ffmpeg, uv). Node installs for every user, so Windows shows an admin prompt: the user runs that line (`../tools/install.md` "Run a line yourself"). With no admin rights, IT has to install it, or allow it in Company Portal. HyperFrames needs Node 22.19 or newer; the LTS is fine.
- **No winget** (blocked, or Windows Server)? Ask, then unzip by hand into `%LOCALAPPDATA%` (Win+R, type `%LOCALAPPDATA%`), where the scripts look:
  - ffmpeg: gyan.dev's "essentials" zip into `%LOCALAPPDATA%\ffmpeg`.
  - Node: the Windows zip from nodejs.org into `%LOCALAPPDATA%\nodejs`. No admin needed.
- **After an install,** open terminals keep the old PATH. The scripts find new tools anyway. For your own `ffmpeg` or `node` calls, refresh this shell's PATH (it adds winget's `Links` folder, where a winget ffmpeg goes): `$env:PATH = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User') + ";$env:LOCALAPPDATA\Microsoft\WinGet\Links"`. Or open a new terminal, or restart Claude Code (the conversation is kept, and `/resume` brings it back). A new Node by full path: `& "C:\Program Files\nodejs\node.exe"`.
- **winget not found?** It is often only in `%LOCALAPPDATA%\Microsoft\WindowsApps`. Run it by that path: `& "$env:LOCALAPPDATA\Microsoft\WindowsApps\winget.exe" install ...`. `install.mjs` and `check-setup.mjs` already do.
- **hyperframes, speech model:** only Parakeet works out of the box here: see `../tools/transcribe.md`.
- **Installing the skills themselves:** if `claude plugin …` is not available (the desktop app), type `/plugin` in the message box and add the marketplace there.

## OneDrive

Windows backs up Desktop, Documents and Pictures to OneDrive by default.

- Files there can be cloud-only placeholders: opening one downloads all of it, and a sync can lock a file mid-job.
- Read from there if you must, but keep work folders out: suggest a folder in the user's home, like `C:\Users\<name>\Videos`.
- `scripts/cloud.mjs` spots these folders and placeholder files.

## Good to know

- **Smart App Control** (Windows 11) or company security can block an unsigned file a tool downloads. If a step fails with "blocked" or "not trusted", tell the user in plain words, and ask IT rather than turning the protection off.
- No Chrome? The scripts use Edge, which every Windows has. HyperFrames should find Chrome or Edge by itself. If not, point it at Edge (`../tools/hyperframes.md`).
- Transcription needs Parakeet here, and Windows on ARM can't run it yet (`../tools/transcribe.md`).
