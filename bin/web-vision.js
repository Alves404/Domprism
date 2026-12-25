#!/usr/bin/env node
/**
 * Web-Vision CLI Entrypoint (agy-inspired Interactive Terminal Control Panel)
 *
 * Launch interactive panel:
 *   npm start
 *   node bin/web-vision.js
 *
 * Direct non-interactive subcommands:
 *   node bin/web-vision.js --quickstart [--execution <policy>] [--project <dir>] [--yes]
 *   node bin/web-vision.js --install-skill [--project <dir>] [--ide <name>] [--scope <global|project|both>]
 *   node bin/web-vision.js --execution <always-foreground|task-adaptive|headless>
 *   node bin/web-vision.js --demo
 *   node bin/web-vision.js --setup [--force]
 *   node bin/web-vision.js --hardware
 *   node bin/web-vision.js --doctor
 *   node bin/web-vision.js --benchmark [--write-docs]
 *   node bin/web-vision.js --ide
 *   node bin/web-vision.js --start [--force]
 *   node bin/web-vision.js --stop
 *   node bin/web-vision.js --help
 *   node bin/web-vision.js --version
 */

'use strict';

const { runCliEntry } = require('../src/cli-panel');

runCliEntry(process.argv.slice(2)).catch((err) => {
  console.error(`\x1b[31m[FATAL] ${err && err.message ? err.message : err}\x1b[0m`);
  process.exit(1);
});
