// Score = tests not passing (unit + e2e) + 3 if typecheck fails. Lower is better.
import { execSync, spawnSync } from 'node:child_process'
import { readFileSync, readdirSync, mkdirSync } from 'node:fs'
const count = (dir, re) => readdirSync(dir).filter(f => /\.(test|spec)\.ts$/.test(f)).reduce((n, f) => n + (readFileSync(`${dir}/${f}`, 'utf8').match(re) || []).length, 0)
const expectedUnit = count('tests/unit', /^\s*it\(/gm)
const expectedE2e = count('tests/e2e', /^test\(/gm)
mkdirSync('test-results', { recursive: true })
const v = spawnSync('npx', ['vitest', 'run', '--reporter=json', '--outputFile=test-results/unit.json'], { encoding: 'utf8', timeout: 240_000 })
let unitPassed = 0
try { unitPassed = JSON.parse(readFileSync('test-results/unit.json', 'utf8')).numPassedTests } catch {}
const p = spawnSync('npx', ['playwright', 'test'], { encoding: 'utf8', timeout: 400_000 })
console.log((p.stdout || '').split('\n').filter(l => /✘|failed|Error|passed/.test(l)).slice(0, 60).join('\n'))
let e2ePassed = 0
try { const j = JSON.parse(readFileSync('test-results/e2e.json', 'utf8')); e2ePassed = j.stats.expected } catch {}
const t = spawnSync('npx', ['tsc', '--noEmit', '-p', 'tsconfig.json'], { encoding: 'utf8', timeout: 200_000 })
const tscErr = (t.stdout.match(/error TS/g) || []).length
console.log(`unit ${unitPassed}/${expectedUnit}  e2e ${e2ePassed}/${expectedE2e}  tsc errors ${tscErr}`)
console.log(Math.max(0, expectedUnit - unitPassed) + Math.max(0, expectedE2e - e2ePassed) + (tscErr ? 3 : 0))
