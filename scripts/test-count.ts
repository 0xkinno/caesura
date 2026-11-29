/** Runs the whole suite once and records the totals for FACTS.json. */
import { execSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
try { execSync('npx vitest run --reporter=json --outputFile=docs/results/vitest-raw.json', { stdio: 'ignore' }) } catch { /* a failure is still reported below */ }
const j = JSON.parse(readFileSync('docs/results/vitest-raw.json', 'utf8'))
const out = { total: j.numTotalTests, passed: j.numPassedTests, failed: j.numFailedTests, files: j.numTotalTestSuites ? new Set((j.testResults as { name: string }[]).map((r) => r.name)).size : 0 }
writeFileSync('docs/results/tests.json', JSON.stringify(out) + '\n')
console.log(out)
