# Multi-IDE Portable Skill & Hybrid Integration Guide (Cursor, Claude Code, Codex, Windsurf, Copilot & Antigravity)

> [!TIP]
> ### ZERO MANUAL PROMPT REQUIRED IN v2.1+
> You no longer need to paste a 20-line execution prompt or manually specify `qa-task-runner.js` and `dom-extractor.js` paths. Installing the portable **Web-Vision Skill** teaches **Cursor, Claude Code, OpenAI Codex, Windsurf, VS Code Copilot, and Google Antigravity (`agy`)** how to run preflight checks, honor your **Execution Visibility Policy**, auto-start the local vision server, and execute verified browser steps from a single plain-language sentence.

---

## 1. Acquire the Skill (Global Default or Project-Scoped)

### Option A — Universal Agent Skills CLI
```bash
npx skills add Alves404/Web-Vision
```

### Option B — Native Multi-IDE Quickstart & Skill Installer
* **Global Installation (Default — works automatically across every repository you open):**
  ```bash
  npm run quickstart
  # or explicitly:
  node bin/web-vision.js --install-skill
  ```
* **Project-Scoped Installation (writes native rules + non-destructive MCP config into a target repo):**
  ```bash
  node bin/web-vision.js --install-skill --project /path/to/your-app
  ```

### Native Files Generated per IDE

| AI Coding IDE | Global Skill & MCP Locations | Project-Scoped Locations (`--project <dir>`) |
| :--- | :--- | :--- |
| **Cursor** | `~/.cursor/skills/web-vision/` + `~/.cursor/mcp.json` | `.cursor/rules/web-vision.mdc` (`alwaysApply: false`) + `.cursor/mcp.json` |
| **Claude Code** | `~/.claude/skills/web-vision/` + `~/.claude.json` (if present) | `.claude/skills/web-vision/` + `.mcp.json` |
| **OpenAI Codex** | `~/.codex/skills/web-vision/` + `~/.agents/skills/web-vision/` | `.agents/skills/web-vision/` + `.codex/config.toml` |
| **Windsurf** | `~/.codeium/windsurf/skills/web-vision/` + `mcp_config.json` | `.windsurf/rules/web-vision.md` (`trigger: model_decision`) |
| **VS Code Copilot** | `~/.copilot/skills/web-vision/` | `.github/skills/web-vision/` + `.vscode/mcp.json` (`servers`) |
| **Antigravity (`agy`)** | `~/.agents/skills/web-vision/` + plugin `mcp_config.json` | `.agents/skills/web-vision/` + `mcp_config.json` |

All MCP JSON and TOML updates are **non-destructive merges**: existing MCP servers in your workspace or home directory are always preserved.

---

## 2. User-Controlled Execution Visibility Policy

Web-Vision supports three execution visibility policies configured in Terminal (`/quickstart`, `/setup`, `/execution`) or on first Skill invocation:

1. **`always-foreground` (100% Foreground Live):**
   - MCP runs with `--headless=false` and `--chrome-arg=--start-maximized`.
   - Tabs open via `new_page({ url, background: false })` + `select_page({ pageId, bringToFront: true })`.
   - Selections illuminate live on screen with `#10b981` outlines (`visualDelayMs: 400`).
2. **`task-adaptive` (Depends on the Task):**
   - Follows explicit prompt hints (*"show live on screen"* vs. *"run quietly in background"*), or asks a brief 1-question confirmation before opening the tab.
   - Background tasks use `new_page({ url, background: true })` and `{ silent: true, visualDelayMs: 0 }` so your active IDE window never loses focus.
3. **`headless` (Silent Headless):**
   - MCP runs with `--headless=true` and all interactions execute silently (`visualDelayMs: 0`), ideal for CI pipelines and unattended regression suites.

---

## 3. End-to-End Autonomous Skill Architecture

```mermaid
sequenceDiagram
    autonumber
    actor Dev as Developer (Any Project)
    participant Agent as AI IDE (Cursor / Claude / Codex / agy)
    participant Runner as Portable Skill (wv-runner.js)
    participant Chrome as Chrome DevTools MCP
    participant Daemon as Auto-Start Moondream 2 (:5001)

    Dev->>Agent: "Use web-vision to test https://staging.example/checkout"
    Agent->>Runner: node wv-runner.js preflight
    Runner-->>Agent: Policy + exact helper paths (dom-extractor, qa-task-runner)
    Agent->>Chrome: new_page (foreground or background per policy) + inject helpers
    Agent->>Chrome: evaluate_script(window.extractDOMSnapshot(30))
    Agent->>Runner: node wv-runner.js bridge - "<goal>" --dom current_dom.json --compact
    alt Navigation matched via DOM Fast-Path (0 ms)
        Runner-->>Agent: Exact button target (0 VLM wait, 0 cloud vision tokens)
    else Visual reasoning required
        Agent->>Chrome: take_screenshot("./current_capture.png")
        Agent->>Runner: node wv-runner.js bridge current_capture.png "<goal>" --dom current_dom.json --compact
        Runner->>Daemon: Auto-starts background llama-server (:5001) & lazy weights if needed
        Daemon-->>Runner: Corroborated option & coordinates
        Runner-->>Agent: Compact JSON Action (~39 tokens -> 99.27% savings)
    end
    Agent->>Chrome: evaluate_script(window.highlightAndSelect)
    Chrome-->>Dev: Verified interaction (#10b981 live glow or silent headless)
```
