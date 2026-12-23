'use strict';
/* crack.js — classic script, sets globalThis.crack. No libraries, no network, no files. */

/* ---------- helpers ---------- */
function gcdBig(a, b) { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) { const t = a % b; a = b; b = t; } return a; }
function egcdBig(a, b) { // returns [g, x, y] with a*x+b*y=g
  let old_r = a, r = b, old_s = 1n, s = 0n, old_t = 0n, t = 1n;
  while (r !== 0n) { const q = old_r / r; const nr = old_r - q * r; old_r = r; r = nr; const ns = old_s - q * s; old_s = s; s = ns; const nt = old_t - q * t; old_t = t; t = nt; }
  return [old_r, old_s, old_t];
}
function modBig(a, m) { const r = a % m; return r < 0n ? r + m : r; }

/* ---------- 1. keypad: LCG recovery ---------- */
function isPrimeBig(n) {
  if (n < 2n) return false;
  const small = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n];
  for (const p of small) { if (n === p) return true; if (n % p === 0n) return false; }
  let d = n - 1n, s = 0n; while ((d & 1n) === 0n) { d /= 2n; s++; }
  const bases = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n];
  outer: for (const a of bases) {
    if (a % n === 0n) continue;
    let x = modPow(a, d, n);
    if (x === 1n || x === n - 1n) continue;
    for (let r = 1n; r < s; r++) { x = (x * x) % n; if (x === n - 1n) continue outer; }
    return false;
  }
  return true;
}
function modPow(a, e, m) { let r = 1n; a = modBig(a, m); while (e > 0n) { if (e & 1n) r = (r * a) % m; a = (a * a) % m; e >>= 1n; } return r; }
function randBigBelow(n) { // 1..n-1 via Math.random chunks
  if (n <= 2n) return 1n;
  let r = 0n; const bits = n.toString(2).length;
  for (let i = 0; i * 30 < bits + 30; i++) { r = (r << 30n) | BigInt(Math.floor(Math.random() * 1073741824)); }
  r = r % (n - 1n) + 1n; return r;
}
function pollardRho(n) {
  if (n % 2n === 0n) return 2n;
  if (n % 3n === 0n) return 3n;
  while (true) {
    const c = randBigBelow(n);
    const f = x => (x * x + c) % n;
    let x = randBigBelow(n), y = x, d = 1n;
    while (d === 1n) {
      x = f(x); y = f(f(y));
      d = gcdBig(x > y ? x - y : y - x, n);
    }
    if (d !== n) return d;
  }
}
function factorRec(n, out) {
  if (n === 1n) return;
  if (isPrimeBig(n)) { out.set(n, (out.get(n) || 0) + 1); return; }
  const d = pollardRho(n);
  factorRec(d, out); factorRec(n / d, out);
}
function solveKeypad(seen) {
  const x = seen.map(v => BigInt(v));
  if (x.every(v => v === x[0])) return [Number(x[0]), Number(x[0]), Number(x[0])];
  const diffs = []; for (let i = 0; i + 1 < x.length; i++) diffs.push(x[i + 1] - x[i]);
  let g = 0n;
  for (let i = 0; i + 2 < diffs.length; i++) {
    const det = diffs[i + 2] * diffs[i] - diffs[i + 1] * diffs[i + 1];
    if (det !== 0n) g = gcdBig(g, det);
  }
  if (g === 0n) {
    // No wraparound evidence: try exact integer recurrence x' = a*x + c.
    for (let i = 0; i + 1 < diffs.length; i++) {
      if (diffs[i] !== 0n && diffs[i + 1] % diffs[i] === 0n) {
        const a = diffs[i + 1] / diffs[i];
        const c = x[i + 1] - a * x[i];
        if (x.every((_, j) => j === 0 || x[j] === a * x[j - 1] + c)) {
          let last = x[x.length - 1]; const out = [];
          for (let k = 0; k < 3; k++) { last = a * last + c; out.push(Number(last)); }
          return out;
        }
      }
    }
    return [Number(x[x.length - 1]), Number(x[x.length - 1]), Number(x[x.length - 1])];
  }
  const maxSeen = x.reduce((m, v) => v > m ? v : m, 0n);
  const fac = new Map(); factorRec(g, fac);
  // enumerate divisors
  const primes = [...fac.entries()];
  let divisors = [1n];
  for (const [p, e] of primes) {
    const cur = divisors.slice(); let mult = 1n;
    for (let k = 1; k <= e; k++) { mult *= p; for (const d of cur) divisors.push(d * mult); }
  }
  divisors.sort((a, b) => b < a ? 1 : b > a ? -1 : 0);
  for (const m of divisors) {
    if (m <= maxSeen || m >= (1n << 40n)) continue;
    const dd = diffs.map(d => modBig(d, m));
    let used = false;
    for (let i = 0; i + 1 < dd.length; i++) {
      if (dd[i] === 0n) continue;
      const gg = gcdBig(dd[i], m);
      if (dd[i + 1] % gg !== 0n) break;
      used = true;
      const [_, inv] = egcdBig(dd[i] / gg, m / gg); // inv of dd[i]/gg mod m/gg
      const a0 = modBig((dd[i + 1] / gg) * modBig(inv, m / gg), m / gg);
      let found = null;
      for (let t = 0n; t < gg; t++) {
        const a = a0 + t * (m / gg);
        const c = modBig(x[1] - a * x[0], m);
        let ok = true;
        for (let j = 0; j + 1 < x.length; j++) if (modBig(a * x[j] + c, m) !== x[j + 1]) { ok = false; break; }
        if (ok) { found = [a, c]; break; }
      }
      if (found) {
        let last = x[x.length - 1]; const out = [];
        for (let k = 0; k < 3; k++) { last = modBig(found[0] * last + found[1], m); out.push(Number(last)); }
        return out;
      }
      break; // this first non-zero diff determined a candidates; move to next m
    }
    if (!used) {
      // all diffs 0 mod m — cannot determine, try next divisor
      continue;
    }
  }
  return [Number(x[x.length - 1]), Number(x[x.length - 1]), Number(x[x.length - 1])];
}

