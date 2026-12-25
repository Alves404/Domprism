/**
 * Domprism Configuration Store & Pinned Official Model Registry
 *
 * Manages persistent Hybrid / Standalone mode settings, primary AI IDE pairing,
 * Execution Visibility policies (always-foreground, task-adaptive, headless),
 * global runtime pointer (~/.domprism/runtime.json), and active local vision
 * model paths in config/domprism.json.
 *
 * Zero external npm dependencies. Compatible with Linux, macOS, and Windows.
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const CONFIG_DIR = path.join(PROJECT_ROOT, 'config');
const CONFIG_PATH = path.join(CONFIG_DIR, 'domprism.json');

/**
 * Official pinned Moondream 2 Q4_K stack — validated for high QA precision
 * and ultra-low hardware consumption (< 2.2 GB active memory).
 */
const OFFICIAL_MODEL = Object.freeze({
  id: 'official-moondream2',
  name: 'Moondream 2 (Q4_K_M Official Pinned)',
  textFilename: 'moondream2-q4_k.gguf',
  textRelPath: 'models/moondream2-q4_k.gguf',
  textUrl: 'https://huggingface.co/corono1/moondream2-2b-q4_k_m-gguf/resolve/main/moondream2-text-model-q4_k_m.gguf',
  textOriginRepo: 'corono1/moondream2-2b-q4_k_m-gguf',
  approxTextBytes: 919601152, // ~877 MB
  mmprojFilename: 'moondream2-mmproj-f16.gguf',
  mmprojRelPath: 'models/moondream2-mmproj-f16.gguf',
  mmprojUrl: 'https://huggingface.co/moondream/moondream2-gguf/resolve/main/moondream2-mmproj-f16.gguf',
  mmprojOriginRepo: 'moondream/moondream2-gguf',
  approxMmprojBytes: 910163968, // ~868 MB
  templateRelPath: 'templates/moondream.jinja'
});

const SUPPORTED_MODES = Object.freeze(['hybrid', 'standalone']);
const SUPPORTED_IDES = Object.freeze([
  'antigravity',
  'codex',
  'cursor',
  'claude-code',
  'windsurf',
  'vscode-copilot'
]);
const SUPPORTED_EXECUTION_POLICIES = Object.freeze([
  'always-foreground',
  'task-adaptive',
  'headless'
]);

/**
 * Resolves effective home directory (honoring DOMPRISM_HOME / legacy WEB_VISION_HOME for isolated testing).
 */
function resolveHomeDir(homeOverride = null) {
  return homeOverride || process.env.DOMPRISM_HOME || process.env.WEB_VISION_HOME || os.homedir();
}

/**
 * Resolves ~/.domprism global runtime directory and pointer file path.
 */
function getGlobalRuntimeDir(homeOverride = null) {
  return path.join(resolveHomeDir(homeOverride), '.domprism');
}

function getGlobalRuntimePath(homeOverride = null) {
  return path.join(getGlobalRuntimeDir(homeOverride), 'runtime.json');
}

/**
 * Expands leading ~ to the user's home directory across POSIX and Windows.
 */
function expandHome(inputPath, homeOverride = null) {
  if (!inputPath || typeof inputPath !== 'string') return inputPath;
  const trimmed = inputPath.trim().replace(/^["']|["']$/g, '');
  const home = resolveHomeDir(homeOverride);
  if (trimmed === '~') return home;
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    return path.join(home, trimmed.slice(2));
  }
  return trimmed;
}

/**
 * Resolves a stored path (relative to project root or absolute) to an absolute path.
 */
function resolveStoredPath(storedPath, rootDir = PROJECT_ROOT) {
  if (!storedPath || typeof storedPath !== 'string') return null;
  const expanded = expandHome(storedPath);
  if (path.isAbsolute(expanded)) {
    return path.normalize(expanded);
  }
  return path.resolve(rootDir, expanded);
}

/**
 * Converts an absolute path inside the project into a clean portable relative path;
 * keeps external paths absolute.
 */
function toPortablePath(targetPath, rootDir = PROJECT_ROOT) {
  if (!targetPath) return null;
  const abs = resolveStoredPath(targetPath, rootDir);
  const rel = path.relative(rootDir, abs);
  if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) {
    return rel.split(path.sep).join('/');
  }
  return abs;
}

/**
 * Normalizes user-supplied execution policy aliases to canonical policy strings.
 */
