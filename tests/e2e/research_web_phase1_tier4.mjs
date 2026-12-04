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
  shouldRunTestCase,
  startModeAServer,
  startModeBBackend,
  waitForShellReady,
} from './research_web_phase1_helpers.mjs';

export async function runTier4({ mode = 'all', keepArtifacts = false, sharedBrowser = null } = {}) {
  const out = await createOutputDir({ keepArtifacts, label: 'tier4' });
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

    // T4-01: First-Run Analyst Onboarding & Visual Customization
    results.push(
      await runCase('T4-01', { feature: 'F2/F3/F4/F5', tier: 'T4', name: 'First-Run Analyst Onboarding & Visual Customization' }, async () => {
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
      await runCase('T4-02', { feature: 'F3/F5', tier: 'T4', name: 'Full Workbench Connectivity Setup (Real Isolated Backend)' }, async () => {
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

          // Data ext_finance_mcp + auto-probe consent + probe + warehouse save on Mode B
          const missingHeaderRes = await fetch(
            `${modeB.origin}/api/research/integrations/data:ext_finance_mcp/auto-probe-consent`,
            {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json', Origin: modeB.origin },
              body: JSON.stringify({ consent: true }),
            },
          );
          assert.equal(missingHeaderRes.status, 403, `Expected 403 without X-Research-User-Action, got ${missingHeaderRes.status}`);

          const evilOriginRes = await fetch(
            `${modeB.origin}/api/research/integrations/data:ext_finance_mcp/auto-probe-consent`,
            {
              method: 'PUT',
              headers: {
                'Content-Type': 'application/json',
                Origin: 'https://evil.example',
                'X-Research-User-Action': '?1',
              },
              body: JSON.stringify({ consent: true }),
            },
          );
          assert.equal(evilOriginRes.status, 403, `Expected 403 for mismatched Origin, got ${evilOriginRes.status}`);

          const excelDisableRes = await fetch(
            `${modeB.origin}/api/research/integrations/local:excel_app/auto-probe-consent`,
            {
              method: 'PUT',
              headers: {
                'Content-Type': 'application/json',
                Origin: modeB.origin,
                'X-Research-User-Action': '?1',
              },
              body: JSON.stringify({ consent: false }),
            },
          );
          assert.equal(excelDisableRes.status, 200, `Expected 200 disabling local:excel_app consent, got ${excelDisableRes.status}`);

          await page.goto(`${modeB.origin}/#/settings/data?connection=ext_finance_mcp`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.fill('[data-connection-config="ext_finance_mcp"] input[name="api_key"]', 'mcp-analyst-secret-123');
          await page.click('[data-connection-config="ext_finance_mcp"] button[type="submit"]');
          await page.waitForFunction(
            () =>
              document.body.innerText.includes('配置已保存') &&
              !document.body.innerText.includes('mcp-analyst-secret-123'),
          );

          page.once('dialog', (d) => d.accept());
          await page.click('[data-integration-consent="ext_finance_mcp"]');
          await page.waitForSelector('[data-integration-consent="ext_finance_mcp"][data-consent-enabled="true"]');
          await page.reload({ waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.waitForSelector('[data-integration-consent="ext_finance_mcp"][data-consent-enabled="true"]');

          await page.click('[data-connection-probe="ext_finance_mcp"]');
          await page.waitForFunction(() => /检测(通过|完成)/.test(document.body.innerText));

          await page.fill('[data-warehouse-profile] input[name="database"]', 'rwb_market_modeb');
          await page.click('[data-warehouse-profile] button[type="submit"]');
          await page.waitForSelector('[data-warehouse-initialize]');
          await page.reload({ waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.waitForFunction(
            () => document.querySelector('[data-warehouse-profile] input[name="database"]')?.value === 'rwb_market_modeb',
          );
          assert.equal(
            await page.inputValue('[data-warehouse-profile] input[name="database"]'),
            'rwb_market_modeb',
          );

          // Local auto-probe + Tabbit CLI
          await page.goto(`${modeB.origin}/#/settings/local`, { waitUntil: 'domcontentloaded' });
          await page.waitForSelector('[data-local-integrations-console]');
          await page.click('#tabbit-settings-form input[name="web_fetch_enabled"]');
          await page.click('#tabbit-settings-form button[type="submit"]');
          await page.waitForFunction(() => document.body.innerText.includes('重启 Runtime'));

          // Operations summary on Mode B
          await page.goto(`${modeB.origin}/#/operations`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.waitForSelector(
            '[data-rwb-react-operations="true"] .rwb-ops-metrics-grid, [data-rwb-react-operations="true"] .rwb-state[data-variant="empty"]',
          );
          const opsModeBText = await page.locator('#main').innerText();
          assert.ok(opsModeBText.trim().length > 0, 'Mode B #/operations must render non-empty metrics');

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
      await runCase('T4-03', { feature: 'F2/F3/F4/F5', tier: 'T4', name: 'Mobile Research Triage (390x844)' }, async () => {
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
      await runCase('T4-04', { feature: 'F2/F3/F4/F5', tier: 'T4', name: 'Desktop Wide-Screen Dense Research & Chart Workflow (1920x1080)' }, async () => {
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
          await page.waitForSelector('[data-rwb-react-operations="true"] .rwb-ops-metrics-grid');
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
      await runCase('T4-05', { feature: 'F3/F4/F5', tier: 'T4', name: 'Multiuser Analyst Session End-to-End' }, async () => {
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
          await page.goto(`${modeAOrigin}/#/settings/model`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.click('[data-mp-action="add"]');
          await page.waitForSelector('[data-mp-provider="deepseek-official"]');
          const modelState = await page.evaluate(() => {
            const compat = document.querySelector('[data-mp-provider="openai-compatible"]');
            const official = document.querySelector('[data-mp-provider="deepseek-official"]');
            return {
              compatDisplay: compat ? getComputedStyle(compat).display : null,
              compatDisabled: compat ? compat.disabled : null,
              compatAriaHidden: compat?.getAttribute('aria-hidden') ?? null,
              officialDisabled: official ? official.disabled : null,
            };
          });
          assert.equal(modelState.compatDisplay, 'none');
          assert.equal(modelState.compatDisabled, true);
          assert.equal(modelState.compatAriaHidden, 'true');
          assert.equal(modelState.officialDisabled, false);
          await page.fill('[data-mp-search]', 'openai');
          await page.press('[data-mp-search]', 'Enter');
          assert.equal(await page.locator('#settings-form').count(), 0);
          const apiReqs = modeAServer.requests().filter((r) => r.path.startsWith('/api/research/'));
          assert.ok(apiReqs.length > 0 && apiReqs.every((r) => r.headers['x-rwb-page-user'] === 'user-2'));
          guards.assertClean('T4-05');
        } finally {
          modeAServer.setState({ multiuserGateway: false, discoveryMode: 'standalone', account: null });
          await context.close();
        }
      }),
    );

    // T4-06: Release Readiness, Retired Entry Check & Governance Audit
    results.push(
      await runCase('T4-06', { feature: 'F1/F6/F7', tier: 'T4', name: 'Release Readiness, Retired Entry Check & Governance Audit' }, async () => {
        // Budgets
        assert.ok(fs.statSync(path.join(UI_ROOT, 'index.html')).size <= MAX_TEXT_DELIVERY_BYTES);
        assert.ok(fs.statSync(path.join(UI_ROOT, 'app.mjs')).size <= MAX_TEXT_DELIVERY_BYTES);
        // Retired legacy UI & desktop directories absent
        for (const absentDir of [
          path.join(REPO_ROOT, 'app', 'web'),
          path.join(REPO_ROOT, 'src' + '-tauri'),
          path.join(REPO_ROOT, 'desktop'),
          path.join(REPO_ROOT, 'scripts', 'desktop'),
        ]) {
          assert.equal(fs.existsSync(absentDir), false, `Retired directory still exists: ${absentDir}`);
        }
        // Mode B runtime + resident
        if (modeB) {
          const rt = await fetch(`${modeB.origin}/api/research/runtime`);
          assert.equal(rt.status, 200);
          assert.equal((await rt.json()).connected, true);
          const res = await fetch(`${modeB.origin}/api/research/resident`);
          assert.equal(res.status, 200);
        }
        // Backend API /health & /_version active while legacy / & /static retired + shell_assets_diagnostic
        const pyCheck = await runSubprocess(pyExe, [
          '-c',
          `from pathlib import Path
from fastapi.testclient import TestClient
from app.api.main import app
from app.research_web.shell_assets import shell_assets_diagnostic
assert shell_assets_diagnostic(Path('app/research_web'))['assets_ready'] is True
c = TestClient(app)
assert c.get('/health').status_code == 200
assert c.get('/_version').status_code == 200
assert c.get('/').status_code == 404
assert c.get('/static/js/app.js').status_code == 404
print('ok')`,
        ]);
        assert.equal(pyCheck.code, 0, pyCheck.stderr);
        const doctorRoot = fs.realpathSync(out.dir);
        fs.chmodSync(doctorRoot, 0o700);
        const doctorHome = path.join(doctorRoot, 'doctor-home');
        const doctorData = path.join(doctorRoot, 'doctor-data');
        fs.mkdirSync(doctorHome, { recursive: true, mode: 0o700 });
        fs.mkdirSync(doctorData, { recursive: true, mode: 0o700 });
        fs.chmodSync(doctorHome, 0o700);
        fs.chmodSync(doctorData, 0o700);
        const isolatedEnv = {
          ...process.env,
          HOME: process.env.RESEARCH_WEB_DATA_DIR ? process.env.HOME : doctorHome,
          XDG_DATA_HOME: process.env.XDG_DATA_HOME || path.join(doctorHome, '.local', 'share'),
          RESEARCH_WEB_DATA_DIR: process.env.RESEARCH_WEB_DATA_DIR || doctorData,
          RESEARCH_DATA_HOME: process.env.RESEARCH_DATA_HOME || doctorData,
        };
        const cliDoctor = await runSubprocess(pyExe, ['-m', 'app.cli.main', 'web', 'doctor', '--json'], {
          env: isolatedEnv,
        });
        assert.equal(cliDoctor.code, 0, `${cliDoctor.stdout}\n${cliDoctor.stderr}`);
        const doctorJson = JSON.parse(cliDoctor.stdout);
        assert.equal(doctorJson.schema_version, 2);
        assert.equal(doctorJson.shell_frontend?.assets_ready, true);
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

  return results.filter(Boolean);
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const results = await runTier4();
  printSuiteSummary('tier4', results);
}
