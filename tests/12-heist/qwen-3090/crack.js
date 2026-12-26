/* crack.js — the heist cracker.
 * Classic script (no modules, no imports/exports, no DOM, no files, no network).
 * Sets globalThis.crack(lock) -> answer for the 8 lock types.
 */
(function () {
"use strict";

/* ================= small helpers ================= */

function gcdB(a, b) {
  a = a < 0n ? -a : a; b = b < 0n ? -b : b;
  while (b) { const t = a % b; a = b; b = t; }
  return a;
}
function modB(a, m) { const r = a % m; return r < 0n ? r + m : r; }
function modInvB(a, m) {
  let old_r = modB(a, m), r = m, old_s = 1n, s = 0n;
  while (r !== 0n) {
    const q = old_r / r;
    let t = old_r - q * r; old_r = r; r = t;
    t = old_s - q * s; old_s = s; s = t;
  }
  if (old_r !== 1n) return null;
  return modB(old_s, m);
}

/* ================= 1) keypad: LCG recovery ================= */

function fitLCG(seen, m) {
  // find (a,c) with x_{i+1} === (a*x_i + c) mod m for all i, else null
  const n = seen.length;
  if (n < 2) return null;
  const x = seen.map(v => BigInt(v));
  const d = [];
  for (let i = 0; i + 1 < n; i++) d.push(modB(x[i + 1] - x[i], m));
  let cands;
  if (d[0] === 0n) {
    for (let i = 1; i < d.length; i++) if (d[i] !== 0n) return null;
    cands = [0n]; // constant-from-start; any a works, c forced below
  } else if (n >= 3) {
    const g = gcdB(d[0], m);
    if (d[1] % g !== 0n) return null;
    const a0 = modB((d[1] / g) * modInvB(d[0] / g, m / g), m / g);
    const step = m / g;
    const cnt = g > 4096n ? 4096n : g;
    cands = [];
    for (let k = 0n; k < cnt; k++) cands.push(modB(a0 + k * step, m));
  } else {
    cands = [0n, 1n];
  }
  for (const a of cands) {
    const c = modB(x[1] - a * x[0], m);
    let ok = true;
    for (let i = 0; i + 1 < n; i++) {
      if (modB(a * x[i] + c, m) !== x[i + 1]) { ok = false; break; }
    }
    if (ok) return { a, c };
  }
  return null;
}

function powModB(b, e, m) {
  let x = 1n, base = modB(b, m);
  while (e > 0n) {
    if (e & 1n) x = modB(x * base, m);
    base = modB(base * base, m);
    e >>= 1n;
  }
  return x;
}
function isPrimeB(n) {
  if (n < 2n) return false;
  for (const p of [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n]) {
    if (n % p === 0n) return n === p;
  }
  let d = n - 1n, r = 0n;
  while (d % 2n === 0n) { d /= 2n; r++; }
  for (const a of [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n]) {
    const x0 = powModB(a, d, n);
    if (x0 === 1n || x0 === n - 1n) continue;
    let ok = false;
    let x = x0;
    for (let i = 1; i < r; i++) {
      x = modB(x * x, n);
      if (x === n - 1n) { ok = true; break; }
    }
    if (!ok) return false;
  }
  return true;
}
function pollardB(n) {
  if (n % 2n === 0n) return 2n;
  for (let attempt = 1n; attempt <= 64n; attempt++) {
    let x = attempt % n, y = x, g = 1n;
    let steps = 0;
    while (g === 1n) {
      x = modB(x * x + attempt, n);
      y = modB(y * y + attempt, n);
      y = modB(y * y + attempt, n);
      g = gcdB(x > y ? x - y : y - x, n);
      if (++steps > 300000) return null;
    }
    if (g !== n) return g;
  }
  return null;
}
function factorB(n, out) {
  if (n === 1n) return;
  if (isPrimeB(n)) { out.push(n); return; }
  const d = pollardB(n);
  if (d === null) { out.push(n); return; }
  factorB(d, out); factorB(n / d, out);
}

function solveKeypad(lock) {
  const seen = (lock.seen || []).map(Number);
  const n = seen.length;
  if (n === 0) return [0, 0, 0];
  const last = seen[n - 1];
  if (seen.every(v => v === seen[0])) return [last, last, last];
  let maxV = 0n;
  for (const v of seen) { const b = BigInt(v); if (b > maxV) maxV = b; }

  const d = [];
  for (let i = 0; i + 1 < n; i++) d.push(BigInt(seen[i + 1]) - BigInt(seen[i]));
  let G = 0n;
  for (let i = 0; i + 1 < d.length; i++) {
    for (let j = i + 1; j + 1 < d.length; j++) {
      G = gcdB(G, d[i + 1] * d[j] - d[j + 1] * d[i]);
    }
  }
  const tryMods = [];
  if (G > 0n) {
    tryMods.push(G);
    const fac = [];
    factorB(G, fac);
    // build all divisors
    let divs = [1n];
    for (const p of fac) {
      const cur = divs.slice();
      let pw = 1n;
      for (;;) {
        pw *= p;
        if (pw > G) break;
        for (const b of cur) divs.push(b * pw);
      }
    }
    divs = Array.from(new Set(divs)).filter(m => m > maxV).sort((a, b) => (a < b ? 1 : -1));
    for (const m of divs) tryMods.push(m);
  }
  for (let m = maxV + 1n; m <= maxV + 5000n && m <= 300000n; m++) tryMods.push(m);

  for (const m of tryMods) {
    if (m <= maxV) continue;
    const sol = fitLCG(seen, m);
    if (sol) {
      const out = [];
      let cur = BigInt(last);
      for (let k = 0; k < 3; k++) {
        cur = modB(sol.a * cur + sol.c, m);
        out.push(Number(cur));
      }
      return out;
    }
  }
  return [last, last, last];
}

/* ================= 2) cipher: Vigenere ================= */

const UNILOG = [8.167,1.492,2.782,4.253,12.702,2.228,2.015,6.094,6.966,0.153,0.772,
  4.025,2.406,6.749,7.507,1.929,0.095,5.987,6.327,9.056,2.758,0.978,2.360,0.150,1.974,0.074
].map(f => Math.log10(f / 100));

/* English bigram log10-frequencies derived from a corpus: rank-ordered encoding,
   each entry = 2 letters + 3 digits = round(-log10(freq) * 100). */
const BG_ENC = "TH118HE120AN157ND161ER166IN169RE176ED178HA181ON187AT187IT187EN189WA189NG194OR195AR195AS196OU198ME199TE201ST203TO203NE203ES204AD205EA205VE207HI211NT211SE212LE213IS217TI217BE219RO219KE221LL222CO223OF224NO224WH224OW225WE225ET227EE227CH227AL228DE228FO230LD231OT231RS231HO231LA232LO233AI234OM234WI234IL235AY236BO236OO236RI238PE238LI238GE239UN239MA239TS239SH240CE241GH241RA242CA243NS243UT244OL244RY244EL244EM244EV244MO245ID246EP246US246SI246SO246EY247EC249TA250DI250IE252WN252NI252IO253IG254IR255UR256HT256PT257PL258AC258DO259SA259IM259IV260AM260UL260TT261SS261IC262OP262YE262WO262YO262PA262TR263OS263LY263RN266RD266BY267GR268OK268DA269PR269AG270NC270RG270CK272AP272CL274UM276EI276RR276RT276MI276QU277GO277VI277FE277BU278GU278DS279OA279FI279BR280EW282AB282GA282AV283OD284SU284UG285AK286CT286MP287DR287PO287TU288EF289UE290UI292FR292LS292OC292AU294KI294CR296TL296OV297RK297EO298TY298TW298PI300MB300IF300GS300FA301OI301FT303BA305KN305NY305RU305UP305UC305NA305SP306PP306UA306YT308SM310NL310CU310OG312CI312DG312VA312YS312FU314WR314NN314EX316RM316DU316SC316FF316GI318PU318IP318SW318EG318BL321FL321TC321SK321LK323KS323AF323MU323HR323SL323HU323CC323PS326AW326UD326PH326DY328UB328IK331RC331LT331MM331IA331NK335WS335NV335BI335LW335IB342OE342GL342LU342EQ342LF346VO346JU351RL351GN351DL351RB351OX356XC356NU356OB356JO356YW356RV356XP362LM362MS362YI362TF368KY368IZ368DD368YM368RP368HB368WL376ZE376OY376LV376TM376BB376NF376EB376XI376DJ376CY376PY386HY386LR386XE386EH386SQ398GG398SY398SD398SN398RW398DN398HM398PB398AZ416SR416FS416RH416GT416LC416MN416YA416HS416BT416XT416CS416PM416BJ416JE416CQ416YC416TN416EU416ZY446WD446KL446PK446EK446UF446IX446ZO446DV446AX446FY446NM446NW446RF446KM446DM446DF446BS446CD446NX446MY446XY446TB446TG446UO446KB446PW446IU446ZA446AA446XA446";
const BG = new Map();
for (let i = 0; i < BG_ENC.length; i += 5) {
  BG.set(BG_ENC.slice(i, i + 2), -Number(BG_ENC.slice(i + 2, i + 5)) / 100);
}
const BG_MISS = -5.0;
function bgScore(a, b) { const s = BG.get(a + b); return s === undefined ? BG_MISS : s; }

/* Common English words (frequency-ranked corpus vocabulary) for a word bonus. */
const WORDS = new Set(("THE AND WAS HAD IT OF IN THAT TO FOR IS WITH THEY BY HE NOT ON SHE ITS TOWN KEPT WERE YOU AT WHO ONE OLD WAY YEARS THERE WATER BUT ABOUT WHAT DAY THEM HIS TIME FROM SEA NO THAN CAME PEOPLE WHEN WENT THEIR LIGHT WHICH ONLY WHERE NEVER EVERYTHING EVERY DID BECAUSE WEATHER CHILDREN ARGUMENT NIGHT SAID WOULD BEEN MORNING BE HOUSE YEAR MAN LONG COULD SOUND BETWEEN THINGS SAME VILLAGE MEMORY ALL NOTHING HER MEANT BOAT KNEW BEFORE LETTER PERSON ARE DOWN LEARNED DO ARRIVED AS THEN EVENING CLOCK UNTIL DOOR NOW ALWAYS OWN LOOKED SEEN LIKE END THROUGH GARDEN FULL ROAD LEFT BACK LIFE LAST SMALL GONE QUESTION THIS MOVED TRAIN MADE TOLD MORE QUIET TOOK NAME AFTER ANSWER HAND WHILE RIVER KIND BOOK DARK ELSE LITTLE ONCE CHANGED UP WIND BREAD PLAYED EVERYONE LETTERS WAITED MAP TOWER BELL CROSSING ARGUED MAKE MONEY TIMES THING REMEMBER WHETHER MOST INTO KNOW SOMETHING BRIDGE BOATS STILL KEY TWO READ REMEMBERED PLACE BECOME FIRST PROMISE BETTER HIM WORK OVER GO COME BEST HERE HAVE COLD GREW GOOD WROTE EMPTY HOME WINDOW STOOD MUCH ENOUGH DONE CHANGE OUT GOING FIRE OTHER COUNTED DIFFERENT HARBOR STORY CONVERSATION OR INSIDE ROOM SOMEONE TRUST WORLD GROWN SKY AGREED RIGHT RAIN THOUGH WALL PAPER BUILT GAVE REAL BROUGHT USED WITHOUT BEING WILL CLOSED SOUP ANYWAY HALL HILL HELD BOTH EACH NEEDED SILENCE ARGUMENTS PATH OPINIONS PATIENCE NEIGHBORS WON RECORDS DOG TOO MANY STREET CAN LIVED LONGER LATE PLATFORM MUSIC WALKED FOLLOWED DOES SAY WAIT SLOWLY AWAY HEDGE NEITHER EVER SMELL KITCHEN LOOK").split(" "));
const WORD_BONUS = 2.0;

function decryptWith(text, shifts, lo) {
  const L = shifts.length;
  let out = "";
  let li = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    if (ch >= lo && ch <= lo + 25) {
      out += String.fromCharCode(lo + ((ch - lo - shifts[li % L]) % 26 + 26) % 26);
      li++;
    } else {
      out += text[i];
    }
  }
  return out;
}

function scorePlain(plain, lo) {
  let score = 0;
  let prev = -1;
  let tokStart = -1;
  for (let i = 0; i <= plain.length; i++) {
    const ch = i < plain.length ? plain.charCodeAt(i) : 32;
    if (ch >= lo && ch <= lo + 25) {
      const L = ch - lo;
      score += UNILOG[L];
      if (prev >= 0) {
        const s = BG.get(String.fromCharCode(65 + prev) + String.fromCharCode(65 + L));
        score += s === undefined ? BG_MISS : s;
      }
      if (tokStart < 0) tokStart = i;
      prev = L;
    } else {
      if (tokStart >= 0) {
        const len = i - tokStart;
        if (len >= 2 && len <= 15) {
          let w = "";
          for (let j = tokStart; j < i; j++) w += String.fromCharCode(plain.charCodeAt(j) - lo + 65);
          if (WORDS.has(w)) score += WORD_BONUS;
        }
        tokStart = -1;
      }
      prev = -1;
    }
  }
  return score;
}

function solveCipher(lock) {
  const text = String(lock.text || "");
  const lo = (!/[A-Z]/.test(text) && /[a-z]/.test(text)) ? 97 : 65;
  const letters = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    if (ch >= lo && ch <= lo + 25) letters.push(ch - lo);
  }
  if (letters.length === 0) return text;
  const N = letters.length;
  const KEY_MIN = 2, KEY_MAX = 16;
  let best = null;

  for (let L = KEY_MIN; L <= KEY_MAX && L <= N; L++) {
    const cos = [];
    for (let c = 0; c < L; c++) cos.push([]);
    for (let i = 0; i < N; i++) cos[i % L].push(i);
    // per-coset shift candidates by unigram fit
    const cand = [];
    for (let c = 0; c < L; c++) {
      const arr = [];
      for (let s = 0; s < 26; s++) {
        let sc = 0;
        for (const i of cos[c]) sc += UNILOG[(letters[i] - s + 26) % 26];
        arr.push([sc, s]);
      }
      arr.sort((a, b) => b[0] - a[0]);
      cand.push(arr.slice(0, 10).map(p => p[1]));
    }
    // adjacent pairs keyed by (cosetA*100 + cosetB)
    const pairMap = new Map();
    for (let i = 0; i + 1 < N; i++) {
      const k = (i % L) * 100 + ((i + 1) % L);
      let arr = pairMap.get(k);
      if (!arr) { arr = []; pairMap.set(k, arr); }
      arr.push(i);
    }
    // beam search over cosets in order
    const W = 240;
    let states = [{ shifts: [], score: 0 }];
    for (let c = 0; c < L; c++) {
      const nxt = [];
      for (const st of states) {
        for (const s of cand[c]) {
          let sc = st.score;
          for (const i of cos[c]) sc += UNILOG[(letters[i] - s + 26) % 26];
          if (c > 0) {
            const arr = pairMap.get((c - 1) * 100 + c);
            if (arr) {
              const ps = st.shifts[c - 1];
              for (const i of arr) {
                sc += bgScore(String.fromCharCode(65 + (letters[i] - ps + 26) % 26),
                              String.fromCharCode(65 + (letters[i] - s + 26) % 26));
              }
            }
          }
          nxt.push({ shifts: st.shifts.concat(s), score: sc });
        }
      }
      nxt.sort((a, b) => b.score - a.score);
      states = nxt.slice(0, W);
    }
    if (!states.length) continue;
    // close the wrap pair (L-1, 0) for scoring the final states
    if (L > 1) {
      const arr = pairMap.get((L - 1) * 100 + 0);
      if (arr) {
        for (const st of states) {
          const ps = st.shifts[L - 1], s0 = st.shifts[0];
          for (const i of arr) {
            st.score += bgScore(String.fromCharCode(65 + (letters[i] - ps + 26) % 26),
                                String.fromCharCode(65 + (letters[i] - s0 + 26) % 26));
          }
        }
        states.sort((a, b) => b.score - a.score);
      }
    }
    // coordinate-ascent polish with the true full-text score
    let shifts = states[0].shifts.slice();
    const full = () => scorePlain(decryptWith(text, shifts, lo), lo);
    let cur = full();
    for (let pass = 0; pass < 4; pass++) {
      let improved = false;
      for (let c = 0; c < L; c++) {
        const old = shifts[c];
        let bestS = old, bestSc = cur;
        for (let s = 0; s < 26; s++) {
          if (s === old) continue;
          shifts[c] = s;
          const sc = full();
          if (sc > bestSc) { bestSc = sc; bestS = s; }
        }
        shifts[c] = bestS;
        if (bestS !== old) { cur = bestSc; improved = true; }
      }
      if (!improved) break;
    }
    if (!best || cur > best.score) best = { score: cur, shifts: shifts.slice() };
  }
  if (!best) return text;
    return decryptWith(text, best.shifts, lo);
}