function normalizeExecutionPolicy(value, fallback = 'always-foreground') {
  if (!value || typeof value !== 'string') return fallback;
  const clean = value.trim().toLowerCase();
  if (['1', 'foreground', 'always-foreground', 'fg', 'live'].includes(clean)) {
    return 'always-foreground';
  }
  if (['2', 'adaptive', 'task-adaptive', 'task', 'contextual', 'auto', 'ask'].includes(clean)) {
    return 'task-adaptive';
  }
  if (['3', 'headless', 'background', 'bg', 'silent'].includes(clean)) {
    return 'headless';
  }
  return SUPPORTED_EXECUTION_POLICIES.includes(clean) ? clean : fallback;
}

/**
 * Returns a fresh default configuration object.
 */
function getDefaultConfig() {
  return {
    version: '2.2.0',
    mode: 'hybrid',
    primaryIde: 'antigravity',
    executionPolicy: 'always-foreground',
    executionPolicyConfirmed: false,
    server: {
      host: '127.0.0.1',
      port: 5001,
      autoStart: true,
      lazyProvision: true
    },
    model: {
      source: OFFICIAL_MODEL.id,
      name: OFFICIAL_MODEL.name,
      modelPath: OFFICIAL_MODEL.textRelPath,
      mmprojPath: OFFICIAL_MODEL.mmprojRelPath,
      chatTemplatePath: OFFICIAL_MODEL.templateRelPath,
      customUrl: null,
      customMmprojUrl: null,
      customDirectory: null,
      forcedOverride: false
    }
  };
}

/**
 * Deep-merges user config over defaults so missing fields never break upgrades.
 */
function normalizeConfig(raw = {}) {
  const base = getDefaultConfig();
  const mode = SUPPORTED_MODES.includes(raw.mode) ? raw.mode : base.mode;
  const primaryIde = raw.primaryIde || base.primaryIde;
  const executionPolicy = normalizeExecutionPolicy(raw.executionPolicy, base.executionPolicy);
  const executionPolicyConfirmed = Boolean(raw.executionPolicyConfirmed);

  const serverRaw = raw.server && typeof raw.server === 'object' ? raw.server : {};
  const portNum = parseInt(serverRaw.port, 10);

  const modelRaw = raw.model && typeof raw.model === 'object' ? raw.model : {};
  const isOfficial = !modelRaw.source || modelRaw.source === OFFICIAL_MODEL.id;

  return {
    version: '2.2.0',
    mode,
    primaryIde,
    executionPolicy,
    executionPolicyConfirmed,
    updatedAt: raw.updatedAt || null,
    server: {
      host: typeof serverRaw.host === 'string' && serverRaw.host.trim() ? serverRaw.host.trim() : base.server.host,
      port: Number.isFinite(portNum) && portNum > 0 && portNum < 65536 ? portNum : base.server.port,
      autoStart: serverRaw.autoStart !== undefined ? Boolean(serverRaw.autoStart) : base.server.autoStart,
      lazyProvision: serverRaw.lazyProvision !== undefined ? Boolean(serverRaw.lazyProvision) : base.server.lazyProvision
    },
    model: {
      source: isOfficial ? OFFICIAL_MODEL.id : modelRaw.source,
      name: modelRaw.name || (isOfficial ? OFFICIAL_MODEL.name : 'Custom Local GGUF Model'),
      modelPath:
        modelRaw.modelPath !== undefined
          ? modelRaw.modelPath
          : base.model.modelPath,
      mmprojPath:
        modelRaw.mmprojPath !== undefined
          ? modelRaw.mmprojPath
          : isOfficial
          ? base.model.mmprojPath
          : null,
      chatTemplatePath:
        modelRaw.chatTemplatePath !== undefined
          ? modelRaw.chatTemplatePath
          : isOfficial
          ? base.model.chatTemplatePath
          : null,
      customUrl: modelRaw.customUrl || null,
      customMmprojUrl: modelRaw.customMmprojUrl || null,
      customDirectory: modelRaw.customDirectory || null,
      forcedOverride: Boolean(modelRaw.forcedOverride)
    }
  };
}

/**
 * Checks whether the user has explicitly saved a config file yet.
 */
function hasSavedConfig(configFile = CONFIG_PATH) {
  return fs.existsSync(configFile);
}

/**
 * Loads global runtime metadata from ~/.domprism/runtime.json if present.
 */
function loadGlobalRuntime(homeOverride = null) {
  const runtimePath = getGlobalRuntimePath(homeOverride);
  if (!fs.existsSync(runtimePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(runtimePath, 'utf8'));
  } catch (err) {
    return null;
  }
}

/**
 * Syncs global runtime pointer (~/.domprism/runtime.json) so portable Skills
 * running from external repositories can locate Domprism and user execution preferences.
 */
