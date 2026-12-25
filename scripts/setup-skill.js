/**
 * Web-Vision Multi-IDE Skill & Non-Destructive MCP Installer
 *
 * Packages and distributes Web-Vision as an acquire-ready Skill across:
 *   - Google Antigravity IDE / agy (`~/.agents/skills/web-vision` & `.agents/skills/web-vision`)
 *   - Claude Code (`~/.claude/skills/web-vision` & `.claude/skills/web-vision` + `.mcp.json`)
 *   - Cursor (`~/.cursor/skills/web-vision` + `~/.cursor/mcp.json` & `.cursor/rules/web-vision.mdc`)
 *   - OpenAI Codex (`~/.codex/skills/web-vision` & `.codex/config.toml`)
 *   - Windsurf (`~/.codeium/windsurf/skills/web-vision` & `.windsurf/rules/web-vision.md`)
 *   - VS Code GitHub Copilot (`~/.copilot/skills/web-vision` & `.github/skills/web-vision` + `.vscode/mcp.json`)
 *
 * Defaults to Global user installation so Web-Vision works automatically in ANY project,
 * while also supporting `--project <dir>` (or `--scope both`) for repository-scoped installs.
 *
 * Zero external npm dependencies.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const {
  PROJECT_ROOT,
  SUPPORTED_IDES,
  resolveHomeDir,
  normalizeExecutionPolicy,
  loadConfig,
  saveConfig,
  syncGlobalRuntime
} = require('../src/config-store');

const CANONICAL_SKILL_DIR = path.join(PROJECT_ROOT, 'skills', 'web-vision');

/**
 * Builds Chrome DevTools MCP server arguments matching the active Execution Visibility Policy.
 */
function buildMcpServerArgs(executionPolicy = 'always-foreground') {
  const policy = normalizeExecutionPolicy(executionPolicy, 'always-foreground');
  if (policy === 'headless') {
    return ['-y', 'chrome-devtools-mcp@latest', '--headless=true'];
  }
  return [
    '-y',
    'chrome-devtools-mcp@latest',
    '--headless=false',
    '--chrome-arg=--start-maximized'
  ];
}

function buildMcpPayload(executionPolicy = 'always-foreground') {
  return {
    mcpServers: {
      'chrome-devtools': {
        command: 'npx',
        args: buildMcpServerArgs(executionPolicy)
      }
    }
  };
}

/**
 * Syncs src/{dom-extractor,qa-task-runner,action-validation}.js into skills/web-vision/scripts/
 * and syncs .agents/skills/web-vision/ inside the repository root.
 */
function syncCanonicalSkillBundle() {
  const scriptsDir = path.join(CANONICAL_SKILL_DIR, 'scripts');
  fs.mkdirSync(scriptsDir, { recursive: true });

  for (const file of ['dom-extractor.js', 'qa-task-runner.js', 'action-validation.js']) {
    const srcFile = path.join(PROJECT_ROOT, 'src', file);
    const dstFile = path.join(scriptsDir, file);
    if (fs.existsSync(srcFile)) {
      fs.copyFileSync(srcFile, dstFile);
    }
  }

  const repoAgentsSkillDir = path.join(PROJECT_ROOT, '.agents', 'skills', 'web-vision');
  copySkillDirectory(CANONICAL_SKILL_DIR, repoAgentsSkillDir);
}

/**
 * Recursively copies the portable skill directory (SKILL.md + scripts/) to targetDir.
 */
function copySkillDirectory(srcDir, targetDir) {
  fs.mkdirSync(targetDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(targetDir, entry.name);
    if (entry.isDirectory()) {
      copySkillDirectory(srcPath, dstPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, dstPath);
      if (entry.name.endsWith('.js')) {
        try {
          fs.chmodSync(dstPath, 0o755);
        } catch (e) {}
      }
    }
  }
}

/**
 * Non-destructively merges a server entry into a JSON MCP configuration file,
 * preserving all other user-configured MCP servers and top-level keys.
 */
