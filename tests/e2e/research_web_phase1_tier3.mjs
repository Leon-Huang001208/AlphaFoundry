/**
 * Tier 3 E2E Suite: Cross-Feature Pairwise Combinatorial Matrix (8 cases).
 * Runnable standalone (`node tests/e2e/research_web_phase1_tier3.mjs`) or via runner.
 */

import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  attachPageGuards,
  assertContained,
  createOutputDir,
  launchBrowser,
  measureElementContrast,
  openGuardedContext,
  printSuiteSummary,
  resolveMergeBase,
  resolvePythonRuntime,
  runSubprocess,
  runTestCase,
  shouldRunTestCase,
  startModeAServer,
  startModeBBackend,
  waitForShellReady,
} from './research_web_phase1_helpers.mjs';

export async function runTier3({ mode = 'all', keepArtifacts = false, sharedBrowser = null } = {}) {
  const out = await createOutputDir({ keepArtifacts, label: 'tier3' });
  const browser = sharedBrowser || (await launchBrowser());
  const ownBrowser = !sharedBrowser;
  const modeAServer = startModeAServer();
  const modeAOrigin = await modeAServer.listen();
  let modeB = null;
  if (mode === 'all' || mode === 'live') {
    modeB = await startModeBBackend({ outputDir: out.dir });
  }
  const results = [];
  const runCase = (id, meta, fn) =>
    shouldRunTestCase(id, mode) ? runTestCase(id, meta, fn) : Promise.resolve(null);

  try {
    const pyExe = await resolvePythonRuntime();

    // T3-01: Theme x Glass Intensity x Density x Viewport
    results.push(
      await runCase('T3-01', { feature: 'F2/F3/F4', tier: 'T3', name: 'Theme x Glass Intensity x Density x Viewport Matrix' }, async () => {
        const matrix = [
          { theme: 'light', glass: 'frosted', density: 'comfortable', viewport: { width: 1440, height: 900 } },
          { theme: 'dark', glass: 'clear', density: 'compact', viewport: { width: 390, height: 844 } },
          { theme: 'light', glass: 'solid', density: 'compact', viewport: { width: 390, height: 844 } },
          { theme: 'dark', glass: 'solid', density: 'comfortable', viewport: { width: 1440, height: 900 } },
        ];
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          for (const combo of matrix) {
            await page.setViewportSize(combo.viewport);
            await page.goto(`${modeAOrigin}/#/settings/general`, { waitUntil: 'domcontentloaded' });
            await waitForShellReady(page);
            await page.evaluate((c) => {
              window.__RWB_APPEARANCE__.controller.setPreference(c.theme);
              window.__RWB_APPEARANCE__.appearance.set('glass', c.glass);
              window.__RWB_APPEARANCE__.appearance.set('density', c.density);
            }, combo);
            const bf = await page.locator('.rwb-card').first().evaluate((el) => getComputedStyle(el).backdropFilter);
            if (combo.glass === 'solid') assert.equal(bf, 'none');
            else assert.match(bf, /blur\(/);
            await assertContained(page, `T3-01 ${combo.theme}/${combo.glass}/${combo.density}/${combo.viewport.width}`);
            const bodyContrast = await measureElementContrast(page, 'body');
            assert.ok(bodyContrast && bodyContrast.ratio >= 4.5, `Contrast failure in ${JSON.stringify(combo)}: ${bodyContrast?.ratio}`);
          }
          guards.assertClean('T3-01');
        } finally {
          await context.close();
        }
      }),
    );

    // T3-02: Primary Nav Collapse x Secondary Sidebar Persistence x Deep-Link Route Switching
    results.push(
      await runCase('T3-02', { feature: 'F4', tier: 'T3', name: 'Secondary Sidebar Per-Module Persistence Across Deep-Link Switching' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/market`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.click('[data-collapse-sidebar]');
          await page.waitForSelector('#module-secondary-navigation.collapsed[inert][aria-hidden="true"]', { state: 'attached' });

          await page.goto(`${modeAOrigin}/#/settings/data`, { waitUntil: 'domcontentloaded' });
          await page.waitForSelector('#module-secondary-navigation:not(.collapsed)');
          await page.goto(`${modeAOrigin}/#/claw`, { waitUntil: 'domcontentloaded' });
          await page.waitForSelector('#module-secondary-navigation:not(.collapsed)');

          await page.goto(`${modeAOrigin}/#/market`, { waitUntil: 'domcontentloaded' });
          await page.reload({ waitUntil: 'domcontentloaded' });
          await page.waitForSelector('#module-secondary-navigation.collapsed[inert][aria-hidden="true"]', { state: 'attached' });
          await page.click('.topbar .sidebar-reopen[data-toggle-sidebar]');
          await page.waitForSelector('#module-secondary-navigation:not(.collapsed)');
          guards.assertClean('T3-02');
        } finally {
          await context.close();
        }
      }),
    );

    // T3-03: Settings Persistence (General + Model + Data) x Legacy Business Route Navigation
    results.push(
      await runCase('T3-03', { feature: 'F2/F4/F5', tier: 'T3', name: 'Settings Persistence x Legacy Business Route Traversal' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/settings/general`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.click('.appearance-option:has([data-theme-option][value="dark"])');
          await page.selectOption('select[data-appearance-option="glass"]', 'clear');
          await page.selectOption('select[data-appearance-option="density"]', 'compact');

          await page.goto(`${modeAOrigin}/#/settings/model`, { waitUntil: 'domcontentloaded' });
          await page.click('[data-mp-action="add"]');
          await page.click('[data-mp-provider="deepseek-official"]');
          await page.fill('#connection-name', 'T3 Pairwise Profile');
          await page.fill('#api-key', 'sk-t3-pairwise');
          await page.click('#settings-form button[type="submit"]');
          await page.waitForFunction(() => document.body.innerText.includes('T3 Pairwise Profile'));

          await page.goto(`${modeAOrigin}/#/settings/data?connection=ext_finance_mcp`, { waitUntil: 'domcontentloaded' });
          await page.fill('[data-connection-config="ext_finance_mcp"] input[name="api_key"]', 't3-mcp-key');
          await page.click('[data-connection-config="ext_finance_mcp"] button[type="submit"]');
          await page.waitForFunction(() => !document.body.innerText.includes('t3-mcp-key'));

          for (const hash of ['#/fingpt', '#/market', '#/assets?asset=600519.SH&asset_type=stock', '#/reports']) {
            await page.goto(`${modeAOrigin}/${hash}`, { waitUntil: 'domcontentloaded' });
            await waitForShellReady(page);
            assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
          }
          await page.reload({ waitUntil: 'domcontentloaded' });
          assert.equal(await page.locator('html').getAttribute('data-glass'), 'clear');
          assert.equal(await page.locator('html').getAttribute('data-density'), 'compact');
          guards.assertClean('T3-03');
        } finally {
          await context.close();
        }
      }),
    );

    // T3-04: Motion Preference x Mobile Drawer (390x844) x Keyboard Focus Trap
    results.push(
      await runCase('T3-04', { feature: 'F2/F3/F4', tier: 'T3', name: 'Motion Preference x Mobile Drawer x Keyboard Focus Trap' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin, {
          viewport: { width: 390, height: 844 },
          reducedMotion: 'reduce',
        });
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/settings/general`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.click('label:has(#ux-motion-toggle)');
          assert.equal(await page.locator('html').getAttribute('data-motion'), 'reduced');

          await page.click('.topbar .menu-toggle');
          await page.waitForSelector('#module-secondary-navigation.mobile-open');
          const dur = await page.locator('#module-secondary-navigation').evaluate((el) => getComputedStyle(el).transitionDuration);
          assert.equal(dur, '0s');
          await page.keyboard.press('Tab');
          await page.keyboard.press('Escape');
          await page.waitForFunction(() => !document.querySelector('#module-secondary-navigation.mobile-open'));
          guards.assertClean('T3-04');
        } finally {
          await context.close();
        }
      }),
    );

    // T3-05: Execution Engine (dsh vs alphadesk) x Primary Nav x Legacy Mount Slots
    results.push(
      await runCase('T3-05', { feature: 'F4', tier: 'T3', name: 'Execution Engine (dsh vs alphadesk) x Nav x Legacy Mounts' }, async () => {
        // DSH mode
        modeAServer.setState({ qaEnabled: false });
        const dshCtx = await openGuardedContext(browser, modeAOrigin);
        const dshPage = await dshCtx.context.newPage();
        const dshGuards = attachPageGuards(dshPage);
        try {
          await dshPage.goto(`${modeAOrigin}/#/fingpt`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(dshPage);
          await dshPage.waitForSelector('nav[aria-label="产品主导航"] a[href="#/fingpt"][aria-current="page"]');
          await dshPage.waitForSelector('#prompt');
          dshGuards.assertClean('T3-05-dsh');
        } finally {
          await dshCtx.context.close();
        }

        // Alphadesk QA mode
        modeAServer.setState({ qaEnabled: true });
        const qaCtx = await openGuardedContext(browser, modeAOrigin);
        const qaPage = await qaCtx.context.newPage();
        const qaGuards = attachPageGuards(qaPage);
        try {
          await qaPage.goto(`${modeAOrigin}/#/qa`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(qaPage);
          await qaPage.waitForSelector('nav[aria-label="产品主导航"] a[href="#/qa"][aria-current="page"]');
          await qaPage.waitForSelector('nav[aria-label="产品主导航"] a[href="#/specialist"]');
          await qaPage.waitForSelector('[data-qa-app]');
          qaGuards.assertClean('T3-05-qa');
        } finally {
          modeAServer.setState({ qaEnabled: false });
          await qaCtx.context.close();
        }
      }),
    );

    // T3-06: Standalone vs Multiuser Gateway Mode x Settings Model & Account Menu
    results.push(
      await runCase('T3-06', { feature: 'F4/F5', tier: 'T3', name: 'Standalone vs Multiuser Gateway x Model Settings & Account Menu' }, async () => {
        // Standalone has #/settings/general footer link, no #account-menu-trigger
        const soloCtx = await openGuardedContext(browser, modeAOrigin);
        const soloPage = await soloCtx.context.newPage();
        const soloGuards = attachPageGuards(soloPage);
        try {
          await soloPage.goto(`${modeAOrigin}/#/settings/model`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(soloPage);
          await soloPage.waitForSelector('.primary-rail a[href="#/settings/general"]');
          assert.equal(await soloPage.locator('#account-menu-trigger').count(), 0);
          await soloPage.click('[data-mp-action="add"]');
          await soloPage.waitForSelector('[data-mp-provider="openai-compatible"]');
          const soloCompat = await soloPage.evaluate(() => {
            const btn = document.querySelector('[data-mp-provider="openai-compatible"]');
            return btn ? { display: getComputedStyle(btn).display, disabled: btn.disabled } : null;
          });
          assert.ok(soloCompat && soloCompat.display !== 'none', 'Standalone mode must keep openai-compatible visible');
          assert.equal(soloCompat.disabled, false, 'Standalone mode must keep openai-compatible enabled');
          soloGuards.assertClean('T3-06-solo');
        } finally {
          await soloCtx.context.close();
        }

        // Multiuser gateway non-primary member
        modeAServer.setState({
          multiuserGateway: true,
          account: { id: 'user-2', username: 'bob', role: 'member', primary: false },
        });
        modeAServer.clearRequests();
        const muCtx = await openGuardedContext(browser, modeAOrigin);
        const muPage = await muCtx.context.newPage();
        const muGuards = attachPageGuards(muPage);
        try {
          await muPage.goto(`${modeAOrigin}/#/settings/model`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(muPage);
          await muPage.click('#account-menu-trigger');
          await muPage.waitForSelector('#account-menu:not([hidden])');
          await muPage.keyboard.press('Escape');
          assert.equal(await muPage.locator('a[href="#/settings/users"]').count(), 0);
          await muPage.click('[data-mp-action="add"]');
          await muPage.waitForSelector('[data-mp-provider="deepseek-official"]');
          const muCompat = await muPage.evaluate(() => {
            const btn = document.querySelector('[data-mp-provider="openai-compatible"]');
            return btn ? { display: getComputedStyle(btn).display, disabled: btn.disabled, ariaHidden: btn.getAttribute('aria-hidden') } : null;
          });
          assert.ok(muCompat);
          assert.equal(muCompat.display, 'none', 'Multiuser mode must hide openai-compatible');
          assert.equal(muCompat.disabled, true, 'Multiuser mode must disable openai-compatible');
          assert.equal(muCompat.ariaHidden, 'true');
          await muPage.fill('[data-mp-search]', 'openai');
          await muPage.press('[data-mp-search]', 'Enter');
          assert.equal(await muPage.locator('#settings-form').count(), 0);
          await muPage.fill('[data-mp-search]', '');
          await muPage.click('[data-mp-provider="deepseek-official"]');
          await muPage.waitForSelector('#settings-form #connection-name');
          await muPage.waitForSelector('#settings-form input#provider[value="deepseek-official"]', { state: 'attached' });
          const apiReqs = modeAServer.requests().filter((r) => r.path.startsWith('/api/research/'));
          assert.ok(apiReqs.length > 0 && apiReqs.every((r) => r.headers['x-rwb-page-user'] === 'user-2'));
          muGuards.assertClean('T3-06-mu');
        } finally {
          modeAServer.setState({ multiuserGateway: false, account: null });
          await muCtx.context.close();
        }
      }),
    );

    // T3-07: Real FastAPI Backend (Mode B) x Settings Read/Write Roundtrip
    results.push(
      await runCase('T3-07', { feature: 'F1/F5', tier: 'T3', name: 'Real FastAPI Backend (Mode B) x Full Settings Roundtrip' }, async () => {
        assert.ok(modeB, 'Mode B backend is required for T3-07');
        const { context } = await openGuardedContext(browser, modeB.origin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          // 1. Model profile create & activate
          await page.goto(`${modeB.origin}/#/settings/model`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.click('[data-mp-action="add"]');
          await page.click('[data-mp-provider="deepseek-official"]');
          await page.fill('#connection-name', 'ModeB Roundtrip');
          await page.fill('#api-key', 'sk-modeb-roundtrip');
          await page.click('#settings-form button[type="submit"]');
          await page.waitForFunction(() => document.body.innerText.includes('ModeB Roundtrip'));
          await page.locator('.mp-card', { hasText: 'ModeB Roundtrip' }).locator('[data-mp-action="activate"]').click();
          await page.waitForSelector('.mp-card.is-active');

          // 2. ext_finance_mcp API key save
          await page.goto(`${modeB.origin}/#/settings/data?connection=ext_finance_mcp`, { waitUntil: 'domcontentloaded' });
          await page.fill('[data-connection-config="ext_finance_mcp"] input[name="api_key"]', 'modeb-mcp-secret');
          await page.click('[data-connection-config="ext_finance_mcp"] button[type="submit"]');
          await page.waitForFunction(() => !document.body.innerText.includes('modeb-mcp-secret'));

          // 3. Tabbit PUT
          await page.goto(`${modeB.origin}/#/settings/local`, { waitUntil: 'domcontentloaded' });
          await page.waitForSelector('#tabbit-settings-form');
          await page.click('#tabbit-settings-form input[name="web_fetch_enabled"]');
          await page.click('#tabbit-settings-form button[type="submit"]');
          await page.waitForFunction(() => document.body.innerText.includes('重启 Runtime'));

          // 4. Delivery Channel + Chart Prefs
          await page.goto(`${modeB.origin}/#/settings/channels`, { waitUntil: 'domcontentloaded' });
          await page.fill('#dc-name', 'ModeB 飞书');
          await page.selectOption('#dc-kind', 'webhook');
          await page.fill('#dc-endpoint', 'https://hooks.example.com/modeb');
          await page.fill('#dc-secret', 'modeb-wh-secret');
          await page.click('[data-settings-delivery-channel-form] button[type="submit"]');
          await page.waitForFunction(() => document.querySelector('.rwb-channel-list')?.textContent?.includes('ModeB 飞书'));

          await page.click('[data-chart-panel="rsi"]');
          await page.click('[data-chart-preferences-form] button[type="submit"]');
          await page.waitForFunction(() => /版本 r[1-9]/.test(document.body.innerText));

          // Reload and verify backend readback
          await page.reload({ waitUntil: 'domcontentloaded' });
          await page.waitForSelector('[data-chart-panel="rsi"]');
          assert.equal(await page.isChecked('[data-chart-panel="rsi"]'), true);
          assert.ok((await page.locator('.rwb-channel-list').innerText()).includes('ModeB 飞书'));

          await page.goto(`${modeB.origin}/#/settings/model`, { waitUntil: 'domcontentloaded' });
          assert.ok((await page.locator('.mp-card.is-active').innerText()).includes('ModeB Roundtrip'));
          guards.assertClean('T3-07');
        } finally {
          await context.close();
        }
      }),
    );

    // T3-08: Clean Build Artifacts x Strict CSP x Static/Token/Doc Gates
    results.push(
      await runCase('T3-08', { feature: 'F1/F2/F7', tier: 'T3', name: 'Clean Build Artifacts x Strict CSP x Static/Token/Doc Gates' }, async () => {
        const targetOrigin = modeB ? modeB.origin : modeAOrigin;
        const { context, externalAttempts } = await openGuardedContext(browser, targetOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${targetOrigin}/#/settings/general`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          assert.deepEqual(externalAttempts, []);
          guards.assertClean('T3-08-browser');
        } finally {
          await context.close();
        }

        const tok = await runSubprocess('node', ['scripts/check_ui_tokens.mjs']);
        assert.equal(tok.code, 0, tok.stderr);
        const st = await runSubprocess(pyExe, ['-m', 'pytest', '-q', 'tests/research_web/test_static_delivery.py']);
        assert.equal(st.code, 0, st.stderr);
        const baseSha = await resolveMergeBase();
        const doc = await runSubprocess(pyExe, ['scripts/check_doc_sync.py', '--project', '.', '--base', baseSha]);
        assert.equal(doc.code, 0, doc.stderr);
      }),
    );
  } finally {
    if (modeB) await modeB.stop();
    await modeAServer.close();
    if (ownBrowser) await browser.close();
    await out.cleanup();
  }

  return results.filter(Boolean);
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const results = await runTier3();
  printSuiteSummary('tier3', results);
}
