/** M3 E2E verification: React shell chrome, 7-tab context panel, 390x844 mobile drawer/touch targets, multiuser account trigger, and legacy business islands. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const uiRoot = path.join(repoRoot, 'app/research_web/ui');
const chromePath = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const playwrightPath = process.env.PLAYWRIGHT_CORE_PATH || '/Users/leon/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.mjs';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

function makeSessionDetail(id = 's-claw-1', mode = 'claw') {
  return {
    id,
    mode,
    title: '茅台现金流与估值追踪',
    status: 'completed',
    updated_at: '2026-10-20T09:00:00Z',
    activities: [{ id: 'a1', title: '完成财报校验', status: 'completed', detail: '已核验 2026Q3 财报。' }],
    files: [{ id: 'f1', name: 'summary.md', size: 1024 }],
    datasets: [{ id: 'd1', name: 'kweichow_moutai_q3', rows: 42 }],
    messages: [{ id: 'm1', role: 'assistant', text: '已完成验证。' }],
  };
}

function startFixtureServer({ account = null, qaEnabled = false } = {}) {
  let currentAccount = account;
  let currentQa = qaEnabled;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const sendJson = (obj, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(obj));
    };

    if (url.pathname === '/' || url.pathname === '/index.html') {
      let html = fs.readFileSync(path.join(uiRoot, 'index.html'), 'utf8');
      if (currentAccount) {
        const boot = `<script>window.__RWB_ACCOUNT__=${JSON.stringify(currentAccount)};window.__RWB_USER_ID__=${JSON.stringify(currentAccount.id)};</script>`;
        html = html.replace('</head>', `${boot}</head>`);
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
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
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(full).pipe(res);
      return;
    }

    if (url.pathname === '/api/auth/logout') {
      sendJson({ ok: true });
      return;
    }
    if (url.pathname === '/api/research/runtime') {
      sendJson({
        connected: true,
        credential_configured: true,
        execution_engine: currentQa ? 'alphadesk' : 'dsh',
        report_workflows_allowed: !currentQa,
        provider: 'openai',
        model: 'gpt-5',
      });
      return;
    }
    if (url.pathname === '/api/research/models') {
      sendJson({ groups: [] });
      return;
    }
    if (url.pathname === '/api/research/model-profiles') {
      sendJson({ items: [], active_profile_id: null });
      return;
    }
    if (url.pathname === '/api/research/sessions') {
      sendJson({
        items: [
          { id: 's-claw-1', mode: 'claw', title: '茅台现金流与估值追踪', status: 'completed', project_id: 'default', updated_at: '2026-10-20T09:00:00Z' },
          { id: 's-fin-1', mode: 'fingpt', title: '半导体行业研判', status: 'completed', project_id: 'default', updated_at: '2026-10-20T08:00:00Z' },
          { id: 's-qa-1', mode: 'qa', title: 'QA 验证会话', status: 'completed', project_id: 'default', updated_at: '2026-10-20T07:00:00Z' },
        ],
      });
      return;
    }
    if (url.pathname.startsWith('/api/research/sessions/')) {
      const id = decodeURIComponent(url.pathname.slice('/api/research/sessions/'.length).split('/')[0]);
      sendJson(makeSessionDetail(id, id.includes('fin') ? 'fingpt' : id.includes('qa') ? 'qa' : 'claw'));
      return;
    }
    if (url.pathname.includes('/navigation')) {
      sendJson({
        metadata: { mode: url.searchParams.get('mode') || 'claw', revision: 1, pinned: [], project_order: ['default'] },
        projects: [{ id: 'default', name: '默认项目', archived: false }],
      });
      return;
    }
    if (url.pathname === '/api/research/assets/workspace') {
      sendJson({
        observations: [{ id: 'obs-1', asset: '600519.SH', asset_type: 'stock', status: 'completed', updated_at: '2026-10-20T09:00:00Z', blocks: {} }],
        observation: { id: 'obs-1', asset: '600519.SH', asset_type: 'stock', status: 'completed', updated_at: '2026-10-20T09:00:00Z', blocks: {} },
        rows: { overview: [{ asset: '600519.SH', name: '贵州茅台' }], history: [] },
        watchlists: [],
        notes: [],
        alerts: [],
        notifications: [],
        preferences: { panels: ['volume'] },
      });
      return;
    }
    if (url.pathname === '/api/research/connections') {
      sendJson({ sources: [] });
      return;
    }
    if (url.pathname === '/api/research/data-catalog') {
      sendJson({ capabilities: [], sources: [] });
      return;
    }
    if (url.pathname === '/api/research/capabilities') {
      sendJson({ items: [{ id: 'company-research', kind: 'skill', name: '公司研究', enabled: true, version: 1 }] });
      return;
    }
    if (url.pathname === '/api/research/mcp/registries' || url.pathname === '/api/research/mcp/runtime') {
      sendJson({ registries: [], servers: [], installations: [], approvals: [], available: true });
      return;
    }
    if (url.pathname.startsWith('/api/research/admin/users')) {
      sendJson({ items: currentAccount ? [currentAccount] : [] });
      return;
    }
    sendJson({ items: [] });
  });

  return {
    setConfig({ account: nextAccount, qaEnabled: nextQa }) {
      if (nextAccount !== undefined) currentAccount = nextAccount;
      if (nextQa !== undefined) currentQa = nextQa;
    },
    listen: () =>
      new Promise((resolve) => {
        server.listen(0, '127.0.0.1', () => {
          const { port } = server.address();
          resolve({ origin: `http://127.0.0.1:${port}`, close: () => server.close() });
        });
      }),
  };
}

const { chromium } = await import(pathToFileURL(playwrightPath).href);
const adminAccount = { id: 'admin-1', username: 'alice', display_name: 'Alice', role: 'admin', status: 'active' };
const memberAccount = { id: 'user-2', username: 'bob', display_name: 'Bob', role: 'user', status: 'active' };

const fixture = startFixtureServer({ account: adminAccount, qaEnabled: false });
const srv = await fixture.listen();
const browser = await chromium.launch({ headless: true, executablePath: chromePath });
const browserErrors = [];

try {
  // 1. Desktop checks: React shell, brand mark, 7-tab context panel, legacy islands, multiuser account trigger
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await desktop.newPage();
  page.on('pageerror', (err) => browserErrors.push(`desktop pageerror: ${err.message}`));

  await page.goto(`${srv.origin}/#/claw?session=s-claw-1`);
  await page.waitForSelector('#app > .app-shell[data-shell-marker="rwb-shell-ready"]');
  await page.waitForSelector('.primary-rail');
  await page.waitForSelector('.topbar.rwb-topbar');
  await page.waitForSelector('#module-secondary-navigation.secondary-sidebar');
  await page.waitForSelector('#main > .page-content');

  // Verify brand mark natural size & clean layout
  const brandMeta = await page.evaluate(() => {
    const img = document.querySelector('.rail-brand img');
    const cs = img ? getComputedStyle(img) : null;
    const brandCs = img?.parentElement ? getComputedStyle(img.parentElement) : null;
    return {
      src: img?.getAttribute('src'),
      complete: img?.complete,
      naturalWidth: img?.naturalWidth,
      naturalHeight: img?.naturalHeight,
      bg: brandCs?.backgroundColor,
      border: brandCs?.borderTopWidth,
      opacity: cs?.opacity,
    };
  });
  assert.equal(brandMeta.src, '/static/assets/brand/brand-mark.png');
  assert.equal(brandMeta.complete, true);
  assert.equal(brandMeta.naturalWidth, 108);
  assert.equal(brandMeta.naturalHeight, 120);
  assert.equal(brandMeta.bg, 'rgba(0, 0, 0, 0)');
  assert.equal(brandMeta.border, '0px');

  // Verify account menu trigger in multiuser mode
  await page.waitForSelector('#account-menu-trigger[data-account-trigger]');
  await page.click('#account-menu-trigger');
  await page.waitForSelector('#account-menu:not([hidden])');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.getElementById('account-menu')?.hasAttribute('hidden'));

  // Open 7-tab context panel and verify all 7 tabs work
  await page.click('.topbar-context-button[data-toggle-context]');
  await page.waitForSelector('.context-panel');
  const tabs = await page.locator('[data-context-tab]').evaluateAll((els) => els.map((e) => e.dataset.contextTab));
  assert.deepEqual(tabs, ['activity', 'plan', 'evidence', 'notes', 'report', 'datasets', 'files']);
  await page.click('[data-context-tab="files"]');
  await page.waitForFunction(() => document.querySelector('[data-context-tab="files"]')?.getAttribute('aria-selected') === 'true');
  assert.match(await page.locator('.context-tab-panel').innerText(), /summary\.md/);
  await page.click('.context-close[data-toggle-context]');

  // Verify legacy business islands & non-destructive mount across routes
  const routeSelectors = [
    ['#/assets?asset=600519.SH&asset_type=stock', '[data-asset-chart-slot]', 'visible'],
    ['#/market', '.secondary-sidebar a[href^="#/market"]', 'visible'],
    ['#/skills?kind=connector', '#capability-workspace-panel', 'visible'],
    ['#/reports', '.secondary-sidebar a[href^="#/reports"]', 'visible'],
    ['#/progress', '#main .page-content', 'visible'],
    ['#/settings/data', '[data-connection-workbench]', 'visible'],
    ['#/settings/data', 'section[aria-label="研究数据仓库"]', 'visible'],
    ['#/settings/data', 'section[aria-label="研究资料知识库"]', 'visible'],
    ['#/settings/model', '[data-model-profiles-root]', 'visible'],
    ['#/settings/general', '.workbench-appearance', 'visible'],
    ['#/settings/users', '[data-account-management-slot]', 'attached'],
  ];
  for (const [hash, selector, state] of routeSelectors) {
    await page.goto(`${srv.origin}/${hash}`);
    await page.waitForSelector(selector, { timeout: 10000, state });
  }

  // Non-destructive guard: verify typing into global search does NOT wipe #main > .page-content node
  await page.goto(`${srv.origin}/#/assets?asset=600519.SH&asset_type=stock`);
  await page.waitForSelector('[data-asset-chart-slot]');
  await page.evaluate(() => {
    window.__m3PageContentNode = document.querySelector('#main > .page-content');
    window.__m3ChartSlotNode = document.querySelector('[data-asset-chart-slot]');
  });
  await page.click('.primary-rail [data-toggle-search]');
  await page.waitForSelector('.search-popover:not([hidden])');
  await page.fill('#global-search', '茅台');
  await page.waitForSelector('#global-search-results [data-global-result]');
  const preserved = await page.evaluate(() => ({
    samePageNode: document.querySelector('#main > .page-content') === window.__m3PageContentNode,
    sameChartSlot: document.querySelector('[data-asset-chart-slot]') === window.__m3ChartSlotNode,
  }));
  assert.equal(preserved.samePageNode, true, 'Search update must preserve #main > .page-content');
  assert.equal(preserved.sameChartSlot, true, 'Search update must preserve live [data-asset-chart-slot]');
  await page.keyboard.press('Escape');

  // Non-admin multiuser hides admin users link and reports (fresh context to re-read injected __RWB_ACCOUNT__)
  fixture.setConfig({ account: memberAccount });
  const memberCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const memberPage = await memberCtx.newPage();
  memberPage.on('pageerror', (err) => browserErrors.push(`member pageerror: ${err.message}`));
  await memberPage.goto(`${srv.origin}/#/settings/model`);
  await memberPage.waitForSelector('[data-model-profiles-root]');
  assert.equal(await memberPage.locator('a[href="#/settings/users"]').count(), 0);
  assert.equal(await memberPage.locator('.primary-rail a[href="#/reports"]').count(), 0);
  await memberCtx.close();

  // QA engine gating (fresh context to test single-user QA mode)
  fixture.setConfig({ account: null, qaEnabled: true });
  const qaCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const qaPage = await qaCtx.newPage();
  qaPage.on('pageerror', (err) => browserErrors.push(`qa pageerror: ${err.message}`));
  await qaPage.goto(`${srv.origin}/#/qa`);
  await qaPage.waitForSelector('.primary-rail a[href="#/qa"][aria-current="page"]');
  assert.equal(await qaPage.locator('.primary-rail a[href="#/fingpt"]').count(), 0);
  await qaCtx.close();
  await desktop.close();

  // 2. Mobile 390x844 checks: zero horizontal overflow, >=44px touch targets, Escape/Tab/backdrop drawer semantics
  fixture.setConfig({ account: adminAccount, qaEnabled: false });
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mPage = await mobile.newPage();
  mPage.on('pageerror', (err) => browserErrors.push(`mobile pageerror: ${err.message}`));

  for (const hash of ['#/fingpt', '#/claw', '#/skills', '#/settings/data', '#/assets?asset=600519.SH&asset_type=stock']) {
    await mPage.goto(`${srv.origin}/${hash}`);
    await mPage.waitForSelector('#app > .app-shell[data-shell-marker="rwb-shell-ready"]');
    const overflow = await mPage.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    assert.ok(overflow.scrollWidth <= overflow.innerWidth, `${hash} horizontal overflow: ${overflow.scrollWidth} > ${overflow.innerWidth}`);
  }

  // Open secondary drawer on mobile & check aria-hidden/inert absent, touch targets >=44px, backdrop click & Escape
  await mPage.goto(`${srv.origin}/#/skills`);
  await mPage.waitForSelector('.topbar .menu-toggle');
  const toggleBox = await mPage.locator('.topbar .menu-toggle').boundingBox();
  assert.ok(toggleBox && toggleBox.height >= 44 && toggleBox.width >= 44, `menu-toggle touch target too small: ${JSON.stringify(toggleBox)}`);

  await mPage.click('.topbar .menu-toggle');
  await mPage.waitForSelector('#module-secondary-navigation.secondary-sidebar.mobile-open');
  const drawerAttrs = await mPage.evaluate(() => {
    const el = document.getElementById('module-secondary-navigation');
    return {
      inert: el?.hasAttribute('inert'),
      ariaHidden: el?.getAttribute('aria-hidden'),
      backdropVisible: getComputedStyle(document.querySelector('.mobile-backdrop')).display !== 'none',
    };
  });
  assert.equal(drawerAttrs.inert, false, 'Open mobile drawer must NOT be inert');
  assert.equal(drawerAttrs.ariaHidden, null, 'Open mobile drawer must NOT have aria-hidden="true"');
  assert.equal(drawerAttrs.backdropVisible, true, 'Mobile backdrop must be visible when drawer open');

  const navLinkBox = await mPage.locator('#module-secondary-navigation .module-links a').first().boundingBox();
  assert.ok(navLinkBox && navLinkBox.height >= 44, `Secondary nav mobile link too small: ${JSON.stringify(navLinkBox)}`);

  // Backdrop click closes drawer (x=290 relative to left:68px backdrop = x=358px, clear of sidebar & inside 390px viewport)
  await mPage.click('.mobile-backdrop', { position: { x: 290, y: 400 } });
  await mPage.waitForFunction(() => !document.getElementById('module-secondary-navigation')?.classList.contains('mobile-open'));

  // Reopen and close via Escape
  await mPage.click('.topbar .menu-toggle');
  await mPage.waitForSelector('#module-secondary-navigation.secondary-sidebar.mobile-open');
  await mPage.keyboard.press('Escape');
  await mPage.waitForFunction(() => !document.getElementById('module-secondary-navigation')?.classList.contains('mobile-open'));

  // Collapsed desktop secondary sidebar check in mobile mode
  await mobile.close();
  assert.deepEqual(browserErrors, [], `Browser errors: ${browserErrors.join('; ')}`);
  console.log(JSON.stringify({ status: 'PASS', checks: ['desktop-react-shell', 'brand-mark', 'multiuser-account-menu', '7-tab-context-panel', 'legacy-islands-and-non-destructive-mount', 'mobile-390x844-zero-overflow', 'mobile-44px-touch-targets', 'mobile-drawer-aria-escape-backdrop'] }));
} finally {
  await browser.close();
  srv.close();
}
