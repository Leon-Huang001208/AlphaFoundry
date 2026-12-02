import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';

import {
  buildConfigurationPayload,
  renderConnectionCenter,
} from '../../app/research_web/ui/connections.mjs';
import { parseRoute } from '../../app/research_web/ui/core.mjs';
import { settingsSections } from '../../app/research_web/ui/navigation-catalog.mjs';
import { resolveSettingsSection, settingsRefreshCatalogs } from '../../app/research_web/ui/settings.mjs';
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
});