function mergeJsonMcpConfig(filePath, entry, rootKey = 'mcpServers') {
  let root = {};
  if (fs.existsSync(filePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        root = parsed;
      }
    } catch (e) {
      root = {};
    }
  }

  if (!root[rootKey] || typeof root[rootKey] !== 'object' || Array.isArray(root[rootKey])) {
    root[rootKey] = {};
  }

  root[rootKey]['chrome-devtools'] = entry;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(root, null, 2) + '\n', 'utf8');
  return filePath;
}

/**
 * Non-destructively creates or updates [mcp_servers.chrome-devtools] in a Codex TOML file.
 * Preserves byte-for-byte content when args already match.
 */
function mergeCodexTomlConfig(filePath, executionPolicy = 'always-foreground') {
  const args = buildMcpServerArgs(executionPolicy);
  const formattedArgs = '[' + args.map((a) => JSON.stringify(a)).join(', ') + ']';
  const blockLines = [
    '[mcp_servers.chrome-devtools]',
    'command = "npx"',
    'args = ' + formattedArgs,
    'startup_timeout_sec = 60',
    ''
  ];

  if (!fs.existsSync(filePath)) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, blockLines.join('\n'), 'utf8');
    return filePath;
  }

  const existing = fs.readFileSync(filePath, 'utf8');
  const sectionRegex = /^\s*\[mcp_servers\.chrome-devtools\]/m;

  if (!sectionRegex.test(existing)) {
    const separator = existing.endsWith('\n') ? '\n' : '\n\n';
    fs.writeFileSync(filePath, existing + separator + blockLines.join('\n'), 'utf8');
    return filePath;
  }

  const fullContentLines = existing.split('\n');
  let inTarget = false;
  let alreadyExact = false;
  const updatedLines = [];

  for (let i = 0; i < fullContentLines.length; i += 1) {
    const line = fullContentLines[i];
    if (/^\s*\[mcp_servers\.chrome-devtools\]\s*$/.test(line)) {
      inTarget = true;
      updatedLines.push(line);
      continue;
    }
    if (inTarget && /^\s*\[/.test(line)) {
      inTarget = false;
    }
    if (inTarget && /^\s*args\s*=\s*(.+)$/.test(line)) {
      const rhs = line.match(/^\s*args\s*=\s*(.+)$/)[1].trim();
      try {
        const parsedExisting = JSON.parse(rhs);
        if (JSON.stringify(parsedExisting) === JSON.stringify(args)) {
          alreadyExact = true;
        }
      } catch (e) {}
      updatedLines.push('args = ' + formattedArgs);
    } else {
      updatedLines.push(line);
    }
  }

  if (!alreadyExact) {
    fs.writeFileSync(filePath, updatedLines.join('\n'), 'utf8');
  }
  return filePath;
}

/**
 * Generates Cursor Agent-Requested Rule (.cursor/rules/web-vision.mdc) pointing to the skill bundle.
 */
function buildCursorMdcRule(skillDirPath) {
  const normalizedSkillDir = skillDirPath.split(path.sep).join('/');
  const skillBody = fs
    .readFileSync(path.join(CANONICAL_SKILL_DIR, 'SKILL.md'), 'utf8')
    .replace(/^---[\s\S]*?---\s*/, '')
    .replace(/<SKILL_DIR>/g, normalizedSkillDir);

  return [
    '---',
    'description: Autonomous local vision QA and hybrid browser automation using Chrome DevTools MCP and Web-Vision (up to 99% cloud token savings). Activate when testing web pages, filling multi-step forms, or running visual browser QA.',
    'globs:',
    'alwaysApply: false',
    '---',
    '',
    skillBody
  ].join('\n');
}

/**
 * Generates Windsurf model-decision Rule (.windsurf/rules/web-vision.md).
 */
function buildWindsurfRule(skillDirPath) {
  const normalizedSkillDir = skillDirPath.split(path.sep).join('/');
  const skillBody = fs
    .readFileSync(path.join(CANONICAL_SKILL_DIR, 'SKILL.md'), 'utf8')
    .replace(/^---[\s\S]*?---\s*/, '')
    .replace(/<SKILL_DIR>/g, normalizedSkillDir);

  return [
    '---',
    'trigger: model_decision',
    'description: Autonomous local vision QA and hybrid browser automation using Chrome DevTools MCP and Web-Vision.',
    '---',
    '',
    skillBody
  ].join('\n');
}