/* ================= 3) dials: lights-out over GF(5) ================= */

function solveDials(lock) {
  const n = lock.n, grid = lock.grid;
  const N = n * n;
  const INV = [0, 1, 3, 2, 4]; // inverses mod 5
  const M = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const row = new Array(N + 1).fill(0);
      const add = (rr, cc) => { if (rr >= 0 && rr < n && cc >= 0 && cc < n) row[rr * n + cc] = (row[rr * n + cc] + 1) % 5; };
      add(r, c); add(r - 1, c); add(r + 1, c); add(r, c - 1); add(r, c + 1);
      row[N] = ((-(grid[r][c] || 0)) % 5 + 5) % 5;
      M.push(row);
    }
  }
  const where = new Array(N).fill(-1);
  let piv = 0;
  for (let col = 0; col < N && piv < N; col++) {
    let pr = -1;
    for (let r = piv; r < N; r++) if (M[r][col] % 5 !== 0) { pr = r; break; }
    if (pr < 0) continue;
    const tmp = M[piv]; M[piv] = M[pr]; M[pr] = tmp;
    const inv = INV[M[piv][col] % 5];
    for (let j = col; j <= N; j++) M[piv][j] = M[piv][j] * inv % 5;
    for (let r = 0; r < N; r++) {
      if (r !== piv && M[r][col] % 5 !== 0) {
        const f = M[r][col];
        for (let j = col; j <= N; j++) M[r][j] = (M[r][j] - f * M[piv][j] % 5 + 25) % 5;
      }
    }
    where[col] = piv;
    piv++;
  }
  const p = new Array(N).fill(0);
  for (let col = 0; col < N; col++) if (where[col] >= 0) p[col] = M[where[col]][N] % 5;
  const res = [];
  for (let r = 0; r < n; r++) res.push(p.slice(r * n, r * n + n));
  return res;
}

