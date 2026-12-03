# Kokoro

Small, fast and free (Apache-2.0), on any OS, through HyperFrames' own `tts` command (`../../tools/hyperframes.md`). A little flatter than Ming. Provider `kokoro` in `voice/script.json`.

- Voices: `af_heart` (the default), `af_nova`, `af_sky`, `am_adam`, `am_michael`, `bf_emma`, `bf_isabella`, `bm_george`. `"speed"` in the script changes the pace.
- **Set up:** it needs `kokoro-onnx` and `soundfile` in the voice venv (`~/.cache/snell-skills/mlx-audio/`) or in the Python `HYPERFRAMES_PYTHON` names. `voice.mjs check` prints the commands (about 200 MB of packages, plus about 330 MB of voice model on first use; on Windows it installs `uv` first if it is missing). Ask first.
- Under 1 s a line. `make` makes 1 take a line.
- Samples: `node recorder/voice.mjs samples kokoro`.
