# Domprism with OpenAI Codex

Open any trusted project (or the Domprism repository root) in Codex. Codex loads [project MCP settings](https://developers.openai.com/codex/mcp/) from `.codex/config.toml` and discovers portable skills from `.agents/skills/domprism/SKILL.md` and `~/.codex/skills/domprism/SKILL.md`.

```toml
[mcp_servers.chrome-devtools]
command = "npx"
args = ["-y", "chrome-devtools-mcp@latest", "--headless=false", "--chrome-arg=--start-maximized"]
startup_timeout_sec = 60
```

1. **10-Second Multi-IDE Setup:** Run `npm run quickstart` (or `npx skills add Alves404/Domprism` + `npm run setup:codex`). Existing `.codex/config.toml` tables are preserved non-destructively. When `executionPolicy` is set to `headless` (`node bin/domprism.js --execution headless`), `args` automatically switches to `["-y", "chrome-devtools-mcp@latest", "--headless=true"]`.
2. **Zero Extra Terminal Needed:** You no longer need to keep `npm run start:auto` open in a separate terminal—`domprism-runner.js` and `src/vision-bridge.js` automatically spawn `llama-server` in the background on `:5001` (and lazily provision the engine + pinned Moondream 2 `Q4_K` weights on the first visual step if not downloaded yet).
3. **1-Sentence Invocation:** Ask Codex: `"Use $domprism to verify the workflow at https://..."`. Follow [the portable skill](../skills/domprism/SKILL.md). Keep screenshots local.

## Preflight, Capture, and Validate

Start every session with `node "<SKILL_DIR>/scripts/domprism-runner.js" preflight` to inspect `executionPolicy` (`always-foreground`, `task-adaptive`, or `headless`), `executionPolicyConfirmed`, and exact helper paths.

Keep the full maximized browser viewport in foreground mode (do not call `resize_page` unless testing a custom viewport; only use `1280 × 720` in true `--headless=true` mode if needed). Re-inject both helpers after full document navigation. Write the result of `() => window.extractDOMSnapshot(30)` through the `filePath` option of `evaluate_script` to `current_dom.json`.

For a navigation probe use:
```sh
node "<SKILL_DIR>/scripts/domprism-runner.js" bridge - "Next" --dom current_dom.json --compact
```
Only a unique matching button qualifies. If the reason is `capture_required`, capture the viewport to `current_capture.png` and run:

```sh
node "<SKILL_DIR>/scripts/domprism-runner.js" bridge current_capture.png "Select the requested control" --dom current_dom.json --compact
```

For regional vision, use an existing Chrome DevTools UID for a fully visible container holding the prompt and controls without scrolling or resizing between calls:

```js
evaluate_script({
  pageId, args: [{ uid }], function: "(root) => window.extractDOMSnapshot(30, root)",
  filePath: domPath
})
take_screenshot({ pageId, uid, format: "png", filePath: imagePath })
```

## Decision Contract

- Check `ok` first. On `abstain`, stop and inspect a fresh snapshot. Never click the first item or raw model coordinates as a fallback.
- `confidence` describes matching evidence: `exact` means a unique navigation match, `single` one matching field, `corroborated` multiple agreeing fields, and `none` no usable decision.
- Await `highlightAndSelect` with `verify: true` and the expected label (pass `silent: true, visualDelayMs: 0` when running in background/headless mode). Use `advanceWithVisualFeedback` for navigation (`next` by default; `submit`, `finish`, or `confirm` only when explicitly intended).
- Run `npm test` for offline regression verification and `npm run demo` for the 5-second local interactive playground.
