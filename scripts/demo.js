/**
 * Web-Vision 5-Second Local Interactive Playground Launcher (`npm run demo`)
 *
 * Serves `docs/demo/playground.html` alongside live `/src/dom-extractor.js` and
 * `/src/qa-task-runner.js` on a zero-dependency localhost HTTP server and opens
 * the user's browser so curious developers can experience the glowing `#10b981`
 * visual selection, DOM compression (-97%), and step progression in 5 seconds —
 * before downloading 1.7 GB of weights or configuring anything.
 *
 * Usage:
 *   npm run demo
 *   node scripts/demo.js [--smoke-test] [--no-open] [--port <number>]
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const PLAYGROUND_HTML = path.join(PROJECT_ROOT, 'docs', 'demo', 'playground.html');

const ROUTES = {
  '/': { file: PLAYGROUND_HTML, type: 'text/html; charset=utf-8' },
  '/index.html': { file: PLAYGROUND_HTML, type: 'text/html; charset=utf-8' },
  '/src/dom-extractor.js': {
    file: path.join(PROJECT_ROOT, 'src', 'dom-extractor.js'),
    type: 'application/javascript; charset=utf-8'
  },
  '/src/qa-task-runner.js': {
    file: path.join(PROJECT_ROOT, 'src', 'qa-task-runner.js'),
    type: 'application/javascript; charset=utf-8'
  }
};

function openBrowserUrl(targetUrl) {
  const platform = os.platform();
  try {
    if (platform === 'win32') {
      const child = spawn('cmd', ['/c', 'start', '', targetUrl], { detached: true, stdio: 'ignore' });
      child.unref();
      return true;
    }
    if (platform === 'darwin') {
      const child = spawn('open', [targetUrl], { detached: true, stdio: 'ignore' });
      child.unref();
      return true;
    }
    if (process.env.DISPLAY || process.env.WAYLAND_DISPLAY) {
      const child = spawn('xdg-open', [targetUrl], { detached: true, stdio: 'ignore' });
      child.unref();
      return true;
    }
  } catch (e) {}
  return false;
}

function createPlaygroundServer() {
  return http.createServer((req, res) => {
    const cleanPath = (req.url || '/').split('?')[0];
    const route = ROUTES[cleanPath];
    if (!route || !fs.existsSync(route.file)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': route.type,
      'Cache-Control': 'no-store'
    });
    res.end(fs.readFileSync(route.file));
  });
}

async function launchPlaygroundDemo(options = {}) {
  const port = Number(options.port || 0);
  const server = createPlaygroundServer();

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });

  const boundPort = server.address().port;
  const baseUrl = `http://127.0.0.1:${boundPort}`;
  const demoUrl = `${baseUrl}/?autorun=1`;

  if (options.smokeTest) {
    try {
      const fetchText = (urlPath) =>
        new Promise((resolve, reject) => {
          http
            .get(`${baseUrl}${urlPath}`, (res) => {
              let body = '';
              res.setEncoding('utf8');
              res.on('data', (c) => {
                body += c;
              });
              res.on('end', () => resolve({ status: res.statusCode, body }));
            })
            .on('error', reject);
        });

      const homeRes = await fetchText('/');
      const helperRes = await fetchText('/src/qa-task-runner.js');
      if (homeRes.status !== 200 || !homeRes.body.includes('Web-Vision v2.1')) {
        throw new Error('Playground HTML smoke test failed');
      }
      if (helperRes.status !== 200 || !helperRes.body.includes('highlightAndSelect')) {
        throw new Error('Playground helper JS smoke test failed');
      }
      return { ok: true, url: demoUrl, port: boundPort };
    } finally {
      server.close();
    }
  }

  console.log('\n\x1b[36m============================================================================\x1b[0m');
  console.log('\x1b[36m\x1b[1m  WEB-VISION v2.1 — 5-SECOND LIVE VISUAL PLAYGROUND\x1b[0m');
  console.log('\x1b[36m============================================================================\x1b[0m');
  console.log(`  • Live Auto-Pilot URL: \x1b[92m\x1b[1m${demoUrl}\x1b[0m`);
  console.log(`  • AI IDE Test Prompt:  \x1b[33m"Use web-vision to complete the workflow at ${baseUrl}"\x1b[0m`);

  if (!options.noOpen) {
    const opened = openBrowserUrl(demoUrl);
    if (opened) {
      console.log('  • Browser launched! Watch the glowing #10b981 auto-pilot run live on screen.');
    } else {
      console.log('  • Open the URL above in Chrome/Chromium (or test it via your AI IDE Skill).');
    }
  }

  if (options.keepOpenMs) {
    console.log(`  • Playground server active for ${Math.round(options.keepOpenMs / 1000)}s...\n`);
    await new Promise((resolve) => setTimeout(resolve, options.keepOpenMs));
    server.close();
    return { ok: true, url: demoUrl, port: boundPort };
  }

  console.log('  • Press Ctrl+C anytime to stop the local playground server.\n');
  await new Promise((resolve) => {
    const shutdown = () => {
      server.close(() => resolve());
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  });

  return { ok: true, url: demoUrl, port: boundPort };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const smokeTest = args.includes('--smoke-test');
  const noOpen = args.includes('--no-open');
  const portIdx = args.indexOf('--port');
  const port = portIdx !== -1 && portIdx + 1 < args.length ? parseInt(args[portIdx + 1], 10) : 0;

  launchPlaygroundDemo({ smokeTest, noOpen, port })
    .then((res) => {
      if (smokeTest) {
        console.log(JSON.stringify(res));
      }
    })
    .catch((err) => {
      console.error(`\x1b[31m[ERROR] Playground failed: ${err.message}\x1b[0m`);
      process.exit(1);
    });
}

module.exports = { createPlaygroundServer, launchPlaygroundDemo };