/**
 * Installs Web-Vision Skill + non-destructive Chrome DevTools MCP across target IDEs.
 *
 * Options:
 *   - scope: 'global' (default) | 'project' | 'both'
 *   - projectDir: target workspace path when scope includes 'project' (default: process.cwd())
 *   - ides: array of IDE IDs or ['all'] (default: ['all'])
 *   - executionPolicy: 'always-foreground' | 'task-adaptive' | 'headless'
 *   - homeDir: override home directory (for isolated testing)
 *   - quiet: suppress console logs
 */
function setupSkill(options = {}) {
  syncCanonicalSkillBundle();

  const cfg = loadConfig();
  const homeDir = resolveHomeDir(options.homeDir || null);
  const scope = ['global', 'project', 'both'].includes(options.scope) ? options.scope : 'global';
  const projectDir = path.resolve(options.projectDir || process.cwd());
  const policy = normalizeExecutionPolicy(options.executionPolicy || cfg.executionPolicy, 'always-foreground');
  const quiet = Boolean(options.quiet);
  const log = quiet ? () => {} : console.log;

  let targetIdes = SUPPORTED_IDES;
  if (Array.isArray(options.ides) && options.ides.length > 0 && !options.ides.includes('all')) {
    const filtered = options.ides.filter((i) => SUPPORTED_IDES.includes(i));
    if (filtered.length > 0) targetIdes = filtered;
  } else if (typeof options.ide === 'string' && options.ide !== 'all' && SUPPORTED_IDES.includes(options.ide)) {
    targetIdes = [options.ide];
  }

  const stdMcpEntry = {
    command: 'npx',
    args: buildMcpServerArgs(policy)
  };
  const vscodeMcpEntry = {
    type: 'stdio',
    command: 'npx',
    args: buildMcpServerArgs(policy)
  };

  syncGlobalRuntime(
    {
      ...cfg,
      executionPolicy: policy
    },
    { homeDir, installRoot: PROJECT_ROOT }
  );

  const installedPaths = [];
  const doGlobal = scope === 'global' || scope === 'both';
  const doProject = scope === 'project' || scope === 'both';

  if (doGlobal) {
    // Universal ~/.agents/skills/web-vision (Antigravity, Codex, Open Agent Skills)
    if (targetIdes.some((i) => ['antigravity', 'codex', 'vscode-copilot', 'windsurf'].includes(i))) {
      const globalAgentsSkill = path.join(homeDir, '.agents', 'skills', 'web-vision');
      copySkillDirectory(CANONICAL_SKILL_DIR, globalAgentsSkill);
      installedPaths.push(globalAgentsSkill);
    }

    if (targetIdes.includes('antigravity')) {
      const agyPluginMcp = path.join(
        homeDir,
        '.gemini',
        'config',
        'plugins',
        'chrome-devtools-plugin',
        'mcp_config.json'
      );
      if (fs.existsSync(path.dirname(agyPluginMcp))) {
        mergeJsonMcpConfig(agyPluginMcp, stdMcpEntry, 'mcpServers');
        installedPaths.push(agyPluginMcp);
      }
    }

    if (targetIdes.includes('claude-code')) {
      const claudeSkillDir = path.join(homeDir, '.claude', 'skills', 'web-vision');
      copySkillDirectory(CANONICAL_SKILL_DIR, claudeSkillDir);
      installedPaths.push(claudeSkillDir);

      const claudeGlobalJson = path.join(homeDir, '.claude.json');
      if (fs.existsSync(claudeGlobalJson)) {
        mergeJsonMcpConfig(claudeGlobalJson, stdMcpEntry, 'mcpServers');
        installedPaths.push(claudeGlobalJson);
      }
    }

    if (targetIdes.includes('cursor')) {
      const cursorSkillDir = path.join(homeDir, '.cursor', 'skills', 'web-vision');
      copySkillDirectory(CANONICAL_SKILL_DIR, cursorSkillDir);
      installedPaths.push(cursorSkillDir);

      const cursorMcp = path.join(homeDir, '.cursor', 'mcp.json');
      mergeJsonMcpConfig(cursorMcp, stdMcpEntry, 'mcpServers');
      installedPaths.push(cursorMcp);
    }

    if (targetIdes.includes('codex')) {
      const codexSkillDir = path.join(homeDir, '.codex', 'skills', 'web-vision');
      copySkillDirectory(CANONICAL_SKILL_DIR, codexSkillDir);
      installedPaths.push(codexSkillDir);

      const codexGlobalToml = path.join(homeDir, '.codex', 'config.toml');
      if (fs.existsSync(codexGlobalToml) || options.ide === 'codex') {
        mergeCodexTomlConfig(codexGlobalToml, policy);
        installedPaths.push(codexGlobalToml);
      }
    }

    if (targetIdes.includes('windsurf')) {
      const windsurfBase = path.join(homeDir, '.codeium', 'windsurf');
      if (fs.existsSync(path.join(homeDir, '.codeium')) || options.ide === 'windsurf' || options.createAllGlobal) {
        const wsSkillDir = path.join(windsurfBase, 'skills', 'web-vision');
        copySkillDirectory(CANONICAL_SKILL_DIR, wsSkillDir);
        installedPaths.push(wsSkillDir);

        const wsMcp = path.join(windsurfBase, 'mcp_config.json');
        mergeJsonMcpConfig(wsMcp, stdMcpEntry, 'mcpServers');
        installedPaths.push(wsMcp);
      }
    }

    if (targetIdes.includes('vscode-copilot')) {
      const copilotSkillDir = path.join(homeDir, '.copilot', 'skills', 'web-vision');
      copySkillDirectory(CANONICAL_SKILL_DIR, copilotSkillDir);
      installedPaths.push(copilotSkillDir);
    }
  }

  if (doProject) {
    if (targetIdes.some((i) => ['antigravity', 'codex'].includes(i))) {
      const projAgentsSkill = path.join(projectDir, '.agents', 'skills', 'web-vision');
      copySkillDirectory(CANONICAL_SKILL_DIR, projAgentsSkill);
      installedPaths.push(projAgentsSkill);
    }

    if (targetIdes.includes('antigravity')) {
      const projMcpConfig = path.join(projectDir, 'mcp_config.json');
      mergeJsonMcpConfig(projMcpConfig, stdMcpEntry, 'mcpServers');
      installedPaths.push(projMcpConfig);
    }

    if (targetIdes.includes('claude-code')) {
      const projClaudeSkill = path.join(projectDir, '.claude', 'skills', 'web-vision');
      copySkillDirectory(CANONICAL_SKILL_DIR, projClaudeSkill);
      installedPaths.push(projClaudeSkill);

      const projDotMcp = path.join(projectDir, '.mcp.json');
      mergeJsonMcpConfig(projDotMcp, stdMcpEntry, 'mcpServers');
      installedPaths.push(projDotMcp);
    }

    if (targetIdes.includes('cursor')) {
      const projCursorSkill = path.join(projectDir, '.cursor', 'skills', 'web-vision');
      copySkillDirectory(CANONICAL_SKILL_DIR, projCursorSkill);
      installedPaths.push(projCursorSkill);

      const cursorRuleFile = path.join(projectDir, '.cursor', 'rules', 'web-vision.mdc');
      fs.mkdirSync(path.dirname(cursorRuleFile), { recursive: true });
      fs.writeFileSync(cursorRuleFile, buildCursorMdcRule(projCursorSkill), 'utf8');
      installedPaths.push(cursorRuleFile);

      const projCursorMcp = path.join(projectDir, '.cursor', 'mcp.json');
      mergeJsonMcpConfig(projCursorMcp, stdMcpEntry, 'mcpServers');
      installedPaths.push(projCursorMcp);
    }

    if (targetIdes.includes('codex')) {
      const projCodexToml = path.join(projectDir, '.codex', 'config.toml');
      mergeCodexTomlConfig(projCodexToml, policy);
      installedPaths.push(projCodexToml);
    }

    if (targetIdes.includes('windsurf')) {
      const projWsSkill = path.join(projectDir, '.windsurf', 'skills', 'web-vision');
      copySkillDirectory(CANONICAL_SKILL_DIR, projWsSkill);
      installedPaths.push(projWsSkill);

      const wsRuleFile = path.join(projectDir, '.windsurf', 'rules', 'web-vision.md');
      fs.mkdirSync(path.dirname(wsRuleFile), { recursive: true });
      fs.writeFileSync(wsRuleFile, buildWindsurfRule(projWsSkill), 'utf8');
      installedPaths.push(wsRuleFile);
    }

    if (targetIdes.includes('vscode-copilot')) {
      const projGhSkill = path.join(projectDir, '.github', 'skills', 'web-vision');
      copySkillDirectory(CANONICAL_SKILL_DIR, projGhSkill);
      installedPaths.push(projGhSkill);

      const projVscodeMcp = path.join(projectDir, '.vscode', 'mcp.json');
      mergeJsonMcpConfig(projVscodeMcp, vscodeMcpEntry, 'servers');
      installedPaths.push(projVscodeMcp);
    }
  }

  log(`\x1b[32m  [OK] Web-Vision Portable Skill & MCP synced (${scope.toUpperCase()} | Policy: ${policy}).\x1b[0m`);
  for (const p of installedPaths.slice(0, 8)) {
    log(`       Synced: ${p}`);
  }
  if (installedPaths.length > 8) {
    log(`       ...and ${installedPaths.length - 8} additional IDE skill/MCP paths.`);
  }

  return {
    ok: true,
    scope,
    executionPolicy: policy,
    targetIdes,
    installedPaths
  };
}