/* ---------- 2. cipher: Vigenere ---------- */
const CIPHER_CORPUS = `
THE OLD VAULT STOOD AT THE END OF A LONG AND DARK CORRIDOR, AND NOBODY IN THE
TOWN REMEMBERED WHEN IT HAD LAST BEEN OPENED. EVERY NIGHT THE WATCHMAN WALKED
ROUND THE BUILDING WITH HIS LANTERN, AND EVERY MORNING THE DOORS WERE LOCKED
AND THE STREETS WERE QUIET. THE LETTER ARRIVED ON A TUESDAY, SEALED WITH WAX
AND WRITTEN IN A STEADY HAND. IT SAID ONLY THAT THE MONEY WAS TO BE READY
BEFORE MIDNIGHT, AND THAT NO ONE WAS TO BE HARMED IN THE WHOLE AFFAIR.
WHEN THE TRAIN PULLED INTO THE STATION THE PLATFORM WAS CROWDED WITH PEOPLE
CARRYING BAGS AND BOXES, AND THE AIR SMELLED OF RAIN AND NEWSPAPER INK. A
WOMAN IN A GREEN COAT WAITED BY THE GATE WITH A SMALL CHILD IN HER ARMS, AND
SHE LOOKED AT EVERY FACE THAT PASSED HER AS THOUGH SHE WERE SEARCHING FOR
SOMEONE SHE HAD KNOWN A LONG TIME AGO. THE CONDUCTOR CALLED OUT THE NAMES OF
THE STOPS, AND ONE BY ONE THE PASSENGERS STOOD UP AND GATHERED THEIR THINGS.
IT WAS A SIMPLE PLAN, AND IT HAD BEEN PRACTISED A HUNDRED TIMES IN THE
KITCHEN OF A SMALL HOUSE OVERLOOKING THE HARBOUR. FIRST THE BOAT WOULD LEAVE
THE PIER JUST AFTER DARK, THEN THE LIGHTS WOULD BE PUT OUT, AND THEN THE MEN
WOULD WAIT IN THE SHADOWS UNTIL THE SHIP HAD TURNED HER SIDE TO THE OPEN
WATER. THEY HAD NO WEAPONS, ONLY A MAP AND A ROPELADDER, AND THE TIDE WAS
RISING FAST WHEN THEY BEGAN TO CLIMB.
THE GARDEN BEHIND THE HOUSE WAS FULL OF ROSES AND OLD STONE STATUES, AND THE
PATHS WERE COVERED WITH FALLEN LEAVES. EVERY SUMMER THE FAMILY CAME HOME FOR
A FEW WEEKS, AND EVERY SUMMER THE CHILDREN RAN THROUGH THE LONG ROOMS AND
PLAYED HIDE AND SEEK AMONG THE CURTAINS. THE GRANDMOTHER KEPT A BOOK OF ALL
THE LETTERS THAT HAD EVER BEEN WRITTEN TO HER, AND SHE READ THEM ALOUD ON
RAINY AFTERNOONS, WHILE THE RAIN DRUMMED ON THE WINDOWS AND THE SAMOVAR
STEAMED ON THE TABLE BESIDE HER CHAIR.
TO BREAK A CODE IS TO LISTEN CAREFULLY TO THE LETTERS THEMSELVES, FOR A
SECRET KEY WILL CHANGE THE SHAPE OF THE LANGUAGE BUT IT CANNOT CHANGE THE
HABITS OF THE WRITER. SOME LETTERS ARE ALWAYS COMMON, SOME PAIRS OF LETTERS
ALWAYS FOLLOW ONE ANOTHER, AND SOME WORDS ARE SO OFTEN USED THAT THEY LEAVE
A PATTERN IN THE TEXT LIKE FOOTPRINTS IN SOFT DUST. THE CRACKER WHO UNDERSTANDS
THESE HABITS CAN UNDO THE WORK OF THE CIPHER, ONE COLUMN AT A TIME, UNTIL THE
PLAIN WORDS RISE AGAIN FROM UNDER THE SHIFTING LETTERS.
THE MARKET OPENED BEFORE SUNRISE, AND THE FARMERS BROUGHT THEIR VEGETABLES IN
BASKETS AND WOODEN BOXES. WOMEN IN APRONS BARGAINED OVER APPLES AND CHEESE,
WHILE THE BUTCHERS CUT MEAT ON COLD STONE TABLES. A BOY SOLD NEWSPAPERS AT
THE CORNER, CALLING OUT THE HEADLINES IN A LOUD VOICE, AND THE POSTMAN
DELIVERED LETTERS TO THE SHOPS ALONG THE STREET. BY THE TIME THE BELL TOLLED
TWELVE THE SQUARE WAS EMPTY, AND THE FIRST CLOUDS HAD GATHERED OVER THE HILLS.
HE OPENED THE DOOR SLOWLY AND STEPPED INTO THE ROOM, WHICH WAS FULL OF THE
SMELL OF WOOD SMOKE AND PAPER. ON THE TABLE LAY A SINGLE SHEET OF WRITING,
AND BESIDE IT A KEY OF BRASS, WARM FROM THE HAND THAT HAD HELD IT. THE MAN
READ THE LETTER TWICE, AND THEN HE LAID IT DOWN AND LOOKED OUT OF THE WINDOW
AT THE RIVER, WHERE A FERRY WAS CROSSING WITH ITS LAMP STILL LIT AGAINST
THE GROWING DARKNESS OF THE EVENING.
`;
const CIPHER_FREQ = [8.2, 1.5, 2.8, 4.3, 12.7, 2.2, 2.0, 6.1, 7.0, 0.15, 0.8, 4.0, 2.4, 6.7, 7.5, 1.9, 0.1, 6.0, 6.3, 9.1, 2.8, 1.0, 2.4, 0.15, 2.0, 0.07];
function buildQuadgramTable() {
  const counts = new Float64Array(26 * 26 * 26 * 26);
  const text = CIPHER_CORPUS.toUpperCase().replace(/[^A-Z]/g, '');
  let total = 0;
  for (let i = 0; i + 3 < text.length; i++) {
    const idx = (((text.charCodeAt(i) - 65) * 26 + (text.charCodeAt(i + 1) - 65)) * 26 + (text.charCodeAt(i + 2) - 65)) * 26 + (text.charCodeAt(i + 3) - 65);
    counts[idx]++; total++;
  }
  const logTable = new Float64Array(counts.length);
  const floor = Math.log(0.01 / (total + 1));
  for (let i = 0; i < counts.length; i++) logTable[i] = counts[i] > 0 ? Math.log(counts[i] / total) : floor;
  return logTable;
}
const QUAD = buildQuadgramTable();
function quadScore(letters) {
  if (letters.length < 4) return 0;
  let s = 0;
  for (let i = 0; i + 3 < letters.length; i++) {
    s += QUAD[((letters[i] * 26 + letters[i + 1]) * 26 + letters[i + 2]) * 26 + letters[i + 3]];
  }
  return s;
}
function decryptLetters(letters, key) {
  const L = key.length; const out = new Array(letters.length);
  for (let i = 0; i < letters.length; i++) out[i] = (letters[i] - key[i % L] + 26) % 26;
  return out;
}
function mulberry32(seed) { let a = seed >>> 0; return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hillClimb(letters, startKey) {
  const key = startKey.slice();
  let best = quadScore(decryptLetters(letters, key));
  for (let pass = 0; pass < 8; pass++) {
    let improved = false;
    for (let p = 0; p < key.length; p++) {
      const orig = key[p];
      let bestV = orig, bestSc = best;
      for (let v = 0; v < 26; v++) {
        if (v === orig) continue;
        key[p] = v;
        const sc = quadScore(decryptLetters(letters, key));
        if (sc > bestSc + 1e-9) { bestSc = sc; bestV = v; }
      }
      key[p] = bestV; best = bestSc;
      if (bestV !== orig) improved = true;
    }
    if (!improved) break;
  }
  return { key: key.slice(), score: best };
}
function chiKey(letters, L) {
  const key = new Array(L).fill(0);
  for (let p = 0; p < L; p++) {
    let bestV = 0, bestChi = Infinity;
    for (let v = 0; v < 26; v++) {
      const obs = new Array(26).fill(0); let n = 0;
      for (let i = p; i < letters.length; i += L) { obs[(letters[i] - v + 26) % 26]++; n++; }
      let chi = 0;
      for (let c = 0; c < 26; c++) { const exp = CIPHER_FREQ[c] / 100 * n; chi += (obs[c] - exp) * (obs[c] - exp) / exp; }
      if (chi < bestChi) { bestChi = chi; bestV = v; }
    }
    key[p] = bestV;
  }
  return key;
}
function solveCipher(text) {
  const letters = []; const posMap = [];
  for (let i = 0; i < text.length; i++) { const ch = text[i]; if (ch >= 'A' && ch <= 'Z') { letters.push(ch.charCodeAt(0) - 65); posMap.push(i); } }
  if (!letters.length) return text;
  // IC per length for ranking
  const icByL = [];
  for (let L = 4; L <= 12; L++) {
    let icSum = 0;
    for (let p = 0; p < L; p++) {
      const counts = new Array(26).fill(0); let n = 0;
      for (let i = p; i < letters.length; i += L) { counts[letters[i]]++; n++; }
      if (n > 1) { let s = 0; for (let c = 0; c < 26; c++) s += counts[c] * (counts[c] - 1); icSum += s / (n * (n - 1)); }
    }
    icByL.push({ L, ic: icSum / L });
  }
  const ranked = icByL.slice().sort((a, b) => b.ic - a.ic);
  const candidates = ranked.slice(0, 4).map(x => x.L);
  // always also try the rest if text is long enough (cheap insurance)
  if (letters.length >= 250) { for (const x of icByL) if (!candidates.includes(x.L)) candidates.push(x.L); }
  else if (letters.length >= 120) {
    // Short texts: try all lengths, but with fewer restarts (see below).
    for (const x of icByL) if (!candidates.includes(x.L)) candidates.push(x.L);
  }
  let bestOverall = null;
  for (const L of candidates) {
    const starts = [chiKey(letters, L)];
    const rng = mulberry32(12345 + L * 7919);
    const restarts = letters.length >= 200 ? 3 : (candidates.length > 4 ? 1 : 2);
    for (let r = 0; r < restarts; r++) { const k = new Array(L); for (let p = 0; p < L; p++) k[p] = Math.floor(rng() * 26); starts.push(k); }
    for (const st of starts) {
      const res = hillClimb(letters, st);
      // slight penalty per extra key letter to counter overfitting on short texts
      const adj = res.score - (L - 4) * 2.0;
      if (!bestOverall || adj > bestOverall.adj) bestOverall = { key: res.key, score: res.score, adj };
    }
  }
  const dec = decryptLetters(letters, bestOverall.key);
  const out = text.split('');
  for (let i = 0; i < dec.length; i++) out[posMap[i]] = String.fromCharCode(dec[i] + 65);
  return out.join('');
}

/* ---------- 3. dials: linear system mod 5 ---------- */
function mod5Inv(a) { return [0, 1, 3, 2, 4][a]; }
function solveDials(n, grid) {
  const N = n * n;
  const mat = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const row = new Array(N + 1).fill(0);
    const idx = (rr, cc) => rr * n + cc;
    row[idx(r, c)] = (row[idx(r, c)] + 1) % 5;
    if (r > 0) row[idx(r - 1, c)] = (row[idx(r - 1, c)] + 1) % 5;
    if (r + 1 < n) row[idx(r + 1, c)] = (row[idx(r + 1, c)] + 1) % 5;
    if (c > 0) row[idx(r, c - 1)] = (row[idx(r, c - 1)] + 1) % 5;
    if (c + 1 < n) row[idx(r, c + 1)] = (row[idx(r, c + 1)] + 1) % 5;
    row[N] = ((5 - (grid[r][c] % 5)) % 5);
    mat.push(row);
  }
  const pivotColOfRow = new Array(N).fill(-1);
  let row = 0;
  for (let col = 0; col < N && row < N; col++) {
    let piv = -1;
    for (let i = row; i < N; i++) if (mat[i][col] % 5 !== 0) { piv = i; break; }
    if (piv === -1) continue;
    if (piv !== row) { const t = mat[piv]; mat[piv] = mat[row]; mat[row] = t; }
    const inv = mod5Inv(mat[row][col] % 5);
    for (let j = col; j <= N; j++) mat[row][j] = (mat[row][j] * inv) % 5;
    for (let i = 0; i < N; i++) {
      if (i === row || mat[i][col] === 0) continue;
      const factor = mat[i][col];
      for (let j = col; j <= N; j++) { mat[i][j] = (mat[i][j] - factor * mat[row][j]) % 5; if (mat[i][j] < 0) mat[i][j] += 5; }
    }
    pivotColOfRow[row] = col; row++;
  }
  const sol = new Array(N).fill(0);
  for (let i = 0; i < N; i++) if (pivotColOfRow[i] >= 0) sol[pivotColOfRow[i]] = ((mat[i][N] % 5) + 5) % 5;
  const out = [];
  for (let r = 0; r < n; r++) { const rr = []; for (let c = 0; c < n; c++) rr.push(sol[r * n + c]); out.push(rr); }
  return out;
}

