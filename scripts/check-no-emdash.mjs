// Hard project rule: no em dashes anywhere. Not in code, not in comments, not
// in UI copy, not in commit messages. Use commas, periods, or parentheses.
//
// Run: npm run lint:copy

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// Written as an escape so this file does not trip its own check.
const EM_DASH = String.fromCharCode(0x2014);
const EXTENSIONS = /\.(ts|tsx|js|jsx|mjs|json|md)$/;

const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' })
  .split('\n')
  .filter((f) => f && EXTENSIONS.test(f));

let failures = 0;

for (const file of files) {
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, i) => {
    if (line.includes(EM_DASH)) {
      console.error(`${file}:${i + 1}: em dash`);
      console.error(`  ${line.trim()}`);
      failures++;
    }
  });
}

if (failures > 0) {
  console.error(`\n${failures} em dash(es) found. Use commas, periods, or parentheses.`);
  process.exit(1);
}

console.log(`No em dashes in ${files.length} tracked files.`);
