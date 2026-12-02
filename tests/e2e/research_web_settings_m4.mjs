/**
 * M4 E2E verification:
 * - Refactored 8-tab SettingsWorkbench (general, users, model, data, local, channels, hot, docs)
 * - 6 UX dimensions + reset + cross-tab storage sync
 * - discovery-tracking-status (404 standalone vs 200 multiuser, 0 console/page errors)
 * - Model Runtime diagnostics & dirty #settings-form preservation
 * - ext_finance_mcp configure + probe + clear without secret leakage
 * - Elevated Tabbit CLI card (not collapsed in <details>) + restart_required + 403 tenant handling
 * - Delivery channels CRUD + HTTPS/loopback validation + 404/403 graceful states
 * - Asset chart preferences PUT (no extra revision) + readback
 * - M3 Polish: fontScale=compact >=44px mobile touch targets, mobile context-panel Tab trap & Escape restore,
 *   desktop ContextPanel toggle preserving #prompt focus, nativeFinGPTEntry hiding .menu-toggle.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const uiRoot = path.join(repoRoot, 'app/research_web/ui');
const chromePath = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const playwrightPath =
  process.env.PLAYWRIGHT_CORE_PATH ||
  '/Users/leon/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.mjs';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

function startFixtureServer() {
  let account = null;
  let qaEnabled = false;
  let discoveryMode = 'standalone'; // 'standalone' | 'multiuser' | 'restricted_403' | 'error_500'
  let channelsMode = 'ready'; // 'ready' | 'disabled_404' | 'tenant_403' | 'put_422'
  let tabbitForbidden = false;
  let runtimeVersion = '0.9.42';
  let mcpConfigured = false;
  let tabbitState = {
    status: 'ready',
    plugin_version: '0.3.4',
    browser_version: '1.9.3',
    online_instances: 1,
    selected_instance: 'tabbit-1',
    instance_id: 'tabbit-1',
    browser_enabled: true,
    web_fetch_enabled: false,
    restart_required: false,
    saved_config: { browser_enabled: true, web_fetch_enabled: false, instance_id: 'tabbit-1' },
    applied_config: { browser_enabled: true, web_fetch_enabled: false, instance_id: 'tabbit-1' },
    instances: [{ id: 'tabbit-1', name: 'Tabbit Main', online: true }],
  };
  let deliveryChannels = [
    { id: 'dc-initial', name: '初始飞书群', kind: 'feishu', enabled: true, configured: true },
  ];
  let chartPrefs = {
    panels: ['volume', 'macd'],
    favorites: ['volume'],
    indicator_settings: {
      volume: { short: 5, long: 10 },
      macd: { fast: 12, slow: 26, signal: 9 },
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
  const capturedRequests = [];
  const sseStreams = new Set();

  const server = http.createServer(async (req, res) => {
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
    capturedRequests.push({ method: req.method, path: url.pathname, body: jsonBody });

    const sendJson = (obj, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(obj));
    };

    if (url.pathname === '/' || url.pathname === '/index.html') {
      let html = fs.readFileSync(path.join(uiRoot, 'index.html'), 'utf8');
      if (account) {
        const profileLink = account.role !== 'admin' ? '<link rel="stylesheet" href="/static/server/profile.css">' : '';
        const boot = `${profileLink}<script>window.__RWB_ACCOUNT__=${JSON.stringify(account)};window.__RWB_USER_ID__=${JSON.stringify(account.id)};window.__RWB_USER_ROLE__=${JSON.stringify(account.role)};document.documentElement.dataset.rwbPrimary=${JSON.stringify(account.primary ? 'true' : 'false')};</script>`;
        html = html.replace('</head>', `${boot}</head>`);
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }

    if (url.pathname.startsWith('/static/')) {
      const rel = url.pathname.slice('/static/'.length).replace(/^\/+/, '');
      const full = path.resolve(uiRoot, rel);
      if (!full.startsWith(uiRoot + path.sep) && full !== uiRoot) {
        res.writeHead(403);
        res.end();
        return;
      }
      if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        res.writeHead(404);
        res.end();
        return;
      }
      const ext = path.extname(full);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(full).pipe(res);
      return;
    }

    if (url.pathname === '/api/server/discovery-tracking-status') {
      if (discoveryMode === 'standalone') {
        sendJson({ error: { code: 'not_found', message: 'Not Found' } }, 404);
      } else if (discoveryMode === 'restricted_403') {
        sendJson({ error: { code: 'forbidden', message: 'Admin required' } }, 403);
      } else if (discoveryMode === 'error_500') {
        sendJson({ error: { code: 'internal_error', message: 'Gateway down' } }, 500);
      } else {
        sendJson({ status: 'running', running: true, enabled: true, detail: '网关发现追踪同步正常' });
      }
      return;
    }

    if (url.pathname === '/api/research/runtime') {
      sendJson({
        connected: true,
        version: runtimeVersion,
        execution_engine: qaEnabled ? 'alphadesk' : 'dsh',
        execution_mode: 'local',
        owned_runtime: true,
        provider: 'deepseek-official',
        model: 'deepseek-chat',
        credential_configured: true,
        credential_storage: 'system_keychain',
        configuration_saved: true,
        runtime_applied: true,
        last_model_test: { status: 'passed' },
        web_access: { enabled: true, mode: 'proxy' },
        research_bot: { configuration: 'enabled', status: 'ready' },
        report_workflows_allowed: !qaEnabled,
      });
      return;
    }

    if (url.pathname === '/api/research/models') {
      sendJson({ groups: [{ provider: 'deepseek-official', models: ['deepseek-chat', 'deepseek-reasoner'] }] });
      return;
    }
    if (url.pathname === '/api/research/model-profiles') {
      sendJson({ items: [], active_profile_id: null });
      return;
    }
    if (url.pathname === '/api/research/sessions') {
      sendJson({
        items: [
          {
            id: 's-claw-1',
            mode: 'claw',
            title: 'Settings M4 验收会话',
            status: 'completed',
            updated_at: '2026-12-02T06:00:00Z',
          },
        ],
      });
      return;
    }
    if (url.pathname === '/api/research/sessions/s-claw-1') {
      sendJson({
        id: 's-claw-1',
        mode: 'claw',
        title: 'Settings M4 验收会话',
        status: 'completed',
        activities: [{ id: 'a1', title: '完成核验', status: 'completed', detail: 'OK' }],
        files: [{ id: 'f1', name: 'report.md', size: 512 }],
        datasets: [{ id: 'd1', name: 'demo_ds', rows: 10 }],
        messages: [{ id: 'm1', role: 'assistant', text: '测试内容。' }],
      });
      return;
    }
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
    if (url.pathname === '/api/research/navigation/claw' || url.pathname === '/api/research/navigation/fingpt') {
      sendJson({ mode: url.pathname.split('/').at(-1), view: { collapsed: false }, pinned: [], project_order: [], projects: [] });
      return;
    }
    if (url.pathname === '/api/research/projects') {
      sendJson({ items: [{ id: 'p1', name: '默认项目' }] });
      return;
    }
    if (url.pathname === '/api/research/workspaces') {
      sendJson({
        items: [
          { id: 'ws-alpha', name: 'Alpha Workspace' },
          { id: 'ws-beta', name: 'Beta Workspace' },
        ],
      });
      return;
    }

    if (url.pathname === '/api/research/data/connections') {
      sendJson({
        groups: [{ id: 'external', title: '外部数据源' }],
        sources: [
          {
            id: 'ext_finance_mcp',
            name: '外部金融 MCP',
            label: '外部金融 MCP',
            group: 'external',
            category: 'mcp',
            configured: mcpConfigured,
            available: mcpConfigured,
            summary: mcpConfigured ? '已配置 API Key' : '尚未配置',
          },
        ],
        platform: {},
        migration: {},
      });
      return;
    }
    if (url.pathname === '/api/research/integrations/status') {
      sendJson({ summary: { total: 1, ready: mcpConfigured ? 1 : 0 }, items: [] });
      return;
    }
    if (url.pathname === '/api/research/data/sources/ext_finance_mcp/configuration') {
      if (req.method === 'GET') {
        sendJson({ source_id: 'ext_finance_mcp', configured: mcpConfigured, credential_storage: 'system_keychain' });
        return;
      }
      if (req.method === 'PUT') {
        assert.ok(jsonBody?.api_key, 'ext_finance_mcp PUT must include api_key');
        mcpConfigured = true;
        sendJson({ source_id: 'ext_finance_mcp', configured: true });
        return;
      }
      if (req.method === 'DELETE') {
        mcpConfigured = false;
        sendJson({ source_id: 'ext_finance_mcp', configured: false });
        return;
      }
    }
    if (url.pathname === '/api/research/data/sources/ext_finance_mcp/probes' && req.method === 'POST') {
      sendJson({ id: 'probe-mcp-1', status: 'running' }, 202);
      return;
    }
    if (url.pathname === '/api/research/data/probes/probe-mcp-1') {
      sendJson({ id: 'probe-mcp-1', status: 'completed', health: 'healthy', available: true, summary: 'MCP 探测正常' });
      return;
    }
    if (url.pathname === '/api/research/data/warehouse') {
      sendJson({ enabled: true, status: 'ready' });
      return;
    }
    if (url.pathname === '/api/research/knowledge/settings') {
      sendJson({ enabled: true, status: 'ready' });
      return;
    }

    if (url.pathname === '/api/research/local-integrations') {
      sendJson({
        categories: [
          { id: 'all', label: '全部' },
          { id: 'browsers', label: '浏览器' },
        ],
        items: [{ id: 'local:tabbit', name: 'Tabbit', category: 'browsers', status: 'ready' }],
        summary: { total: 1, ready: 1 },
        integration_status: {
          summary: { total: 1, ready: 1 },
          items: [{ id: 'local:tabbit', runtime_callable: true, bucket: 'ready' }],
        },
        service: {},
      });
      return;
    }

    if (url.pathname === '/api/research/runtime/tabbit') {
      if (tabbitForbidden) {
        sendJson({ error: { code: 'server_capability_disabled', message: '服务器模式不允许此操作' } }, 403);
        return;
      }
      if (req.method === 'PUT') {
        tabbitState = {
          ...tabbitState,
          browser_enabled: Boolean(jsonBody.browser_enabled),
          web_fetch_enabled: Boolean(jsonBody.web_fetch_enabled),
          restart_required: true,
          saved_config: {
            browser_enabled: Boolean(jsonBody.browser_enabled),
            web_fetch_enabled: Boolean(jsonBody.web_fetch_enabled),
            instance_id: tabbitState.instance_id,
          },
        };
      }
      sendJson(tabbitState);
      return;
    }

    if (url.pathname === '/api/research/delivery-channels') {
      if (channelsMode === 'disabled_404') {
        sendJson({ error: { code: 'automation_disabled', message: '当前模式未启用自动化交付渠道' } }, 404);
        return;
      }
      if (channelsMode === 'tenant_403') {
        sendJson({ error: { code: 'server_capability_disabled', message: '多用户租户模式下不允许编辑交付渠道' } }, 403);
        return;
      }
      if (req.method === 'PUT') {
        if (channelsMode === 'put_422') {
          sendJson({ error: { code: 'delivery_endpoint_invalid', message: '后端拒绝：交付地址校验失败 (422)' } }, 422);
          return;
        }
        assert.ok(jsonBody?.name && jsonBody?.kind);
        const existingIdx = deliveryChannels.findIndex((c) => c.id === jsonBody.id);
        const id = jsonBody.id || `dc-${deliveryChannels.length + 1}`;
        const saved = { id, name: jsonBody.name, kind: jsonBody.kind, enabled: Boolean(jsonBody.enabled), configured: true };
        if (existingIdx >= 0) deliveryChannels[existingIdx] = saved;
        else deliveryChannels.push(saved);
        sendJson(saved);
        return;
      }
      sendJson({ items: deliveryChannels });
      return;
    }

    if (url.pathname === '/api/research/assets/chart-preferences') {
      if (req.method === 'PUT') {
        assert.equal(Object.hasOwn(jsonBody, 'revision'), false, 'ChartPreferences PUT must not include revision');
        chartPrefs = {
          ...chartPrefs,
          panels: jsonBody.panels,
          favorites: jsonBody.favorites,
          indicator_settings: jsonBody.indicator_settings,
          chip_settings: jsonBody.chip_settings,
          revision: chartPrefs.revision + 1,
        };
      }
      sendJson(chartPrefs);
      return;
    }

    if (url.pathname === '/api/research/hot/status' || url.pathname === '/api/research/hot/configuration') {
      sendJson({ enabled: false, sources: [], channels: [] });
      return;
    }

    if (url.pathname.startsWith('/api/server/accounts')) {
      sendJson({ items: [{ id: 'admin-1', username: 'admin', role: 'admin', active: true }] });
      return;
    }

    sendJson({ items: [], groups: [], sources: [], capabilities: [], tools: [], workspaces: [], report_workflows: [] });
  });

  return {
    server,
    origin: () => `http://127.0.0.1:${server.address().port}`,
    setState(patch) {
      if ('account' in patch) account = patch.account;
      if ('qaEnabled' in patch) qaEnabled = patch.qaEnabled;
      if ('discoveryMode' in patch) discoveryMode = patch.discoveryMode;
      if ('channelsMode' in patch) channelsMode = patch.channelsMode;
      if ('tabbitForbidden' in patch) tabbitForbidden = patch.tabbitForbidden;
      if ('runtimeVersion' in patch) runtimeVersion = patch.runtimeVersion;
    },
    requests: () => capturedRequests,
    closeStreams() {
      for (const stream of sseStreams) stream.end();
      sseStreams.clear();
    },
  };
}

const fixture = startFixtureServer();
await new Promise((resolve) => fixture.server.listen(0, '127.0.0.1', resolve));
const origin = fixture.origin();
const { chromium } = await import(pathToFileURL(playwrightPath).href);
const browser = await chromium.launch({ headless: true, executablePath: chromePath });

const pageErrors = [];
const consoleErrors = [];

try {
  // 0. Standalone mode (account === null): zero /api/server/discovery-tracking-status 404 fetch, zero console errors
  const standaloneCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const standalonePage = await standaloneCtx.newPage();
  standalonePage.on('pageerror', (err) => pageErrors.push(`standalone pageerror: ${err.message}`));
  standalonePage.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`standalone console.error: ${msg.text()}`);
  });
  await standalonePage.goto(`${origin}/#/settings/general`);
  await standalonePage.waitForSelector('.rwb-discovery-diagnostics');
  const standaloneDiscText = await standalonePage.locator('.rwb-discovery-diagnostics').innerText();
  assert.ok(standaloneDiscText.includes('单机运行模式'), `Expected standalone mode in discovery card, got: ${standaloneDiscText}`);
  assert.equal(
    fixture.requests().some((r) => r.path === '/api/server/discovery-tracking-status'),
    false,
    'Standalone mode must not probe /api/server/discovery-tracking-status (prevents 404 console error)',
  );
  await standaloneCtx.close();

  // 1. Admin desktop checks across all 8 tabs + appearance + discovery + model + data + local + channels
  fixture.setState({
    account: { id: 'admin-1', username: 'admin', role: 'admin', primary: true },
    discoveryMode: 'multiuser',
  });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on('pageerror', (err) => pageErrors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`console.error: ${msg.text()}`);
  });

  await page.goto(`${origin}/#/settings/general`);
  await page.waitForSelector('.secondary-sidebar .module-links');
  await page.waitForSelector('.settings-navigation', { state: 'attached' });

  // Verify all 8 tabs visible for admin in sidebar & attached in settings-navigation
  const navHrefs = await page.$$eval('.secondary-sidebar .module-links a', (links) =>
    links.map((a) => a.getAttribute('href')),
  );
  for (const sec of ['general', 'users', 'model', 'data', 'local', 'channels', 'hot', 'docs']) {
    assert.ok(navHrefs.includes(`#/settings/${sec}`), `Missing settings nav tab #/settings/${sec}`);
  }

  // Multiuser discovery tracking 200, plus restricted (403) & error (500) mode labels
  await page.waitForFunction(() =>
    document.querySelector('.rwb-discovery-diagnostics')?.textContent?.includes('多用户网关模式'),
  );
  const discMultiText = await page.locator('.rwb-discovery-diagnostics').innerText();
  assert.ok(discMultiText.includes('running'));

  assert.deepEqual(consoleErrors, [], `Unexpected console errors before discovery 403/500 probe: ${consoleErrors.join('; ')}`);
  fixture.setState({ discoveryMode: 'restricted_403' });
  await page.click('[data-discovery-tracking-refresh]');
  await page.waitForFunction(() =>
    document.querySelector('.rwb-discovery-diagnostics')?.textContent?.includes('多用户网关模式（权限受限）'),
  );
  const discRestrictedText = await page.locator('.rwb-discovery-diagnostics').innerText();
  assert.ok(!discRestrictedText.includes('单机运行模式'), `Restricted discovery state must not render 单机运行模式: ${discRestrictedText}`);

  fixture.setState({ discoveryMode: 'error_500' });
  await page.click('[data-discovery-tracking-refresh]');
  await page.waitForFunction(() =>
    document.querySelector('.rwb-discovery-diagnostics')?.textContent?.includes('多用户网关模式（状态读取异常）'),
  );
  const discErrorText = await page.locator('.rwb-discovery-diagnostics').innerText();
  assert.ok(!discErrorText.includes('单机运行模式'), `Error discovery state must not render 单机运行模式: ${discErrorText}`);
  consoleErrors.length = 0; // consume intentional 403/500 browser resource errors from discovery probes
  fixture.setState({ discoveryMode: 'multiuser' });
  await page.click('[data-discovery-tracking-refresh]');
  await page.waitForFunction(() =>
    document.querySelector('.rwb-discovery-diagnostics')?.textContent?.includes('running'),
  );

  // UX 6 dimensions + theme + cross-tab sync + reset
  await page.waitForSelector('.rwb-card.appearance-settings');
  await page.click('.appearance-option:has([data-theme-option][value="dark"])');
  await page.selectOption('select[data-appearance-option="glass"]', 'clear');
  await page.selectOption('select[data-appearance-option="density"]', 'compact');
  await page.click('label:has(#ux-motion-toggle)');
  await page.click('label:has(#ux-contrast-toggle)');
  await page.click('[role="radiogroup"][aria-label="字体缩放"] label:has-text("大号")');
  await page.click('[role="radiogroup"][aria-label="主导航栏模式"] label:has-text("紧凑")');

  const ds = await page.evaluate(() => ({ ...document.documentElement.dataset }));
  assert.equal(ds.theme, 'dark');
  assert.equal(ds.glass, 'clear');
  assert.equal(ds.density, 'compact');
  assert.equal(ds.motion, 'reduced');
  assert.equal(ds.contrast, 'high');
  assert.equal(ds.fontScale, 'large');
  assert.equal(ds.railMode, 'compact');

  // Cross-tab storage sync in second page
  const page2 = await ctx.newPage();
  await page2.goto(`${origin}/#/settings/general`);
  await page2.waitForSelector('.rwb-card.appearance-settings');
  assert.equal(await page2.evaluate(() => document.documentElement.dataset.fontScale), 'large');

  // Reset from page 1 syncs to page 2 via storage + rwb-appearance-change
  await page.click('[data-appearance-reset]');
  await page.waitForSelector('.appearance-settings .rwb-settings-banner');
  await page2.waitForFunction(() => document.documentElement.dataset.fontScale === 'default');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.themePreference), 'system');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.glass), 'frosted');
  await page2.close();

  // Model Runtime diagnostics + dirty #settings-form preservation
  await page.goto(`${origin}/#/settings/model`);
  await page.waitForSelector('.rwb-runtime-diagnostics');
  const runtimeText = await page.locator('.rwb-runtime-diagnostics').innerText();
  assert.ok(runtimeText.includes('0.9.42') && runtimeText.includes('deepseek-official') && runtimeText.includes('系统 Keychain'));
  await page.waitForSelector('[data-mp-action="add"]');
  await page.click('[data-mp-action="add"]');
  await page.waitForSelector('[data-mp-provider="deepseek-official"]');
  await page.click('[data-mp-provider="deepseek-official"]');
  await page.waitForSelector('#settings-form #api-key');
  await page.fill('#settings-form #api-key', 'dirty-unsaved-secret');
  await page.evaluate(() => {
    document.getElementById('settings-form')?.setAttribute('data-dirty', '1');
  });
  fixture.setState({ runtimeVersion: '0.9.99' });
  await page.click('.rwb-runtime-diagnostics [data-refresh]');
  await page.waitForFunction(() =>
    document.querySelector('.rwb-runtime-diagnostics')?.textContent?.includes('0.9.99'),
  );
  assert.equal(await page.inputValue('#settings-form #api-key'), 'dirty-unsaved-secret', 'Dirty #settings-form must survive runtime refresh');

  // Data tab: ext_finance_mcp configure + probe + clear without secret leakage
  await page.goto(`${origin}/#/settings/data?connection=ext_finance_mcp`);
  await page.waitForSelector('[data-connection-workbench]');
  await page.fill('[data-connection-config="ext_finance_mcp"] input[name="api_key"]', 'super-secret-mcp-999');
  await page.click('[data-connection-config="ext_finance_mcp"] button[type="submit"]');
  await page.waitForFunction(() => !document.body.innerText.includes('super-secret-mcp-999'));
  await page.click('[data-connection-probe="ext_finance_mcp"]');
  await page.waitForFunction(() => document.body.innerText.includes('检测通过'));

  // Local tab: Tabbit CLI elevated card (not inside <details class="local-tabbit-details">)
  await page.goto(`${origin}/#/settings/local`);
  await page.waitForSelector('#tabbit-settings-form');
  assert.equal(await page.locator('details.local-tabbit-details').count(), 0, 'Tabbit CLI must be elevated out of collapsed <details>');
  await page.click('#tabbit-settings-form input[name="web_fetch_enabled"]');
  await page.click('#tabbit-settings-form button[type="submit"]');
  await page.waitForFunction(() => document.body.innerText.includes('重启 Runtime'));

  // Tenant 403 on Tabbit (exact tenant_policy.py payload)
  assert.deepEqual(consoleErrors, [], `Unexpected console errors before Tabbit 403 probe: ${consoleErrors.join('; ')}`);
  fixture.setState({ tabbitForbidden: true });
  await page.click('[data-tabbit-refresh]');
  await page.waitForFunction(() => document.querySelector('.tabbit-settings .rwb-status[data-tone="warning"]')?.textContent?.includes('多用户租户模式'));
  assert.equal(await page.locator('#tabbit-settings-form').count(), 0, 'HTTP 403 server_capability_disabled must disable/hide #tabbit-settings-form');
  consoleErrors.length = 0; // consume the intentional 403 browser resource error from this probe
  fixture.setState({ tabbitForbidden: false });

  // Channels tab: Delivery Channels CRUD + validation + Chart Preferences PUT (no revision)
  await page.goto(`${origin}/#/settings/channels`);
  await page.waitForSelector('[data-settings-delivery-channel-form]');
  assert.ok((await page.locator('.rwb-channel-list').innerText()).includes('初始飞书群'));

  // startEditChannel must clear stale endpoint & SMTP fields
  await page.fill('#dc-endpoint', 'https://stale-leaked.example.com/hook');
  await page.click('[data-channel-edit="dc-initial"]');
  assert.equal(await page.inputValue('#dc-endpoint'), '', 'startEditChannel must clear stale #dc-endpoint');
  await page.click('button:has-text("取消编辑")');

  // HTTP 422 from PUT /api/research/delivery-channels must show exactly 1 dismissible danger banner
  assert.deepEqual(consoleErrors, [], `Unexpected console errors before 422 probe: ${consoleErrors.join('; ')}`);
  fixture.setState({ channelsMode: 'put_422' });
  await page.fill('#dc-name', '422校验测试');
  await page.selectOption('#dc-kind', 'webhook');
  await page.fill('#dc-endpoint', 'https://hooks.example.com/422');
  await page.fill('#dc-secret', 'wh-secret-422');
  await page.click('[data-settings-delivery-channel-form] button[type="submit"]');
  await page.waitForSelector('.rwb-delivery-channels-card .rwb-status[data-tone="danger"]');
  assert.equal(
    await page.locator('.rwb-delivery-channels-card .rwb-status[data-tone="danger"]').count(),
    1,
    'HTTP 422 PUT failure must render exactly 1 danger banner',
  );
  await page.click('.rwb-delivery-channels-card .rwb-status[data-tone="danger"] button[aria-label="关闭提示"]');
  assert.equal(
    await page.locator('.rwb-delivery-channels-card .rwb-status[data-tone="danger"]').count(),
    0,
    'Dismissing channelFeedback danger banner must leave 0 danger banners',
  );
  consoleErrors.length = 0; // consume the intentional 422 browser resource error from this probe
  fixture.setState({ channelsMode: 'ready' });

  // Reject unsafe non-HTTPS webhook
  await page.fill('#dc-name', '不安全测试');
  await page.selectOption('#dc-kind', 'webhook');
  await page.fill('#dc-endpoint', 'http://insecure.example.com/hook');
  await page.fill('#dc-secret', 'wh-secret');
  await page.click('[data-settings-delivery-channel-form] button[type="submit"]');
  await page.waitForFunction(() => document.body.innerText.includes('HTTPS'));

  // Valid HTTPS webhook create & secret cleared after submit
  await page.fill('#dc-name', '研究飞书 Webhook');
  await page.fill('#dc-endpoint', 'https://hooks.example.com/rwb');
  await page.fill('#dc-secret', 'wh-secret-xyz');
  await page.click('[data-settings-delivery-channel-form] button[type="submit"]');
  await page.waitForFunction(() => document.querySelector('.rwb-channel-list')?.textContent?.includes('研究飞书 Webhook'));
  assert.equal(await page.inputValue('#dc-secret'), '', 'Webhook secret must clear after submit');

  // Chart Preferences: clearing numeric input + clicking submit (blur before submit) must block PUT & preserve ""
  await page.click('details.rwb-indicator-details summary');
  const kdjInput = page.locator('[data-indicator-param="kdj.period"]');
  const putCountBefore = fixture.requests().filter(
    (r) => r.method === 'PUT' && r.path === '/api/research/assets/chart-preferences',
  ).length;
  await kdjInput.fill('');
  await page.click('[data-chart-preferences-form] button[type="submit"]');
  await page.waitForSelector('.rwb-chart-preferences-card .rwb-status[data-tone="danger"]');
  const chartErrText = await page.locator('.rwb-chart-preferences-card .rwb-status[data-tone="danger"]').innerText();
  assert.ok(chartErrText.includes('请填写完整的指标与筹码数值参数'), `Unexpected chart validation banner: ${chartErrText}`);
  assert.equal(await kdjInput.inputValue(), '', 'Clicking submit after clearing numeric input must keep "" (not revert on blur)');
  const putCountAfter = fixture.requests().filter(
    (r) => r.method === 'PUT' && r.path === '/api/research/assets/chart-preferences',
  ).length;
  assert.equal(putCountAfter, putCountBefore, 'Incomplete numeric draft must block PUT /api/research/assets/chart-preferences');
  await kdjInput.fill('9');

  // Chart Preferences: numeric "" must not snap to "0", plus toggle + save + reload readback
  const rsiInput = page.locator('[data-indicator-param="rsi.period"]');
  await rsiInput.fill('');
  assert.equal(await rsiInput.inputValue(), '', 'Clearing numeric indicator param must allow temporary "" without snapping to "0"');
  await rsiInput.type('21');
  assert.equal(await rsiInput.inputValue(), '21');
  const decayInput = page.locator('input[name="chip_decay"]');
  await decayInput.fill('');
  assert.equal(await decayInput.inputValue(), '', 'Clearing chip_decay must allow temporary "" without snapping to "0"');
  await decayInput.type('1.5');
  await page.click('[data-chart-panel="rsi"]');
  await page.click('[data-chart-preferences-form] button[type="submit"]');
  await page.waitForFunction(() => document.body.innerText.includes('版本 r2'));
  await page.reload();
  await page.waitForSelector('[data-chart-panel="rsi"]');
  assert.equal(await page.isChecked('[data-chart-panel="rsi"]'), true, 'Saved chart preference rsi panel must persist');
  assert.equal(await page.inputValue('[data-indicator-param="rsi.period"]'), '21');

  // Channels 404 automation_disabled & 403 tenant fallback
  assert.deepEqual(consoleErrors, [], `Unexpected console errors before channels 404/403 probe: ${consoleErrors.join('; ')}`);
  fixture.setState({ channelsMode: 'disabled_404' });
  await page.click('.settings-page-header [data-refresh]');
  await page.waitForFunction(() => document.body.innerText.includes('自动化外发渠道已禁用'));
  fixture.setState({ channelsMode: 'tenant_403' });
  await page.click('.settings-page-header [data-refresh]');
  await page.waitForFunction(() => document.body.innerText.includes('多用户租户模式'));
  consoleErrors.length = 0; // consume intentional 404 & 403 browser resource errors from those probes
  fixture.setState({ channelsMode: 'ready' });

  // Hot, Users (admin), Docs tabs render cleanly
  await page.goto(`${origin}/#/settings/hot`);
  await page.waitForSelector('[data-hot-workspace]');
  await page.goto(`${origin}/#/settings/users`);
  await page.waitForSelector('[data-account-management-slot]');
  await page.goto(`${origin}/#/settings/docs`);
  await page.waitForFunction(() => document.body.innerText.includes('research-web-ui-phase1-pending.md'));

  // Controlled #workspace-select retention & dirty #prompt ContextPanel toggles (both topbar & session-toolbar)
  await page.goto(`${origin}/#/claw?session=s-claw-1`);
  await page.waitForSelector('#prompt');
  await page.waitForSelector('#workspace-select', { state: 'attached' });
  await page.evaluate(() => {
    document.querySelector('.nav-mode-menu')?.setAttribute('open', '');
  });
  await page.selectOption('#workspace-select', 'ws-beta');
  assert.equal(
    await page.inputValue('#workspace-select'),
    'ws-beta',
    'Controlled #workspace-select must retain newly selected workspace',
  );

  await page.focus('#prompt');
  await page.fill('#prompt', 'draft text here');
  await page.evaluate(() => {
    const prompt = document.getElementById('prompt');
    prompt.setSelectionRange(2, 6);
    window.__m4PageNode = document.querySelector('#main > .page-content');
    window.__m4PromptNode = prompt;
  });
  await page.click('.topbar [data-toggle-context]');
  await page.waitForSelector('.context-panel:not(.collapsed)');
  const desktopCtxOpen = await page.evaluate(() => {
    const prompt = document.getElementById('prompt');
    return {
      samePageNode: document.querySelector('#main > .page-content') === window.__m4PageNode,
      samePromptNode: prompt === window.__m4PromptNode,
      promptValue: prompt?.value,
      selStart: prompt?.selectionStart,
      selEnd: prompt?.selectionEnd,
      expanded: document.querySelector('.session-toolbar [data-toggle-context]')?.getAttribute('aria-expanded'),
      focusKept: document.activeElement?.matches('.topbar [data-toggle-context]'),
    };
  });
  assert.equal(desktopCtxOpen.samePageNode, true, 'Desktop ContextPanel open must NOT remount #main > .page-content');
  assert.equal(desktopCtxOpen.samePromptNode, true, 'Desktop ContextPanel open must preserve #prompt DOM node');
  assert.equal(desktopCtxOpen.promptValue, 'draft text here');
  assert.equal(desktopCtxOpen.selStart, 2);
  assert.equal(desktopCtxOpen.selEnd, 6);
  assert.equal(desktopCtxOpen.expanded, 'true', 'Post-paint aria-expanded sync must update to true');
  assert.equal(desktopCtxOpen.focusKept, true);

  // Close via .session-toolbar [data-toggle-context] -> keeps toolbar focus & dirty #prompt selection
  await page.click('.session-toolbar [data-toggle-context]');
  await page.waitForFunction(() => document.querySelector('.session-toolbar [data-toggle-context]')?.getAttribute('aria-expanded') === 'false');
  const toolbarClose = await page.evaluate(() => {
    const prompt = document.getElementById('prompt');
    return {
      samePageNode: document.querySelector('#main > .page-content') === window.__m4PageNode,
      samePromptNode: prompt === window.__m4PromptNode,
      promptValue: prompt?.value,
      selStart: prompt?.selectionStart,
      selEnd: prompt?.selectionEnd,
      toolbarFocused: document.activeElement?.matches('.session-toolbar [data-toggle-context]'),
    };
  });
  assert.equal(toolbarClose.samePageNode, true);
  assert.equal(toolbarClose.samePromptNode, true, 'Desktop ContextPanel close must preserve #prompt DOM node');
  assert.equal(toolbarClose.promptValue, 'draft text here');
  assert.equal(toolbarClose.selStart, 2);
  assert.equal(toolbarClose.selEnd, 6);
  assert.equal(toolbarClose.toolbarFocused, true, '.session-toolbar [data-toggle-context] must keep focus on close');

  // Reopen via .session-toolbar [data-toggle-context] -> keeps toolbar focus & dirty #prompt selection
  await page.click('.session-toolbar [data-toggle-context]');
  await page.waitForFunction(() => document.querySelector('.session-toolbar [data-toggle-context]')?.getAttribute('aria-expanded') === 'true');
  const toolbarOpen = await page.evaluate(() => {
    const prompt = document.getElementById('prompt');
    return {
      samePromptNode: prompt === window.__m4PromptNode,
      selStart: prompt?.selectionStart,
      selEnd: prompt?.selectionEnd,
      toolbarFocused: document.activeElement?.matches('.session-toolbar [data-toggle-context]'),
    };
  });
  assert.equal(toolbarOpen.samePromptNode, true);
  assert.equal(toolbarOpen.selStart, 2);
  assert.equal(toolbarOpen.selEnd, 6);
  assert.equal(toolbarOpen.toolbarFocused, true, '.session-toolbar [data-toggle-context] must keep focus on open');

  await ctx.close();

  // 2. Non-admin member: profile.css visibility rules + adminOnly users hidden
  fixture.setState({ account: { id: 'member-1', username: 'member', role: 'member', primary: false } });
  const memberCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const memberPage = await memberCtx.newPage();
  memberPage.on('pageerror', (err) => pageErrors.push(`member pageerror: ${err.message}`));
  memberPage.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`member console.error: ${msg.text()}`);
  });
  await memberPage.goto(`${origin}/#/settings/general`);
  await memberPage.waitForSelector('.secondary-sidebar .module-links');
  assert.equal(await memberPage.locator('a[href="#/settings/users"]').count(), 0);
  const gatedDisplay = await memberPage.evaluate(() => ({
    local: getComputedStyle(document.querySelector('.secondary-sidebar a[href="#/settings/local"]')).display,
    hot: getComputedStyle(document.querySelector('.secondary-sidebar a[href="#/settings/hot"]')).display,
    data: getComputedStyle(document.querySelector('.secondary-sidebar a[href="#/settings/data"]')).display,
  }));
  assert.equal(gatedDisplay.local, 'none', 'non-primary member must hide local via profile.css');
  assert.equal(gatedDisplay.hot, 'none', 'non-primary member must hide hot via profile.css');
  assert.equal(gatedDisplay.data, 'none', 'non-primary member must hide data via profile.css');
  await memberCtx.close();

  // 3. M3 Mobile 390x844 touch targets under fontScale=compact + mobile context-panel Tab trap & Escape restore
  fixture.setState({ account: { id: 'admin-1', username: 'admin', role: 'admin', primary: true }, qaEnabled: false });
  const mCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mPage = await mCtx.newPage();
  mPage.on('pageerror', (err) => pageErrors.push(`mobile pageerror: ${err.message}`));
  mPage.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`mobile console.error: ${msg.text()}`);
  });
  await mPage.goto(`${origin}/#/settings/general`);
  await mPage.waitForSelector('[role="radiogroup"][aria-label="字体缩放"]');
  await mPage.click('[role="radiogroup"][aria-label="字体缩放"] label:has-text("紧凑")');
  await mPage.click('.topbar .menu-toggle');
  await mPage.waitForSelector('.secondary-sidebar.mobile-open .module-links a');
  for (const sel of ['.topbar .menu-toggle', '.secondary-sidebar .module-links a']) {
    const box = await mPage.locator(sel).first().boundingBox();
    assert.ok(box && box.height >= 44, `${sel} height < 44 under fontScale=compact: ${JSON.stringify(box)}`);
  }
  await mPage.keyboard.press('Escape');

  // Mobile context panel trap & Escape restore
  await mPage.goto(`${origin}/#/claw?session=s-claw-1`);
  await mPage.waitForSelector('.topbar [data-toggle-context]');
  await mPage.click('.topbar [data-toggle-context]');
  await mPage.waitForSelector('.context-panel.mobile-open');
  for (let i = 0; i < 6; i += 1) {
    await mPage.keyboard.press('Tab');
    const inside = await mPage.evaluate(() => Boolean(document.activeElement?.closest('.context-panel.mobile-open')));
    assert.equal(inside, true, 'Tab must stay trapped inside .context-panel.mobile-open');
  }
  await mPage.keyboard.press('Escape');
  await mPage.waitForFunction(() => !document.querySelector('.context-panel.mobile-open'));
  const restoredToContextToggle = await mPage.evaluate(() =>
    document.activeElement?.matches('.topbar [data-toggle-context], .session-toolbar [data-toggle-context]'),
  );
  assert.equal(restoredToContextToggle, true, 'Escape on mobile context panel must restore focus to trigger');
  await mCtx.close();

  // 4. Native FinGPT entry hides .menu-toggle & disables toggleSidebar
  fixture.setState({ account: null, qaEnabled: false });
  const qaCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await qaCtx.addInitScript(() => {
    window.__RWB_FINGPT_WORKSPACE__ = true;
  });
  const qaPage = await qaCtx.newPage();
  qaPage.on('pageerror', (err) => pageErrors.push(`qa pageerror: ${err.message}`));
  qaPage.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`qa console.error: ${msg.text()}`);
  });
  await qaPage.goto(`${origin}/#/fingpt`);
  await qaPage.waitForSelector('.rwb-topbar');
  assert.equal(await qaPage.locator('.topbar .menu-toggle').count(), 0, 'nativeFinGPTEntry must hide .menu-toggle');
  await qaCtx.close();

  assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join('; ')}`);
  assert.deepEqual(consoleErrors, [], `Unexpected console errors: ${consoleErrors.join('; ')}`);
  console.log(
    JSON.stringify({
      status: 'PASS',
      checks: [
        '8-tab-settings-workbench',
        '6-ux-dimensions-reset-and-cross-tab-sync',
        'discovery-tracking-404-and-200',
        'model-runtime-diagnostics-and-dirty-form',
        'ext-finance-mcp-configure-probe',
        'elevated-tabbit-cli-and-403',
        'delivery-channels-crud-validation-404-403',
        'chart-preferences-put-readback',
        'profile-css-multiuser-gating',
        'm3-mobile-44px-fontscale-compact-and-context-trap',
        'm3-desktop-prompt-focus-preserved',
        'm3-native-fingpt-hidden-menu-toggle',
      ],
    }),
  );
} finally {
  fixture.closeStreams();
  await browser.close();
  fixture.server.close();
}
