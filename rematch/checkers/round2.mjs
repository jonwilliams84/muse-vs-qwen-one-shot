// node round2.mjs PAGE.html : 20 hidden boards through window.router, then ten of its own random boards
import { chromium } from 'playwright-core'; import { pathToFileURL } from 'node:url'; import fs from 'node:fs'; import path from 'node:path';
const here = path.dirname(new URL(import.meta.url).pathname), dir = path.dirname(path.resolve(process.argv[2])), page = path.resolve(process.argv[2]);
const boards = JSON.parse(fs.readFileSync(here + '/boards.json'));
export function check(b, s) { // returns '' when every rule in 2 to 5 holds, otherwise what is wrong
  const n = b.size, k = c => c[0] + ',' + c[1], pins = new Map(), used = new Map();
  if (!s || s.solved !== true || !s.paths) return 'not solved';
  for (const p of b.pairs) { pins.set(k(p.from), p.id); pins.set(k(p.to), p.id); }
  for (const p of b.pairs) { const w = s.paths[p.id]; if (!Array.isArray(w) || w.length < 2) return p.id + ' missing';
    const e = [k(w[0]), k(w.at(-1))].sort().join(), f = [k(p.from), k(p.to)].sort().join(); if (e !== f) return p.id + ' wrong ends';
    for (let i = 0; i < w.length; i++) { const [r, c] = w[i]; if (![r, c].every(Number.isInteger) || r < 0 || c < 0 || r >= n || c >= n) return p.id + ' off board';
      if (i && Math.abs(r - w[i - 1][0]) + Math.abs(c - w[i - 1][1]) !== 1) return p.id + ' jump or diagonal';
      const q = k(w[i]); if (used.has(q)) return `${p.id} shares ${q} with ${used.get(q)}`; if (pins.has(q) && pins.get(q) !== p.id) return p.id + ' through pin'; used.set(q, p.id); } }
  return ''; }
const wire = s => Object.values(s.paths).reduce((a, w) => a + w.length, 0);
const br = await chromium.launch({ channel: 'chrome', executablePath: process.env.CHROME });
const errs = [], out = { boards: [], random: [] };
const open = async () => { const p = await br.newPage({ viewport: { width: 1280, height: 800 } }); p.on('pageerror', e => errs.push(e.message)); await p.goto(pathToFileURL(page).href); await p.waitForTimeout(800); return p; };
const solve = async b => { const p = await open(); const t0 = Date.now(); let s, why;
  const run = p.evaluate(async b => { let ticks = 0; const iv = setInterval(() => ticks++, 50), t = performance.now(); await window.router.load(b); const s = await window.router.solve(); clearInterval(iv); return { s, wall: performance.now() - t, ticks }; }, b);
  try { const r = await Promise.race([run, new Promise((_, j) => setTimeout(() => j(new Error('no answer in 21 s')), 21000))]); s = r.s; why = r.wall > 20500 ? 'over 20 s' : check(b, s); s.wall = Math.round(r.wall); s.froze = r.wall > 1000 && r.ticks < r.wall / 50 * .3; }
  catch (e) { why = String(e.message).split('\n')[0].slice(0, 120); run.catch(() => {}); }
  await p.close().catch(() => {}); return { ok: !why, why, ms: s?.wall ?? Date.now() - t0, wire: why ? null : wire(s), froze: s?.froze ?? null, paths: why ? null : s.paths }; };
const todo = boards.map((b, i) => [b, i]).filter(([, i]) => !process.env.ONLY || process.env.ONLY.split(',').includes(String(i)));
const lanes = +process.env.LANES || 1; // one board at a time: several at once starve a page's solver of processor time
 await Promise.all([...Array(lanes)].map(async (_, l) => { for (let j = l; j < todo.length; j += lanes) { const [{ board: b }, i] = todo[j]; out.boards[j] = { n: i, size: b.size, pairs: b.pairs.length, ...await solve(b) }; } }));
for (let i = 0; i < 10; i++) { const n = [5, 6, 7, 8, 9, 10, 11, 12, 13, 14][i]; const p = await open(); let b, why = '';
  try { b = await p.evaluate(n => window.router.random(n), n); const cells = b.pairs.flatMap(q => [q.from, q.to]).map(String);
    if (b.size !== n) why = 'wrong size'; else if (!b.pairs.length || b.pairs.length > 14) why = 'pair count'; else if (new Set(cells).size !== cells.length) why = 'pins overlap'; else if (b.pairs.some(q => [...q.from, ...q.to].some(v => !Number.isInteger(v) || v < 0 || v >= n))) why = 'pin off board'; }
  catch (e) { why = String(e.message).split('\n')[0].slice(0, 120); } await p.close(); out.random.push({ size: n, valid: !why, why, board: b }); }
// a random board only counts if our own solver can route it
if (!process.env.ONLY) await Promise.all(out.random.filter(r => r.valid).map(async r => { const p = await br.newPage(); await p.goto(pathToFileURL(here + '/reference-solver.html').href); const s = await p.evaluate(async b => { window.router.load(b); return window.router.solve(); }, r.board); const w = check(r.board, s); if (w) { r.valid = false; r.why = 'our solver found no route: ' + w; } await p.close(); }));
await br.close(); const ok = out.boards.filter(b => b.ok); out.passed = ok.length; out.wire = ok.reduce((a, b) => a + b.wire, 0); out.errors = errs.slice(0, 5);
fs.writeFileSync(process.argv[3] || dir + '/../judge2.json', JSON.stringify(out));
console.log(`passed ${out.passed}/${out.boards.length}, wire ${out.wire}, slowest ${Math.max(...out.boards.map(b => b.ms))} ms, froze ${out.boards.filter(b => b.froze).length}, random valid ${out.random.filter(r => r.valid).length}/10, errors ${errs.length}`);
for (const b of out.boards.filter(b => !b.ok)) console.log(' ', b.size, b.pairs, b.why);
