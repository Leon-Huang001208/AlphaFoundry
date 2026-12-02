/**
 * Tier 5 E2E Suite: Adversarial Hardening Regression Checks (10 cases, T5-01..T5-10).
 * Runnable standalone (`node tests/e2e/research_web_phase1_tier5.mjs`) or via runner (`--tier 5`).
 */

import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  attachPageGuards,
  createOutputDir,
  launchBrowser,
  openGuardedContext,
  printSuiteSummary,
  resolvePythonRuntime,
  runSubprocess,
  runTestCase,
  startModeAServer,
  waitForShellReady,
} from './research_web_phase1_helpers.mjs';
import { evaluateReadOnlyDataToolExecute } from './research_web_module_navigation.mjs';

export async function runTier5({ keepArtifacts = false, sharedBrowser = null } = {}) {
  const out = await createOutputDir({ keepArtifacts, label: 'tier5' });
  const browser = sharedBrowser || (await launchBrowser());
  const ownBrowser = !sharedBrowser;
  const modeAServer = startModeAServer();
  const modeAOrigin = await modeAServer.listen();
  const results = [];
  const runCase = (id, meta, fn) => runTestCase(id, meta, fn);

  try {
    const pyExe = await resolvePythonRuntime();

    // T5-01 (T5-GAP-01): Discovery Drawer .inert lifecycle across close button, Escape, backdrop, and route exit
    results.push(
      await runCase(
        'T5-01',
        { feature: 'F3/F4', tier: 'T5', name: 'Discovery Drawer .inert Reset Across Close, Escape, Backdrop & Navigation' },
        async () => {
          const { context } = await openGuardedContext(browser, modeAOrigin);
          const page = await context.newPage();
          const guards = attachPageGuards(page);
          try {
            const discoveryFeed = {
              feed_id: 'feed-t5-1',
              horizon: 'medium',
              cutoff: '2026-12-01T08:00:00+08:00',
              source_label: 'Golddata / Vibe-Research',
              themes: [
                {
                  id: 'theme-t5-1',
                  name: '算力资本开支跟踪',
                  title: '算力资本开支跟踪',
                  source_kind: 'event',
                  category: '算力',
                  publisher: 'Fixture Wire',
                  published_at: '2026-12-01T07:30:00+08:00',
                  actionable: true,
                  materials: [
                    {
                      id: 'mat-t5-1',
                      title: '算力资料包',
                      kind: '事件资料包',
                      publisher: 'Fixture Wire',
                      published_at: '2026-12-01T07:30:00+08:00',
                    },
                  ],
                },
              ],
            };
            await page.route('**/api/research/discovery/feed*', async (route) => {
              await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify(discoveryFeed),
              });
            });
            await page.route('**/api/research/discovery/selection*', async (route) => {
              await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                  ...discoveryFeed,
                  feed_id: 'sel-t5-1',
                }),
              });
            });

            await page.goto(`${modeAOrigin}/#/intel/discovery`, { waitUntil: 'domcontentloaded' });
            await waitForShellReady(page);
            await page.waitForSelector('.discovery-page [data-discovery-action="research"]:not([disabled])');

            const readInertState = () =>
              page.evaluate(() => ({
                navInert: Boolean(document.querySelector('.navigation-column')?.inert),
                topbarInert: Boolean(document.querySelector('.topbar')?.inert),
                headerInert: Boolean(document.querySelector('.discovery-page > .intel-page-header')?.inert),
                drawerOpen: Boolean(document.querySelector('.discovery-page .d-drawer')),
              }));

            assert.deepEqual(await readInertState(), {
              navInert: false,
              topbarInert: false,
              headerInert: false,
              drawerOpen: false,
            });

            // 1. Open -> close via button
            await page.click('[data-discovery-action="research"]');
            await page.waitForSelector('.discovery-page .d-drawer');
            assert.deepEqual(await readInertState(), {
              navInert: true,
              topbarInert: true,
              headerInert: true,
              drawerOpen: true,
            });
            await page.click('.discovery-page [data-discovery-action="close"]');
            await page.waitForFunction(() => !document.querySelector('.discovery-page .d-drawer'));
            assert.deepEqual(await readInertState(), {
              navInert: false,
              topbarInert: false,
              headerInert: false,
              drawerOpen: false,
            });

            // 2. Open -> close via Escape
            await page.click('[data-discovery-action="research"]');
            await page.waitForSelector('.discovery-page .d-drawer');
            assert.equal((await readInertState()).navInert, true);
            await page.keyboard.press('Escape');
            await page.waitForFunction(() => !document.querySelector('.discovery-page .d-drawer'));
            assert.deepEqual(await readInertState(), {
              navInert: false,
              topbarInert: false,
              headerInert: false,
              drawerOpen: false,
            });

            // 3. Open -> close via backdrop click
            await page.click('[data-discovery-action="research"]');
            await page.waitForSelector('.discovery-page .d-drawer-backdrop');
            assert.equal((await readInertState()).topbarInert, true);
            await page.locator('.discovery-page .d-drawer-backdrop').click({ position: { x: 10, y: 10 } });
            await page.waitForFunction(() => !document.querySelector('.discovery-page .d-drawer'));
            assert.deepEqual(await readInertState(), {
              navInert: false,
              topbarInert: false,
              headerInert: false,
              drawerOpen: false,
            });

            // 4. Open -> navigate away via hashchange (deactivate)
            await page.click('[data-discovery-action="research"]');
            await page.waitForSelector('.discovery-page .d-drawer');
            assert.equal((await readInertState()).navInert, true);
            await page.evaluate(() => {
              window.location.hash = '#/settings/general';
            });
            await page.waitForSelector('.rwb-settings-stack');
            assert.equal((await readInertState()).navInert, false);
            assert.equal((await readInertState()).topbarInert, false);

            // 5. Return to discovery, open & close, then verify topbar & navigation-column actually respond to real clicks
            await page.goto(`${modeAOrigin}/#/intel/discovery`, { waitUntil: 'domcontentloaded' });
            await page.waitForSelector('.discovery-page [data-discovery-action="research"]:not([disabled])');
            await page.click('[data-discovery-action="research"]');
            await page.waitForSelector('.discovery-page .d-drawer');
            await page.click('.discovery-page [data-discovery-action="close"]');
            await page.waitForFunction(() => !document.querySelector('.discovery-page .d-drawer'));

            await page.click('.primary-rail [data-toggle-search]');
            await page.waitForSelector('.topbar #global-search');
            await page.fill('.topbar #global-search', 'deepseek');
            assert.equal(await page.inputValue('.topbar #global-search'), 'deepseek');
            await page.keyboard.press('Escape');
            await page.click('.primary-rail a[href="#/market"]');
            await page.waitForFunction(() => window.location.hash === '#/market');
            guards.assertClean('T5-01');
          } finally {
            await context.close();
          }
        },
      ),
    );

    // T5-02 (T5-GAP-02): Multiuser openai-compatible synthetic click, same-tick Enter race, category badge, & existing profile edit
    results.push(
      await runCase(
        'T5-02',
        { feature: 'F4/F5', tier: 'T5', name: 'Multiuser Model Picker Blocks Synthetic Click, Enter Race & Stale Custom Badge' },
        async () => {
          modeAServer.setState({
            multiuserGateway: true,
            account: { id: 'user-2', username: 'bob', role: 'member', primary: false },
          });
          const muCtx = await openGuardedContext(browser, modeAOrigin);
          const muPage = await muCtx.context.newPage();
          const muGuards = attachPageGuards(muPage);
          try {
            // Seed a pre-existing openai-compatible profile to verify editing remains functional
            await muPage.route('**/api/research/model-profiles', async (route) => {
              if (route.request().method() === 'GET') {
                await route.fulfill({
                  status: 200,
                  contentType: 'application/json',
                  body: JSON.stringify({
                    items: [
                      {
                        id: 'compat-existing-1',
                        name: 'Legacy Compatible',
                        provider: 'openai-compatible',
                        model: 'local-model',
                        base_url: 'http://127.0.0.1:11434/v1',
                        credential_mode: 'none',
                        credential_required: false,
                        credential_configured: false,
                        active: false,
                      },
                    ],
                  }),
                });
                return;
              }
              await route.continue();
            });

            await muPage.goto(`${modeAOrigin}/#/settings/model`, { waitUntil: 'domcontentloaded' });
            await waitForShellReady(muPage);
            await muPage.waitForSelector('[data-mp-action="edit"][data-profile="compat-existing-1"]');

            // Pre-existing openai-compatible profile can still be opened for edit
            await muPage.click('[data-mp-action="edit"][data-profile="compat-existing-1"]');
            await muPage.waitForSelector('#settings-form input#provider[value="openai-compatible"]', { state: 'attached' });
            await muPage.click('[data-mp-action="back"]');
            await muPage.waitForSelector('[data-mp-action="add"]');

            // Open picker and check category counts + synthetic bypass + same-tick Enter race
            await muPage.click('[data-mp-action="add"]');
            await muPage.waitForSelector('[data-mp-provider="deepseek-official"]');

            const pickerMeta = await muPage.evaluate(() => ({
              allText: document.querySelector('[data-mp-category="all"]')?.textContent?.trim() || '',
              officialText: document.querySelector('[data-mp-category="official"]')?.textContent?.trim() || '',
              customCount: document.querySelectorAll('[data-mp-category="custom"]').length,
              compatDisabled: Boolean(document.querySelector('[data-mp-provider="openai-compatible"]')?.disabled),
              compatAriaHidden: document.querySelector('[data-mp-provider="openai-compatible"]')?.getAttribute('aria-hidden'),
            }));
            assert.equal(pickerMeta.allText, '全部1');
            assert.equal(pickerMeta.officialText, '模型厂商1');
            assert.equal(pickerMeta.customCount, 0, 'Multiuser must not show 自定义连接1 when 0 custom providers are allowed');
            assert.equal(pickerMeta.compatDisabled, true);
            assert.equal(pickerMeta.compatAriaHidden, 'true');

            // 1. Synthetic MouseEvent('click') bypass probe
            const afterSyntheticClick = await muPage.evaluate(() => {
              const btn = document.querySelector('[data-mp-provider="openai-compatible"]');
              btn?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
              return document.querySelectorAll('#settings-form').length;
            });
            assert.equal(afterSyntheticClick, 0, 'Synthetic click on disabled openai-compatible must not open #settings-form');

            // 2. Same-tick synchronous input='openai' + keydown Enter race probe (before MutationObserver runs)
            const afterSyncRace = await muPage.evaluate(() => {
              const input = document.querySelector('[data-mp-search]');
              input.value = 'openai';
              input.dispatchEvent(new Event('input', { bubbles: true }));
              input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
              return {
                formCount: document.querySelectorAll('#settings-form').length,
                choicesText: document.querySelector('[data-mp-choices]')?.textContent || '',
              };
            });
            assert.equal(afterSyncRace.formCount, 0, 'Same-tick input=openai + Enter race must not open #settings-form');
            assert.ok(afterSyncRace.choicesText.includes('没有匹配的服务商'));

            muGuards.assertClean('T5-02-multiuser');
          } finally {
            modeAServer.setState({ multiuserGateway: false, account: null });
            await muCtx.context.close();
          }

          // Standalone mode keeps 全部2 / 自定义连接1 and openai-compatible enabled
          const soloCtx = await openGuardedContext(browser, modeAOrigin);
          const soloPage = await soloCtx.context.newPage();
          const soloGuards = attachPageGuards(soloPage);
          try {
            await soloPage.goto(`${modeAOrigin}/#/settings/model`, { waitUntil: 'domcontentloaded' });
            await waitForShellReady(soloPage);
            await soloPage.click('[data-mp-action="add"]');
            await soloPage.waitForSelector('[data-mp-provider="openai-compatible"]');
            const soloMeta = await soloPage.evaluate(() => ({
              allText: document.querySelector('[data-mp-category="all"]')?.textContent?.trim() || '',
              customText: document.querySelector('[data-mp-category="custom"]')?.textContent?.trim() || '',
              compatDisabled: Boolean(document.querySelector('[data-mp-provider="openai-compatible"]')?.disabled),
            }));
            assert.equal(soloMeta.allText, '全部2');
            assert.equal(soloMeta.customText, '自定义连接1');
            assert.equal(soloMeta.compatDisabled, false);
            soloGuards.assertClean('T5-02-solo');
          } finally {
            await soloCtx.context.close();
          }
        },
      ),
    );

    // T5-03 (T5-GAP-03): TabbitCliCard HTTP 500 error surface, no fabricated enabled badges, & refresh recovery
    results.push(
      await runCase(
        'T5-03',
        { feature: 'F3/F5', tier: 'T5', name: 'TabbitCliCard Surfaces 500 Error Without Fake Enabled State & Recovers on Refresh' },
        async () => {
          const { context } = await openGuardedContext(browser, modeAOrigin);
          const page = await context.newPage();
          const guards = attachPageGuards(page, {
            allowHttpError: (status, url) => status === 500 && url.includes('/api/research/runtime/tabbit'),
          });
          let failTabbit = true;
          try {
            await page.route('**/api/research/runtime/tabbit', async (route) => {
              if (failTabbit) {
                await route.fulfill({
                  status: 500,
                  contentType: 'application/json',
                  body: JSON.stringify({ error: { code: 'tabbit_probe_failed', message: 'tabbit_probe_backend_500' } }),
                });
                return;
              }
              await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                  status: 'ready',
                  plugin_version: '0.3.4',
                  browser_version: '1.13.23',
                  online_instances: 1,
                  selected_instance: 'inst-t5',
                  instances: [{ id: 'inst-t5', name: 'Primary Tabbit', online: true }],
                  browser_enabled: true,
                  web_fetch_enabled: false,
                  saved_config: { browser_enabled: true, web_fetch_enabled: false, instance_id: 'inst-t5' },
                  applied_config: { browser_enabled: true, web_fetch_enabled: false, instance_id: 'inst-t5' },
                  restart_required: false,
                }),
              });
            });

            await page.goto(`${modeAOrigin}/#/settings/local`, { waitUntil: 'domcontentloaded' });
            await waitForShellReady(page);
            await page.waitForSelector('.tabbit-settings .rwb-status[data-tone="danger"]');

            const errorView = await page.evaluate(() => ({
              bannerText: document.querySelector('.tabbit-settings .rwb-status[data-tone="danger"]')?.textContent || '',
              cardText: document.querySelector('.tabbit-settings')?.textContent || '',
              formCount: document.querySelectorAll('#tabbit-settings-form').length,
              hasRefreshBtn: Boolean(document.querySelector('.tabbit-settings [data-tabbit-refresh]')),
            }));
            assert.ok(errorView.bannerText.includes('tabbit_probe_backend_500'), `Expected 500 error message in danger banner, got: ${errorView.bannerText}`);
            assert.equal(errorView.cardText.includes('dsh-tabbit 0.3.4'), false, 'Must not fabricate dsh-tabbit 0.3.4 on 500');
            assert.equal(errorView.cardText.includes('已保存 · 浏览器自动化：开启'), false, 'Must not fabricate saved enabled badge on 500');
            assert.equal(errorView.cardText.includes('Runtime 已应用 · 浏览器：开启'), false, 'Must not fabricate runtime enabled badge on 500');
            assert.equal(errorView.formCount, 0, 'Must not render falsely checked #tabbit-settings-form on 500');
            assert.equal(errorView.hasRefreshBtn, true, 'Must keep 刷新诊断 available on 500');

            // Consume expected browser 500 resource console.error from the intentional failure
            assert.deepEqual(guards.pageErrors, []);
            assert.ok(
              guards.consoleErrors.every((msg) => msg.includes('500')),
              `Unexpected non-500 console error: ${guards.consoleErrors.join('; ')}`,
            );
            guards.reset();

            // Flip mock to 200 and click 刷新诊断
            failTabbit = false;
            await page.click('.tabbit-settings [data-tabbit-refresh]');
            await page.waitForSelector('#tabbit-settings-form');
            const recovered = await page.evaluate(() => ({
              dangerCount: document.querySelectorAll('.tabbit-settings .rwb-status[data-tone="danger"]').length,
              cardText: document.querySelector('.tabbit-settings')?.textContent || '',
              browserChecked: Boolean(document.querySelector('#tabbit-settings-form input[name="browser_enabled"]')?.checked),
            }));
            assert.equal(recovered.dangerCount, 0);
            assert.ok(recovered.cardText.includes('dsh-tabbit 0.3.4'));
            assert.ok(recovered.cardText.includes('已就绪'));
            assert.equal(recovered.browserChecked, true);
            guards.assertClean('T5-03-recovered');
          } finally {
            await context.close();
          }
        },
      ),
    );

    // T5-04 (T5-GAP-04): Strict DataHub Execute Stub rejects malformed JSON (400) & write/refresh variants (405)
    results.push(
      await runCase(
        'T5-04',
        { feature: 'F4', tier: 'T5', name: 'Strict DataHub Execute Stub Rejects Malformed JSON (400) & Session/Refresh Flags (405)' },
        async () => {
          const writes = [];
          const errors = [];
          const stubServer = http.createServer(async (req, res) => {
            let raw = '';
            for await (const chunk of req) raw += chunk;
            const outcome = evaluateReadOnlyDataToolExecute(raw);
            if (outcome.error) errors.push(outcome.error);
            if (outcome.write) writes.push(req.url);
            res.writeHead(outcome.status, { 'content-type': 'application/json' });
            res.end(JSON.stringify(outcome.body));
          });
          await new Promise((resolve) => stubServer.listen(0, '127.0.0.1', resolve));
          const stubOrigin = `http://127.0.0.1:${stubServer.address().port}`;
          try {
            const post = async (body) => {
              const resp = await fetch(`${stubOrigin}/api/research/data/tools/mock/execute`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body,
              });
              return { status: resp.status, json: await resp.json() };
            };

            assert.equal((await post('')).status, 400);
            assert.equal((await post('{not-json')).status, 400);
            assert.equal((await post('[]')).status, 400);
            assert.equal((await post('null')).status, 400);
            assert.equal((await post('{"session_id":"s1"}')).status, 405);
            assert.equal((await post('{"refresh":true}')).status, 405);
            assert.equal((await post('{"refresh":"true"}')).status, 405);
            assert.equal((await post('{"refresh":"1"}')).status, 405);
            assert.equal((await post('{"arguments":{"refresh":"true"}}')).status, 405);
            assert.equal((await post('{"arguments":{"refresh":"1"}}')).status, 405);

            const ok = await post('{"arguments":{"symbol":"600519.SH"},"refresh":false}');
            assert.equal(ok.status, 200);
            assert.equal(ok.json.data_success, true);

            assert.equal(errors.length, 4);
            assert.equal(writes.length, 6);
          } finally {
            await new Promise((resolve) => stubServer.close(resolve));
          }
        },
      ),
    );

    // T5-05 (T5-GAP-05): watchlist_import_host.py sys.path portability without PYTHONPATH
    results.push(
      await runCase(
        'T5-05',
        { feature: 'F1/F4', tier: 'T5', name: 'watchlist_import_host.py Imports Cleanly Without PYTHONPATH' },
        async () => {
          const cleanEnv = { ...process.env };
          delete cleanEnv.PYTHONPATH;
          const res = await runSubprocess(pyExe, ['tests/e2e/watchlist_import_host.py', '--help'], {
            env: cleanEnv,
            timeout: 30000,
          });
          assert.equal(res.code, 0, `watchlist_import_host.py --help failed without PYTHONPATH:\n${res.stderr}`);
          assert.match(res.stdout, /usage: watchlist_import_host\.py/);
        },
      ),
    );

    // T5-06 (R2-GAP-01): .nav-project-dialog resets .mobile-backdrop.inert and .app-shell.inert on close
    results.push(
      await runCase(
        'T5-06',
        { feature: 'F3/F4', tier: 'T5', name: '.nav-project-dialog Resets .mobile-backdrop.inert on Escape & Close Button (390x844)' },
        async () => {
          const { context } = await openGuardedContext(browser, modeAOrigin, {
            viewport: { width: 390, height: 844 },
          });
          const page = await context.newPage();
          const guards = attachPageGuards(page);
          try {
            await page.goto(`${modeAOrigin}/#/claw`, { waitUntil: 'domcontentloaded' });
            await waitForShellReady(page);
            await page.waitForSelector('.topbar [data-toggle-sidebar]:not(.sidebar-reopen)');

            const readMobileState = () =>
              page.evaluate(() => ({
                backdropExists: Boolean(document.querySelector('.mobile-backdrop')),
                backdropInert: Boolean(document.querySelector('.mobile-backdrop')?.inert),
                shellInert: Boolean(document.querySelector('.app-shell')?.inert),
                navOpen: Boolean(document.querySelector('.app-shell')?.classList.contains('navigation-open')),
                dialogOpen: Boolean(document.querySelector('.nav-project-dialog')),
              }));

            // 1. Open mobile drawer -> open project dialog -> close via Escape -> click .mobile-backdrop
            await page.click('.topbar [data-toggle-sidebar]:not(.sidebar-reopen)');
            await page.waitForSelector('.app-shell.navigation-open .mobile-backdrop, .mobile-backdrop');
            await page.waitForSelector('[data-nav-project-create]');
            assert.deepEqual(await readMobileState(), {
              backdropExists: true,
              backdropInert: false,
              shellInert: false,
              navOpen: true,
              dialogOpen: false,
            });

            await page.click('[data-nav-project-create]');
            await page.waitForSelector('.nav-project-dialog');
            assert.deepEqual(await readMobileState(), {
              backdropExists: true,
              backdropInert: true,
              shellInert: true,
              navOpen: true,
              dialogOpen: true,
            });

            await page.keyboard.press('Escape');
            await page.waitForFunction(() => !document.querySelector('.nav-project-dialog'));
            assert.deepEqual(await readMobileState(), {
              backdropExists: true,
              backdropInert: false,
              shellInert: false,
              navOpen: true,
              dialogOpen: false,
            });

            const clickExposedBackdrop = async () => {
              const clickPos = await page.evaluate(() => {
                const drawer = document.querySelector('.secondary-sidebar.mobile-open')?.getBoundingClientRect();
                const backdrop = document.querySelector('.mobile-backdrop')?.getBoundingClientRect();
                if (!backdrop) return null;
                const leftEdge = drawer ? Math.min(backdrop.width - 4, Math.max(0, drawer.right + 12)) : backdrop.width - 16;
                return {
                  x: Math.floor((leftEdge + backdrop.width) / 2),
                  y: Math.floor(backdrop.height / 2),
                };
              });
              assert.ok(clickPos && clickPos.x > 0, 'Expected exposed .mobile-backdrop area on right side of mobile drawer');
              await page.click('.mobile-backdrop', { position: clickPos, timeout: 3000 });
            };

            await clickExposedBackdrop();
            await page.waitForFunction(() => !document.querySelector('.app-shell.navigation-open'));
            assert.deepEqual(await readMobileState(), {
              backdropExists: false,
              backdropInert: false,
              shellInert: false,
              navOpen: false,
              dialogOpen: false,
            });

            // 2. Re-open mobile drawer -> open project dialog -> close via close button -> click .mobile-backdrop
            await page.click('.topbar [data-toggle-sidebar]:not(.sidebar-reopen)');
            await page.waitForSelector('.mobile-backdrop');
            await page.click('[data-nav-project-create]');
            await page.waitForSelector('.nav-project-dialog header [data-nav-editor-close]');
            await page.click('.nav-project-dialog header [data-nav-editor-close]');
            await page.waitForFunction(() => !document.querySelector('.nav-project-dialog'));
            assert.deepEqual(await readMobileState(), {
              backdropExists: true,
              backdropInert: false,
              shellInert: false,
              navOpen: true,
              dialogOpen: false,
            });

            await clickExposedBackdrop();
            await page.waitForFunction(() => !document.querySelector('.app-shell.navigation-open'));
            guards.assertClean('T5-06');
          } finally {
            await context.close();
          }
        },
      ),
    );

    // T5-07 (R2-GAP-02): ModelSettingsTab surfaces explicit error & recovers on /api/research/runtime 500 (initial & refresh)
    results.push(
      await runCase(
        'T5-07',
        { feature: 'F3/F5', tier: 'T5', name: 'ModelSettingsTab Renders Error + Retry on Runtime 500 (Initial & Refresh) & Recovers on 200' },
        async () => {
          const { context } = await openGuardedContext(browser, modeAOrigin);
          const page = await context.newPage();
          const guards = attachPageGuards(page, {
            allowHttpError: (status, url) => status === 500 && url.includes('/api/research/runtime'),
          });
          let runtimeMode = 'initial_500';
          try {
            await page.route('**/api/research/runtime', async (route) => {
              if (runtimeMode === 'initial_500' || runtimeMode === 'refresh_500') {
                const msg = runtimeMode === 'initial_500' ? 'runtime_probe_backend_500' : 'runtime_refresh_backend_500';
                await route.fulfill({
                  status: 500,
                  contentType: 'application/json',
                  body: JSON.stringify({ error: { code: 'runtime_probe_failed', message: msg } }),
                });
                return;
              }
              await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                  connected: true,
                  version: '0.9.88-t5',
                  execution_engine: 'dsh',
                  execution_mode: 'local',
                  owned_runtime: true,
                  provider: 'deepseek-official',
                  model: 'deepseek-chat',
                  credential_configured: true,
                  credential_storage: 'system_keychain',
                  configuration_saved: true,
                  runtime_applied: true,
                }),
              });
            });

            // (a) Initial GET /api/research/runtime returns 500
            await page.goto(`${modeAOrigin}/#/settings/model`, { waitUntil: 'domcontentloaded' });
            await waitForShellReady(page);
            await page.waitForSelector('.rwb-runtime-diagnostics .rwb-status[data-tone="danger"]');

            const initial500 = await page.evaluate(() => ({
              loadingCount: document.querySelectorAll('.rwb-runtime-diagnostics .rwb-state[data-variant="loading"], .rwb-runtime-diagnostics [aria-busy="true"]').length,
              bannerText: document.querySelector('.rwb-runtime-diagnostics .rwb-status[data-tone="danger"]')?.textContent || '',
              badgeText: document.querySelector('.rwb-runtime-diagnostics [data-runtime-connected-badge]')?.textContent || '',
              refreshText: document.querySelector('.rwb-runtime-diagnostics [data-refresh]')?.textContent || '',
              refreshDisabled: Boolean(document.querySelector('.rwb-runtime-diagnostics [data-refresh]')?.disabled),
            }));
            assert.equal(initial500.loadingCount, 0, 'Must not trap ModelSettingsTab in infinite loading state on initial 500');
            assert.ok(initial500.bannerText.includes('runtime_probe_backend_500'), `Expected runtimeError in banner, got: ${initial500.bannerText}`);
            assert.equal(initial500.badgeText, '诊断失败');
            assert.equal(initial500.refreshText, '刷新诊断');
            assert.equal(initial500.refreshDisabled, false);

            assert.deepEqual(guards.pageErrors, []);
            assert.ok(
              guards.consoleErrors.every((msg) => msg.includes('500')),
              `Unexpected non-500 console error: ${guards.consoleErrors.join('; ')}`,
            );
            guards.reset();

            // Recover to 200 via [data-refresh]
            runtimeMode = 'ok_200';
            await page.click('.rwb-runtime-diagnostics [data-refresh]');
            await page.waitForSelector('.rwb-runtime-diagnostics .rwb-runtime-grid');
            const afterFirstRecover = await page.evaluate(() => ({
              dangerCount: document.querySelectorAll('.rwb-runtime-diagnostics .rwb-status[data-tone="danger"]').length,
              gridText: document.querySelector('.rwb-runtime-diagnostics .rwb-runtime-grid')?.textContent || '',
              badgeText: document.querySelector('.rwb-runtime-diagnostics [data-runtime-connected-badge]')?.textContent || '',
            }));
            assert.equal(afterFirstRecover.dangerCount, 0);
            assert.ok(afterFirstRecover.gridText.includes('0.9.88-t5'));
            assert.equal(afterFirstRecover.badgeText, 'DSH 已连接');
            guards.assertClean('T5-07-initial-recover');

            // (b) 200 -> click [data-refresh] returning 500 -> must show error banner, not loading StateView
            runtimeMode = 'refresh_500';
            await page.click('.rwb-runtime-diagnostics [data-refresh]');
            await page.waitForSelector('.rwb-runtime-diagnostics .rwb-status[data-tone="danger"]');
            const refresh500 = await page.evaluate(() => ({
              loadingCount: document.querySelectorAll('.rwb-runtime-diagnostics .rwb-state[data-variant="loading"], .rwb-runtime-diagnostics [aria-busy="true"]').length,
              gridCount: document.querySelectorAll('.rwb-runtime-diagnostics .rwb-runtime-grid').length,
              bannerText: document.querySelector('.rwb-runtime-diagnostics .rwb-status[data-tone="danger"]')?.textContent || '',
            }));
            assert.equal(refresh500.loadingCount, 0, 'Must not trap ModelSettingsTab in loading StateView after refresh 500');
            assert.equal(refresh500.gridCount, 0);
            assert.ok(refresh500.bannerText.includes('runtime_refresh_backend_500'));
            assert.deepEqual(guards.pageErrors, []);
            assert.ok(
              guards.consoleErrors.every((msg) => msg.includes('500')),
              `Unexpected non-500 console error on refresh 500: ${guards.consoleErrors.join('; ')}`,
            );
            guards.reset();

            // Recover back to 200 via [data-refresh]
            runtimeMode = 'ok_200';
            await page.click('.rwb-runtime-diagnostics [data-refresh]');
            await page.waitForSelector('.rwb-runtime-diagnostics .rwb-runtime-grid');
            assert.equal(
              await page.locator('.rwb-runtime-diagnostics .rwb-status[data-tone="danger"]').count(),
              0,
            );
            guards.assertClean('T5-07-refresh-recover');
          } finally {
            await context.close();
          }
        },
      ),
    );

    // T5-08 (R2-GAP-03): Request-generation guards prevent stale delayed 500s from overwriting newer state
    results.push(
      await runCase(
        'T5-08',
        { feature: 'F5', tier: 'T5', name: 'Settings Loaders Guard Against Stale Delayed 500 Responses Across Route Switches' },
        async () => {
          // 1. delivery-channels & chart-preferences on #/settings/channels
          const { context } = await openGuardedContext(browser, modeAOrigin);
          const page = await context.newPage();
          const guards = attachPageGuards(page, {
            allowHttpError: (status, url) =>
              status === 500 &&
              (url.includes('/api/research/delivery-channels') || url.includes('/api/research/assets/chart-preferences')),
          });
          let dcCalls = 0;
          let cpCalls = 0;
          try {
            await page.route('**/api/research/delivery-channels', async (route) => {
              dcCalls += 1;
              const callNo = dcCalls;
              if (callNo === 1) {
                await new Promise((r) => setTimeout(r, 500));
                await route.fulfill({
                  status: 500,
                  contentType: 'application/json',
                  body: JSON.stringify({ error: { code: 'stale_dc_500', message: 'stale 500 from dc call 1' } }),
                });
                return;
              }
              await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                  items: [{ id: 'ch-fresh', name: 'Fresh Channel', kind: 'webhook', enabled: true, configured: true }],
                }),
              });
            });

            await page.route('**/api/research/assets/chart-preferences', async (route) => {
              cpCalls += 1;
              const callNo = cpCalls;
              if (callNo === 1) {
                await new Promise((r) => setTimeout(r, 500));
                await route.fulfill({
                  status: 500,
                  contentType: 'application/json',
                  body: JSON.stringify({ error: { code: 'stale_cp_500', message: 'stale 500 from cp call 1' } }),
                });
                return;
              }
              await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                  panels: ['volume'],
                  favorites: ['volume', 'macd'],
                  indicator_settings: {},
                  chip_settings: {},
                  revision: 7,
                }),
              });
            });

            await page.goto(`${modeAOrigin}/#/settings/channels`, { waitUntil: 'domcontentloaded' });
            await waitForShellReady(page);
            await page.waitForFunction(() => document.querySelector('[data-settings-section="channels"]') !== null);
            // Switch away and rapidly return to trigger Call 2 before Call 1 settles
            await page.evaluate(() => {
              window.location.hash = '#/settings/general';
            });
            await page.waitForSelector('[data-settings-section="general"]');
            await page.evaluate(() => {
              window.location.hash = '#/settings/channels';
            });
            await page.waitForFunction(
              () =>
                document.body.innerText.includes('Fresh Channel') &&
                document.body.innerText.includes('版本 r7'),
            );

            // Wait past Call 1's 500ms rejection
            await page.waitForTimeout(700);

            const channelsAfterStale = await page.evaluate(() => ({
              text: document.querySelector('[data-settings-section="channels"]')?.textContent || '',
              dangerCount: document.querySelectorAll('[data-settings-section="channels"] .rwb-status[data-tone="danger"]').length,
            }));
            assert.ok(channelsAfterStale.text.includes('Fresh Channel'), 'Fresh delivery channel must remain after stale call 1 rejects');
            assert.ok(channelsAfterStale.text.includes('版本 r7'), 'Fresh chart preferences revision r7 must remain after stale call 1 rejects');
            assert.equal(channelsAfterStale.dangerCount, 0, 'Stale call 1 500 must not overwrite fresh channels/chart-preferences state');
            assert.deepEqual(guards.pageErrors, []);
            assert.ok(guards.consoleErrors.every((msg) => msg.includes('500')));
          } finally {
            await context.close();
          }

          // 2. discovery-tracking-status on #/settings/general in multiuser mode
          modeAServer.setState({
            multiuserGateway: true,
            account: { id: 'user-race', username: 'alice', role: 'admin', primary: true },
          });
          const dtCtx = await openGuardedContext(browser, modeAOrigin);
          const dtPage = await dtCtx.context.newPage();
          const dtGuards = attachPageGuards(dtPage, {
            allowHttpError: (status, url) => status === 500 && url.includes('/api/server/discovery-tracking-status'),
          });
          let dtCalls = 0;
          try {
            await dtPage.route('**/api/server/discovery-tracking-status', async (route) => {
              dtCalls += 1;
              const callNo = dtCalls;
              if (callNo === 1) {
                await new Promise((r) => setTimeout(r, 500));
                await route.fulfill({
                  status: 500,
                  contentType: 'application/json',
                  body: JSON.stringify({ error: { code: 'stale_dt_500', message: 'stale dt 500' } }),
                });
                return;
              }
              await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({ status: 'running', running: true, enabled: true, detail: 'fresh multiuser gateway ok' }),
              });
            });

            await dtPage.goto(`${modeAOrigin}/#/settings/general`, { waitUntil: 'domcontentloaded' });
            await waitForShellReady(dtPage);
            await dtPage.waitForSelector('.rwb-discovery-diagnostics');
            await dtPage.evaluate(() => {
              window.location.hash = '#/settings/model';
            });
            await dtPage.waitForSelector('[data-settings-section="model"]');
            await dtPage.evaluate(() => {
              window.location.hash = '#/settings/general';
            });
            await dtPage.waitForFunction(() =>
              document.querySelector('.rwb-discovery-diagnostics')?.textContent?.includes('fresh multiuser gateway ok'),
            );

            await dtPage.waitForTimeout(700);
            const dtAfterStale = await dtPage.evaluate(() => ({
              text: document.querySelector('.rwb-discovery-diagnostics')?.textContent || '',
              badgeTone: document.querySelector('[data-discovery-status-badge]')?.getAttribute('data-tone') || '',
            }));
            assert.ok(dtAfterStale.text.includes('fresh multiuser gateway ok'), 'Fresh discovery tracking status must remain after stale call 1 rejects');
            assert.equal(dtAfterStale.badgeTone, 'success');
            assert.deepEqual(dtGuards.pageErrors, []);
            assert.ok(dtGuards.consoleErrors.every((msg) => msg.includes('500')));
          } finally {
            modeAServer.setState({ multiuserGateway: false, account: null });
            await dtCtx.context.close();
          }
        },
      ),
    );

    // T5-09 (R3-GAP-01): loadConnectionConfiguration guards against stale delayed 200 and 500 across source switches
    results.push(
      await runCase(
        'T5-09',
        { feature: 'F5', tier: 'T5', name: 'Data Connection Configuration Guards Against Stale Delayed 200 & 500 Responses' },
        async () => {
          const { context } = await openGuardedContext(browser, modeAOrigin);
          const page = await context.newPage();
          const guards = attachPageGuards(page, {
            allowHttpError: (status, url) => status === 500 && url.includes('/api/research/data/sources/ifind/configuration'),
          });
          let ifindMode = 'delayed_200';
          try {
            await page.route('**/api/research/data/connections', async (route) => {
              await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                  groups: [{ id: 'professional', label: '专业终端', title: '专业终端' }],
                  sources: [
                    {
                      id: 'akshare',
                      name: 'AKShare',
                      label: 'AKShare',
                      group: 'professional',
                      category: 'market',
                      configured: true,
                      available: true,
                      integration_completed: true,
                      configuration_supported: false,
                      actions: ['probe'],
                      summary: '公开行情源就绪',
                    },
                    {
                      id: 'ifind',
                      name: 'iFinD',
                      label: 'iFinD',
                      group: 'professional',
                      category: 'terminal',
                      configured: true,
                      available: true,
                      integration_completed: true,
                      configuration_supported: true,
                      actions: ['probe', 'delete'],
                      summary: '同花顺 iFinD',
                    },
                    {
                      id: 'zhiqiu_reports',
                      name: '知丘研报',
                      label: '知丘研报',
                      group: 'professional',
                      category: 'reports',
                      configured: true,
                      available: true,
                      integration_completed: true,
                      configuration_supported: true,
                      actions: ['probe', 'delete'],
                      summary: '知丘研报账号池',
                    },
                  ],
                  platform: { os: 'darwin' },
                  migration: { available: false, targets: [] },
                }),
              });
            });
            await page.route('**/api/research/data/sources/ifind/configuration', async (route) => {
              await new Promise((r) => setTimeout(r, 500));
              if (ifindMode === 'delayed_500') {
                await route.fulfill({
                  status: 500,
                  contentType: 'application/json',
                  body: JSON.stringify({ error: { code: 'ifind_config_failed', message: 'ifind_delayed_500' } }),
                });
                return;
              }
              await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                  source_id: 'ifind',
                  configured: true,
                  backend: 'auto',
                  accounts: [{ id: 'ifind_stale_id', username: 'IFIND_STALE_USER', secret_configured: true }],
                }),
              });
            });
            await page.route('**/api/research/data/sources/zhiqiu_reports/configuration', async (route) => {
              await new Promise((r) => setTimeout(r, 30));
              await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                  source_id: 'zhiqiu_reports',
                  configured: true,
                  accounts: [{ id: 'zq_real_id', username: 'ZQ_REAL_USER', secret_configured: true }],
                }),
              });
            });

            await page.goto(`${modeAOrigin}/#/settings/data`, { waitUntil: 'domcontentloaded' });
            await waitForShellReady(page);
            await page.waitForSelector('[data-connection-select="ifind"]');
            await page.waitForSelector('[data-connection-select="zhiqiu_reports"]');

            const readZhiqiuState = () =>
              page.evaluate(() => ({
                hash: window.location.hash,
                selectedAttr: document.querySelector('[data-selected-connection]')?.getAttribute('data-selected-connection') || '',
                formConfigAttr: document.querySelector('form[data-connection-config]')?.getAttribute('data-connection-config') || '',
                accountIdValue: document.querySelector('[data-connection-config="zhiqiu_reports"] input[name="accounts.0.id"]')?.value || '',
                usernameValue: document.querySelector('[data-connection-config="zhiqiu_reports"] input[name="accounts.0.username"]')?.value || '',
                noticeTexts: [...document.querySelectorAll('.notice.error, .rwb-status[data-tone="danger"]')].map((n) => n.textContent || ''),
              }));

            // 1. Delayed 200 from ifind must not overwrite fast zhiqiu_reports response
            await page.click('[data-connection-select="ifind"]');
            await page.waitForTimeout(40);
            await page.click('[data-connection-select="zhiqiu_reports"]');
            await page.waitForFunction(
              () =>
                document.querySelector('[data-connection-config="zhiqiu_reports"] input[name="accounts.0.username"]')?.value ===
                'ZQ_REAL_USER',
            );
            await page.waitForTimeout(650);

            const afterStale200 = await readZhiqiuState();
            assert.equal(afterStale200.selectedAttr, 'zhiqiu_reports');
            assert.equal(afterStale200.formConfigAttr, 'zhiqiu_reports');
            assert.equal(afterStale200.accountIdValue, 'zq_real_id');
            assert.equal(afterStale200.usernameValue, 'ZQ_REAL_USER');
            guards.assertClean('T5-09-stale-200');

            // 2. Delayed 500 error from ifind must not wipe zhiqiu_reports or surface stale error notice
            ifindMode = 'delayed_500';
            await page.click('[data-connection-select="ifind"]');
            await page.waitForTimeout(40);
            await page.click('[data-connection-select="zhiqiu_reports"]');
            await page.waitForFunction(
              () =>
                document.querySelector('[data-connection-config="zhiqiu_reports"] input[name="accounts.0.username"]')?.value ===
                'ZQ_REAL_USER',
            );
            await page.waitForTimeout(650);

            const afterStale500 = await readZhiqiuState();
            assert.equal(afterStale500.selectedAttr, 'zhiqiu_reports');
            assert.equal(afterStale500.formConfigAttr, 'zhiqiu_reports');
            assert.equal(afterStale500.accountIdValue, 'zq_real_id');
            assert.equal(afterStale500.usernameValue, 'ZQ_REAL_USER');
            assert.equal(
              afterStale500.noticeTexts.some((t) => t.includes('ifind_delayed_500')),
              false,
              'Stale delayed 500 from ifind must not surface error notice while zhiqiu_reports is active',
            );
            assert.deepEqual(guards.pageErrors, []);
            assert.ok(guards.consoleErrors.every((msg) => msg.includes('500')));
          } finally {
            await context.close();
          }
        },
      ),
    );

    // T5-10 (R3-GAP-02): .nav-project-dialog & .scenario-panel clear on route navigation and do not resurrect/lock .app-shell
    results.push(
      await runCase(
        'T5-10',
        { feature: 'F3/F4', tier: 'T5', name: '.nav-project-dialog & .scenario-panel Do Not Resurrect or Lock .app-shell Across Route Switches (390x844)' },
        async () => {
          const { context } = await openGuardedContext(browser, modeAOrigin, {
            viewport: { width: 390, height: 844 },
          });
          const page = await context.newPage();
          const guards = attachPageGuards(page);
          try {
            await page.route('**/api/research/scenarios', async (route) => {
              await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                  items: [
                    {
                      id: 't5-scene',
                      name: 'T5 场景',
                      description: 'Route switch cleanup test scenario',
                      coverage: ['A股'],
                      steps: ['核验参数'],
                      capabilities: [{ id: 'cap-1', available: true, version: '1', execution_status: 'ready' }],
                      examples: [{ question: '测试问题' }],
                      expected_artifacts: ['source-linked-research-draft'],
                      required_inputs: [],
                    },
                  ],
                }),
              });
            });

            await page.goto(`${modeAOrigin}/#/claw`, { waitUntil: 'domcontentloaded' });
            await waitForShellReady(page);
            await page.waitForSelector('.topbar [data-toggle-sidebar]:not(.sidebar-reopen)');

            const readOverlayState = () =>
              page.evaluate(() => ({
                dialogExists: Boolean(document.querySelector('.nav-project-dialog')),
                navBackdropExists: Boolean(document.querySelector('.nav-project-backdrop')),
                scenarioExists: Boolean(document.querySelector('.scenario-panel')),
                shellInert: Boolean(document.querySelector('.app-shell')?.inert),
                backdropInert: Boolean(document.querySelector('.mobile-backdrop')?.inert),
              }));

            // 1. Open .nav-project-dialog on 390x844 #/claw, switch to #/settings/general, return to #/claw
            await page.click('.topbar [data-toggle-sidebar]:not(.sidebar-reopen)');
            await page.waitForSelector('[data-nav-project-create]');
            await page.click('[data-nav-project-create]');
            await page.waitForSelector('.nav-project-dialog');
            assert.equal((await readOverlayState()).shellInert, true);

            await page.evaluate(() => {
              window.location.hash = '#/settings/general';
            });
            await page.waitForSelector('[data-settings-section="general"]');
            assert.deepEqual(await readOverlayState(), {
              dialogExists: false,
              navBackdropExists: false,
              scenarioExists: false,
              shellInert: false,
              backdropInert: false,
            });

            await page.evaluate(() => {
              window.location.hash = '#/claw';
            });
            await page.waitForSelector('[data-nav-mode="claw"]', { state: 'attached' });
            await page.waitForSelector('.topbar [data-toggle-sidebar]:not(.sidebar-reopen)');
            assert.deepEqual(await readOverlayState(), {
              dialogExists: false,
              navBackdropExists: false,
              scenarioExists: false,
              shellInert: false,
              backdropInert: false,
            });

            // Verify .topbar [data-toggle-sidebar] is actually clickable (not intercepted by resurrected backdrop)
            await page.click('.topbar [data-toggle-sidebar]:not(.sidebar-reopen)', { timeout: 3000 });
            await page.waitForSelector('.app-shell.navigation-open');
            await page.click('.secondary-sidebar [data-collapse-sidebar]', { timeout: 3000 });
            await page.waitForFunction(() => !document.querySelector('.app-shell.navigation-open'));

            // 2. Open .scenario-panel on #/claw, switch to #/settings/general, return to #/claw
            await page.click('[data-scenario-open]');
            await page.waitForSelector('.scenario-panel');
            assert.equal((await readOverlayState()).shellInert, true);

            await page.evaluate(() => {
              window.location.hash = '#/settings/general';
            });
            await page.waitForSelector('[data-settings-section="general"]');
            assert.deepEqual(await readOverlayState(), {
              dialogExists: false,
              navBackdropExists: false,
              scenarioExists: false,
              shellInert: false,
              backdropInert: false,
            });

            await page.evaluate(() => {
              window.location.hash = '#/claw';
            });
            await page.waitForSelector('[data-nav-mode="claw"]', { state: 'attached' });
            assert.deepEqual(await readOverlayState(), {
              dialogExists: false,
              navBackdropExists: false,
              scenarioExists: false,
              shellInert: false,
              backdropInert: false,
            });
            await page.click('.topbar [data-toggle-sidebar]:not(.sidebar-reopen)', { timeout: 3000 });
            await page.waitForSelector('.app-shell.navigation-open');

            guards.assertClean('T5-10');
          } finally {
            await context.close();
          }
        },
      ),
    );
  } finally {
    await modeAServer.close();
    if (ownBrowser) await browser.close();
    await out.cleanup();
  }

  return results.filter(Boolean);
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const results = await runTier5();
  printSuiteSummary('tier5', results);
}
