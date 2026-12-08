// Synced from shared/media/scripts/tools.mjs by pnpm run shared: edit it there.
// Every outside tool the skills may install: the facts for the ask (tools/install.md) and the command for each OS.
// install.mjs and check-setup.mjs read TOOLS, and pnpm run tools-table writes the table in tools/tools.md from it.
// Edit shared/media/scripts/tools.mjs, then run pnpm run tools-table and pnpm run shared.
//   import { toolId, installFor, commandText, noteFor } from './tools.mjs';
import { shellExe, findTool } from './tool-path.mjs';
import { hfLine } from './transcribe.mjs';

export const CHECKED = '2026-12-07';
export const TOOLS = {
  "node": {
    "name": "Node.js LTS",
    "nameNote": "(22.19+)",
    "short": "Runs the scripts, HyperFrames, Playwright",
    "skill": "both",
    "what": "Node.js, which runs this skill's scripts and the video tools",
    "who": "the OpenJS Foundation (nodejs.org)",
    "maker": "OpenJS Foundation, [nodejs.org](https://nodejs.org)",
    "license": "MIT",
    "licenseCell": "MIT: OK",
    "size": "about 30 MB; Windows shows an admin prompt",
    "trust": "The standard JS runtime",
    "install": {
      "windows": {
        "run": [
          "winget",
          "install",
          "-e",
          "--id",
          "OpenJS.NodeJS.LTS",
          "--source",
          "winget",
          "--accept-source-agreements",
          "--accept-package-agreements",
          "--disable-interactivity"
        ],
        "machine": true,
        "after": "admin prompt; no admin: IT"
      },
      "macos": {
        "run": [
          "brew",
          "install",
          "node"
        ]
      },
      "linux": {
        "text": "distro `nodejs` 22.19+, else nvm"
      }
    }
  },
  "ffmpeg": {
    "name": "ffmpeg",
    "short": "Cuts, joins, encodes, measures",
    "skill": "both",
    "what": "ffmpeg, the free tool nearly every video app uses to cut, join and encode video",
    "who": "the FFmpeg project (ffmpeg.org); on Windows the build is by gyan.dev, in Microsoft's winget list",
    "maker": "FFmpeg, [ffmpeg.org](https://ffmpeg.org); build by [gyan.dev](https://www.gyan.dev/ffmpeg/builds/)",
    "license": "LGPL/GPL",
    "licenseCell": "LGPL/GPL: OK to use, never bundle",
    "size": "about 100 MB",
    "trust": "Used by nearly every video app",
    "install": {
      "windows": {
        "run": [
          "winget",
          "install",
          "-e",
          "--id",
          "Gyan.FFmpeg",
          "--scope",
          "user",
          "--source",
          "winget",
          "--accept-source-agreements",
          "--accept-package-agreements",
          "--disable-interactivity"
        ],
        "after": "no admin"
      },
      "macos": {
        "run": [
          "brew",
          "install",
          "ffmpeg"
        ]
      },
      "linux": {
        "text": "`sudo apt-get install -y ffmpeg` (`check-setup.mjs` prints others)",
        "machine": true
      }
    }
  },
  "hyperframes": {
    "name": "HyperFrames",
    "short": "HTML to video; runs the transcriber and Kokoro",
    "skill": "demo-video; edit-video (transcribe)",
    "what": "the HyperFrames CLI, which turns HTML into video and runs the transcriber",
    "who": "HeyGen (github.com/heygen-com/hyperframes)",
    "maker": "HeyGen, [GitHub](https://github.com/heygen-com/hyperframes)",
    "license": "Apache-2.0",
    "licenseCell": "Apache-2.0: OK",
    "size": "about 30 MB",
    "trust": "~97k stars",
    "later": "Later steps also fetch: opencv.js (about 11 MB) the first time `check` runs, GSAP (about 70 KB), which `hf-init.mjs` saves into the project once, and its own headless Chrome (about 100 to 150 MB) if it finds no Chrome or Edge.",
    "install": {
      "windows": {
        "hf": [
          "--version"
        ],
        "cell": "CLI: `node \"<skill>/scripts/install.mjs\" hyperframes` (30 MB; the job's version, `hyperframes.md`). Later: opencv.js (11 MB) on the first `check`, its own Chrome if none. Claude plugin: `claude plugin marketplace add heygen-com/hyperframes`, `claude plugin install hyperframes@hyperframes`"
      },
      "macos": "same",
      "linux": "same"
    }
  },
  "parakeet": {
    "name": "Parakeet TDT 0.6B v3",
    "aliases": [
      "speech model"
    ],
    "short": "Speech to text with word times, on the CPU",
    "skill": "both",
    "what": "the Parakeet speech model, which writes down what is said, with word times, on this computer (nothing is uploaded)",
    "who": "NVIDIA (huggingface.co/nvidia/parakeet-tdt-0.6b-v3), run by sherpa-onnx",
    "maker": "NVIDIA, [model](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3); runtime [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx)",
    "license": "CC-BY-4.0 and Apache-2.0",
    "licenseCell": "CC-BY-4.0 (credit), Apache-2.0: OK",
    "size": "about 640 MB, one time",
    "trust": "~550k downloads/month",
    "install": {
      "windows": {
        "hf": [
          "models",
          "install",
          "parakeet"
        ],
        "cell": "`node \"<skill>/scripts/install.mjs\" parakeet` (640 MB)"
      },
      "macos": "same",
      "linux": "same"
    }
  },
  "playwright": {
    "name": "Playwright CLI",
    "short": "Drives a hidden browser to record the app",
    "skill": "demo-video",
    "what": "the Playwright CLI, which drives a hidden browser to record the app",
    "who": "Microsoft (github.com/microsoft/playwright-cli)",
    "maker": "Microsoft, [GitHub](https://github.com/microsoft/playwright-cli)",
    "license": "Apache-2.0",
    "licenseCell": "Apache-2.0: OK",
    "size": "a few MB",
    "trust": "~16k stars (Playwright ~100k)",
    "install": {
      "windows": {
        "run": [
          "npm",
          "install",
          "-g",
          "@playwright/cli@latest"
        ],
        "cell": "`npm install -g @playwright/cli@latest` (`npm.cmd` if refused); no Chrome/Edge: `playwright-cli install-browser chromium`"
      },
      "macos": "same",
      "linux": "same"
    }
  },
  "browser": {
    "name": "Chromium for Playwright",
    "table": false,
    "what": "a Chromium browser for Playwright, because no Chrome or Edge works here",
    "who": "the Chromium project, packaged by Microsoft's Playwright",
    "license": "BSD-3-Clause",
    "size": "about 150 MB",
    "trust": "Playwright's own browser build",
    "install": {
      "windows": {
        "text": "`playwright-cli install-browser chromium`"
      },
      "macos": "same",
      "linux": "same"
    }
  },
  "browser-deps": {
    "name": "Browser libraries (Linux)",
    "table": false,
    "what": "the system libraries the browser needs",
    "who": "this Linux's own packages, picked by Playwright",
    "license": "open source, from the distro",
    "size": "about 100 MB; needs your password (sudo)",
    "trust": "the distro's own packages",
    "install": {
      "linux": {
        "text": "`sudo npx playwright install-deps chromium` (`check-setup.mjs` prints the exact line)",
        "machine": true
      }
    }
  },
  "extension": {
    "name": "Playwright Extension",
    "short": "Borrows the user's sign-in from their Chrome or Edge",
    "skill": "demo-video",
    "what": "the Playwright Extension, which lets the recording use your sign-in from Chrome or Edge",
    "who": "Microsoft (playwright.dev)",
    "maker": "Microsoft, [docs](https://playwright.dev/mcp/configuration/browser-extension)",
    "license": "Apache-2.0",
    "licenseCell": "Apache-2.0: OK",
    "size": "under 1 MB",
    "trust": "Part of playwright-mcp, ~41k stars",
    "install": {
      "windows": {
        "text": "The user adds it from the Chrome Web Store (ID `mmlmfjhmonkocbjadbfplnigmagldckm`)"
      },
      "macos": "same",
      "linux": "same"
    }
  },
  "uisfx": {
    "name": "uisfx",
    "short": "Click and key sounds",
    "skill": "demo-video",
    "what": "uisfx, free click and key sounds",
    "who": "Romain Simon (github.com/romainsimon/uisfx)",
    "maker": "Romain Simon, [GitHub](https://github.com/romainsimon/uisfx)",
    "license": "CC0",
    "licenseCell": "CC0 audio: OK",
    "size": "a few MB",
    "trust": "Small; files are size and type checked",
    "install": {
      "windows": {
        "text": "`sfx-packs.mjs get <pack>` (MP3s from GitHub)"
      },
      "macos": "same",
      "linux": "same"
    }
  },
  "uv": {
    "name": "uv",
    "short": "Private Python folder for a voice model; downloads Python 3.12 (30 MB) if none",
    "skill": "demo-video (voice)",
    "what": "uv, which makes a private Python folder for the voice model (it downloads Python 3.12, about 30 MB, if there is none)",
    "who": "Astral (github.com/astral-sh/uv)",
    "maker": "Astral, [GitHub](https://github.com/astral-sh/uv)",
    "license": "MIT/Apache-2.0",
    "licenseCell": "MIT/Apache-2.0: OK",
    "size": "about 40 MB",
    "trust": "Very widely used",
    "install": {
      "windows": {
        "run": [
          "winget",
          "install",
          "-e",
          "--id",
          "astral-sh.uv",
          "--scope",
          "user",
          "--source",
          "winget",
          "--accept-source-agreements",
          "--accept-package-agreements",
          "--disable-interactivity"
        ]
      },
      "macos": {
        "run": [
          "brew",
          "install",
          "uv"
        ]
      },
      "linux": {
        "text": "the distro's `uv` package, else `pipx install uv`"
      }
    }
  },
  "kokoro": {
    "name": "Kokoro-82M",
    "short": "Voice-over on any CPU; small and fast",
    "skill": "demo-video",
    "what": "the Kokoro voice, which reads the script aloud on this computer",
    "who": "hexgrad (huggingface.co/hexgrad/Kokoro-82M), run by kokoro-onnx",
    "maker": "hexgrad, [model](https://huggingface.co/hexgrad/Kokoro-82M); [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx)",
    "license": "Apache-2.0 and MIT",
    "licenseCell": "Apache-2.0, MIT: OK (uses espeak-ng, GPL, as a separate tool)",
    "size": "about 200 MB of packages and a 330 MB model",
    "trust": "~13M downloads/month",
    "install": {
      "windows": {
        "text": "`voice.mjs check kokoro` prints the lines (200 MB packages + 330 MB model)"
      },
      "macos": "same",
      "linux": "same"
    }
  },
  "ming": {
    "name": "Ming-3.0 TTS",
    "short": "Clear voice-over; Apple Silicon only (the default on a Mac)",
    "skill": "demo-video",
    "what": "the Ming voice, a clearer voice that reads the script aloud on this Mac",
    "who": "inclusionAI (huggingface.co/inclusionAI/Ming-3.0-tts-0.5B), run by mlx-audio",
    "maker": "inclusionAI, [model](https://huggingface.co/inclusionAI/Ming-3.0-tts-0.5B); [mlx-audio](https://github.com/Blaizzy/mlx-audio)",
    "license": "MIT",
    "licenseCell": "MIT: OK",
    "size": "about 1 GB of packages and a 6 GB model",
    "trust": "~18k downloads/month",
    "install": {
      "windows": {
        "text": "not available"
      },
      "macos": {
        "text": "`voice.mjs check ming` prints the lines (1 GB packages + 6 GB model)"
      },
      "linux": {
        "text": "not available"
      }
    }
  },
  "fish": {
    "name": "Fish Drama 3",
    "short": "The best-sounding free voice; Apple Silicon with 32 GB+",
    "skill": "demo-video",
    "what": "the Fish voice, which copies a voice (a Ming preset or yours) and reads the script aloud on this Mac",
    "who": "Fish Audio (huggingface.co/fishaudio), run by mlx-audio",
    "maker": "Fish Audio, [Hugging Face](https://huggingface.co/fishaudio); [mlx-audio](https://github.com/Blaizzy/mlx-audio)",
    "license": "free under $500k a year in revenue, a paid license above that",
    "business": false,
    "licenseCell": "Free for business only under $500k a year in revenue",
    "size": "about 1 GB of packages and a 22 GB model",
    "trust": "Widely used open voice model",
    "install": {
      "windows": {
        "text": "not available"
      },
      "macos": {
        "text": "`voice.mjs check fish` prints the lines (1 GB packages + 22 GB model)"
      },
      "linux": {
        "text": "not available"
      }
    }
  },
  "elevenlabs": {
    "name": "ElevenLabs",
    "nameNote": "(opt-in)",
    "short": "Best voice; paid web service, text leaves the machine",
    "skill": "demo-video",
    "what": "ElevenLabs, a paid web voice (the script's text is sent to it)",
    "who": "ElevenLabs (elevenlabs.io)",
    "maker": "[elevenlabs.io](https://elevenlabs.io)",
    "license": "a paid plan for work use",
    "business": false,
    "licenseCell": "Paid plan for work",
    "size": "nothing to download",
    "trust": "Large voice company",
    "install": {
      "windows": {
        "text": "The user sets `ELEVENLABS_API_KEY`"
      },
      "macos": "same",
      "linux": "same"
    }
  },
  "git": {
    "name": "Git for Windows",
    "nameNote": "(optional)",
    "short": "Git Bash, so bash lines run as written",
    "skill": "both",
    "what": "Git for Windows, so bash lines run as written in Git Bash",
    "who": "the Git for Windows project (gitforwindows.org)",
    "maker": "[gitforwindows.org](https://gitforwindows.org)",
    "license": "GPL-2.0",
    "licenseCell": "GPL-2.0: OK to use",
    "size": "about 70 MB; shows an admin prompt",
    "trust": "The usual Git on Windows",
    "install": {
      "windows": {
        "run": [
          "winget",
          "install",
          "-e",
          "--id",
          "Git.Git",
          "--source",
          "winget",
          "--accept-source-agreements",
          "--accept-package-agreements",
          "--disable-interactivity"
        ],
        "machine": true
      },
      "macos": {
        "text": "not needed"
      },
      "linux": {
        "text": "not needed"
      }
    }
  }
};
export const loadTools = () => TOOLS;

