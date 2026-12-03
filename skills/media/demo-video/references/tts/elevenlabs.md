# ElevenLabs

The best voices overall; paid, and the only voice that leaves the machine. Provider `elevenlabs` in `voice/script.json`. Only when the user turned it on.

- **The key** comes from `ELEVENLABS_API_KEY`, else from `~/.config/snell-skills/local.env` (a line `ELEVENLABS_API_KEY=...`). That file sits outside the plugin, so updates never wipe it. Never print the key, log it, or write it into the workspace.
- **Plans:** the free plan (10k characters a month) is for personal use with credit to ElevenLabs; work videos need a paid plan. Say so when you offer it.
- `node recorder/voice.mjs samples elevenlabs` lists the account's voices for free. `samples elevenlabs <id>,<id>` reads the sample line in each (about 100 characters each).
- The default model is `eleven_v4`; set `"model"` in the script to change it, after a look at ElevenLabs' docs for its current models. Each line is sent with the lines around it (`previous_text`, `next_text`), so they flow together.
- **The user's own voice:** `voice.mjs` never sends a recording to ElevenLabs. To use their voice there, they clone it in the ElevenLabs app themselves and give you that voice id.