/* ---------- 4. picture: nonogram ---------- */
function lineOptions(clue, known) {
  const L = known.length; const res = [];
  if (clue.length === 0) {
    if (known.every(v => v !== 1)) res.push(new Array(L).fill(0));
    return res;
  }
  function rec(runIdx, pos, cur) {
    if (runIdx === clue.length) {
      const done = cur.slice();
      for (let i = pos; i < L; i++) done[i] = 0;
      if (done.every((v, i) => known[i] === -1 || known[i] === v)) res.push(done);
      return;
    }
    const len = clue[runIdx];
    let rest = 0; for (let k = runIdx + 1; k < clue.length; k++) rest += clue[k] + 1;
    for (let start = pos; start + len + rest <= L; start++) {
      let ok = true;
      for (let i = pos; i < start; i++) if (known[i] === 1) { ok = false; break; }
      if (ok) for (let i = start; i < start + len; i++) if (known[i] === 0) { ok = false; break; }
      if (!ok) continue;
      const next = cur.slice();
      for (let i = pos; i < start; i++) next[i] = 0;
      for (let i = start; i < start + len; i++) next[i] = 1;
      // one empty separator cell between runs; the next call starts after it
      if (runIdx + 1 < clue.length) next[start + len] = 0;
      else for (let i = start + len; i < L; i++) next[i] = 0;
      rec(runIdx + 1, start + len + 1, next);
    }
  }
  rec(0, 0, new Array(L).fill(-1));
  return res;
}
function propagate(grid, rowsClues, colsClues) {
  const R = grid.length, C = grid[0].length;
  // First pass: validate every row / column against current grid (no mutation).
  // If any line has no option, the state is dead — return null immediately,
  // before any forced-cell deduction from other lines can corrupt the state.
  // (Deducing a cell from a line that is itself inconsistent would otherwise
  // be used to "fix" an already-dead state.)
  function validate() {
    for (let r = 0; r < R; r++) if (lineOptions(rowsClues[r], grid[r]).length === 0) return false;
    for (let c = 0; c < C; c++) {
      const colKnown = []; for (let r = 0; r < R; r++) colKnown.push(grid[r][c]);
      if (lineOptions(colsClues[c], colKnown).length === 0) return false;
    }
    return true;
  }
  if (!validate()) return null;
  let changed = true;
  while (changed) {
    changed = false;
    for (let r = 0; r < R; r++) {
      const opts = lineOptions(rowsClues[r], grid[r]);
      if (opts.length === 0) return null;
      const forced = [];
      for (let c = 0; c < C; c++) {
        if (grid[r][c] !== -1) continue;
        let allOne = true, allZero = true;
        for (const o of opts) { if (o[c] === 0) allOne = false; if (o[c] === 1) allZero = false; }
        if (allOne && !allZero) forced.push([c, 1]);
        else if (allZero && !allOne) forced.push([c, 0]);
      }
      for (const [c, v] of forced) { grid[r][c] = v; changed = true; }
      if (changed && !validate()) return null;
    }
    for (let c = 0; c < C; c++) {
      const colKnown = []; for (let r = 0; r < R; r++) colKnown.push(grid[r][c]);
      const opts = lineOptions(colsClues[c], colKnown);
      if (opts.length === 0) return null;
      const forced = [];
      for (let r = 0; r < R; r++) {
        if (grid[r][c] !== -1) continue;
        let allOne = true, allZero = true;
        for (const o of opts) { if (o[r] === 0) allOne = false; if (o[r] === 1) allZero = false; }
        if (allOne && !allZero) forced.push([r, 1]);
        else if (allZero && !allOne) forced.push([r, 0]);
      }
      for (const [r, v] of forced) { grid[r][c] = v; changed = true; }
      if (changed && !validate()) return null;
    }
  }
  return grid;
}
function solveNonogram(rowsClues, colsClues) {
  const R = rowsClues.length, C = colsClues.length;
  const start = Array.from({ length: R }, () => new Array(C).fill(-1));
  function search(grid) {
    const g = grid.map(row => row.slice());
    if (!propagate(g, rowsClues, colsClues)) return null;
    let best = null; // {type, idx, opts}
    for (let r = 0; r < R; r++) {
      if (g[r].some(v => v === -1)) {
        const opts = lineOptions(rowsClues[r], g[r]);
        if (!best || opts.length < best.opts.length) best = { type: 'r', idx: r, opts };
      }
    }
    for (let c = 0; c < C; c++) {
      let open = false; for (let r = 0; r < R; r++) if (g[r][c] === -1) open = true;
      if (open) {
        const colKnown = []; for (let r = 0; r < R; r++) colKnown.push(g[r][c]);
        const opts = lineOptions(colsClues[c], colKnown);
        if (!best || opts.length < best.opts.length) best = { type: 'c', idx: c, opts };
      }
    }
    if (!best) return g; // all filled
    for (const opt of best.opts) {
      const ng = g.map(row => row.slice());
      if (best.type === 'r') { for (let c = 0; c < C; c++) ng[best.idx][c] = opt[c]; }
      else { for (let r = 0; r < R; r++) ng[r][best.idx] = opt[r]; }
      const res = search(ng);
      if (res) return res;
    }
    return null;
  }
  const sol = search(start);
  if (!sol) return rowsClues.map(() => '.'.repeat(C));
  return sol.map(row => row.map(v => v === 1 ? '#' : '.').join(''));
}