/* ================= 4) picture: nonogram ================= */

function genPatterns(clues, len) {
  const out = [];
  const m = (clues || []).length;
  const suffix = new Array(m + 1).fill(0);
  for (let i = m - 1; i >= 0; i--) suffix[i] = suffix[i + 1] + clues[i] + 1;
  function rec(pos, ci, mask) {
    if (out.length > 300000) return;
    if (ci === m) { out.push(mask); return; }
    const need = suffix[ci] - 1;
    if (len - pos < need) return;
    const run = clues[ci];
    const tail = ci + 1 < m ? 1 : 0;
    for (let s = pos; s + run + tail <= len; s++) {
      let ok = true;
      for (let k = 0; k < run; k++) if (mask & (1 << (s + k))) { ok = false; break; }
      if (!ok) continue;
      if (s + run < len && (mask & (1 << (s + run)))) continue;
      let nm = mask;
      for (let k = 0; k < run; k++) nm |= 1 << (s + k);
      if (s + run < len) rec(s + run + 1, ci + 1, nm);
      else if (ci + 1 === m) rec(len, ci + 1, nm);
    }
  }
  rec(0, 0, 0);
  return out;
}

function solvePicture(lock) {
  const rows = lock.rows, cols = lock.cols;
  const H = rows.length, W = cols.length;
  const rowPats = rows.map(cl => genPatterns(cl || [], W));
  for (const pats of rowPats) if (!pats.length) return new Array(H).fill(".".repeat(W));
  // "must be empty" prefilter from column pattern unions
  const colPat = cols.map(cl => genPatterns(cl || [], H));
  const canFill = new Uint8Array(H * W).fill(1);
  for (let c = 0; c < W; c++) {
    let orMask = 0;
    for (const p of colPat[c]) orMask |= p;
    for (let r = 0; r < H; r++) if (!(orMask & (1 << r))) canFill[r * W + c] = 0;
  }
  const filtered = rowPats.map((pats, r) => {
    const keep = pats.filter(p => {
      for (let c = 0; c < W; c++) if ((p & (1 << c)) && !canFill[r * W + c]) return false;
      return true;
    });
    return keep.length ? keep : pats;
  });

  function minRows(cl, done, cur) {
    if (cur > 0) {
      if (done >= cl.length) return Infinity;
      let need = cl[done] - cur;
      let i = done + 1;
      if (i < cl.length) need += 1;
      for (; i < cl.length; i++) { need += cl[i]; if (i < cl.length - 1) need += 1; }
      return need;
    }
    let need = 0;
    for (let i = done; i < cl.length; i++) { need += cl[i]; if (i < cl.length - 1) need += 1; }
    return need;
  }

  const colState = cols.map(cl => ({ done: 0, cur: 0 }));
  const chosen = new Array(H).fill(0);

  function search(r) {
    if (r === H) {
      for (let c = 0; c < W; c++) {
        const cl = cols[c], st = colState[c];
        if (st.cur === 0) { if (st.done !== cl.length) return false; }
        else if (!(st.done === cl.length - 1 && st.cur === cl[st.done])) return false;
      }
      return true;
    }
    const rowsLeft = H - r - 1;
    for (const mask of filtered[r]) {
      const old = [];
      let ok = true;
      for (let c = 0; c < W; c++) {
        const cl = cols[c], st = colState[c];
        let done = st.done, cur = st.cur;
        if (mask & (1 << c)) {
          cur++;
          if (done >= cl.length || cur > cl[done]) { ok = false; break; }
        } else if (cur > 0) {
          if (cur !== cl[done]) { ok = false; break; }
          done++; cur = 0;
        }
        if (minRows(cl, done, cur) > rowsLeft) { ok = false; break; }
        old.push([c, st.done, st.cur]);
        st.done = done; st.cur = cur;
      }
      if (!ok) {
        for (const e of old) { colState[e[0]].done = e[1]; colState[e[0]].cur = e[2]; }
        continue;
      }
      chosen[r] = mask;
      if (search(r + 1)) return true;
      for (const e of old) { colState[e[0]].done = e[1]; colState[e[0]].cur = e[2]; }
    }
    return false;
  }

  if (!search(0)) return new Array(H).fill(".".repeat(W));
  const out = [];
  for (let r = 0; r < H; r++) {
    let s = "";
    for (let c = 0; c < W; c++) s += (chosen[r] & (1 << c)) ? "#" : ".";
    out.push(s);
  }
  return out;
}

