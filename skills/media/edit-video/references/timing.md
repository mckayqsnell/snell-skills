<!-- Synced from shared/media/references/timing.md by pnpm run shared: edit it there. -->
# How long it takes

Rough numbers from real runs in December 2026, on **Claude Opus 5.5, medium effort**. Another model or effort can be quite different. Say "about", never promise.

## Which model

| Skill | Works well | Cheaper, same quality | Avoid |
|---|---|---|---|
| edit-video | Claude Opus 5.5, medium | Sonnet 5.5, high (about 30% less) | – |
| demo-video | Claude Opus 5.5, medium | Sonnet 5.5, high (about 38% less) | low effort: it skipped the review |

## Pick the frame rate

Run `node "<skill>/scripts/machine.mjs"` (edit-video: add `--source-fps <fps>` from preflight). Say "Based on your computer I suggest N fps", give the time at both 30 and 60 fps, and let the user pick. A 60 fps render takes about 1.4 times as long as 30 on a strong machine (a 45 s video: about 30 s versus 40 s on an Apple M4 Pro), and about 2 times on a weak one. The 60 fps file is about 1.7 times bigger.

The rule is rough: 8 or more cores and 16 GB or more is strong (60 fps); less gets 30. edit-video keeps the footage's frame rate, at most 60, and suggests 30 only for 60 fps footage on a light machine. Write the pick in the edit list as `output.fps`.

## edit-video

| Step | Laptop (Apple M4 Pro) | 2-core cloud machine |
|---|---|---|
| Transcribe 6 min (Parakeet) | about 20 s | about 160 s |
| Transcribe 1 hour | about 3.5 min | about 25 min |
| Whole job, per footage min | about 3 min | about 3 min |
| Chapters and subtitles only | about 5 min | about 2 min |

The whole job includes first-time installs. It used 2 to 6 million tokens, about $1.50 to $3 at API prices.

## demo-video

A 45 s video takes about 20 to 30 min on a laptop. On a 2-core machine, about 30 min at 30 fps and 70 min at 60 fps. Rendering is the slow step on a weak CPU: about 14 min per 60 fps render and half that at 30, and the review means 2 or 3 renders. It used 5 to 11 million tokens, about $4 to $6 at API prices.
