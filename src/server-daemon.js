/**
 * Web-Vision Detached Background Server Daemon & Lazy Provisioner
 *
 * Eliminates the need for users to keep a second terminal open running
 * `npm run start:auto` or download 1.7 GB of weights upfront before trying
 * Web-Vision:
 * - Probes local llama-server readiness (:5001)
 * - Lazily downloads hardware-matched llama.cpp engine + pinned Moondream 2 Q4_K
 *   weights on the first visual VLM step (strictly enforcing the Hardware Safety
 *   Traffic Light and routing progress logs to stderr so stdout JSON stays clean)
 * - Spawns llama-server as a detached background daemon with PID tracking
 *
 * Zero external npm dependencies.
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn, spawnSync } = require('child_process');

const {
  PROJECT_ROOT,
  getGlobalRuntimeDir,
  loadConfig,
  resolveModelPaths
} = require('./config-store');
const {
  evaluateHardwareProfile,
  buildLlamaArgs,
  resolveLlamaBinary
} = require('./hardware-detector');
const { installOfficialMoondream } = require('./model-manager');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getDaemonPidPath(homeOverride = null) {
  return path.join(getGlobalRuntimeDir(homeOverride), 'llama-server.pid');
}

/**
 * Checks whether local llama-server is responding on host:port.
 */
