# settings.md (house style 1 defaults)

The defaults every html-* skill reads. To change one, copy this file to your project or user folder and edit the copy. A copy in the project wins over your user copy, and your user copy wins over this file.

```yaml
version: 1

look:
  colors: burnt-sienna
  fonts: source                 # Adobe Source fonts, packed in as Snell Serif + Snell Sans + Snell Mono
  density: default              # 17 px, line height 1.6, 61 ch; the reader can change it in the gear
  motion: highlight             # 180 ms fades, one pulse on the next decision, smooth jumps; still under reduced motion

drawings:
  method: svg                   # hand-written SVG only; Rough.js, Mermaid and three.js are not used
  default_3d: isometric         # svg.iso: blocks, cylinders and routes in floor units
  motion: ambient               # packets run while on screen; scenes wait for Play; still for reduced motion and print
  hues: 3                       # at most 3 hues in one drawing: teal, violet, ochre, rose, slate (plus accent, go, warn)
  wide: 1000                    # data-span="wide" drawings can be up to 1000 wide; the page reaches up to 1400 px
  viewer: map                   # zoom, pan, fullscreen, mini overview, for drawings wider than 1000
  expand: every-drawing         # every drawing gets an Expand button; on a phone, wide ones show whole with "Tap to expand"

page_parts:
  decision_card: why-fold
  note: icon
  table: cards-on-phone         # under 600 px
  contents: rail                # on desktop; sticky top bar under 900 px
  response: side-panel          # open by default, folds down to just Copy
  style_panel: gear

vocab:
  standard: plain-language      # plainlanguage.gov style. Other option: ste-lite
  level: 80                     # a floor, checked with vocab-check.mjs; never a target
  reader: engineer              # everyday software words (app, ticket, deploy) count as common; define only real jargon.
                                #      general: for a non-technical reader (for:"…"); put <meta name="vocab-reader" content="general"> in that page

plans:
  sizes: [below-s, s, m, l]     # below S: no page, a ready-to-paste prompt
  s_or_m: one-session           # S if one session builds it, even with 2-3 choices
  where: plans/                 # in the project; check it is ignored or meant to be committed

explain:                        # html-explain
  reader: me                    # for:"…" on a run writes for someone else
  where: explain/               # in the current folder; keep saves to keep_dir instead
  keep_dir: ${MY_SKILLS_KNOWLEDGE_DIR}   # set the variable in your shell profile; never a hard-coded path
  layers: core-ideas            # ELI5 layers on the 1-3 core ideas, not every section

models:
  lead: latest Opus, medium
  builder: latest Sonnet, medium
  max_subagents: 3
```