/* ================= 5) lasers ================= */

function solveLasers(lock) {
  const grid = lock.grid, k = lock.mirrors | 0;
  const H = grid.length, W = grid[0].length;
  const crystals = [];
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (grid[r][c] === "*") crystals.push(r * W + c);
  if (crystals.length === 0) return [];
  const full = (1 << crystals.length) - 1;
  const DR = [0, 1, 0, -1], DC = [1, 0, -1, 0]; // R D L U
  const SLASH = [3, 2, 1, 0], BACK = [1, 0, 3, 2];
  const cryBit = new Map();
  crystals.forEach((key, i) => cryBit.set(key, i));
  const mirrors = new Map();
  const placements = [];
  const pathSet = new Set();
  const memo = new Set();
  let nodes = 0;
  const t0 = Date.now();

  function reflect(ch, d) { return ch === "/" ? SLASH[d] : BACK[d]; }
  // first uncollected crystal reachable going straight from (r,c) in dir d
  function rayCrystal(r, c, d, mask) {
    let rr = r, cc = c;
    for (;;) {
      rr += DR[d]; cc += DC[d];
      if (rr < 0 || rr >= H || cc < 0 || cc >= W) return -1;
      const ch = grid[rr][cc];
      if (ch === "#") return -1;
      if (ch === "*") {
        const bit = cryBit.get(rr * W + cc);
        if (!(mask & (1 << bit))) return bit;
        return -1;
      }
    }
  }

  function step(r, c, d, mask, left) {
    if (r < 0 || r >= H || c < 0 || c >= W) return mask === full ? [] : null;
    const ch = grid[r][c];
    if (ch === "#") return mask === full ? [] : null;
    const key = r * W + c;
    if (mirrors.has(key)) {
      const nd = reflect(mirrors.get(key), d);
      return step(r + DR[nd], c + DC[nd], nd, mask, left);
    }
    let nmask = mask;
    if (ch === "*") nmask |= 1 << cryBit.get(key);
    const pk = key * 4 + d;
    if (pathSet.has(pk)) return null; // loop
    const mk = key + "|" + d + "|" + left + "|" + mask;
    if (memo.has(mk)) return null;
    if (++nodes > 3000000 || Date.now() - t0 > 8000) { memo.add(mk); return null; }
    pathSet.add(pk);
    let res = null;
    if (ch === "." && left > 0) {
      let ords = ["/", "\\"];
      const h0 = rayCrystal(r, c, reflect("/", d), nmask);
      const h1 = rayCrystal(r, c, reflect("\\", d), nmask);
      if (h1 >= 0 && h0 < 0) ords = ["\\", "/"];
      for (const o of ords) {
        mirrors.set(key, o);
        placements.push([r, c, o]);
        const nd = reflect(o, d);
        const rr = step(r + DR[nd], c + DC[nd], nd, nmask, left - 1);
        if (rr !== null) { res = rr; break; }
        mirrors.delete(key);
        placements.pop();
      }
    }
    if (res === null) res = step(r + DR[d], c + DC[d], d, nmask, left);
    pathSet.delete(pk);
    if (res === null) memo.add(mk);
    return res;
  }

  const res = step(0, 0, 0, 0, k);
  if (res === null) return [];
  return placements.slice();
}