function isServerOnline(host = '127.0.0.1', port = 5001, timeoutMs = 1000) {
  const checkPath = (urlPath) =>
    new Promise((resolve) => {
      const req = http.get(
        {
          hostname: host,
          port,
          path: urlPath,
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

  return checkPath('/health').then((ok) => (ok ? true : checkPath('/v1/models')));
}

/**
 * Redirects console.log output to stderr during lazy provisioning so callers
 * reading JSON from stdout (MCP / Skill runners) receive pure JSON.
 */
async function withStderrLogging(fn) {
  const origLog = console.log;
  const origWrite = process.stdout.write.bind(process.stdout);
  const stderrWrite = process.stderr.write.bind(process.stderr);

  console.log = (...args) => {
    stderrWrite(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ') + '\n');
  };
  process.stdout.write = (chunk, encoding, cb) => stderrWrite(chunk, encoding, cb);

  try {
    return await fn();
  } finally {
    console.log = origLog;
    process.stdout.write = origWrite;
  }
}

/**
 * Ensures the hardware-matched llama.cpp binary and configured model weights
 * exist on disk, lazily provisioning them if allowed and hardware-safe.
 */
async function ensureEngineAndWeights(options = {}) {
  const rootDir = options.rootDir || PROJECT_ROOT;
  const cfg = options.config || loadConfig();
  const allowLazy = options.allowLazyProvision !== false && cfg.server.lazyProvision !== false;
  const hw = options.hardware || evaluateHardwareProfile();

  const initialPlan = buildLlamaArgs(hw, { config: cfg });
  if (initialPlan.safety.blocked && !cfg.model.forcedOverride && !options.force) {
    throw new Error(`Hardware safety block (${initialPlan.safety.level.toUpperCase()}): ${initialPlan.safety.reason}`);
  }

  let llamaBin = resolveLlamaBinary();
  if (!llamaBin) {
    if (!allowLazy) {
      throw new Error('llama-server binary not installed. Run "npm run setup:engine" or "npm start".');
    }
    await withStderrLogging(async () => {
      process.stderr.write('[Web-Vision] Lazy-installing hardware-matched llama.cpp engine...\n');
      const { setupEngine } = require('../scripts/setup-engine');
      await setupEngine({ backend: hw.profile.backend });
    });
    llamaBin = resolveLlamaBinary();
  }

  let resolved = resolveModelPaths(cfg, rootDir);
  const weightsMissing = !resolved.modelExists || (resolved.isOfficial && !resolved.mmprojExists);

  if (weightsMissing) {
    if (!allowLazy || !resolved.isOfficial) {
      throw new Error(
        `Vision model weights missing (${resolved.modelFile}). Run "npm run download:models" or "/model" in "npm start".`
      );
    }
    await withStderrLogging(async () => {
      process.stderr.write('[Web-Vision] First visual VLM query detected — downloading pinned Moondream 2 Q4_K weights...\n');
      await installOfficialMoondream({
        rootDir,
        forcedOverride: Boolean(cfg.model.forcedOverride || options.force),
        quiet: Boolean(options.quiet)
      });
    });
    resolved = resolveModelPaths(loadConfig(), rootDir);
  }

  const finalPlan = buildLlamaArgs(hw, { config: loadConfig() });
  if (finalPlan.safety.blocked && !cfg.model.forcedOverride && !options.force) {
    throw new Error(`Hardware safety block (${finalPlan.safety.level.toUpperCase()}): ${finalPlan.safety.reason}`);
  }

  return {
    llamaBin,
    resolved,
    hardware: hw,
    plan: finalPlan
  };
}

/**
 * Ensures local llama-server is online on host:port, spawning it as a detached
 * background daemon if offline.
 */
async function ensureServerRunning(options = {}) {
  const rootDir = options.rootDir || PROJECT_ROOT;
  const cfg = options.config || loadConfig();
  const host = options.host || cfg.server.host || '127.0.0.1';
  const port = Number(options.port || cfg.server.port || 5001);
  const startupTimeoutMs = options.startupTimeoutMs || 15000;

  if (await isServerOnline(host, port, 900)) {
    return { online: true, startedNow: false, host, port };
  }

  if (typeof options.customSpawner === 'function') {
    const customRes = await options.customSpawner({ host, port, config: cfg });
    const online = await isServerOnline(host, port, 900);
    return { online, startedNow: true, host, port, ...(customRes || {}) };
  }

  const { llamaBin, plan } = await ensureEngineAndWeights({
    ...options,
    rootDir,
    config: cfg
  });

  if (!llamaBin || !fs.existsSync(llamaBin)) {
    throw new Error('llama-server binary unavailable after provisioning check.');
  }

  const spawnArgs = [...plan.args];
  const hostIdx = spawnArgs.indexOf('--host');
  if (hostIdx !== -1 && hostIdx + 1 < spawnArgs.length) spawnArgs[hostIdx + 1] = host;
  const portIdx = spawnArgs.indexOf('--port');
  if (portIdx !== -1 && portIdx + 1 < spawnArgs.length) spawnArgs[portIdx + 1] = String(port);

  const libEnv = { ...process.env };
  const engineDir = path.dirname(llamaBin);
  if (os.platform() === 'linux') {
    libEnv.LD_LIBRARY_PATH = libEnv.LD_LIBRARY_PATH
      ? `${engineDir}:${libEnv.LD_LIBRARY_PATH}`
      : engineDir;
  } else if (os.platform() === 'darwin') {
    libEnv.DYLD_LIBRARY_PATH = libEnv.DYLD_LIBRARY_PATH
      ? `${engineDir}:${libEnv.DYLD_LIBRARY_PATH}`
      : engineDir;
  }

  const logPath = path.join(rootDir, 'llama-server.log');
  const logFd = fs.openSync(logPath, 'a');

  let child;
  try {
    child = spawn(llamaBin, spawnArgs, {
      cwd: rootDir,
      env: libEnv,
      detached: true,
      stdio: ['ignore', logFd, logFd]
    });
    child.unref();
  } finally {
    try {
      fs.closeSync(logFd);
    } catch (e) {}
  }

  const pidPath = getDaemonPidPath(options.homeDir || null);
  try {
    fs.mkdirSync(path.dirname(pidPath), { recursive: true });
    fs.writeFileSync(
      pidPath,
      JSON.stringify(
        {
          pid: child.pid,
          host,
          port,
          logPath,
          startedAt: new Date().toISOString()
        },
        null,
        2
      ) + '\n',
      'utf8'
    );
  } catch (e) {}

  const deadline = Date.now() + startupTimeoutMs;
  while (Date.now() < deadline) {
    await sleep(350);
    if (await isServerOnline(host, port, 900)) {
      return { online: true, startedNow: true, pid: child.pid, host, port, logPath };
    }
  }

  return { online: false, startedNow: true, pid: child.pid, host, port, logPath };
}

/**
 * Cleanly terminates any detached background llama-server tracked in llama-server.pid.
 */
function stopBackgroundServer(options = {}) {
  const pidPath = getDaemonPidPath(options.homeDir || null);
  if (!fs.existsSync(pidPath)) {
    return { stopped: false, reason: 'no_pid_file' };
  }

  let meta = null;
  try {
    meta = JSON.parse(fs.readFileSync(pidPath, 'utf8'));
  } catch (e) {}

  try {
    fs.unlinkSync(pidPath);
  } catch (e) {}

  const pid = meta && Number(meta.pid);
  if (!Number.isInteger(pid) || pid <= 0) {
    return { stopped: false, reason: 'invalid_pid' };
  }

  try {
    if (os.platform() === 'win32') {
      spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      process.kill(pid, 'SIGTERM');
    }
    return { stopped: true, pid };
  } catch (err) {
    return { stopped: false, pid, reason: err.code || err.message };
  }
}

module.exports = {
  getDaemonPidPath,
  isServerOnline,
  ensureEngineAndWeights,
  ensureServerRunning,
  stopBackgroundServer
};
