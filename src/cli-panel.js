/**
 * Web-Vision Interactive Terminal Panel (Inspired by Google Antigravity `agy` CLI)
 *
 * Pure Node.js (zero external npm dependencies) TUI featuring:
 * - Animated ASCII boot sequence (skippable on keypress, disabled on --no-anim / non-TTY)
 * - Live Status Card (Mode, Execution Policy, Pinned/Custom Model, Traffic Light, Server Port)
 * - <10s Zero-Wait Quickstart (`/quickstart` / `--quickstart`): configures Multi-IDE Skills + MCP
 *   immediately with background `llama-server` auto-start and lazy model provisioning
 * - Execution Visibility Prompt (`/execution` / `--execution`): lets users choose between
 *   100% Foreground Live (`always-foreground`), Task-Adaptive (`task-adaptive`), or Headless (`headless`)
 * - Guided Full Setup Wizard (`/setup`): Mode, Execution Policy, Model Selection & Hardware Guardrails
 * - Persistent Slash-Command REPL (`/quickstart`, `/skill`, `/execution`, `/demo`, `/setup`,
 *   `/model`, `/mode`, `/hardware`, `/start`, `/stop`, `/doctor`, `/benchmark`, `/mcp`, `/ide`, `/help`, `/exit`)
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const readline = require('readline');
const { spawn } = require('child_process');

const pkg = require('../package.json');
const { introFrames, introPalette } = require('./intro');
const {
  PROJECT_ROOT,
  OFFICIAL_MODEL,
  normalizeExecutionPolicy,
  hasSavedConfig,
  loadConfig,
  saveConfig,
  toPortablePath
} = require('./config-store');
const {
  evaluateHardwareProfile,
  buildLlamaArgs,
  resolveLlamaBinary,
  saveProfile
} = require('./hardware-detector');
const {
  formatBytes,
  parseModelLinkInput,
  probeRemoteFileSize,
  inspectHuggingFaceRepo,
  scanLocalModelDirectory,
  assessModelCompatibility,
  downloadFileWithProgress,
  installOfficialMoondream
} = require('./model-manager');

const palette = introPalette(process.stdout.getColorDepth?.() ?? 4);
const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  amber: palette.amber,
  gold: palette.gold,
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  brightGreen: '\x1b[92m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  gray: '\x1b[90m',
  white: '\x1b[97m',
  hideCursor: '\x1b[?25l',
  showCursor: '\x1b[?25h',
  clearScreen: '\x1b[2J\x1b[H'
};

const ASCII_LOGO_LINES = [
  ' __        __   _        __     ___     _             ',
  ' \\ \\      / /__| |__     \\ \\   / (_)___(_) ___  _ __  ',
  '  \\ \\ /\\ / / _ \\ \'_ \\ ____\\ \\ / /| / __| |/ _ \\| \'_ \\ ',
  '   \\ V  V /  __/ |_) |_____\\ V / | \\__ \\ | (_) | | | |',
  '    \\_/\\_/ \\___|_.__/       \\_/  |_|___/_|\\___/|_| |_|'
];

const SLASH_COMMANDS = [
  { cmd: '/quickstart', desc: '10-second express onboarding (Multi-IDE Skill + MCP + lazy model auto-start)' },
  { cmd: '/skill', desc: 'Install Web-Vision Skill into Cursor, Claude Code, Codex, Windsurf, Copilot & agy' },
  { cmd: '/execution', desc: 'Choose browser visibility (100% Foreground Live, Task-Adaptive, or Headless)' },
  { cmd: '/demo', desc: 'Launch 5-second local multi-step visual browser playground' },
  { cmd: '/setup', desc: 'Run full guided wizard (Mode, Visibility, Pinned/Custom GGUF, Engine & MCP)' },
  { cmd: '/status', desc: 'Refresh live hardware, execution policy, model, and server dashboard' },
  { cmd: '/model', desc: 'Switch between Official Moondream 2 Q4_K and Custom URL/Directory' },
  { cmd: '/mode', desc: 'Switch between Hybrid Extension Mode and Standalone Local Mode' },
  { cmd: '/hardware', desc: 'Inspect GPU VRAM, CPU threads, RAM reserves & Traffic Light safety' },
  { cmd: '/start', desc: 'Launch hardware-tuned local vision server in background (:5001)' },
  { cmd: '/stop', desc: 'Stop panel-managed or auto-started background vision server' },
  { cmd: '/doctor', desc: 'Run pre-flight diagnostics (Node, Chrome, Engine, Weights, MCP, Skills)' },
  { cmd: '/benchmark', desc: 'Run hardware footprint & 99% token-efficiency benchmark proof' },
  { cmd: '/mcp', desc: 'Sync Chrome DevTools MCP & global multi-IDE agent skills' },
  { cmd: '/ide', desc: 'Show 1-line Skill usage & acquisition commands for all AI IDEs' },
  { cmd: '/clear', desc: 'Clear terminal and redraw panel header' },
  { cmd: '/help', desc: 'List all available slash commands' },
  { cmd: '/exit', desc: 'Gracefully stop managed server and close panel' }
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Checks if local llama-server is currently responding on host:port.
 */
