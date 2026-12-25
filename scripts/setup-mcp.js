/**
 * Web-Vision Hybrid MCP & Skill Auto-Configurator
 * (Antigravity IDE, OpenAI Codex, Cursor, Claude Code, Windsurf & VS Code Copilot)
 *
 * Configures Chrome DevTools MCP (mcp_config.json, .mcp.json, .codex/config.toml)
 * matching the active Execution Visibility Policy (`always-foreground`,
 * `task-adaptive`, or `headless`) and syncs the portable Web-Vision Skill globally.
 *
 * Usage:
 *   node scripts/setup-mcp.js [--codex] [--headless | --execution <policy>]
 */

'use strict';

const fs = require('fs');
const path = require('path');

const {
  PROJECT_ROOT,
  resolveHomeDir,
  normalizeExecutionPolicy,
  loadConfig,
  saveConfig
} = require('../src/config-store');
const {
  buildMcpPayload,
  syncCanonicalSkillBundle,
  mergeJsonMcpConfig,
  mergeCodexTomlConfig,
  setupSkill
} = require('./setup-skill');

const MCP_PAYLOAD = buildMcpPayload('always-foreground');

function setupMcp(ide = loadConfig().primaryIde, options = {}) {
  const cfg = loadConfig();
  const policy = normalizeExecutionPolicy(options.executionPolicy || cfg.executionPolicy, 'always-foreground');
  const homeDir = resolveHomeDir(options.homeDir || null);
  const payload = buildMcpPayload(policy);
  const entry = payload.mcpServers['chrome-devtools'];

  syncCanonicalSkillBundle();

  if (ide === 'codex') {
    const file = path.join(PROJECT_ROOT, '.codex', 'config.toml');
    if (!fs.existsSync(file)) {
      mergeCodexTomlConfig(file, policy);
    } else if (!/^\s*\[mcp_servers\.chrome-devtools\]/m.test(fs.readFileSync(file, 'utf8'))) {
      throw new Error('Existing Codex configuration preserved. Merge the MCP table from docs/CODEX.md.');
    } else {
      mergeCodexTomlConfig(file, policy);
    }
    console.log('Codex project config found. Open this trusted project and verify /mcp. See docs/CODEX.md.');
    return;
  }

  const mcpConfigPath = path.join(PROJECT_ROOT, 'mcp_config.json');
  const dotMcpPath = path.join(PROJECT_ROOT, '.mcp.json');

  mergeJsonMcpConfig(mcpConfigPath, entry, 'mcpServers');
  mergeJsonMcpConfig(dotMcpPath, entry, 'mcpServers');

  const modeDesc =
    policy === 'headless'
      ? 'headless background mode (--headless=true)'
      : policy === 'task-adaptive'
      ? 'task-adaptive mode (foreground + non-intrusive background tabs)'
      : 'visible maximized foreground mode';

  console.log(`\x1b[32m  [OK] Chrome DevTools MCP configured (${modeDesc}).\x1b[0m`);
  console.log(`       Synced: ${mcpConfigPath}`);
  console.log(`       Synced: ${dotMcpPath}`);

  // Install portable Web-Vision Skill + MCP across global IDE locations
  setupSkill({
    scope: 'global',
    ide: options.allIdes ? 'all' : ide || 'all',
    executionPolicy: policy,
    homeDir,
    quiet: true
  });

  console.log(`       Synced global multi-IDE Skill bundle (~/.agents, ~/.claude, ~/.cursor, ~/.copilot)`);
  console.log('\x1b[36m  [*] AI Coding IDEs can now invoke the `web-vision` Skill without manual protocol prompts.\x1b[0m\n');
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const isCodex = args.includes('--codex');
  let policy = null;
  if (args.includes('--headless')) {
    policy = 'headless';
  } else {
    const execIdx = args.indexOf('--execution');
    if (execIdx !== -1 && execIdx + 1 < args.length) {
      policy = normalizeExecutionPolicy(args[execIdx + 1], null);
    }
  }
  if (policy) {
    saveConfig({ executionPolicy: policy, executionPolicyConfirmed: true });
  }
  setupMcp(isCodex ? 'codex' : undefined, {
    executionPolicy: policy || undefined,
    allIdes: !isCodex
  });
}

module.exports = { setupMcp, MCP_PAYLOAD, buildMcpPayload };
