/**
 * Tier 1 E2E Suite: Feature Coverage across F1-F7 (37 cases).
 * Runnable standalone (`node tests/e2e/research_web_phase1_tier1.mjs`) or via runner.
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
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

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

export async function runTier1({ mode = 'all', keepArtifacts = false, sharedBrowser = null } = {}) {
  const out = await createOutputDir({ keepArtifacts, label: 'tier1' });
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
    // F1: Frontend Build, Install, Serving & CSP Chain (5 cases)
    // =========================================================================
    results.push(
      await runCase('T1-F1-01', { feature: 'F1', tier: 'T1', name: 'Wheel/Dist Layout & Manifest Integrity' }, async () => {
        const distDir = path.join(UI_ROOT, 'shell-dist');
        const required = ['shell.js', 'shell.css', 'THIRD_PARTY_LICENSES.md', 'build.json'];
        for (const file of required) {
          const full = path.join(distDir, file);
          assert.ok(fs.existsSync(full), `Missing shell-dist file: ${file}`);
          const stat = fs.statSync(full);
          assert.ok(stat.size > 0 && stat.size <= 8 * 1024 * 1024, `${file} size out of bounds: ${stat.size}`);
        }
        const manifest = JSON.parse(fs.readFileSync(path.join(distDir, 'build.json'), 'utf8'));
        assert.equal(manifest.schema_version, 1);
        assert.match(manifest.source_sha256 || '', /^[a-f0-9]{64}$/);
        assert.ok(manifest.files && typeof manifest.files === 'object', 'manifest.files missing');
        for (const [name, meta] of Object.entries(manifest.files)) {
          const full = path.join(distDir, name);
          assert.ok(fs.existsSync(full), `Manifest references missing file ${name}`);
          const actualHash = sha256File(full);
          const expectedHash = typeof meta === 'string' ? meta : meta?.sha256;
          assert.equal(actualHash, expectedHash, `SHA-256 mismatch for ${name}`);
        }
        const diag = await runSubprocess(pyExe, [
          '-c',
          "import json; from pathlib import Path; from app.research_web.shell_assets import shell_assets_diagnostic; print(json.dumps(shell_assets_diagnostic(Path('app/research_web'))))",
        ]);
        assert.equal(diag.code, 0, diag.stderr);
        const parsed = JSON.parse(diag.stdout.trim());
        assert.equal(parsed.assets_ready, true);
      }),
    );

    results.push(
      await runCase('T1-F1-02', { feature: 'F1', tier: 'T1', name: 'HTTP Serving & Size/Marker Readiness' }, async () => {
        const targetOrigin = modeB ? modeB.origin : modeAOrigin;
        const rootResp = await fetch(`${targetOrigin}/`);
        assert.equal(rootResp.status, 200);
        const rootText = await rootResp.text();
        assert.ok(Buffer.byteLength(rootText, 'utf8') <= MAX_TEXT_DELIVERY_BYTES, 'GET / exceeds 262,144 B');
        assert.ok(rootText.includes('Research Workbench · Research'), 'GET / missing readiness marker');

        const appResp = await fetch(`${targetOrigin}/static/app.mjs`);
        assert.equal(appResp.status, 200);
        const appText = await appResp.text();
        assert.ok(Buffer.byteLength(appText, 'utf8') <= MAX_TEXT_DELIVERY_BYTES, 'app.mjs exceeds 262,144 B');
        assert.ok(appText.includes('const defaultCatalogNames ='), 'app.mjs missing marker');

        for (const asset of ['/static/shell-dist/shell.js', '/static/shell-dist/shell.css']) {
          const res = await fetch(`${targetOrigin}${asset}`);
          assert.equal(res.status, 200, `${asset} returned ${res.status}`);
          const body = await res.text();
          assert.ok(body.length > 0, `${asset} empty`);
        }
      }),
    );

    results.push(
      await runCase('T1-F1-03', { feature: 'F1', tier: 'T1', name: 'Strict CSP & Zero Inline/External Scripts' }, async () => {
        const targetOrigin = modeB ? modeB.origin : modeAOrigin;
        const rootResp = await fetch(`${targetOrigin}/`);
        const csp = rootResp.headers.get('content-security-policy') || '';
        assert.ok(csp.includes("script-src 'self'"), `Missing script-src 'self' in CSP: ${csp}`);
        assert.ok(csp.includes("object-src 'none'"), `Missing object-src 'none' in CSP: ${csp}`);

        const { context, externalAttempts } = await openGuardedContext(browser, targetOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${targetOrigin}/#/market`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          const inlineScripts = await page.evaluate(() =>
            [...document.querySelectorAll('script')].filter((s) => !s.src && s.textContent.trim().length > 0).length,
          );
          assert.equal(inlineScripts, 0, 'Rendered page must have 0 inline script bodies');
          assert.deepEqual(externalAttempts, [], `External network requests attempted: ${externalAttempts.join(', ')}`);
          guards.assertClean('T1-F1-03');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T1-F1-04', { feature: 'F1', tier: 'T1', name: 'Packaging & Installer Sync' }, async () => {
        const pyproject = fs.readFileSync(path.join(REPO_ROOT, 'pyproject.toml'), 'utf8');
        assert.ok(pyproject.includes('/app/research_web/ui_frontend'), 'pyproject.toml must exclude ui_frontend');
        assert.ok(pyproject.includes('/app/research_web/ui/shell-dist/shell.js'), 'pyproject.toml must include shell.js');
        assert.ok(pyproject.includes('/app/research_web/ui/shell-dist/build.json'), 'pyproject.toml must include build.json');

        const setupWeb = fs.readFileSync(path.join(REPO_ROOT, 'scripts/setup_web.py'), 'utf8');
        assert.ok(setupWeb.includes('def build_shell_assets('), 'setup_web.py missing build_shell_assets');
        assert.ok(setupWeb.includes('SHELL_FRONTEND'), 'setup_web.py missing SHELL_FRONTEND reference');

        const pyCheck = await runSubprocess(pyExe, [
          '-c',
          "import scripts.setup_web as s; assert s.SHELL_FRONTEND == 'ui_frontend' and hasattr(s.SetupWebInstaller, 'build_shell_assets'); print('ok')",
        ]);
        assert.equal(pyCheck.code, 0, pyCheck.stderr);
      }),
    );

    results.push(
      await runCase('T1-F1-05', { feature: 'F1', tier: 'T1', name: 'Doctor & Runtime Readiness Endpoints' }, async () => {
        const targetOrigin = modeB ? modeB.origin : modeAOrigin;
        const rtRes = await fetch(`${targetOrigin}/api/research/runtime`);
        assert.equal(rtRes.status, 200);
        const rt = await rtRes.json();
        assert.equal(rt.connected, true);
        assert.equal(rt.health_check_passed, true);

        const residentRes = await fetch(`${targetOrigin}/api/research/resident`);
        assert.equal(residentRes.status, 200);

        const docCheck = await runSubprocess(pyExe, [
          '-c',
          `import json, os, tempfile
from pathlib import Path
with tempfile.TemporaryDirectory() as d:
    os.environ['RESEARCH_DATA_HOME'] = d
    from app.research_web.shell_assets import shell_assets_diagnostic
    diag = shell_assets_diagnostic(Path('app/research_web'))
    assert diag['assets_ready'] is True
    print(json.dumps(diag))`,
        ]);
        assert.equal(docCheck.code, 0, docCheck.stderr);

        const cliDoctor = await runSubprocess(pyExe, ['-m', 'app.cli.main', 'web', 'doctor', '--json']);
        assert.equal(cliDoctor.code, 0, `${cliDoctor.stdout}\n${cliDoctor.stderr}`);
        const doctorJson = JSON.parse(cliDoctor.stdout);
        assert.equal(doctorJson.schema_version, 2);
        assert.equal(typeof doctorJson.ok, 'boolean');
        assert.equal(doctorJson.shell_frontend?.assets_ready, true);
      }),
    );

    // =========================================================================
    // F2: T3-Code Frosted-Glass Visual System & Design Tokens (5 cases)
    // =========================================================================
    results.push(
      await runCase('T1-F2-01', { feature: 'F2', tier: 'T1', name: 'Pre-Paint Theme & Token Bootstrap' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        await context.addInitScript(() => {
          localStorage.setItem('research-web.appearance.v1', 'dark');
          localStorage.setItem('rwb.appearance.glass.v1', 'clear');
        });
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/market`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          const attrs = await page.evaluate(() => ({
            theme: document.documentElement.dataset.theme,
            themePref: document.documentElement.dataset.themePreference,
            glass: document.documentElement.dataset.glass,
            colorScheme: document.documentElement.style.colorScheme,
          }));
          assert.equal(attrs.theme, 'dark');
          assert.equal(attrs.themePref, 'dark');
          assert.equal(attrs.glass, 'clear');
          assert.equal(attrs.colorScheme, 'dark');
          guards.assertClean('T1-F2-01');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T1-F2-02', { feature: 'F2', tier: 'T1', name: 'Frosted-Glass Hierarchy & Hairline Highlights' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/settings/general`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          const styles = await page.evaluate(() => {
            const inspect = (sel) => {
              const el = document.querySelector(sel);
              if (!el) return null;
              const cs = getComputedStyle(el);
              return {
                backdropFilter: cs.backdropFilter,
                backgroundColor: cs.backgroundColor,
                borderRightWidth: cs.borderRightWidth,
                borderBottomWidth: cs.borderBottomWidth,
                borderTopWidth: cs.borderTopWidth,
              };
            };
            return {
              rail: inspect('.primary-rail'),
              sidebar: inspect('#module-secondary-navigation'),
              topbar: inspect('.topbar.rwb-topbar'),
              card: inspect('.rwb-card'),
            };
          });
          assert.match(styles.rail.backdropFilter, /blur\(/, 'PrimaryRail must use backdrop-filter blur');
          assert.match(styles.sidebar.backdropFilter, /blur\(/, 'SecondarySidebar must use backdrop-filter blur');
          assert.match(styles.topbar.backdropFilter, /blur\(/, 'Topbar must use backdrop-filter blur');
          assert.match(styles.card.backdropFilter, /blur\(/, 'GlassCard must use backdrop-filter blur');
          assert.ok(styles.rail.borderRightWidth !== '0px' || styles.card.borderTopWidth !== '0px', 'Hairline border expected');
          guards.assertClean('T1-F2-02');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T1-F2-03', { feature: 'F2', tier: 'T1', name: 'Dense Content Readability & WCAG AA Contrast' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          for (const theme of ['light', 'dark']) {
            await page.goto(`${modeAOrigin}/#/settings/general`, { waitUntil: 'domcontentloaded' });
            await waitForShellReady(page);
            await page.evaluate((t) => window.__RWB_APPEARANCE__.controller.setPreference(t), theme);
            for (const route of ['#/market', '#/reports']) {
              await page.goto(`${modeAOrigin}/${route}`, { waitUntil: 'domcontentloaded' });
              await waitForShellReady(page);
              await page.waitForSelector('#main h1, #main h2');
              const bodyContrast = await measureElementContrast(page, 'body');
              const headingContrast = await measureElementContrast(page, '#main h1, #main h2');
              assert.ok(bodyContrast && bodyContrast.ratio >= 4.5, `${theme} ${route} body contrast ${bodyContrast?.ratio}`);
              assert.ok(headingContrast && headingContrast.ratio >= 4.5, `${theme} ${route} heading contrast ${headingContrast?.ratio}`);
            }
          }
          guards.assertClean('T1-F2-03');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T1-F2-04', { feature: 'F2', tier: 'T1', name: 'Design Token Discipline (check_ui_tokens & var() resolution)' }, async () => {
        const tokenRes = await runSubprocess('node', ['scripts/check_ui_tokens.mjs']);
        assert.equal(tokenRes.code, 0, `${tokenRes.stdout}\n${tokenRes.stderr}`);
        const staticRes = await runSubprocess(pyExe, [
          '-m',
          'pytest',
          '-q',
          'tests/research_web/test_static_delivery.py',
          'tests/research_web/test_shell_assets.py',
        ]);
        assert.equal(staticRes.code, 0, `${staticRes.stdout}\n${staticRes.stderr}`);
      }),
    );

    results.push(
      await runCase('T1-F2-05', { feature: 'F2', tier: 'T1', name: 'Brand Mark Preservation (brand-spec.md)' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/market`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.evaluate(() => window.__RWB_APPEARANCE__.controller.setPreference('light'));
          const lightMeta = await page.evaluate(() => {
            const box = document.querySelector('.brand-mark');
            const img = box?.querySelector('img');
            const boxCs = box ? getComputedStyle(box) : null;
            const imgCs = img ? getComputedStyle(img) : null;
            return {
              src: img?.getAttribute('src'),
              complete: img?.complete,
              naturalWidth: img?.naturalWidth,
              naturalHeight: img?.naturalHeight,
              boxWidth: boxCs?.width,
              boxHeight: boxCs?.height,
              borderTopWidth: boxCs?.borderTopWidth,
              borderRadius: imgCs?.borderRadius,
              boxShadow: imgCs?.boxShadow,
              bg: boxCs?.backgroundColor,
            };
          });
          assert.equal(lightMeta.src, '/static/assets/brand/brand-mark.png');
          assert.equal(lightMeta.complete, true);
          assert.equal(lightMeta.naturalWidth, 108);
          assert.equal(lightMeta.naturalHeight, 120);
          assert.equal(lightMeta.boxWidth, '27px');
          assert.equal(lightMeta.boxHeight, '30px');
          assert.equal(lightMeta.borderTopWidth, '0px');
          assert.equal(lightMeta.borderRadius, '0px');
          assert.equal(lightMeta.boxShadow, 'none');

          await page.evaluate(() => window.__RWB_APPEARANCE__.controller.setPreference('dark'));
          const darkFilter = await page.evaluate(() => getComputedStyle(document.querySelector('.brand-mark img')).filter);
          assert.ok(darkFilter.includes('invert(1)'), `Dark mode brand mark filter must invert: ${darkFilter}`);
          guards.assertClean('T1-F2-05');
        } finally {
          await context.close();
        }
      }),
    );

    // =========================================================================
    // F3: Reusable Base Component Library & Accessibility (5 cases)
    // =========================================================================
    results.push(
      await runCase('T1-F3-01', { feature: 'F3', tier: 'T1', name: 'Button, Badge & Card Primitives' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/settings/local`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.waitForSelector('.rwb-card');
          await page.waitForSelector('.rwb-badge');
          await page.waitForSelector('.rwb-button');
          const primaryBtn = page.locator('.rwb-button[data-variant="primary"]').first();
          const box = await primaryBtn.boundingBox();
          assert.ok(box && box.width >= 44 && box.height >= 32, `Unexpected primary button box: ${JSON.stringify(box)}`);
          await primaryBtn.focus();
          const isFocused = await primaryBtn.evaluate((el) => el === document.activeElement);
          assert.equal(isFocused, true);
          guards.assertClean('T1-F3-01');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T1-F3-02', { feature: 'F3', tier: 'T1', name: 'Form Controls (Field, SecretInput, Select, ToggleSwitch, SegmentedControl)' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/settings/general`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);

          // Select
          await page.selectOption('select[data-appearance-option="glass"]', 'clear');
          assert.equal(await page.locator('html').getAttribute('data-glass'), 'clear');

          // ToggleSwitch
          const motionSwitch = page.locator('#ux-motion-toggle');
          assert.equal(await motionSwitch.getAttribute('role'), 'switch');
          await page.click('label:has(#ux-motion-toggle)');
          assert.equal(await motionSwitch.getAttribute('aria-checked'), 'true');

          // SegmentedControl
          const largeLabel = page.locator('[role="radiogroup"][aria-label="字体缩放"] label:has-text("大号")');
          await largeLabel.click();
          assert.equal(await page.locator('html').getAttribute('data-font-scale'), 'large');

          // Field + SecretInput on Channels tab
          await page.goto(`${modeAOrigin}/#/settings/channels`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.selectOption('#dc-kind', 'webhook');
          const secretInput = page.locator('#dc-secret');
          const toggleSecretBtn = page.locator('.rwb-secret-input button').first();
          assert.equal(await secretInput.getAttribute('type'), 'password');
          assert.equal(await toggleSecretBtn.getAttribute('aria-pressed'), 'false');
          await toggleSecretBtn.click();
          assert.equal(await secretInput.getAttribute('type'), 'text');
          assert.equal(await toggleSecretBtn.getAttribute('aria-pressed'), 'true');
          guards.assertClean('T1-F3-02');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T1-F3-03', { feature: 'F3', tier: 'T1', name: 'Modal/Drawer Focus Trap & Inert Background' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/settings/general`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);

          // Collapsed secondary sidebar sets inert + aria-hidden
          await page.click('[data-collapse-sidebar]');
          await page.waitForSelector('#module-secondary-navigation.collapsed[inert][aria-hidden="true"]', { state: 'attached' });
          await page.click('.topbar .sidebar-reopen[data-toggle-sidebar]');
          await page.waitForFunction(() => !document.querySelector('#module-secondary-navigation')?.hasAttribute('inert'));

          // GlassModal from shell-dist inside same origin
          const modalPassed = await page.evaluate(async () => {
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
            const handle = mountResearchShell(host, { marker: 't1-f3-03' });
            let isOpen = false;
            const renderModal = () => {
              handle.render({
                children: h(
                  'div',
                  null,
                  h(Button, { id: 't1-modal-open', onClick: () => { isOpen = true; renderModal(); } }, 'Open'),
                  h(
                    GlassModal,
                    {
                      title: 'T1 Modal',
                      open: isOpen,
                      onClose: () => { isOpen = false; renderModal(); },
                      footer: h(Button, { id: 't1-modal-close', onClick: () => { isOpen = false; renderModal(); } }, 'Close'),
                    },
                    h('input', { id: 't1-modal-input', type: 'text', defaultValue: 'abc' }),
                  ),
                ),
              });
            };
            renderModal();
            await new Promise((r) => setTimeout(r, 50));
            window.__T1_MODAL_CLEANUP__ = () => { handle.dispose(); host.remove(); };
            return true;
          });
          assert.equal(modalPassed, true);
          const opener = page.locator('#t1-modal-open');
          await opener.focus();
          await opener.click();
          await page.waitForSelector('dialog.rwb-dialog[open][aria-modal="true"]');
          await page.keyboard.press('Tab');
          await page.keyboard.press('Tab');
          const insideDialog = await page.evaluate(() => Boolean(document.activeElement?.closest('dialog.rwb-dialog')));
          assert.equal(insideDialog, true, 'Tab must stay trapped inside GlassModal');
          await page.keyboard.press('Escape');
          await page.waitForFunction(() => !document.querySelector('dialog.rwb-dialog[open]'));
          const restored = await opener.evaluate((el) => el === document.activeElement);
          assert.equal(restored, true, 'Escape must restore focus to opener');
          await page.evaluate(() => window.__T1_MODAL_CLEANUP__());
          guards.assertClean('T1-F3-03');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T1-F3-04', { feature: 'F3', tier: 'T1', name: 'Tabs & Keyboard Navigation' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/settings/general`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.evaluate(async () => {
            const { Tabs, mountResearchShell } = await import('/static/shell-dist/shell.js');
            const REACT_ELEMENT = Symbol.for('react.transitional.element');
            const h = (type, props, ...children) => {
              const p = props ? { ...props } : {};
              if (children.length === 1) p.children = children[0];
              else if (children.length > 1) p.children = children;
              return { $$typeof: REACT_ELEMENT, type, key: p.key ?? null, props: p };
            };
            const host = document.createElement('div');
            document.body.appendChild(host);
            const handle = mountResearchShell(host, { marker: 't1-f3-04' });
            let active = 'a';
            const paint = () => {
              handle.render({
                children: h(Tabs, {
                  label: 'T1 Tabs',
                  orientation: 'horizontal',
                  items: [
                    { value: 'a', label: 'Alpha', panel: h('div', { id: 't1-panel-a' }, 'Panel A') },
                    { value: 'b', label: 'Beta', panel: h('div', { id: 't1-panel-b' }, 'Panel B') },
                    { value: 'c', label: 'Gamma', panel: h('div', { id: 't1-panel-c' }, 'Panel C') },
                  ],
                  value: active,
                  onChange: (v) => { active = v; paint(); },
                }),
              });
            };
            paint();
            await new Promise((r) => setTimeout(r, 50));
            window.__T1_TABS_CLEANUP__ = () => { handle.dispose(); host.remove(); };
          });
          const tabs = page.locator('[role="tablist"][aria-label="T1 Tabs"] [role="tab"]');
          await tabs.first().focus();
          await page.keyboard.press('ArrowRight');
          assert.equal(await tabs.nth(1).getAttribute('aria-selected'), 'true');
          assert.equal(await page.locator('#t1-panel-b').isVisible(), true);
          await page.keyboard.press('End');
          assert.equal(await tabs.nth(2).getAttribute('aria-selected'), 'true');
          await page.keyboard.press('Home');
          assert.equal(await tabs.nth(0).getAttribute('aria-selected'), 'true');
          await page.evaluate(() => window.__T1_TABS_CLEANUP__());
          guards.assertClean('T1-F3-04');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T1-F3-05', { feature: 'F3', tier: 'T1', name: 'StatusBanner & StateView' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/settings/general`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.click('[data-appearance-reset]');
          const banner = page.locator('.appearance-settings .rwb-status');
          await banner.waitFor();
          assert.equal(await banner.getAttribute('role'), 'status');
          assert.ok((await banner.innerText()).trim().length > 0);

          const stateSemantics = await page.evaluate(async () => {
            const { StateView, mountResearchShell } = await import('/static/shell-dist/shell.js');
            const REACT_ELEMENT = Symbol.for('react.transitional.element');
            const h = (type, props) => ({ $$typeof: REACT_ELEMENT, type, key: null, props });
            const host = document.createElement('div');
            document.body.appendChild(host);
            const handle = mountResearchShell(host, { marker: 't1-f3-05' });
            handle.render({
              children: h('div', {
                children: [
                  h(StateView, { variant: 'loading', title: '加载中' }),
                  h(StateView, { variant: 'empty', title: '无记录' }),
                  h(StateView, { variant: 'error', title: '加载失败' }),
                ],
              }),
            });
            const states = await new Promise((resolve) => {
              const check = () => {
                const els = [...host.querySelectorAll('.rwb-state')];
                if (els.length === 3) {
                  resolve(
                    els.map((el) => ({
                      variant: el.dataset.variant,
                      role: el.getAttribute('role'),
                      ariaBusy: el.getAttribute('aria-busy'),
                    })),
                  );
                } else {
                  setTimeout(check, 15);
                }
              };
              check();
            });
            handle.dispose();
            host.remove();
            return states;
          });
          assert.deepEqual(
            stateSemantics.map((s) => [s.variant, s.role]),
            [
              ['loading', 'status'],
              ['empty', null],
              ['error', 'alert'],
            ],
          );
          guards.assertClean('T1-F3-05');
        } finally {
          await context.close();
        }
      }),
    );

    // =========================================================================
    // F4: Core App Shell, Unified Module Navigation & Legacy Compatibility (6 cases)
    // =========================================================================
    results.push(
      await runCase('T1-F4-01', { feature: 'F4', tier: 'T1', name: 'Primary Navigation Routes (13 Modules + Footer)' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/market`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          const expectedHrefs = [
            '#/fingpt',
            '#/claw',
            '#/reports',
            '#/research-bots',
            '#/market',
            '#/assets',
            '#/intel/overview',
            '#/aihot/daily',
            '#/frameworks',
            '#/simulation/etf',
            '#/skills',
            '#/automations',
            '#/operations',
            '#/progress',
            '#/settings/general',
          ];
          for (const href of expectedHrefs) {
            const link = page.locator(`nav[aria-label="产品主导航"] a.rail-link[href="${href}"]`);
            await link.waitFor({ state: 'visible' });
            await link.click();
            await page.waitForFunction(
              (target) =>
                document.querySelector(`nav[aria-label="产品主导航"] a.rail-link[href="${target}"]`)?.getAttribute('aria-current') ===
                'page',
              href,
            );
            const mainText = await page.locator('#main').innerText();
            assert.ok(mainText.trim().length > 0, `#main rendered empty on ${href}`);
          }
          guards.assertClean('T1-F4-01');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T1-F4-02', { feature: 'F4', tier: 'T1', name: 'QA Engine Route Replacement (alphadesk)' }, async () => {
        modeAServer.setState({ qaEnabled: true });
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/qa`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.waitForSelector('nav[aria-label="产品主导航"] a[href="#/qa"][aria-current="page"]');
          await page.waitForSelector('nav[aria-label="产品主导航"] a[href="#/specialist"]');
          assert.equal(await page.locator('nav[aria-label="产品主导航"] a[href="#/fingpt"]').count(), 0);
          await page.waitForSelector('[data-qa-app]', { state: 'attached' });
          guards.assertClean('T1-F4-02');
        } finally {
          modeAServer.setState({ qaEnabled: false });
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T1-F4-03', { feature: 'F4', tier: 'T1', name: 'Secondary Sidebar Collapse & Per-Module Persistence' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/market`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.waitForSelector('#module-secondary-navigation:not(.collapsed)');
          await page.click('[data-collapse-sidebar]');
          await page.waitForSelector('#module-secondary-navigation.collapsed[inert][aria-hidden="true"]', { state: 'attached' });
          await page.waitForSelector('.topbar .sidebar-reopen[data-toggle-sidebar]');
          const stored = await page.evaluate(() => localStorage.getItem('research-web.secondary-navigation.v1.single-user.market'));
          assert.equal(JSON.parse(stored).collapsed, true);

          await page.reload({ waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.waitForSelector('#module-secondary-navigation.collapsed[inert][aria-hidden="true"]', { state: 'attached' });
          await page.click('.topbar .sidebar-reopen[data-toggle-sidebar]');
          await page.waitForSelector('#module-secondary-navigation:not(.collapsed)');
          guards.assertClean('T1-F4-03');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T1-F4-04', { feature: 'F4', tier: 'T1', name: 'Legacy Hash Deep Links & Redirects' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.waitForSelector('nav[aria-label="产品主导航"] a.rail-link[href="#/market"][aria-current="page"]');

          await page.goto(`${modeAOrigin}/#/workbench/chat`, { waitUntil: 'domcontentloaded' });
          await page.waitForFunction(() => window.location.hash.startsWith('#/assets'));

          await page.goto(`${modeAOrigin}/#/settings/account`, { waitUntil: 'domcontentloaded' });
          await page.waitForFunction(() => window.location.hash.startsWith('#/account'));

          await page.goto(`${modeAOrigin}/#/settings?connection=ext_finance_mcp`, { waitUntil: 'domcontentloaded' });
          await page.waitForSelector('[data-settings-section="data"] [data-connection-workbench]');

          await page.goto(`${modeAOrigin}/#/automations`, { waitUntil: 'domcontentloaded' });
          await page.waitForSelector('nav[aria-label="产品主导航"] a[href="#/automations"][aria-current="page"]');
          guards.assertClean('T1-F4-04');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T1-F4-05', { feature: 'F4', tier: 'T1', name: 'Legacy Business DOM Island Preservation' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          const checks = [
            ['#/assets?asset=600519.SH&asset_type=stock', '[data-asset-chart-slot]'],
            ['#/settings/model', '[data-model-profiles-root]'],
            ['#/settings/data', '[data-research-warehouse-root], section[aria-label="研究数据仓库"]'],
            ['#/settings/data', '[data-research-knowledge-root], section[aria-label="研究资料知识库"]'],
          ];
          for (const [hash, sel] of checks) {
            await page.goto(`${modeAOrigin}/${hash}`, { waitUntil: 'domcontentloaded' });
            await waitForShellReady(page);
            await page.waitForSelector(sel, { timeout: 10000 });
          }

          // Native FinGPT iframe mount
          modeAServer.setState({ fingptWorkspace: true });
          const fgCtx = await openGuardedContext(browser, modeAOrigin);
          const fgPage = await fgCtx.context.newPage();
          const fgGuards = attachPageGuards(fgPage);
          try {
            await fgPage.goto(`${modeAOrigin}/#/fingpt`, { waitUntil: 'domcontentloaded' });
            await waitForShellReady(fgPage);
            await fgPage.waitForSelector('iframe.fingpt-native-frame');
            fgGuards.assertClean('T1-F4-05-fingpt');
          } finally {
            modeAServer.setState({ fingptWorkspace: false });
            await fgCtx.context.close();
          }
          guards.assertClean('T1-F4-05');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T1-F4-06', { feature: 'F4', tier: 'T1', name: 'Multiuser Gateway Contract (session.mjs + profile.css)' }, async () => {
        modeAServer.setState({
          multiuserGateway: true,
          account: { id: 'user-2', username: 'bob', display_name: 'Bob', role: 'member', primary: false },
        });
        modeAServer.clearRequests();
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/settings/model`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.waitForSelector('#account-menu-trigger[data-account-trigger]');
          assert.equal(await page.locator('.primary-rail a[href="#/settings/general"]').count(), 0);
          const rootMeta = await page.evaluate(() => ({
            nativeAttr: document.getElementById('app')?.dataset.accountWorkspaceNative,
            primaryAttr: document.documentElement.dataset.rwbPrimary,
          }));
          assert.equal(rootMeta.nativeAttr, '1');
          assert.equal(rootMeta.primaryAttr, 'false');

          const researchReqs = modeAServer.requests().filter((r) => r.path.startsWith('/api/research/'));
          assert.ok(researchReqs.length > 0, 'Expected /api/research/* calls');
          assert.ok(
            researchReqs.every((r) => r.headers['x-rwb-page-user'] === 'user-2'),
            'Every /api/research/* request must carry X-RWB-Page-User header',
          );

          // Check profile.css hides gated links & openai-compatible provider button
          const dataDisplay = await page.evaluate(() => {
            const link = document.querySelector('.secondary-sidebar a[href="#/settings/data"]');
            return link ? getComputedStyle(link).display : null;
          });
          assert.equal(dataDisplay, 'none', 'Non-primary user must hide #/settings/data via profile.css');

          await page.click('[data-mp-action="add"]');
          await page.waitForSelector('[data-mp-provider="deepseek-official"]');
          const providerState = await page.evaluate(() => {
            const compat = document.querySelector('[data-mp-provider="openai-compatible"]');
            const official = document.querySelector('[data-mp-provider="deepseek-official"]');
            return {
              compatPresent: Boolean(compat),
              compatDisplay: compat ? getComputedStyle(compat).display : null,
              compatDisabled: compat ? compat.disabled : null,
              compatAriaHidden: compat?.getAttribute('aria-hidden') ?? null,
              compatTabIndex: compat ? compat.tabIndex : null,
              officialDisplay: official ? getComputedStyle(official).display : null,
              officialDisabled: official ? official.disabled : null,
            };
          });
          assert.equal(providerState.compatPresent, true);
          assert.equal(providerState.compatDisplay, 'none', 'Multiuser profile.css must hide openai-compatible button');
          assert.equal(providerState.compatDisabled, true, 'Multiuser session.mjs must disable openai-compatible button');
          assert.equal(providerState.compatAriaHidden, 'true');
          assert.equal(providerState.compatTabIndex, -1);
          assert.notEqual(providerState.officialDisplay, 'none');
          assert.equal(providerState.officialDisabled, false);
          await page.fill('[data-mp-search]', 'openai');
          await page.press('[data-mp-search]', 'Enter');
          assert.equal(await page.locator('#settings-form').count(), 0, 'Enter search for openai must not open #settings-form');
          guards.assertClean('T1-F4-06');
        } finally {
          modeAServer.setState({ multiuserGateway: false, account: null });
          await context.close();
        }
      }),
    );

    // =========================================================================
    // F5: Refactored Settings Workbench & Backend Flows (6 cases)
    // =========================================================================
    results.push(
      await runCase('T1-F5-01', { feature: 'F5', tier: 'T1', name: 'Settings General (Theme, Glass, Motion, Density)' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/settings/general`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.click('.appearance-option:has([data-theme-option][value="dark"])');
          await page.selectOption('select[data-appearance-option="glass"]', 'solid');
          await page.selectOption('select[data-appearance-option="motion"]', 'reduced');
          await page.selectOption('select[data-appearance-option="density"]', 'compact');
          await page.reload({ waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          const ds = await page.evaluate(() => ({ ...document.documentElement.dataset }));
          assert.equal(ds.theme, 'dark');
          assert.equal(ds.glass, 'solid');
          assert.equal(ds.motion, 'reduced');
          assert.equal(ds.density, 'compact');
          assert.equal(await page.locator('#ux-motion-toggle').getAttribute('aria-checked'), 'true');
          guards.assertClean('T1-F5-01');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T1-F5-02', { feature: 'F5', tier: 'T1', name: 'Settings Model Profiles & Runtime Diagnostics' }, async () => {
        const targetOrigin = modeB ? modeB.origin : modeAOrigin;
        const { context } = await openGuardedContext(browser, targetOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${targetOrigin}/#/settings/model`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.waitForFunction(
            () => {
              const t = document.querySelector('.rwb-runtime-diagnostics')?.textContent || '';
              return t.includes('deepseek-official') && t.includes('0.9.42');
            },
            null,
            { timeout: 10000 },
          );
          const diagText = await page.locator('.rwb-runtime-diagnostics').innerText();
          assert.ok(diagText.includes('deepseek-official') && diagText.includes('0.9.42'), `Unexpected runtime diag: ${diagText}`);

          // Create non-active profile
          await page.click('[data-mp-action="add"]');
          await page.click('[data-mp-provider="deepseek-official"]');
          await page.fill('#connection-name', 'E2E Tier1 Profile');
          await page.selectOption('#settings-model', 'deepseek-reasoner');
          await page.fill('#api-key', 'sk-tier1-secret-1234');
          await page.click('#settings-form button[type="submit"]');
          await page.waitForFunction(() => document.body.innerText.includes('E2E Tier1 Profile'));

          // Edit name & verify #api-key clears
          await page.locator('.mp-card', { hasText: 'E2E Tier1 Profile' }).locator('[data-mp-action="edit"]').click();
          await page.fill('#connection-name', 'E2E Tier1 Profile v2');
          await page.fill('#api-key', 'sk-tier1-secret-5678');
          await page.click('#settings-form button[type="submit"]');
          assert.equal(await page.locator('#api-key').count() === 0 || (await page.inputValue('#api-key')) === '', true);
          await page.waitForFunction(() => document.body.innerText.includes('E2E Tier1 Profile v2'));

          // Activate new profile, create a disposable inactive profile, archive it unconditionally, then run [data-model-test]
          await page.locator('.mp-card', { hasText: 'E2E Tier1 Profile v2' }).locator('[data-mp-action="activate"]').click();
          await page.waitForFunction(() => {
            const cards = [...document.querySelectorAll('.mp-card')];
            return cards.some((c) => c.textContent.includes('E2E Tier1 Profile v2') && c.classList.contains('is-active'));
          });

          await page.click('[data-mp-action="add"]');
          await page.click('[data-mp-provider="deepseek-official"]');
          await page.fill('#connection-name', 'E2E Tier1 Disposable');
          await page.selectOption('#settings-model', 'deepseek-chat');
          await page.fill('#api-key', 'sk-tier1-disposable-1234');
          await page.click('#settings-form button[type="submit"]');
          await page.waitForFunction(() => document.body.innerText.includes('E2E Tier1 Disposable'));

          const disposableCard = page.locator('.mp-card', { hasText: 'E2E Tier1 Disposable' });
          assert.equal(await disposableCard.count(), 1, 'Disposable inactive profile must exist before archival');
          const beforeCount = await page.locator('.mp-card').count();
          page.once('dialog', (d) => d.accept());
          await disposableCard.locator('details.mp-more summary').click();
          await disposableCard.locator('[data-mp-action="archive"]').click();
          await page.waitForFunction((prev) => document.querySelectorAll('.mp-card').length === prev - 1, beforeCount);
          assert.equal(await page.locator('.mp-card', { hasText: 'E2E Tier1 Disposable' }).count(), 0);

          // Open diagnostics and run [data-model-test]
          await page.locator('.mp-card', { hasText: 'E2E Tier1 Profile v2' }).locator('[data-mp-action="edit"]').click();
          await page.evaluate(() => {
            const det = document.querySelector('[data-mp-diagnostics]');
            if (det) det.open = true;
          });
          await page.click('[data-model-test]');
          await page.waitForFunction(() => document.querySelector('[data-mp-feedback]')?.textContent?.includes('已收到真实生成的最终文本'));
          await page.click('[data-mp-action="back"]');
          guards.assertClean('T1-F5-02');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T1-F5-03', { feature: 'F5', tier: 'T1', name: 'Settings Data (ext_finance_mcp, Warehouse & WeKnora)' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/settings/data?connection=ext_finance_mcp`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.waitForSelector('section[aria-label="研究数据仓库"]');
          await page.waitForSelector('section[aria-label="研究资料知识库"]');
          await page.waitForSelector('[data-connection-config="ext_finance_mcp"] input[name="api_key"]');
          await page.fill('[data-connection-config="ext_finance_mcp"] input[name="api_key"]', 't1-mcp-secret-xyz');
          await page.click('[data-connection-config="ext_finance_mcp"] button[type="submit"]');
          await page.waitForFunction(() => !document.body.innerText.includes('t1-mcp-secret-xyz'));

          await page.reload({ waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          const inputVal = await page.inputValue('[data-connection-config="ext_finance_mcp"] input[name="api_key"]');
          assert.equal(inputVal, '', 'Secret must never be echoed back after reload');

          // Warehouse save
          await page.fill('[data-warehouse-profile] input[name="database"]', 'rwb_market_t1');
          await page.click('[data-warehouse-profile] button[type="submit"]');
          await page.waitForFunction(() => document.querySelector('[data-warehouse-initialize]') !== null);

          // WeKnora panel loaded
          await page.waitForSelector('[data-knowledge-login]');
          guards.assertClean('T1-F5-03');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T1-F5-04', { feature: 'F5', tier: 'T1', name: 'Settings Local (Tabbit CLI & Auto-Probe)' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/settings/local`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.waitForSelector('[data-local-integrations-console]');
          await page.waitForSelector('#tabbit-settings-form');
          assert.equal(await page.locator('details.local-tabbit-details').count(), 0, 'Tabbit CLI must be elevated out of <details>');

          // Office auto-probe consent flow (enable immediately, then confirm disable)
          await page.click('[data-office-auto-consent="all"]');
          await page.waitForFunction(() => document.body.innerText.includes('Office 自动验证 · 已开启'));
          await page.click('[data-office-auto-consent="all"]');
          await page.waitForSelector('[data-office-auto-confirmed="true"]');
          await page.click('[data-office-auto-cancel]');

          // Tabbit PUT
          await page.click('#tabbit-settings-form input[name="web_fetch_enabled"]');
          await page.click('#tabbit-settings-form button[type="submit"]');
          await page.waitForFunction(() => document.body.innerText.includes('重启 Runtime'));
          guards.assertClean('T1-F5-04');
        } finally {
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T1-F5-05', { feature: 'F5', tier: 'T1', name: 'Delivery Channels, Chart Prefs, Operations & Discovery Status' }, async () => {
        modeAServer.setState({
          account: { id: 'admin-1', username: 'alice', role: 'admin', primary: true },
          discoveryMode: 'multiuser',
        });
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          // Channels + Chart Prefs
          await page.goto(`${modeAOrigin}/#/settings/channels`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.fill('#dc-name', 'T1 交付测试');
          await page.selectOption('#dc-kind', 'webhook');
          await page.fill('#dc-endpoint', 'https://hooks.example.com/t1');
          await page.fill('#dc-secret', 'sec-t1');
          await page.click('[data-settings-delivery-channel-form] button[type="submit"]');
          await page.waitForFunction(() => document.querySelector('.rwb-channel-list')?.textContent?.includes('T1 交付测试'));

          await page.click('[data-chart-panel="rsi"]');
          await page.click('[data-chart-preferences-form] button[type="submit"]');
          await page.waitForFunction(() => document.body.innerText.includes('版本 r2'));

          // Operations
          await page.goto(`${modeAOrigin}/#/operations`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          await page.waitForSelector('[data-rwb-react-operations="true"] .rwb-ops-metrics-grid');
          assert.ok((await page.locator('#main').innerText()).includes('12,450'));

          // Discovery status in multiuser mode
          await page.goto(`${modeAOrigin}/#/settings/general`, { waitUntil: 'domcontentloaded' });
          await page.waitForFunction(() =>
            document.querySelector('.rwb-discovery-diagnostics')?.textContent?.includes('多用户网关模式'),
          );
          guards.assertClean('T1-F5-05');
        } finally {
          modeAServer.setState({ account: null, discoveryMode: 'standalone' });
          await context.close();
        }
      }),
    );

    results.push(
      await runCase('T1-F5-06', { feature: 'F5', tier: 'T1', name: 'Pending-Confirmation Checklist Visibility' }, async () => {
        const { context } = await openGuardedContext(browser, modeAOrigin);
        const page = await context.newPage();
        const guards = attachPageGuards(page);
        try {
          await page.goto(`${modeAOrigin}/#/settings/docs`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          const text = await page.locator('#main').innerText();
          assert.ok(text.includes('research-web-ui-phase1-pending.md'), 'Docs tab must surface pending checklist doc');

          await page.goto(`${modeAOrigin}/#/settings/channels`, { waitUntil: 'domcontentloaded' });
          await waitForShellReady(page);
          const chText = await page.locator('.rwb-delivery-channels-card').innerText();
          assert.ok(chText.includes('新增') || chText.includes('编辑'), 'Channels must honestly reflect supported actions');
          guards.assertClean('T1-F5-06');
        } finally {
          await context.close();
        }
      }),
    );

    // =========================================================================
    // F6: Phase 4 Complete Retirement of Legacy Web UI & Desktop Assets (5 cases)
    // =========================================================================
    results.push(
      await runCase('T1-F6-01', { feature: 'F6', tier: 'T1', name: 'Retired Legacy Web & Desktop Directories Removed' }, async () => {
        const retiredDirs = [
          path.join(REPO_ROOT, 'app', 'web'),
          path.join(REPO_ROOT, 'src' + '-tauri'),
          path.join(REPO_ROOT, 'desktop'),
          path.join(REPO_ROOT, 'scripts', 'desktop'),
          path.join(REPO_ROOT, 'pnpm' + '-lock.yaml'),
        ];
        for (const target of retiredDirs) {
          assert.equal(fs.existsSync(target), false, `Retired path must not exist: ${path.relative(REPO_ROOT, target)}`);
        }
      }),
    );

    results.push(
      await runCase('T1-F6-02', { feature: 'F6', tier: 'T1', name: 'Zero Dangling References to Retired Assets' }, async () => {
        const scanRoots = ['app/api', 'app/research_web', 'scripts', 'tests'];
        const excludedFiles = new Set([
          path.resolve(REPO_ROOT, 'tests/e2e/alphafoundry_fixture.mjs'),
          path.resolve(REPO_ROOT, 'tests/javascript/incremental_validation_skill.test.mjs'),
        ]);
        const retiredTokens = [
          'NoCacheStatic' + 'Files',
          'desktop_' + 'shell',
          'legacy_fingpt_' + 'cutover.test',
          'asset_search_playwright_' + 'core',
          'verify-placeholder-' + 'test',
          'app/' + 'web',
          'src-' + 'tauri',
          'scripts/' + 'desktop',
          'desktop-' + 'verify',
          'desktop-' + 'release',
          'pnpm-' + 'lock',
        ];
        const hits = [];
        const walk = (dir) => {
          if (!fs.existsSync(dir)) return;
          for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            if (['__pycache__', 'node_modules', 'shell-dist', 'qa-dist'].includes(entry.name)) continue;
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (/\.(py|js|mjs|ts|tsx|html|css|sh)$/.test(entry.name)) {
              const resolved = path.resolve(full);
              if (excludedFiles.has(resolved)) continue;
              const content = fs.readFileSync(full, 'utf8');
              for (const needle of retiredTokens) {
                if (content.includes(needle)) {
                  hits.push(`${path.relative(REPO_ROOT, full)}:${needle}`);
                }
              }
            }
          }
        };
        for (const root of scanRoots) walk(path.join(REPO_ROOT, root));
        assert.deepEqual(hits, [], `Dangling references found: ${hits.join(', ')}`);
      }),
    );

    results.push(
      await runCase('T1-F6-03', { feature: 'F6', tier: 'T1', name: 'API Entry (app/api/main.py) Serves /health & /_version and Retires / & /static' }, async () => {
        const check = await runSubprocess(pyExe, [
          '-c',
          `from fastapi.testclient import TestClient
from app.api.main import app

client = TestClient(app)
h = client.get('/health')
assert h.status_code == 200 and h.json()['status'] == 'ok'
v = client.get('/_version')
assert v.status_code == 200 and 'startup_ts' in v.json()
assert client.get('/').status_code == 404
assert client.get('/static/js/app.js').status_code == 404
print('ok')`,
        ]);
        assert.equal(check.code, 0, `${check.stdout}\n${check.stderr}`);
      }),
    );

    results.push(
      await runCase('T1-F6-04', { feature: 'F6', tier: 'T1', name: 'Retired Route & CI Scope Unit Contract Suites Pass' }, async () => {
        const pyRes = await runSubprocess(pyExe, [
          '-m',
          'pytest',
          '-q',
          'tests/unit/test_api.py',
          'tests/unit/test_ci_scope.py',
        ]);
        assert.equal(pyRes.code, 0, `${pyRes.stdout}\n${pyRes.stderr}`);
      }),
    );

    results.push(
      await runCase('T1-F6-05', { feature: 'F6', tier: 'T1', name: 'Desktop Workflows, Scripts & Dependencies Completely Retired' }, async () => {
        for (const wf of ['desktop' + '-verify.yml', 'desktop' + '-release.yml']) {
          assert.equal(fs.existsSync(path.join(REPO_ROOT, '.github/workflows', wf)), false, `Retired workflow still present: ${wf}`);
        }
        const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
        assert.equal(pkg.name, 'research-workbench');
        const desktopScripts = Object.keys(pkg.scripts || {}).filter((k) => k === 'tauri' || k.startsWith('desktop:'));
        assert.deepEqual(desktopScripts, [], `Unexpected desktop scripts in package.json: ${desktopScripts.join(', ')}`);
        const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
        const tauriDeps = Object.keys(deps).filter((k) => k.startsWith('@tauri-apps/'));
        assert.deepEqual(tauriDeps, [], `Unexpected Tauri deps in package.json: ${tauriDeps.join(', ')}`);
        const docSyncSource = fs.readFileSync(path.join(REPO_ROOT, 'scripts/check_doc_sync.py'), 'utf8');
        assert.equal(docSyncSource.includes('app/' + 'web'), false, 'check_doc_sync.py must not retain retired app web rule');
      }),
    );

    // =========================================================================
    // F7: Documentation & Governance Sync (5 cases)
    // =========================================================================
    results.push(
      await runCase('T1-F7-01', { feature: 'F7', tier: 'T1', name: 'docs/research-web-ui.md Architecture Sync' }, async () => {
        const doc = fs.readFileSync(path.join(REPO_ROOT, 'docs/research-web-ui.md'), 'utf8');
        assert.equal(doc.includes('不依赖前端构建工具，不新增第三方包'), false, 'Stale no-build phrase must be removed');
        assert.ok(doc.includes('ui_frontend'), 'Must document ui_frontend');
        assert.ok(doc.includes('shell-dist'), 'Must document shell-dist');
      }),
    );

    results.push(
      await runCase('T1-F7-02', { feature: 'F7', tier: 'T1', name: 'docs/modules/app_web.md Phase 4 Complete Retirement Record' }, async () => {
        const doc = fs.readFileSync(path.join(REPO_ROOT, 'docs/modules/app_web.md'), 'utf8');
        assert.ok(doc.includes('已整体退役'), 'app_web.md must record complete retirement (已整体退役)');
        assert.ok(doc.includes('Phase 4'), 'app_web.md must document Phase 4 retirement');
        assert.ok(doc.includes('22 -> 0'), 'app_web.md must record 22 -> 0 final file removal');
        assert.ok(doc.includes('2026-12-03'), 'app_web.md must record retirement date 2026-12-03');
        assert.ok(doc.includes('app/api/main.py'), 'app_web.md must record app/api/main.py UI route retirement');
        assert.equal(fs.existsSync(path.join(REPO_ROOT, 'app', 'web')), false, 'Retired app web directory must be absent');
      }),
    );

    results.push(
      await runCase('T1-F7-03', { feature: 'F7', tier: 'T1', name: 'Installation & Architecture Docs Sync' }, async () => {
        const inst = fs.readFileSync(path.join(REPO_ROOT, 'docs/research-web-installation.md'), 'utf8');
        assert.ok(inst.includes('--runtime docker') && inst.includes('--runtime native'), 'Missing runtime flags');
        assert.ok(inst.includes('rwb web doctor'), 'Missing rwb web doctor');
        assert.ok(inst.includes('shell-dist'), 'Missing shell-dist install docs');
        const arch = fs.readFileSync(path.join(REPO_ROOT, 'docs/ARCHITECTURE.md'), 'utf8');
        assert.ok(arch.includes('ui_frontend') || arch.includes('shell-dist'), 'ARCHITECTURE.md missing UI Phase 1 sync');
        const devMap = fs.readFileSync(path.join(REPO_ROOT, 'docs/DEVELOPMENT_MAP.md'), 'utf8');
        assert.ok(devMap.includes('ui_frontend') || devMap.includes('shell-dist'), 'DEVELOPMENT_MAP.md missing UI Phase 1 sync');
      }),
    );

    results.push(
      await runCase('T1-F7-04', { feature: 'F7', tier: 'T1', name: 'Documentation Governance Gate' }, async () => {
        const gov = await runSubprocess('node', ['scripts/check_documentation_governance.mjs', '--project', '.']);
        assert.equal(gov.code, 0, `${gov.stdout}\n${gov.stderr}`);
        const jsGov = await runSubprocess('node', ['--test', 'tests/javascript/documentation_governance.test.mjs']);
        assert.equal(jsGov.code, 0, `${jsGov.stdout}\n${jsGov.stderr}`);
      }),
    );

    results.push(
      await runCase('T1-F7-05', { feature: 'F7', tier: 'T1', name: 'Doc Sync & Architecture Map Gate' }, async () => {
        const baseSha = await resolveMergeBase();
        const docSync = await runSubprocess(pyExe, ['scripts/check_doc_sync.py', '--project', '.', '--base', baseSha]);
        assert.equal(docSync.code, 0, `${docSync.stdout}\n${docSync.stderr}`);
        const archCheck = await runSubprocess('node', ['scripts/check_research_architecture.mjs', '--project', '.', '--base', baseSha]);
        assert.equal(archCheck.code, 0, `${archCheck.stdout}\n${archCheck.stderr}`);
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
  const results = await runTier1();
  printSuiteSummary('tier1', results);
}
