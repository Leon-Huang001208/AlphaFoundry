/**
 * Tier 2 E2E Suite: Boundary & Corner Cases across F1-F7 (36 cases).
 * Runnable standalone (`node tests/e2e/research_web_phase1_tier2.mjs`) or via runner.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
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
  rawHttpGet,
  resolveMergeBase,
  resolvePythonRuntime,
  runSubprocess,
  runTestCase,
  shouldRunTestCase,
  startModeAServer,
  startModeBBackend,
  waitForShellReady,
} from './research_web_phase1_helpers.mjs';

const RETIRED_CLOSED_LOOP = 'closed-loop' + '.js';
const RETIRED_SCRIPT = 'script' + '.js';

export async function runTier2({ mode = 'all', keepArtifacts = false, sharedBrowser = null } = {}) {
  const out = await createOutputDir({ keepArtifacts, label: 'tier2' });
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

    // =========================================================================
    // F1 Boundaries (5 cases)
    // =========================================================================
    results.push(
      await runCase('T2-F1-01', { feature: 'F1', tier: 'T2', name: 'Missing/Corrupted shell-dist build.json Caught Cleanly' }, async () => {
        const res = await runSubprocess(pyExe, [
          '-c',
          `import json, shutil, tempfile
from pathlib import Path
from app.research_web.shell_assets import shell_assets_diagnostic
with tempfile.TemporaryDirectory() as td:
    fake_rw = Path(td) / 'research_web'
    shutil.copytree('app/research_web/ui/shell-dist', fake_rw / 'ui' / 'shell-dist')
    # Tamper hash
    manifest_path = fake_rw / 'ui' / 'shell-dist' / 'build.json'
    data = json.loads(manifest_path.read_text())
    data['files']['shell.js'] = '0' * 64
    manifest_path.write_text(json.dumps(data))
    diag1 = shell_assets_diagnostic(fake_rw)
    assert diag1['assets_ready'] is False, diag1
    # Missing build.json
    manifest_path.unlink()
    diag2 = shell_assets_diagnostic(fake_rw)
    assert diag2['assets_ready'] is False, diag2
    print('ok', diag1['status'], diag2['status'])`,
        ]);
        assert.equal(res.code, 0, `${res.stdout}\n${res.stderr}`);
      }),
    );

    results.push(
      await runCase('T2-F1-02', { feature: 'F1', tier: 'T2', name: '404 Non-Existent Asset, Case-Bypass & Path Traversal Blocked' }, async () => {
        const origins = modeB ? [modeAOrigin, modeB.origin] : [modeAOrigin];
        const traversalPaths = [
          '/static/../main.py',
          '/static/%2e%2e/main.py',
          '/static/%2e%2E/main.py',
          '/static/ui/../main.py',
          '/server-static/../app.mjs',
        ];
        for (const targetOrigin of origins) {
          const missing = await fetch(`${targetOrigin}/static/shell-dist/nonexistent.js`);
          assert.equal(missing.status, 404, `${targetOrigin} nonexistent.js -> ${missing.status}`);

          const caseBypass = await fetch(`${targetOrigin}/static/SHELL-DIST/shell.js`);
          assert.equal(caseBypass.status, 404, `${targetOrigin} SHELL-DIST -> ${caseBypass.status}`);

          for (const rawPath of traversalPaths) {
            const status = await rawHttpGet(targetOrigin, rawPath);
            assert.ok([403, 404].includes(status), `${targetOrigin} raw GET ${rawPath} returned ${status}`);
          }

          const unknownStatus = await rawHttpGet(targetOrigin, '/unknown-non-api-path');
          assert.equal(unknownStatus, 404, `${targetOrigin} /unknown-non-api-path returned ${unknownStatus}`);
        }
      }),
    );

    results.push(
      await runCase('T2-F1-03', { feature: 'F1', tier: 'T2', name: 'HTML & app.mjs Strictly Under 262,144 B Ceiling' }, async () => {
        const indexSize = fs.statSync(path.join(UI_ROOT, 'index.html')).size;
        const appSize = fs.statSync(path.join(UI_ROOT, 'app.mjs')).size;
        assert.ok(indexSize <= MAX_TEXT_DELIVERY_BYTES, `index.html ${indexSize} > ${MAX_TEXT_DELIVERY_BYTES}`);
        assert.ok(appSize <= MAX_TEXT_DELIVERY_BYTES, `app.mjs ${appSize} > ${MAX_TEXT_DELIVERY_BYTES}`);
      }),
    );

    results.push(
      await runCase('T2-F1-04', { feature: 'F1', tier: 'T2', name: 'POST/DELETE Rejected with 405 on /static/*' }, async () => {
        const targetOrigin = modeB ? modeB.origin : modeAOrigin;
        for (const method of ['POST', 'DELETE']) {
          const r1 = await fetch(`${targetOrigin}/static/app.mjs`, { method });
          assert.equal(r1.status, 405, `${method} /static/app.mjs -> ${r1.status}`);
          const r2 = await fetch(`${targetOrigin}/static/shell-dist/shell.js`, { method });
          assert.ok([404, 405].includes(r2.status), `${method} /static/shell-dist/shell.js -> ${r2.status}`);
        }
      }),
    );

    results.push(
      await runCase('T2-F1-05', { feature: 'F1', tier: 'T2', name: 'Wheel Source Exclusion Verified (ui_frontend excluded, shell-dist included)' }, async () => {
        const res = await runSubprocess(pyExe, [
          '-c',
          `import tomllib
from pathlib import Path
data = tomllib.loads(Path('pyproject.toml').read_text())
wheel = data['tool']['hatch']['build']['targets']['wheel']
excl = wheel.get('exclude', [])
art = wheel.get('artifacts', [])
assert '/app/research_web/ui_frontend' in excl, excl
assert '/app/research_web/ui/shell-dist/shell.js' in art, art
assert '/app/research_web/ui/shell-dist/build.json' in art, art
print('ok')`,
        ]);
        assert.equal(res.code, 0, `${res.stdout}\n${res.stderr}`);
      }),
    );

    // =========================================================================
    // F2 Boundaries (5 cases)
    // =========================================================================
    results.push(
      await runCase('T2-F2-01', { feature: 'F2', tier: 'T2', name: 'Corrupted localStorage Appearance Values Fall Back Safely' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        await context.addInitScript(() => {
          localStorage.setItem('research-web.appearance.v1', '{"broken":true');
          localStorage.setItem('rwb.appearance.glass.v1', 'invalid-glass-value');
          localStorage.setItem('rwb.appearance.motion.v1', 'warp-speed');
          localStorage.setItem('rwb.appearance.density.v1', 'ultra-dense');
          localStorage.setItem('rwb.appearance.contrast.v1', '999');
          localStorage.setItem('rwb.appearance.fontScale.v1', 'huge');
          localStorage.setItem('rwb.appearance.railMode.v1', 'floating');
        });
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/settings/general`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          const ds = await page.evaluate(() => ({ ...document.documentElement.dataset }));
          assert.equal(ds.themePreference, 'system');
          assert.equal(ds.glass, 'frosted');
          assert.equal(ds.motion, 'system');
          assert.equal(ds.density, 'comfortable');
          assert.equal(ds.contrast, 'standard');
          assert.equal(ds.fontScale, 'default');
          assert.equal(ds.railMode, 'standard');
          guards.assertClean('T2-F2-01');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T2-F2-02', { feature: 'F2', tier: 'T2', name: 'System Theme Live Media Query Switching' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin, { colorScheme: 'light' });
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/settings/general`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.click('.appearance-option:has([data-theme-option][value="system"])');
          assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
          await page.emulateMedia({ colorScheme: 'dark' });
          await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
          await page.emulateMedia({ colorScheme: 'light' });
          await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
          guards.assertClean('T2-F2-02');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T2-F2-03', { feature: 'F2', tier: 'T2', name: 'Prefers-Reduced-Motion Disables Transitions' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin, { reducedMotion: 'reduce' });
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/settings/general`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          const durations = await page.evaluate(() => {
            const rail = document.querySelector('.rail-link');
            const card = document.querySelector('.rwb-card');
            return {
              railDur: rail ? getComputedStyle(rail).transitionDuration : null,
              cardDur: card ? getComputedStyle(card).transitionDuration : null,
            };
          });
          assert.equal(durations.railDur, '0s', `Expected 0s transition under reducedMotion, got ${durations.railDur}`);
          assert.equal(durations.cardDur, '0s', `Expected 0s card transition under reducedMotion, got ${durations.cardDur}`);
          guards.assertClean('T2-F2-03');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T2-F2-04', { feature: 'F2', tier: 'T2', name: 'Extreme Contrast Boundaries on Dense Market & Reports Views' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        const assertContrastSelectors = async (routeLabel, theme, glass, selectors) => {
          for (const sel of selectors) {
            const m = await measureElementContrast(page, sel);
            assert.notEqual(m, null, `${routeLabel} ${theme}/${glass} selector missing: ${sel}`);
            assert.ok(m.ratio >= 4.5, `${routeLabel} ${theme}/${glass} ${sel} contrast ${m.ratio} < 4.5`);
          }
        };
        try {
          for (const [theme, glass] of [
            ['light', 'clear'],
            ['dark', 'clear'],
            ['dark', 'frosted'],
          ]) {
            await page.goto(`${modeAOrigin}/#/market`, { waitUntil: 'domcontentloaded' });
            await waitForShellReady(page);
            await page.waitForSelector('#main .md-market-grid');
            await page.evaluate(
              ({ t, g }) => {
                window.__RWB_APPEARANCE__.controller.setPreference(t);
                window.__RWB_APPEARANCE__.appearance.set('glass', g);
              },
              { t: theme, g: glass },
            );
            await page.waitForFunction(
              ({ t, g }) =>
                document.documentElement.dataset.theme === t && document.documentElement.dataset.glass === g,
              { t: theme, g: glass },
            );
            await assertContrastSelectors('#/market', theme, glass, [
              '#main .market-subtitle',
              '#main .md-score-summary small',
              '#main .md-axis small',
              'body',
            ]);

            await page.goto(`${modeAOrigin}/#/reports`, { waitUntil: 'domcontentloaded' });
            await waitForShellReady(page);
            await page.waitForSelector('#main .report-directory-table td');
            await assertContrastSelectors('#/reports', theme, glass, [
              '#main .report-workspace .muted',
              '#main .report-directory-table th',
              '#main .report-directory-table td',
              '#main .report-directory-table td small',
              'body',
            ]);
          }
          guards.assertClean('T2-F2-04');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T2-F2-05', { feature: 'F2', tier: 'T2', name: 'Glass Intensity Clamping & Surface Legibility Boundaries' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/settings/general`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.evaluate(() => window.__RWB_APPEARANCE__.appearance.set('glass', 'solid'));
          await page.waitForFunction(() => getComputedStyle(document.querySelector('.primary-rail')).backdropFilter === 'none');
          await page.evaluate(() => window.__RWB_APPEARANCE__.appearance.set('glass', 'clear'));
          await page.waitForFunction(() => /blur\(24px\)/.test(getComputedStyle(document.querySelector('.primary-rail')).backdropFilter));
          await page.evaluate(() => window.__RWB_APPEARANCE__.appearance.set('glass', 'not-valid'));
          assert.equal(await page.locator('html').getAttribute('data-glass'), 'frosted');
          guards.assertClean('T2-F2-05');
        } finally {
          await context.close();
        }
      }),
    );

    // =========================================================================
    // F3 Boundaries (5 cases)
    // =========================================================================
    results.push(
      await runCase('T2-F3-01', { feature: 'F3', tier: 'T2', name: 'Mobile 390x844 Touch-Target Audit (>= 44px)' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin, { viewport: { width: 390, height: 844 } });
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/settings/general`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.click('[role="radiogroup"][aria-label="字体缩放"] label:has-text("紧凑")');
          const menuBox = await page.locator('.topbar .menu-toggle').boundingBox();
          assert.ok(menuBox && menuBox.width >= 44 && menuBox.height >= 44, `menu-toggle < 44px: ${JSON.stringify(menuBox)}`);
          await page.click('.topbar .menu-toggle');
          await page.waitForSelector('#module-secondary-navigation.mobile-open .module-links a');
          const linkBox = await page.locator('#module-secondary-navigation .module-links a').first().boundingBox();
          assert.ok(linkBox && linkBox.height >= 44, `drawer link < 44px: ${JSON.stringify(linkBox)}`);
          await page.keyboard.press('Escape');
          await assertContained(page, 'T2-F3-01 mobile');
          guards.assertClean('T2-F3-01');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T2-F3-02', { feature: 'F3', tier: 'T2', name: 'Long/CJK Overflowing Labels Truncate/Wrap Without Horizontal Overflow' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin, { viewport: { width: 390, height: 844 } });
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/settings/general`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.evaluate(async () => {
            const { Button, Badge, Tabs, Select, mountResearchShell } = await import('/static/shell-dist/shell.js');
            const REACT_ELEMENT = Symbol.for('react.transitional.element');
            const h = (type, props, ...children) => {
              const p = props ? { ...props } : {};
              if (children.length === 1) p.children = children[0];
              else if (children.length > 1) p.children = children;
              return { $$typeof: REACT_ELEMENT, type, key: p.key ?? null, props: p };
            };
            const host = document.createElement('div');
            host.style.maxWidth = '100%';
            document.getElementById('main').appendChild(host);
            const handle = mountResearchShell(host, { marker: 't2-f3-02' });
            const longText = '超长中文金融研报与资产分析工作台配置控制标签 Long Financial Research Workbench Label';
            handle.render({
              children: h(
                'div',
                { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '8px', maxWidth: '100%' } },
                h(Button, { variant: 'primary' }, longText),
                h(Badge, { tone: 'info' }, longText),
                h(Select, { 'aria-label': '长选项', style: { maxWidth: '100%' } }, h('option', { value: '1' }, longText)),
                h(Tabs, {
                  label: '长标签',
                  items: [
                    { value: 'a', label: longText, panel: h('p', null, longText) },
                    { value: 'b', label: '短项', panel: h('p', null, 'ok') },
                  ],
                  value: 'a',
                  onChange: () => {},
                }),
              ),
            });
            window.__T2_OVERFLOW_CLEANUP__ = () => { handle.dispose(); host.remove(); };
            await new Promise((r) => setTimeout(r, 50));
          });
          await assertContained(page, 'T2-F3-02 long CJK/ASCII');
          await page.evaluate(() => window.__T2_OVERFLOW_CLEANUP__());
          guards.assertClean('T2-F3-02');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T2-F3-03', { feature: 'F3', tier: 'T2', name: 'Keyboard-Only Modal Open -> Tab/Shift+Tab Wrap -> Escape Restore' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/settings/general`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.evaluate(async () => {
            const { GlassModal, Button, mountResearchShell } = await import('/static/shell-dist/shell.js');
            const REACT_ELEMENT = Symbol.for('react.transitional.element');
            const h = (type, props, ...children) => {
              const p = props ? { ...props } : {};
              if (children.length === 1) p.children = children[0];
              else if (children.length > 1) p.children = children;
              return { $$typeof: REACT_ELEMENT, type, key: p.key ?? null, props: p };
            };
            const host = document.createElement('div');
            document.body.appendChild(host);
            const handle = mountResearchShell(host, { marker: 't2-f3-03' });
            let open = false;
            const paint = () => {
              handle.render({
                children: h(
                  'div',
                  null,
                  h(Button, { id: 't2-open-dlg', onClick: () => { open = true; paint(); } }, 'Trigger'),
                  h(
                    GlassModal,
                    {
                      title: 'Focus Wrap Dialog',
                      open,
                      onClose: () => { open = false; paint(); },
                      footer: h(Button, { id: 't2-last-btn', onClick: () => { open = false; paint(); } }, 'Done'),
                    },
                    h('input', { id: 't2-first-input', type: 'text' }),
                  ),
                ),
              });
            };
            paint();
            await new Promise((r) => setTimeout(r, 50));
            window.__T2_MODAL_CLEANUP__ = () => { handle.dispose(); host.remove(); };
          });
          await page.focus('#t2-open-dlg');
          await page.keyboard.press('Enter');
          await page.waitForSelector('dialog.rwb-dialog[open]');
          await page.focus('#t2-last-btn');
          await page.keyboard.press('Tab');
          assert.equal(
            await page.evaluate(() => Boolean(document.activeElement?.closest('dialog.rwb-dialog'))),
            true,
            'Tab at last element must wrap inside dialog',
          );
          await page.keyboard.press('Shift+Tab');
          assert.equal(
            await page.evaluate(() => Boolean(document.activeElement?.closest('dialog.rwb-dialog'))),
            true,
            'Shift+Tab at first element must wrap inside dialog',
          );
          await page.keyboard.press('Escape');
          await page.waitForFunction(() => !document.querySelector('dialog.rwb-dialog[open]'));
          assert.equal(await page.evaluate(() => document.activeElement?.id), 't2-open-dlg');
          await page.evaluate(() => window.__T2_MODAL_CLEANUP__());
          guards.assertClean('T2-F3-03');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T2-F3-04', { feature: 'F3', tier: 'T2', name: 'Async Pending Button Deduplicates Double-Clicks / Rapid Enter' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/settings/general`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.evaluate(async () => {
            const { Button, mountResearchShell } = await import('/static/shell-dist/shell.js');
            const REACT_ELEMENT = Symbol.for('react.transitional.element');
            const h = (type, props, ...children) => {
              const p = props ? { ...props } : {};
              if (children.length === 1) p.children = children[0];
              else if (children.length > 1) p.children = children;
              return { $$typeof: REACT_ELEMENT, type, key: p.key ?? null, props: p };
            };
            const host = document.createElement('div');
            document.body.appendChild(host);
            const handle = mountResearchShell(host, { marker: 't2-f3-04' });
            let pending = false;
            window.__T2_CLICK_COUNT__ = 0;
            const paint = () => {
              handle.render({
                children: h(
                  Button,
                  {
                    id: 't2-async-btn',
                    pending,
                    onClick: () => {
                      window.__T2_CLICK_COUNT__ += 1;
                      pending = true;
                      paint();
                    },
                  },
                  'Submit',
                ),
              });
            };
            paint();
            window.__T2_BTN_CLEANUP__ = () => { handle.dispose(); host.remove(); };
          });
          await page.waitForSelector('#t2-async-btn:not([disabled])');
          await page.click('#t2-async-btn');
          await page.waitForSelector('#t2-async-btn[disabled][aria-busy="true"]');
          await page.evaluate(() => {
            document.getElementById('t2-async-btn')?.click();
            document.getElementById('t2-async-btn')?.click();
          });
          const count = await page.evaluate(() => window.__T2_CLICK_COUNT__);
          assert.equal(count, 1, `Pending button fired ${count} times`);
          await page.evaluate(() => window.__T2_BTN_CLEANUP__());
          guards.assertClean('T2-F3-04');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T2-F3-05', { feature: 'F3', tier: 'T2', name: 'StateView & StatusBanner Render Explicit Guidance Without undefined/[object Object]' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/settings/general`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          const text = await page.evaluate(async () => {
            const { StateView, StatusBanner, Button, mountResearchShell } = await import('/static/shell-dist/shell.js');
            const REACT_ELEMENT = Symbol.for('react.transitional.element');
            const h = (type, props, ...children) => {
              const p = props ? { ...props } : {};
              if (children.length === 1) p.children = children[0];
              else if (children.length > 1) p.children = children;
              return { $$typeof: REACT_ELEMENT, type, key: p.key ?? null, props: p };
            };
            const host = document.createElement('div');
            document.body.appendChild(host);
            const handle = mountResearchShell(host, { marker: 't2-f3-05' });
            handle.render({
              children: h(
                'div',
                null,
                h(StatusBanner, { tone: 'danger', title: '连接异常' }, '请检查网络后重试'),
                h(StateView, { variant: 'error', title: '加载失败', description: '服务暂不可用', action: h(Button, null, '重试') }),
              ),
            });
            await new Promise((r) => setTimeout(r, 50));
            const outText = host.innerText;
            handle.dispose();
            host.remove();
            return outText;
          });
          assert.ok(text.includes('连接异常') && text.includes('加载失败') && text.includes('重试'));
          assert.equal(text.includes('undefined'), false);
          assert.equal(text.includes('[object Object]'), false);
          guards.assertClean('T2-F3-05');
        } finally {
          await context.close();
        }
      }),
    );

    // =========================================================================
    // F4 Boundaries (5 cases)
    // =========================================================================
    results.push(
      await runCase('T2-F4-01', { feature: 'F4', tier: 'T2', name: 'Viewport Extremes (390..1920) Zero Overflow Across Core Routes' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          const viewports = [
            [390, 844],
            [768, 1024],
            [820, 1180],
            [1050, 800],
            [1440, 900],
            [1920, 1080],
          ];
          for (const [width, height] of viewports) {
            await page.setViewportSize({ width, height });
            for (const route of ['#/market', '#/settings/general', '#/assets']) {
              await page.goto(`${modeAOrigin}/${route}`, { waitUntil: 'domcontentloaded' });
              await waitForShellReady(page);
              await assertContained(page, `${width}x${height} ${route}`);
            }
          }
          guards.assertClean('T2-F4-01');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T2-F4-02', { feature: 'F4', tier: 'T2', name: 'Narrow Viewport Mobile Drawer Focus Trap, Backdrop & Escape' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin, { viewport: { width: 390, height: 844 } });
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/skills`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.click('.topbar .menu-toggle');
          await page.waitForSelector('#module-secondary-navigation.mobile-open');
          await page.click('.mobile-backdrop', { position: { x: 290, y: 400 } });
          await page.waitForFunction(() => !document.getElementById('module-secondary-navigation')?.classList.contains('mobile-open'));
          await page.click('.topbar .menu-toggle');
          await page.waitForSelector('#module-secondary-navigation.mobile-open');
          await page.keyboard.press('Escape');
          await page.waitForFunction(() => !document.getElementById('module-secondary-navigation')?.classList.contains('mobile-open'));
          guards.assertClean('T2-F4-02');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T2-F4-03', { feature: 'F4', tier: 'T2', name: 'Unknown Hash Route Falls Back Cleanly Without Blank Screen' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/nonexistent-module-xyz`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          const text = await page.locator('#main').innerText();
          assert.ok(text.trim().length > 0, 'Unknown hash must render fallback page');
          guards.assertClean('T2-F4-03');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T2-F4-04', { feature: 'F4', tier: 'T2', name: 'Browser History goBack/goForward Synchronizes Nav & Main' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          const routes = ['#/market', '#/assets', '#/skills', '#/operations', '#/settings/general'];
          for (const r of routes) {
            await page.goto(`${modeAOrigin}/${r}`, { waitUntil: 'domcontentloaded' });
            await waitForShellReady(page);
          }
          await page.goBack();
          await page.waitForSelector('nav[aria-label="产品主导航"] a[href="#/operations"][aria-current="page"]');
          await page.goBack();
          await page.waitForSelector('nav[aria-label="产品主导航"] a[href="#/skills"][aria-current="page"]');
          await page.goForward();
          await page.waitForSelector('nav[aria-label="产品主导航"] a[href="#/operations"][aria-current="page"]');
          guards.assertClean('T2-F4-04');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T2-F4-05', { feature: 'F4', tier: 'T2', name: 'Non-Admin Multiuser Hides Admin Users Tab & Blocks Admin Leak' }, async () => {
        modeAServer.setState({
          account: { id: 'user-2', username: 'bob', role: 'member', primary: false },
          multiuserGateway: true,
          discoveryMode: 'multiuser',
        });
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/settings/users`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          assert.equal(await page.locator('a[href="#/settings/users"]').count(), 0);
          assert.equal(await page.locator('[data-user-list]').count(), 0);
          guards.assertClean('T2-F4-05');
        } finally {
          modeAServer.setState({ account: null, multiuserGateway: false, discoveryMode: 'standalone' });
          await context.close();
        }
      }),
    );

    // =========================================================================
    // F5 Boundaries (6 cases)
    // =========================================================================
    results.push(
      await runCase('T2-F5-01', { feature: 'F5', tier: 'T2', name: 'Invalid/Masked API Key Rejected With Validation Banner & Cleared Input' }, async () => {
        const targetOrigin = modeB ? modeB.origin : modeAOrigin;
        const { context } = await openGuardedContext(browser, targetOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page, {
          allowHttpError: (status, url) => status === 422 && url.includes('/api/research/model-profiles'),
        });
        try {
          await page.goto(`${targetOrigin}/#/settings/model`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.click('[data-mp-action="add"]');
          await page.click('[data-mp-provider="deepseek-official"]');
          await page.fill('#connection-name', 'Masked Key Test');
          await page.fill('#api-key', '••••••••');
          await page.click('#settings-form button[type="submit"]');
          await page.waitForSelector('[data-mp-feedback] .notice');
          assert.equal(await page.inputValue('#api-key'), '');
          assert.equal(guards.pageErrors.length, 0);
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T2-F5-02', { feature: 'F5', tier: 'T2', name: 'Editing Model/Base URL on Active Profile Returns 409 model_profile_active_edit' }, async () => {
        const targetOrigin = modeB ? modeB.origin : modeAOrigin;
        const { context } = await openGuardedContext(browser, targetOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page, {
          allowHttpError: (status, url) => status === 409 && url.includes('/api/research/model-profiles'),
        });
        try {
          await page.goto(`${targetOrigin}/#/settings/model`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          // Ensure an active profile exists (on Mode B fresh store, create & activate one first if none active)
          if ((await page.locator('.mp-card.is-active').count()) === 0) {
            await page.click('[data-mp-action="add"]');
            await page.click('[data-mp-provider="deepseek-official"]');
            await page.fill('#connection-name', 'Active Guard Base');
            await page.fill('#api-key', 'sk-active-guard-1234');
            await page.click('#settings-form button[type="submit"]');
            await page.waitForFunction(() => document.body.innerText.includes('Active Guard Base'));
            await page.locator('.mp-card', { hasText: 'Active Guard Base' }).locator('[data-mp-action="activate"]').click();
            await page.waitForSelector('.mp-card.is-active');
          }
          await page.locator('.mp-card.is-active [data-mp-action="edit"]').click();
          await page.waitForSelector('#settings-model');
          const currentVal = await page.inputValue('#settings-model');
          const nextModel = currentVal === 'deepseek-reasoner' ? 'deepseek-chat' : 'deepseek-reasoner';
          await page.selectOption('#settings-model', nextModel);
          await page.click('#settings-form button[type="submit"]');
          await page.waitForSelector('[data-mp-feedback] .notice');
          const errText = await page.locator('[data-mp-feedback]').innerText();
          assert.ok(errText.includes('新建连接') || errText.includes('显式切换'), `Unexpected 409 feedback: ${errText}`);
          assert.equal(guards.pageErrors.length, 0);
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T2-F5-03', { feature: 'F5', tier: 'T2', name: 'Profile Name Length Boundary (80 Mode B / 200+ Mode A) & XSS Escaping' }, async () => {
        // Real FastAPI Mode B: 81 chars rejected (422), 80 chars accepted
        if (modeB) {
          const tooLong = 'A'.repeat(81);
          const r422 = await fetch(`${modeB.origin}/api/research/model-profiles`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: tooLong,
              provider: 'deepseek-official',
              model: 'deepseek-chat',
              credential_mode: 'api_key',
              api_key: 'sk-80-boundary',
            }),
          });
          assert.equal(r422.status, 422, `Expected 422 for 81-char name on Mode B, got ${r422.status}`);
        }

        // Mode A: 200+ char name + XSS payload rendered safely without alert() or overflow
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        let dialogFired = false;
        page.on('dialog', () => {
          dialogFired = true;
        });
        try {
          const xssAndLong = `<script>alert(1)</script>${'长名称测试'.repeat(42)}`;
          const postRes = await fetch(`${modeAOrigin}/api/research/model-profiles`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: xssAndLong,
              provider: 'deepseek-official',
              model: 'deepseek-chat',
              credential_mode: 'api_key',
              api_key: 'sk-xss-test',
            }),
          });
          assert.equal(postRes.status, 200);

          await page.goto(`${modeAOrigin}/#/settings/model`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.waitForFunction(() => document.body.innerText.includes('<script>alert(1)</script>'));
          assert.equal(dialogFired, false, 'XSS payload must be escaped, never executed');
          await assertContained(page, 'T2-F5-03 200+ char profile name');
          guards.assertClean('T2-F5-03');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T2-F5-04', { feature: 'F5', tier: 'T2', name: 'Tabbit 409 Boundary Rules (web_fetch_requires_browser & instance_selection)' }, async () => {
        const targetOrigin = modeB ? modeB.origin : modeAOrigin;
        // 1. web_fetch_enabled=true with browser_enabled=false -> 409 tabbit_web_fetch_requires_browser
        const r1 = await fetch(`${targetOrigin}/api/research/runtime/tabbit`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ browser_enabled: false, web_fetch_enabled: true, instance_id: null }),
        });
        assert.equal(r1.status, 409);
        const b1 = await r1.json();
        assert.equal(b1.error?.code, 'tabbit_web_fetch_requires_browser');

        // 2. Multi-instance without instance_id -> 409 tabbit_instance_selection_required
        if (modeB) {
          const fixRes = await fetch(`${modeB.origin}/__fixture/tabbit`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              online_instances: 2,
              selected_instance: null,
              instances: [
                { id: 'ABCDEF0123456789', name: 'Tabbit A', online: true },
                { id: '1234567890ABCDEF', name: 'Tabbit B', online: true },
              ],
            }),
          });
          assert.equal(fixRes.status, 200);
        } else {
          modeAServer.setState({
            tabbitState: {
              online_instances: 2,
              selected_instance: null,
              instance_id: null,
              instances: [
                { id: 'ABCDEF0123456789', name: 'Tabbit A', online: true },
                { id: '1234567890ABCDEF', name: 'Tabbit B', online: true },
              ],
            },
          });
        }
        const r2 = await fetch(`${targetOrigin}/api/research/runtime/tabbit`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ browser_enabled: true, web_fetch_enabled: false, instance_id: null }),
        });
        assert.equal(r2.status, 409);
        const b2 = await r2.json();
        assert.equal(b2.error?.code, 'tabbit_instance_selection_required');

        // Restore single instance
        if (modeB) {
          await fetch(`${modeB.origin}/__fixture/tabbit`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              online_instances: 1,
              instances: [{ id: 'ABCDEF0123456789', name: 'Tabbit Main', online: true }],
              selected_instance: 'ABCDEF0123456789',
            }),
          });
        } else {
          modeAServer.setState({
            tabbitState: {
              online_instances: 1,
              selected_instance: 'ABCDEF0123456789',
              instance_id: 'ABCDEF0123456789',
              instances: [{ id: 'ABCDEF0123456789', name: 'Tabbit Main', online: true }],
            },
          });
        }
      }),
    );

    results.push(
      await runCase('T2-F5-05', { feature: 'F5', tier: 'T2', name: 'Data Probe & Model Test Failure Paths Transition to Explicit Error State' }, async () => {
        modeAServer.setState({ modelTestMode: 'timeout', mcpProbeMode: 'failed' });
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          // Model test timeout (Mode A stub)
          await page.goto(`${modeAOrigin}/#/settings/model`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.locator('.mp-card.is-active [data-mp-action="edit"]').click();
          await page.evaluate(() => {
            const det = document.querySelector('[data-mp-diagnostics]');
            if (det) det.open = true;
          });
          await page.click('[data-model-test]');
          await page.waitForFunction(() => document.querySelector('[data-mp-feedback]')?.textContent?.includes('model_test_timeout'));

          // MCP probe failure (Mode A stub)
          await page.goto(`${modeAOrigin}/#/settings/data?connection=ext_finance_mcp`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.click('[data-connection-probe="ext_finance_mcp"]');
          await page.waitForFunction(() => document.body.innerText.includes('失败') || document.body.innerText.includes('未通过'));
          guards.assertClean('T2-F5-05-modeA');
        } finally {
          modeAServer.setState({ modelTestMode: 'pass', mcpProbeMode: 'pass' });
          await context.close();
        }

        if (modeB) {
          // Mode B: real FastAPI model-test failure classification + Idempotency-Key probe enforcement
          const noKeyRes = await fetch(`${modeB.origin}/api/research/data/sources/ext_finance_mcp/probes`, {
            method: 'POST',
          });
          assert.equal(noKeyRes.status, 422, `Missing Idempotency-Key expected 422, got ${noKeyRes.status}`);

          const shortKeyRes = await fetch(`${modeB.origin}/api/research/data/sources/ext_finance_mcp/probes`, {
            method: 'POST',
            headers: { 'Idempotency-Key': 'short' },
          });
          assert.equal(shortKeyRes.status, 422, `Short Idempotency-Key expected 422, got ${shortKeyRes.status}`);

          const validKeyRes = await fetch(`${modeB.origin}/api/research/data/sources/ext_finance_mcp/probes`, {
            method: 'POST',
            headers: { 'Idempotency-Key': 'e2e-probe-key-1234' },
          });
          assert.equal(validKeyRes.status, 202, `Valid Idempotency-Key expected 202, got ${validKeyRes.status}`);
          const accepted = await validKeyRes.json();
          assert.ok(accepted.id, 'Expected probe id from Mode B');
          let probeFinal = null;
          for (let attempt = 0; attempt < 40; attempt += 1) {
            const poll = await fetch(`${modeB.origin}/api/research/data/probes/${encodeURIComponent(accepted.id)}`);
            assert.equal(poll.status, 200);
            probeFinal = await poll.json();
            if (probeFinal.status === 'completed') break;
            await new Promise((r) => setTimeout(r, 50));
          }
          assert.equal(probeFinal?.status, 'completed', `Probe did not complete: ${JSON.stringify(probeFinal)}`);

          const bCtx = await openGuardedContext(browser, modeB.origin);
          const bPage = await bCtx.context.newPage();
          const bGuards = attachPageGuards(bPage);
          try {
            await bPage.goto(`${modeB.origin}/#/settings/model`, { waitUntil: 'domcontentloaded' });
            await waitForShellReady(bPage);
            if ((await bPage.locator('.mp-card.is-active').count()) === 0) {
              await bPage.click('[data-mp-action="add"]');
              await bPage.click('[data-mp-provider="deepseek-official"]');
              await bPage.fill('#connection-name', 'ModeB Failure Probe');
              await bPage.fill('#api-key', 'sk-modeb-fail-probe');
              await bPage.click('#settings-form button[type="submit"]');
              await bPage.waitForFunction(() => document.body.innerText.includes('ModeB Failure Probe'));
              await bPage.locator('.mp-card', { hasText: 'ModeB Failure Probe' }).locator('[data-mp-action="activate"]').click();
              await bPage.waitForSelector('.mp-card.is-active');
            }
            await bPage.locator('.mp-card.is-active [data-mp-action="edit"]').click();
            await bPage.evaluate(() => {
              const det = document.querySelector('[data-mp-diagnostics]');
              if (det) det.open = true;
            });

            const authSet = await fetch(`${modeB.origin}/__fixture/model-test`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ mode: 'auth_failed' }),
            });
            assert.equal(authSet.status, 200);
            await bPage.click('[data-model-test]');
            await bPage.waitForFunction(() =>
              document.querySelector('[data-mp-feedback]')?.textContent?.includes('model_auth_failed'),
            );

            const timeoutSet = await fetch(`${modeB.origin}/__fixture/model-test`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ mode: 'timeout' }),
            });
            assert.equal(timeoutSet.status, 200);
            await bPage.click('[data-model-test]');
            await bPage.waitForFunction(() =>
              document.querySelector('[data-mp-feedback]')?.textContent?.includes('model_network_timeout'),
            );
            bGuards.assertClean('T2-F5-05-modeB');
          } finally {
            await fetch(`${modeB.origin}/__fixture/model-test`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ mode: 'pass' }),
            }).catch(() => {});
            await bCtx.context.close();
          }
        }
      }),
    );

    results.push(
      await runCase('T2-F5-06', { feature: 'F5', tier: 'T2', name: 'Backend 500/404/403 Errors Render Explicit Error State Without Crash' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page, {
          allowHttpError: (status, url) =>
            [403, 404, 500].includes(status) &&
            (url.includes('/api/research/delivery-channels') || url.includes('/api/research/operations/summary')),
        });
        try {
          modeAServer.setState({ channelsMode: 'error_500' });
          await page.goto(`${modeAOrigin}/#/settings/channels`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.waitForSelector('.rwb-delivery-channels-card .rwb-status[data-tone="danger"]');

          modeAServer.setState({ operationsMode: 'error_500' });
          await page.goto(`${modeAOrigin}/#/operations`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          const opsText = await page.locator('#main').innerText();
          assert.ok(opsText.trim().length > 0, 'Operations page must not crash on 500');
          assert.equal(guards.pageErrors.length, 0);
        } finally {
          modeAServer.setState({ channelsMode: 'ready', operationsMode: 'ready' });
          await context.close();
        }
      }),
    );

    // =========================================================================
    // F6 Boundaries (5 cases)
    // =========================================================================
    results.push(
      await runCase('T2-F6-01', { feature: 'F6', tier: 'T2', name: 'Deleted Class A Paths Return 404 on app/api/main.py' }, async () => {
        const res = await runSubprocess(pyExe, [
          '-c',
          `from fastapi.testclient import TestClient
from app.api.main import app
client = TestClient(app)
assert client.get('/').status_code == 200
assert client.get('/static/js/' + '${RETIRED_CLOSED_LOOP}').status_code == 404
assert client.get('/static/' + '${RETIRED_SCRIPT}').status_code == 404
print('ok')`,
        ]);
        assert.equal(res.code, 0, `${res.stdout}\n${res.stderr}`);
      }),
    );

    results.push(
      await runCase('T2-F6-02', { feature: 'F6', tier: 'T2', name: 'Legacy app/web/templates/index.html Renders Cleanly at 1440 & 390' }, async () => {
        const webRoot = path.join(REPO_ROOT, 'app/web');
        const staticRoot = path.join(webRoot, 'static');
        const legacyStreams = new Set();
        const legacyServer = http.createServer((req, res) => {
          const u = new URL(req.url, 'http://127.0.0.1');
          if (u.pathname === '/') {
            const html = fs.readFileSync(path.join(webRoot, 'templates/index.html'), 'utf8').replace('__RWB_CONFIG_CSRF__', 'e2e-csrf');
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(html);
            return;
          }
          if (u.pathname === '/health') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ status: 'ok', persistence: { database_connected: true, status: 'ready' } }));
            return;
          }
          if (u.pathname.startsWith('/static/')) {
            const full = path.resolve(staticRoot, u.pathname.slice('/static/'.length));
            if (!full.startsWith(staticRoot + path.sep) || !fs.existsSync(full)) {
              res.writeHead(404);
              res.end();
              return;
            }
            const ext = path.extname(full);
            const mime = { '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' }[ext] || 'application/octet-stream';
            res.writeHead(200, { 'Content-Type': mime });
            fs.createReadStream(full).pipe(res);
            return;
          }
          if (req.headers.accept?.includes('text/event-stream') || u.pathname.includes('events') || u.pathname.includes('stream')) {
            res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store' });
            res.write(': ok\n\n');
            legacyStreams.add(res);
            req.on('close', () => legacyStreams.delete(res));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ items: [], sources: [], status: 'ok' }));
        });
        await new Promise((resolve) => legacyServer.listen(0, '127.0.0.1', resolve));
        const origin = `http://127.0.0.1:${legacyServer.address().port}`;
        const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        await context.route('**/*', async (route) => {
          const parsed = new URL(route.request().url());
          if (parsed.origin !== origin) {
            // Stub external CDN libs in offline test while keeping strict local /static/ checks
            await route.fulfill({
              status: 200,
              contentType: parsed.pathname.endsWith('.css') ? 'text/css' : 'text/javascript',
              body: '',
            });
            return;
          }
          await route.continue();
        });
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          for (const [width, height] of [
            [1440, 900],
            [390, 844],
          ]) {
            await page.setViewportSize({ width, height });
            await page.goto(`${origin}/`, { waitUntil: 'domcontentloaded' });
            assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
          }
          guards.assertClean('T2-F6-02');
        } finally {
          for (const s of legacyStreams) {
            try { s.end(); } catch { /* ignore */ }
          }
          legacyStreams.clear();
          await context.close();
          await new Promise((resolve) => {
            legacyServer.close(resolve);
            legacyServer.closeAllConnections?.();
          });
        }
      }),
    );

    results.push(
      await runCase('T2-F6-03', { feature: 'F6', tier: 'T2', name: 'Retained Class B Files Syntactically Valid (node --check)' }, async () => {
        for (const rel of [
          'app/web/static/js/app.js',
          'app/web/static/js/wind.js',
          'app/web/static/js/pipeline-monitor.js',
        ]) {
          assert.ok(fs.existsSync(path.join(REPO_ROOT, rel)), `Missing Class B file ${rel}`);
          const chk = await runSubprocess('node', ['--check', rel]);
          assert.equal(chk.code, 0, `${rel}: ${chk.stderr}`);
        }
      }),
    );

    results.push(
      await runCase('T2-F6-04', { feature: 'F6', tier: 'T2', name: 'Zero Broken <script>/import References to Deleted Class A Files' }, async () => {
        const res = await runSubprocess(pyExe, ['-m', 'pytest', '-q', 'tests/unit/test_api.py', '-k', 'TestLegacyWebStaticAssets']);
        assert.equal(res.code, 0, `${res.stdout}\n${res.stderr}`);
      }),
    );

    results.push(
      await runCase('T2-F6-05', { feature: 'F6', tier: 'T2', name: 'docs/modules/app_web.md Matches Actual Files on Disk' }, async () => {
        const doc = fs.readFileSync(path.join(REPO_ROOT, 'docs/modules/app_web.md'), 'utf8');
        assert.ok(doc.includes(RETIRED_CLOSED_LOOP) && doc.includes(RETIRED_SCRIPT));
        for (const retained of ['app.js', 'wind.js', 'pipeline-monitor.js']) {
          assert.ok(doc.includes(retained), `app_web.md missing retained file ${retained}`);
          assert.ok(fs.existsSync(path.join(REPO_ROOT, 'app/web/static/js', retained)));
        }
      }),
    );

    // =========================================================================
    // F7 Boundaries (5 cases)
    // =========================================================================
    results.push(
      await runCase('T2-F7-01', { feature: 'F7', tier: 'T2', name: 'Zero Broken Internal Relative Links in Modified Docs' }, async () => {
        const docsToCheck = [
          'docs/research-web-ui.md',
          'docs/research-web-ui-phase1-pending.md',
          'docs/modules/app_web.md',
          'docs/research-web-installation.md',
        ];
        const broken = [];
        for (const relDoc of docsToCheck) {
          const fullDoc = path.join(REPO_ROOT, relDoc);
          const text = fs.readFileSync(fullDoc, 'utf8');
          const matches = text.matchAll(/\[[^\]]+\]\(([^)]+)\)/g);
          for (const m of matches) {
            const target = m[1].trim();
            if (!target || target.startsWith('http://') || target.startsWith('https://') || target.startsWith('#')) continue;
            const filePart = target.split('#')[0];
            if (!filePart) continue;
            const resolved = path.resolve(path.dirname(fullDoc), filePart);
            if (!fs.existsSync(resolved)) {
              broken.push(`${relDoc} -> ${target}`);
            }
          }
        }
        assert.deepEqual(broken, [], `Broken relative doc links: ${broken.join(', ')}`);
      }),
    );

    results.push(
      await runCase('T2-F7-02', { feature: 'F7', tier: 'T2', name: 'Zero Forbidden Stale Patterns in Current Docs' }, async () => {
        const currentDocs = [
          'docs/research-web-ui.md',
          'docs/research-web-ui-phase1-pending.md',
          'docs/modules/app_web.md',
          'docs/research-web-installation.md',
        ];
        for (const rel of currentDocs) {
          const content = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
          assert.equal(content.includes('python auto_ingest_service.py'), false, `${rel} contains stale auto_ingest_service.py`);
          assert.equal(content.includes('python view_db.py'), false, `${rel} contains stale view_db.py`);
        }
      }),
    );

    results.push(
      await runCase('T2-F7-03', { feature: 'F7', tier: 'T2', name: 'generate_py_file_index.py --check Passes' }, async () => {
        const res = await runSubprocess('python3', ['scripts/generate_py_file_index.py', '--check']);
        assert.equal(res.code, 0, `${res.stdout}\n${res.stderr}`);
      }),
    );

    results.push(
      await runCase('T2-F7-04', { feature: 'F7', tier: 'T2', name: 'Architecture Map Matches app/research_web/ Modules' }, async () => {
        const mapPath = path.join(REPO_ROOT, 'docs/architecture/research-web/architecture-map.json');
        const mapText = fs.readFileSync(mapPath, 'utf8');
        assert.ok(mapText.includes('/static/shell-dist/{name:path}'), 'architecture-map.json missing /static/shell-dist/{name:path}');
        const baseSha = await resolveMergeBase();
        const archRes = await runSubprocess('node', ['scripts/check_research_architecture.mjs', '--project', '.', '--base', baseSha]);
        assert.equal(archRes.code, 0, `${archRes.stdout}\n${archRes.stderr}`);
      }),
    );

    results.push(
      await runCase('T2-F7-05', { feature: 'F7', tier: 'T2', name: 'Documentation Governance Classifies All Tracked Docs Cleanly' }, async () => {
        const gov = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'docs/documentation-governance.json'), 'utf8'));
        assert.ok(gov && typeof gov === 'object');
        assert.ok(fs.existsSync(path.join(REPO_ROOT, 'docs/research-web-ui-phase1-pending.md')));
        const res = await runSubprocess('node', ['scripts/check_documentation_governance.mjs', '--project', '.']);
        assert.equal(res.code, 0, `${res.stdout}\n${res.stderr}`);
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
  const results = await runTier2();
  printSuiteSummary('tier2', results);
}
