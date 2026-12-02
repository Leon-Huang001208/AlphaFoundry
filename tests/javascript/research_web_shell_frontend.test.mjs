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