// A tool's id from its id, its name or an alias ("speech model" is parakeet). null when unknown.
export function toolId(name, tools = loadTools()) {
  const n = String(name || '').toLowerCase();
  if (tools[n]) return n;
  return Object.keys(tools).find((id) => tools[id].name.toLowerCase() === n || (tools[id].aliases || []).includes(n)) || null;
}

// How a tool installs on an OS ("windows", "macos", "linux"): { run } (a program and its arguments), { hf } (a
// HyperFrames command), or { text } (nothing to run here). machine: true means it changes the whole computer (admin
// or sudo), so only the user runs it. null when the tool has no entry for that OS.
export function installFor(id, os, tools = loadTools()) {
  const all = tools[id]?.install || {};
  const e = all[os] === 'same' ? all.windows : all[os];
  return e && typeof e === 'object' ? e : null;
}

// The command as one line a user or the agent's shell can run. HyperFrames lines name the job's version and turn
// telemetry off. On Windows, winget off the shell's PATH is named by its full path (tool-path.mjs shellExe).
const quote = (a) => (/^[\w@%+=:,./-]+$/.test(a) ? a : `"${a.replace(/"/g, '\\"')}"`);
export function commandText(entry, { version = 'latest', platform = process.platform, exe = shellExe } = {}) {
  if (!entry) return null;
  if (entry.run) {
    const [prog, ...rest] = entry.run;
    const head = platform === 'win32' && prog === 'winget' ? exe('winget') : prog;
    return [head, ...rest.map(quote)].join(' ');
  }
  if (entry.hf) return hfLine(entry.hf.map(quote), { version, platform });
  return null;
}
// The program to start for a tools.json "run" line: winget by the full path tool-path finds, so it works off PATH.
export const runExe = (prog, { platform = process.platform, find = findTool } = {}) => (platform === 'win32' && prog === 'winget' ? find('winget.exe') || prog : prog);

