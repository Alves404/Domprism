/**
 * Web-Vision v2.1 Environment Doctor & Pre-Flight Diagnostics Tool
 *
 * Verifies all prerequisites for Hybrid Skill & Standalone execution across
 * Linux, macOS, and Windows:
 * 1. Node.js runtime (v18+)
 * 2. Active Mode, Execution Visibility Policy & Model profile (config/web-vision.json)
 * 3. Hardware Compatibility Traffic Light verdict
 * 4. Google Chrome / Chromium installation
 * 5. llama.cpp local inference engine binary (or Lazy On-Demand status)
 * 6. Vision model weights & template files (or Lazy On-Demand status)
 * 7. Policy-matched Chrome DevTools MCP configuration (Foreground / Adaptive / Headless)
 * 8. Multi-IDE Portable Skill discovery (~/.agents, ~/.claude, ~/.cursor, ~/.copilot)
 * 9. Active local vision server status (:5001 / Auto-Start Daemon)
 */

'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { spawnSync } = require('child_process');

const {
  PROJECT_ROOT,
  resolveHomeDir,
  loadConfig,
  resolveModelPaths
} = require('../src/config-store');
const {
  evaluateHardwareProfile,
  buildLlamaArgs,
  resolveLlamaBinary
} = require('../src/hardware-detector');

const cyan = '\x1b[36m';
const green = '\x1b[32m';
const yellow = '\x1b[33m';
const red = '\x1b[31m';
const bold = '\x1b[1m';
const reset = '\x1b[0m';

function findChromePath() {
  const platform = os.platform();

  if (platform === 'win32') {
    const candidates = [
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
      path.join(process.env.PROGRAMFILES || '', 'Google\\Chrome\\Application\\chrome.exe'),
      path.join(process.env['PROGRAMFILES(X86)'] || '', 'Google\\Chrome\\Application\\chrome.exe')
    ];

    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }

    try {
      const res = spawnSync('where.exe', ['chrome.exe'], { encoding: 'utf8' });
      if (!res.error && res.status === 0 && res.stdout) {
        return res.stdout.trim().split('\n')[0].trim();
      }
    } catch (e) {}
  } else if (platform === 'darwin') {
    const macCandidates = [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium'
    ];
    for (const m of macCandidates) {
      if (fs.existsSync(m)) return m;
    }
  } else {
    for (const bin of [
      'google-chrome',
      'google-chrome-stable',
      'chromium',
      'chromium-browser',
      'brave-browser'
    ]) {
      try {
        const res = spawnSync('which', [bin], { encoding: 'utf8' });
        if (!res.error && res.status === 0 && res.stdout) {
          return res.stdout.trim();
        }
      } catch (e) {}
    }
  }

  return null;
}

function checkVisionServer(host = '127.0.0.1', port = 5001) {
  return new Promise((resolve) => {
    const req = http.get(
      {
        hostname: host,
        port,
        path: '/health',
        timeout: 1500
      },
      (res) => {
        res.resume();
        resolve({
          running: res.statusCode >= 200 && res.statusCode < 500,
          status: res.statusCode
        });
      }
    );

    req.on('error', () => resolve({ running: false }));
    req.on('timeout', () => {
      req.destroy();
      resolve({ running: false });
    });
  });
}

function checkLocalServer(host = '127.0.0.1', port = 5001) {
  return new Promise((resolve) => {
    const req = http.get(
      {
        hostname: host,
        port,
        path: '/v1/models',
        timeout: 1500
      },
      (res) => {
        res.resume();
        resolve({
          running: res.statusCode >= 200 && res.statusCode < 500,
          status: res.statusCode
        });
      }
    );

    req.on('error', () => resolve({ running: false }));
    req.on('timeout', () => {
      req.destroy();
      resolve({ running: false });
    });
  });
}