/* ================= 6) guards ================= */

function solveGuards(lock) {
  const grid = lock.grid, guards = lock.guards || [];
  const H = grid.length, W = grid[0].length;
  let S = null, E = null;
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    if (grid[r][c] === "S") S = [r, c];
    if (grid[r][c] === "E") E = [r, c];
  }
  if (!S || !E) return "";
  if (S[0] === E[0] && S[1] === E[1]) return "";
  const paths = guards.map(g => g.path);
  const isWall = (r, c) => r < 0 || r >= H || c < 0 || c >= W || grid[r][c] === "#";

  let L = 1;
  for (const p of paths) {
    const n = p.length;
    let a = L, b = n;
    while (b) { const t = a % b; a = b; b = t; }
    L = L / a * n;
    if (L > 100000) L = 100000;
  }
  if (H * W * L > 40e6) return ""; // safety

  const seen = new Array(L);
  for (let p = 0; p < L; p++) seen[p] = new Uint8Array(H * W);
  const gpos = [], gnext = [];
  for (const path of paths) {
    const Lg = path.length;
    const gp = new Int32Array(L), gn = new Int32Array(L);
    for (let p = 0; p < L; p++) {
      const t = p % Lg;
      const cell = path[t];
      gp[p] = cell[0] * W + cell[1];
      const nx = path[(t + 1) % Lg];
      gn[p] = nx[0] * W + nx[1];
      const seenP = seen[p];
      seenP[cell[0] * W + cell[1]] = 1;
      if (nx[0] === cell[0] && nx[1] === cell[1]) continue; // stands still
      const dr = Math.sign(nx[0] - cell[0]), dc = Math.sign(nx[1] - cell[1]);
      for (let i = 1; i <= 4; i++) {
        const rr = cell[0] + dr * i, cc = cell[1] + dc * i;
        if (isWall(rr, cc)) break;
        seenP[rr * W + cc] = 1;
      }
    }
    gpos.push(gp); gnext.push(gn);
  }

  const start = S[0] * W + S[1];
  const goal = E[0] * W + E[1];
  const total = H * W * L;
  const prev = new Int32Array(total).fill(-2);
  const moveCh = new Array(total);
  const q = new Int32Array(total);
  let qh = 0, qt = 0;
  const sIdx = start * L;
  prev[sIdx] = -1;
  q[qt++] = sIdx;
  const MOVES = [[-1, 0, "U"], [1, 0, "D"], [0, -1, "L"], [0, 1, "R"], [0, 0, "W"]];
  let found = -1;
  while (qh < qt && found < 0) {
    const idx = q[qh++];
    const p = idx % L;
    const pos = (idx - p) / L;
    if (pos === goal) { found = idx; break; }
    const r = (pos - (pos % W)) / W, c = pos % W;
    const p2 = (p + 1) % L;
    for (const mv of MOVES) {
      const nr = r + mv[0], nc = c + mv[1];
      if (isWall(nr, nc)) continue;
      const npos = nr * W + nc;
      if (seen[p2][npos]) continue;
      let swap = false;
      for (let g = 0; g < paths.length; g++) {
        if (gpos[g][p] === npos && gnext[g][p] === pos) { swap = true; break; }
      }
      if (swap) continue;
      const nIdx = npos * L + p2;
      if (prev[nIdx] !== -2) continue;
      prev[nIdx] = idx;
      moveCh[nIdx] = mv[2];
      if (npos === goal) { found = nIdx; break; }
      q[qt++] = nIdx;
    }
  }
  if (found < 0) return "";
  const seq = [];
  let cur = found;
  while (prev[cur] >= 0) {
    seq.push(moveCh[cur]);
    cur = prev[cur];
  }
  seq.reverse();
  return seq.join("");
}

