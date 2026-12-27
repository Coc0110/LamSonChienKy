import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const testDir = join(process.cwd(), 'src', 'utils', '__tests__');
const files = readdirSync(testDir)
  .filter((f) => f.endsWith('.test.ts'))
  .sort();

let passed = 0;
let failed = 0;

for (const file of files) {
  const fullPath = join(testDir, file);
  try {
    const out = execFileSync(process.execPath, [...process.execArgv, fullPath], {
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
    console.log(`[PASS] ${file} -> ${out.split('\n').pop() ?? 'OK'}`);
    passed++;
  } catch (err) {
    failed++;
    const e = err as { stdout?: string; stderr?: string; message?: string };
    console.error(`[FAIL] ${file}`);
    if (e.stdout) console.error(e.stdout);
    if (e.stderr) console.error(e.stderr);
  }
}

console.log(`\nSummary: ${passed}/${files.length} test suites passed (${failed} failed).`);
if (failed > 0) process.exit(1);
