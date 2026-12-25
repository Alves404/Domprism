#!/usr/bin/env node
/**
 * Domprism Portable Skill Runtime Helper (domprism-runner.js)
 *
 * Bundled inside skills/domprism/scripts/ so Domprism works out of the box
 * in ANY project across Cursor, Claude Code, OpenAI Codex, Windsurf, VS Code
 * Copilot, and Google Antigravity — whether installed via:
 *   - `npx skills add Alves404/Domprism` (standalone skill directory)
 *   - `npx github:Alves404/Domprism --quickstart` / `npm run setup:skill`
 *
 * Subcommands:
 *   node domprism-runner.js preflight
 *   node domprism-runner.js set-policy <always-foreground|task-adaptive|headless>
 *   node domprism-runner.js bridge <screenshot.png|-> "<goal>" [--dom <dom.json>] [--compact]
 *
 * Zero external npm dependencies.
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawnSync } = require('child_process');

const SCRIPTS_DIR = __dirname;

function resolveHomeDir() {
  return process.env.DOMPRISM_HOME || process.env.WEB_VISION_HOME || os.homedir();
}

function getRuntimeFilePath() {
  return path.join(resolveHomeDir(), '.domprism', 'runtime.json');
}

function readRuntimeJson() {
  const rtPath = getRuntimeFilePath();
  if (!fs.existsSync(rtPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(rtPath, 'utf8'));
  } catch (e) {
    return null;
  }
}

function writeRuntimeJson(updates = {}) {
  const rtPath = getRuntimeFilePath();
  const dir = path.dirname(rtPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const existing = readRuntimeJson() || {};
  const next = {
    version: '2.2.0',
    executionPolicy: 'always-foreground',
    executionPolicyConfirmed: false,
    server: { host: '127.0.0.1', port: 5001, autoStart: true, lazyProvision: true },
    ...existing,
    ...updates,
    updatedAt: new Date().toISOString()
  };
  fs.writeFileSync(rtPath, JSON.stringify(next, null, 2) + '\n', 'utf8');
  return next;
}

function normalizePolicy(raw, fallback = 'always-foreground') {
  if (!raw || typeof raw !== 'string') return fallback;
  const clean = raw.trim().toLowerCase();
  if (['1', 'foreground', 'always-foreground', 'fg', 'live'].includes(clean)) return 'always-foreground';
  if (['2', 'adaptive', 'task-adaptive', 'task', 'contextual', 'auto', 'ask'].includes(clean)) return 'task-adaptive';
  if (['3', 'headless', 'background', 'bg', 'silent'].includes(clean)) return 'headless';
  return fallback;
}

/**
 * Locates full Domprism core installation if available on disk.
 */
function findInstallRoot() {
  const home = resolveHomeDir();
  const rt = readRuntimeJson();
  const candidates = [
    process.env.DOMPRISM_ROOT,
    path.resolve(SCRIPTS_DIR, '..', '..', '..'),
    path.resolve(SCRIPTS_DIR, '..', '..', '..', '..'),
    rt && rt.installRoot,
    path.join(home, '.domprism', 'core'),
    path.join(home, 'Domprism')
  ].filter(Boolean);

  for (const dir of candidates) {
    const bridgePath = path.join(dir, 'src', 'vision-bridge.js');
    const cfgStorePath = path.join(dir, 'src', 'config-store.js');
    if (fs.existsSync(bridgePath) && fs.existsSync(cfgStorePath)) {
      return path.resolve(dir);
    }
  }
  return null;
}

