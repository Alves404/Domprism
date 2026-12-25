#!/usr/bin/env node
/**
 * Domprism CLI Entrypoint (agy-inspired Interactive Terminal Control Panel)
 *
 * Launch interactive panel:
 *   npm start
 *   node bin/domprism.js
 *
 * Direct non-interactive subcommands:
 *   node bin/domprism.js --quickstart [--execution <policy>] [--project <dir>] [--yes]
 *   node bin/domprism.js --install-skill [--project <dir>] [--ide <name>] [--scope <global|project|both>]
 *   node bin/domprism.js --execution <always-foreground|task-adaptive|headless>
 *   node bin/domprism.js --demo
 *   node bin/domprism.js --setup [--force]
 *   node bin/domprism.js --hardware
 *   node bin/domprism.js --doctor
 *   node bin/domprism.js --benchmark [--write-docs]
 *   node bin/domprism.js --ide
 *   node bin/domprism.js --start [--force]
 *   node bin/domprism.js --stop
 *   node bin/domprism.js --help
 *   node bin/domprism.js --version
 */

'use strict';

const { runCliEntry } = require('../src/cli-panel');

runCliEntry(process.argv.slice(2)).catch((err) => {
  console.error(`\x1b[31m[FATAL] ${err && err.message ? err.message : err}\x1b[0m`);
  process.exit(1);
});