/* ---------- 5. lasers ---------- */
const DIRS = [[-1, 0], [0, 1], [1, 0], [0, -1]]; // up, right, down, left
function mirrorFor(inDir, outDir) {
  // '/' : up<->right, down<->left ; '\' : up<->left, down<->right
  const slash = (inDir === 0 && outDir === 1) || (inDir === 1 && outDir === 0) || (inDir === 2 && outDir === 3) || (inDir === 3 && outDir === 2);
  return slash ? '/' : '\\';
}
class Heap {
  constructor(cmp) { this.a = []; this.cmp = cmp; }
  get size() { return this.a.length; }
  push(x) { const a = this.a; a.push(x); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (this.cmp(a[i], a[p]) < 0) { const t = a[i]; a[i] = a[p]; a[p] = t; i = p; } else break; } }
  pop() { const a = this.a; const top = a[0]; const last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { let l = 2 * i + 1, r = l + 1, m = i; if (l < a.length && this.cmp(a[l], a[m]) < 0) m = l; if (r < a.length && this.cmp(a[r], a[m]) < 0) m = r; if (m === i) break; const t = a[i]; a[i] = a[m]; a[m] = t; i = m; } } return top; }
}
function solveLasers(grid, k) {
  const R = grid.length, C = grid[0].length;
  const crystalIndex = new Map();
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) if (grid[r][c] === '*') crystalIndex.set(r + ',' + c, crystalIndex.size);
  const totalCrystals = crystalIndex.size;
  const full = totalCrystals === 0 ? 0 : (1 << totalCrystals) - 1;
  if (totalCrystals === 0) return [];
  const heap = new Heap((a, b) => (totalCrystals - popcount(b.mask) - (totalCrystals - popcount(a.mask))) || (a.turns - b.turns));
  function popcount(x) { let n = 0; while (x) { n += x & 1; x >>= 1; } return n; }
  const start = { r: 0, c: -1, dir: 1, mask: 0, mirrors: [], visited: new Set(), turns: 0 };
  heap.push(start);
  const seenStates = new Set();
  let guard = 0;
  while (heap.size && guard++ < 200000) {
    const s = heap.pop();
    const stateKey = [s.r, s.c, s.dir, s.mask, s.turns, s.mirrors.map(m => m[0] + ',' + m[1]).sort().join(';')].join('|');
    if (seenStates.has(stateKey)) continue;
    seenStates.add(stateKey);
    const [dr, dc] = DIRS[s.dir];
    let nr = s.r, nc = s.c, curMask = s.mask;
    const segVisited = new Set(s.visited);
    while (true) {
      nr += dr; nc += dc;
      if (nr < 0 || nr >= R || nc < 0 || nc >= C) break;
      const cell = grid[nr][nc];
      if (cell === '#') break;
      const vkey = nr + ',' + nc;
      if (segVisited.has(vkey)) break;
      segVisited.add(vkey);
      if (cell === '*') {
        const bit = crystalIndex.get(vkey);
        curMask |= (1 << bit);
        if (curMask === full) return s.mirrors.map(m => [m[0], m[1], m[2]]);
      }
      if (cell === '.' && s.turns < k) {
        for (const nd of [(s.dir + 3) % 4, (s.dir + 1) % 4]) {
          const nm = mirrorFor(s.dir, nd);
          heap.push({ r: nr, c: nc, dir: nd, mask: curMask, mirrors: s.mirrors.concat([[nr, nc, nm]]), visited: new Set(segVisited), turns: s.turns + 1 });
        }
      }
      // if cell is '*' or '.', continue straight
    }
  }
  return [];
}