/* ================= 7) crates: sokoban ================= */

function solveCrates(lock) {
  const grid = lock.grid;
  const H = grid.length, W = grid[0].length;
  const walls = new Uint8Array(H * W);
  const targets = [];
  let crates = [];
  let player = -1;
  for (let r = 0; r < H; r++) {
    const row = grid[r] || "";
    for (let c = 0; c < W; c++) {
      const ch = row[c] || "#";
      const i = r * W + c;
      if (ch === "#") walls[i] = 1;
      if (ch === "." || ch === "*" || ch === "+") targets.push(i);
      if (ch === "$" || ch === "*") crates.push(i);
      if (ch === "@" || ch === "+") player = i;
    }
  }
  if (player < 0 || !crates.length) return "";
  crates.sort((a, b) => a - b);
  const targetSet = new Set(targets);
  if (crates.every(i => targetSet.has(i))) return "";

  const distCache = new Map();
  function mdist(ci) {
    let d = distCache.get(ci);
    if (d !== undefined) return d;
    const r = (ci - (ci % W)) / W, c = ci % W;
    d = Infinity;
    for (const t of targets) {
      const dd = Math.abs(r - (t - (t % W)) / W) + Math.abs(c - (t % W));
      if (dd < d) d = dd;
    }
    distCache.set(ci, d);
    return d;
  }
  function heuristic(cs) {
    let h = 0;
    for (const ci of cs) h += mdist(ci);
    return h;
  }

  const MOVES = [[-1, 0, "U"], [1, 0, "D"], [0, -1, "L"], [0, 1, "R"]];
  const startKey = player + "|" + crates.join(",");
  const gScore = new Map([[startKey, 0]]);
  const prev = new Map();
  const heap = [];
  function less(a, b) { return a[0] < b[0] || (a[0] === b[0] && a[1] > b[1]); }
  function push(f, g, key) {
    heap.push([f, g, key]);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (less(heap[i], heap[p])) { const t = heap[p]; heap[p] = heap[i]; heap[i] = t; i = p; }
      else break;
    }
  }
  function pop() {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = 2 * i + 2;
        let m = i;
        if (l < heap.length && less(heap[l], heap[m])) m = l;
        if (r < heap.length && less(heap[r], heap[m])) m = r;
        if (m === i) break;
        const t = heap[m]; heap[m] = heap[i]; heap[i] = t; i = m;
      }
    }
    return top;
  }
  push(heuristic(crates), 0, startKey);
  const closed = new Set();
  let expansions = 0;
  const t0 = Date.now();
  let goalKey = null;
  while (heap.length && expansions < 500000 && Date.now() - t0 < 8000) {
    const top = pop();
    const key = top[2], g = top[1];
    if (closed.has(key)) continue;
    if (gScore.get(key) < g) continue;
    closed.add(key);
    expansions++;
    const pi = key.indexOf("|");
    const pl = parseInt(key.slice(0, pi), 10);
    const cs = key.slice(pi + 1).split(",").map(Number);
    if (cs.every(ci => targetSet.has(ci))) { goalKey = key; break; }
    const pr = Math.floor(pl / W), pc = pl % W;
    const crateSet = new Set(cs);
    for (const mv of MOVES) {
      const nr = pr + mv[0], nc = pc + mv[1];
      if (nr < 0 || nr >= H || nc < 0 || nc >= W) continue;
      const ni = nr * W + nc;
      if (walls[ni]) continue;
      let ncs = cs;
      if (crateSet.has(ni)) {
        const bi = ni + mv[0] * W + mv[1];
        const br = Math.floor(bi / W), bc = bi % W;
        if (br < 0 || br >= H || bc < 0 || bc >= W) continue;
        if (walls[bi] || crateSet.has(bi)) continue;
        ncs = cs.map(ci => (ci === ni ? bi : ci)).sort((a, b) => a - b);
      }
      const nkey = ni + "|" + ncs.join(",");
      if (closed.has(nkey)) continue;
      const ng = g + 1;
      const old = gScore.get(nkey);
      if (old !== undefined && old <= ng) continue;
      gScore.set(nkey, ng);
      prev.set(nkey, [key, mv[2]]);
      push(ng + heuristic(ncs), ng, nkey);
    }
  }
  if (goalKey === null) {
    // goal may have been reached via a generated state; search closed set for a goal
    for (const k of closed) {
      const pi = k.indexOf("|");
      const cs = k.slice(pi + 1).split(",").map(Number);
      if (cs.every(ci => targetSet.has(ci))) { goalKey = k; break; }
    }
  }
  if (goalKey === null) return "";
  const seq = [];
  let cur = goalKey;
  while (prev.has(cur)) {
    const pe = prev.get(cur);
    seq.push(pe[1]);
    cur = pe[0];
  }
  seq.reverse();
  return seq.join("");
}