async function runDiagnostics(options = {}) {
  const cfg = loadConfig();
  const homeDir = resolveHomeDir(options.homeDir || null);
  const hw = evaluateHardwareProfile();
  const plan = buildLlamaArgs(hw, { config: cfg });
  const resolved = resolveModelPaths(cfg);

  console.log(`
${cyan}${bold}============================================================================${reset}
${cyan}${bold}  WEB-VISION v2.1 — ENVIRONMENT DIAGNOSTICS & PRE-FLIGHT DOCTOR${reset}
${cyan}${bold}============================================================================${reset}
`);

  let allOk = true;

  // 1. Node.js Version
  const nodeVer = process.version;
  const major = parseInt(nodeVer.replace(/^v/, '').split('.')[0], 10);
  if (major >= 18) {
    console.log(` ${green}[OK]${reset} Node.js Runtime: ${nodeVer} (${os.platform()}/${os.arch()})`);
  } else {
    console.log(` ${red}[FAIL]${reset} Node.js Runtime: ${nodeVer} (Requires Node.js 18 or newer)`);
    allOk = false;
  }

  // 2. Operation Mode & Execution Visibility Policy
  console.log(
    ` ${green}[OK]${reset} Operation Mode: ${bold}${cfg.mode.toUpperCase()}${reset}${
      cfg.mode === 'hybrid' ? ` (Paired IDE: ${cfg.primaryIde})` : ' (100% Local Standalone)'
    }`
  );
  console.log(
    ` ${green}[OK]${reset} Execution Policy: ${bold}${cfg.executionPolicy.toUpperCase()}${reset} (${
      cfg.executionPolicyConfirmed ? 'Confirmed by user' : 'Default — customize via /execution'
    })`
  );

  // 3. Hardware Compatibility Traffic Light
  const safety = plan.safety;
  if (safety.level === 'green') {
    console.log(` ${green}[OK]${reset} Hardware Safety: ${green}${safety.badge}${reset}`);
  } else if (safety.level === 'yellow') {
    console.log(` ${yellow}[OK]${reset} Hardware Safety: ${yellow}${safety.badge}${reset}`);
    console.log(`      ${safety.reason}`);
  } else {
    console.log(` ${red}[BLOCK]${reset} Hardware Safety: ${red}${safety.badge}${reset}`);
    console.log(`         ${safety.reason}`);
    if (!cfg.model.forcedOverride) allOk = false;
  }

  // 4. Google Chrome / Chromium
  const chromePath = findChromePath();
  if (chromePath) {
    console.log(` ${green}[OK]${reset} Browser Binary: Found at "${chromePath}"`);
  } else {
    console.log(` ${yellow}[WARNING]${reset} Browser Binary: Chrome/Chromium not detected in standard paths.`);
    console.log(`           Install Google Chrome or Chromium for browser QA automation.`);
    if (cfg.mode === 'hybrid') allOk = false;
  }

  // 5. llama.cpp Engine Binary
  const llamaBin = resolveLlamaBinary();
  if (llamaBin) {
    console.log(` ${green}[OK]${reset} llama.cpp Engine: Ready at "${llamaBin}" (${hw.profile.backend.toUpperCase()})`);
  } else if (cfg.server.lazyProvision) {
    console.log(
      ` ${cyan}[LAZY]${reset} llama.cpp Engine: Not downloaded yet — auto-installs on first visual VLM query (or run ${bold}npm run setup:engine${reset})`
    );
  } else {
    console.log(` ${yellow}[WARNING]${reset} llama.cpp Engine: Executable not installed yet.`);
    console.log(`           Run: ${bold}npm run setup:engine${reset} (or ${bold}npm start${reset} -> ${bold}/setup${reset})`);
    allOk = false;
  }

  // 6. Vision Model Weights
  const hasRequiredWeights =
    resolved.modelExists && (!resolved.isOfficial || resolved.mmprojExists);
  if (hasRequiredWeights) {
    console.log(` ${green}[OK]${reset} Vision Weights: "${resolved.name}" ready on disk`);
  } else if (cfg.server.lazyProvision && resolved.isOfficial) {
    console.log(
      ` ${cyan}[LAZY]${reset} Vision Weights: "${resolved.name}" deferred — auto-downloads on first visual VLM query (DOM Fast-Path ready now)`
    );
  } else {
    console.log(` ${yellow}[WARNING]${reset} Vision Weights: Missing "${resolved.name}" files.`);
    console.log(`           Run: ${bold}npm run download:models${reset} (or ${bold}npm start${reset} -> ${bold}/model${reset})`);
    allOk = false;
  }

  // 7. Chrome DevTools MCP Configuration & Policy Flags
  const codex = cfg.primaryIde === 'codex';
  const mcpPath = path.join(PROJECT_ROOT, codex ? '.codex/config.toml' : 'mcp_config.json');
  const dotMcpPath = path.join(PROJECT_ROOT, '.mcp.json');
  const hasMcp = fs.existsSync(mcpPath) || (!codex && fs.existsSync(dotMcpPath));
  if (hasMcp) {
    const rawMcp = fs.readFileSync(fs.existsSync(mcpPath) ? mcpPath : dotMcpPath, 'utf8');
    const server = codex
      ? rawMcp.split(/^\s*\[mcp_servers\.chrome-devtools\]/m)[1]?.split(/^\s*\[/m)[0] || ''
      : rawMcp;

    if (cfg.executionPolicy === 'headless') {
      if (server.includes('--headless=true')) {
        console.log(` ${green}[OK]${reset} DevTools MCP: Configured for silent headless execution (--headless=true)`);
      } else {
        console.log(` ${yellow}[WARNING]${reset} DevTools MCP: Expected --headless=true for headless policy. Run: ${bold}npm run setup:mcp${reset}`);
        allOk = false;
      }
    } else {
      const isForegroundCapable =
        server.includes('--start-maximized') &&
        server.includes('--headless=false') &&
        !server.includes('--headless=true');
      if (isForegroundCapable) {
        console.log(
          ` ${green}[OK]${reset} DevTools MCP: Configured for ${
            cfg.executionPolicy === 'task-adaptive' ? 'task-adaptive (foreground + background tab)' : 'visible maximized foreground'
          } execution`
        );
      } else {
        console.log(` ${yellow}[WARNING]${reset} DevTools MCP: Policy/flag mismatch. Run: ${bold}npm run setup:mcp${reset}`);
        allOk = false;
      }
    }
  } else {
    console.log(` ${yellow}[WARNING]${reset} DevTools MCP: Missing ${mcpPath}.`);
    console.log(`           Run: ${bold}npm run quickstart${reset}`);
    allOk = false;
  }

  // 8. Multi-IDE Portable Skill Discovery
  const skillLocations = [
    { label: 'Canonical Repo', file: path.join(PROJECT_ROOT, 'skills', 'web-vision', 'SKILL.md') },
    { label: 'Agents/Codex', file: path.join(homeDir, '.agents', 'skills', 'web-vision', 'SKILL.md') },
    { label: 'Claude Code', file: path.join(homeDir, '.claude', 'skills', 'web-vision', 'SKILL.md') },
    { label: 'Cursor', file: path.join(homeDir, '.cursor', 'skills', 'web-vision', 'SKILL.md') },
    { label: 'Copilot', file: path.join(homeDir, '.copilot', 'skills', 'web-vision', 'SKILL.md') }
  ].filter((loc) => fs.existsSync(loc.file));

  if (skillLocations.length > 0) {
    console.log(
      ` ${green}[OK]${reset} Multi-IDE Skill: Ready (${skillLocations.map((s) => s.label).join(', ')})`
    );
  } else {
    console.log(` ${yellow}[INFO]${reset} Multi-IDE Skill: Not synced globally yet (Run: ${bold}npm run setup:skill${reset})`);
  }

  // 9. Active Local Vision Server
  const serverCheck = await checkLocalServer(cfg.server.host, cfg.server.port);
  if (serverCheck.running) {
    console.log(
      ` ${green}[OK]${reset} Local Vision Server: Active at http://${cfg.server.host}:${cfg.server.port}`
    );
  } else {
    console.log(
      ` ${cyan}[INFO]${reset} Local Vision Server: Standby on http://${cfg.server.host}:${cfg.server.port} (${
        cfg.server.autoStart ? 'Auto-starts on first VLM query' : 'Start via npm start -> /start'
      })`
    );
  }

  console.log(`\n${cyan}----------------------------------------------------------------------------${reset}`);
  if (allOk) {
    console.log(`${green}${bold}Environment verified! Try "npm run demo" (5s playground) or ask your AI IDE to use "web-vision".${reset}`);
  } else {
    console.log(`${yellow}${bold}Action needed: Run "npm run quickstart" (<10s) or "npm start" to finish setup.${reset}`);
  }
  console.log(`${cyan}============================================================================${reset}\n`);

  return { allOk, config: cfg, hardware: hw, safety };
}

if (require.main === module) {
  runDiagnostics();
}

module.exports = { runDiagnostics, findChromePath, checkLocalServer, checkVisionServer };
