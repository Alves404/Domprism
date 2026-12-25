'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const vm = require('vm');
const { once } = require('events');
const { tryFastPath, matchDomCandidate, analyzeImageAndDom, httpKeepAliveAgent } = require('../src/vision-bridge');
const { validateAction } = require('../src/action-validation');
const { SUPPORTED_IDES } = require('../src/config-store');
const { MCP_PAYLOAD } = require('./setup-mcp');

const next = { id: 'n', tag: 'BUTTON', text: 'Next Step', x: 35, y: 60 };
const submit = { id: 's', tag: 'BUTTON', text: 'Enviar', x: 35, y: 90 };
const options = [
  { id: 'item1', tag: 'INPUT', type: 'radio', text: 'A) Red', x: 20, y: 20 },
  { id: 'item10', tag: 'INPUT', type: 'radio', text: 'B) Blue', x: 20, y: 48 }
];

module.exports = async function hybridTests(runTest, runProcess) {
  await runTest('Codex project configuration and IDE prompt preserve foreground MCP settings', () => {
    assert(SUPPORTED_IDES.includes('codex'));
    const file = path.join(__dirname, '..', '.codex', 'config.toml');
    const config = fs.readFileSync(file, 'utf8');
    assert(config.includes('[mcp_servers.chrome-devtools]'));
    const args = JSON.parse(config.match(/^args = (.+)$/m)[1]);
    assert.deepEqual(args, MCP_PAYLOAD.mcpServers['chrome-devtools'].args);
    const result = runProcess(process.execPath, [path.join(__dirname, 'setup-mcp.js'), '--codex'], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(fs.readFileSync(file, 'utf8'), config);
    const prompt = runProcess(process.execPath, [path.join(__dirname, '../bin/web-vision.js'), '--ide'], { encoding: 'utf8' });
    assert.match(prompt.stdout, /Codex/);
  });

  await runTest('Navigation intent and conflicting model fields fail closed', () => {
    assert.equal(tryFastPath('Próximo', [submit, next]), next);
    assert.equal(tryFastPath('Submit', [next, submit]), submit);
    assert.equal(tryFastPath('Do not submit', [submit]), null);
    assert.equal(tryFastPath('Next', [{ ...next, disabled: true }, submit]), null);
    assert.equal(tryFastPath('Next', [next, next]), null);
    assert.equal(validateAction('ID: s', [submit], 'Next').target, null);
    assert.equal(matchDomCandidate('ID: item10', options), options[1]);
    assert.equal(matchDomCandidate('ID: item1 | Choice: B', options), null);
    assert.equal(matchDomCandidate('ID: item1 | Action: click(20,48)', options), null);
    assert.equal(matchDomCandidate('ABSTAIN', options), null);
    assert.equal(matchDomCandidate('No match', options), null);
    assert.equal(matchDomCandidate('click(90,90)', options), null);
    assert.equal(matchDomCandidate('ID: item1', [options[0], options[0]]), null);
  });

  await runTest('DOM-only CLI, local HTTP inference, regional offsets and cache invalidation', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-hybrid-'));
    const dom = path.join(dir, 'dom.json');
    const img = path.join(dir, 'capture.png');
    let calls = 0;
    let response = 'Choice: Blue | ID: item10 | Action: click(20,48)';
    const server = http.createServer((req, res) => {
      calls++;
      req.resume();
      res.end(JSON.stringify({ choices: [{ message: { content: response } }], usage: { completion_tokens: 11 } }));
    });
    try {
      const region = { x: 125, y: 200, width: 220, height: 120 };
      fs.writeFileSync(dom, JSON.stringify({ region, elements: [...options, next] }));
      const cli = runProcess(process.execPath, [path.join(__dirname, '../src/vision-bridge.js'),
        '-', 'Next', '--dom', dom, '--compact'], { encoding: 'utf8' });
      assert.equal(cli.status, 0, cli.stderr);
      const output = JSON.parse(cli.stdout);
      assert.equal(output.recommendedAction.x, 160);
      assert(!('visionReading' in output));
      const domOnly = await analyzeImageAndDom('-', 'Select', dom);
      assert.equal(domOnly.recommendedAction.action, 'abstain');
      assert.equal(typeof domOnly.elapsedMs, 'number');
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      const config = { host: '127.0.0.1', port: server.address().port, cache: true };
      const run = extra => analyzeImageAndDom(img, 'Select', dom, { ...config, ...extra });
      fs.writeFileSync(img, 'fixture-one');
      const first = await run();
      assert.equal(first.confidence, 'corroborated');
      assert.equal(first.recommendedAction.y, 248);
      assert.equal(first.tokensGenerated, 11);
      assert.equal((await run()).cacheHit, true);
      assert.equal(calls, 1);
      fs.writeFileSync(img, 'fixture-two');
      assert.equal((await run()).cacheHit, false);
      response = 'Choice: A | ID: item10';
      const conflict = await run({ forceVision: true });
      assert.equal(conflict.ok, false);
      assert.equal(conflict.recommendedAction.action, 'abstain');
      assert.equal(calls, 3);
      fs.writeFileSync(dom, JSON.stringify({ region, elements: [{ ...next, x: -1 }] }));
      await assert.rejects(run(), /outside capture region/);
    } finally {
      httpKeepAliveAgent.destroy();
      server.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  await runTest('Browser helpers preserve question metadata and verify native selections without double clicks', async () => {
    const rect = { left: 100, top: 80, width: 100, height: 60, right: 200, bottom: 140 };
    let clicks = 0;
    let lastScrollBehavior = null;
    const item = {
      tagName: 'INPUT', id: 'agree', type: 'checkbox', isConnected: true, checked: false, style: {},
      matches: () => false, closest: () => null, contains: el => el === item,
      getBoundingClientRect: () => rect, getClientRects: () => [rect],
      scrollIntoView(opts) { lastScrollBehavior = opts?.behavior || null; },
      getAttribute: key => key === 'type' ? 'checkbox' : null,
      click() { clicks++; this.checked = !this.checked; }
    };
    const root = {
      isConnected: true, getBoundingClientRect: () => rect,
      querySelector: () => ({ innerText: 'Choose a setting', getBoundingClientRect: () => rect }),
      querySelectorAll: () => [item]
    };
    const document = { ...root, elementFromPoint: () => item, getElementById: id => id === item.id ? item : null };
    const window = { innerWidth: 1280, innerHeight: 720, getComputedStyle: () => ({ visibility: 'visible' }) };
    const context = vm.createContext({ window, document, setTimeout, setInterval, clearInterval,
      MutationObserver: class { observe() {} disconnect() {} } });
    for (const name of ['dom-extractor', 'qa-task-runner']) {
      vm.runInContext(fs.readFileSync(path.join(__dirname, '../src', name + '.js'), 'utf8'), context);
    }
    const snapshot = JSON.parse(JSON.stringify(window.extractDOMSnapshot(30, root)));
    assert.equal(snapshot.question, 'Choose a setting');
    assert.equal(snapshot.elements[0].x, 50);
    assert.equal(snapshot.region.y, 80);
    assert.equal(window.highlightAndSelect('stale', 150, 110).ok, false);
    for (let i = 0; i < 2; i++) {
      const result = await window.highlightAndSelect('agree', 150, 110, { verify: true, visualDelayMs: 1 });
      assert.equal(result.verified, true);
    }
    assert.equal(clicks, 1);

    window.location = { href: 'https://example.test/' };
    const button = { ...item, tagName: 'BUTTON', type: 'button', innerText: 'Next', id: 'next',
      click() { clicks++; }, contains: el => el === button };
    const send = { ...button, innerText: 'Submit', id: 'submit', click() { throw new Error('Unexpected submission'); } };
    document.querySelectorAll = selector => selector.startsWith('dialog') ? [] : [send, button];
    document.elementFromPoint = () => button;
    document.getElementById = id => id === 'next' ? button : send;
    const progress = await window.advanceWithVisualFeedback({ verify: true, visualDelayMs: 1 });
    assert.equal(progress.status, 'unverified');
    assert.equal(progress.ok, false);
    assert.equal(clicks, 2);
    document.querySelectorAll = () => [button];
    assert.equal(window.advanceWithVisualFeedback().status, 'confirmation_required');
    assert.equal(clicks, 2);

    const longText = 'A'.repeat(72);
    const ariaBtn = { ...button, id: 'icon-next', innerText: '', getAttribute: k => k === 'aria-label' ? 'Next' : null,
      contains: el => el === ariaBtn };
    const longBtn = { ...button, id: 'long-btn', innerText: longText, contains: el => el === longBtn };
    document.elementFromPoint = () => ariaBtn;
    document.getElementById = id => id === 'icon-next' ? ariaBtn : longBtn;
    const prevResolver = window.resolveElementText;
    window.resolveElementText = undefined;
    const syncAria = window.highlightAndSelect('icon-next', 150, 110, { expectedText: 'Next' });
    assert.equal(syncAria.ok, true);
    assert.equal(lastScrollBehavior, 'auto');
    document.elementFromPoint = () => longBtn;
    assert.equal(window.highlightAndSelect('long-btn', 150, 110, { expectedText: longText }).ok, true);
    window.resolveElementText = prevResolver;

    // Silent / Headless mode skips window.focus() and visual pacing outline while still verifying selection
    let focusCalls = 0;
    window.focus = () => { focusCalls++; };
    item.checked = false;
    item.style = {};
    document.elementFromPoint = () => item;
    document.getElementById = id => id === item.id ? item : null;
    const silentRes = await window.highlightAndSelect('agree', 150, 110, { verify: true, silent: true });
    assert.equal(silentRes.ok, true);
    assert.equal(silentRes.verified, true);
    assert.equal(silentRes.visualPaced, false);
    assert.equal(focusCalls, 0);
    assert.equal(item.style.outline, undefined);
  });

  await runTest('Multi-IDE Skill installer merges MCP configs non-destructively & supports headless policy', () => {
    const { setupSkill, CANONICAL_SKILL_DIR } = require('./setup-skill');
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-skill-home-'));
    const tmpProj = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-skill-proj-'));

    try {
      // Seed pre-existing user MCP servers that MUST NOT be clobbered
      fs.writeFileSync(
        path.join(tmpProj, '.mcp.json'),
        JSON.stringify({ mcpServers: { 'custom-postgres': { command: 'pg-mcp', args: [] } } }, null, 2)
      );
      fs.mkdirSync(path.join(tmpProj, '.vscode'), { recursive: true });
      fs.writeFileSync(
        path.join(tmpProj, '.vscode', 'mcp.json'),
        JSON.stringify({ servers: { 'existing-gh': { command: 'gh-mcp' } } }, null, 2)
      );
      fs.mkdirSync(path.join(tmpProj, '.codex'), { recursive: true });
      fs.writeFileSync(
        path.join(tmpProj, '.codex', 'config.toml'),
        '[mcp_servers.other]\ncommand = "other"\n'
      );

      setupSkill({
        scope: 'both',
        homeDir: tmpHome,
        projectDir: tmpProj,
        ide: 'all',
        executionPolicy: 'headless',
        createAllGlobal: true,
        quiet: true
      });

      // Verify all 6 IDE artifacts exist
      assert(fs.existsSync(path.join(tmpHome, '.agents', 'skills', 'web-vision', 'SKILL.md')));
      assert(fs.existsSync(path.join(tmpHome, '.claude', 'skills', 'web-vision', 'SKILL.md')));
      assert(fs.existsSync(path.join(tmpHome, '.cursor', 'skills', 'web-vision', 'SKILL.md')));
      assert(fs.existsSync(path.join(tmpHome, '.codex', 'skills', 'web-vision', 'SKILL.md')));
      assert(fs.existsSync(path.join(tmpHome, '.codeium', 'windsurf', 'skills', 'web-vision', 'SKILL.md')));
      assert(fs.existsSync(path.join(tmpHome, '.copilot', 'skills', 'web-vision', 'SKILL.md')));

      assert(fs.existsSync(path.join(tmpProj, '.cursor', 'rules', 'web-vision.mdc')));
      assert(fs.readFileSync(path.join(tmpProj, '.cursor', 'rules', 'web-vision.mdc'), 'utf8').includes('alwaysApply: false'));
      assert(fs.existsSync(path.join(tmpProj, '.windsurf', 'rules', 'web-vision.md')));
      assert(fs.existsSync(path.join(tmpProj, '.github', 'skills', 'web-vision', 'SKILL.md')));

      // Verify non-destructive preservation + headless args
      const dotMcp = JSON.parse(fs.readFileSync(path.join(tmpProj, '.mcp.json'), 'utf8'));
      assert(dotMcp.mcpServers['custom-postgres'], 'Existing .mcp.json server must be preserved');
      assert(dotMcp.mcpServers['chrome-devtools'].args.includes('--headless=true'));

      const vsMcp = JSON.parse(fs.readFileSync(path.join(tmpProj, '.vscode', 'mcp.json'), 'utf8'));
      assert(vsMcp.servers['existing-gh'], 'Existing .vscode/mcp.json server must be preserved');
      assert(vsMcp.servers['chrome-devtools'].args.includes('--headless=true'));

      const codexToml = fs.readFileSync(path.join(tmpProj, '.codex', 'config.toml'), 'utf8');
      assert(codexToml.includes('[mcp_servers.other]'));
      assert(codexToml.includes('--headless=true'));

      // Verify byte-parity between src/ helpers and bundled skill scripts
      for (const helper of ['dom-extractor.js', 'qa-task-runner.js', 'action-validation.js']) {
        assert.equal(
          fs.readFileSync(path.join(__dirname, '..', 'src', helper), 'utf8'),
          fs.readFileSync(path.join(CANONICAL_SKILL_DIR, 'scripts', helper), 'utf8'),
          `Bundled skill helper ${helper} must stay in byte-parity with src/${helper}`
        );
      }
    } finally {
      fs.rmSync(tmpHome, { recursive: true, force: true });
      fs.rmSync(tmpProj, { recursive: true, force: true });
    }
  });

  await runTest('Standalone portable Skill (npx skills add simulation) & Vision Bridge auto-start recovery', async () => {
    const { copySkillDirectory, CANONICAL_SKILL_DIR } = require('./setup-skill');
    const tmpSandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-npx-skills-'));
    const tmpHome = path.join(tmpSandbox, 'home');
    const standaloneSkillDir = path.join(tmpSandbox, 'external-app', '.claude', 'skills', 'web-vision');
    copySkillDirectory(CANONICAL_SKILL_DIR, standaloneSkillDir);

    const runnerPath = path.join(standaloneSkillDir, 'scripts', 'wv-runner.js');
    const isolatedEnv = {
      ...process.env,
      WEB_VISION_HOME: tmpHome,
      WEB_VISION_NO_BOOTSTRAP: '1'
    };

    try {
      // 1. Standalone preflight works with zero Web-Vision repo clone
      const pre1 = runProcess(process.execPath, [runnerPath, 'preflight'], { encoding: 'utf8', env: isolatedEnv });
      assert.equal(pre1.status, 0, pre1.stderr);
      const preJson1 = JSON.parse(pre1.stdout);
      assert.equal(preJson1.ok, true);
      assert.equal(preJson1.standaloneSkill, true);
      assert.equal(preJson1.executionPolicyConfirmed, false);
      assert(fs.existsSync(preJson1.helpers.domExtractor));
      assert(fs.existsSync(preJson1.helpers.qaTaskRunner));

      // 2. Standalone set-policy persists user choice
      const setPol = runProcess(process.execPath, [runnerPath, 'set-policy', 'task-adaptive'], {
        encoding: 'utf8',
        env: isolatedEnv
      });
      assert.equal(setPol.status, 0, setPol.stderr);
      const pre2 = JSON.parse(
        runProcess(process.execPath, [runnerPath, 'preflight'], { encoding: 'utf8', env: isolatedEnv }).stdout
      );
      assert.equal(pre2.executionPolicy, 'task-adaptive');
      assert.equal(pre2.executionPolicyConfirmed, true);

      // 3. Standalone DOM Fast-Path works in 0ms without cloning repo or downloading 1.7 GB
      const domFile = path.join(tmpSandbox, 'dom.json');
      fs.writeFileSync(domFile, JSON.stringify({ elements: [...options, next] }));
      const fastBridge = runProcess(
        process.execPath,
        [runnerPath, 'bridge', '-', 'Next Step', '--dom', domFile, '--compact'],
        { encoding: 'utf8', env: isolatedEnv }
      );
      assert.equal(fastBridge.status, 0, fastBridge.stderr);
      const fastOut = JSON.parse(fastBridge.stdout);
      assert.equal(fastOut.ok, true);
      assert.equal(fastOut.engine, 'dom-fast-path');
      assert.equal(fastOut.recommendedAction.id, 'n');

      // 4. Vision Bridge automatic background server auto-start recovery when offline
      const imgFile = path.join(tmpSandbox, 'capture.png');
      fs.writeFileSync(imgFile, 'synthetic-image');
      let spawnedCount = 0;
      const lazyServer = http.createServer((req, res) => {
        req.resume();
        if (req.url === '/health') {
          res.writeHead(200);
          res.end('ok');
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            choices: [{ message: { content: 'Choice: Blue | ID: item10 | Action: click(20,48)' } }],
            usage: { completion_tokens: 9 }
          })
        );
      });

      // Reserve an ephemeral port, close it so initial query gets ECONNREFUSED, then bind inside serverSpawner
      lazyServer.listen(0, '127.0.0.1');
      await once(lazyServer, 'listening');
      const lazyPort = lazyServer.address().port;
      await new Promise((r) => lazyServer.close(r));

      try {
        const autoRes = await analyzeImageAndDom(imgFile, 'Select Blue', domFile, {
          host: '127.0.0.1',
          port: lazyPort,
          autoStart: true,
          serverSpawner: async () => {
            spawnedCount += 1;
            lazyServer.listen(lazyPort, '127.0.0.1');
            await once(lazyServer, 'listening');
          }
        });
        assert.equal(spawnedCount, 1, 'Expected autoStart spawner to trigger once on offline port');
        assert.equal(autoRes.ok, true);
        assert.equal(autoRes.recommendedAction.id, 'item10');
      } finally {
        httpKeepAliveAgent.destroy();
        try {
          lazyServer.close();
        } catch (e) {}
      }
    } finally {
      fs.rmSync(tmpSandbox, { recursive: true, force: true });
    }
  });
};