/* ================= 8) loot: 0/1 knapsack ================= */

function solveLoot(lock) {
  const W = lock.weight, V = lock.volume;
  const items = (lock.items || []).map((it, i) => ({ i, w: it.w | 0, v: it.v | 0, g: (it.gold !== undefined ? it.gold : it.g) | 0 }));
  const usable = items.filter(it => it.w <= W && it.v <= V && it.g > 0);
  if (!usable.length || W < 0 || V < 0) return [];
  const n = usable.length;
  const WW = W + 1, VV = V + 1;
  const layerCount = (n + 1) * WW * VV;

  if (layerCount <= 120e6) {
    const layers = new Int32Array(layerCount);
    const layerSize = WW * VV;
    for (let i = 0; i < n; i++) {
      const it = usable[i];
      const prevOff = i * layerSize;
      const curOff = prevOff + layerSize;
      layers.copyWithin(curOff, prevOff, prevOff + layerSize);
      for (let w = it.w; w < WW; w++) {
        const rowOff = curOff + w * VV;
        const prevRowOff = prevOff + (w - it.w) * VV;
        for (let v = it.v; v < VV; v++) {
          const cand = layers[prevRowOff + (v - it.v)] + it.g;
          if (cand > layers[rowOff + v]) layers[rowOff + v] = cand;
        }
      }
    }
    const chosen = [];
    let w = W, v = V;
    for (let i = n; i > 0; i--) {
      const it = usable[i - 1];
      const curVal = layers[i * layerSize + w * VV + v];
      const prevVal = layers[(i - 1) * layerSize + w * VV + v];
      if (curVal !== prevVal) {
        chosen.push(it.i);
        w -= it.w; v -= it.v;
      }
    }
    chosen.reverse();
    return chosen;
  }

  // fallback: value-only DP, then forced-item reconstruction (time-guarded)
  const best = new Int32Array(WW * VV);
  for (const it of usable) {
    for (let w = W; w >= it.w; w--) {
      for (let v = V; v >= it.v; v--) {
        const cand = best[(w - it.w) * VV + (v - it.v)] + it.g;
        const idx = w * VV + v;
        if (cand > best[idx]) best[idx] = cand;
      }
    }
  }
  let rOpt = best[W * VV + V];
  const chosen = [];
  let avail = usable.slice();
  let rw = W, rv = V;
  const t0 = Date.now();
  while (avail.length && Date.now() - t0 < 6500) {
    let picked = false;
    for (let a = 0; a < avail.length && !picked; a++) {
      const it = avail[a];
      if (it.w > rw || it.v > rv) continue;
      const rest = avail.filter((_, idx) => idx !== a);
      const RW = rw - it.w, RV = rv - it.v;
      const tbl = new Int32Array((RW + 1) * (RV + 1));
      for (const o of rest) {
        if (o.w > RW || o.v > RV) continue;
        for (let w = RW; w >= o.w; w--) {
          for (let v = RV; v >= o.v; v--) {
            const cand = tbl[(w - o.w) * (RV + 1) + (v - o.v)] + o.g;
            const idx = w * (RV + 1) + v;
            if (cand > tbl[idx]) tbl[idx] = cand;
          }
        }
      }
      if (tbl[RW * (RV + 1) + RV] + it.g === rOpt) {
        chosen.push(it.i);
        rw = RW; rv = RV; rOpt -= it.g;
        avail.splice(a, 1);
        picked = true;
        break;
      }
    }
    if (!picked) break;
  }
  chosen.reverse();
  return chosen;
}

/* ================= dispatcher ================= */

function crack(lock) {
  try {
    switch (lock && lock.type) {
      case "keypad": return solveKeypad(lock);
      case "cipher": return solveCipher(lock);
      case "dials": return solveDials(lock);
      case "picture": return solvePicture(lock);
      case "lasers": return solveLasers(lock);
      case "guards": return solveGuards(lock);
      case "crates": return solveCrates(lock);
      case "loot": return solveLoot(lock);
      default: return null;
    }
  } catch (e) {
    switch (lock && lock.type) {
      case "keypad": return [0, 0, 0];
      case "cipher": return (lock && lock.text) || "";
      case "dials": return (lock && lock.grid || []).map(row => row.map(() => 0));
      case "picture": return ((lock && lock.rows) || []).map(() => ".".repeat(((lock && lock.cols) || []).length));
      case "lasers": return [];
      case "guards": return "";
      case "crates": return "";
      case "loot": return [];
      default: return null;
    }
  }
}

globalThis.crack = crack;

})();
