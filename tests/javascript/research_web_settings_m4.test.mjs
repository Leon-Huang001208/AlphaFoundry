import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';

import { renderComposer } from '../../app/research_web/ui/composer.mjs';
import {
  buildConfigurationPayload,
  renderConnectionCenter,
} from '../../app/research_web/ui/connections.mjs';
import { parseRoute } from '../../app/research_web/ui/core.mjs';
import { settingsSections } from '../../app/research_web/ui/navigation-catalog.mjs';
import { resolveSettingsSection, settingsRefreshCatalogs, renderSettingsPage } from '../../app/research_web/ui/settings.mjs';
import { topbarModel, renderLegacyShell } from '../../app/research_web/ui/shell-bridge.mjs';
import { focusContextControl, renderPrimaryRail } from '../../app/research_web/ui/shell.mjs';

const rootDir = path.resolve(new URL('../../', import.meta.url).pathname);
const readText = (relPath) => fs.readFileSync(path.join(rootDir, relPath), 'utf8');
function loadThemeExports() {
  const context = { module: { exports: {} } };
  vm.runInNewContext(readText('app/research_web/ui/theme.js'), context);
  return context.module.exports;
}
const themeMod = loadThemeExports();

test('theme.js appearance controller covers all 6 dimensions, reset(), and onChange hooks', () => {
  const storageMap = new Map();
  const storage = {
    getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
    setItem: (k, v) => storageMap.set(k, String(v)),
    removeItem: (k) => storageMap.delete(k),
  };
  const root = { dataset: {}, style: {} };
  const events = [];
  const appearance = themeMod.createAppearanceController({
    root,
    storage,
    onChange: (ev) => events.push(ev),
  });

  assert.deepEqual(Object.keys(themeMod.APPEARANCE_OPTIONS).sort(), [
    'contrast',
    'density',
    'fontScale',
    'glass',
    'motion',
    'railMode',
  ]);
  assert.equal(appearance.set('fontScale', 'compact'), 'compact');
  assert.equal(appearance.set('railMode', 'compact'), 'compact');
  assert.equal(appearance.set('contrast', 'high'), 'high');
  assert.equal(root.dataset.fontScale, 'compact');
  assert.equal(root.dataset.railMode, 'compact');
  assert.equal(root.dataset.contrast, 'high');
  assert.equal(events.length, 3);
  assert.equal(events[0].type, 'appearance');
  assert.equal(events[0].name, 'fontScale');

  const resetSnapshot = appearance.reset();
  assert.equal(resetSnapshot.glass, 'frosted');
  assert.equal(resetSnapshot.motion, 'system');
  assert.equal(resetSnapshot.density, 'comfortable');
  assert.equal(resetSnapshot.contrast, 'standard');
  assert.equal(resetSnapshot.fontScale, 'default');
  assert.equal(resetSnapshot.railMode, 'standard');
  assert.equal(events.at(-1).type, 'reset');

  const themeEvents = [];
  const theme = themeMod.createThemeController({
    root,
    storage,
    systemDark: false,
    onChange: (ev) => themeEvents.push(ev),
  });
  theme.setPreference('dark');
  assert.equal(root.dataset.theme, 'dark');
  assert.equal(themeEvents.at(-1).type, 'theme');
  assert.equal(themeEvents.at(-1).preference, 'dark');
});