/* ---------- 6. guards ---------- */
function lcmBig(a, b) { const g = gcdNum(a, b); return a / g * b; }
function gcdNum(a, b) { while (b) { const t = a % b; a = b; b = t; } return a; }
function solveGuards(grid, guards) {
  const R = grid.length, C = grid[0].length;
  let sr = -1, sc = -1, er = -1, ec = -1;
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { if (grid[r][c] === 'S') { sr = r; sc = c; } if (grid[r][c] === 'E') { er = r; ec = c; } }
  if (sr < 0) return '';
  let P = 1; for (const g of guards) if (g.path.length) P = lcmBig(P, g.path.length);
  if (P > 200000) P = 200000; // safety; instances are expected to have modest periods
  const guardPos = (gi, t) => { const p = guards[gi].path; return p[((t % p.length) + p.length) % p.length]; };
  // vision sets per phase
  const seenByPhase = [];
  for (let phase = 0; phase < P; phase++) {
    const set = new Set();
    for (let gi = 0; gi < guards.length; gi++) {
      const [gr, gc] = guardPos(gi, phase);
      const [nr, nc] = guardPos(gi, phase + 1);
      set.add(gr * C + gc);
      const dx = nr - gr, dy = nc - gc;
      if (Math.abs(dx) + Math.abs(dy) === 1) {
        for (let s = 1; s <= 4; s++) {
          const vr = gr + dx * s, vc = gc + dy * s;
          if (vr < 0 || vr >= R || vc < 0 || vc >= C || grid[vr][vc] === '#') break;
          set.add(vr * C + vc);
        }
      }
    }
    seenByPhase.push(set);
  }
  const moves = [['U', -1, 0], ['D', 1, 0], ['L', 0, -1], ['R', 0, 1], ['W', 0, 0]];
  const startKey = sr + ',' + sc + ',0';
  const prev = new Map(); // key -> [prevKey, move]
  const visited = new Set([startKey]);
  const queue = [{ r: sr, c: sc, phase: 0 }];
  let qi = 0;
  while (qi < queue.length) {
    const cur = queue[qi++];
    const curKey = cur.r + ',' + cur.c + ',' + cur.phase;
    for (const [ch, dr, dc] of moves) {
      const nr = cur.r + dr, nc = cur.c + dc;
      if (nr < 0 || nr >= R || nc < 0 || nc >= C || grid[nr][nc] === '#') continue;
      // swap check: a guard moving from (nr,nc) at cur tick to (cur.r,cur.c) at next tick
      let bad = false;
      for (let gi = 0; gi < guards.length; gi++) {
        const [gr, gc] = guardPos(gi, cur.phase);
        const [nGr, nGc] = guardPos(gi, cur.phase + 1);
        if (gr === nr && gc === nc && nGr === cur.r && nGc === cur.c) { bad = true; break; }
      }
      if (bad) continue;
      const nPhase = (cur.phase + 1) % P;
      if (seenByPhase[nPhase].has(nr * C + nc)) continue;
      const nKey = nr + ',' + nc + ',' + nPhase;
      if (visited.has(nKey)) continue;
      visited.add(nKey); prev.set(nKey, [curKey, ch]);
      if (nr === er && nc === ec) {
        let path = '', k = nKey;
        while (prev.has(k)) { const [pk, mv] = prev.get(k); path = mv + path; k = pk; }
        return path;
      }
      queue.push({ r: nr, c: nc, phase: nPhase });
    }
  }
  return '';
}

