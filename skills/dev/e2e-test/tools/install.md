<!-- Synced from shared/common/tools/install.md by pnpm run shared: edit it there. -->
# Installing and updating tools

The rules for every tool a skill installs. Each tool's own file (for example `playwright-cli.md`) has its install line.

- **Ask first, once.** Say in one plain line what each tool is for and roughly how big it is, then ask once for all of them. Many users are not technical. Install only what this run needs.
- **Latest version.** Look up the current release before you install (`npm view <pkg> version`, `winget show <id>`, `brew info <name>`, the project's releases page) and install that, never a version from memory. A tool that is already there but behind: offer to update it.
- **New features.** Before you lean on a tool, skim its current docs or release notes (context7, or the project's changelog) for anything newer that does the job better, and for renamed or removed commands. A new major version always gets that look. A version named in a skill is a minimum, never a pin.
- **Node first.** The skills' scripts are Node scripts, and Claude Code doesn't need Node, so some machines have none. If `node --version` fails: Windows `winget install -e --id OpenJS.NodeJS.LTS --source winget --accept-source-agreements --accept-package-agreements --disable-interactivity` (it installs for every user, so Windows shows an admin prompt: tell the user first; with no admin rights, IT has to install it or allow it in Company Portal; until the shell restarts, run it by its full path, `"/c/Program Files/nodejs/node.exe"` in Git Bash or `& "C:\Program Files\nodejs\node.exe"` in PowerShell), Mac `brew install node`, Linux the distro's `nodejs` package or nvm.
- **Behind a company network,** a download that fails with a certificate or timeout error needs the company's proxy settings: ask the user to get them from IT. Never turn off certificate checks.
- **A command that needs a password** (`sudo`, an admin prompt): give the user the exact line to run themselves (in Claude Code they can type `! <command>`), and wait.
- **A script breaks after an update** (a renamed option, a dropped call): read the error, check the tool's docs for the version installed, and fix the copy the run uses (never the skill's own files). Note the change for the user.