test('connections.mjs supports ext_finance_mcp api_key without leaking secrets or adding unbacked verify', () => {
  const payload = buildConfigurationPayload(
    'ext_finance_mcp',
    new Map([['api_key', 'secret-mcp-token']]),
  );
  assert.deepEqual(payload, { api_key: 'secret-mcp-token' });
  const emptyPayload = buildConfigurationPayload('ext_finance_mcp', new Map());
  assert.deepEqual(emptyPayload, {});

  const html = renderConnectionCenter({
    connections: {
      groups: [{ id: 'external', title: '外部数据源' }],
      sources: [
        {
          id: 'ext_finance_mcp',
          name: '外部金融 MCP',
          group: 'external',
          category: 'mcp',
          configured: true,
          summary: '已配置 API Key',
        },
      ],
    },
    selectedId: 'ext_finance_mcp',
    configuration: {
      source_id: 'ext_finance_mcp',
      configured: true,
      credentials: { api_key: 'should-never-appear-raw' },
    },
    detailOpen: true,
    scope: 'data',
  });
  assert.ok(html.includes('ext_finance_mcp'));
  assert.ok(html.includes('Finance MCP API Key'), 'ext_finance_mcp must render token label');
  assert.ok(html.includes('name="api_key"'), 'ext_finance_mcp must render api_key field');
  assert.ok(!html.includes('should-never-appear-raw'), 'Secret must never be rendered in HTML');
  assert.ok(html.includes('data-connection-probe="ext_finance_mcp"'), 'Probe button must be present');
  assert.ok(html.includes('data-connection-remove="ext_finance_mcp"'), 'Remove button must be present');
  assert.ok(!html.includes('data-connection-verify="ext_finance_mcp"'), 'verify remains exclusive to ext_ths');
});

test('settings route, catalog, and refresh list support channels tab and admin gating', () => {
  assert.ok(settingsSections.some((s) => s.id === 'channels' && s.refreshable === true));
  const route = parseRoute('#/settings/channels');
  assert.equal(route.page, 'settings');
  assert.equal(route.settingsSection, 'channels');
  assert.deepEqual(settingsRefreshCatalogs('channels'), ['deliveryChannels']);
  assert.equal(resolveSettingsSection(route, [], { role: 'member' }), 'channels');
  assert.equal(resolveSettingsSection({ settingsSection: 'users' }, [], { role: 'member' }), 'general');
  assert.equal(resolveSettingsSection({ settingsSection: 'users' }, [], { role: 'admin' }), 'users');
});

test('shell-bridge.mjs & shell.mjs apply M3 polish escaping, rail.links, nativeFinGPTEntry, and context focus restore', () => {
  const escaped = renderLegacyShell({
    className: 'app-shell " onclick="evil()',
    topbar: '',
    rail: '',
    sidebar: '',
    page: '',
    context: '',
    backdrop: '',
    overlays: '',
  });
  assert.ok(escaped.includes('&quot;'), 'renderLegacyShell must HTML-escape className');
  assert.ok(!escaped.includes('" onclick="evil()'));

  const railHtml = renderPrimaryRail({
    page: 'fingpt',
    links: [
      { href: '#/fingpt', label: 'FinGPT', page: 'fingpt', active: true, glyphName: 'chat' },
      { href: '#/custom', title: '自定义', page: 'custom', active: false, glyph: '<span>*</span>' },
    ],
  });
  assert.ok(railHtml.includes('href="#/fingpt"'));
  assert.ok(railHtml.includes('href="#/custom"'));

  const nativeTopbar = topbarModel({ route: { page: 'fingpt' }, page: 'fingpt', nativeFinGPTEntry: true });
  assert.equal(nativeTopbar.hasSidebarControl, false);
  const normalTopbar = topbarModel({ route: { page: 'fingpt' }, page: 'fingpt', nativeFinGPTEntry: false });
  assert.equal(normalTopbar.hasSidebarControl, true);

  let focusedNode = null;
  const preferred = { isConnected: true, getClientRects: () => [{}], focus: () => { focusedNode = 'preferred'; } };
  focusContextControl({ querySelectorAll: () => [] }, preferred);
  assert.equal(focusedNode, 'preferred');

  const topbarBtn = { isConnected: true, getClientRects: () => [{}], focus: () => { focusedNode = 'topbar'; } };
  focusContextControl(
    {
      querySelectorAll: (sel) => (sel.includes('topbar-context-button') ? [topbarBtn] : []),
    },
    { isConnected: false, getClientRects: () => [{}], focus: () => { focusedNode = 'detached'; } },
  );
  assert.equal(focusedNode, 'topbar');
});

