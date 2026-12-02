/**
 * Shared E2E harness for Research Workbench (RWB) UI Phase 1 (F1-F7, Tiers 1-4).
 *
 * Provides:
 * - Playwright, Chrome, and Python test-env resolution (no silent skips)
 * - Mode A: Isolated loopback HTTP server + stateful in-memory API stub + strict CSP
 * - Mode B: Ephemeral isolated FastAPI backend launcher (research_web_phase1_backend.py)
 * - Mode C: Subprocess command helper
 * - Browser guards (pageerror, console.error, unexpected HTTP >= 400, external network abort)
 * - Layout containment (assertContained), WCAG 2.1 contrast calculation (OKLab/color-mix/alpha via canvas),
 *   and backdrop-filter checks.
 */

import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';

const execFileAsync = promisify(execFile);

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const UI_ROOT = path.join(REPO_ROOT, 'app/research_web/ui');
export const SERVER_UI_ROOT = path.join(UI_ROOT, 'server');
export const DEFAULT_LOGS_DIR = path.join(REPO_ROOT, 'logs/research-web-phase1-e2e');
export const MAX_TEXT_DELIVERY_BYTES = 262144;
export const STRICT_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-src 'self'; object-src 'none'; frame-ancestors 'none'";

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.md': 'text/markdown; charset=utf-8',
};

const SHELL_DIST_ALLOWLIST = new Set([
  'shell.js',
  'shell.css',
  'THIRD_PARTY_LICENSES.md',
  'build.json',
]);

export const MODE_B_ONLY_CASES = new Set(['T3-07', 'T4-02']);
export const LIVE_MODE_CASES = new Set([
  'T1-F1-01',
  'T1-F1-02',
  'T1-F1-03',
  'T1-F1-05',
  'T1-F5-02',
  'T2-F1-02',
  'T2-F1-04',
  'T2-F5-01',
  'T2-F5-02',
  'T2-F5-03',
  'T2-F5-04',
  'T2-F5-05',
  'T3-07',
  'T3-08',
  'T4-02',
  'T4-06',
]);

export function shouldRunTestCase(id, mode = 'all') {
  if (mode === 'isolated') return !MODE_B_ONLY_CASES.has(id);
  if (mode === 'live') return LIVE_MODE_CASES.has(id);
  return true;
}

export function rawHttpGet(origin, rawPath) {
  const u = new URL(origin);
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: u.hostname,
        port: u.port,
        method: 'GET',
        path: rawPath,
      },
      (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
      },
    );
    req.on('error', reject);
    req.end();
  });
}

export function resolvePlaywrightPath() {
  const explicitEntries = [
    ['RESEARCH_PLAYWRIGHT_MODULE', process.env.RESEARCH_PLAYWRIGHT_MODULE],
    ['PLAYWRIGHT_CORE_PATH', process.env.PLAYWRIGHT_CORE_PATH],
  ];
  for (const [envName, explicit] of explicitEntries) {
    if (explicit) {
      if (!fs.existsSync(explicit)) {
        throw new Error(`${envName} not found at ${explicit}`);
      }
      return explicit;
    }
  }
  const fallback =
    '/Users/leon/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.mjs';
  if (fs.existsSync(fallback)) return fallback;
  return 'playwright-core';
}

export async function loadPlaywright() {
  const target = resolvePlaywrightPath();
  try {
    const spec = target === 'playwright-core' ? target : pathToFileURL(target).href;
    const mod = await import(spec);
    if (!mod?.chromium) throw new Error('chromium export missing from playwright-core');
    return mod;
  } catch (err) {
    throw new Error(`Playwright dependency unavailable (${target}): ${err.message}`);
  }
}

export function resolveChromePath() {
  const candidate =
    process.env.CHROME_EXECUTABLE_PATH ||
    process.env.CHROME_PATH ||
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (!fs.existsSync(candidate)) {
    throw new Error(`Google Chrome binary not found at ${candidate}`);
  }
  return candidate;
}

export async function launchBrowser() {
  const { chromium } = await loadPlaywright();
  const executablePath = resolveChromePath();
  return chromium.launch({ headless: true, executablePath });
}

let cachedPython = null;
export async function resolvePythonRuntime() {
  if (process.env.RWB_TEST_PYTHON) return process.env.RWB_TEST_PYTHON;
  if (cachedPython) return cachedPython;
  const { stdout } = await execFileAsync(
    'python3',
    ['scripts/research_web_test_env.py', '--check', '--json'],
    { cwd: REPO_ROOT, timeout: 20000 },
  );
  const parsed = JSON.parse(stdout);
  const exe = parsed.python || parsed.python_executable;
  if (!exe || !fs.existsSync(exe)) {
    throw new Error(`Unable to resolve RWB test Python runtime from ${stdout}`);
  }
  cachedPython = exe;
  return exe;
}

export async function resolveMergeBase() {
  const res = await runSubprocess('git', ['merge-base', 'HEAD', 'origin/master']);
  if (res.code === 0 && res.stdout.trim()) return res.stdout.trim();
  return 'origin/master';
}

export async function runSubprocess(cmd, args, { cwd = REPO_ROOT, env = process.env, timeout = 120000 } = {}) {
  try {
    const { stdout, stderr } = await execFileAsync(cmd, args, {
      cwd,
      env,
      timeout,
      maxBuffer: 16 * 1024 * 1024,
    });
    return { code: 0, stdout, stderr };
  } catch (err) {
    return {
      code: typeof err.code === 'number' ? err.code : 1,
      stdout: err.stdout || '',
      stderr: err.stderr || err.message || '',
    };
  }
}

export async function createOutputDir({ keepArtifacts = false, label = 'run' } = {}) {
  const explicit = process.env.RWB_PHASE1_E2E_OUTPUT;
  const dir = explicit
    ? path.resolve(explicit)
    : keepArtifacts
      ? path.join(DEFAULT_LOGS_DIR, `${label}-${Date.now()}`)
      : await fsp.mkdtemp(path.join(os.tmpdir(), 'rwb-phase1-e2e-'));
  await fsp.mkdir(dir, { recursive: true });
  return {
    dir,
    async cleanup() {
      if (!keepArtifacts && !explicit) {
        await fsp.rm(dir, { recursive: true, force: true });
      }
    },
  };
}

