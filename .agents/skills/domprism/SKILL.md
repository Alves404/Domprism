---
name: domprism
description: Autonomous local vision QA and hybrid browser automation using Chrome DevTools MCP and Domprism's local vision engine (Moondream 2 Q4_K or validated custom GGUF). Use when testing web portals, filling or verifying multi-step forms, inspecting live UIs, or running visual browser workflows with up to 99% cloud token savings.
---
# Domprism Portable Skill Protocol (Multi-IDE Hybrid Browser Automation)

Replace `<SKILL_DIR>` below with this skill's directory path (for example `~/.agents/skills/domprism`, `~/.claude/skills/domprism`, `~/.cursor/skills/domprism`, or `./skills/domprism`).

## 1. Preflight & User Execution Visibility Policy (Mandatory First Step)

Run the zero-dependency preflight check first:

```bash
node "<SKILL_DIR>/scripts/domprism-runner.js" preflight
```

Inspect `executionPolicy` and `executionPolicyConfirmed` in the JSON output:

1. **If `executionPolicyConfirmed` is `false` (First-Time Setup):**
   - Ask the user **once** how they want Domprism browser tasks to run:
     1. **100% Foreground Live (`always-foreground`)** — Always open Chrome visible on screen with `#10b981` green selection highlights.
     2. **Task-Adaptive (`task-adaptive`)** — Decide or confirm per task whether to run in Foreground Live or Background/Headless.
     3. **Headless / Silent (`headless`)** — Run silently in background/headless mode without stealing window focus.
   - Persist their choice immediately:
     ```bash
     node "<SKILL_DIR>/scripts/domprism-runner.js" set-policy <always-foreground|task-adaptive|headless>
     ```
2. **If `executionPolicy` is `"task-adaptive"`:**
   - If the user's message already states a preference (e.g., *"show on screen" / "live" / "foreground"* vs. *"in background" / "headless" / "silent"*), follow it directly.
   - Otherwise, briefly ask the user whether this specific task should run in **Foreground Live** or **Background / Headless** before opening the browser.
3. **If `executionPolicy` is `"always-foreground"`:** Run in **Foreground Live** immediately.
4. **If `executionPolicy` is `"headless"`:** Run in **Background / Headless** immediately.

## 2. Browser Tab Opening & Helper Injection (Chrome DevTools MCP)

Use the `helpers.qaTaskRunner` and `helpers.domExtractor` absolute paths returned by `preflight`.

- **Avoid Duplicate `about:blank` Tabs (Mandatory):**
  1. Call `list_pages()` first.
  2. If an empty `about:blank` tab is already open and no separate `isolatedContext` is required, reuse it directly via `navigate_page({ pageId: <blankPageId>, url: "<target_url>" })` instead of calling `new_page` (keeps a single clean tab).
  3. If a separate `isolatedContext` is required, open with `new_page({ url: "<target_url>", isolatedContext: "<name>", background: <bool> })` and immediately close the leftover `about:blank` tab via `close_page({ pageId: <blankPageId> })`.
- **Foreground Live Run:**
  1. Open or reuse the tab (`navigate_page` on `about:blank`, or `new_page({ url: "<target_url>", background: false })` + `close_page` on `about:blank`)
  2. `select_page({ pageId: <targetPageId>, bringToFront: true })`
  3. **Keep Full Maximized Window:** Do **not** call `resize_page` in foreground mode — keep the full maximized window (`--start-maximized`) unless the user explicitly asks to test a custom/mobile viewport.
- **Background / Headless Run:**
  1. Open or reuse the tab (`navigate_page` on `about:blank`, or `new_page({ url: "<target_url>", background: true })` + `close_page` on `about:blank`) *(never call `bringToFront: true`)*
  2. *(Headless-only)* Only call `resize_page({ pageId: <targetPageId>, width: 1280, height: 720 })` when running in true `--headless=true` mode; never call `resize_page` on a visible maximized window.
- **Inject Browser Helpers (Re-inject after full page navigations):**
  - `evaluate_script({ pageId: <newPageId>, sourcePath: "<helpers.qaTaskRunner>", format: "script" })`
  - `evaluate_script({ pageId: <newPageId>, sourcePath: "<helpers.domExtractor>", format: "script" })`
  - *Workspace-sandbox fallback:* If Chrome DevTools MCP rejects `sourcePath` outside the active workspace, do not retry `sourcePath` — run a single inline `evaluate_script` that inspects/acts on the target DOM directly in one round-trip.

## 3. Zero-Cloud-Vision-Token Step Loop

For each step (never upload full-resolution screenshots into cloud chat context):

1. **Extract Compact DOM Snapshot:**
   - Call `evaluate_script({ pageId, function: "() => window.extractDOMSnapshot(30)", filePath: "<abs_temp_dir>/current_dom.json" })`.
2. **Try Zero-Latency DOM Fast-Path First (Navigation / Clear Actions):**
   ```bash
   node "<SKILL_DIR>/scripts/domprism-runner.js" bridge - "<goal>" --dom "<abs_temp_dir>/current_dom.json" --compact
   ```
3. **Local Vision Fusion (When `reason` is `"capture_required"`):**
   - Save screenshot locally: `take_screenshot({ pageId, filePath: "<abs_temp_dir>/current_capture.png" })`.
   - Query local vision (`domprism-runner.js` automatically boots the background `llama-server` on `:5001` and lazily downloads pinned Moondream 2 `Q4_K` weights on the first visual query if needed):
     ```bash
     node "<SKILL_DIR>/scripts/domprism-runner.js" bridge "<abs_temp_dir>/current_capture.png" "<goal>" --dom "<abs_temp_dir>/current_dom.json" --compact
     ```
   - Check `ok` first. On `abstain`, stop and inspect a fresh DOM snapshot—never guess raw coordinates.
4. **Execute Verified Interaction (Minimize Cloud Round-Trips):**
   - Batch deterministic DOM steps (e.g., dismiss blocking modal + scroll target into view + click) into a single `evaluate_script` call whenever safe to avoid unnecessary cloud LLM round-trips.
   - **Foreground Live:**
     `evaluate_script({ pageId, function: "() => window.highlightAndSelect(id, x, y, { verify: true, expectedText, visualDelayMs: 150, highlightColor: '#10b981' })" })`
   - **Background / Headless:**
     `evaluate_script({ pageId, function: "() => window.highlightAndSelect(id, x, y, { verify: true, expectedText, silent: true, visualDelayMs: 0 })" })`
   - **Step Progression:**
     `evaluate_script({ pageId, function: "() => window.advanceWithVisualFeedback({ intent: 'next', verify: true, silent: <isBackground> })" })` *(use `submit`, `finish`, or `confirm` only when explicitly intended)*.

## 4. Action-First Telemetry

- Do **NOT** dump static answer keys into chat instead of interacting with the browser.
- Emit concise 1-line progress updates per step (e.g., `[OK] Step 1 completed (Option B). Advancing...`).
