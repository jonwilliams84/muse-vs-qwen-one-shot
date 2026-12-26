// npm run check TEST MODEL... : runs one test's checker, for example `npm run check 5 qwen`. Reports go in results/
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
const [n, ...who] = process.argv.slice(2), tests = fs.readdirSync('tests').sort(), test = tests.find(t => +t.slice(0, 2) === +n);
const stop = m => { console.error(m); process.exit(1); };
if (!test) stop('Which test? Give a number and a model, for example: npm run check 5 qwen\n\n' + tests.join('\n'));
const dir = path.join('tests', test), check = path.join(dir, 'check', 'check.mjs');
if (+n === 13) stop('Test 13 is checked in Blender: see ' + dir + '/README.md');
if (!fs.existsSync(check)) stop(test + ' has no checker. It is judged by eye.');
const all = fs.readdirSync(dir).filter(d => !['check', 'input', 'race-replay'].includes(d) && fs.statSync(path.join(dir, d)).isDirectory());
const models = who.length ? who : +n === 9 ? all : stop('Which model? ' + all.join(', '));
for (const m of models) if (!all.includes(m)) stop(`No "${m}" in ${test}. There is: ${all.join(', ')}`);
fs.mkdirSync('results', { recursive: true });
const run = (args, env = {}) => { const r = spawnSync(process.execPath, [check, ...args], { stdio: 'inherit', env: { ...process.env, ...env } }); if (r.status) process.exitCode = 1; };
if (+n === 9) run(models.map(m => path.join(dir, m)));
else for (const m of models) {
  const at = path.join(dir, m), out = path.join('results', `${test}-${m}`); console.log(test, m);
  if (+n === 2) run([at], { CH: process.env.CHROME ? '' : 'chrome' });
  else if (+n >= 5 && +n <= 7) run([path.join(at, 'index.html'), out + '.json']);
  else if (+n === 8) run([path.join(at, 'index.html'), out]);
  else run([at, out + '.json'], +n === 14 && m.startsWith('nemochonk') ? { PLAT: './plat-grounded.mjs' } : {});
}
