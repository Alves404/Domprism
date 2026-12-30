# Domprism — Open-Source Local Visual AI Skill & Browser QA Engine

[![Release: v2.2.0](https://img.shields.io/badge/Release-v2.2.0_Portable_Skill_Edition-blueviolet.svg)](https://github.com/Alves404/Domprism/releases/latest)
[![License: AGPL-3.0 + Apache-2.0](https://img.shields.io/badge/License-AGPL--3.0_%2B_Apache--2.0_Option-blue.svg)](LICENSING.md)
[![OS: Linux | Windows | macOS](https://img.shields.io/badge/OS-Linux_%7C_Windows_%7C_macOS-success.svg)](docs/HARDWARE_SETUP.md)
[![Onboarding: < 10 Seconds](https://img.shields.io/badge/Quickstart-%3C_10s_(Lazy_1.7_GB_Weights)-f59e0b.svg)](#10-second-quick-start-zero-friction)
[![Token Efficiency: Up to 99.3%](https://img.shields.io/badge/Cloud_Token_Savings-Up_to_99.3%25-brightgreen.svg)](docs/BENCHMARKS.md)
[![Zero Dependencies: Node.js 18+](https://img.shields.io/badge/Dependencies-0_npm_Packages_(Node_18%2B)-informational.svg)](package.json)

> **Domprism (`Alves404/Domprism`) is a free, zero-dependency open-source project** that equips **Cursor, Claude Code, OpenAI Codex, Windsurf, VS Code Copilot, and Google Antigravity (`agy`)** with local visual browser QA eyes (`Moondream 2 Q4_K` + `Chrome DevTools MCP`)—installing as a portable Agent Skill in under 10 seconds with **0 cloud vision pixels** and **up to 99.27% cloud token savings**.

<p align="center">
  <img src="docs/assets/domprism-demo.gif" alt="Domprism Live Demo — Autonomous Local Visual AI Browser QA and Form Automation" width="100%">
</p>
<p align="center">
  <em>Domprism in action: 1-sentence natural-language invocation driving live foreground browser QA automation with local Moondream 2 vision and zero cloud vision tokens.</em>
</p>

---

## 10-Second Quick Start (Zero Friction)

No upfront `1.7 GB` download wait. No extra terminal required to keep `llama-server` open. No 20-line execution prompt to copy-paste.

### 1. Acquire the Skill in Your AI Coding IDE (`< 10s`)

* **Universal Agent Skills CLI (Works in any project):**
  ```bash
  npx skills add Alves404/Domprism
  ```

* **Or 1-Line Multi-IDE Quickstart (Installs Global Skills + Non-Destructive Chrome DevTools MCP):**
  * **Linux & macOS:**
    ```bash
    curl -fsSL https://raw.githubusercontent.com/Alves404/Domprism/master/scripts/install.sh | bash
    ```
  * **Windows (PowerShell):**
    ```powershell
    irm https://raw.githubusercontent.com/Alves404/Domprism/master/scripts/install.ps1 | iex
    ```
  * **From a Local Checkout (`0` npm packages to install):**
    ```bash
    git clone https://github.com/Alves404/Domprism.git && cd Domprism
    npm run quickstart
    ```

### 2. Watch It Live in 5 Seconds (Optional Offline Playground)

Want to see the glowing `#10b981` visual selection and `-97%` DOM compression on your monitor right now before downloading any AI weights?

```bash
npm run demo
```

### 3. Run in 1 Sentence from Any Project

Open **any repository** in your favorite AI IDE and ask in plain language:

| AI Coding IDE / CLI | 1-Sentence Invocation | Native Skill / Rule Installed |
| :--- | :--- | :--- |
| **Cursor** | `"Use domprism to test the checkout flow at https://..."` | `~/.cursor/skills/domprism` & `.cursor/rules/domprism.mdc` |
| **Claude Code** | `"/domprism Verify the registration form at https://..."` | `~/.claude/skills/domprism/SKILL.md` + `.mcp.json` |
| **OpenAI Codex** | `"Use $domprism to test the form at https://..."` | `~/.codex/skills/domprism` & `.codex/config.toml` ([guide](docs/CODEX.md)) |
| **Windsurf** | `"Use domprism to inspect and test https://..."` | `~/.codeium/windsurf/skills/domprism` & `.windsurf/rules/domprism.md` |
| **VS Code Copilot** | `"Use domprism to complete the QA wizard at https://..."` | `~/.copilot/skills/domprism` & `.github/skills/domprism` |
| **Google Antigravity (`agy`)** | `"Use domprism to automate QA on https://..."` | `~/.agents/skills/domprism/SKILL.md` & `mcp_config.json` |

> **How Zero-Wait Provisioning Works:** Navigation and unambiguous DOM Fast-Path steps run immediately in **0 ms**. The very first time a step genuinely requires visual VLM reasoning, Domprism checks your **Hardware Safety Traffic Light**, downloads the matching `llama.cpp` binary + pinned **Moondream 2 `Q4_K`** weights on demand, and auto-spawns `llama-server` (`127.0.0.1:5001`) in the background.

---

## Why Domprism?

Modern AI browser agents typically upload full-resolution screenshots (`1,100–2,500+` vision tokens each) alongside bloated raw HTML/accessibility trees (`4,000–6,000+` tokens) on every click. A single 50-step QA test run can burn **266,000+ cloud tokens**, quickly exhausting daily quotas and exposing private staging screens to external servers.

| Core Pillar | What Domprism v2.2 Delivers |
| :--- | :--- |
| **Portable Multi-IDE Skill (`SKILL.md`)** | Self-contained `skills/domprism/` bundle encapsulates preflight checks, helper script resolution, DOM extraction, local vision fusion, and verified clicks—eliminating fragile copy-paste prompts. |
| **Foreground, Task-Adaptive, or Headless** | You choose how Chrome runs (asked once in Terminal `/quickstart` or on first Skill use): **100% Foreground Live** (`#10b981` highlights), **Task-Adaptive** (decides or asks per task), or **Headless / Silent** (`--headless=true`, zero focus steal). |
| **Ultra-Low Hardware Footprint (`~1.7 GB` weights)** | Runs smoothly on budget laptops, integrated GPUs (Intel UHD / Iris Xe / AMD Vega), entry 2–4 GB GPUs (RX 550, GTX 1050/1650), Apple Silicon, and **2-core CPU-only Linux machines** (`< 2.2–2.5 GB` active RAM/VRAM). |
| **Up to 99.27% Cloud Token Efficiency** | **0 cloud vision tokens** are ever uploaded. Screenshots and raw DOM (`16,005 B` -> `472 B`, `-97.1%`) are fused locally, returning only a `~39` token compact JSON decision (`99.27%` saved vs. Cloud VLM+DOM). |
| **Pinned Curated Stack + Hardware-Gated BYOM** | Locked by default to a battle-tested **Moondream 2 `Q4_K`** stack. Want a custom GGUF? Paste a Hugging Face link or local folder—the **Hardware Safety Traffic Light (`GREEN` / `YELLOW` / `RED`)** prevents unsafe weights from freezing your OS. |

---

## Execution Visibility Modes (Terminal & Skill)

Both in the Terminal (`/quickstart`, `/setup`, `/execution`) and inside the IDE Skill, Domprism asks how you want browser automation to behave and remembers your choice in `config/domprism.json` and `~/.domprism/runtime.json`:

1. **`always-foreground` (100% Foreground Live — Recommended for Interactive QA):**
   Opens Chrome visible and maximized (`--headless=false`), brings the active tab to the front (`bringToFront: true`), scrolls smoothly, and highlights every verified choice with a glowing `#10b981` outline.
2. **`task-adaptive` (Depends on the Task):**
   Follows explicit hints in your prompt (e.g., *"show on screen"* vs. *"run in background"*), or asks a brief confirmation before launching the tab so interactive form debugging runs live while routine checks run quietly in background tabs (`background: true`, zero focus steal).
3. **`headless` (Silent Headless Mode — Ideal for CI & Unattended Checks):**
   Configures Chrome DevTools MCP with `--headless=true` and runs `highlightAndSelect` with `{ silent: true, visualDelayMs: 0 }` for maximum speed with zero visible windows.

Switch anytime from the terminal:
```bash
node bin/domprism.js --execution always-foreground
node bin/domprism.js --execution task-adaptive
node bin/domprism.js --execution headless
```

---

## Interactive CLI Control Panel (`npm start`)

Launch the `agy`-inspired terminal dashboard anytime with `npm start` (or `node bin/domprism.js`):

```text
   __        __   _        __     ___     _
   \ \      / /__| |__     \ \   / (_)___(_) ___  _ __
    \ \ /\ / / _ \ '_ \ ____\ \ / /| / __| |/ _ \| '_ \
     \ V  V /  __/ |_) |_____\ V / | \__ \ | (_) | | | |
      \_/\_/ \___|_.__/       \_/  |_|___/_|\___/|_| |_|
  Domprism CLI v2.2.0 | AGPL-3.0 + Apache-2.0 | Multi-IDE Hybrid Vision Skill & Panel
  ────────────────────────────────────────────────────────────────────────────
  Mode:       HYBRID SKILL (Paired IDE: cursor | Up to 99% token savings)
  Execution:  ● TASK-ADAPTIVE (Foreground Live or Background/Headless per task)
  Model:      Moondream 2 (Q4_K_M Official Pinned) [READY]
  Safety:     ● GREEN (Optimal Fit)
  Server:     ● ONLINE (http://127.0.0.1:5001, background daemon)
  ────────────────────────────────────────────────────────────────────────────
  domprism (hybrid) ❯
```

### Panel Slash Commands

| Command | Description |
| :--- | :--- |
| `/quickstart` | 10-second express setup (Execution Policy + Multi-IDE Skill + MCP + lazy weights) |
| `/skill` | Install portable Domprism Skill globally or into a specific `--project <dir>` |
| `/execution` | Switch between `100% Foreground Live`, `Task-Adaptive`, and `Headless` |
| `/demo` | Launch the 5-second local multi-step `#10b981` browser playground |
| `/setup` | Run full wizard (Mode, Visibility, Pinned Moondream 2 or Custom GGUF, Engine & MCP) |
| `/status` | Refresh live hardware, execution policy, active model, safety badge, and server status |
| `/model` | Switch between Pinned Moondream 2 `Q4_K` and Custom Download Link / Local Folder |
| `/mode` | Toggle between `hybrid` (IDE Skill) and `standalone` (100% local) |
| `/hardware` | Run deep GPU VRAM, CPU thread budget, and RAM headroom inspection |
| `/start` / `/stop` | Start or stop the detached background `llama-server` on `127.0.0.1:5001` |
| `/doctor` | Run pre-flight diagnostics (Node 18+, Chrome, Policy, Engine, Weights, MCP, Skills) |
| `/benchmark` | Run empirical hardware & 99% token-efficiency benchmark on your machine |
| `/ide` | Show 1-line Skill acquisition & invocation commands for all supported AI IDEs |
| `/help` / `/exit` | Show command reference or cleanly stop managed processes and exit |

---

## Verified Benchmarks & Token Efficiency Proof

<p align="center">
  <img src="docs/assets/benchmark-summary.svg" alt="Domprism Verified Token Efficiency and Low-Hardware Benchmark" width="100%">
</p>

Full reproducible formulas, payload byte counts, and low-hardware telemetry are documented in [**`docs/BENCHMARKS.md`**](docs/BENCHMARKS.md) (re-run anytime with `npm run benchmark`):

| Architecture / Operating Condition | Cloud Vision Tokens / Step | Total Cloud Tokens (50-Step Run) | Verified Cloud Token Savings |
| :--- | :---: | :---: | :---: |
| **Traditional Cloud VLM + Raw Page DOM** | 1,167 | 266,200 | Baseline (0%) |
| **Cloud VLM (`1280×720` Screenshot-Only)** | 1,167 | 66,100 | — |
| **Domprism Hybrid Skill Mode (Ideal Flow)** | **0** | **1,950** | **99.27% vs Full / 97.05% vs Image-Only** |
| **Domprism Standalone Local Mode** | **0** | **0** | **100.00% (Zero Cloud Cost)** |

---

## Architecture & Deep-Dive Documentation

```text
[ AI IDE: "Use domprism..." ] ──> [ Portable Skill (domprism-runner.js preflight) ]
                                                    │
                    ┌───────────────────────────────┴───────────────────────────────┐
                    ▼                                                               ▼
    [ Foreground Live (#10b981) ]                                    [ Task-Adaptive / Headless ]
                    └───────────────────────────────┬───────────────────────────────┘
                                                    ▼
                    [ Local Capture + Dense DOM (-97.1% noise) ] ──> [ Auto-Start Moondream 2 (:5001) ]
                                                                                    │
                                                                                    ▼
                                                    [ ~39-Token Verified JSON ] <───┘ (0 Cloud Pixels)
```

* [**Multi-IDE Skill & Antigravity Integration Guide**](docs/ANTIGRAVITY_INTEGRATION.md) — Installing Skills globally or per-project across Cursor, Claude Code, Windsurf, Copilot, and Antigravity.
* [**OpenAI Codex Integration & Regional Capture Guide**](docs/CODEX.md) — Trusted `.codex/config.toml` pairing, `$domprism` invocation, and regional container UIDs.
* [**Benchmarks & 99% Efficiency Proof**](docs/BENCHMARKS.md) — Empirical token math, DOM compression ratios, and low-spec hardware telemetry.
* [**Hardware Setup & Safety Guardrails**](docs/HARDWARE_SETUP.md) — Linux `sysfs`/Vulkan/CUDA setup, 4-tier matrix, and Traffic Light thresholds.
* [**QA Automation Playbook**](docs/QA_AUTOMATION_PLAYBOOK.md) — Multi-step forms, glowing live selection, silent headless mode, and modal handling patterns.
* [**Release Changelog**](CHANGELOG.md) — Detailed history of v2.2.0, v2.2.0, and earlier releases.

---

## Frequently Asked Questions (About the Domprism Open-Source Project)

### What is the Domprism open-source project?
**Domprism** ([`github.com/Alves404/Domprism`](https://github.com/Alves404/Domprism)) is an open-source local visual AI co-processor, DOM-fusion browser QA automation engine, and portable Multi-IDE Agent Skill created by Joao Vitor Alves (`@Alves404`). Instead of streaming heavy `1280×720` screenshots and raw HTML trees to cloud LLMs, Domprism fuses visual layout and compressed DOM elements locally on your GPU or CPU using **Moondream 2 `Q4_K`** on `llama.cpp`, returning only a `~39`-token verified action JSON (`99.27%` cloud token savings).

### Which AI Coding IDEs can acquire Domprism as a Skill?
Domprism installs as a native portable Agent Skill (`npx skills add Alves404/Domprism` or `npm run quickstart`) across **Cursor**, **Claude Code**, **OpenAI Codex**, **Windsurf**, **VS Code (GitHub Copilot)**, and **Google Antigravity IDE (`agy`)** on Linux, Windows, and macOS.

### Does Domprism support both Live Foreground and Headless browser execution?
Yes. Users choose between **100% Foreground Live** (with glowing `#10b981` selection highlights), **Task-Adaptive** (deciding per task between foreground and non-intrusive background tabs), and **Silent Headless Mode** (`--headless=true` for CI and unattended test suites).

---

## Licensing (`AGPL-3.0` + `Apache-2.0` Option)

Domprism uses a dual open-source copyleft + permissive/commercial licensing strategy (see [**`LICENSING.md`**](LICENSING.md) for full details):

* **Open-Source Primary License ([`LICENSE`](LICENSE) — GNU AGPL-3.0):** Free for developers, students, QA engineers, academic research, and internal automation, while preventing third parties from wrapping Domprism into a closed-source commercial SaaS without contributing improvements back to the community.
* **Permissive Assets & Commercial Alternative ([`LICENSE-APACHE`](LICENSE-APACHE) — Apache-2.0):** Chat templates (`templates/*.jinja`), sample config schemas (`config/*.sample.json`), and MCP snippets are permissively available under **Apache-2.0**. Organizations requiring an Apache-2.0 / commercial exception for proprietary closed-source products may contact the author.

---

## Credits & Authorship

* **Author & Maintainer:** Joao Vitor Alves — **Google Student Ambassador 2026** — [github.com/Alves404](https://github.com/Alves404) (`@Alves404`)
* **Underlying Default Vision Model:** [Moondream 2](https://github.com/vikhyat/moondream) by Vikhyat Korrapati (Apache-2.0)
* **Local Inference Runtime:** [llama.cpp](https://github.com/ggml-org/llama.cpp) by Georgi Gerganov & Contributors (MIT)