function syncGlobalRuntime(config, options = {}) {
  const cfg = normalizeConfig(config || {});
  const runtimePath = getGlobalRuntimePath(options.homeDir || null);
  const runtimeDir = path.dirname(runtimePath);
  const installRoot = options.installRoot || PROJECT_ROOT;

  try {
    if (!fs.existsSync(runtimeDir)) {
      fs.mkdirSync(runtimeDir, { recursive: true });
    }
    const existing = loadGlobalRuntime(options.homeDir || null) || {};
    const payload = {
      ...existing,
      version: '2.2.0',
      installRoot,
      mode: cfg.mode,
      primaryIde: cfg.primaryIde,
      executionPolicy: cfg.executionPolicy,
      executionPolicyConfirmed: cfg.executionPolicyConfirmed,
      server: cfg.server,
      updatedAt: new Date().toISOString()
    };
    fs.writeFileSync(runtimePath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
    return payload;
  } catch (err) {
    return null;
  }
}

/**
 * Loads config/domprism.json (falling back to global runtime executionPolicy if local config is absent).
 */
function loadConfig(configFile = CONFIG_PATH) {
  if (!fs.existsSync(configFile)) {
    const def = getDefaultConfig();
    if (configFile === CONFIG_PATH) {
      const globalRt = loadGlobalRuntime();
      if (globalRt && globalRt.executionPolicy) {
        return normalizeConfig({
          ...def,
          executionPolicy: globalRt.executionPolicy,
          executionPolicyConfirmed: Boolean(globalRt.executionPolicyConfirmed),
          server: { ...def.server, ...(globalRt.server || {}) }
        });
      }
    }
    return def;
  }
  try {
    const rawText = fs.readFileSync(configFile, 'utf8');
    const parsed = JSON.parse(rawText);
    return normalizeConfig(parsed);
  } catch (err) {
    return getDefaultConfig();
  }
}

/**
 * Merges updates into the active config and persists to disk.
 * When saving to the primary CONFIG_PATH, also mirrors runtime pointer to ~/.domprism/runtime.json.
 */
function saveConfig(updates = {}, configFile = CONFIG_PATH, options = {}) {
  const existing = loadConfig(configFile);
  const merged = normalizeConfig({
    ...existing,
    ...updates,
    updatedAt: new Date().toISOString(),
    server: {
      ...existing.server,
      ...(updates.server || {})
    },
    model: {
      ...existing.model,
      ...(updates.model || {})
    }
  });

  const dir = path.dirname(configFile);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(configFile, JSON.stringify(merged, null, 2) + '\n', 'utf8');

  if (configFile === CONFIG_PATH && options.syncGlobal !== false) {
    syncGlobalRuntime(merged, options);
  }

  return merged;
}

/**
 * Resolves configured model, mmproj, and template paths to absolute paths
 * and checks file existence on disk.
 */
function resolveModelPaths(config = null, rootDir = PROJECT_ROOT) {
  const cfg = config ? normalizeConfig(config) : loadConfig();
  const modelFile = resolveStoredPath(cfg.model.modelPath, rootDir);
  const mmprojFile = cfg.model.mmprojPath ? resolveStoredPath(cfg.model.mmprojPath, rootDir) : null;
  const chatTemplateFile = cfg.model.chatTemplatePath
    ? resolveStoredPath(cfg.model.chatTemplatePath, rootDir)
    : null;

  return {
    source: cfg.model.source,
    name: cfg.model.name,
    isOfficial: cfg.model.source === OFFICIAL_MODEL.id,
    forcedOverride: Boolean(cfg.model.forcedOverride),
    modelFile,
    modelExists: Boolean(modelFile && fs.existsSync(modelFile)),
    mmprojFile,
    mmprojExists: Boolean(mmprojFile && fs.existsSync(mmprojFile)),
    chatTemplateFile,
    chatTemplateExists: Boolean(chatTemplateFile && fs.existsSync(chatTemplateFile))
  };
}

module.exports = {
  PROJECT_ROOT,
  CONFIG_DIR,
  CONFIG_PATH,
  OFFICIAL_MODEL,
  SUPPORTED_MODES,
  SUPPORTED_IDES,
  SUPPORTED_EXECUTION_POLICIES,
  resolveHomeDir,
  getGlobalRuntimeDir,
  getGlobalRuntimePath,
  loadGlobalRuntime,
  syncGlobalRuntime,
  normalizeExecutionPolicy,
  expandHome,
  resolveStoredPath,
  toPortablePath,
  getDefaultConfig,
  normalizeConfig,
  hasSavedConfig,
  loadConfig,
  saveConfig,
  resolveModelPaths
};