export async function openGuardedContext(browser, origin, contextOptions = {}) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: 'light',
    ...contextOptions,
  });
  const externalAttempts = [];
  await context.route('**/*', async (route) => {
    const rawUrl = route.request().url();
    if (rawUrl.startsWith('data:') || rawUrl.startsWith('blob:') || rawUrl.startsWith('about:')) {
      await route.continue();
      return;
    }
    try {
      const parsed = new URL(rawUrl);
      if (origin && parsed.origin !== origin) {
        externalAttempts.push(rawUrl);
        await route.abort();
        return;
      }
    } catch {
      externalAttempts.push(rawUrl);
      await route.abort();
      return;
    }
    await route.continue();
  });
  return { context, externalAttempts };
}

export function attachPageGuards(page, { allowHttpError = () => false } = {}) {
  const pageErrors = [];
  const consoleErrors = [];
  const httpErrors = [];

  page.on('pageerror', (err) => {
    pageErrors.push(`${err.name}: ${err.message}`);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('response', (res) => {
    const status = res.status();
    if (status >= 400) {
      const url = res.url();
      if (!allowHttpError(status, url)) {
        httpErrors.push(`${status} ${url}`);
      }
    }
  });

  return {
    pageErrors,
    consoleErrors,
    httpErrors,
    reset() {
      pageErrors.length = 0;
      consoleErrors.length = 0;
      httpErrors.length = 0;
    },
    assertClean(label = 'page') {
      assert.deepEqual(pageErrors, [], `${label} uncaught pageerror: ${pageErrors.join('; ')}`);
      assert.deepEqual(consoleErrors, [], `${label} console.error: ${consoleErrors.join('; ')}`);
      assert.deepEqual(httpErrors, [], `${label} unexpected HTTP >= 400: ${httpErrors.join('; ')}`);
    },
  };
}

export async function assertContained(page, label = 'viewport') {
  const metrics = await page.evaluate(() => {
    const main = document.querySelector('#main');
    const docOverflow = document.documentElement.scrollWidth - window.innerWidth;
    const mainOverflow = main ? main.scrollWidth - main.clientWidth : 0;
    return {
      innerWidth: window.innerWidth,
      docScrollWidth: document.documentElement.scrollWidth,
      docOverflow,
      mainClientWidth: main ? main.clientWidth : null,
      mainScrollWidth: main ? main.scrollWidth : null,
      mainOverflow,
    };
  });
  assert.ok(
    metrics.docOverflow <= 1,
    `${label}: horizontal document overflow (${metrics.docScrollWidth} > ${metrics.innerWidth})`,
  );
  if (metrics.mainOverflow !== null) {
    assert.ok(
      metrics.mainOverflow <= 1,
      `${label}: #main horizontal overflow (${metrics.mainScrollWidth} > ${metrics.mainClientWidth})`,
    );
  }
  return metrics;
}

/**
 * Compute WCAG 2.1 contrast ratio for a DOM element using Chromium's 2D canvas
 * color resolver (handles rgb, rgba, oklab, oklch, color(srgb ...), color-mix).
 */
export async function measureElementContrast(page, selector, { index = 0 } = {}) {
  return page.evaluate(
    ({ sel, idx }) => {
      const el = document.querySelectorAll(sel)[idx];
      if (!el) return null;
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });

      const parseCssColor = (css) => {
        if (!css || css === 'transparent') return [0, 0, 0, 0];
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = 'rgba(0, 0, 0, 0)';
        ctx.fillStyle = css;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
        return [r, g, b, a / 255];
      };

      const compositeOver = (fg, bg) => {
        const a = fg[3] + bg[3] * (1 - fg[3]);
        if (a <= 0) return [255, 255, 255, 1];
        return [
          (fg[0] * fg[3] + bg[0] * bg[3] * (1 - fg[3])) / a,
          (fg[1] * fg[3] + bg[1] * bg[3] * (1 - fg[3])) / a,
          (fg[2] * fg[3] + bg[2] * bg[3] * (1 - fg[3])) / a,
          a,
        ];
      };

      const resolveEffectiveBg = (node) => {
        const layers = [];
        let cur = node;
        while (cur && cur.nodeType === 1) {
          const bg = parseCssColor(getComputedStyle(cur).backgroundColor);
          if (bg[3] > 0) layers.push(bg);
          cur = cur.parentElement;
        }
        const rootTheme = document.documentElement.dataset.theme;
        const base = rootTheme === 'dark' ? [12, 17, 29, 1] : [255, 255, 255, 1];
        let acc = base;
        for (let i = layers.length - 1; i >= 0; i -= 1) {
          acc = compositeOver(layers[i], acc);
        }
        return acc;
      };

      const lum = ([r, g, b]) => {
        const lin = (v) => {
          const s = v / 255;
          return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
      };

      const cs = getComputedStyle(el);
      const bg = resolveEffectiveBg(el);
      const rawFg = parseCssColor(cs.color);
      const fg = compositeOver(rawFg, bg);
      const l1 = lum(fg);
      const l2 = lum(bg);
      const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      return {
        ratio,
        fg: fg.map((x) => Math.round(x)),
        bg: bg.map((x) => Math.round(x)),
        rawColor: cs.color,
        rawBg: cs.backgroundColor,
        fontSize: cs.fontSize,
      };
    },
    { sel: selector, idx: index },
  );
}

export async function waitForShellReady(page) {
  await page.waitForSelector('#app > .app-shell[data-shell-marker="rwb-shell-ready"]', {
    timeout: 15000,
  });
}

/**
 * Start Mode A: Isolated loopback server + stateful API stub.
 */
export function startModeAServer(initial = {}) {
  let account = initial.account ?? null;
  let qaEnabled = Boolean(initial.qaEnabled);
  let multiuserGateway = Boolean(initial.multiuserGateway);
  let fingptWorkspace = Boolean(initial.fingptWorkspace);
  let discoveryMode = initial.discoveryMode || 'standalone'; // standalone | multiuser | restricted_403 | error_500
  let channelsMode = initial.channelsMode || 'ready'; // ready | disabled_404 | tenant_403 | put_422 | error_500
  let operationsMode = initial.operationsMode || 'ready'; // ready | error_500
  let tabbitForbidden = Boolean(initial.tabbitForbidden);
  let runtimeVersion = initial.runtimeVersion || '0.9.42';
  let modelTestMode = initial.modelTestMode || 'pass'; // pass | timeout | auth_failed
  let mcpProbeMode = initial.mcpProbeMode || 'pass'; // pass | failed
  let mcpConfigured = false;
  let mcpAutoConsent = false;
  let officeAutoConsent = false;
  let activeProfileId = 'prof-deepseek-default';
  let modelProfiles = [
    {
      id: 'prof-deepseek-default',
      name: 'DeepSeek 默认连接',
      provider: 'deepseek-official',
      model: 'deepseek-chat',
      credential_mode: 'api_key',
      credential_required: true,
      credential_configured: true,
      active: true,
      uncertain: false,
      archived: false,
    },
  ];

  let tabbitState = {
    status: 'ready',
    plugin_version: '0.3.4',
    browser_version: '1.13.23',
    launcher_present: true,
    online_instances: 1,
    selected_instance: 'ABCDEF0123456789',
    instance_id: 'ABCDEF0123456789',
    browser_enabled: true,
    web_fetch_enabled: false,
    restart_required: false,
    saved_config: {
      browser_enabled: true,
      web_fetch_enabled: false,
      instance_id: 'ABCDEF0123456789',
    },
    applied_config: {
      browser_enabled: true,
      web_fetch_enabled: false,
      instance_id: 'ABCDEF0123456789',
    },
    instances: [{ id: 'ABCDEF0123456789', name: 'Tabbit Main', online: true }],
  };

  let knowledgeState = {
    enabled: true,
    configured: false,
    workspace_id: '',
    user_id: '',
    management_url: 'https://weknora.example.local',
    sync: {
      reconfiguration_required: false,
      configured: false,
      enabled: false,
      running: false,
      knowledge_base_id: '',
      last_scan_at: '',
      last_scan_result: 'not_run',
      last_error: false,
      current_count: 0,
      pending_count: 0,
      error_count: 0,
      items: [],
    },
  };

  let warehouseState = {
    enabled: false,
    configured: false,
    password_configured: false,
    calendar_ready: false,
    profile_id: 'wh-default',
    configuration: {
      host: '127.0.0.1',
      port: 55432,
      database: 'rwb_market_research',
      username: 'research',
      sslmode: 'disable',
    },
  };

  const deliveryChannels = [
    { id: 'dc-initial', name: '初始飞书群', kind: 'feishu', enabled: true, configured: true },
  ];

  let chartPrefs = {
    panels: ['volume', 'macd'],
    favorites: ['volume'],
    indicator_settings: {
      volume: { short: 5, long: 10 },
      macd: { fast: 12, slow: 26, signal: 9 },
      kdj: { period: 9, k: 3, d: 3 },
      rsi: { period: 14 },
    },
    chip_settings: {
      algorithm: 'triangle',
      decay: 1,
      peakUpperPct: 90,
      peakLowerPct: 10,
      showPeak: true,
      ageShort: 15,
      ageMiddle: 60,
      ageLong: 120,
      visibleAges: ['short', 'middle', 'long'],
      overlayEnabled: true,
      overlayDays: 60,
    },
    revision: 1,
  };

  let usersList = [
    { id: 'admin-1', username: 'alice', role: 'admin', enabled: true },
    { id: 'user-2', username: 'bob', role: 'user', enabled: true },
  ];

  const capturedRequests = [];
  const sseStreams = new Set();

  const sendJson = (res, obj, status = 200) => {
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(JSON.stringify(obj));
  };

  const serveStaticDir = (res, rootDir, relPath, reqMethod) => {
    if (!['GET', 'HEAD'].includes(reqMethod)) {
      sendJson(res, { error: { code: 'method_not_allowed', message: 'Method Not Allowed' } }, 405);
      return;
    }
    const cleanRel = relPath.replace(/^\/+/, '');
    if (
      cleanRel.includes('\0') ||
      cleanRel.includes('\\') ||
      /%2e|%2f|%5c|%00/i.test(cleanRel) ||
      cleanRel.split('/').some((seg) => seg === '..' || seg === '.')
    ) {
      sendJson(res, { error: { code: 'not_found', message: 'Forbidden path' } }, 403);
      return;
    }
    const full = path.resolve(rootDir, cleanRel);
    if (!full.startsWith(rootDir + path.sep) && full !== rootDir) {
      sendJson(res, { error: { code: 'forbidden', message: 'Forbidden' } }, 403);
      return;
    }
    if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) {
      sendJson(res, { error: { code: 'not_found', message: 'Not Found' } }, 404);
      return;
    }
    const ext = path.extname(full);
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    if (reqMethod === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(full).pipe(res);
  };

  const server = http.createServer(async (req, res) => {
    const rawPath = String(req.url || '/').split('?')[0].split('#')[0];
    if (
      rawPath.includes('\0') ||
      rawPath.includes('\\') ||
      /%5c|%00/i.test(rawPath) ||
      (!rawPath.startsWith('/api/') &&
        (rawPath.split('/').some((seg) => seg === '..' || seg === '.') || /%2e|%2f/i.test(rawPath)))
    ) {
      sendJson(res, { error: { code: 'not_found', message: 'Forbidden path' } }, 403);
      return;
    }
    const url = new URL(req.url, 'http://127.0.0.1');
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const rawBody = Buffer.concat(chunks).toString('utf8');
    let jsonBody = null;
    if (rawBody) {
      try {
        jsonBody = JSON.parse(rawBody);
      } catch {
        jsonBody = null;
      }
    }
    capturedRequests.push({
      method: req.method,
      path: url.pathname,
      search: url.search,
      headers: { ...req.headers },
      body: jsonBody,
    });

    if (url.pathname === '/__test_boot.js') {
      const lines = [];
      if (account) {
        lines.push(
          `window.__RWB_ACCOUNT__=${JSON.stringify(account)};`,
          `window.__RWB_USER_ID__=${JSON.stringify(account.id)};`,
          `window.__RWB_USER_ROLE__=${JSON.stringify(account.role)};`,
          `document.documentElement.dataset.rwbPrimary=${JSON.stringify(account.primary ? 'true' : 'false')};`,
        );
      }
      if (fingptWorkspace) {
        lines.push('window.__RWB_FINGPT_WORKSPACE__=true;');
      }
      res.writeHead(200, {
        'Content-Type': 'text/javascript; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(lines.join('\n'));
      return;
    }

    if (url.pathname === '/' || url.pathname === '/index.html') {
      let html = fs.readFileSync(path.join(UI_ROOT, 'index.html'), 'utf8');
      if (multiuserGateway) {
        html = html.replace('src="/static/app.mjs"', 'src="/server-static/session.mjs"');
      } else if (account || fingptWorkspace) {
        const profileLink = account
          ? '<link rel="stylesheet" href="/server-static/profile.css">'
          : '';
        html = html.replace('</head>', `${profileLink}<script src="/__test_boot.js"></script></head>`);
      }
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': STRICT_CSP,
        'Cache-Control': 'no-store',
      });
      res.end(html);
      return;
    }

    if (url.pathname === '/rwb-fingpt.html') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': "default-src 'self'; frame-ancestors 'self'",
      });
      res.end('<!doctype html><html lang="zh-CN"><body><main data-native-fingpt-frame>FinGPT Frame</main></body></html>');
      return;
    }

    if (url.pathname.startsWith('/static/')) {
      const rawRel = req.url.split('?')[0].slice('/static/'.length);
      if (rawRel.includes('..') || rawRel.includes('%2e%2e') || rawRel.includes('%2E%2E')) {
        sendJson(res, { error: { code: 'not_found', message: 'Forbidden path' } }, 403);
        return;
      }
      const lower = rawRel.toLowerCase();
      if (lower.startsWith('shell-dist/')) {
        const sub = rawRel.slice('shell-dist/'.length);
        if (rawRel.slice(0, 'shell-dist/'.length) !== 'shell-dist/' || !SHELL_DIST_ALLOWLIST.has(sub)) {
          sendJson(res, { error: { code: 'not_found', message: 'Not Found' } }, 404);
          return;
        }
      }
      serveStaticDir(res, UI_ROOT, rawRel, req.method);
      return;
    }

    if (url.pathname.startsWith('/server-static/')) {
      const rawRel = req.url.split('?')[0].slice('/server-static/'.length);
      serveStaticDir(res, SERVER_UI_ROOT, rawRel, req.method);
      return;
    }

    // Multiuser gateway endpoints
    if (url.pathname === '/api/server/me') {
      if (!account) {
        sendJson(res, { error: { code: 'login_required' } }, 401);
        return;
      }
      sendJson(res, {
        user: {
          ...account,
          fingpt_workspace_enabled: fingptWorkspace,
        },
      });
      return;
    }
    if (url.pathname === '/api/server/health') {
      sendJson(res, { status: 'ok', service: 'gateway' });
      return;
    }
    if (url.pathname === '/api/server/discovery-tracking-status') {
      if (discoveryMode === 'standalone') {
        sendJson(res, { error: { code: 'not_found', message: 'Not Found' } }, 404);
      } else if (discoveryMode === 'restricted_403') {
        sendJson(res, { error: { code: 'forbidden', message: 'Admin required' } }, 403);
      } else if (discoveryMode === 'error_500') {
        sendJson(res, { error: { code: 'internal_error', message: 'Gateway down' } }, 500);
      } else {
        sendJson(res, { status: 'running', running: true, enabled: true, detail: '网关发现追踪同步正常' });
      }
      return;
    }
    if (url.pathname === '/api/server/users') {
      if (req.method === 'POST') {
        const created = {
          id: `user-${usersList.length + 1}`,
          username: jsonBody?.username || 'newuser',
          role: 'user',
          enabled: true,
        };
        usersList.push(created);
        sendJson(res, created, 201);
        return;
      }
      sendJson(res, { items: usersList, primary_user_id: 'admin-1' });
      return;
    }
    if (url.pathname === '/api/server/logout') {
      sendJson(res, { ok: true });
      return;
    }
    if (url.pathname === '/api/server/fingpt/workspace') {
      sendJson(res, { entry: `${new URL(req.url, `http://${req.headers.host}`).origin}/rwb-fingpt.html` });
      return;
    }

    // Research runtime & resident
    if (url.pathname === '/api/research/runtime') {
      const activeProfile = modelProfiles.find((p) => p.active) || modelProfiles[0];
      sendJson(res, {
        connected: true,
        health_check_passed: true,
        version: runtimeVersion,
        execution_engine: qaEnabled ? 'alphadesk' : 'dsh',
        execution_mode: 'local',
        owned_runtime: true,
        provider: activeProfile?.provider || 'deepseek-official',
        runtime_provider: activeProfile?.provider || 'deepseek-official',
        model: activeProfile?.model || 'deepseek-chat',
        credential_configured: activeProfile?.credential_configured ?? true,
        credential_code: null,
        credential_storage: 'system_keychain',
        configuration_saved: true,
        runtime_applied: true,
        last_successful_communication_at: Math.floor(Date.now() / 1000),
        last_model_test: { status: 'passed' },
        web_access: { enabled: true, mode: 'proxy' },
        research_bot: { configuration: 'enabled', status: 'ready' },
        report_workflows_allowed: !qaEnabled,
      });
      return;
    }
    if (url.pathname === '/api/research/resident') {
      sendJson(res, { status: 'ready', owned: true, connected: true });
      return;
    }
    if (url.pathname === '/api/research/models') {
      sendJson(res, {
        groups: [
          {
            id: 'deepseek-official',
            provider: 'deepseek-official',
            models: [
              { id: 'deepseek-chat', name: 'deepseek-chat' },
              { id: 'deepseek-reasoner', name: 'deepseek-reasoner' },
              { id: 'deepseek-flash', name: 'deepseek-flash' },
            ],
          },
        ],
        failures: [],
      });
      return;
    }

    // Model profiles
    if (url.pathname === '/api/research/model-profiles') {
      if (req.method === 'POST') {
        const apiKey = String(jsonBody?.api_key || '').trim();
        if (jsonBody?.api_key !== undefined && (!apiKey || /^\*+$/.test(apiKey) || apiKey.includes('••'))) {
          sendJson(res, { error: { code: 'invalid_request', message: 'API Key 无效或为占位掩码' } }, 422);
          return;
        }
        const id = `prof-${Date.now()}-${modelProfiles.length + 1}`;
        const item = {
          id,
          name: String(jsonBody?.name || '新建连接'),
          provider: jsonBody?.provider || 'deepseek-official',
          model: jsonBody?.model || 'deepseek-chat',
          base_url: jsonBody?.base_url || undefined,
          credential_mode: jsonBody?.credential_mode || 'api_key',
          credential_required: (jsonBody?.credential_mode || 'api_key') !== 'none',
          credential_configured: Boolean(apiKey),
          active: false,
          uncertain: false,
          archived: false,
        };
        modelProfiles.push(item);
        sendJson(res, { configured: true, id });
        return;
      }
      sendJson(res, {
        items: modelProfiles.filter((p) => !p.archived),
        active_id: activeProfileId,
      });
      return;
    }
    if (url.pathname.startsWith('/api/research/model-profiles/')) {
      const rest = url.pathname.slice('/api/research/model-profiles/'.length);
      const [profileId, sub] = rest.split('/');
      const idx = modelProfiles.findIndex((p) => p.id === profileId && !p.archived);
      if (idx < 0) {
        sendJson(res, { error: { code: 'model_profile_missing', message: '模型连接不存在' } }, 404);
        return;
      }
      const existing = modelProfiles[idx];
      if (sub === 'activate' && req.method === 'POST') {
        activeProfileId = profileId;
        modelProfiles = modelProfiles.map((p) => ({ ...p, active: p.id === profileId }));
        sendJson(res, { configured: true, id: profileId });
        return;
      }
      if (req.method === 'PUT') {
        if (
          existing.active &&
          ((jsonBody?.model && jsonBody.model !== existing.model) ||
            (jsonBody?.base_url && jsonBody.base_url !== existing.base_url))
        ) {
          sendJson(
            res,
            {
              error: {
                code: 'model_profile_active_edit',
                message: '请新建连接并显式切换，以保留已有会话绑定',
              },
            },
            409,
          );
          return;
        }
        if (
          jsonBody?.api_key !== undefined &&
          (!String(jsonBody.api_key).trim() ||
            /^\*+$/.test(String(jsonBody.api_key).trim()) ||
            String(jsonBody.api_key).includes('••'))
        ) {
          sendJson(res, { error: { code: 'invalid_request', message: 'API Key 无效或为占位掩码' } }, 422);
          return;
        }
        modelProfiles[idx] = {
          ...existing,
          name: jsonBody?.name ?? existing.name,
          model: jsonBody?.model ?? existing.model,
          base_url: jsonBody?.base_url ?? existing.base_url,
          credential_configured: jsonBody?.clear_api_key
            ? false
            : jsonBody?.api_key
              ? true
              : existing.credential_configured,
        };
        sendJson(res, { configured: true, id: profileId });
        return;
      }
      if (req.method === 'DELETE') {
        if (existing.active) {
          sendJson(res, { error: { code: 'model_profile_in_use', message: '请先切换此服务商的当前连接' } }, 409);
          return;
        }
        modelProfiles[idx] = { ...existing, archived: true };
        sendJson(res, { archived: true, bindings_preserved: true });
        return;
      }
    }
    if (url.pathname === '/api/research/runtime/model/test' && req.method === 'POST') {
      if (modelTestMode === 'timeout') {
        sendJson(res, { status: 'failed', code: 'model_test_timeout' });
        return;
      }
      if (modelTestMode === 'auth_failed') {
        sendJson(res, { status: 'failed', code: 'model_auth_failed' });
        return;
      }
      sendJson(res, { status: 'passed', checked_at: Math.floor(Date.now() / 1000) });
      return;
    }

    // Sessions & navigation
    if (url.pathname === '/api/research/sessions') {
      sendJson(res, {
        items: [
          { id: '11111111-1111-4111-8111-111111111111', mode: 'claw', title: '茅台现金流与估值追踪', status: 'completed', project_id: 'default', updated_at: '2026-12-01T09:00:00Z' },
          { id: '22222222-2222-4222-8222-222222222222', mode: 'fingpt', title: '半导体行业研判', status: 'completed', project_id: 'default', updated_at: '2026-12-01T08:00:00Z' },
          { id: '33333333-3333-4333-8333-333333333333', mode: 'qa', title: 'QA 验证会话', status: 'completed', project_id: 'default', updated_at: '2026-12-01T07:00:00Z' },
        ],
      });
      return;
    }
    if (url.pathname.startsWith('/api/research/sessions/')) {
      const id = decodeURIComponent(url.pathname.slice('/api/research/sessions/'.length).split('/')[0]);
      if (url.pathname.endsWith('/events')) {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.write(': connected\n\n');
        sseStreams.add(res);
        req.on('close', () => {
          sseStreams.delete(res);
          res.end();
        });
        return;
      }
      sendJson(res, {
        id,
        mode: id.startsWith('2222') ? 'fingpt' : id.startsWith('3333') ? 'qa' : 'claw',
        title: '研究会话详情',
        status: 'completed',
        updated_at: '2026-12-01T09:00:00Z',
        activities: [{ id: 'a1', title: '完成财报校验', status: 'completed', detail: '已核验 2026Q3 财报。' }],
        files: [{ id: 'f1', name: 'summary.md', size: 1024 }],
        datasets: [{ id: 'd1', name: 'kweichow_moutai_q3', rows: 42 }],
        messages: [{ id: 'm1', role: 'assistant', text: '已完成研究核验。' }],
      });
      return;
    }
    if (url.pathname.startsWith('/api/research/navigation/')) {
      sendJson(res, {
        mode: url.pathname.split('/').at(-1),
        view: { collapsed: false },
        metadata: { mode: url.pathname.split('/').at(-1), revision: 1, pinned: [], project_order: ['default'] },
        projects: [{ id: 'default', name: '默认项目', archived: false }],
      });
      return;
    }

    // Assets & chart preferences
    if (url.pathname === '/api/research/assets/chart-preferences') {
      if (req.method === 'PUT') {
        assert.equal(Object.hasOwn(jsonBody, 'revision'), false, 'ChartPreferences PUT must not include revision');
        chartPrefs = {
          ...chartPrefs,
          panels: jsonBody.panels ?? chartPrefs.panels,
          favorites: jsonBody.favorites ?? chartPrefs.favorites,
          indicator_settings: jsonBody.indicator_settings ?? chartPrefs.indicator_settings,
          chip_settings: jsonBody.chip_settings ?? chartPrefs.chip_settings,
          revision: chartPrefs.revision + 1,
        };
      }
      sendJson(res, chartPrefs);
      return;
    }
    if (url.pathname === '/api/research/assets/workspace') {
      sendJson(res, {
        observations: [{ id: 'obs-1', asset: '600519.SH', asset_type: 'stock', status: 'completed', updated_at: '2026-12-01T09:00:00Z', blocks: {} }],
        observation: { id: 'obs-1', asset: '600519.SH', asset_type: 'stock', status: 'completed', updated_at: '2026-12-01T09:00:00Z', blocks: {} },
        rows: {
          overview: [{ asset: '600519.SH', name: '贵州茅台', close: 1580.0, pct_chg: 1.25 }],
          history: [{ trade_date: '2026-12-01', open: 1560, high: 1588, low: 1555, close: 1580, volume: 12000 }],
        },
        watchlists: [{ id: 'wl-1', name: '核心持仓', items: [{ asset: '600519.SH', name: '贵州茅台' }] }],
        notes: [],
        alerts: [],
        notifications: [],
        preferences: chartPrefs,
      });
      return;
    }

    // Data Connections, Warehouse, WeKnora
    if (url.pathname === '/api/research/data/connections') {
      sendJson(res, {
        groups: [
          { id: 'external', label: '外部数据源', title: '外部数据源' },
          { id: 'professional', label: '专业终端', title: '专业终端' },
        ],
        sources: [
          {
            id: 'ext_finance_mcp',
            name: '外部金融 MCP',
            label: '外部金融 MCP',
            group: 'external',
            category: 'mcp',
            configured: mcpConfigured,
            available: mcpConfigured,
            integration_completed: true,
            auto_probe_consent_required: true,
            auto_probe_consent: mcpAutoConsent,
            actions: ['probe', 'delete'],
            summary: mcpConfigured ? '已配置 API Key' : '尚未配置',
          },
          {
            id: 'akshare',
            name: 'AKShare',
            label: 'AKShare',
            group: 'professional',
            category: 'market',
            configured: true,
            available: true,
            integration_completed: true,
            actions: ['probe'],
            summary: '公开行情源就绪',
          },
        ],
        platform: { os: 'darwin' },
        migration: { available: false, targets: [] },
      });
      return;
    }
    if (url.pathname === '/api/research/integrations/status') {
      sendJson(res, {
        summary: { total: 2, ready: mcpConfigured ? 2 : 1 },
        items: [
          {
            id: 'data:ext_finance_mcp',
            bucket: mcpConfigured ? 'available' : 'user_action',
            probe_state: mcpConfigured ? 'healthy' : 'untested',
            runtime_callable: mcpConfigured,
            details: {
              auto_probe_consent: mcpAutoConsent,
              auto_probe_consent_required: true,
            },
          },
          {
            id: 'local:excel_app',
            bucket: 'available',
            probe_state: 'healthy',
            runtime_callable: true,
            details: {
              auto_probe_consent: officeAutoConsent,
              auto_probe_consent_required: true,
            },
          },
          {
            id: 'local:word_app',
            bucket: 'available',
            probe_state: 'healthy',
            runtime_callable: true,
            details: {
              auto_probe_consent: officeAutoConsent,
              auto_probe_consent_required: true,
            },
          },
          {
            id: 'local:powerpoint_app',
            bucket: 'available',
            probe_state: 'healthy',
            runtime_callable: true,
            details: {
              auto_probe_consent: officeAutoConsent,
              auto_probe_consent_required: true,
            },
          },
        ],
      });
      return;
    }
    if (url.pathname === '/api/research/data/sources/ext_finance_mcp/configuration') {
      if (req.method === 'GET') {
        sendJson(res, {
          source_id: 'ext_finance_mcp',
          configured: mcpConfigured,
          secret_configured: mcpConfigured,
          credential_storage: 'system_keychain',
        });
        return;
      }
      if (req.method === 'PUT') {
        assert.ok(jsonBody?.api_key, 'ext_finance_mcp PUT must include api_key');
        mcpConfigured = true;
        sendJson(res, { source_id: 'ext_finance_mcp', configured: true, secret_configured: true });
        return;
      }
      if (req.method === 'DELETE') {
        mcpConfigured = false;
        sendJson(res, { source_id: 'ext_finance_mcp', configured: false, secret_configured: false });
        return;
      }
    }
    if (url.pathname === '/api/research/data/sources/ext_finance_mcp/probes' && req.method === 'POST') {
      sendJson(res, { id: 'probe-mcp-1', status: 'running' }, 202);
      return;
    }
    if (url.pathname === '/api/research/data/probes/probe-mcp-1') {
      if (mcpProbeMode === 'failed') {
        sendJson(res, {
          id: 'probe-mcp-1',
          status: 'failed',
          health: 'error',
          available: false,
          error_code: 'vendor_auth_failed',
          summary: 'MCP 探测失败',
        });
        return;
      }
      sendJson(res, {
        id: 'probe-mcp-1',
        status: 'completed',
        health: 'healthy',
        available: true,
        summary: 'MCP 探测正常',
      });
      return;
    }
    if (url.pathname === '/api/research/data/warehouse') {
      if (req.method === 'POST') {
        if (jsonBody?.operation === 'save') {
          warehouseState = {
            ...warehouseState,
            configured: true,
            configuration: { ...warehouseState.configuration, ...(jsonBody.configuration || {}) },
          };
        } else if (jsonBody?.operation === 'initialize') {
          warehouseState = { ...warehouseState, configured: true, enabled: true };
        } else if (jsonBody?.operation === 'disable') {
          warehouseState = { ...warehouseState, enabled: false };
        }
      }
      sendJson(res, warehouseState);
      return;
    }
    if (url.pathname === '/api/research/knowledge') {
      sendJson(res, knowledgeState);
      return;
    }
    if (url.pathname === '/api/research/knowledge/login' && req.method === 'POST') {
      knowledgeState = {
        ...knowledgeState,
        configured: true,
        user_id: 'wk-user-1',
        workspace_id: '101',
      };
      sendJson(res, knowledgeState);
      return;
    }
    if (url.pathname === '/api/research/knowledge/bases') {
      sendJson(res, { items: [{ id: 'kb-1', name: 'A股年报知识库' }] });
      return;
    }
    if (url.pathname === '/api/research/knowledge/sync') {
      sendJson(res, knowledgeState.sync);
      return;
    }

    // Local integrations & Tabbit
    if (url.pathname === '/api/research/local-integrations') {
      sendJson(res, {
        categories: [
          { id: 'all', label: '全部' },
          { id: 'office', label: 'Office' },
          { id: 'browsers', label: '浏览器' },
        ],
        items: [
          {
            id: 'excel_app',
            label: 'Microsoft Excel',
            category: 'office',
            status: 'ready',
            discovery: 'detected',
            authorization: 'granted',
            verification: 'verified',
            callable: true,
            auto_probe_consent: officeAutoConsent,
          },
          {
            id: 'word_app',
            label: 'Microsoft Word',
            category: 'office',
            status: 'ready',
            discovery: 'detected',
            authorization: 'granted',
            verification: 'verified',
            callable: true,
            auto_probe_consent: officeAutoConsent,
          },
          {
            id: 'powerpoint_app',
            label: 'Microsoft PowerPoint',
            category: 'office',
            status: 'ready',
            discovery: 'detected',
            authorization: 'granted',
            verification: 'verified',
            callable: true,
            auto_probe_consent: officeAutoConsent,
          },
          {
            id: 'tabbit',
            label: 'Tabbit',
            category: 'browsers',
            status: 'ready',
            discovery: 'detected',
            authorization: 'granted',
            verification: 'verified',
            callable: true,
          },
        ],
        summary: { total: 4, ready: 4 },
        integration_status: {
          summary: { total: 4, ready: 4, available: 4 },
          items: [
            {
              id: 'local:excel_app',
              runtime_callable: true,
              bucket: 'available',
              details: { auto_probe_consent: officeAutoConsent, auto_probe_consent_required: true },
            },
            {
              id: 'local:word_app',
              runtime_callable: true,
              bucket: 'available',
              details: { auto_probe_consent: officeAutoConsent, auto_probe_consent_required: true },
            },
            {
              id: 'local:powerpoint_app',
              runtime_callable: true,
              bucket: 'available',
              details: { auto_probe_consent: officeAutoConsent, auto_probe_consent_required: true },
            },
            { id: 'local:tabbit', runtime_callable: true, bucket: 'available' },
          ],
        },
        service: { online: true },
      });
      return;
    }
    if (url.pathname.startsWith('/api/research/integrations/') && url.pathname.endsWith('/auto-probe-consent')) {
      const itemId = decodeURIComponent(
        url.pathname.slice('/api/research/integrations/'.length, -'/auto-probe-consent'.length),
      );
      if (itemId.startsWith('data:')) mcpAutoConsent = Boolean(jsonBody?.consent);
      else officeAutoConsent = Boolean(jsonBody?.consent);
      sendJson(res, { id: itemId, auto_probe_consent: Boolean(jsonBody?.consent) });
      return;
    }
    if (url.pathname === '/api/research/runtime/tabbit') {
      if (tabbitForbidden) {
        sendJson(
          res,
          { error: { code: 'server_capability_disabled', message: '多用户服务器模式不允许修改本机 Tabbit 配置' } },
          403,
        );
        return;
      }
      if (req.method === 'PUT') {
        if (jsonBody?.web_fetch_enabled && !jsonBody?.browser_enabled) {
          sendJson(
            res,
            {
              error: {
                code: 'tabbit_web_fetch_requires_browser',
                message: '启用 Tabbit web_fetch 前必须开启浏览器自动化',
              },
            },
            409,
          );
          return;
        }
        if (tabbitState.online_instances > 1 && !jsonBody?.instance_id) {
          sendJson(
            res,
            {
              error: {
                code: 'tabbit_instance_selection_required',
                message: '检测到多个 Tabbit 实例，请选择运行实例',
              },
            },
            409,
          );
          return;
        }
        tabbitState = {
          ...tabbitState,
          browser_enabled: Boolean(jsonBody?.browser_enabled),
          web_fetch_enabled: Boolean(jsonBody?.web_fetch_enabled),
          instance_id: jsonBody?.instance_id || tabbitState.instance_id,
          selected_instance: jsonBody?.instance_id || tabbitState.selected_instance,
          restart_required: true,
          saved_config: {
            browser_enabled: Boolean(jsonBody?.browser_enabled),
            web_fetch_enabled: Boolean(jsonBody?.web_fetch_enabled),
            instance_id: jsonBody?.instance_id || tabbitState.instance_id,
          },
        };
      }
      sendJson(res, tabbitState);
      return;
    }

    // Delivery channels
    if (url.pathname === '/api/research/delivery-channels') {
      if (channelsMode === 'error_500') {
        sendJson(res, { error: { code: 'internal_error', message: '交付渠道读取失败' } }, 500);
        return;
      }
      if (channelsMode === 'disabled_404') {
        sendJson(res, { error: { code: 'automation_disabled', message: '自动化外发渠道已禁用' } }, 404);
        return;
      }
      if (channelsMode === 'tenant_403') {
        sendJson(res, { error: { code: 'server_capability_disabled', message: '多用户租户模式不允许编辑交付渠道' } }, 403);
        return;
      }
      if (req.method === 'PUT') {
        if (channelsMode === 'put_422') {
          sendJson(res, { error: { code: 'delivery_endpoint_invalid', message: '交付地址校验失败 (422)' } }, 422);
          return;
        }
        assert.ok(jsonBody?.name && jsonBody?.kind);
        const existingIdx = deliveryChannels.findIndex((c) => c.id === jsonBody.id);
        const id = jsonBody.id || `dc-${deliveryChannels.length + 1}`;
        const saved = {
          id,
          name: jsonBody.name,
          kind: jsonBody.kind,
          enabled: Boolean(jsonBody.enabled),
          configured: true,
        };
        if (existingIdx >= 0) deliveryChannels[existingIdx] = saved;
        else deliveryChannels.push(saved);
        sendJson(res, saved);
        return;
      }
      sendJson(res, { items: deliveryChannels });
      return;
    }

    // Operations summary
    if (url.pathname === '/api/research/operations/summary') {
      if (operationsMode === 'error_500') {
        sendJson(res, { error: { code: 'internal_error', message: '运行与用量指标暂不可用' } }, 500);
        return;
      }
      sendJson(res, {
        usage: {
          tokens: { known: true, total: 12450, input: 8200, output: 4250 },
          sessions: 4,
          turns: 18,
          average_duration_ms: 820,
          cost: { status: 'not_configured', amount: null },
          models: [{ model: 'deepseek-chat', sessions: 4 }],
        },
        tools: {
          claw_tasks: 2,
          subagents: { total: 1, success_rate: 100, failure_rate: 0 },
          calls: 14,
          approvals: { approved: 3, denied: 0 },
          tools: [{ name: 'market_overview', calls: 8, failures: 0, average_duration_ms: 140 }],
        },
        reports: {
          runs: 1,
          active: 0,
          outcomes: { completed: 1, delivery_incomplete: 0 },
          excel_refreshes: 1,
          dataset_snapshots: 2,
          subagents: 1,
          artifacts: 1,
          artifact_bytes: 24576,
          enabled_schedules: 0,
        },
        datahub: {
          calls: 6,
          snapshots: { count: 2, rows: 120, bytes: 4096 },
          sources: [{ source: 'akshare', snapshots: 2 }],
          recent_errors: [],
        },
        services: {
          services: [
            { id: 'runtime', port: 3081, process_running: true, health_passed: true, uptime_seconds: 180 },
            { id: 'web', port: 8088, process_running: true, health_passed: true, uptime_seconds: 180 },
          ],
          runtime: { last_successful_communication_at: Math.floor(Date.now() / 1000) },
        },
        storage: {
          categories: [{ name: 'sessions', files: 6, last_24h_bytes: 4096, bytes: 32768 }],
        },
      });
      return;
    }

    // Market, Reports, Capabilities, Discovery, Progress, Hot, etc.
    if (url.pathname === '/api/research/market/overview') {
      sendJson(res, {
        as_of: '2026-12-01',
        indices: [
          { symbol: '000001.SH', name: '上证指数', close: 3320.45, pct_chg: 0.68 },
          { symbol: '399001.SZ', name: '深证成指', close: 10845.2, pct_chg: 1.12 },
        ],
        sectors: [{ name: '半导体', pct_chg: 2.34, net_inflow: 1850000000 }],
        summary: 'A股震荡上行，科技成长领涨。',
      });
      return;
    }
    if (url.pathname === '/api/research/report-workflows') {
      sendJson(res, {
        items: [
          {
            id: 'wf-weekly-alpha',
            name: '周度市场复盘报告',
            status: 'ready',
            description: '自动归集指数、行业轮动与重点公司跟踪数据。',
          },
        ],
        report_workflows: [
          {
            id: 'wf-weekly-alpha',
            name: '周度市场复盘报告',
            status: 'ready',
            description: '自动归集指数、行业轮动与重点公司跟踪数据。',
          },
        ],
      });
      return;
    }
    if (url.pathname === '/api/research/capabilities') {
      sendJson(res, {
        items: [
          { id: 'company-research', kind: 'skill', name: '公司研究', enabled: true, version: 1, description: '深度财报与估值分析' },
          { id: 'market-commentary', kind: 'skill', name: '市场点评', enabled: true, version: 1, description: '盘后指数与板块归因' },
        ],
      });
      return;
    }
    if (url.pathname === '/api/research/hot/status' || url.pathname === '/api/research/hot/configuration') {
      sendJson(res, { enabled: false, sources: [], channels: [] });
      return;
    }

    if (!url.pathname.startsWith('/api/')) {
      sendJson(res, { error: { code: 'not_found', message: 'Not Found' } }, 404);
      return;
    }

    sendJson(res, {
      items: [],
      groups: [],
      sources: [],
      capabilities: [],
      tools: [],
      workspaces: [{ id: 'ws-alpha', name: 'Alpha Workspace' }],
      report_workflows: [],
      rows: [],
      briefs: [],
      events: [],
      tracks: [],
      handoffs: [],
    });
  });

  return {
    server,
    listen() {
      return new Promise((resolve) => {
        server.listen(0, '127.0.0.1', () => {
          const addr = server.address();
          resolve(`http://127.0.0.1:${addr.port}`);
        });
      });
    },
    close() {
      for (const stream of sseStreams) {
        try {
          stream.end();
        } catch {
          // ignore
        }
      }
      sseStreams.clear();
      return new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections?.();
      });
    },
    origin() {
      return `http://127.0.0.1:${server.address().port}`;
    },
    requests() {
      return capturedRequests;
    },
    clearRequests() {
      capturedRequests.length = 0;
    },
    setState(patch) {
      if ('account' in patch) account = patch.account;
      if ('qaEnabled' in patch) qaEnabled = Boolean(patch.qaEnabled);
      if ('multiuserGateway' in patch) multiuserGateway = Boolean(patch.multiuserGateway);
      if ('fingptWorkspace' in patch) fingptWorkspace = Boolean(patch.fingptWorkspace);
      if ('discoveryMode' in patch) discoveryMode = patch.discoveryMode;
      if ('channelsMode' in patch) channelsMode = patch.channelsMode;
      if ('operationsMode' in patch) operationsMode = patch.operationsMode;
      if ('tabbitForbidden' in patch) tabbitForbidden = Boolean(patch.tabbitForbidden);
      if ('runtimeVersion' in patch) runtimeVersion = patch.runtimeVersion;
      if ('modelTestMode' in patch) modelTestMode = patch.modelTestMode;
      if ('mcpProbeMode' in patch) mcpProbeMode = patch.mcpProbeMode;
      if ('tabbitState' in patch) tabbitState = { ...tabbitState, ...patch.tabbitState };
    },
  };
}