/**
 * Re-syncs repository & existing global MCP files when executionPolicy changes.
 */
function syncMcpForPolicy(executionPolicy, options = {}) {
  const policy = normalizeExecutionPolicy(executionPolicy, 'always-foreground');
  const homeDir = resolveHomeDir(options.homeDir || null);
  const stdMcpEntry = {
    command: 'npx',
    args: buildMcpServerArgs(policy)
  };

  mergeJsonMcpConfig(path.join(PROJECT_ROOT, 'mcp_config.json'), stdMcpEntry, 'mcpServers');
  mergeJsonMcpConfig(path.join(PROJECT_ROOT, '.mcp.json'), stdMcpEntry, 'mcpServers');
  if (fs.existsSync(path.join(PROJECT_ROOT, '.codex', 'config.toml'))) {
    mergeCodexTomlConfig(path.join(PROJECT_ROOT, '.codex', 'config.toml'), policy);
  }

  const cursorGlobalMcp = path.join(homeDir, '.cursor', 'mcp.json');
  if (fs.existsSync(cursorGlobalMcp)) {
    mergeJsonMcpConfig(cursorGlobalMcp, stdMcpEntry, 'mcpServers');
  }
  const agyPluginMcp = path.join(
    homeDir,
    '.gemini',
    'config',
    'plugins',
    'chrome-devtools-plugin',
    'mcp_config.json'
  );
  if (fs.existsSync(agyPluginMcp)) {
    mergeJsonMcpConfig(agyPluginMcp, stdMcpEntry, 'mcpServers');
  }
}

