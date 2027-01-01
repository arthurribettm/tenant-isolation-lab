// Proves that the suite detects each planted defect:
//   1. with no defect, every test passes;
//   2. with each defect, the run fails in the area that the defect breaks.
// A run that fails for an unrelated reason (server crash, typo) does not count.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { DEFECTS, type Defect } from '../src/defects.js';

const cli = createRequire(import.meta.url).resolve('@playwright/test/cli');

/** Tags that must show at least one failure for each defect. */
const expected: Record<Defect, string[]> = {
  'rls-bypass': ['tenant', 'rls'],
  'finance-leak': ['finance', 'work-orders'],
  'reception-delete': ['delete'],
  'empty-patch-status': ['validation'],
};

interface Spec { title: string; ok: boolean; tags: string[] }
interface Suite { specs?: Spec[]; suites?: Suite[] }

const specsOf = (suite: Suite): Spec[] => [...(suite.specs ?? []), ...(suite.suites ?? []).flatMap(specsOf)];

function runSuite(defect?: Defect) {
  const file = `reports/run-${defect ?? 'clean'}.json`;
  rmSync(file, { force: true });
  const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: 'test', PLAYWRIGHT_JSON_OUTPUT_NAME: file };
  delete env.PLANTED_DEFECT;
  if (defect) env.PLANTED_DEFECT = defect;
  const { status } = spawnSync(process.execPath, [cli, 'test', '--reporter=json', `--output=reports/output`], {
    env,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const report = JSON.parse(readFileSync(file, 'utf8')) as { suites: Suite[]; errors: unknown[] };
  const specs = report.suites.flatMap(specsOf);
  return { status, errors: report.errors.length, total: specs.length, failed: specs.filter((s) => !s.ok) };
}

mkdirSync('reports', { recursive: true });
const lines = ['| Run | Tests | Failed | Result |', '| --- | ---: | ---: | --- |'];
let success = true;

function record(name: string, run: ReturnType<typeof runSuite>, pass: boolean, result: string) {
  success &&= pass;
  lines.push(`| ${name} | ${run.total} | ${run.failed.length} | ${pass ? result : `UNEXPECTED (exit ${run.status})`} |`);
}

const clean = runSuite();
record('no defect', clean, clean.status === 0 && clean.errors === 0 && clean.total > 0 && clean.failed.length === 0, 'passes');

for (const defect of DEFECTS) {
  const run = runSuite(defect);
  const detected =
    run.status === 1 &&
    run.errors === 0 &&
    run.total === clean.total &&
    expected[defect].every((tag) => run.failed.some((spec) => spec.tags.includes(tag)));
  record(defect, run, detected, 'detected');
  console.log(`\n${defect}: ${run.failed.length} failing tests, for example:`);
  for (const spec of run.failed.slice(0, 5)) console.log(`  - ${spec.title}`);
}

const table = lines.join('\n');
writeFileSync('reports/defects.md', `${table}\n`);
console.log(`\n${table}`);
process.exitCode = success ? 0 : 1;
