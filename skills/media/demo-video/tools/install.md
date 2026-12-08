<!-- Synced from shared/common/tools/install.md by pnpm run shared: edit it there. -->
# Installing and updating tools

The rules for every tool, model or download a skill installs. Each tool's own file in this folder has its install line. Many users are not technical: use plain words.

## Ask first, with the facts

Install only what this run needs. Before each one, tell the user in plain words:

1. **What** it is and **why** this job needs it.
2. **Who** makes it, with the link.
3. **The license**, and whether it allows business use.
4. **How big** the download is, and why it is safe (a widely used project, an official store).
5. **The exact command** you will run, in full. If it has `--accept-...` flags, say they agree to the package's terms.

Then wait for a clear yes. No answer, or "not sure", means no: say what the job can do without it. One message can ask about several tools at once.

- **A yes given early is not the ask.** "Install whatever you need" means ask quickly, not skip it. The ask goes in a chat message before its command; a file or the final summary does not count.
- **The ask ends your turn.** Send it and stop. The yes can only come in the user's next message, so run nothing it names in the same turn.
- **Never claim an ask you did not give.** Write "as noted above" only when that note is in the chat above. If something was installed without one, say so plainly.
- **A skill with an `install.mjs` script** (the video skills) has the notes ready: `check-setup.mjs` prints a `note:` for each missing tool, and `install.mjs <tool>` prints the same note for this OS. Paste it as it is. After the yes, run `install.mjs <tool> --agreed`: it is the one install path there. It runs the command the note named (never a shell line), logs it, and refuses (exit 5) until its own note was printed first. Exit 4 means the user runs the line, or it is a manual step.
- **Every download is an install:** models, `npx` packages, voices, sound packs. A script that would download prints what is missing and its size, then stops (exit code 3). After a yes, run it again with `--yes-download`.
- **Never download with `curl`, `wget` or `Invoke-WebRequest`,** and never by hand. Every download goes through the tool's own installer or a skill script.

## A tool that is already here

- **If the check says `ok`, use the tool as it is.** Never ask about it, and never install it again.
- If a newer version is out (`check-setup.mjs` prints an `update` line), offer it once, with the plan. If yes, run the update the line names. If no, or no answer, use the one here. Never hold up the job for an update.

## Always the newest version

- Look up the current release before you install (`npm view <pkg> version`, `winget show <id>`, `brew info <name>`, the project's releases page). Never a version from memory.
- Look it up **once per job**, then use that exact version until the job ends: a release mid-job must not change the tool under a long run.
- **New features.** Before you lean on a tool, skim its current docs or release notes (context7, or the project's changelog) for anything newer that does the job better, and for renamed or removed commands. A new major version always gets that look. A version named in a skill is a minimum, never a pin.

## Node first

The skills' scripts are Node scripts, and Claude Code doesn't need Node, so some machines have none. If `node --version` fails, look first: on Windows it often sits off PATH (the skill's Windows notes, where it has them, list the folders). Still missing: Windows `winget install -e --id OpenJS.NodeJS.LTS --source winget --accept-source-agreements --accept-package-agreements --disable-interactivity` (it installs for every user, so Windows shows an admin prompt: the user runs it, "Run a line yourself" below; with no admin rights, IT has to install it or allow it in Company Portal), Mac `brew install node`, Linux the distro's `nodejs` package or nvm.

## When an install gets stuck

- **Needs a password or admin** (`sudo`, a Windows admin prompt): give the user the exact line to run themselves ("Run a line yourself" below), and wait. Never type a password for them.
- **PATH:** on Windows a new tool is not seen by an open terminal. The video skills' scripts find it anyway (`tool-path.mjs`). For anything else, open a new terminal, or restart Claude Code (the conversation is kept).
- **Blocked or failed?** Stop and tell the user what happened. Never try it another way, such as `curl` by its full path or a script you write.
- **Behind a company network,** a download that fails with a certificate or timeout error needs the company's proxy settings: ask the user to get them from IT. Never turn off certificate checks.
- **A script breaks after an update** (a renamed option, a dropped call): read the error, check the tool's docs for the version installed, and fix the copy the run uses (never the skill's own files). Note the change for the user.

## Run a line yourself

When the user must run a line, give these steps once:

- **Windows:** press the Start key, type `PowerShell`, and open it. Paste the line (right-click pastes) and press Enter.
- **Mac:** press Cmd+Space, type `Terminal`, and open it. Paste the line and press Enter.
- **In Claude Code** they can also type `! <line>` in the chat.