// The ask for one tool, in plain words (tools/install.md): what, who, the license, the size, why it is safe and the
// exact command. The agent pastes it in the chat as it is and waits for a clear yes. null for an unknown tool.
export function noteFor(id, command, { later = false, person = false, tools = loadTools() } = {}) {
  const t = tools[id];
  if (!t) return null;
  const license = t.business === false ? `License: ${t.license}.` : `License: ${t.license}, fine for business use.`;
  const terms = /--accept-/.test(command || '') ? ' (the --accept flags agree to winget\'s and the package\'s terms)' : '';
  // sudo asks for the user's password, and a machine-wide install (person: true) asks for admin rights. The agent
  // never types a password or approves an admin prompt: the user runs these.
  const sudo = /^sudo\s/.test(command || '');
  const own = sudo || person;
  const ask = sudo ? 'it asks for your password' : 'it needs admin rights, so Windows may ask you to approve it';
  const run = !command ? '' : own ? ` Please run this yourself in a terminal (${ask}): ${command}${terms}.` : ` I will run: ${command}${terms}.`;
  return `I need ${t.what}. It is made by ${t.who}. ${license} Download: ${t.size}. Why it is safe: ${t.trust[0].toLowerCase()}${t.trust.slice(1)}.${run}${later && t.later ? ` ${t.later}` : ''} ${own ? 'Tell me when it is done.' : 'OK to go ahead?'}`;
}