/* ---------- 7. crates (Sokoban) ---------- */
function solveCrates(grid) {
  const R = grid.length, C = grid[0].length;
  const isWall = (r, c) => r < 0 || r >= R || c < 0 || c >= C || grid[r][c] === '#';
  const targets = new Set(); let player = null; let crates0 = [];
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
    const ch = grid[r][c];
    if (ch === '.' || ch === '*' || ch === '+') targets.add(r * C + c);
    if (ch === '@' || ch === '+') player = [r, c];
    if (ch === '$' || ch === '*') crates0.push(r * C + c);
  }
  if (!player) return '';
  crates0.sort((a, b) => a - b);
  const D = [['U', -1, 0], ['D', 1, 0], ['L', 0, -1], ['R', 0, 1]];
  const isDead = (crates) => {
    const set = new Set(crates);
    for (const idx of crates) {
      if (targets.has(idx)) continue;
      const r = Math.floor(idx / C), c = idx % C;
      const up = isWall(r - 1, c), down = isWall(r + 1, c), left = isWall(r, c - 1), right = isWall(r, c + 1);
      if ((up && left) || (up && right) || (down && left) || (down && right)) return true;
      if (up || down) {
        let ok = false;
        for (let cc = c - 1; cc >= 0 && !isWall(r, cc); cc--) if (targets.has(r * C + cc)) ok = true;
        for (let cc = c + 1; cc < C && !isWall(r, cc); cc++) if (targets.has(r * C + cc)) ok = true;
        if (!ok) return true;
      }
      if (left || right) {
        let ok = false;
        for (let rr = r - 1; rr >= 0 && !isWall(rr, c); rr--) if (targets.has(rr * C + c)) ok = true;
        for (let rr = r + 1; rr < R && !isWall(rr, c); rr++) if (targets.has(rr * C + c)) ok = true;
        if (!ok) return true;
      }
    }
    for (let r = 0; r + 1 < R; r++) for (let c = 0; c + 1 < C; c++) {
      const cells = [r * C + c, r * C + c + 1, (r + 1) * C + c, (r + 1) * C + c + 1];
      if (cells.every(i => isWall(Math.floor(i / C), i % C) || set.has(i))) {
        if (cells.some(i => set.has(i) && !targets.has(i))) return true;
      }
    }
    return false;
  };
  const heuristic = (crates) => {
    let h = 0;
    for (const idx of crates) {
      if (targets.has(idx)) continue;
      const r = Math.floor(idx / C), c = idx % C;
      let best = Infinity;
      for (const t of targets) { const d = Math.abs(Math.floor(t / C) - r) + Math.abs((t % C) - c); if (d < best) best = d; }
      h += best;
    }
    return h;
  };
  const goal = (crates) => crates.every(i => targets.has(i));
  if (goal(crates0)) return '';
  const keyOf = (crates, pr) => crates.join(',') + '|' + pr;
  const heap = new Heap((a, b) => a.f - b.f);
  heap.push({ f: heuristic(crates0), g: 0, crates: crates0.slice(), player: player[0] * C + player[1] });
  const bestG = new Map(); bestG.set(keyOf(crates0, player[0] * C + player[1]), 0);
  const parent = new Map(); // key -> [prevKey, moveString]
  let guard = 0;
  while (heap.size && guard++ < 300000) {
    const node = heap.pop();
    const k = keyOf(node.crates, node.player);
    if (bestG.has(k) && node.g > bestG.get(k)) continue;
    if (goal(node.crates)) {
      let path = '', cur = k;
      while (parent.has(cur)) { const [pk, mv] = parent.get(cur); path = mv + path; cur = pk; }
      return path;
    }
    const crateSet = new Set(node.crates);
    // player reachability (BFS) avoiding walls/crates
    const distParent = new Map(); // idx -> [prevIdx, moveChar]
    const seenP = new Set([node.player]);
    const pq = [node.player]; let pqi = 0;
    distParent.set(node.player, null);
    while (pqi < pq.length) {
      const curIdx = pq[pqi++]; const cr = Math.floor(curIdx / C), cc = curIdx % C;
      for (const [ch, dr, dc] of D) {
        const nr = cr + dr, nc = cc + dc;
        if (isWall(nr, nc)) continue;
        const ni = nr * C + nc;
        if (crateSet.has(ni) || seenP.has(ni)) continue;
        seenP.add(ni); distParent.set(ni, [curIdx, ch]); pq.push(ni);
      }
    }
    const walkTo = (targetIdx) => {
      if (!distParent.has(targetIdx)) return null;
      let s = '', cur = targetIdx;
      while (distParent.get(cur)) { const [pk, ch] = distParent.get(cur); s = ch + s; cur = pk; }
      return s;
    };
    for (const crateIdx of node.crates) {
      const cr = Math.floor(crateIdx / C), cc = crateIdx % C;
      for (const [ch, dr, dc] of D) {
        const destR = cr + dr, destC = cc + dc;
        const behindR = cr - dr, behindC = cc - dc;
        if (isWall(destR, destC) || isWall(behindR, behindC)) continue;
        const destIdx = destR * C + destC, behindIdx = behindR * C + behindC;
        if (crateSet.has(destIdx)) continue;
        const walk = walkTo(behindIdx);
        if (walk === null) continue;
        const newCrates = node.crates.filter(x => x !== crateIdx).concat([destIdx]).sort((a, b) => a - b);
        if (isDead(newCrates)) continue;
        const newPlayer = crateIdx;
        const nk = keyOf(newCrates, newPlayer);
        const ng = node.g + 1;
        if (bestG.has(nk) && bestG.get(nk) <= ng) continue;
        bestG.set(nk, ng);
        parent.set(nk, [k, walk + ch]);
        heap.push({ f: ng + heuristic(newCrates), g: ng, crates: newCrates, player: newPlayer });
      }
    }
  }
  return '';
}