function probeServer(host = '127.0.0.1', port = 5001, timeoutMs = 800) {
  return new Promise((resolve) => {
    const req = http.get({ hostname: host, port, path: '/health', timeout: timeoutMs }, (res) => {
      res.resume();
      resolve(res.statusCode >= 200 && res.statusCode < 500);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

function bootstrapCoreCheckout() {
  if (process.env.DOMPRISM_NO_BOOTSTRAP === '1') return null;
  const targetDir = path.join(resolveHomeDir(), '.domprism', 'core');
  if (fs.existsSync(path.join(targetDir, 'src', 'vision-bridge.js'))) {
    return targetDir;
  }
  const repoUrl = process.env.DOMPRISM_REPO_URL || 'https://github.com/Alves404/Domprism.git';
  process.stderr.write(`[Domprism Skill] Bootstrapping Domprism core runtime into ${targetDir}...\n`);
  fs.mkdirSync(path.dirname(targetDir), { recursive: true });
  const gitRes = spawnSync('git', ['clone', '--depth', '1', repoUrl, targetDir], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe']
  });
  if (gitRes.status === 0 && fs.existsSync(path.join(targetDir, 'src', 'vision-bridge.js'))) {
    writeRuntimeJson({ installRoot: targetDir });
    return targetDir;
  }
  return null;
}

async function handlePreflight() {
  const installRoot = findInstallRoot();
  const rt = readRuntimeJson();

  let executionPolicy = (rt && rt.executionPolicy) || 'always-foreground';
  let executionPolicyConfirmed = Boolean(rt && rt.executionPolicyConfirmed);
  let host = (rt && rt.server && rt.server.host) || '127.0.0.1';
  let port = (rt && rt.server && rt.server.port) || 5001;
  let weightsReady = false;

  if (installRoot) {
    const configStore = require(path.join(installRoot, 'src', 'config-store.js'));
    const cfg = configStore.loadConfig();
    const resolved = configStore.resolveModelPaths(cfg, installRoot);
    executionPolicy = cfg.executionPolicy;
    executionPolicyConfirmed = Boolean(cfg.executionPolicyConfirmed || (rt && rt.executionPolicyConfirmed));
    host = cfg.server.host;
    port = cfg.server.port;
    weightsReady = Boolean(resolved.modelExists && (!resolved.isOfficial || resolved.mmprojExists));
  }

  const domExtractor =
    installRoot && fs.existsSync(path.join(installRoot, 'src', 'dom-extractor.js'))
      ? path.join(installRoot, 'src', 'dom-extractor.js')
      : path.join(SCRIPTS_DIR, 'dom-extractor.js');
  const qaTaskRunner =
    installRoot && fs.existsSync(path.join(installRoot, 'src', 'qa-task-runner.js'))
      ? path.join(installRoot, 'src', 'qa-task-runner.js')
      : path.join(SCRIPTS_DIR, 'qa-task-runner.js');

  const serverOnline = await probeServer(host, port);

  console.log(
    JSON.stringify({
      ok: true,
      version: '2.2.0',
      standaloneSkill: !installRoot,
      installRoot: installRoot || null,
      executionPolicy,
      executionPolicyConfirmed,
      serverEndpoint: `http://${host}:${port}`,
      serverOnline,
      weightsReady,
      helpers: {
        domExtractor,
        qaTaskRunner
      },
      runner: path.join(SCRIPTS_DIR, 'domprism-runner.js')
    })
  );
}

function handleSetPolicy(rawPolicy) {
  if (!rawPolicy) {
    console.error(JSON.stringify({ ok: false, error: 'Missing policy. Expected always-foreground, task-adaptive, or headless.' }));
    process.exit(1);
  }
  const policy = normalizePolicy(rawPolicy, null);
  if (!policy) {
    console.error(JSON.stringify({ ok: false, error: `Invalid policy "${rawPolicy}". Use always-foreground, task-adaptive, or headless.` }));
    process.exit(1);
  }

  const installRoot = findInstallRoot();
  const savedRt = writeRuntimeJson({
    ...(installRoot ? { installRoot } : {}),
    executionPolicy: policy,
    executionPolicyConfirmed: true
  });

  if (installRoot) {
    try {
      const configStore = require(path.join(installRoot, 'src', 'config-store.js'));
      configStore.saveConfig({
        executionPolicy: policy,
        executionPolicyConfirmed: true
      });
      const setupSkillPath = path.join(installRoot, 'scripts', 'setup-skill.js');
      if (fs.existsSync(setupSkillPath)) {
        const { syncMcpForPolicy } = require(setupSkillPath);
        if (typeof syncMcpForPolicy === 'function') {
          syncMcpForPolicy(policy, { quiet: true });
        }
      }
    } catch (e) {}
  }

  console.log(
    JSON.stringify({
      ok: true,
      executionPolicy: savedRt.executionPolicy,
      executionPolicyConfirmed: true
    })
  );
}

async function handleBridge(bridgeArgs) {
  let installRoot = findInstallRoot();

  // Standalone fast-path when installed purely via `npx skills add` without full repo yet
  if (!installRoot) {
    const imgArg = bridgeArgs[0];
    let domFile = null;
    let compact = false;
    let forceVision = false;
    const goalParts = [];

    for (let i = 1; i < bridgeArgs.length; i += 1) {
      if (bridgeArgs[i] === '--dom' && i + 1 < bridgeArgs.length) {
        domFile = bridgeArgs[i + 1];
        i += 1;
      } else if (bridgeArgs[i] === '--compact') {
        compact = true;
      } else if (bridgeArgs[i] === '--force-vision') {
        forceVision = true;
      } else if (bridgeArgs[i] === '--port' || bridgeArgs[i] === '--host') {
        i += 1;
      } else if (!bridgeArgs[i].startsWith('--')) {
        goalParts.push(bridgeArgs[i]);
      }
    }

    const goal = goalParts.join(' ');
    let domParsed = null;
    if (domFile && fs.existsSync(path.resolve(domFile))) {
      try {
        domParsed = JSON.parse(fs.readFileSync(path.resolve(domFile), 'utf8'));
      } catch (e) {}
    }

    const { tryFastPath } = require(path.join(SCRIPTS_DIR, 'action-validation.js'));
    const region = domParsed && domParsed.region;
    const toViewport = (el) => (region ? { x: el.x + region.x, y: el.y + region.y } : { x: el.x, y: el.y });
    const fastCandidate = !forceVision ? tryFastPath(goal, domParsed) : null;

    if (fastCandidate) {
      const payload = {
        ok: true,
        engine: 'dom-fast-path',
        confidence: 'exact',
        elapsedMs: 0,
        recommendedAction: {
          action: 'click',
          targetText: fastCandidate.text || fastCandidate.id,
          id: fastCandidate.id || null,
          ...toViewport(fastCandidate),
          fastPaced: true
        }
      };
      console.log(compact ? JSON.stringify(payload) : JSON.stringify(payload, null, 2));
      return;
    }

    if (imgArg === '-') {
      const abstainPayload = {
        ok: false,
        engine: 'dom-only',
        confidence: 'none',
        elapsedMs: 0,
        recommendedAction: { action: 'abstain', reason: 'capture_required' }
      };
      console.log(compact ? JSON.stringify(abstainPayload) : JSON.stringify(abstainPayload, null, 2));
      return;
    }

    installRoot = bootstrapCoreCheckout();
    if (!installRoot) {
      console.error(
        JSON.stringify({
          ok: false,
          error: 'Domprism local VLM core not installed yet. Run "npx github:Alves404/Domprism --quickstart" once.'
        })
      );
      process.exit(1);
    }
  }

  const bridgeScript = path.join(installRoot, 'src', 'vision-bridge.js');
  const child = spawnSync(process.execPath, [bridgeScript, ...bridgeArgs], {
    encoding: 'utf8',
    env: process.env
  });

  if (child.stderr) process.stderr.write(child.stderr);
  if (child.stdout) process.stdout.write(child.stdout);
  process.exit(child.status !== null ? child.status : 1);
}

async function main() {
  const [subcmd, ...rest] = process.argv.slice(2);

  if (!subcmd || subcmd === '--help' || subcmd === '-h') {
    console.log(`Domprism Portable Skill Runner v2.2.0
Usage:
  node domprism-runner.js preflight
  node domprism-runner.js set-policy <always-foreground|task-adaptive|headless>
  node domprism-runner.js bridge <screenshot.png|-> "<goal>" [--dom <dom.json>] [--compact]`);
    return;
  }

  if (subcmd === 'preflight') {
    await handlePreflight();
    return;
  }

  if (subcmd === 'set-policy') {
    handleSetPolicy(rest[0]);
    return;
  }

  if (subcmd === 'bridge') {
    await handleBridge(rest);
    return;
  }

  console.error(JSON.stringify({ ok: false, error: `Unknown domprism-runner subcommand: ${subcmd}` }));
  process.exit(1);
}

main().catch((err) => {
  console.error(JSON.stringify({ ok: false, error: err.message }));
  process.exit(1);
});
