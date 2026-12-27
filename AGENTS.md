# Domprism Autonomous Agent & Repository Rules

## A. Portable Multi-IDE Browser QA & Automation Protocol

When executing browser QA, form testing, or visual web automation tasks in this repository (or via the portable [`skills/domprism/SKILL.md`](skills/domprism/SKILL.md) package):

1. **User-Controlled Execution Visibility Policy (`always-foreground` | `task-adaptive` | `headless`):**
   - Respect the user's configured Execution Visibility Policy in `config/domprism.json` / `~/.domprism/runtime.json` (queried via `node skills/domprism/scripts/domprism-runner.js preflight`):
     - If `executionPolicyConfirmed` is `false`, ask the user **once** whether they want **100% Foreground Live (`always-foreground`)**, **Task-Adaptive (`task-adaptive`)**, or **Headless (`headless`)**, and persist their choice via `domprism-runner.js set-policy <policy>`.
     - If `executionPolicy` is `task-adaptive`, follow any explicit visibility hint in the user's prompt; otherwise briefly confirm whether this task should run in **Foreground Live** or **Background / Headless** before opening the browser.
   - **Foreground Live Execution:** Open target URLs with `new_page({ url: "<target_url>", background: false })` (or reuse an existing `about:blank` tab via `navigate_page`), immediately call `select_page({ pageId: <newPageId>, bringToFront: true })`, keep the full maximized window (never call `resize_page` unless the user explicitly requests a custom viewport), and inject `qa-task-runner.js` and `dom-extractor.js`.
   - **Background / Headless Execution:** Open target URLs with `new_page({ url: "<target_url>", background: true })` (never call `bringToFront: true`), only call `resize_page({ pageId: <newPageId>, width: 1280, height: 720 })` in true `--headless=true` mode (never shrink a visible maximized window), and pass `{ silent: true, visualDelayMs: 0 }` to browser helpers.

2. **Local Vision Inference Mandate (Zero Cloud Vision Tokens):**
   - Always query the configured local vision pipeline (`http://127.0.0.1:5001`, auto-started on demand by `src/server-daemon.js`) via `node skills/domprism/scripts/domprism-runner.js bridge` or `node src/vision-bridge.js`.
   - Never upload full-resolution screenshots directly into the cloud chat context.

3. **Strict Action-First Directive (No Chat Answer Dumps):**
   - Do **NOT** dump answer lists into the chat transcript instead of interacting with the browser.
   - Act as an active QA automation pilot: interact with page elements via Chrome DevTools MCP.

4. **Verified Interaction & Step Progression:**
   - Use `window.highlightAndSelect` from `src/qa-task-runner.js` (glowing `#10b981` green outline and `250–500ms` pacing in Foreground mode; `{ silent: true, visualDelayMs: 0 }` in Background/Headless mode).
   - Use `window.advanceWithVisualFeedback` to transition between steps and confirm modal dialogs.
   - Emit concise single-line English progress updates in chat (e.g., `[OK] Step 1 completed (Option B). Advancing...`).

## B. Public Repository Engineering Guardrails

5. **English-Only Public Surface:**
   - All repository documentation, CLI panel UI, Skill packages, error messages, comments, and logs MUST be written in English.

6. **Pinned Default Vision Stack & Hardware Safety:**
   - Keep the official built-in model strictly pinned to `models/moondream2-q4_k.gguf` (`corono1/moondream2-2b-q4_k_m-gguf`), `models/moondream2-mmproj-f16.gguf` (`moondream/moondream2-gguf`), and `templates/moondream.jinja`.
   - Custom local models (via URL or local directory) and lazy on-demand provisioning MUST pass the Hardware Safety Traffic Light (`GREEN` / `YELLOW` / `RED`); never bypass a `RED` hardware block without explicit user `--force` confirmation.

7. **Zero-Dependency Cross-Platform Node.js Standards:**
   - Keep the runtime dependency-free (Node.js 18+ built-in modules only).
   - Never hardcode OS-specific shells (such as `powershell`) inside `package.json` npm scripts; route cross-platform automation through Node.js scripts that support Linux, macOS, and Windows equally.
   - Keep `skills/domprism/scripts/` synced with `src/` via `scripts/setup-skill.js` so `npx skills add Alves404/Domprism` remains 100% self-contained.