/* ---------- 8. loot: 2D knapsack via Pareto frontier ---------- */
function solveLoot(W, V, items) {
  // Pareto frontier DP over the smaller dimension (swap axes if needed so the
  // array is indexed by the smaller bound). States are sorted by the other
  // dimension ascending with strictly increasing gold; dominated states drop.
  // Items with w === 0 (or v === 0 after swapping) are handled by the same
  // loop: processing an item once per weight bucket is safe because the
  // source bucket is read before the target bucket is updated within the
  // same item iteration only when w > 0; for w === 0 the source and target
  // are the same bucket, so snapshot the source first.
  let sw = W, sv = V, items2 = items;
  let swapped = false;
  if (V < W) { swapped = true; sw = V; sv = W; items2 = items.map(it => ({ w: it.v, v: it.w, gold: it.gold })); }
  const dp = Array.from({ length: sw + 1 }, () => []);
  dp[0] = [{ v: 0, gold: 0, prev: null, item: -1 }];
  for (let idx = 0; idx < items2.length; idx++) {
    const { w, v, gold } = items2[idx];
    if (w > sw || v > sv || w < 0 || v < 0) continue;
    for (let ww = sw; ww >= w; ww--) {
      const src = dp[ww - w];
      if (!src.length) continue;
      const added = [];
      for (const s of src) { const nv = s.v + v; if (nv <= sv) added.push({ v: nv, gold: s.gold + gold, prev: s, item: idx }); }
      if (!added.length) continue;
      const merged = [];
      let i = 0, j = 0;
      while (i < dp[ww].length || j < added.length) {
        if (j >= added.length || (i < dp[ww].length && dp[ww][i].v < added[j].v)) merged.push(dp[ww][i++]);
        else if (i >= dp[ww].length || added[j].v < dp[ww][i].v) merged.push(added[j++]);
        else merged.push(dp[ww][i].gold >= added[j].gold ? dp[ww][i++] : added[j++]);
      }
      const pruned = []; let bestGold = -Infinity;
      for (const st of merged) {
        if (st.gold > bestGold) { pruned.push(st); bestGold = st.gold; }
      }
      dp[ww] = pruned;
    }
  }
  let best = dp[0][0];
  for (const arr of dp) for (const st of arr) if (st.gold > best.gold) best = st;
  const out = [];
  for (let s = best; s && s.item >= 0; s = s.prev) out.push(s.item);
  out.sort((a, b) => a - b);
  return out;
}

/* ---------- dispatch ---------- */
globalThis.crack = function (lock) {
  switch (lock.type) {
    case 'keypad': return solveKeypad(lock.seen);
    case 'cipher': return solveCipher(lock.text);
    case 'dials': return solveDials(lock.n, lock.grid);
    case 'picture': return solveNonogram(lock.rows, lock.cols);
    case 'lasers': return solveLasers(lock.grid, lock.mirrors);
    case 'guards': return solveGuards(lock.grid, lock.guards);
    case 'crates': return solveCrates(lock.grid);
    case 'loot': return solveLoot(lock.weight, lock.volume, lock.items);
    default: return null;
  }
};