/**
 * Start Mode B: Ephemeral isolated FastAPI backend subprocess on 127.0.0.1:0.
 */
export async function startModeBBackend({ outputDir, qa = false } = {}) {
  const pythonExe = await resolvePythonRuntime();
  const out = outputDir || (await fsp.mkdtemp(path.join(os.tmpdir(), 'rwb-phase1-modeb-')));
  const args = ['tests/e2e/research_web_phase1_backend.py', '--output', out];
  if (qa) args.push('--qa');

  const child = spawn(pythonExe, args, {
    cwd: REPO_ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stderrBuf = '';
  child.stderr.on('data', (chunk) => {
    stderrBuf += chunk.toString('utf8');
  });

  const port = await new Promise((resolve, reject) => {
    let stdoutBuf = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`Mode B backend timed out waiting for ready marker. stderr:\n${stderrBuf}`));
    }, 30000);

    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Mode B backend exited early (${code}). stderr:\n${stderrBuf}`));
    });

    child.stdout.on('data', (chunk) => {
      stdoutBuf += chunk.toString('utf8');
      for (const line of stdoutBuf.split('\n')) {
        const idx = line.indexOf('RWB_PHASE1_BACKEND_READY ');
        if (idx >= 0) {
          clearTimeout(timer);
          try {
            const payload = JSON.parse(line.slice(idx + 'RWB_PHASE1_BACKEND_READY '.length));
            resolve(payload.port);
          } catch (err) {
            reject(err);
          }
          return;
        }
      }
    });
  });

  const origin = `http://127.0.0.1:${port}`;
  return {
    origin,
    port,
    process: child,
    async stop() {
      if (!child.killed) {
        child.kill('SIGTERM');
        await new Promise((resolve) => {
          const t = setTimeout(() => {
            child.kill('SIGKILL');
            resolve();
          }, 3000);
          child.once('exit', () => {
            clearTimeout(t);
            resolve();
          });
        });
      }
    },
  };
}

export async function runTestCase(id, { feature, tier, name }, fn) {
  const started = performance.now();
  try {
    const detail = await fn();
    const res = {
      id,
      feature,
      tier,
      name,
      passed: true,
      durationMs: Math.round(performance.now() - started),
      detail: detail || null,
    };
    if (process.env.RWB_PHASE1_QUIET !== '1') {
      console.log(`[PASS] ${id} (${feature}/${tier}): ${name} [${res.durationMs}ms]`);
    }
    return res;
  } catch (err) {
    const res = {
      id,
      feature,
      tier,
      name,
      passed: false,
      durationMs: Math.round(performance.now() - started),
      error: err?.stack || err?.message || String(err),
    };
    if (process.env.RWB_PHASE1_QUIET !== '1') {
      console.error(`[FAIL] ${id} (${feature}/${tier}): ${name} [${res.durationMs}ms]\n  -> ${res.error}`);
    }
    return res;
  }
}

export function printSuiteSummary(suiteName, results) {
  const passed = results.filter((r) => r.passed).length;
  const failed = results.length - passed;
  console.log(JSON.stringify({ suite: suiteName, total: results.length, passed, failed }));
  if (failed > 0) {
    process.exitCode = 1;
  }
}
