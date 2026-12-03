import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const root = new URL('../../', import.meta.url);
const read = (relPath) => fs.readFileSync(new URL(relPath, root), 'utf8');

test('ui_frontend package manifest and lockfile pin the approved React 19 toolchain', () => {
  const pkg = JSON.parse(read('app/research_web/ui_frontend/package.json'));
  assert.equal(pkg.name, 'rwb-ui-shell');
  assert.equal(pkg.private, true);
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.scripts?.build, 'tsc --noEmit && vite build');
  assert.deepEqual(pkg.dependencies, {
    react: '19.2.0',
    'react-dom': '19.2.0',
  });
  assert.deepEqual(pkg.devDependencies, {
    '@types/react': '19.2.2',
    '@types/react-dom': '19.2.2',
    typescript: '5.9.3',
    vite: '7.2.4',
  });

  const lock = JSON.parse(read('app/research_web/ui_frontend/package-lock.json'));
  assert.equal(lock.lockfileVersion, 3);
  for (const [name, version] of [
    ['react', '19.2.0'],
    ['react-dom', '19.2.0'],
    ['@types/react', '19.2.2'],
    ['@types/react-dom', '19.2.2'],
    ['typescript', '5.9.3'],
    ['vite', '7.2.4'],
  ]) {
    assert.equal(lock.packages?.[`node_modules/${name}`]?.version, version, `${name}@${version}`);
  }
});

