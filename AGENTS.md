# AGENTS.md

Notes for agents and people working on this repo. Installs only load the
`skills/` folders, so this file never reaches people who use the skills.
[CONTRIBUTING.md](CONTRIBUTING.md) has the long version of everything here.

## Layout

- `skills/<group>/<skill>/SKILL.md`: one folder per skill. Groups are `dev`,
  `html`, `media` and `tools`. The `name:` in the frontmatter matches the folder.
- `kit-src/`: the source of the html kit. Each html skill ships a built copy
  in its `kit/` folder.
- `shared/<group>/`: tool notes, OS notes and media scripts that more than one
  skill uses. `shared/sync.config.json` says which skills get which group.
- `.claude-plugin/`: `plugin.json` and `marketplace.json` for the plugin installs.
- `scripts/`: the checks and the sync scripts. `docs/how-it-works.md` explains
  installs, releases and CI.

## Rules

- Edit the source, then sync: `kit-src/` then `pnpm run kit`; `shared/` then
  `pnpm run shared`. Never edit a skill's `kit/` folder or a file that starts
  with a `Synced from shared/...` line. Commit the source and the copies together.
- Run `bash scripts/check.sh` before every push. CI runs the same steps.
- A change people would notice under `skills/` needs a changeset
  (`pnpm changeset`). See CONTRIBUTING.md for major, minor or patch.
- End commit messages with the `Co-Authored-By:` trailer for the agent that
  wrote the change.
- Browsers run headless through `playwright-cli` only: never a Playwright MCP,
  never `--headed`.
- Tool notes live in `tools/`, one Markdown file per tool. They don't pin
  versions: they say how to check the installed version (`--help`) and update.

## When you add, rename or remove a skill, or change what one does

- [ ] `README.md`: the skill's one-sentence summary in the skills list, plus
      any install or requirements lines it affects.
- [ ] The descriptions in `.claude-plugin/plugin.json` and
      `.claude-plugin/marketplace.json`.
- [ ] `shared/sync.config.json`, if the skill uses shared files.
- [ ] A new group: add it to the `"skills"` list in `plugin.json`.
- [ ] `docs/how-it-works.md`, where it applies.
- [ ] This file, if a rule changed.
- [ ] A changeset.

`bash scripts/check.sh --only skill-docs` fails while a skill folder is
missing from README.md or the plugin descriptions.
