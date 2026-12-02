/**
 * Tier 4 E2E Suite: Real-World Analyst Application Scenarios (6 cases).
 * Runnable standalone (`node tests/e2e/research_web_phase1_tier4.mjs`) or via runner.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  MAX_TEXT_DELIVERY_BYTES,
  REPO_ROOT,
  UI_ROOT,
  assertContained,
  attachPageGuards,
  createOutputDir,
  launchBrowser,
  measureElementContrast,
  openGuardedContext,
  printSuiteSummary,
  resolveMergeBase,
  resolvePythonRuntime,
  runSubprocess,
  runTestCase,
  startModeAServer,
  startModeBBackend,
  waitForShellReady,
} from './research_web_phase1_helpers.mjs';

const RETIRED_CLOSED_LOOP = 'closed-loop' + '.js';
const RETIRED_SCRIPT = 'script' + '.js';

export async function runTier4({ mode = 'all', keepArtifacts = false, sharedBrowser = null } = {}) {
  const out = await createOutputDir({ keepArtifacts, label: 'tier4' });
  const browser = sharedBrowser || (await launchBrowser());
  const ownBrowser = !sharedBrowser;
  const modeAServer = startModeAServer();
  const modeAOrigin = await modeAServer.listen();
  let modeB = null;
  if (mode === 'all' || mode === 'live' || mode === 'isolated') {
    modeB = await startModeBBackend({ outputDir: out.dir });
  }
  const results = [];

  try {
    const pyExe = await resolvePythonRuntime();

    // T4-01: First-Run Analyst Onboarding & Visual Customization
    results.push(
      await runTestCase('T4-01', { feature: 'F2/F3/F4/F5', tier: 'T4', name: 'First-Run Analyst Onboarding & Visual Customization' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/settings/general`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.click('.appearance-option:has([data-theme-option][value="dark"])');
          await page.selectOption('select[data-appearance-option="glass"]', 'frosted');
          await page.selectOption('select[data-appearance-option="density"]', 'compact');
          await page.click('label:has(#ux-motion-toggle)');

          for (const hash of ['#/fingpt', '#/assets?asset=600519.SH&asset_type=stock', '#/market']) {
            await page.goto(`${modeAOrigin}/${hash}`, { waitUntil: 'domcontentloaded' });
            await waitForShellReady(page);
            await assertContained(page, `T4-01 ${hash}`);
          }
          await page.reload({ waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          const ds = await page.evaluate(() => ({ ...document.documentElement.dataset }));
          assert.equal(ds.theme, 'dark');
          assert.equal(ds.glass, 'frosted');
          assert.equal(ds.density, 'compact');
          assert.equal(ds.motion, 'reduced');
          guards.assertClean('T4-01');
        } finally {
          await context.close();
        }
      }),
    );

    // T4-02: Full Workbench Connectivity Setup (Real Isolated Mode B Backend)
    results.push(
      await runTestCase('T4-02', { feature: 'F3/F5', tier: 'T4', name: 'Full Workbench Connectivity Setup (Real Isolated Backend)' }, async () => {
        assert.ok(modeB, 'Mode B backend required for T4-02');
        const { context } = await openGuardedContext(browser, modeB.origin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          // Model Profile + runtime diag
          await page.goto(`${modeB.origin}/#/settings/model`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.waitForSelector('.rwb-runtime-diagnostics');
          await page.click('[data-mp-action="add"]');
          await page.click('[data-mp-provider="deepseek-official"]');
          await page.fill('#connection-name', 'Analyst Live Key');
          await page.fill('#api-key', 'sk-analyst-super-secret');
          await page.click('#settings-form button[type="submit"]');
          await page.waitForFunction(() => document.body.innerText.includes('Analyst Live Key'));
          await page.locator('.mp-card', { hasText: 'Analyst Live Key' }).locator('[data-mp-action="activate"]').click();
          await page.waitForSelector('.mp-card.is-active');

          // Data ext_finance_mcp
          await page.goto(`${modeB.origin}/#/settings/data?connection=ext_finance_mcp`, { waitUntil: 'domcontentloaded' });
          await page.fill('[data-connection-config="ext_finance_mcp"] input[name="api_key"]', 'mcp-analyst-secret-123');
          await page.click('[data-connection-config="ext_finance_mcp"] button[type="submit"]');
          await page.waitForFunction(() => !document.body.innerText.includes('mcp-analyst-secret-123'));

          // Local auto-probe + Tabbit CLI
          await page.goto(`${modeB.origin}/#/settings/local`, { waitUntil: 'domcontentloaded' });
          await page.waitForSelector('[data-local-integrations-console]');
          await page.click('#tabbit-settings-form input[name="web_fetch_enabled"]');
          await page.click('#tabbit-settings-form button[type="submit"]');
          await page.waitForFunction(() => document.body.innerText.includes('重启 Runtime'));

          // Delivery channel
          await page.goto(`${modeB.origin}/#/settings/channels`, { waitUntil: 'domcontentloaded' });
          await page.fill('#dc-name', '分析师主飞书群');
          await page.selectOption('#dc-kind', 'webhook');
          await page.fill('#dc-endpoint', 'https://hooks.example.com/analyst');
          await page.fill('#dc-secret', 'analyst-dc-secret');
          await page.click('[data-settings-delivery-channel-form] button[type="submit"]');
          await page.waitForFunction(() => document.querySelector('.rwb-channel-list')?.textContent?.includes('分析师主飞书群'));

          // Reload & verify readback without secret leakage
          await page.reload({ waitUntil: 'domcontentloaded' });
          await page.waitForSelector('.rwb-channel-list');
          const channelsText = await page.locator('.rwb-channel-list').innerText();
          assert.ok(channelsText.includes('分析师主飞书群'));
          assert.equal(await page.evaluate(() => document.body.innerText.includes('analyst-dc-secret')), false);

          await page.goto(`${modeB.origin}/#/settings/data?connection=ext_finance_mcp`, { waitUntil: 'domcontentloaded' });
          assert.equal(await page.evaluate(() => document.body.innerText.includes('mcp-analyst-secret-123')), false);
          assert.equal(await page.inputValue('[data-connection-config="ext_finance_mcp"] input[name="api_key"]'), '');
          guards.assertClean('T4-02');
        } finally {
          await context.close();
        }
      }),
    );

    // T4-03: Mobile Research Triage (390x844)
    results.push(
      await runTestCase('T4-03', { feature: 'F2/F3/F4/F5', tier: 'T4', name: 'Mobile Research Triage (390x844)' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin, { viewport: { width: 390, height: 844 } });
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/market`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.click('.topbar .menu-toggle');
          await page.waitForSelector('#module-secondary-navigation.mobile-open');
          await page.keyboard.press('Escape');
          await page.waitForFunction(() => !document.querySelector('#module-secondary-navigation.mobile-open'));
          await assertContained(page, 'T4-03 mobile market');
          const marketContrast = await measureElementContrast(page, 'body');
          assert.ok(marketContrast && marketContrast.ratio >= 4.5);

          await page.goto(`${modeAOrigin}/#/reports`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await assertContained(page, 'T4-03 mobile reports');

          await page.goto(`${modeAOrigin}/#/settings/general`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          const menuBtnBox = await page.locator('.topbar .menu-toggle').boundingBox();
          assert.ok(menuBtnBox && menuBtnBox.width >= 44 && menuBtnBox.height >= 44);
          await assertContained(page, 'T4-03 mobile settings');
          guards.assertClean('T4-03');
        } finally {
          await context.close();
        }
      }),
    );

    // T4-04: Desktop Wide-Screen Dense Research & Chart Workflow (1920x1080)
    results.push(
      await runTestCase('T4-04', { feature: 'F2/F3/F4/F5', tier: 'T4', name: 'Desktop Wide-Screen Dense Research & Chart Workflow (1920x1080)' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin, { viewport: { width: 1920, height: 1080 } });
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/market`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.click('[data-collapse-sidebar]');
          await page.waitForSelector('#module-secondary-navigation.collapsed', { state: 'attached' });
          await assertContained(page, 'T4-04 market');

          await page.goto(`${modeAOrigin}/#/assets?asset=600519.SH&asset_type=stock`, { waitUntil: 'domcontentloaded' });
          await page.waitForSelector('[data-asset-chart-slot]');
          await assertContained(page, 'T4-04 assets');

          await page.goto(`${modeAOrigin}/#/reports`, { waitUntil: 'domcontentloaded' });
          await assertContained(page, 'T4-04 reports');
          const contrast = await measureElementContrast(page, 'body');
          assert.ok(contrast && contrast.ratio >= 4.5);

          await page.goto(`${modeAOrigin}/#/operations`, { waitUntil: 'domcontentloaded' });
          await page.waitForSelector('.operations-section');
          await assertContained(page, 'T4-04 operations');

          await page.goto(`${modeAOrigin}/#/settings/channels`, { waitUntil: 'domcontentloaded' });
          await page.click('[data-chart-panel="rsi"]');
          await page.click('[data-chart-preferences-form] button[type="submit"]');
          await page.waitForFunction(() => document.body.innerText.includes('版本 r'));

          await page.goto(`${modeAOrigin}/#/market`, { waitUntil: 'domcontentloaded' });
          await page.waitForSelector('#module-secondary-navigation.collapsed', { state: 'attached' });
          guards.assertClean('T4-04');
        } finally {
          await context.close();
        }
      }),
    );

    // T4-05: Multiuser Analyst Session End-to-End
    results.push(
      await runTestCase('T4-05', { feature: 'F3/F4/F5', tier: 'T4', name: 'Multiuser Analyst Session End-to-End' }, async () => {
        modeAServer.setState({
          multiuserGateway: true,
          discoveryMode: 'multiuser',
          account: { id: 'user-2', username: 'bob', display_name: 'Bob', role: 'member', primary: false },
        });
        modeAServer.clearRequests();
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/settings/general`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.waitForSelector('#account-menu-trigger[data-account-trigger]');
          await page.click('#account-menu-trigger');
          await page.waitForSelector('#account-menu:not([hidden])');
          await page.keyboard.press('Escape');

          await page.waitForFunction(() =>
            document.querySelector('.rwb-discovery-diagnostics')?.textContent?.includes('多用户网关模式'),
          );
          assert.equal(await page.locator('a[href="#/settings/users"]').count(), 0);
          assert.equal(
            await page.evaluate(() => getComputedStyle(document.querySelector('.secondary-sidebar a[href="#/settings/data"]')).display),
            'none',
          );
          const apiReqs = modeAServer.requests().filter((r) => r.path.startsWith('/api/research/'));
          assert.ok(apiReqs.length > 0 && apiReqs.every((r) => r.headers['x-rwb-page-user'] === 'user-2'));
          guards.assertClean('T4-05');
        } finally {
          modeAServer.setState({ multiuserGateway: false, discoveryMode: 'standalone', account: null });
          await context.close();
        }
      }),
    );

    // T4-06: Release Readiness, Legacy Sidecar & Governance Audit
    results.push(
      await runTestCase('T4-06', { feature: 'F1/F6/F7', tier: 'T4', name: 'Release Readiness, Legacy Sidecar & Governance Audit' }, async () => {
        // Budgets
        assert.ok(fs.statSync(path.join(UI_ROOT, 'index.html')).size <= MAX_TEXT_DELIVERY_BYTES);
        assert.ok(fs.statSync(path.join(UI_ROOT, 'app.mjs')).size <= MAX_TEXT_DELIVERY_BYTES);
        // Class A absent
        assert.equal(fs.existsSync(path.join(REPO_ROOT, 'app/web/static/js', RETIRED_CLOSED_LOOP)), false);
        assert.equal(fs.existsSync(path.join(REPO_ROOT, 'app/web/static', RETIRED_SCRIPT)), false);
        // Mode B runtime + resident
        if (modeB) {
          const rt = await fetch(`${modeB.origin}/api/research/runtime`);
          assert.equal(rt.status, 200);
          assert.equal((await rt.json()).connected, true);
          const res = await fetch(`${modeB.origin}/api/research/resident`);
          assert.equal(res.status, 200);
        }
        // Legacy sidecar /health + shell_assets_diagnostic
        const pyCheck = await runSubprocess(pyExe, [
          '-c',
          `from pathlib import Path
from fastapi.testclient import TestClient
from app.api.main import app
from app.research_web.shell_assets import shell_assets_diagnostic
assert shell_assets_diagnostic(Path('app/research_web'))['assets_ready'] is True
c = TestClient(app)
assert c.get('/health').status_code == 200
print('ok')`,
        ]);
        assert.equal(pyCheck.code, 0, pyCheck.stderr);
        // Token, doc sync, governance
        const baseSha = await resolveMergeBase();
        assert.equal((await runSubprocess('node', ['scripts/check_ui_tokens.mjs'])).code, 0);
        assert.equal((await runSubprocess(pyExe, ['scripts/check_doc_sync.py', '--project', '.', '--base', baseSha])).code, 0);
        assert.equal((await runSubprocess('node', ['scripts/check_documentation_governance.mjs', '--project', '.'])).code, 0);
      }),
    );
  } finally {
    if (modeB) await modeB.stop();
    await modeAServer.close();
    if (ownBrowser) await browser.close();
    await out.cleanup();
  }

  return results;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const results = await runTier4();
  printSuiteSummary('tier4', results);
}