function probeServerOnline(host = '127.0.0.1', port = 5001, timeoutMs = 1000) {
  return new Promise((resolve) => {
    const req = http.get(
      {
        hostname: host,
        port,
        path: '/health',
        timeout: timeoutMs
      },
      (res) => {
        res.resume();
        resolve(res.statusCode >= 200 && res.statusCode < 500);
      }
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

/**
 * Play the blinking eye before the panel or setup wizard takes over.
 */
async function playIntroAnimation(options = {}) {
  const width = Math.max(...ASCII_LOGO_LINES.map(line => line.length)) + 4;
  if (options.noAnim || !process.stdout.isTTY || !process.stdin.isTTY ||
      process.env.TERM === 'dumb' || process.stdout.columns <= width || process.stdout.rows < 10) {
    return;
  }

  let skipped = false;
  const onKeypress = () => {
    skipped = true;
  };

  const canRaw = Boolean(process.stdin.isTTY && typeof process.stdin.setRawMode === 'function');
  const prevRaw = canRaw ? process.stdin.isRaw : false;
  const wasFlowing = process.stdin.readableFlowing;

  try {
    process.stdout.write(ANSI.hideCursor + ANSI.clearScreen);
    if (canRaw) {
      process.stdin.setRawMode(true);
      process.stdin.resume();
      process.stdin.once('data', onKeypress);
    }

    const height = Math.min(16, process.stdout.rows - 1);
    const top = 1 + Math.floor((process.stdout.rows - height) / 2);
    const margin = ' '.repeat(Math.floor((process.stdout.columns - width) / 2));
    for (const { rows, ms } of introFrames(ASCII_LOGO_LINES, width, palette, height)) {
      if (skipped || process.stdout.columns <= width + margin.length || process.stdout.rows < top + height) break;
      const frame = rows.map(row => '\x1b[2K' + margin + row).join('\r\n');
      process.stdout.write(`\x1b[${top};1H` + ANSI.bold + frame + ANSI.reset);
      await sleep(ms);
    }
  } finally {
    if (canRaw) {
      process.stdin.removeListener('data', onKeypress);
      if (!wasFlowing) process.stdin.pause();
      try {
        process.stdin.setRawMode(Boolean(prevRaw));
      } catch (e) {}
    }
    process.stdout.write(ANSI.reset + ANSI.clearScreen + ANSI.showCursor);
  }
}

/**
 * Formats Traffic Light badge with ANSI colors.
 */
function formatTrafficLight(safety) {
  if (!safety) return `${ANSI.gray}UNKNOWN${ANSI.reset}`;
  if (safety.level === 'green') {
    return `${ANSI.brightGreen}${ANSI.bold}● GREEN${ANSI.reset} ${ANSI.green}(Optimal Fit — ~${safety.estimatedRuntimeGb} GB / ${safety.safeBudgetGb} GB safe budget)${ANSI.reset}`;
  }
  if (safety.level === 'yellow') {
    return `${ANSI.yellow}${ANSI.bold}● YELLOW${ANSI.reset} ${ANSI.yellow}(Auto-Throttled — ~${safety.estimatedRuntimeGb} GB / ${safety.safeBudgetGb} GB safe budget)${ANSI.reset}`;
  }
  return `${ANSI.red}${ANSI.bold}● RED${ANSI.reset} ${ANSI.red}(Unsafe for Hardware — ~${safety.estimatedRuntimeGb} GB > ${safety.safeBudgetGb} GB budget)${ANSI.reset}`;
}

/**
 * Formats Execution Visibility Policy badge with ANSI colors.
 */
function formatExecutionPolicyBadge(policy, confirmed = false) {
  const tag = confirmed ? '' : ` ${ANSI.dim}(default — run /execution to customize)${ANSI.reset}`;
  if (policy === 'headless') {
    return `${ANSI.cyan}${ANSI.bold}● HEADLESS / SILENT${ANSI.reset} ${ANSI.gray}(--headless=true | Zero focus steal)${ANSI.reset}${tag}`;
  }
  if (policy === 'task-adaptive') {
    return `${ANSI.gold}${ANSI.bold}● TASK-ADAPTIVE${ANSI.reset} ${ANSI.gray}(Foreground Live or Background/Headless per task)${ANSI.reset}${tag}`;
  }
  return `${ANSI.brightGreen}${ANSI.bold}● 100% FOREGROUND LIVE${ANSI.reset} ${ANSI.gray}(Visible window + #10b981 highlights)${ANSI.reset}${tag}`;
}

/**
 * Prints the agy-style header banner and live system status dashboard.
 */
async function renderDashboardHeader(managedServerProc = null) {
  const cfg = loadConfig();
  const hw = evaluateHardwareProfile();
  const plan = buildLlamaArgs(hw, { config: cfg });
  const llamaBin = resolveLlamaBinary();
  const online = await probeServerOnline(cfg.server.host, cfg.server.port);

  console.log('');
  for (let i = 0; i < ASCII_LOGO_LINES.length; i += 1) {
    console.log(`  ${palette.logo[i]}${ANSI.bold}${ASCII_LOGO_LINES[i]}${ANSI.reset}`);
  }
  console.log(
    `  ${ANSI.bold}Web-Vision CLI v${pkg.version}${ANSI.reset} ${ANSI.gray}| AGPL-3.0 + Apache-2.0 | Multi-IDE Hybrid Vision Skill & Panel${ANSI.reset}`
  );
  console.log(
    `  ${ANSI.gray}────────────────────────────────────────────────────────────────────────────${ANSI.reset}`
  );

  const modeBadge =
    cfg.mode === 'hybrid'
      ? `${ANSI.gold}${ANSI.bold}HYBRID SKILL${ANSI.reset} ${ANSI.gray}(Paired IDE: ${cfg.primaryIde} | Up to 99% token savings)${ANSI.reset}`
      : `${ANSI.white}${ANSI.bold}STANDALONE LOCAL${ANSI.reset} ${ANSI.gray}(100% On-Device | 0 cloud tokens)${ANSI.reset}`;

  const weightsReady =
    plan.resolved.modelExists && (!plan.resolved.isOfficial || plan.resolved.mmprojExists);
  const modelStatus = weightsReady
    ? `${ANSI.brightGreen}[READY]${ANSI.reset}`
    : cfg.server.lazyProvision
    ? `${ANSI.cyan}[LAZY AUTO-DOWNLOAD ON 1ST VLM QUERY]${ANSI.reset}`
    : `${ANSI.yellow}[WEIGHTS NOT DOWNLOADED — run /setup]${ANSI.reset}`;

  const engineStatus = llamaBin
    ? `${ANSI.brightGreen}[INSTALLED]${ANSI.reset} ${ANSI.gray}(${hw.profile.backend.toUpperCase()})${ANSI.reset}`
    : cfg.server.lazyProvision
    ? `${ANSI.cyan}[LAZY AUTO-INSTALL]${ANSI.reset} ${ANSI.gray}(${hw.profile.backend.toUpperCase()})${ANSI.reset}`
    : `${ANSI.yellow}[NOT INSTALLED — run /setup]${ANSI.reset}`;

  const gpuDesc = hw.gpu.primary
    ? `${hw.gpu.primary.name} (${hw.gpu.primary.vramGb > 0 ? hw.gpu.primary.vramGb + ' GB VRAM' : 'Shared'})`
    : `CPU-Only (${hw.system.logicalCores} cores -> ${hw.system.safeThreads} safe threads)`;

  const serverBadge = online
    ? `${ANSI.brightGreen}${ANSI.bold}● ONLINE${ANSI.reset} ${ANSI.gray}(http://${cfg.server.host}:${cfg.server.port}${managedServerProc ? ', managed by panel' : ', background daemon'})${ANSI.reset}`
    : cfg.server.autoStart
    ? `${ANSI.cyan}◐ AUTO-START ON DEMAND${ANSI.reset} ${ANSI.gray}(http://${cfg.server.host}:${cfg.server.port} — or type ${ANSI.white}/start${ANSI.gray})${ANSI.reset}`
    : `${ANSI.gray}○ OFFLINE (type ${ANSI.white}/start${ANSI.gray} to launch local server)${ANSI.reset}`;

  console.log(`  ${ANSI.bold}Mode:${ANSI.reset}       ${modeBadge}`);
  console.log(`  ${ANSI.bold}Execution:${ANSI.reset}  ${formatExecutionPolicyBadge(cfg.executionPolicy, cfg.executionPolicyConfirmed)}`);
  console.log(`  ${ANSI.bold}Model:${ANSI.reset}      ${cfg.model.name} ${modelStatus}`);
  console.log(`  ${ANSI.bold}Hardware:${ANSI.reset}   ${gpuDesc} | RAM: ${hw.system.totalRamGb} GB (${hw.system.freeRamGb} GB free)`);
  console.log(`  ${ANSI.bold}Safety:${ANSI.reset}     ${formatTrafficLight(plan.safety)}`);
  console.log(`  ${ANSI.bold}Engine:${ANSI.reset}     llama.cpp ${engineStatus}`);
  console.log(`  ${ANSI.bold}Server:${ANSI.reset}     ${serverBadge}`);
  console.log(
    `  ${ANSI.gray}────────────────────────────────────────────────────────────────────────────${ANSI.reset}`
  );
  console.log(
    `  ${ANSI.dim}Type ${ANSI.reset}${ANSI.amber}/quickstart${ANSI.reset}${ANSI.dim} (<10s setup), ${ANSI.reset}${ANSI.amber}/skill${ANSI.reset}${ANSI.dim} (install in IDEs), ${ANSI.reset}${ANSI.amber}/demo${ANSI.reset}${ANSI.dim} (live playground), ${ANSI.reset}${ANSI.amber}/help${ANSI.reset}${ANSI.dim} for all.${ANSI.reset}\n`
  );
}

/**
 * Creates a readline wrapper that supports interactive TTY prompts (with slash-command
 * tab completion) AND buffers piped non-TTY stdin lines without losing lines across awaits.
 */
function createPanelReader() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: Boolean(process.stdin.isTTY),
    completer: (line) => {
      const hits = SLASH_COMMANDS.map((c) => c.cmd).filter((c) => c.startsWith(line));
      return [hits.length ? hits : SLASH_COMMANDS.map((c) => c.cmd), line];
    }
  });

  const bufferedLines = [];
  const waitingResolvers = [];
  let closed = false;

  if (!process.stdin.isTTY) {
    rl.on('line', (line) => {
      if (waitingResolvers.length > 0) {
        const nextResolve = waitingResolvers.shift();
        nextResolve(String(line || '').trim());
      } else {
        bufferedLines.push(String(line || '').trim());
      }
    });
  }

  rl.on('close', () => {
    closed = true;
    while (waitingResolvers.length > 0) {
      const nextResolve = waitingResolvers.shift();
      nextResolve(null);
    }
  });

  return {
    rl,
    isClosed: () => closed,
    close: () => {
      if (!closed) rl.close();
    },
    ask: (promptText) => {
      if (!process.stdin.isTTY) {
        if (bufferedLines.length > 0) {
          process.stdout.write(promptText);
          const next = bufferedLines.shift();
          process.stdout.write(`${next}\n`);
          return Promise.resolve(next);
        }
        if (closed) {
          return Promise.resolve(null);
        }
        process.stdout.write(promptText);
        return new Promise((resolve) => {
          waitingResolvers.push(resolve);
        });
      }

      if (closed) return Promise.resolve(null);
      return new Promise((resolve) => {
        const onClose = () => resolve(null);
        rl.once('close', onClose);
        rl.question(promptText, (answer) => {
          rl.removeListener('close', onClose);
          resolve(String(answer || '').trim());
        });
      });
    }
  };
}

/**
 * Helper to ask a single prompt question on a panel reader (or raw readline).
 */
function askLine(readerOrRl, promptText) {
  if (readerOrRl && typeof readerOrRl.ask === 'function') {
    return readerOrRl.ask(promptText);
  }
  return new Promise((resolve) => {
    readerOrRl.question(promptText, (answer) => {
      resolve(String(answer || '').trim());
    });
  });
}

/**
 * Prompts the user in Terminal to select how browser execution should operate:
 *   1. 100% Foreground Live (`always-foreground`)
 *   2. Task-Adaptive (`task-adaptive`)
 *   3. Headless / Silent (`headless`)
 */
async function promptExecutionPolicy(rl, options = {}) {
  const cfg = loadConfig();
  if (options.presetPolicy) {
    const normalized = normalizeExecutionPolicy(options.presetPolicy, 'always-foreground');
    saveConfig({ executionPolicy: normalized, executionPolicyConfirmed: true });
    const { syncMcpForPolicy } = require('../scripts/setup-skill');
    syncMcpForPolicy(normalized, { quiet: true });
    return normalized;
  }

  console.log(`\n${ANSI.amber}${ANSI.bold}── Browser Execution Visibility Policy ─────────────────────────────────────${ANSI.reset}`);
  console.log(`  How would you like Web-Vision browser tasks to run?`);
  console.log(
    `    ${ANSI.brightGreen}[1]${ANSI.reset} ${ANSI.bold}100% Foreground Live (Recommended)${ANSI.reset} — Always open Chrome visible & focused`
  );
  console.log(`        on your screen with luminous ${ANSI.green}#10b981${ANSI.reset} green selection highlights.`);
  console.log(
    `    ${ANSI.gold}[2]${ANSI.reset} ${ANSI.bold}Task-Adaptive (Depends on the Task)${ANSI.reset} — Decide or ask per task whether to run`
  );
  console.log(`        in Foreground Live (for interactive QA/forms) or Background/Headless.`);
  console.log(
    `    ${ANSI.cyan}[3]${ANSI.reset} ${ANSI.bold}Headless / Silent Mode${ANSI.reset} — Always run silently in background (${ANSI.dim}--headless=true${ANSI.reset})`
  );
  console.log(`        without stealing window focus.`);

  const defaultNum =
    cfg.executionPolicy === 'task-adaptive' ? '2' : cfg.executionPolicy === 'headless' ? '3' : '1';
  const ans = await askLine(rl, `\n  Choose execution policy [1/2/3] (default: ${defaultNum}): `);
  const chosen = normalizeExecutionPolicy(ans || defaultNum, cfg.executionPolicy);

  saveConfig({ executionPolicy: chosen, executionPolicyConfirmed: true });
  const { syncMcpForPolicy } = require('../scripts/setup-skill');
  syncMcpForPolicy(chosen, { quiet: true });

  console.log(`  ${ANSI.brightGreen}[OK] Execution policy saved: ${chosen.toUpperCase()}${ANSI.reset}`);
  return chosen;
}

/**
 * Interactive Multi-IDE Skill Installer Wizard (/skill).
 */
async function runSkillInstallWizard(rl, options = {}) {
  const { setupSkill } = require('../scripts/setup-skill');
  const cfg = loadConfig();

  console.log(`\n${ANSI.amber}${ANSI.bold}── Multi-IDE Portable Skill Installer ──────────────────────────────────────${ANSI.reset}`);
  console.log(`  Installs Web-Vision Skill + Chrome DevTools MCP for:`);
  console.log(`  ${ANSI.white}Cursor • Claude Code • OpenAI Codex • Windsurf • VS Code Copilot • Antigravity${ANSI.reset}\n`);
  console.log(`    ${ANSI.brightGreen}[1]${ANSI.reset} ${ANSI.bold}Global Installation (Recommended)${ANSI.reset} — Available automatically across ALL projects`);
  console.log(`    ${ANSI.gold}[2]${ANSI.reset} ${ANSI.bold}Specific Project Directory${ANSI.reset} — Install into a single repository path`);
  console.log(`    ${ANSI.cyan}[3]${ANSI.reset} ${ANSI.bold}Both Global + Specific Project${ANSI.reset}`);

  const scopeChoice = await askLine(rl, `\n  Select scope [1/2/3] (default: 1 - Global): `);
  let scope = 'global';
  let projectDir = process.cwd();

  if (scopeChoice === '2' || scopeChoice === '3') {
    scope = scopeChoice === '2' ? 'project' : 'both';
    const rawDir = await askLine(rl, `  Target project directory (Enter for "${projectDir}"): `);
    if (rawDir) {
      projectDir = path.resolve(rawDir.trim().replace(/^["']|["']$/g, ''));
    }
  }

  let policy = cfg.executionPolicy;
  if (!cfg.executionPolicyConfirmed) {
    policy = await promptExecutionPolicy(rl, options);
  }

  return setupSkill({
    scope,
    projectDir,
    ide: options.ide || 'all',
    executionPolicy: policy
  });
}

/**
 * <10-Second Zero-Wait Quickstart Flow (/quickstart or --quickstart).
 */
async function runQuickstartWizard(rl, options = {}) {
  console.log(`\n${ANSI.gold}${ANSI.bold}============================================================================${ANSI.reset}`);
  console.log(`${ANSI.gold}${ANSI.bold}  WEB-VISION v${pkg.version} — 10-SECOND ZERO-WAIT QUICKSTART${ANSI.reset}`);
  console.log(`${ANSI.gold}${ANSI.bold}============================================================================${ANSI.reset}`);

  const hw = evaluateHardwareProfile();
  saveProfile(hw);
  const plan = buildLlamaArgs(hw);
  const gpuSummary = hw.gpu.primary
    ? `[${hw.gpu.primary.vendor}] ${hw.gpu.primary.name} (${hw.gpu.primary.vramGb} GB VRAM)`
    : `CPU-Only (${hw.system.logicalCores} threads -> ${hw.system.safeThreads} safe workers)`;

  console.log(`\n  ${ANSI.bold}Hardware:${ANSI.reset} ${gpuSummary} | RAM: ${hw.system.totalRamGb} GB`);
  console.log(`  ${ANSI.bold}Backend:${ANSI.reset}  ${ANSI.green}${hw.profile.backend.toUpperCase()}${ANSI.reset} | Safety: ${formatTrafficLight(plan.safety)}`);

  const policy = options.autoYes && !options.presetPolicy
    ? (saveConfig({ executionPolicy: 'always-foreground', executionPolicyConfirmed: true }).executionPolicy)
    : await promptExecutionPolicy(rl, { presetPolicy: options.presetPolicy });

  saveConfig({
    mode: 'hybrid',
    executionPolicy: policy,
    executionPolicyConfirmed: true,
    server: {
      autoStart: true,
      lazyProvision: true
    }
  });

  const { setupSkill } = require('../scripts/setup-skill');
  const scope = options.scope || (options.projectDir ? 'both' : 'global');
  console.log('');
  setupSkill({
    scope,
    projectDir: options.projectDir || process.cwd(),
    ide: options.ide || 'all',
    executionPolicy: policy
  });

  console.log(`\n${ANSI.brightGreen}${ANSI.bold}✓ Ready in seconds! No 1.7 GB wait or manual prompt required.${ANSI.reset}`);
  console.log(`  • ${ANSI.bold}Watch 5s Live Demo:${ANSI.reset}   run ${ANSI.amber}npm run demo${ANSI.reset}`);
  console.log(`  • ${ANSI.bold}Use in Any AI IDE:${ANSI.reset}    open Cursor, Claude Code, Codex, Windsurf, Copilot, or Antigravity`);
  console.log(`                          and ask: ${ANSI.green}"Use web-vision to test https://example.com"${ANSI.reset}`);
  console.log(`  • ${ANSI.bold}Zero Extra Terminal:${ANSI.reset}  ${ANSI.dim}llama-server (:5001) & Moondream 2 Q4_K auto-start on first visual step.${ANSI.reset}\n`);
}

/**
 * Prints ready-to-use Skill acquisition & 1-line usage instructions for AI coding IDEs.
 */
function printIdeCopyPasteInstructions() {
  const cfg = loadConfig();

  console.log(`\n${ANSI.amber}${ANSI.bold}============================================================================${ANSI.reset}`);
  console.log(`${ANSI.amber}${ANSI.bold}  MULTI-IDE SKILL ACQUISITION & 1-LINE USAGE (ZERO GIANT PROMPT)${ANSI.reset}`);
  console.log(`${ANSI.amber}${ANSI.bold}============================================================================${ANSI.reset}\n`);

  console.log(`${ANSI.bold}1. Acquire Web-Vision as a Portable Skill in Any IDE (< 10 Seconds)${ANSI.reset}`);
  console.log(`${ANSI.gray}   (Supports Cursor, Claude Code, OpenAI Codex, Windsurf, VS Code Copilot & Antigravity)${ANSI.reset}\n`);
  console.log(`${ANSI.green}----------------------------------------------------------------------------${ANSI.reset}`);
  console.log(
    [
      '# Option A — Universal Agent Skills CLI:',
      'npx skills add Alves404/Web-Vision',
      '',
      '# Option B — Native Multi-IDE Quickstart (Global Skill + Non-Destructive MCP):',
      'npx github:Alves404/Web-Vision --quickstart',
      '',
      '# (For OpenAI Codex project-scoped TOML pairing, see docs/CODEX.md or run npm run setup:codex)'
    ].join('\n')
  );
  console.log(`${ANSI.green}----------------------------------------------------------------------------${ANSI.reset}\n`);

  console.log(`${ANSI.bold}2. Run Visual Browser QA in 1 Sentence (No 20-Line Prompt Needed!)${ANSI.reset}`);
  console.log(
    `${ANSI.gray}   (Policy: ${cfg.executionPolicy.toUpperCase()} | Auto-Start Endpoint: http://${cfg.server.host}:${cfg.server.port})${ANSI.reset}\n`
  );
  console.log(`${ANSI.gold}----------------------------------------------------------------------------${ANSI.reset}`);
  console.log(
    [
      '• Cursor / Antigravity / Windsurf / VS Code Copilot:',
      '  "Use web-vision to test and complete the multi-step workflow at https://target-url.example"',
      '',
      '• Claude Code:',
      '  "/web-vision Complete and verify the registration flow at https://target-url.example"',
      '',
      '• OpenAI Codex:',
      '  "Use $web-vision to verify the interactive form at https://target-url.example"'
    ].join('\n')
  );
  console.log(`${ANSI.gold}----------------------------------------------------------------------------${ANSI.reset}\n`);
}

/**
 * Handles the Hardware Safety Traffic Light confirmation flow during custom or pinned model selection.
 * Returns { approved: boolean, forcedOverride: boolean, switchToOfficial: boolean }.
 */
async function confirmHardwareSafety(rl, modelTitle, safety, cliForce = false) {
  console.log(`\n  ${ANSI.bold}Hardware Compatibility Check for:${ANSI.reset} ${modelTitle}`);
  console.log(`  - Verdict:             ${formatTrafficLight(safety)}`);
  console.log(`  - Details:             ${safety.reason}`);
  console.log(`  - Guidance:            ${safety.recommendation}`);

  if (!safety.blocked) {
    return { approved: true, forcedOverride: false, switchToOfficial: false };
  }

  if (cliForce) {
    console.log(
      `\n  ${ANSI.yellow}[!] --force flag active: bypassing RED hardware safety block at user's risk.${ANSI.reset}`
    );
    return { approved: true, forcedOverride: true, switchToOfficial: false };
  }

  console.log(`\n  ${ANSI.red}${ANSI.bold}┌──────────────────────────────────────────────────────────────────────┐${ANSI.reset}`);
  console.log(`  ${ANSI.red}${ANSI.bold}│  HARDWARE PROTECTION ACTIVE — MODEL BLOCKED BY DEFAULT               │${ANSI.reset}`);
  console.log(`  ${ANSI.red}${ANSI.bold}│  Loading this model risks freezing your OS, browser, or GPU driver.  │${ANSI.reset}`);
  console.log(`  ${ANSI.red}${ANSI.bold}└──────────────────────────────────────────────────────────────────────┘${ANSI.reset}`);
  console.log(`  Choose how to proceed:`);
  console.log(
    `    ${ANSI.brightGreen}[1]${ANSI.reset} Switch to Official Pinned Moondream 2 Q4_K (~877 MB text + ~868 MB mmproj) ${ANSI.green}(Recommended)${ANSI.reset}`
  );
  console.log(`    ${ANSI.amber}[2]${ANSI.reset} Cancel and choose a smaller custom model`);
  console.log(
    `    ${ANSI.red}[3]${ANSI.reset} Advanced Override — Confirm ${ANSI.bold}FORCE${ANSI.reset} to assume full hardware freeze risk`
  );

  const choice = await askLine(rl, `\n  Select option [1/2/3] (default: 1): `);
  if (!choice || choice === '1') {
    return { approved: false, forcedOverride: false, switchToOfficial: true };
  }
  if (choice === '3') {
    const confirmWord = await askLine(
      rl,
      `  ${ANSI.red}Type FORCE in uppercase to bypass hardware protection: ${ANSI.reset}`
    );
    if (confirmWord === 'FORCE') {
      console.log(`  ${ANSI.yellow}[!] Hardware guardrail overridden by explicit user confirmation.${ANSI.reset}`);
      return { approved: true, forcedOverride: true, switchToOfficial: false };
    }
    console.log(`  ${ANSI.gray}Confirmation did not match FORCE. Keeping hardware protection active.${ANSI.reset}`);
  }

  return { approved: false, forcedOverride: false, switchToOfficial: false };
}

/**
 * Interactive Model Selection Flow (/model and Step 3 of /setup):
 */
async function runModelSelectionWizard(rl, hwProfile, options = {}) {
  const cliForce = Boolean(options.force);

  console.log(`\n${ANSI.amber}${ANSI.bold}── Local Vision AI Model Configuration ─────────────────────────────────────${ANSI.reset}`);
  console.log(`  Official Pinned Default Stack (High QA accuracy, ultra-low < 2.2 GB RAM/VRAM):`);
  console.log(`    • Text Model:       ${ANSI.green}models/${OFFICIAL_MODEL.textFilename}${ANSI.reset} (~877 MB, ${OFFICIAL_MODEL.textOriginRepo})`);
  console.log(`    • Vision Projector: ${ANSI.green}models/${OFFICIAL_MODEL.mmprojFilename}${ANSI.reset} (~868 MB, ${OFFICIAL_MODEL.mmprojOriginRepo})`);
  console.log(`    • Chat Template:    ${ANSI.green}${OFFICIAL_MODEL.templateRelPath}${ANSI.reset}\n`);

  const hasCustomAns = await askLine(
    rl,
    `  Do you already have a preferred local AI model (GGUF) to use instead? [y/N]: `
  );
  const wantsCustom = /^y(?:es)?$/i.test(hasCustomAns);

  if (!wantsCustom) {
    const officialSafety = assessModelCompatibility(
      OFFICIAL_MODEL.approxTextBytes,
      OFFICIAL_MODEL.approxMmprojBytes,
      hwProfile
    );
    const gate = await confirmHardwareSafety(rl, OFFICIAL_MODEL.name, officialSafety, cliForce);
    if (!gate.approved && !gate.switchToOfficial) {
      console.log(`  ${ANSI.yellow}[!] Model setup skipped.${ANSI.reset}`);
      return null;
    }

    const dlNow = await askLine(
      rl,
      `\n  Download weights now? (Select "n" for instant setup — weights auto-download on 1st VLM query) [y/N]: `
    );
    if (/^y(?:es)?$/i.test(dlNow)) {
      return installOfficialMoondream({ forcedOverride: gate.forcedOverride });
    }

    const saved = saveConfig({
      model: {
        source: OFFICIAL_MODEL.id,
        name: OFFICIAL_MODEL.name,
        modelPath: OFFICIAL_MODEL.textRelPath,
        mmprojPath: OFFICIAL_MODEL.mmprojRelPath,
        chatTemplatePath: OFFICIAL_MODEL.templateRelPath,
        customUrl: null,
        customMmprojUrl: null,
        customDirectory: null,
        forcedOverride: gate.forcedOverride
      }
    });
    console.log(`  ${ANSI.green}[OK] Pinned Moondream 2 Q4_K configured (Lazy on-demand download active).${ANSI.reset}`);
    return { config: saved };
  }

  // User answered YES -> Ask Link vs Local Directory
  console.log(`\n  How would you like to provide your local AI model?`);
  console.log(`    ${ANSI.gold}[1]${ANSI.reset} Paste a download link (Direct .gguf URL or Hugging Face repository link)`);
  console.log(`    ${ANSI.gold}[2]${ANSI.reset} Paste a local directory or .gguf file path already on this computer`);
  console.log(`    ${ANSI.gray}[3]${ANSI.reset} Use the Official Pinned Moondream 2 Q4_K stack instead`);

  const sourceChoice = await askLine(rl, `\n  Select option [1/2/3] (default: 1): `);
  if (sourceChoice === '3') {
    return installOfficialMoondream({ forcedOverride: false });
  }

  if (sourceChoice === '2') {
    const rawDir = await askLine(
      rl,
      `  Paste the local directory or .gguf file path: `
    );
    let scan;
    try {
      scan = scanLocalModelDirectory(rawDir);
    } catch (err) {
      console.log(`  ${ANSI.red}[ERROR] ${err.message}${ANSI.reset}`);
      return null;
    }

    if (scan.models.length === 0) {
      console.log(`  ${ANSI.red}[ERROR] No .gguf model files found in "${scan.baseDir}".${ANSI.reset}`);
      return null;
    }

    const selectedProjector = scan.projectors[0] || null;
    const projBytes = selectedProjector ? selectedProjector.sizeBytes : 0;

    let chosenModel = scan.models[0];
    if (scan.models.length > 1 && !scan.explicitModelFile) {
      console.log(`\n  Found ${scan.models.length} GGUF models in "${scan.baseDir}":`);
      scan.models.forEach((m, idx) => {
        const verdict = assessModelCompatibility(m.sizeBytes, projBytes, hwProfile);
        const tag =
          verdict.level === 'green'
            ? `${ANSI.green}[GREEN]${ANSI.reset}`
            : verdict.level === 'yellow'
            ? `${ANSI.yellow}[YELLOW]${ANSI.reset}`
            : `${ANSI.red}[RED - HEAVY]${ANSI.reset}`;
        console.log(`    [${idx + 1}] ${m.filename} (${m.sizeLabel}) ${tag}`);
      });
      const pickIdx = parseInt(
        await askLine(rl, `  Select model number [1-${scan.models.length}] (default: 1): `),
        10
      );
      if (Number.isFinite(pickIdx) && pickIdx >= 1 && pickIdx <= scan.models.length) {
        chosenModel = scan.models[pickIdx - 1];
      }
    }

    if (selectedProjector) {
      console.log(`  ${ANSI.green}[+] Auto-detected vision projector: ${selectedProjector.filename} (${selectedProjector.sizeLabel})${ANSI.reset}`);
    }
    const selectedTemplate = scan.templates[0] || null;
    if (selectedTemplate) {
      console.log(`  ${ANSI.green}[+] Auto-detected chat template: ${selectedTemplate.filename}${ANSI.reset}`);
    }

    const safety = assessModelCompatibility(chosenModel.sizeBytes, projBytes, hwProfile);
    const gate = await confirmHardwareSafety(rl, chosenModel.filename, safety, cliForce);
    if (gate.switchToOfficial) {
      return installOfficialMoondream({ forcedOverride: false });
    }
    if (!gate.approved) {
      return null;
    }

    const saved = saveConfig({
      model: {
        source: 'custom-directory',
        name: chosenModel.filename,
        modelPath: toPortablePath(chosenModel.fullPath, PROJECT_ROOT),
        mmprojPath: selectedProjector ? toPortablePath(selectedProjector.fullPath, PROJECT_ROOT) : null,
        chatTemplatePath: selectedTemplate ? toPortablePath(selectedTemplate.fullPath, PROJECT_ROOT) : null,
        customUrl: null,
        customMmprojUrl: null,
        customDirectory: scan.baseDir,
        forcedOverride: gate.forcedOverride
      }
    });

    console.log(`  ${ANSI.brightGreen}[OK] Linked local model: ${chosenModel.fullPath}${ANSI.reset}`);
    return { config: saved };
  }

  // Option 1: Download Link (Direct .gguf or Hugging Face repo)
  const rawUrl = await askLine(
    rl,
    `  Paste the model download link (.gguf URL or Hugging Face repo): `
  );

  let parsedLink;
  try {
    parsedLink = parseModelLinkInput(rawUrl);
  } catch (err) {
    console.log(`  ${ANSI.red}[ERROR] ${err.message}${ANSI.reset}`);
    return null;
  }

  let targetModelUrl = null;
  let targetModelFilename = null;
  let targetModelBytes = 0;
  let targetMmprojUrl = null;
  let targetMmprojFilename = null;
  let targetMmprojBytes = 0;

  if (parsedLink.kind === 'hf-repo') {
    console.log(`  ${ANSI.amber}[*] Inspecting Hugging Face repository "${parsedLink.repoId}"...${ANSI.reset}`);
    let repoInfo;
    try {
      repoInfo = await inspectHuggingFaceRepo(parsedLink.repoId, parsedLink.branch || 'main');
    } catch (err) {
      console.log(`  ${ANSI.red}[ERROR] Could not query Hugging Face repo: ${err.message}${ANSI.reset}`);
      return null;
    }

    if (repoInfo.models.length === 0) {
      console.log(`  ${ANSI.red}[ERROR] No .gguf model files found in ${parsedLink.repoId}.${ANSI.reset}`);
      return null;
    }

    if (repoInfo.projectors.length > 0) {
      const proj = repoInfo.projectors[0];
      targetMmprojUrl = proj.url;
      targetMmprojFilename = proj.filename;
      targetMmprojBytes = proj.sizeBytes;
      console.log(`  ${ANSI.green}[+] Found vision projector in repo: ${proj.filename} (${proj.sizeLabel})${ANSI.reset}`);
    }

    console.log(`\n  Available GGUF quantizations in ${parsedLink.repoId}:`);
    repoInfo.models.forEach((m, idx) => {
      const verdict = assessModelCompatibility(m.sizeBytes, targetMmprojBytes, hwProfile);
      const tag =
        verdict.level === 'green'
          ? `${ANSI.green}[GREEN - Safe]${ANSI.reset}`
          : verdict.level === 'yellow'
          ? `${ANSI.yellow}[YELLOW - Auto-Throttled]${ANSI.reset}`
          : `${ANSI.red}[RED - Exceeds Safe Hardware Budget]${ANSI.reset}`;
      console.log(`    [${idx + 1}] ${m.filename} (${m.sizeLabel}) ${tag}`);
    });

    const pickStr = await askLine(
      rl,
      `\n  Select quantization [1-${repoInfo.models.length}] (default: 1): `
    );
    const pickIdx = parseInt(pickStr, 10);
    const chosen =
      Number.isFinite(pickIdx) && pickIdx >= 1 && pickIdx <= repoInfo.models.length
        ? repoInfo.models[pickIdx - 1]
        : repoInfo.models[0];

    targetModelUrl = chosen.url;
    targetModelFilename = chosen.filename;
    targetModelBytes = chosen.sizeBytes;
  } else {
    targetModelUrl = parsedLink.url;
    targetModelFilename = parsedLink.filename;
    console.log(`  ${ANSI.amber}[*] Probing remote model size before downloading...${ANSI.reset}`);
    const probe = await probeRemoteFileSize(targetModelUrl);
    targetModelBytes = probe.sizeBytes || 0;
    console.log(
      `  ${ANSI.gray}    Detected size: ${targetModelBytes > 0 ? formatBytes(targetModelBytes) : 'Unknown (chunked stream)'}${ANSI.reset}`
    );

    const optMmproj = await askLine(
      rl,
      `  Optional: Paste vision projector (mmproj .gguf) URL, or press Enter if none: `
    );
    if (optMmproj) {
      const parsedProj = parseModelLinkInput(optMmproj);
      if (parsedProj.kind === 'direct-url') {
        targetMmprojUrl = parsedProj.url;
        targetMmprojFilename = parsedProj.filename;
        const projProbe = await probeRemoteFileSize(targetMmprojUrl);
        targetMmprojBytes = projProbe.sizeBytes || 0;
      }
    }
  }

  const safety = assessModelCompatibility(targetModelBytes, targetMmprojBytes, hwProfile);
  const gate = await confirmHardwareSafety(rl, targetModelFilename, safety, cliForce);
  if (gate.switchToOfficial) {
    return installOfficialMoondream({ forcedOverride: false });
  }
  if (!gate.approved) {
    return null;
  }

  const modelsDir = path.join(PROJECT_ROOT, 'models');
  const destModelPath = path.join(modelsDir, targetModelFilename);
  let destMmprojPath = null;

  console.log(`\n  ${ANSI.amber}[>] Downloading custom model into models/${targetModelFilename}...${ANSI.reset}`);
  await downloadFileWithProgress(targetModelUrl, destModelPath, { label: targetModelFilename });

  if (targetMmprojUrl && targetMmprojFilename) {
    destMmprojPath = path.join(modelsDir, targetMmprojFilename);
    console.log(`  ${ANSI.amber}[>] Downloading vision projector into models/${targetMmprojFilename}...${ANSI.reset}`);
    await downloadFileWithProgress(targetMmprojUrl, destMmprojPath, { label: targetMmprojFilename });
  }

  const saved = saveConfig({
    model: {
      source: 'custom-url',
      name: targetModelFilename,
      modelPath: toPortablePath(destModelPath, PROJECT_ROOT),
      mmprojPath: destMmprojPath ? toPortablePath(destMmprojPath, PROJECT_ROOT) : null,
      chatTemplatePath: null,
      customUrl: targetModelUrl,
      customMmprojUrl: targetMmprojUrl,
      customDirectory: null,
      forcedOverride: gate.forcedOverride
    }
  });

  console.log(`  ${ANSI.brightGreen}[OK] Custom model downloaded and verified: ${destModelPath}${ANSI.reset}`);
  return { config: saved };
}

/**
 * Full Guided Onboarding Wizard (/setup or --setup).
 */
async function runSetupWizard(rl, options = {}) {
  console.log(`\n${ANSI.gold}${ANSI.bold}============================================================================${ANSI.reset}`);
  console.log(`${ANSI.gold}${ANSI.bold}  WEB-VISION v${pkg.version} — INTERACTIVE HYBRID & HARDWARE SETUP WIZARD${ANSI.reset}`);
  console.log(`${ANSI.gold}${ANSI.bold}============================================================================${ANSI.reset}`);

  // 1. Hardware Scan
  const hw = evaluateHardwareProfile();
  saveProfile(hw);
  const gpuSummary = hw.gpu.primary
    ? `[${hw.gpu.primary.vendor}] ${hw.gpu.primary.name} (${hw.gpu.primary.vramGb} GB VRAM)`
    : `CPU-Only (${hw.system.cpuModel})`;

  console.log(`\n${ANSI.bold}Step 1/5 — Detected Host Hardware:${ANSI.reset}`);
  console.log(`  • OS / Arch:   ${hw.system.platform} (${hw.system.arch})`);
  console.log(`  • Processor:   ${hw.system.cpuModel} (${hw.system.logicalCores} threads -> ${hw.system.safeThreads} safe workers)`);
  console.log(`  • Memory:      ${hw.system.totalRamGb} GB RAM (${hw.system.freeRamGb} GB free)`);
  console.log(`  • Accelerator: ${gpuSummary}`);
  console.log(`  • Assigned:    ${ANSI.white}${hw.profile.tierName}${ANSI.reset} [Backend: ${ANSI.green}${hw.profile.backend.toUpperCase()}${ANSI.reset}]`);

  // 2. Mode Selection (Hybrid vs Standalone)
  console.log(`\n${ANSI.bold}Step 2/5 — Select Operation Mode:${ANSI.reset}`);
  console.log(
    `  ${ANSI.gold}[1]${ANSI.reset} ${ANSI.bold}Hybrid Skill Mode (Recommended)${ANSI.reset} — Acts as a portable local visual Skill for your`
  );
  console.log(`      primary AI IDE (Cursor, Claude Code, Codex, Windsurf, Copilot, Antigravity).`);
  console.log(`      ${ANSI.green}Eliminates cloud image uploads for up to 99% token savings.${ANSI.reset}`);
  console.log(
    `  ${ANSI.white}[2]${ANSI.reset} ${ANSI.bold}Standalone Local Mode${ANSI.reset} — 100% self-hosted local vision execution (0 cloud tokens).`
  );

  const modeAns = await askLine(rl, `\n  Choose mode [1/2] (default: 1 - Hybrid): `);
  const selectedMode = modeAns === '2' ? 'standalone' : 'hybrid';
  let selectedIde = 'antigravity';

  if (selectedMode === 'hybrid') {
    console.log(`\n  Which primary AI Coding IDE / CLI do you use most? (Skill installs globally for all)`);
    console.log(`    [1] Google Antigravity IDE / agy CLI`);
    console.log(`    [2] Cursor`);
    console.log(`    [3] Claude Code`);
    console.log(`    [4] Windsurf`);
    console.log(`    [5] VS Code (GitHub Copilot)`);
    console.log(`    [6] OpenAI Codex (CLI / IDE)`);
    const ideAns = await askLine(rl, `  Select primary IDE [1-6] (default: 1): `);
    const ideMap = {
      '1': 'antigravity',
      '2': 'cursor',
      '3': 'claude-code',
      '4': 'windsurf',
      '5': 'vscode-copilot',
      '6': 'codex'
    };
    selectedIde = ideMap[ideAns] || 'antigravity';
  }

  saveConfig({ mode: selectedMode, primaryIde: selectedIde });

  // 3. Execution Visibility Policy
  console.log(`\n${ANSI.bold}Step 3/5 — Browser Execution Visibility:${ANSI.reset}`);
  const chosenPolicy = await promptExecutionPolicy(rl, options);

  // 4. Local AI Model Selection
  console.log(`\n${ANSI.bold}Step 4/5 — Local Vision AI Model Selection:${ANSI.reset}`);
  await runModelSelectionWizard(rl, hw, options);

  // 5. Engine & Hybrid Multi-IDE Skill Provisioning
  console.log(`\n${ANSI.bold}Step 5/5 — Multi-IDE Skill, MCP & Inference Engine Setup:${ANSI.reset}`);
  if (selectedMode === 'hybrid') {
    const { setupMcp } = require('../scripts/setup-mcp');
    setupMcp(selectedIde, { executionPolicy: chosenPolicy, allIdes: selectedIde !== 'codex' });
  }

  const existingBin = resolveLlamaBinary();
  if (existingBin) {
    console.log(`  ${ANSI.brightGreen}[OK] llama-server engine already available at: ${existingBin}${ANSI.reset}`);
  } else {
    const installEngAns = await askLine(
      rl,
      `  Install llama.cpp engine (${hw.profile.backend.toUpperCase()}) now? (Enter "n" for lazy on-demand install) [y/N]: `
    );
    if (/^y(?:es)?$/i.test(installEngAns)) {
      const { setupEngine } = require('../scripts/setup-engine');
      await setupEngine({ backend: hw.profile.backend });
    } else {
      console.log(`  ${ANSI.cyan}[OK] Lazy engine auto-install enabled (will provision automatically on first VLM call).${ANSI.reset}`);
    }
  }

  console.log(`\n${ANSI.brightGreen}${ANSI.bold}✓ Setup complete! Configuration saved to config/web-vision.json.${ANSI.reset}`);
  console.log(`  • Live 5s playground:  type ${ANSI.amber}/demo${ANSI.reset} (or run ${ANSI.amber}npm run demo${ANSI.reset})`);
  console.log(`  • IDE 1-line usage:    type ${ANSI.amber}/ide${ANSI.reset}\n`);
}

/**
 * Interactive persistent REPL session (`web-vision ❯`).
 */
async function startInteractivePanel(options = {}) {
  await playIntroAnimation({ noAnim: options.noAnim });

  let managedServer = null;

  const stopManagedServer = () => {
    if (managedServer && !managedServer.killed) {
      try {
        managedServer.kill('SIGTERM');
      } catch (e) {}
      managedServer = null;
    }
  };

  process.on('exit', stopManagedServer);

  const reader = createPanelReader();

  await renderDashboardHeader(managedServer);

  // If first run (no config/web-vision.json yet), offer 10s Quickstart right away
  if (!hasSavedConfig() && process.stdin.isTTY) {
    console.log(`  ${ANSI.gold}${ANSI.bold}[First Run Detected]${ANSI.reset} Choose how to start:`);
    console.log(`    ${ANSI.brightGreen}[1]${ANSI.reset} ${ANSI.bold}10-Second Quickstart (Recommended)${ANSI.reset} — Instant Multi-IDE Skill + MCP (lazy 1.7 GB weights)`);
    console.log(`    ${ANSI.amber}[2]${ANSI.reset} ${ANSI.bold}Full Guided Setup${ANSI.reset} — Configure custom GGUF / download weights upfront`);
    console.log(`    ${ANSI.gray}[3]${ANSI.reset} Skip directly to CLI Panel`);
    const runFirst = await askLine(reader, `\n  Select option [1/2/3] (default: 1 - Quickstart): `);
    if (runFirst === '2') {
      await runSetupWizard(reader, options);
    } else if (!runFirst || runFirst === '1') {
      await runQuickstartWizard(reader, options);
    }
  }

  let running = true;
  while (running) {
    const cfg = loadConfig();
    const modeTag = cfg.mode === 'hybrid' ? `${ANSI.amber}hybrid${ANSI.reset}` : `${ANSI.white}local${ANSI.reset}`;
    const raw = await askLine(reader, `${ANSI.bold}web-vision${ANSI.reset} (${modeTag}) ${ANSI.gold}❯${ANSI.reset} `);
    if (raw === null) {
      stopManagedServer();
      break;
    }
    const cmdLine = raw.trim();
    if (!cmdLine) continue;

    const [cmdRaw, ...cmdArgs] = cmdLine.split(/\s+/);
    const cmd = cmdRaw.startsWith('/') ? cmdRaw.toLowerCase() : `/${cmdRaw.toLowerCase()}`;

    try {
      switch (cmd) {
        case '/help':
        case '/?': {
          console.log(`\n${ANSI.bold}Available Slash Commands:${ANSI.reset}`);
          for (const item of SLASH_COMMANDS) {
            console.log(`  ${ANSI.gold}${item.cmd.padEnd(14)}${ANSI.reset} ${item.desc}`);
          }
          console.log('');
          break;
        }

        case '/status': {
          await renderDashboardHeader(managedServer);
          break;
        }

        case '/clear': {
          if (process.stdout.isTTY) process.stdout.write(ANSI.clearScreen);
          await renderDashboardHeader(managedServer);
          break;
        }

        case '/quickstart': {
          await runQuickstartWizard(reader, {
            presetPolicy: cmdArgs[0] || null
          });
          break;
        }

        case '/skill': {
          await runSkillInstallWizard(reader);
          break;
        }

        case '/execution':
        case '/visibility': {
          await promptExecutionPolicy(reader, {
            presetPolicy: cmdArgs[0] || null
          });
          console.log('');
          break;
        }

        case '/demo': {
          const { launchPlaygroundDemo } = require('../scripts/demo');
          await launchPlaygroundDemo({ keepOpenMs: 25000 });
          break;
        }

        case '/setup': {
          await runSetupWizard(reader, { force: options.force || cmdArgs.includes('--force') });
          break;
        }

        case '/model': {
          const hw = evaluateHardwareProfile();
          await runModelSelectionWizard(reader, hw, {
            force: options.force || cmdArgs.includes('--force')
          });
          break;
        }

        case '/mode': {
          const nextMode =
            cmdArgs[0] && ['hybrid', 'standalone'].includes(cmdArgs[0].toLowerCase())
              ? cmdArgs[0].toLowerCase()
              : cfg.mode === 'hybrid'
              ? 'standalone'
              : 'hybrid';
          saveConfig({ mode: nextMode });
          console.log(
            `  ${ANSI.brightGreen}[OK] Operation mode switched to: ${nextMode.toUpperCase()}${ANSI.reset}\n`
          );
          if (nextMode === 'hybrid') {
            const { setupMcp } = require('../scripts/setup-mcp');
            setupMcp();
          }
          break;
        }

        case '/hardware': {
          const hw = evaluateHardwareProfile();
          const plan = buildLlamaArgs(hw);
          saveProfile(hw);
          console.log(`\n  ${ANSI.bold}CPU:${ANSI.reset}      ${hw.system.cpuModel} (${hw.system.logicalCores} threads -> ${hw.system.safeThreads} safe workers)`);
          console.log(`  ${ANSI.bold}RAM:${ANSI.reset}      ${hw.system.totalRamGb} GB total (${hw.system.freeRamGb} GB free)`);
          console.log(
            `  ${ANSI.bold}GPU:${ANSI.reset}      ${
              hw.gpu.primary ? `${hw.gpu.primary.name} (${hw.gpu.primary.vramGb} GB VRAM)` : 'None (CPU Mode)'
            }`
          );
          console.log(`  ${ANSI.bold}Profile:${ANSI.reset}  ${hw.profile.tierName} [${hw.profile.backend.toUpperCase()}]`);
          console.log(`  ${ANSI.bold}Safety:${ANSI.reset}   ${formatTrafficLight(plan.safety)}`);
          console.log(`  ${ANSI.bold}Reason:${ANSI.reset}   ${plan.safety.reason}\n`);
          break;
        }

        case '/mcp': {
          const { setupMcp } = require('../scripts/setup-mcp');
          setupMcp();
          break;
        }

        case '/ide': {
          printIdeCopyPasteInstructions();
          break;
        }

        case '/doctor': {
          const { runDiagnostics } = require('../scripts/doctor');
          await runDiagnostics();
          break;
        }

        case '/benchmark': {
          const { runBenchmarkSuite } = require('../scripts/benchmark');
          await runBenchmarkSuite({ writeDocs: cmdArgs.includes('--write-docs') });
          break;
        }

        case '/start': {
          const alreadyUp = await probeServerOnline(cfg.server.host, cfg.server.port);
          if (alreadyUp) {
            console.log(
              `  ${ANSI.brightGreen}[OK] Vision server is already active at http://${cfg.server.host}:${cfg.server.port}${ANSI.reset}\n`
            );
            break;
          }

          const hw = evaluateHardwareProfile();
          const plan = buildLlamaArgs(hw, { config: cfg });
          const allowForce = options.force || cmdArgs.includes('--force') || cfg.model.forcedOverride;

          if (plan.safety.blocked && !allowForce) {
            const gate = await confirmHardwareSafety(reader, cfg.model.name, plan.safety, false);
            if (gate.switchToOfficial) {
              await installOfficialMoondream({ forcedOverride: false });
            } else if (!gate.approved) {
              break;
            }
          }

          const { ensureServerRunning } = require('./server-daemon');
          console.log(`  ${ANSI.amber}[>] Ensuring engine/weights & launching background vision server on http://${cfg.server.host}:${cfg.server.port}...${ANSI.reset}`);
          const daemonRes = await ensureServerRunning({
            config: loadConfig(),
            force: allowForce,
            allowLazyProvision: true
          });

          if (daemonRes.online) {
            console.log(
              `  ${ANSI.brightGreen}[OK] Vision server ONLINE at http://${daemonRes.host}:${daemonRes.port} (logs: llama-server.log)${ANSI.reset}\n`
            );
          } else {
            console.log(
              `  ${ANSI.yellow}[INFO] Server process started in background (warming up model weights — check /status or llama-server.log).${ANSI.reset}\n`
            );
          }
          break;
        }

        case '/stop': {
          let stoppedAny = false;
          if (managedServer) {
            stopManagedServer();
            stoppedAny = true;
          }
          const { stopBackgroundServer } = require('./server-daemon');
          const bgRes = stopBackgroundServer();
          if (bgRes.stopped) stoppedAny = true;

          if (stoppedAny) {
            console.log(`  ${ANSI.green}[OK] Background vision server stopped.${ANSI.reset}\n`);
          } else {
            console.log(`  ${ANSI.gray}[INFO] No managed background vision server is currently tracked.${ANSI.reset}\n`);
          }
          break;
        }

        case '/exit':
        case '/quit':
        case '/q': {
          stopManagedServer();
          running = false;
          break;
        }

        default: {
          console.log(
            `  ${ANSI.yellow}Unknown command "${cmdRaw}". Type ${ANSI.amber}/help${ANSI.yellow} to see available slash commands.${ANSI.reset}\n`
          );
          break;
        }
      }
    } catch (cmdErr) {
      console.error(`  ${ANSI.red}[ERROR] ${cmdErr.message}${ANSI.reset}\n`);
    }
  }

  reader.close();
  console.log(`  ${ANSI.gray}Goodbye from Web-Vision.${ANSI.reset}`);
}

/**
 * Helper to extract `--flag <value>` from CLI args array.
 */
function readFlagValue(args, flagName) {
  const idx = args.indexOf(flagName);
  if (idx !== -1 && idx + 1 < args.length && !args[idx + 1].startsWith('--')) {
    return args[idx + 1];
  }
  return null;
}

/**
 * Entry dispatcher supporting both non-interactive flags and interactive TUI mode.
 */
async function runCliEntry(args = []) {
  const noAnim = args.includes('--no-anim');
  const force = args.includes('--force');
  const autoYes = args.includes('--yes') || args.includes('-y');

  if (args.includes('--version') || args.includes('-v')) {
    console.log(`web-vision v${pkg.version}`);
    return;
  }

  if (args.includes('--help') || args.includes('-h')) {
    console.log(`
Web-Vision CLI v${pkg.version} — Portable Multi-IDE Visual AI Skill & Control Panel

Usage:
  npm start                                Launch interactive agy-style CLI panel
  npm run quickstart                       10-second express setup (Skill + MCP + lazy weights)
  npm run demo                             Launch 5-second local live browser playground
  node bin/web-vision.js [options]

Options:
  --quickstart             10-second onboarding (Multi-IDE Skill + MCP + lazy model auto-start)
  --install-skill          Install portable Web-Vision Skill across IDEs (Global by default)
  --project <dir>          Target a specific project workspace for --install-skill or --quickstart
  --scope <scope>          Skill installation scope: global (default), project, or both
  --ide [<name>]           Print 1-line IDE Skill usage (or filter target IDE with --install-skill)
  --execution <policy>     Set browser policy: always-foreground | task-adaptive | headless
  --demo                   Launch local multi-step visual QA playground in Chrome
  --setup                  Run full interactive Hybrid/Model/Hardware setup wizard
  --hardware               Print detected GPU/CPU/RAM profile & Traffic Light verdict
  --doctor                 Run pre-flight environment diagnostics
  --benchmark              Run hardware & 99% token-efficiency benchmark proof
  --start                  Launch local vision server directly with adaptive tuning
  --stop                   Stop detached background local vision server
  --yes, -y                Accept recommended defaults non-interactively
  --force                  Allow bypassing RED hardware safety blocks (advanced users)
  --no-anim                Skip ASCII entry boot animation
  --version, -v            Show CLI version
  --help, -h               Show this help message
`);
    return;
  }

  const execVal = readFlagValue(args, '--execution');
  const projectVal = readFlagValue(args, '--project');
  const scopeVal = readFlagValue(args, '--scope');
  const ideVal = readFlagValue(args, '--ide');

  if (args.includes('--quickstart')) {
    await playIntroAnimation({ noAnim: noAnim || autoYes });
    const qsReader = createPanelReader();
    try {
      await runQuickstartWizard(qsReader, {
        presetPolicy: execVal,
        projectDir: projectVal,
        scope: scopeVal,
        ide: ideVal,
        autoYes
      });
    } finally {
      qsReader.close();
    }
    return;
  }

  if (args.includes('--install-skill')) {
    const { setupSkill } = require('../scripts/setup-skill');
    if (execVal) {
      saveConfig({
        executionPolicy: normalizeExecutionPolicy(execVal, 'always-foreground'),
        executionPolicyConfirmed: true
      });
    }
    setupSkill({
      scope: scopeVal || (projectVal ? 'project' : 'global'),
      projectDir: projectVal || process.cwd(),
      ide: ideVal || 'all',
      executionPolicy: execVal || loadConfig().executionPolicy
    });
    return;
  }

  if (args.includes('--execution') && execVal) {
    const normalized = normalizeExecutionPolicy(execVal, 'always-foreground');
    saveConfig({ executionPolicy: normalized, executionPolicyConfirmed: true });
    const { syncMcpForPolicy } = require('../scripts/setup-skill');
    syncMcpForPolicy(normalized, { quiet: true });
    console.log(`[OK] Execution policy updated to: ${normalized}`);
    return;
  }

  if (args.includes('--demo')) {
    const { launchPlaygroundDemo } = require('../scripts/demo');
    await launchPlaygroundDemo({
      smokeTest: args.includes('--smoke-test')
    });
    return;
  }

  if (args.includes('--stop')) {
    const { stopBackgroundServer } = require('./server-daemon');
    const res = stopBackgroundServer();
    console.log(res.stopped ? `[OK] Stopped background server (PID ${res.pid}).` : '[INFO] No background server PID active.');
    return;
  }

  if (args.includes('--hardware')) {
    const hw = evaluateHardwareProfile();
    const plan = buildLlamaArgs(hw);
    saveProfile(hw);
    console.log(`Hardware Tier: ${hw.profile.tierName}`);
    console.log(`Backend:       ${hw.profile.backend.toUpperCase()}`);
    console.log(`Safety:        ${plan.safety.badge}`);
    console.log(`Details:       ${plan.safety.reason}`);
    return;
  }

  if (args.includes('--ide') && !ideVal) {
    printIdeCopyPasteInstructions();
    return;
  }

  if (args.includes('--doctor')) {
    const { runDiagnostics } = require('../scripts/doctor');
    await runDiagnostics();
    return;
  }

  if (args.includes('--benchmark')) {
    const { runBenchmarkSuite } = require('../scripts/benchmark');
    await runBenchmarkSuite({ writeDocs: args.includes('--write-docs') });
    return;
  }

  if (args.includes('--start')) {
    const detScript = path.join(PROJECT_ROOT, 'src', 'hardware-detector.js');
    const launchArgs = [detScript, '--launch'];
    if (force) launchArgs.push('--force');
    const child = spawn(process.execPath, launchArgs, { stdio: 'inherit', cwd: PROJECT_ROOT });
    await new Promise((resolve) => child.on('exit', resolve));
    return;
  }

  if (args.includes('--setup')) {
    await playIntroAnimation({ noAnim });
    const setupReader = createPanelReader();
    try {
      await runSetupWizard(setupReader, { force, presetPolicy: execVal });
    } finally {
      setupReader.close();
    }
    return;
  }

  await startInteractivePanel({ noAnim, force, presetPolicy: execVal });
}

module.exports = {
  SLASH_COMMANDS,
  ASCII_LOGO_LINES,
  playIntroAnimation,
  renderDashboardHeader,
  printIdeCopyPasteInstructions,
  promptExecutionPolicy,
  runQuickstartWizard,
  runSkillInstallWizard,
  runSetupWizard,
  runModelSelectionWizard,
  startInteractivePanel,
  runCliEntry,
  probeServerOnline
};