if (require.main === module) {
  const args = process.argv.slice(2);
  let scope = 'global';
  let projectDir = null;
  let ide = 'all';
  let policy = null;

  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--project' && i + 1 < args.length) {
      projectDir = args[i + 1];
      scope = args.includes('--global') ? 'both' : 'project';
      i += 1;
    } else if (args[i] === '--scope' && i + 1 < args.length) {
      scope = args[i + 1];
      i += 1;
    } else if (args[i] === '--ide' && i + 1 < args.length) {
      ide = args[i + 1];
      i += 1;
    } else if (args[i] === '--execution' && i + 1 < args.length) {
      policy = normalizeExecutionPolicy(args[i + 1], null);
      i += 1;
    }
  }

  if (policy) {
    saveConfig({ executionPolicy: policy, executionPolicyConfirmed: true });
  }

  setupSkill({
    scope,
    projectDir,
    ide,
    executionPolicy: policy || loadConfig().executionPolicy
  });
}

module.exports = {
  CANONICAL_SKILL_DIR,
  buildMcpServerArgs,
  buildMcpPayload,
  syncCanonicalSkillBundle,
  copySkillDirectory,
  mergeJsonMcpConfig,
  mergeCodexTomlConfig,
  setupSkill,
  syncMcpForPolicy
};
