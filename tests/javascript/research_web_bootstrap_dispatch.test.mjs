import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const project = new URL('../../', import.meta.url);
const workflow = readFileSync(new URL('.github/workflows/research-web-bootstrap.yml', project), 'utf8');
const checkoutSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: project, encoding: 'utf8' }).trim();
const otherSha = '0'.repeat(40);

const checkoutStep = workflow.split('      - name: Verify manually dispatched checkout\n')[1]
  ?.split('\n      - name:')[0];
const script = checkoutStep?.split('        run: |\n')[1];

function runCheckoutCheck(expectedSha, githubSha) {
  assert.ok(script);
  const result = spawnSync('bash', ['-c', script], {
    cwd: project,
    encoding: 'utf8',
    env: { ...process.env, EXPECTED_SHA: expectedSha, GITHUB_SHA: githubSha },
  });
  assert.ifError(result.error);
  return result;
}

test('Bootstrap binds manual dispatch inputs before installation and preserves automatic runtime coverage', () => {
  assert.match(workflow, /  workflow_dispatch:\n    inputs:\n      expected_sha:\n/);
  assert.match(checkoutStep, /if: github\.event_name == 'workflow_dispatch'/);
  assert.match(checkoutStep, /EXPECTED_SHA: \$\{\{ inputs\.expected_sha \}\}/);
  assert.match(workflow, /group: research-web-bootstrap-\$\{\{ github.event_name == 'workflow_dispatch' && format\('manual-\{0\}', github.sha\) \|\| github.ref \}\}/);
  assert.match(workflow, /- name: Checkout\n[\s\S]*- name: Verify manually dispatched checkout\n[\s\S]*- name: Install Web stack on macOS\n/);
  const [automatic] = workflow.split('  workflow_dispatch:');
  const [pullRequest, push] = automatic.split('\n  push:');
  assert.match(pullRequest, /pull_request:[\s\S]*"research_workbench_entrypoint\/\*\*"/);
  assert.match(push, /branches:\n      - master\n[\s\S]*"research_workbench_entrypoint\/\*\*"/);
});

test('Bootstrap accepts the exact manual checkout and preserves dispatch without an input', () => {
  assert.equal(runCheckoutCheck(checkoutSha, checkoutSha).status, 0);
  assert.equal(runCheckoutCheck('', checkoutSha).status, 0);
});

test('Bootstrap rejects a stale ref, mismatched checkout, and malformed input', () => {
  const stale = runCheckoutCheck(otherSha, checkoutSha);
  assert.equal(stale.status, 1);
  assert.match(stale.stdout, /does not match the selected exact commit/);
  const mismatched = runCheckoutCheck(checkoutSha, otherSha);
  assert.equal(mismatched.status, 1);
  assert.match(mismatched.stdout, /does not match the selected exact commit/);
  const malformed = runCheckoutCheck(checkoutSha.slice(0, 8), checkoutSha);
  assert.equal(malformed.status, 1);
  assert.match(malformed.stdout, /must be a full lowercase commit SHA/);
});
