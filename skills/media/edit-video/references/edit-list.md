# The edit list: edit/edl.json

SKILL.md step 6 sends you here. The edit list names the pieces to keep, in the order they play. `editlist.mjs` shows it to the user and `render.mjs` renders exactly what she approved.

## Format

```json
{
  "title": "Customer onboarding training",
  "output": { "name": "onboarding-training" },
  "cards": { "title": "Customer onboarding", "subtitle": "Training for new staff", "end": "Questions? Ask the support team", "seconds": 4 },
  "subtitles": "srt",
  "clips": "chapters",
  "keep": [
    { "src": "s1", "from": "0:42.5", "to": "6:10", "chapter": "Welcome", "why": "who this is for and what they will learn" },
    { "src": "s1", "from": "9:31", "to": "24:02.8", "chapter": "Logging in", "why": "the sign-in steps, start to finish" },
    { "src": "s2", "from": "1:02:15", "to": "1:10:40", "why": "the question about passwords, answered" }
  ],
  "cuts": [
    { "src": "s1", "from": "6:10", "to": "9:31", "why": "fixing the projector" }
  ]
}
```

- **`src`** is the file's id from `manifest.json` and the transcript (`s1`, `s2`, …). **`from`** and **`to`** are times in that file, written as the transcript writes them (`1:02:03.5`, `12:04`, or seconds).
- **`why`**: one short line she will read. Say what the piece gives the viewer, not what it is ("the sign-in steps", not "segment 2").
- **`chapter`** starts a chapter at that piece. The first chapter always starts at 0:00 in the video.
- **`cuts`** (optional): reasons for what is left out. Every stretch no piece keeps is listed as cut anyway; a reason here makes the list readable.
- **`subtitles`**: `"none"`, `"srt"` (a `.srt` file beside the video) or `"burn"` (drawn into the picture, plus the `.srt`).
- **`clips`**: `"none"`, `"chapters"` (one clip per chapter; the first also takes any pieces before it, as its chapter does in the video) or a list: `[{ "title": "Resetting a password", "pieces": "7-9" }]` (piece numbers as `plan.md` shows them).
- **`cards`** (optional): `title` and `subtitle` open the video, `end` (and `endSubtitle`) close it; `seconds` each (default 4). Made with ffmpeg's text; a picture or video file instead: `"titleFile": "cards/title.mp4"`, `"endFile"` ([`render.md`](render.md) "Cards").
- **`output`** (optional): `name` for the files; `width` and `height` (by default the footage's shape, made no taller than 1080) and `fps` (default the footage's, at most 60). Set `output.fps` to the frame rate she picked from the suggestion ([`timing.md`](timing.md)). Leave the size out unless she asks.
- **Edges:** an edge within 0.5 s of speech moves to a quiet spot at the edge of that word, so no word is cut. An edge farther from speech (a silent screen demo, a pause she wants kept) stays where you wrote it, moved at most 0.25 s to the quietest spot. An edge that cuts nothing (the file's start or end, or a join where the next piece goes on from the same time, as in a chapters-only job) stays exactly as written. A piece can say **`"exact": true`**: its edges stay exactly as written (after you checked the sound there by hand).

## What to keep and what to cut

Training footage is long because real sessions are: set-up, waiting, side talk and the same point made twice. The viewer wants the teaching, in order.

- **Keep whole sentences.** Start a piece at the start of a sentence and end it after one ends. A cut inside a phrase is what viewers hear. `editlist.mjs check` flags it.
- **Keep every step of a procedure** she demonstrates, and the sentence that says what each thing is. A shorter video that skips a step fails its job.
- **Cut:** the minutes before the start (mic checks, "can everyone hear me"), breaks, waiting for something to load (keep a second or two of it), tech trouble, side talk, a point made a second time, a redo and the attempt it replaces ("let me start over"), and the goodbye chatter.
- **Questions from the room** stay when the answer teaches something new; cut them when it repeats.
- **Order follows the story.** Pieces may come from any file in any order, as long as nothing refers back to something not yet shown. Several sessions on the same topic: keep the clearest take.
- **Long pauses** inside a piece stay unless they are over about 3 s: then split the piece around them.
- Tie the length to her answer in step 1. Say the final length in the list; if it is far from what she asked for, say what you would add or drop.

## Chapters and clips

- 3 or more chapters, each 10 s or longer, or YouTube shows none. Short, plain names: "Logging in", not "Section 2: Authentication workflow".
- A chapter starts where the topic starts, at a sentence start: put `chapter` on that piece.
- Clips from chapters work best when each chapter makes sense on its own. If one leans on the one before ("as we just saw"), tell her, or start that clip one piece earlier with a clip list.

## Flags from `editlist.mjs check`

- **starts / ends inside a phrase**: move the edge to the sentence start or end in the transcript.
- **lands in sound**: the word times drifted (0.3–0.8 s is common). Look at the levels around the edge (`../tools/ffmpeg.md` "Levels"), pick the quiet spot by hand, and set `"exact": true` on that piece.
- **pieces both keep**: two pieces overlap in the same file: almost always a slip.
- **no title card**: see [`render.md`](render.md) "Cards".

## Showing it to her

`plan.md` is the list she approves. For hours of footage it is long: lead with the chapters, their lengths and the total, then offer the detail. Ask plain questions ("Keep the Q&A about passwords?"), not about times. When she changes something, change `edl.json`, run `editlist.mjs list` again and show what changed. After her yes, run `editlist.mjs approve`.