test('M4 frontend sources keep required markers, touch targets, and controlled workspace-select', () => {
  const settingsTsx = readText('app/research_web/ui_frontend/src/SettingsWorkbench.tsx');
  assert.ok(settingsTsx.includes('data-model-profiles-root'));
  assert.ok(settingsTsx.includes('data-research-warehouse-root'));
  assert.ok(settingsTsx.includes('data-research-knowledge-root'));
  assert.ok(settingsTsx.includes('data-account-management-slot'));
  assert.ok(settingsTsx.includes('rwb-appearance-change'));
  assert.ok(settingsTsx.includes('恢复默认外观'));
  assert.ok(settingsTsx.includes('data-settings-delivery-channel-form'));
  assert.ok(settingsTsx.includes('data-chart-preferences-form'));

  const secondaryTsx = readText('app/research_web/ui_frontend/src/SecondarySidebar.tsx');
  assert.ok(secondaryTsx.includes('value={props.selectedWorkspace}'));
  assert.ok(!secondaryTsx.includes('defaultValue={props.selectedWorkspace}'));

  const topbarTsx = readText('app/research_web/ui_frontend/src/Topbar.tsx');
  assert.ok(topbarTsx.includes('hasSidebarControl'));

  const shellCss = readText('app/research_web/ui_frontend/src/styles/shell.css');
  assert.ok(shellCss.includes('2.9375rem'));
  assert.ok(shellCss.includes('pointer: coarse'));
  assert.ok(shellCss.includes('.settings-navigation-link'));

  assert.ok(settingsTsx.includes("errorCode === 'server_capability_disabled'"));
  assert.ok(settingsTsx.includes('errorStatus === 403'));
  assert.ok(settingsTsx.includes("setEndpoint('')"));
  assert.ok(settingsTsx.includes("setSmtpHost('')"));
  assert.ok(settingsTsx.includes("setSmtpPort('587')"));
  assert.ok(settingsTsx.includes('!Number.isFinite(c.decay)'));
  assert.ok(settingsTsx.includes('numericTextDrafts'));
  assert.ok(settingsTsx.includes("raw.trim() === '' || !Number.isFinite(Number(raw))"));
  assert.ok(settingsTsx.includes('多用户网关模式（权限受限）'));
  assert.ok(settingsTsx.includes('多用户网关模式（状态读取异常）'));

  const appMjs = readText('app/research_web/ui/app.mjs');
  assert.ok(appMjs.includes('id="session-context-toggle"'));
  assert.ok(appMjs.includes('onWorkspaceChange:'));
  assert.ok(appMjs.includes('selectedWorkspace = value;'));
  assert.ok(appMjs.includes('catalog.errorDetails'));
  assert.ok(appMjs.includes('omitDraftValue: Boolean(workbench)'));
});

test('renderComposer omitDraftValue keeps #prompt HTML invariant when requested while preserving default behavior', () => {
  const withDraft = renderComposer({ page: 'claw', draft: '保留草稿' });
  assert.match(withDraft, /<textarea id="prompt"[^>]*>保留草稿<\/textarea>/);
  const invariantHtml = renderComposer({ page: 'claw', draft: '保留草稿', omitDraftValue: true });
  assert.match(invariantHtml, /<textarea id="prompt"[^>]*><\/textarea>/);
});

