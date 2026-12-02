/**
 * Tier 5 E2E Suite: Adversarial Hardening Regression Checks (5 cases, T5-01..T5-05).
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
