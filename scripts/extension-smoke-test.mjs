import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DEBUG_PORT = Number(process.env.AI_TRANSLATOR_DEBUG_PORT || '9345');
const EDGE_PATH = process.env.AI_TRANSLATOR_EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const EXT_PATH = process.env.AI_TRANSLATOR_EXTENSION_PATH || process.cwd();
const EXT_ID = process.env.AI_TRANSLATOR_EXTENSION_ID || 'bnkbgddoejabhkojgkbipedafcfjohia';
const CONFIG_JSON = process.env.AI_TRANSLATOR_TEST_CONFIG_JSON;

if (!CONFIG_JSON) {
  console.error('AI_TRANSLATOR_TEST_CONFIG_JSON is required.');
  process.exit(1);
}

const TEST_CONFIG = JSON.parse(CONFIG_JSON);

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${url}`);
  }

  return response.json();
}

async function waitFor(fn, timeoutMs, label) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const value = await fn();
    if (value) {
      return value;
    }

    await sleep(300);
  }

  throw new Error(`Timeout waiting for ${label}`);
}

class Cdp {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.pending = new Map();
    this.nextId = 1;
    this.opened = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve(), { once: true });
      this.ws.addEventListener('error', error => reject(error), { once: true });
    });
    this.ws.addEventListener('message', event => {
      const payload = JSON.parse(event.data.toString());
      if (!payload.id || !this.pending.has(payload.id)) {
        return;
      }

      const { resolve, reject } = this.pending.get(payload.id);
      this.pending.delete(payload.id);
      if (payload.error) {
        reject(new Error(payload.error.message));
      } else {
        resolve(payload.result);
      }
    });
  }

  async send(method, params = {}) {
    await this.opened;
    const id = this.nextId++;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }

  async eval(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true
    });

    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.text || 'Runtime exception');
    }

    return result.result.value;
  }

  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

function buildTestPage() {
  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>AI Translator Test</title>
  <style>
    .hero { padding: 12px; background: #eef; }
    .fake-css-noise { color: #333; }
  </style>
</head>
<body>
  <nav>
    <a href="#">Home</a>
    <a href="#">About</a>
    <a href="#">Contact</a>
    <a href="#">Donate</a>
  </nav>
  <div class="hero fake-css-noise">background: #fff; font-size: 14px; padding: 8px; border: 1px solid #ddd;</div>
  <main>
    <h1>Chinese word for crisis</h1>
    <p>From Wikipedia, the free encyclopedia. In Western popular culture, the Chinese word for crisis is often incorrectly said to comprise two characters meaning danger and opportunity.</p>
    <p>The mistake became a trope after it was used repeatedly in business, education, politics and the press in the United States.</p>
    <ul>
      <li>The first character does mean danger or precarious.</li>
      <li>The second character is a component of the Chinese word for opportunity.</li>
    </ul>
  </main>
</body>
</html>`;
}