test('app.mjs discovery-tracking avoids 404 fetch in standalone mode and handles 200/404 in multiuser mode', async () => {
  const uiRoot = new URL('../../app/research_web/ui/', import.meta.url);
  const previous = new Map(
    ['document', 'window', 'location', 'history', 'fetch', '__RWB_ACCOUNT__', '__RWB_USER_ID__'].map((key) => [
      key,
      Object.getOwnPropertyDescriptor(globalThis, key),
    ]),
  );
  const originalInfo = console.info;
  const runScenario = async ({ multiuser, discoveryStatus }) => {
    const calls = [];
    const handlers = new Map();
    const appShell = { inert: false };
    const rootElement = {
      innerHTML: '',
      appShell,
      setAttribute() {},
      addEventListener: (name, handler) => handlers.set(name, handler),
      querySelectorAll: () => [],
      querySelector: (selector) => (selector === '.app-shell' ? appShell : null),
    };
    const selectors = {
      '#app': rootElement,
      '#main': { scrollTop: 0, scrollTo() {}, focus() {} },
      '.skip-link': { addEventListener() {} },
    };
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: {
        hidden: false,
        title: '',
        activeElement: null,
        body: { append() {} },
        head: { append() {} },
        documentElement: { dataset: {} },
        createElement: () => ({
          id: '',
          className: '',
          hidden: true,
          rel: '',
          href: '',
          innerHTML: '',
          style: {},
          setAttribute() {},
          addEventListener() {},
          querySelectorAll: () => [],
        }),
        querySelector: (sel) => selectors[sel] || null,
        querySelectorAll: () => [],
        getElementById: () => null,
        addEventListener() {},
        removeEventListener() {},
      },
    });
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        location: globalThis.location,
        matchMedia: () => ({ matches: false, addEventListener() {} }),
        addEventListener() {},
      },
    });
    Object.defineProperty(globalThis, 'location', {
      configurable: true,
      value: { hash: '#/settings/general', origin: 'http://127.0.0.1:8088' },
    });
    Object.defineProperty(globalThis, 'history', {
      configurable: true,
      value: { pushState: (_a, _b, h) => { globalThis.location.hash = h; } },
    });
    if (multiuser) {
      globalThis.__RWB_USER_ID__ = 'admin-1';
      globalThis.__RWB_ACCOUNT__ = { username: 'admin', role: 'admin', primary: true };
    } else {
      delete globalThis.__RWB_USER_ID__;
      delete globalThis.__RWB_ACCOUNT__;
    }
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      value: async (url) => {
        const href = String(url);
        calls.push(href);
        if (href.includes('/api/server/discovery-tracking-status')) {
          if (discoveryStatus === 404) {
            return new Response(JSON.stringify({ error: { code: 'not_found', message: 'Not Found' } }), { status: 404 });
          }
          return new Response(JSON.stringify({ status: 'running', running: true, detail: 'ok' }), { status: 200 });
        }
        if (href.endsWith('/runtime')) {
          return new Response(JSON.stringify({ connected: true, credential_configured: true }), { status: 200 });
        }
        return new Response(JSON.stringify({ items: [], groups: [], sources: [] }), { status: 200 });
      },
    });
    console.info = () => {};
    await import(new URL(`app.mjs?m4-disc=${multiuser}-${discoveryStatus}-${Date.now()}-${Math.random()}`, uiRoot));
    await new Promise((resolve) => setTimeout(resolve, 20));
    return calls;
  };

  try {
    const standaloneCalls = await runScenario({ multiuser: false, discoveryStatus: 404 });
    assert.equal(
      standaloneCalls.some((u) => u.includes('/api/server/discovery-tracking-status')),
      false,
      'Standalone mode must not probe /api/server/discovery-tracking-status',
    );

    const multi200Calls = await runScenario({ multiuser: true, discoveryStatus: 200 });
    assert.equal(
      multi200Calls.some((u) => u.includes('/api/server/discovery-tracking-status')),
      true,
      'Multiuser mode must probe /api/server/discovery-tracking-status (200)',
    );

    const multi404Calls = await runScenario({ multiuser: true, discoveryStatus: 404 });
    assert.equal(
      multi404Calls.some((u) => u.includes('/api/server/discovery-tracking-status')),
      true,
      'Multiuser mode must handle /api/server/discovery-tracking-status 404 gracefully',
    );
  } finally {
    console.info = originalInfo;
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});

test('T5-GAP-03: renderSettingsPage on non-403 tabbit error surfaces error without fabricated 0.3.4 or enabled state', () => {
  const html = renderSettingsPage({
    route: parseRoute('#/settings/local'),
    hash: '#/settings/local',
    tabbit: null,
    tabbitError: 'tabbit_probe_backend_500',
    localIntegrations: { categories: [], items: [], summary: {}, service: {} },
    busy: false,
  });
  assert.match(html, /tabbit_probe_backend_500/);
  assert.match(html, /class="notice danger"/);
  assert.match(html, /data-tabbit-refresh/);
  assert.doesNotMatch(html, /dsh-tabbit 0\.3\.4/);
  assert.doesNotMatch(html, /浏览器自动化：开启/);
  assert.doesNotMatch(html, /id="tabbit-settings-form"/);
});
