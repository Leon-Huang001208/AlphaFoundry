/**
 * Unified CLI Runner for Research Workbench (RWB) UI Phase 1 E2E Suite (87 cases across F1-F7, Tiers 1-4).
 *
 * Usage:
 *   node tests/e2e/research_web_phase1_runner.mjs [--tier 1|2|3|4|5|all] [--mode isolated|live|all] [--keep-artifacts]
 */

import fs from 'node:fs/promises';
import path from 'node:path';

import { createOutputDir, launchBrowser } from './research_web_phase1_helpers.mjs';
import { runTier1 } from './research_web_phase1_tier1.mjs';
import { runTier2 } from './research_web_phase1_tier2.mjs';
import { runTier3 } from './research_web_phase1_tier3.mjs';
import { runTier4 } from './research_web_phase1_tier4.mjs';
import { runTier5 } from './research_web_phase1_tier5.mjs';

function parseArgs(argv) {
  let tier = 'all';
  let mode = 'all';
  let keepArtifacts = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--tier') {
      tier = argv[++i] || '';
    } else if (arg.startsWith('--tier=')) {
      tier = arg.slice('--tier='.length);
    } else if (arg === '--mode') {
      mode = argv[++i] || '';
    } else if (arg.startsWith('--mode=')) {
      mode = arg.slice('--mode='.length);
    } else if (arg === '--keep-artifacts') {
      keepArtifacts = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: node tests/e2e/research_web_phase1_runner.mjs [--tier 1|2|3|4|5|all] [--mode isolated|live|all] [--keep-artifacts]',
      );
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${arg}`);
      process.exit(2);
    }
  }

  if (!['1', '2', '3', '4', '5', 'all'].includes(tier)) {
    console.error(`Invalid --tier "${tier}". Expected 1|2|3|4|5|all.`);
    process.exit(2);
  }
  if (!['isolated', 'live', 'all'].includes(mode)) {
    console.error(`Invalid --mode "${mode}". Expected isolated|live|all.`);
    process.exit(2);
  }
  return { tier, mode, keepArtifacts };
}

const { tier, mode, keepArtifacts } = parseArgs(process.argv.slice(2));
const startedAt = new Date().toISOString();
const t0 = performance.now();
const out = await createOutputDir({ keepArtifacts, label: `runner-t${tier}-${mode}` });
const browser = await launchBrowser();

const allResults = [];
try {
  const suites = {
    1: runTier1,
    2: runTier2,
    3: runTier3,
    4: runTier4,
    5: runTier5,
  };
  const selectedTiers = tier === 'all' ? ['1', '2', '3', '4'] : [tier];

  for (const t of selectedTiers) {
    console.log(`\n=== Running Tier ${t} (mode=${mode}) ===`);
    const tierResults = await suites[t]({ mode, keepArtifacts, sharedBrowser: browser });
    allResults.push(...tierResults);
  }

  const passed = allResults.filter((r) => r.passed).length;
  const failed = allResults.length - passed;
  const summary = {
    suite: 'research_web_phase1_e2e',
    tier,
    mode,
    startedAt,
    finishedAt: new Date().toISOString(),
    durationMs: Math.round(performance.now() - t0),
    total: allResults.length,
    passed,
    failed,
    results: allResults,
  };

  if (keepArtifacts || process.env.RWB_PHASE1_E2E_OUTPUT) {
    const receiptPath = path.join(out.dir, 'receipt.json');
    await fs.writeFile(receiptPath, JSON.stringify(summary, null, 2));
    console.log(`Receipt saved: ${receiptPath}`);
  }

  console.log(
    JSON.stringify({
      status: failed === 0 && allResults.length > 0 ? 'PASS' : 'FAIL',
      tier,
      mode,
      total: allResults.length,
      passed,
      failed,
      durationMs: summary.durationMs,
    }),
  );

  if (failed > 0 || allResults.length === 0) {
    process.exitCode = 1;
  }
} finally {
  await browser.close();
  await out.cleanup();
}