async function createTargets(browser, testUrl) {
  await browser.send('Target.createTarget', { url: `chrome-extension://${EXT_ID}/popup.html` });
  await browser.send('Target.createTarget', { url: testUrl });

  return waitFor(async () => {
    const list = await fetchJson(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
    const popupTarget = list.find(target => target.url === `chrome-extension://${EXT_ID}/popup.html`);
    const pageTarget = list.find(target => target.url === testUrl);
    return popupTarget && pageTarget ? { popupTarget, pageTarget } : null;
  }, 10000, 'popup and test page');
}

async function triggerTranslation(popup, testUrl, mode) {
  return popup.eval(`(async () => {
    const tabs = await chrome.tabs.query({ currentWindow: true });
    const target = tabs.find(tab => tab.url && tab.url.startsWith(${JSON.stringify(testUrl)}));
    if (!target) {
      return { success: false, error: 'target-tab-not-found' };
    }

    return await new Promise(resolve => {
      chrome.runtime.sendMessage({ type: 'translatePageRequested', tabId: target.id, mode: ${JSON.stringify(mode)} }, resolve);
    });
  })()`);
}

async function readLogs(popup) {
  return popup.eval(`(async () => {
    const result = await chrome.storage.local.get(['translationLogs']);
    return result.translationLogs || [];
  })()`);
}

async function readTranslatedOnlyState(page) {
  return page.eval(`(() => ({
    heading: document.querySelector('h1')?.innerText || '',
    firstParagraph: document.querySelector('main p')?.innerText || '',
    navText: document.querySelector('nav')?.innerText || '',
    hasRestoreButton: !!document.getElementById('ai-translator-restore')
  }))()`);
}

async function readParallelState(page) {
  return page.eval(`(() => ({
    translatedCount: document.querySelectorAll('.ai-translated-text').length,
    firstTranslation: document.querySelector('.ai-translated-text')?.innerText || '',
    firstOriginal: document.querySelector('.ai-original-text')?.innerText || '',
    navText: document.querySelector('nav')?.innerText || ''
  }))()`);
}

async function main() {
  let edge;
  let browser;
  let popup;
  let page;
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-translator-smoke-'));
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(buildTestPage());
  });

  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const testUrl = `http://127.0.0.1:${server.address().port}/`;

    edge = spawn(EDGE_PATH, [
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--user-data-dir=${profileDir}`,
      `--disable-extensions-except=${EXT_PATH}`,
      `--load-extension=${EXT_PATH}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--start-minimized',
      'about:blank'
    ], { stdio: 'ignore' });

    const version = await waitFor(async () => {
      try {
        return await fetchJson(`http://127.0.0.1:${DEBUG_PORT}/json/version`);
      } catch {
        return null;
      }
    }, 15000, 'devtools endpoint');

    browser = new Cdp(version.webSocketDebuggerUrl);
    const { popupTarget, pageTarget } = await createTargets(browser, testUrl);

    popup = new Cdp(popupTarget.webSocketDebuggerUrl);
    page = new Cdp(pageTarget.webSocketDebuggerUrl);
    await popup.send('Runtime.enable');
    await page.send('Runtime.enable');

    await popup.eval(`(async () => {
      await new Promise(resolve => chrome.storage.local.set(${JSON.stringify(TEST_CONFIG)}, resolve));
      return true;
    })()`);

    const translatedOnlyResult = await triggerTranslation(popup, testUrl, 'translated_only');
    await sleep(3500);
    const translatedOnlyState = await readTranslatedOnlyState(page);
    if (!/[\u4e00-\u9fff]/.test(translatedOnlyState.firstParagraph)) {
      throw new Error(`translated_only assertion failed: ${JSON.stringify({ translatedOnlyResult, translatedOnlyState })}`);
    }

    await page.eval(`(() => {
      document.getElementById('ai-translator-restore')?.click();
      return true;
    })()`);
    await sleep(500);

    const parallelResult = await triggerTranslation(popup, testUrl, 'parallel');
    await sleep(3500);
    const parallelState = await readParallelState(page);
    if (parallelState.translatedCount <= 0) {
      throw new Error(`parallel assertion failed: ${JSON.stringify({ parallelResult, parallelState })}`);
    }

    const logs = await readLogs(popup);

    console.log(JSON.stringify({
      translatedOnlyResult,
      translatedOnlyState,
      parallelResult,
      parallelState,
      logLevels: logs.map(log => log.level),
      logs
    }, null, 2));
  } finally {
    try {
      server.close();
    } catch {}
    if (popup) {
      popup.close();
    }
    if (page) {
      page.close();
    }
    if (browser) {
      browser.close();
    }
    if (edge && !edge.killed) {
      try {
        edge.kill('SIGKILL');
      } catch {}
    }
  }
}

main().catch(error => {
  console.error(error.stack || String(error));
  process.exit(1);
});