test('ui_frontend shell.css uses zero bare px > 3px and zero bare hex colors', () => {
  const css = read('app/research_web/ui_frontend/src/styles/shell.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const barePx = [...css.matchAll(/(\d+(?:\.\d+)?)px\b/g)]
    .map((m) => Number(m[1]))
    .filter((value) => value > 3);
  assert.deepEqual(barePx, [], `Unexpected bare px > 3px: ${barePx.join(', ')}`);
  const bareHex = [...css.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map((m) => m[0]);
  assert.deepEqual(bareHex, [], `Unexpected bare hex literals: ${bareHex.join(', ')}`);
  assert.match(css, /var\(--text\)/);
  assert.match(css, /var\(--surface\)/);
});

test('ui_frontend entry exports mountResearchShell and health markers while legacy shell remains untouched', () => {
  const entry = read('app/research_web/ui_frontend/src/entry.tsx');
  assert.match(entry, /export const SHELL_VERSION\b/);
  assert.match(entry, /export const SHELL_HEALTH_MARKER\b/);
  assert.match(entry, /export function getShellHealth\(/);
  assert.match(entry, /export function mountResearchShell\(/);
  assert.match(entry, /export \{ createWorkbench \} from '\.\/workbench';/);
  for (const primitive of [
    'Badge', 'Button', 'Field', 'GlassCard', 'GlassModal', 'GlassSurface',
    'SecretInput', 'SegmentedControl', 'Select', 'StateView', 'StatusBanner',
    'Tabs', 'ToggleSwitch',
  ]) {
    assert.match(entry, new RegExp(`\\b${primitive}\\b`), `entry.tsx must export ${primitive}`);
  }
  assert.doesNotMatch(entry, /document\.getElementById\(['"]app['"]\)/);

  const indexHtml = read('app/research_web/ui/index.html');
  assert.match(indexHtml, /Research Workbench · Research/);
  const appMjs = read('app/research_web/ui/app.mjs');
  assert.match(appMjs, /const defaultCatalogNames =/);
});


test('R1 shell-dist bundle exports FinGPTWorkspace, MarketWorkspace, AssetWorkspace and shell primitives', async (t) => {
  const path = await import('node:path');
  const url = await import('node:url');
  const rootDir = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '../..');
  const shellDistEntry = path.join(rootDir, 'app/research_web/ui/shell-dist/shell.js');
  if (!fs.existsSync(shellDistEntry)) {
    if (process.env.RWB_REQUIRE_SHELL_DIST === '1') {
      assert.fail(`shell-dist/shell.js missing while RWB_REQUIRE_SHELL_DIST=1: ${shellDistEntry}`);
    }
    t.skip('shell-dist/shell.js is not built in pre-build unit lane');
    return;
  }
  const shellBundle = await import(url.pathToFileURL(shellDistEntry).href);
  assert.equal(typeof shellBundle.FinGPTWorkspace, 'function');
  assert.equal(typeof shellBundle.MarketWorkspace, 'function');
  assert.equal(typeof shellBundle.AssetWorkspace, 'function');
  assert.equal(typeof shellBundle.createWorkbench, 'function');
  assert.equal(typeof shellBundle.SettingsWorkbench, 'function');
  assert.equal(typeof shellBundle.PrimaryRail, 'function');
  assert.equal(typeof shellBundle.Topbar, 'function');
  assert.equal(typeof shellBundle.SecondarySidebar, 'function');
  assert.equal(typeof shellBundle.ContextPanel, 'function');
  assert.equal(typeof shellBundle.mountResearchShell, 'function');
  assert.equal(typeof shellBundle.getShellHealth, 'function');
});

test('R1 workspace source contracts, shell-bridge models, and app.mjs routing hold without shell-dist', async () => {
  const path = await import('node:path');
  const url = await import('node:url');
  const rootDir = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '../..');

  for (const rel of [
    'app/research_web/ui_frontend/src/FinGPTWorkspace.tsx',
    'app/research_web/ui_frontend/src/MarketWorkspace.tsx',
    'app/research_web/ui_frontend/src/AssetWorkspace.tsx',
  ]) {
    const src = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.equal(src.includes('dangerouslySetInnerHTML'), false, `${rel} must not use dangerouslySetInnerHTML`);
    assert.equal(src.includes('LegacyMarkup'), false, `${rel} must not use LegacyMarkup`);
  }

  const bridge = await import(url.pathToFileURL(path.join(rootDir, 'app/research_web/ui/shell-bridge.mjs')).href);
  assert.equal(typeof bridge.fingptWorkspaceModel, 'function');
  assert.equal(typeof bridge.marketWorkspaceModel, 'function');
  assert.equal(typeof bridge.assetWorkspaceModel, 'function');
  assert.equal(typeof bridge.workspaceNoticesModel, 'function');
  assert.equal(typeof bridge.topbarModel, 'function');
  assert.equal(typeof bridge.sidebarModel, 'function');
  assert.equal(typeof bridge.contextPanelModel, 'function');

  const mdView = await import(url.pathToFileURL(path.join(rootDir, 'app/research_web/ui/market-dashboard-view.mjs')).href);
  assert.equal(typeof mdView.marketDashboardViewModel, 'function');
  assert.equal(typeof mdView.dashboardTabs, 'function');
  assert.equal(typeof mdView.workbenchPage, 'function');
  assert.equal(typeof mdView.dashboardPage, 'function');

  const fgModel = bridge.fingptWorkspaceModel({
    page: 'fingpt',
    state: { researchMode: 'agent', sourceScope: ['datahub', 'uploads'] },
  });
  assert.deepEqual(
    fgModel.researchDepthOptions.map((o) => o.value),
    ['quick', 'deep', 'agent', 'specialist'],
  );
  assert.equal(fgModel.researchDepth, 'agent');
  assert.deepEqual(
    fgModel.researchSourceOptions.map((o) => o.value),
    ['datahub', 'web', 'uploads'],
  );
  assert.deepEqual(fgModel.researchSourceScopes, ['datahub', 'uploads']);

  const mktCalModel = bridge.marketWorkspaceModel({
    route: { page: 'market', marketView: 'calendar' },
    marketController: {
      calendar: {
        state: {
          mode: 'week',
          category: 'ipo',
          market: 'ab',
          events: { days: [{ date: '2026-10-12', items: [{ id: 'ev-1', title: '新股申购' }] }] },
        },
      },
    },
  });
  assert.equal(mktCalModel.calendarRows.length, 1);
  assert.equal(mktCalModel.calendarRows[0].cells.title, '新股申购');
  assert.deepEqual(
    mktCalModel.quotesColumns.map((c) => c.key),
    ['code', 'name', 'price', 'change_pct', 'volume'],
  );

  const mktWbModel = bridge.marketWorkspaceModel({
    route: { page: 'market', marketView: 'workbench' },
    marketController: {
      bootstrap: {
        render: () =>
          '<section class="md-workbench"><section class="md-initial-group"><h3>事件与交易日历</h3><p>读取日程</p><button data-market-daily-action="preview" data-market-daily-group="events">预检</button><button data-market-daily-action="execute" data-market-daily-group="events" disabled>导入</button><p role="status">尚未预检。</p></section><section class="md-initial-group"><h3>六维研究证据</h3><p>补证据</p><button data-market-daily-action="preview" data-market-daily-group="scores">预检</button><button data-market-daily-action="execute" data-market-daily-group="scores">执行一次性导入</button><p role="status">已完成预检</p></section></section>',
      },
    },
  });
  assert.equal(mktWbModel.dailyStatus.groups.length, 2);
  assert.equal(mktWbModel.dailyStatus.groups[0].id, 'events');
  assert.equal(mktWbModel.dailyStatus.groups[0].canExecute, false);
  assert.equal(mktWbModel.dailyStatus.groups[1].id, 'scores');
  assert.equal(mktWbModel.dailyStatus.groups[1].canExecute, true);

  const assetCapModel = bridge.assetWorkspaceModel({
    section: 'assets',
    route: { asset: '600519.SH', assetType: 'stock', assetView: 'capital' },
    assetState: { rows: { activity: [{ date: '2026-10-10', main_force_inflow: 120 }] } },
  });
  assert.equal(assetCapModel.topicBlocks.length, 1);
  assert.equal(assetCapModel.topicBlocks[0].id, 'capital-activity');

  const appSource = read('app/research_web/ui/app.mjs');
  assert.match(appSource, /state\.route\.page === 'fingpt' && state\.route\.clawView !== 'projects'/);

  const qDrafts = new Map([
    [JSON.stringify(['s-claw-1', 'q-1']), { index: 1, collapsed: false, items: [{ selected: ['A'], custom: '' }, { selected: ['B'], custom: 'ok' }] }],
  ]);
  const clawModel = bridge.fingptWorkspaceModel({
    page: 'claw',
    detail: {
      id: 's-claw-1',
      mode: 'claw',
      approvals: [{ id: 'apr-session-1', title: '写入工作区', detail: '确认写入', status: 'pending' }],
      questions: [
        {
          id: 'q-1',
          items: [
            { id: 'step-1', question: 'Q1', options: [{ label: 'A' }] },
            { id: 'step-2', question: 'Q2', options: [{ label: 'B' }] },
          ],
        },
      ],
    },
    composerMenu: { entry: 'add', view: 'models', query: 'deep' },
    clawCommandRows: [{ value: 'm1', label: 'DeepSeek', disabled: false }],
    questionDrafts: qDrafts,
  });
  assert.equal(clawModel.approvals.length, 1);
  assert.equal(clawModel.approvals[0].id, 'apr-session-1');
  assert.equal(clawModel.pendingQuestionnaire.activeIndex, 1);
  assert.equal(clawModel.pendingQuestionnaire.steps.length, 2);
  assert.equal(clawModel.clawCommandsOpen, true);
  assert.equal(clawModel.clawCommandItems.length, 1);
  assert.equal(clawModel.clawCommandView, 'models');
  assert.equal(clawModel.busy, false);
  assert.match(appSource, /!button\.closest\?\.\('\[data-rwb-react-fingpt\]'\)/);
});
