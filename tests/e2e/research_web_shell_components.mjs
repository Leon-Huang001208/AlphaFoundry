import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const uiDir = path.join(rootDir, 'app/research_web/ui');
const outputDir = path.resolve(process.env.RWB_SHELL_COMPONENTS_OUTPUT || path.join(rootDir, 'logs/shell-components-e2e'));
await mkdir(outputDir, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

const HARNESS_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <title>Shell Components Harness</title>
  <script src="/static/theme.js"></script>
  <link rel="stylesheet" href="/static/tokens.css">
  <link rel="stylesheet" href="/static/appearance.css">
  <link rel="stylesheet" href="/static/shell-dist/shell.css">
</head>
<body>
  <div id="mount" style="padding:24px;max-width:960px;margin:0 auto;"></div>
  <script type="module" src="/harness.mjs"></script>
</body>
</html>`;

const HARNESS_MJS = `import {
  Badge, Button, Field, GlassCard, GlassModal, GlassSurface, SecretInput,
  SegmentedControl, Select, StateView, StatusBanner, Tabs, ToggleSwitch,
  createWorkbench, mountResearchShell,
} from '/static/shell-dist/shell.js';

const REACT_ELEMENT = Symbol.for('react.transitional.element');
const h = (type, props, ...children) => {
  const p = props ? { ...props } : {};
  if (children.length === 1) p.children = children[0];
  else if (children.length > 1) p.children = children;
  return { $$typeof: REACT_ELEMENT, type, key: p.key ?? null, props: p };
};

const state = {
  modalOpen: false,
  lockedModalOpen: false,
  tab: 'general',
  segment: 'frosted',
  switchChecked: false,
  bannerVisible: true,
  formSubmitted: 0,
};

const mountNode = document.getElementById('mount');
const handle = mountResearchShell(mountNode, { marker: 'e2e-harness' });

function render() {
  handle.render({
    children: h(
      'div',
      { style: { display: 'grid', gap: '16px' } },
      h(
        GlassSurface,
        { elevation: 'raised', interactive: true, className: 'harness-surface' },
        h(
          GlassCard,
          {
            title: '组件库验收面板',
            subtitle: '覆盖全部 13 个基础组件',
            glass: true,
            elevated: true,
            actions: h(Badge, { tone: 'success' }, '就绪'),
            footer: h(Button, { id: 'open-modal', variant: 'primary', onClick: () => { state.modalOpen = true; render(); } }, '打开弹窗'),
          },
          h(
            'form',
            { onSubmit: (e) => { e.preventDefault(); state.formSubmitted += 1; render(); } },
            h(
              Field,
              { id: 'secret-field', label: 'API 密钥', description: '仅本地保存', error: '需要校验密钥', required: true },
              (attrs) => h(SecretInput, { ...attrs, defaultValue: 'demo-secret' }),
            ),
            h(
              Select,
              { id: 'demo-select', className: 'custom-select', defaultValue: 'frosted', 'aria-label': '玻璃选择' },
              h('option', { value: 'frosted' }, '磨砂'),
              h('option', { value: 'solid' }, '不透明'),
            ),
            h(ToggleSwitch, {
              id: 'demo-switch',
              label: '高对比度开关',
              description: 'Enter 或 Space 切换',
              checked: state.switchChecked,
              onChange: (e) => { state.switchChecked = e.target.checked; render(); },
            }),
            h(SegmentedControl, {
              label: '层级分段',
              options: [
                { value: 'frosted', label: '磨砂' },
                { value: 'disabled-opt', label: '禁用项', disabled: true },
                { value: 'clear', label: '通透' },
              ],
              value: state.segment,
              onChange: (val) => { state.segment = val; render(); },
            }),
          ),
        ),
      ),
      h(Tabs, {
        label: '测试标签',
        orientation: 'vertical',
        items: [
          { value: 'general', label: '概览', panel: h('div', { id: 'panel-general' }, '概览面板') },
          { value: 'locked', label: '锁定', disabled: true, panel: h('div', { id: 'panel-locked' }, '锁定面板') },
          { value: 'advanced', label: '高级', panel: h('div', { id: 'panel-advanced' }, '高级面板') },
        ],
        value: state.tab,
        onChange: (val) => { state.tab = val; render(); },
      }),
      state.bannerVisible
        ? h(StatusBanner, { tone: 'warning', title: '提示', onDismiss: () => { state.bannerVisible = false; render(); } }, '存在待处理状态')
        : null,
      h(StateView, { title: '正在加载', variant: 'loading', action: h(Button, { size: 'sm' }, '重试') }),
      h(
        GlassModal,
        {
          title: '模态验证框',
          open: state.modalOpen,
          size: 'md',
          onClose: () => { state.modalOpen = false; render(); },
          footer: h(Button, { id: 'modal-done', variant: 'primary', onClick: () => { state.modalOpen = false; render(); } }, '完成'),
        },
        h(Field, { id: 'modal-input', label: '输入项' }, (attrs) => h('input', { ...attrs, type: 'text', defaultValue: 'abc' })),
      ),
      h(
        GlassModal,
        {
          title: '锁定模态框',
          open: state.lockedModalOpen,
          closeOnEscape: false,
          onClose: () => { state.lockedModalOpen = false; render(); },
        },
        h('p', null, 'Escape 不应关闭此弹窗'),
      ),
    ),
  });
  window.__HARNESS_STATE__ = state;
}

render();
window.__TEST_LOCKED_MODAL__ = (open) => { state.lockedModalOpen = open; render(); };
window.__TEST_WORKBENCH_NOOP_PAINT__ = () => {
  const wbHost = document.createElement('div');
  document.body.appendChild(wbHost);
  const wb = createWorkbench(wbHost);
  const baseProps = {
    className: 'app-shell',
    topbar: '<header class="topbar">one</header>',
    rail: { page: 'skills', links: [], accountTrigger: '', progressIcon: '', searchIcon: '', settingsIcon: '' },
    sidebar: '',
    page: '<button type="button" id="wb-focus-btn">Keep Focus</button>',
    context: '',
    overlays: '',
    preserveFinGPT: false,
    appearance: null,
  };
  wb.paint(baseProps);
  const btn = wbHost.querySelector('#wb-focus-btn');
  btn.focus();
  wb.paint({ ...baseProps, topbar: '<header class="topbar">two</header>' });
  const preserved = document.activeElement === btn && wbHost.querySelector('#wb-focus-btn') === btn;
  wb.paint({ ...baseProps, page: '<div id="wb-next-page">Changed</div>' });
  const updated = wbHost.querySelector('#wb-next-page')?.textContent === 'Changed';
  wbHost.remove();
  return { preserved, updated };
};
window.__HARNESS_READY__ = true;
`;

const errors = [];
const consoleErrors = [];
const external = [];

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/harness.html') {
      res.writeHead(200, {
        'content-type': MIME['.html'],
        'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';",
      });
      res.end(HARNESS_HTML);
      return;
    }
    if (url.pathname === '/harness.mjs') {
      res.writeHead(200, { 'content-type': MIME['.mjs'] });
      res.end(HARNESS_MJS);
      return;
    }
    if (url.pathname.startsWith('/static/')) {
      const rel = url.pathname.slice('/static/'.length);
      const file = path.resolve(uiDir, rel);
      if (!file.startsWith(uiDir + path.sep)) {
        res.writeHead(403);
        res.end('forbidden');
        return;
      }
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
      res.end(body);
      return;
    }
    res.writeHead(404);
    res.end('not found');
  } catch (err) {
    errors.push(err.message);
    res.writeHead(500);
    res.end('error');
  }
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;

try {
  const pwPath = process.env.PLAYWRIGHT_CORE_PATH || '/Users/leon/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.mjs';
  const { chromium } = await import(pathToFileURL(pwPath).href);
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  });

  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
  await context.route('**/*', async (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== origin) {
      external.push(u.origin);
      await route.abort();
      return;
    }
    await route.continue();
  });

  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  await page.goto(`${origin}/harness.html`);
  await page.waitForFunction(() => window.__HARNESS_READY__ === true);

  // Frosted surface & card backdrop-filter
  assert.match(await page.locator('.rwb-shell-surface').evaluate((el) => getComputedStyle(el).backdropFilter), /blur/);
  assert.match(await page.locator('.rwb-card').evaluate((el) => getComputedStyle(el).backdropFilter), /blur/);

  // Solid glass mode disables blur
  await page.evaluate(() => window.__RWB_APPEARANCE__.appearance.set('glass', 'solid'));
  assert.equal(await page.locator('.rwb-shell-surface').evaluate((el) => getComputedStyle(el).backdropFilter), 'none');
  await page.evaluate(() => window.__RWB_APPEARANCE__.appearance.set('glass', 'frosted'));

  // SecretInput toggle
  const secretField = page.locator('#secret-field');
  const secretBtn = page.locator('.rwb-secret-input button');
  assert.equal(await secretField.getAttribute('type'), 'password');
  assert.equal(await secretBtn.getAttribute('aria-pressed'), 'false');
  await secretBtn.click();
  assert.equal(await secretField.getAttribute('type'), 'text');
  assert.equal(await secretBtn.getAttribute('aria-pressed'), 'true');
  assert.equal(await secretField.getAttribute('aria-describedby'), 'secret-field-description secret-field-error');

  // ToggleSwitch Space & Enter without form submission
  const toggle = page.locator('#demo-switch');
  await toggle.focus();
  await page.keyboard.press('Space');
  assert.equal(await toggle.getAttribute('aria-checked'), 'true');
  await page.keyboard.press('Enter');
  assert.equal(await toggle.getAttribute('aria-checked'), 'false');
  assert.equal(await page.evaluate(() => window.__HARNESS_STATE__.formSubmitted), 0);

  // SegmentedControl skips disabled option
  const segRadios = page.locator('.rwb-segments input[type="radio"]');
  await segRadios.first().focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.evaluate(() => window.__HARNESS_STATE__.segment), 'clear');

  // Tabs skips disabled tab (vertical orientation uses ArrowDown)
  const tabs = page.locator('.rwb-tabs [role="tab"]');
  await tabs.first().focus();
  await page.keyboard.press('ArrowDown');
  assert.equal(await tabs.nth(2).getAttribute('aria-selected'), 'true');
  assert.equal(await page.locator('#panel-advanced').isVisible(), true);

  // Desktop vertical tabs has 2 grid columns
  assert.equal(
    await page.locator('.rwb-tabs').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length),
    2,
  );

  // Workbench preserves #main .page-content DOM & focus when page HTML is unchanged, and updates when page changes
  assert.deepEqual(await page.evaluate(() => window.__TEST_WORKBENCH_NOOP_PAINT__()), { preserved: true, updated: true });

  // GlassModal: showModal(), backdropFilter, Tab trap, Escape + focus restoration, backdrop click close
  const openModalBtn = page.locator('#open-modal');
  await openModalBtn.focus();
  await openModalBtn.click();
  const dialog = page.locator('dialog.rwb-dialog').first();
  await dialog.waitFor({ state: 'visible' });
  assert.equal(await dialog.evaluate((el) => el.open && getComputedStyle(el).backdropFilter), await dialog.evaluate((el) => getComputedStyle(el).backdropFilter));
  assert.match(await dialog.evaluate((el) => getComputedStyle(el).backdropFilter), /blur/);

  // Focus starts inside dialog (close button), Shift+Tab wraps to last (#modal-done), Tab wraps back to close button
  assert.equal(await page.evaluate(() => document.activeElement?.closest('dialog') !== null), true);
  await page.keyboard.press('Shift+Tab');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'modal-done');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), '关闭');

  // Escape closes and restores focus to #open-modal
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'open-modal');

  // Reopen & backdrop click closes and restores focus
  await openModalBtn.click();
  await dialog.waitFor({ state: 'visible' });
  await page.mouse.click(4, 4);
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'open-modal');

  // GlassModal with closeOnEscape=false stays open on Escape
  await page.evaluate(() => window.__TEST_LOCKED_MODAL__(true));
  const lockedDialog = page.locator('dialog.rwb-dialog').nth(1);
  await lockedDialog.waitFor({ state: 'visible' });
  await page.keyboard.press('Escape');
  assert.equal(await lockedDialog.evaluate((el) => el.open), true);
  await page.evaluate(() => window.__TEST_LOCKED_MODAL__(false));
  await lockedDialog.waitFor({ state: 'hidden' });

  // StatusBanner dismiss & StateView aria-busy
  assert.equal(await page.locator('.rwb-state').getAttribute('aria-busy'), 'true');
  await page.locator('.rwb-status-actions button').click();
  assert.equal(await page.locator('.rwb-status').count(), 0);

  // Reduced motion
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await openModalBtn.evaluate((el) => getComputedStyle(el).transitionDuration), '0s');

  // Coarse pointer 44px touch targets
  const touchContext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const touchPage = await touchContext.newPage();
  touchPage.on('pageerror', (e) => errors.push(e.message));
  await touchPage.goto(`${origin}/harness.html`);
  await touchPage.waitForFunction(() => window.__HARNESS_READY__ === true);
  for (const selector of ['#open-modal', '#demo-select', '.rwb-tabs [role="tab"]', '.rwb-segments span', '.rwb-toggle']) {
    const box = await touchPage.locator(selector).first().boundingBox();
    assert.ok(box && box.height >= 44, `${selector} coarse height ${box?.height} < 44`);
  }
  assert.equal(
    await touchPage.locator('.rwb-tabs').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length),
    1,
  );
  await touchContext.close();

  assert.deepEqual(errors, []);
  assert.deepEqual(consoleErrors, []);
  assert.deepEqual(external, []);

  await writeFile(path.join(outputDir, 'result.json'), JSON.stringify({ status: 'PASS', errors, consoleErrors, external }, null, 2));
  console.log(JSON.stringify({ status: 'PASS', checks: 'all_13_shell_primitives_verified' }));
} finally {
  await browser?.close();
  server.close();
}
