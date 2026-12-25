(function () {
  'use strict';

  // This file is deliberately a classic script.  Everything below is local to
  // the IIFE; the only public name is globalThis.crack.
  const MOD5_INV = [0, 1, 3, 2, 4];
  const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const DIR_CHARS = ['U', 'D', 'L', 'R'];

  function mod(n, m) {
    n %= m;
    return n < 0n ? n + m : n;
  }

  function gcdBig(a, b) {
    if (a < 0n) a = -a;
    if (b < 0n) b = -b;
    while (b) {
      const t = a % b;
      a = b;
      b = t;
    }
    return a;
  }

  function modInverse(a, m) {
    a = mod(a, m);
    let oldR = a, r = m;
    let oldS = 1n, s = 0n;
    while (r) {
      const q = oldR / r;
      let t = oldR - q * r; oldR = r; r = t;
      t = oldS - q * s; oldS = s; s = t;
    }
    if (oldR !== 1n) return null;
    return mod(oldS, m);
  }

  // -------------------------------------------------------------------------
  // Keypad: recover the unknown modulus and the affine recurrence.

  function keypadWithModulus(x, m) {
    if (m <= 0n || m >= (1n << 40n)) return null;
    let largest = 0n;
    for (const v of x) if (v > largest) largest = v;
    if (m <= largest) return null;
    const n = x.length;
    if (n < 2) return null;

    // First try an invertible difference.  Usually this is immediate even
    // when the modulus is large.
    let a = null;
    for (let i = 0; i + 2 < n; i++) {
      const d = mod(x[i + 1] - x[i], m);
      const e = mod(x[i + 2] - x[i + 1], m);
      if (d === 0n) {
        if (e !== 0n) return null;
        continue;
      }
      const inv = modInverse(d, m);
      if (inv !== null) {
        a = mod(e * inv, m);
        break;
      }
    }

    const check = function (candidateA) {
      const c = mod(x[1] - candidateA * x[0], m);
      for (let i = 0; i + 1 < n; i++) {
        if (mod(candidateA * x[i] + c, m) !== mod(x[i + 1], m)) return null;
      }
      return { a: candidateA, c: c };
    };

    if (a !== null) return check(a);

    // If all differences share a factor with m, solve the smallest
    // congruence and enumerate its (normally very small) solution set.
    let best = null;
    for (let i = 0; i + 2 < n; i++) {
      const d = mod(x[i + 1] - x[i], m);
      const e = mod(x[i + 2] - x[i + 1], m);
      if (d === 0n) continue;
      const g = gcdBig(d, m);
      if (e % g !== 0n) return null;
      if (!best || g < best.g) best = { d: d, e: e, g: g };
    }
    if (!best) {
      // A constant sequence is compatible with every a; c=0 is a valid
      // representative and preserves the constant codes.
      return check(0n);
    }
    const g = best.g;
    if (g > 200000n) return null;
    const reducedM = m / g;
    const inv = modInverse(best.d / g, reducedM);
    if (inv === null) return null;
    const first = mod((best.e / g) * inv, reducedM);
    for (let t = 0n; t < g; t++) {
      const candidate = mod(first + t * reducedM, m);
      const result = check(candidate);
      if (result) return result;
    }
    return null;
  }

  function smallDivisors(n) {
    // This is used only when the gcd is a multiple of the modulus.  The
    // common case (gcd == m) returns before this somewhat more expensive
    // fallback.  Trial division is capped; Pollard-style factoring is not
    // needed for the random locks for which this function is intended.
    const out = [];
    const lim = 1000000n;
    let p = 2n;
    let rest = n;
    const factors = [];
    while (p <= lim && p * p <= rest) {
      if (rest % p === 0n) {
        let e = 0;
        while (rest % p === 0n) { rest /= p; e++; }
        factors.push([p, e]);
      }
      p = p === 2n ? 3n : p + 2n;
    }
    if (rest > 1n) factors.push([rest, 1]);
    let ds = [1n];
    for (const f of factors) {
      const next = [];
      let power = 1n;
      for (let e = 0; e <= f[1]; e++) {
        for (const d of ds) next.push(d * power);
        power *= f[0];
      }
      ds = next;
    }
    for (const d of ds) {
      if (d !== n) out.push(d, n / d);
    }
    out.push(n);
    return out;
  }

  // Any three rows [x_i, x_(i+1), 1] have a determinant divisible by the
  // hidden modulus.  Consecutive differences can occasionally all have zero
  // gcd; non-consecutive triples still recover the modulus when wraps occur.
  function keypadDeterminantGcd(x) {
    const count = x.length - 1;
    let g = 0n;
    for (let i = 0; i + 2 < count; i++) {
      for (let j = i + 1; j + 1 < count; j++) {
        for (let k = j + 1; k < count; k++) {
          const determinant = x[i] * (x[j + 1] - x[k + 1]) -
            x[i + 1] * (x[j] - x[k]) + x[j] * x[k + 1] - x[j + 1] * x[k];
          g = gcdBig(g, determinant);
          if (g === 1n) return g;
        }
      }
    }
    return g;
  }

  // If the observed representatives themselves obey an integer affine
  // recurrence, this is the natural no-wrap continuation.  Bounds are checked
  // so this fallback never emits codes outside the lock's representation.
  function keypadRawContinuation(x) {
    if (x.length < 3) return null;
    const d0 = x[1] - x[0];
    if (d0 === 0n) return null;
    const d1 = x[2] - x[1];
    if (d1 % d0 !== 0n) return null;
    const a = d1 / d0, c = x[1] - a * x[0];
    for (let i = 0; i + 1 < x.length; i++) {
      if (x[i + 1] !== a * x[i] + c) return null;
    }
    const out = [];
    let last = x[x.length - 1];
    for (let i = 0; i < 3; i++) {
      last = a * last + c;
      if (last < 0n || last >= (1n << 40n)) return null;
      out.push(Number(last));
    }
    return out;
  }

  function solveKeypad(lock) {
    const x = lock.seen.map(function (v) { return BigInt(v); });
    if (x.length < 3) return [];
    if (x[x.length - 1] === x[x.length - 2]) {
      const last = Number(x[x.length - 1]);
      return [last, last, last];
    }
    const d = [];
    for (let i = 0; i + 1 < x.length; i++) d.push(x[i + 1] - x[i]);
    let g = 0n;
    for (let i = 0; i + 2 < d.length; i++) {
      const q = d[i + 1] * d[i + 1] - d[i] * d[i + 2];
      g = gcdBig(g, q);
    }

    const candidates = [];
    if (g !== 0n) {
      candidates.push(g);
      // Usually g is already the modulus.  If it is not, small divisors are
      // sufficient for the degenerate cases; avoid doing this work on the
      // normal path.
      const first = keypadWithModulus(x, g);
      if (g !== 1n) {
        for (let q = 1n; q <= 10000n; q++) {
          if (g % q === 0n) {
            const v = g / q;
            if (!candidates.includes(v)) candidates.push(v);
          }
        }
      }
      if (!first) {
        const ds = smallDivisors(g);
        for (const v of ds) if (!candidates.includes(v)) candidates.push(v);
      }
    } else {
      // The consecutive determinants vanished.  Look at all transition triples
      // before falling back to an integer (no-wrap) recurrence.
      const general = keypadDeterminantGcd(x);
      if (general !== 0n) {
        candidates.push(general);
        for (let q = 1n; q <= 10000n; q++) {
          if (general % q === 0n) {
            const v = general / q;
            if (!candidates.includes(v)) candidates.push(v);
          }
        }
        if (!keypadWithModulus(x, general)) {
          const ds = smallDivisors(general);
          for (const v of ds) if (!candidates.includes(v)) candidates.push(v);
        }
      }
    }

    // Use the smallest consistent modulus as a deterministic representative.
    // Usually the gcd itself is the only candidate above the largest seen code.
    candidates.sort(function (a, b) { return a < b ? -1 : a > b ? 1 : 0; });
    for (const m of candidates) {
      const result = keypadWithModulus(x, m);
      if (result) {
        const out = [];
        let last = x[x.length - 1];
        for (let i = 0; i < 3; i++) {
          last = mod(result.a * last + result.c, m);
          out.push(Number(last));
        }
        return out;
      }
    }
    const raw = g === 0n && candidates.length === 0 ? keypadRawContinuation(x) : null;
    return raw || [];
  }

  // -------------------------------------------------------------------------
  // Vigenere cipher.  The scoring model is self-contained: no dictionary or
  // corpus is read at runtime.

  const WORD_LIST = ('a able about above accept across act add after again against age agree air all allow almost alone along already also always among amount an and animal another answer any appear are area around arrive art as ask at attack away back bad bag ball bank base be beach bear beat beautiful because become bed been before begin behind being believe bell below best better between big black blue board boat body book boot born both box boy bring brother build burn bus business but buy by call came can cap car card care carry case cat catch cause center chamber change charge chat check child choose church circle city claim class clean clear clock close coat code cold come common company complete condition consider continue cook corner cost could country course cover crack crate create cross crowd dark data day dead deal dear death decide deep deny department describe design detail develop die difference different difficult dinner direction discover discuss disease do door down draw dream dress drink drive drop dry during each early earn earth east easy eat edge effect effort eight either else employee end enemy energy enough enter entire environment especially evening event ever every everybody everyone everything exactly example except exercise exist expect experience expert explain eye face fact fail fall family far fast fear feed feel few field fight figure fill film final find fine finger finish fire first fish fit five floor fly follow food foot for force foreign forget form former forward found four free friend from front full fun game gas general generation get girl give glass go goal gold good government great green ground group grow guard guess gun hair half hand hang happen hard have he head health hear heart heat heavy help her here hide high history hit hold home hope horse hospital hot hotel hour house how however huge human hundred husband I idea if image imagine impact important improve in include increase indeed indicate individual industry information inside instead interest international into investment involve issue it item its itself job join just keep key kid kill kind kitchen know land language large last late later laugh law lay lead leader learn least leave left leg legal less let letter level lie life light like likely line list listen little live local long look lose love low machine main maintain major make man manage management manager many market marriage material matter may maybe me mean measure media medical meet member memory mention message method middle might military million mind minute miss mission model modern moment money month more morning most mother mouth move movie much music must my myself name nation natural nature near nearly necessary need network never new news next nice night no noise none north not note nothing notice now number occur off offer office oil old on once one only open operation option or order organization other others our out outside over own owner page pain painting paper parent part participant particular partner party pass past patient pattern pay peace people per perform perhaps period person phone physical pick picture piece place plan plant play player point police policy political poor popular position possible power ready realize really reason receive recent recognize record red reduce reflect region relate relationship remain remember remove repeat replace report represent require research resource respond rest result return reveal rich right rise risk road rock role room rule run safe said sale salt same save say scene school score sea season seat second section security see seem sell send senior sense series serve service set seven several shake share she shoot short shot should show side sign significant similar simple simply since sing single sister site situation six size skill skin small smile so social society soldier some somebody someone something sometimes son song soon sort sound source south space speak special specific speech spend sport spring staff stage stand standard star start state stay step still stock stop store story strategy street strong structure student study stuff style subject success such sudden suit summer support sure surface system table take talk task tax teach teacher team technology television tell ten tend term test than that the their them themselves then there these they thing think third this those though thought thousand thread threat three through throw thus time to today together tonight too top total tough toward town trade traditional train treat treatment trend trial tribe trick trouble true truth try turn type under understand unit until up upon us use usually value various very victim view violence visit voice wait walk wall want war watch water way we weapon wear week weight well west what whatever when where whether which while white who whole whom whose why wide wife will win wind window wish with within without woman wonder word work worker world worry would write wrong yard year yes yet you young your yourself'
  ).split(/\s+/);
  const WORD_SET = new Set(WORD_LIST);
  const COMMON_WORDS = new Set(('the be to of and a in that have I it for not on with he as you do at this but his by from they we say her she or an will my one all would there their what so up out if about who get which go me when make can like time no just him know take people into year your good some could them see other than then now look only come its over think also back after use two how our work first well way even new want because any these give day most us is were been have has had did does doing went said says make made keep kept let let lets put puts set sets run runs go goes coming come came'.split(/\s+/)));
  const CORPUS = ('the quick brown fox jumps over the lazy dog. meet me by the clock at noon and bring the ladder. do not wear the red coat and please do not bring your brother. ' +
    'this is a simple english sentence with common words and letters. the vault door opens when the cracker finds the right answer. ' +
    'we go to the market and buy bread milk water fruit cheese and fish. a small cat sits on the mat and watches the birds. ' +
    'people talk about home school work family friends and life. the sun shines on the green field near the blue sea. ' +
    'in the morning we wake up eat breakfast and go to school. the moon is bright at night and the stars are in the sky. ' +
    'crack the code open the lock find the gold keep the secret and finish the mission. this is the end of the story.').toUpperCase();

  let cipherModel = null;
  function getCipherModel() {
    if (cipherModel) return cipherModel;
    const uni = new Float64Array(26);
    const bi = new Float64Array(26 * 26);
    const tri = new Map();
    const quad = new Map();
    const words = CORPUS.split(/[^A-Z]+/).filter(Boolean);
    for (const word of words) {
      for (let i = 0; i < word.length; i++) uni[word.charCodeAt(i) - 65]++;
      for (let i = 0; i + 1 < word.length; i++) {
        const a = word.charCodeAt(i) - 65, b = word.charCodeAt(i + 1) - 65;
        bi[a * 26 + b]++;
      }
      for (let i = 0; i + 2 < word.length; i++) {
        const k = (word.charCodeAt(i) - 65) * 676 + (word.charCodeAt(i + 1) - 65) * 26 + word.charCodeAt(i + 2) - 65;
        tri.set(k, (tri.get(k) || 0) + 1);
      }
      for (let i = 0; i + 3 < word.length; i++) {
        const k = ((word.charCodeAt(i) - 65) * 26 + (word.charCodeAt(i + 1) - 65)) * 676 + (word.charCodeAt(i + 2) - 65) * 26 + word.charCodeAt(i + 3) - 65;
        quad.set(k, (quad.get(k) || 0) + 1);
      }
    }
    let total = 0;
    for (let i = 0; i < 26; i++) total += uni[i];
    const uniLog = new Float64Array(26);
    for (let i = 0; i < 26; i++) uniLog[i] = Math.log((uni[i] + 0.5) / (total + 13));
    let biTotal = 0;
    for (let i = 0; i < bi.length; i++) biTotal += bi[i];
    const biLog = new Float64Array(bi.length);
    for (let i = 0; i < bi.length; i++) biLog[i] = Math.log((bi[i] + 0.15) / (biTotal + 0.15 * 676));
    cipherModel = { uniLog: uniLog, biLog: biLog, tri: tri, quad: quad, triTotal: Math.max(1, tri.size), quadTotal: Math.max(1, quad.size) };
    return cipherModel;
  }

  function cipherWords(text) {
    const words = [];
    let start = -1, count = 0;
    for (let i = 0; i <= text.length; i++) {
      const isLetter = i < text.length && text.charCodeAt(i) >= 65 && text.charCodeAt(i) <= 90;
      if (isLetter) {
        if (start < 0) start = count;
        count++;
      } else if (start >= 0) {
        words.push([start, count]);
        start = -1;
      }
    }
    return { words: words, count: count };
  }

  function makeCipherScorer(text) {
    const model = getCipherModel();
    const letters = [];
    const positions = [];
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      if (code >= 65 && code <= 90) {
        positions.push(i);
        letters.push(code - 65);
      }
    }
    const info = cipherWords(text);
    const words = info.words;
    const wordStrings = new Array(words.length);
    function decrypt(key, length) {
      const p = new Uint8Array(letters.length);
      for (let i = 0; i < letters.length; i++) p[i] = (letters[i] - key[i % length] + 26) % 26;
      return p;
    }
    function score(key, length) {
      const p = decrypt(key, length);
      let s = 0;
      for (let i = 0; i < p.length; i++) s += model.uniLog[p[i]] * 0.32;
      for (let w = 0; w < words.length; w++) {
        const a = words[w][0], b = words[w][1];
        let word = '';
        for (let i = a; i < b; i++) word += String.fromCharCode(65 + p[i]);
        wordStrings[w] = word;
        const lower = word.toLowerCase();
        if (WORD_SET.has(lower)) s += 4.5 + Math.min(8, word.length) * 0.22;
        if (COMMON_WORDS.has(lower)) s += 2.0;
        for (let i = a; i + 1 < b; i++) s += model.biLog[p[i] * 26 + p[i + 1]] * 0.72;
        for (let i = a; i + 2 < b; i++) {
          const k = p[i] * 676 + p[i + 1] * 26 + p[i + 2];
          s += (model.tri.has(k) ? 1.25 : -2.8);
        }
        for (let i = a; i + 3 < b; i++) {
          const k = ((p[i] * 26 + p[i + 1]) * 26 + p[i + 2]) * 26 + p[i + 3];
          s += (model.quad.has(k) ? 1.65 : -4.2);
        }
      }
      return s;
    }
    function render(key, length) {
      const p = decrypt(key, length);
      let out = '';
      let j = 0;
      for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        if (code >= 65 && code <= 90) out += String.fromCharCode(65 + p[j++]);
        else out += text[i];
      }
      return out;
    }
    return { letters: letters, words: words, score: score, render: render, decrypt: decrypt };
  }

  function initialCipherKey(scorer, length, random, topCount) {
    const key = new Uint8Array(length);
    const model = getCipherModel();
    for (let j = 0; j < length; j++) {
      const counts = new Float64Array(26);
      for (let i = j; i < scorer.letters.length; i += length) counts[scorer.letters[i]]++;
      let best = 0, bestScore = -Infinity;
      const ranked = [];
      for (let k = 0; k < 26; k++) {
        let s = 0;
        for (let c = 0; c < 26; c++) {
          if (counts[c]) s += model.uniLog[(c - k + 26) % 26] * counts[c];
        }
        ranked.push({ k: k, score: s });
        if (s > bestScore) { bestScore = s; best = k; }
      }
      ranked.sort(function (a, b) { return b.score - a.score; });
      if (random && ranked.length) {
        const count = Math.min(topCount || 4, ranked.length);
        key[j] = ranked[Math.floor(random() * count)].k;
      } else key[j] = best;
    }
    return key;
  }

  function optimizeCipherKey(scorer, initial, length, maxPasses, deadline) {
    const key = new Uint8Array(initial);
    let best = scorer.score(key, length);
    for (let pass = 0; pass < maxPasses; pass++) {
      if (deadline && Date.now() > deadline) break;
      let changed = false;
      for (let j = 0; j < length; j++) {
        if (deadline && Date.now() > deadline) return { key: key, score: best };
        const old = key[j];
        let bestK = old, local = best;
        for (let k = 0; k < 26; k++) {
          if (k === old) continue;
          key[j] = k;
          const s = scorer.score(key, length);
          if (s > local + 1e-9) { local = s; bestK = k; }
        }
        key[j] = bestK;
        if (bestK !== old) { changed = true; best = local; }
      }
      if (!changed) break;
    }
    return { key: key, score: best };
  }

  function solveCipher(lock) {
    const text = lock.text;
    const deadline = Date.now() + 7600;
    const scorer = makeCipherScorer(text);
    if (!scorer.letters.length) return text;
    const lengths = [4, 5, 6, 7, 8, 9, 10, 11, 12];
    // Index of coincidence is a useful ordering hint, but every length is
    // still optimized because short texts can make the hint ambiguous.
    const hints = lengths.map(function (L) {
      let ic = 0, total = 0;
      for (let j = 0; j < L; j++) {
        const counts = new Array(26).fill(0);
        let n = 0;
        for (let i = j; i < scorer.letters.length; i += L) { counts[scorer.letters[i]]++; n++; }
        let same = 0;
        for (let k = 0; k < 26; k++) same += counts[k] * (counts[k] - 1);
        if (n > 1) { ic += same / (n * (n - 1)); total++; }
      }
      return { L: L, ic: total ? ic / total : 0 };
    }).sort(function (a, b) { return b.ic - a.ic; });

    let globalBest = null;
    const commonKeys = ['GOLD', 'LOCK', 'VAULT', 'HEIST', 'CRACKER', 'CIPHER', 'MIRROR', 'KEYPAD', 'DIALS', 'PICTURE', 'LASERS', 'GUARDS', 'CRATES', 'LOOT', 'BREAKIN', 'SAFE'];
    function selectionScore(score, length) { return score - 1.25 * (length - 4); }
    function consider(key, L, passes) {
      const result = optimizeCipherKey(scorer, key, L, passes || 14, deadline);
      const adjusted = selectionScore(result.score, L);
      if (!globalBest || adjusted > globalBest.adjusted) globalBest = { key: result.key, length: L, score: result.score, adjusted: adjusted };
    }
    for (const h of hints) {
      const L = h.L;
      consider(initialCipherKey(scorer, L), L);
      for (const word of commonKeys) {
        if (word.length === L) {
          const key = new Uint8Array(L);
          for (let i = 0; i < L; i++) key[i] = word.charCodeAt(i) - 65;
          const direct = scorer.score(key, L);
          const adjusted = selectionScore(direct, L);
          if (!globalBest || adjusted > globalBest.adjusted) globalBest = { key: key, length: L, score: direct, adjusted: adjusted };
        }
      }
    }
    // Deterministic restarts help short or unusual texts.  Rounds visit every
    // length, rather than trusting a possibly misleading IC ranking.
    let seed = 0x51f15eED;
    function random() { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }
    for (let round = 0; round < 20 && Date.now() < deadline; round++) {
      for (const h of hints) {
        if (Date.now() > deadline) break;
        const L = h.L;
        let key;
        if ((round & 1) === 0) key = initialCipherKey(scorer, L, random, 5);
        else {
          key = new Uint8Array(L);
          for (let j = 0; j < L; j++) key[j] = Math.floor(random() * 26);
        }
        consider(key, L, 18);
      }
    }
    if (!globalBest) return text;
    return scorer.render(globalBest.key, globalBest.length);
  }

  // -------------------------------------------------------------------------
  // Dials: solve A*p = -grid over the field Z/5Z.

  function solveDials(lock) {
    const n = lock.n, grid = lock.grid, N = n * n;
    const a = new Uint8Array(N * (N + 1));
    const at = function (r, c) { return r * (N + 1) + c; };
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const row = r * n + c;
      const cells = [[r, c], [r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]];
      for (const q of cells) {
        if (q[0] >= 0 && q[0] < n && q[1] >= 0 && q[1] < n) a[at(row, q[0] * n + q[1])] = 1;
      }
      a[at(row, N)] = (5 - (grid[r][c] % 5)) % 5;
    }
    let rank = 0;
    const pivotColumn = new Int32Array(N);
    pivotColumn.fill(-1);
    for (let col = 0; col < N; col++) {
      let pivot = rank;
      while (pivot < N && a[at(pivot, col)] === 0) pivot++;
      if (pivot === N) continue;
      if (pivot !== rank) {
        for (let j = col; j <= N; j++) {
          const t = a[at(rank, j)]; a[at(rank, j)] = a[at(pivot, j)]; a[at(pivot, j)] = t;
        }
      }
      const inv = MOD5_INV[a[at(rank, col)]];
      for (let j = col; j <= N; j++) a[at(rank, j)] = (a[at(rank, j)] * inv) % 5;
      for (let row = 0; row < N; row++) {
        if (row === rank || a[at(row, col)] === 0) continue;
        const factor = a[at(row, col)];
        for (let j = col; j <= N; j++) {
          const v = a[at(row, j)];
          a[at(row, j)] = (v + 5 - factor * a[at(rank, j)] % 5) % 5;
        }
      }
      pivotColumn[rank] = col;
      rank++;
    }
    for (let row = rank; row < N; row++) {
      let nonzero = false;
      for (let j = 0; j < N; j++) if (a[at(row, j)]) { nonzero = true; break; }
      if (!nonzero && a[at(row, N)] !== 0) return [];
    }
    const p = new Uint8Array(N);
    for (let row = 0; row < rank; row++) {
      const col = pivotColumn[row];
      if (col >= 0) p[col] = a[at(row, N)];
    }
    const out = [];
    for (let r = 0; r < n; r++) {
      const row = [];
      for (let c = 0; c < n; c++) row.push(p[r * n + c]);
      out.push(row);
    }
    return out;
  }

  // -------------------------------------------------------------------------
  // Nonograms.  A line is recognized by a small acyclic run automaton.  Forward
  // and backward reachability tell us exactly which cells can be # or . without
  // enumerating all possible line fillings.

  function lineAutomaton(runs, length) {
    const k = runs.length;
    const trans0 = [], trans1 = [];
    function state() { const id = trans0.length; trans0.push(-1); trans1.push(-1); return id; }
    const G = [], H = [], R = [];
    if (k === 0) {
      const g = state();
      trans0[g] = g;
      return { S: 1, L: length, t0: trans0, t1: trans1, start: g, end: g, G: G, H: H, R: R, T: -1 };
    }
    for (let i = 0; i < k; i++) G.push(state());
    for (let i = 1; i < k; i++) H[i] = state();
    for (let i = 0; i < k; i++) {
      R[i] = [];
      for (let j = 0; j < runs[i]; j++) R[i].push(state());
    }
    const T = state();
    function afterRun(i) {
      return i + 1 < k ? H[i + 1] : T;
    }
    for (let i = 0; i < k; i++) {
      trans0[G[i]] = G[i];
      // Consuming the first square of a run moves directly to the state
      // for the next square (or finishes a one-square run).
      trans1[G[i]] = runs[i] === 1 ? afterRun(i) : R[i][1];
    }
    for (let i = 0; i < k; i++) {
      for (let j = 0; j < runs[i]; j++) {
        let next;
        if (j + 1 < runs[i]) next = R[i][j + 1];
        else next = afterRun(i);
        trans1[R[i][j]] = next;
      }
    }
    for (let i = 1; i < k; i++) trans0[H[i]] = G[i];
    trans0[T] = T;
    return { S: trans0.length, L: length, t0: trans0, t1: trans1, start: G[0], end: T, G: G, H: H, R: R, T: T };
  }

  function propagateLine(auto, domains) {
    const L = auto.L, S = auto.S, t0 = auto.t0, t1 = auto.t1;
    const f = new Uint8Array((L + 1) * S);
    const b = new Uint8Array((L + 1) * S);
    f[auto.start] = 1;
    for (let p = 0; p < L; p++) {
      const allowed = domains[p], fo = p * S, fn = (p + 1) * S;
      for (let s = 0; s < S; s++) {
        if (!f[fo + s]) continue;
        const u = t1[s];
        if ((allowed & 1) && u >= 0) f[fn + u] = 1;
        const v = t0[s];
        if ((allowed & 2) && v >= 0) f[fn + v] = 1;
      }
    }
    if (!f[L * S + auto.end]) return null;
    b[L * S + auto.end] = 1;
    for (let p = L - 1; p >= 0; p--) {
      const allowed = domains[p], bo = (p + 1) * S, bn = p * S;
      for (let s = 0; s < S; s++) {
        const u = t1[s], v = t0[s];
        if ((allowed & 1) && u >= 0 && b[bo + u]) b[bn + s] = 1;
        if ((allowed & 2) && v >= 0 && b[bo + v]) b[bn + s] = 1;
      }
    }
    const result = new Uint8Array(L);
    for (let p = 0; p < L; p++) {
      let mask = 0;
      const fo = p * S, fn = (p + 1) * S;
      for (let s = 0; s < S; s++) {
        if (!f[fo + s]) continue;
        const u = t1[s];
        if ((domains[p] & 1) && u >= 0 && b[fn + u]) mask |= 1;
        const v = t0[s];
        if ((domains[p] & 2) && v >= 0 && b[fn + v]) mask |= 2;
      }
      if (!mask) return null;
      result[p] = mask;
    }
    return result;
  }

  function lineCount(auto, domains) {
    // Counts are only a branching heuristic.  Capping them keeps the arithmetic
    // inexpensive even for an almost unconstrained line.
    const cap = 1000000000000, L = auto.L, S = auto.S;
    const counts = new Float64Array((L + 1) * S);
    counts[auto.start] = 1;
    for (let p = 0; p < L; p++) {
      const allowed = domains[p], from = p * S, to = (p + 1) * S;
      for (let s = 0; s < S; s++) {
        const count = counts[from + s];
        if (!count) continue;
        const u = auto.t1[s], v = auto.t0[s];
        if ((allowed & 1) && u >= 0) counts[to + u] = Math.min(cap, counts[to + u] + count);
        if ((allowed & 2) && v >= 0) counts[to + v] = Math.min(cap, counts[to + v] + count);
      }
    }
    return Math.min(cap, counts[L * S + auto.end]);
  }

  function enumerateLine(auto, domains, limit) {
    const out = [], pattern = new Uint8Array(auto.L), L = auto.L;
    function visit(p, s) {
      if (out.length > limit) return;
      if (p === L) {
        if (s === auto.end) out.push(new Uint8Array(pattern));
        return;
      }
      const allowed = domains[p];
      if ((allowed & 1) && auto.t1[s] >= 0) {
        pattern[p] = 1;
        visit(p + 1, auto.t1[s]);
      }
      if (out.length <= limit && (allowed & 2) && auto.t0[s] >= 0) {
        pattern[p] = 2;
        visit(p + 1, auto.t0[s]);
      }
    }
    visit(0, auto.start);
    return out.length <= limit ? out : null;
  }

  function solvePicture(lock) {
    const rowClues = lock.rows, colClues = lock.cols;
    const R = rowClues.length, C = colClues.length;
    if (!R || !C) return [];
    const autosR = rowClues.map(function (clue) { return lineAutomaton(clue, C); });
    const autosC = colClues.map(function (clue) { return lineAutomaton(clue, R); });
    const initial = new Uint8Array(R * C);
    initial.fill(3);
    const deadline = Date.now() + 8200;
    let nodes = 0;
    const failed = new Set();
    const allIds = Array.from({ length: R + C }, function (_, i) { return i; });
    const rowIds = Array.from({ length: R }, function (_, i) { return i; });
    const colIds = Array.from({ length: C }, function (_, i) { return R + i; });

    function propagate(dom, dirty) {
      const queued = new Uint8Array(R + C), queue = [];
      function enqueue(id) {
        if (!queued[id]) { queued[id] = 1; queue.push(id); }
      }
      const seeds = dirty || allIds;
      for (const id of seeds) enqueue(id);
      let head = 0;
      while (head < queue.length) {
        const id = queue[head++]; queued[id] = 0;
        const isRow = id < R, index = isRow ? id : id - R, length = isRow ? C : R;
        const line = new Uint8Array(length);
        for (let p = 0; p < length; p++) line[p] = dom[isRow ? index * C + p : p * C + index];
        const possible = propagateLine(isRow ? autosR[index] : autosC[index], line);
        if (!possible) return false;
        for (let p = 0; p < length; p++) {
          const at = isRow ? index * C + p : p * C + index;
          const old = dom[at], next = old & possible[p];
          if (!next) return false;
          if (next !== old) {
            dom[at] = next;
            enqueue(isRow ? R + p : p);
          }
        }
      }
      return true;
    }

    function keyOf(dom) {
      let s = '';
      for (let i = 0; i < dom.length; i++) s += dom[i];
      return s;
    }

    function search(dom, dirty) {
      if (Date.now() > deadline || ++nodes > 30000) return null;
      if (!propagate(dom, dirty)) return null;
      const rowCounts = new Float64Array(R), colCounts = new Float64Array(C);
      const rowLines = [], colLines = [];
      for (let r = 0; r < R; r++) {
        const line = new Uint8Array(C);
        for (let c = 0; c < C; c++) line[c] = dom[r * C + c];
        rowLines.push(line);
        rowCounts[r] = lineCount(autosR[r], line);
      }
      for (let c = 0; c < C; c++) {
        const line = new Uint8Array(R);
        for (let r = 0; r < R; r++) line[r] = dom[r * C + c];
        colLines.push(line);
        colCounts[c] = lineCount(autosC[c], line);
      }
      let bestLine = null, bestCount = Infinity;
      for (let r = 0; r < R; r++) if (rowCounts[r] > 1 && rowCounts[r] < bestCount) {
        bestCount = rowCounts[r]; bestLine = { auto: autosR[r], domains: rowLines[r], row: r, col: -1 };
      }
      for (let c = 0; c < C; c++) if (colCounts[c] > 1 && colCounts[c] < bestCount) {
        bestCount = colCounts[c]; bestLine = { auto: autosC[c], domains: colLines[c], row: -1, col: c };
      }
      const key = keyOf(dom);
      if (failed.has(key)) return null;
      if (bestLine && bestCount <= 256) {
        const patterns = enumerateLine(bestLine.auto, bestLine.domains, 256);
        if (patterns) {
          for (const pattern of patterns) {
            const next = new Uint8Array(dom);
            if (bestLine.row >= 0) {
              for (let p = 0; p < C; p++) next[bestLine.row * C + p] = pattern[p];
            } else {
              for (let p = 0; p < R; p++) next[p * C + bestLine.col] = pattern[p];
            }
            const answer = search(next, bestLine.row >= 0 ? colIds : rowIds);
            if (answer) return answer;
          }
          failed.add(key);
          return null;
        }
      }
      let best = -1, bestScore = -1;
      for (let i = 0; i < dom.length; i++) {
        if (dom[i] === 3) {
          const r = Math.floor(i / C), c = i % C;
          const score = rowClues[r].length * 3 + colClues[c].length * 3 + ((r + c) & 1);
          if (score > bestScore) { bestScore = score; best = i; }
        }
      }
      if (best < 0) {
        // A dirty queue is sufficient during search, but a fixed grid must
        // satisfy every line before it is returned.
        if (!propagate(dom, allIds)) return null;
        return dom;
      }
      // Try the value suggested by the local clue density first.  Both choices
      // are explored, so this is only a heuristic.
      const r = Math.floor(best / C), c = best % C;
      const rowDensity = rowClues[r].reduce(function (a, b) { return a + b; }, 0) / C;
      const colDensity = colClues[c].reduce(function (a, b) { return a + b; }, 0) / R;
      const first = rowDensity + colDensity > 1 ? 1 : 2;
      for (const value of [first, first === 1 ? 2 : 1]) {
        const next = new Uint8Array(dom);
        next[best] = value;
        const result = search(next, [r, R + c]);
        if (result) return result;
      }
      failed.add(key);
      return null;
    }

    const result = search(initial, allIds);
    if (!result) return [];
    const out = [];
    for (let r = 0; r < R; r++) {
      let s = '';
      for (let c = 0; c < C; c++) s += result[r * C + c] === 1 ? '#' : '.';
      out.push(s);
    }
    return out;
  }

  // -------------------------------------------------------------------------
  // Lasers.  A search state is a point just after the last mirror.  Along the
  // current ray we may either follow an existing mirror or put the next new
  // mirror on any empty square before it.  That ordering makes the search
  // complete without trying irrelevant mirror placements off the beam.

  function solveLasers(lock) {
    const grid = lock.grid, R = grid.length, C = grid[0].length, limit = lock.mirrors;
    const dr = [0, 1, 0, -1], dc = [1, 0, -1, 0];
    const crystals = [], crystalAt = new Int32Array(R * C);
    crystalAt.fill(-1);
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      if (grid[r][c] === '*') {
        crystalAt[r * C + c] = crystals.length;
        crystals.push([r, c]);
      }
    }
    if (!crystals.length) return [];
    const full = (1n << BigInt(crystals.length)) - 1n;
    const bits = crystals.map(function (_, i) { return 1n << BigInt(i); });
    const deadline = Date.now() + 8200;
    const visited = new Set();

    function turn(d, mirror) {
      if (d === 0) return mirror === '/' ? 3 : 1;
      if (d === 1) return mirror === '/' ? 2 : 0;
      if (d === 2) return mirror === '/' ? 1 : 3;
      return mirror === '/' ? 0 : 2;
    }
    function mirrorKey(map) {
      const a = [];
      map.forEach(function (v, k) { a.push(k + v); });
      a.sort();
      return a.join(',');
    }
    function stateKey(r, c, d, map, mask) {
      return r + ',' + c + ',' + d + '|' + mask + '|' + mirrorKey(map);
    }
    function scan(r, c, d, map, mask) {
      const candidates = [];
      let hit = null;
      for (let steps = 0; steps < R * C + 2; steps++) {
        r += dr[d]; c += dc[d];
        if (r < 0 || r >= R || c < 0 || c >= C || grid[r][c] === '#') break;
        const id = r * C + c, ci = crystalAt[id];
        if (ci >= 0) mask |= bits[ci];
        if (mask === full) return { mask: mask, candidates: candidates, hit: hit, full: true };
        const old = map.get(id);
        if (old !== undefined) {
          hit = { r: r, c: c, id: id, mirror: old };
          break;
        }
        if (grid[r][c] === '.') candidates.push({ r: r, c: c, id: id, mask: mask });
      }
      return { mask: mask, candidates: candidates, hit: hit, full: false };
    }
    function validate(map) {
      let r = 0, c = -1, d = 0, mask = 0n;
      const seen = new Set();
      for (let steps = 0; steps < R * C * 4 + 10; steps++) {
        r += dr[d]; c += dc[d];
        if (r < 0 || r >= R || c < 0 || c >= C || grid[r][c] === '#') return mask === full;
        const id = r * C + c, ci = crystalAt[id];
        if (ci >= 0) mask |= bits[ci];
        if (mask === full) return true;
        const state = r + ',' + c + ',' + d;
        if (seen.has(state)) return false;
        seen.add(state);
        const mirror = map.get(id);
        if (mirror !== undefined) d = turn(d, mirror);
      }
      return mask === full;
    }
    function result(map) {
      if (!validate(map)) return null;
      const out = [];
      map.forEach(function (v, k) { out.push([Math.floor(k / C), k % C, v]); });
      out.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
      return out;
    }
    function branchScore(candidate, mirror, d, mask) {
      const nd = turn(d, mirror);
      let best = 1000;
      for (let i = 0; i < crystals.length; i++) {
        if (mask & bits[i]) continue;
        const q = crystals[i], man = Math.abs(q[0] - candidate.r) + Math.abs(q[1] - candidate.c);
        let aligned = false;
        if (nd === 0 && q[0] === candidate.r && q[1] > candidate.c) aligned = true;
        if (nd === 1 && q[1] === candidate.c && q[0] > candidate.r) aligned = true;
        if (nd === 2 && q[0] === candidate.r && q[1] < candidate.c) aligned = true;
        if (nd === 3 && q[1] === candidate.c && q[0] < candidate.r) aligned = true;
        best = Math.min(best, man - (aligned ? 8 : 0));
      }
      return best;
    }
    function dfs(r, c, d, map, mask, depth) {
      if (Date.now() > deadline) return null;
      const key = stateKey(r, c, d, map, mask);
      if (visited.has(key)) return null;
      visited.add(key);
      const s = scan(r, c, d, map, mask);
      if (s.full) return result(map);
      // Following an existing mirror costs no new mirror and is therefore
      // tried first.  New mirrors before it are still considered below.
      if (s.hit) {
        const h = s.hit;
        const answer = dfs(h.r, h.c, turn(d, h.mirror), map, s.mask, depth);
        if (answer) return answer;
      }
      if (depth >= limit) return null;
      const branches = [];
      for (const candidate of s.candidates) {
        for (const mirror of ['/', '\\']) {
          branches.push({ candidate: candidate, mirror: mirror,
            score: branchScore(candidate, mirror, d, candidate.mask) });
        }
      }
      branches.sort(function (a, b) { return a.score - b.score; });
      for (const b of branches) {
        map.set(b.candidate.id, b.mirror);
        const answer = dfs(b.candidate.r, b.candidate.c, turn(d, b.mirror), map, b.candidate.mask, depth + 1);
        map.delete(b.candidate.id);
        if (answer) return answer;
        if (Date.now() > deadline) return null;
      }
      return null;
    }
    const answer = dfs(0, -1, 0, new Map(), 0n, 0);
    return answer || [];
  }

  // -------------------------------------------------------------------------
  // Guards: breadth-first search in (player square, guard phases) space.

  function solveGuards(lock) {
    const grid = lock.grid, R = grid.length, C = grid[0].length, N = R * C;
    const guards = lock.guards;
    let start = -1, exit = -1;
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      if (grid[r][c] === 'S') start = r * C + c;
      if (grid[r][c] === 'E') exit = r * C + c;
    }
    if (start < 0 || exit < 0) return '';
    if (start === exit) return '';
    const neighbors = new Array(N);
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      const id = r * C + c, q = [];
      for (let d = 0; d < 4; d++) {
        const rr = r + DIRS[d][0], cc = c + DIRS[d][1];
        q.push(rr >= 0 && rr < R && cc >= 0 && cc < C && grid[rr][cc] !== '#' ? rr * C + cc : -1);
      }
      neighbors[id] = q;
    }
    const seenTables = guards.map(function (g) {
      const path = g.path, L = path.length, table = [];
      for (let phase = 0; phase < L; phase++) {
        const p = path[phase], next = path[(phase + 1) % L];
        const seen = new Uint8Array(N);
        seen[p[0] * C + p[1]] = 1;
        const dr = Math.sign(next[0] - p[0]), dc = Math.sign(next[1] - p[1]);
        if (dr !== 0 || dc !== 0) {
          // Guard paths in the locks are orthogonal steps.  If a path has a
          // jump, use its dominant axis rather than inventing diagonal vision.
          let vx = dr, vy = dc;
          if (vx !== 0 && vy !== 0) {
            if (Math.abs(next[0] - p[0]) >= Math.abs(next[1] - p[1])) vy = 0;
            else vx = 0;
          }
          for (let step = 1; step <= 4; step++) {
            const r = p[0] + vx * step, c = p[1] + vy * step;
            if (r < 0 || r >= R || c < 0 || c >= C || grid[r][c] === '#') break;
            seen[r * C + c] = 1;
          }
        }
        table.push(seen);
      }
      return table;
    });
    function phases(t) {
      const a = [];
      for (const g of guards) a.push(t % g.path.length);
      return a.join(',');
    }
    function key(pos, t) { return pos + '|' + phases(t); }
    const root = { pos: start, t: 0, parent: null, move: '' };
    const queue = [root], best = new Set([key(start, 0)]);
    const deadline = Date.now() + 8200;
    let head = 0;
    function pathTo(node, lastMove) {
      const chars = lastMove ? [lastMove] : [];
      while (node.parent) { chars.push(node.move); node = node.parent; }
      return chars.reverse().join('');
    }
    while (head < queue.length) {
      if ((head & 127) === 0 && Date.now() > deadline) return '';
      const node = queue[head++];
      for (let d = 0; d < 5; d++) {
        let next = node.pos;
        if (d < 4) {
          next = neighbors[node.pos][d];
          if (next < 0) continue;
        }
        const nt = node.t + 1;
        let swap = false, seen = false;
        for (let gi = 0; gi < guards.length; gi++) {
          const path = guards[gi].path, L = path.length;
          const oldPhase = node.t % L, newPhase = nt % L;
          const oldGuard = path[oldPhase], newGuard = path[newPhase];
          const oldId = oldGuard[0] * C + oldGuard[1], newId = newGuard[0] * C + newGuard[1];
          if (oldId !== newId && node.pos === newId && next === oldId) swap = true;
          if (seenTables[gi][newPhase][next]) seen = true;
        }
        if (swap || seen) continue;
        const child = { pos: next, t: nt, parent: node, move: d < 4 ? DIR_CHARS[d] : 'W' };
        if (next === exit) return pathTo(child, '');
        const k = key(next, nt);
        if (best.has(k)) continue;
        best.add(k);
        queue.push(child);
      }
    }
    return '';
  }

  // -------------------------------------------------------------------------
  // Sokoban.  Search pushes, while BFS inside each position supplies the
  // walking portion of the move string.  The player square is canonicalized
  // by its reachable region, which removes many equivalent states.

  function solveCrates(lock) {
    const grid = lock.grid, R = grid.length, C = grid[0].length, N = R * C;
    const wall = new Uint8Array(N), target = new Uint8Array(N);
    const targets = [], initialCrates = [];
    let player = -1;
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      const id = r * C + c, ch = grid[r][c];
      if (ch === '#') wall[id] = 1;
      if (ch === '.' || ch === '*' || ch === '+') { target[id] = 1; targets.push(id); }
      if (ch === '$' || ch === '*') initialCrates.push(id);
      if (ch === '@' || ch === '+') player = id;
    }
    if (player < 0) return '';
    const neighbors = new Array(N);
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      const id = r * C + c, q = [];
      for (let d = 0; d < 4; d++) {
        const rr = r + DIRS[d][0], cc = c + DIRS[d][1];
        q.push(rr >= 0 && rr < R && cc >= 0 && cc < C && !wall[rr * C + cc] ? rr * C + cc : -1);
      }
      neighbors[id] = q;
    }
    const opposite = [1, 0, 3, 2];
    const targetList = targets;
    const distance = new Int32Array(N);
    for (let id = 0; id < N; id++) {
      let best = 1000000;
      const r = Math.floor(id / C), c = id % C;
      for (const t of targetList) {
        const d = Math.abs(r - Math.floor(t / C)) + Math.abs(c - t % C);
        if (d < best) best = d;
      }
      distance[id] = best;
    }
    const cornerDead = new Uint8Array(N);
    for (let id = 0; id < N; id++) {
      if (target[id]) continue;
      const q = neighbors[id];
      if ((q[0] < 0) && (q[2] < 0 || q[3] < 0)) cornerDead[id] = 1;
      if ((q[1] < 0) && (q[2] < 0 || q[3] < 0)) cornerDead[id] = 1;
    }
    function isGoal(crates) {
      for (const id of crates) if (!target[id]) return false;
      return true;
    }
    function heuristic(crates) {
      let h = 0;
      for (const id of crates) h += distance[id];
      return h;
    }
    function blockDead(set, crates) {
      for (const id of crates) {
        const r = Math.floor(id / C), c = id % C;
        for (let dr = -1; dr <= 0; dr++) for (let dc = -1; dc <= 0; dc++) {
          const r0 = r + dr, c0 = c + dc;
          if (r0 < 0 || c0 < 0 || r0 + 1 >= R || c0 + 1 >= C) continue;
          let all = true, allTargets = true;
          for (let y = r0; y <= r0 + 1; y++) for (let x = c0; x <= c0 + 1; x++) {
            const q = y * C + x;
            if (!set[q]) { all = false; break; }
            if (!target[q]) allTargets = false;
          }
          if (all && !allTargets) return true;
        }
      }
      return false;
    }
    function crateSet(crates) {
      const set = new Uint8Array(N);
      for (const id of crates) set[id] = 1;
      return set;
    }
    function region(start, set, withPaths) {
      const prev = withPaths ? new Int32Array(N) : null;
      const prevMove = withPaths ? new Array(N).fill('') : null;
      const seen = new Uint8Array(N), queue = [start];
      seen[start] = 1;
      if (withPaths) { prev.fill(-2); prev[start] = -1; }
      let min = start, head = 0;
      while (head < queue.length) {
        const id = queue[head++];
        if (id < min) min = id;
        for (let d = 0; d < 4; d++) {
          const q = neighbors[id][d];
          if (q < 0 || set[q] || seen[q]) continue;
          seen[q] = 1;
          if (withPaths) { prev[q] = id; prevMove[q] = DIR_CHARS[d]; }
          queue.push(q);
        }
      }
      return { min: min, prev: prev, prevMove: prevMove };
    }
    function stateKey(crates, min) { return crates.join(',') + '|' + min; }
    function walkPath(reach, start, end) {
      if (start === end) return '';
      const chars = [];
      let cur = end;
      while (cur !== start) {
        chars.push(reach.prevMove[cur]);
        cur = reach.prev[cur];
        if (cur < 0) return '';
      }
      return chars.reverse().join('');
    }
    function reconstruct(node) {
      const parts = [];
      while (node.parent) { parts.push(node.seg); node = node.parent; }
      return parts.reverse().join('');
    }
    const heap = [];
    function less(a, b) {
      // Any valid Sokoban solution is accepted, so a moderately weighted
      // heuristic is much faster than insisting on push-optimal search.
      const af = a.g + 3 * a.h, bf = b.g + 3 * b.h;
      if (af !== bf) return af < bf;
      if (a.h !== b.h) return a.h < b.h;
      return a.g > b.g;
    }
    function pushHeap(node) {
      heap.push(node);
      let i = heap.length - 1;
      while (i) {
        const p = (i - 1) >> 1;
        if (!less(heap[i], heap[p])) break;
        const t = heap[i]; heap[i] = heap[p]; heap[p] = t; i = p;
      }
    }
    function popHeap() {
      const root = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        while (true) {
          let l = i * 2 + 1, r = l + 1, smallest = i;
          if (l < heap.length && less(heap[l], heap[smallest])) smallest = l;
          if (r < heap.length && less(heap[r], heap[smallest])) smallest = r;
          if (smallest === i) break;
          const t = heap[i]; heap[i] = heap[smallest]; heap[smallest] = t; i = smallest;
        }
      }
      return root;
    }
    const rootCrates = initialCrates.slice().sort(function (a, b) { return a - b; });
    if (isGoal(rootCrates)) return '';
    const rootSet = crateSet(rootCrates);
    const rootRegion = region(player, rootSet, false);
    const root = { crates: rootCrates, player: player, g: 0, h: heuristic(rootCrates), parent: null, seg: '', key: stateKey(rootCrates, rootRegion.min) };
    const best = new Map([[root.key, 0]]);
    pushHeap(root);
    const deadline = Date.now() + 8200;
    let expanded = 0;
    while (heap.length) {
      if ((expanded & 63) === 0 && Date.now() > deadline) return '';
      const node = popHeap();
      if (best.get(node.key) !== node.g) continue;
      expanded++;
      if (expanded > 250000) return '';
      const set = crateSet(node.crates);
      const reach = region(node.player, set, true);
      for (let ci = 0; ci < node.crates.length; ci++) {
        const crate = node.crates[ci];
        if (cornerDead[crate] && !target[crate]) continue;
        for (let d = 0; d < 4; d++) {
          const dest = neighbors[crate][d], behind = neighbors[crate][opposite[d]];
          if (dest < 0 || behind < 0 || set[dest] || reach.prev[behind] === -2) continue;
          const walk = walkPath(reach, node.player, behind);
          if (walk === '' && behind !== node.player) continue;
          const nextCrates = node.crates.slice();
          nextCrates[ci] = dest;
          nextCrates.sort(function (a, b) { return a - b; });
          set[crate] = 0; set[dest] = 1;
          if (blockDead(set, nextCrates)) {
            set[dest] = 0; set[crate] = 1;
            continue;
          }
          const nextPlayer = crate;
          const nextRegion = region(nextPlayer, set, false);
          const nextKey = stateKey(nextCrates, nextRegion.min);
          const ng = node.g + 1;
          set[dest] = 0; set[crate] = 1;
          if (best.has(nextKey) && best.get(nextKey) <= ng) continue;
          const child = { crates: nextCrates, player: nextPlayer, g: ng, h: heuristic(nextCrates), parent: node, seg: walk + DIR_CHARS[d], key: nextKey };
          best.set(nextKey, ng);
          if (isGoal(nextCrates)) return reconstruct(child);
          pushHeap(child);
        }
      }
    }
    return '';
  }

  // -------------------------------------------------------------------------
  // Loot: exact zero/one knapsack with two capacities.  Small capacity products
  // use a dense DP; larger instances use a Pareto frontier of nondominated
  // (weight, volume, gold) states.

  function solveLoot(lock) {
    const W = lock.weight, V = lock.volume, items = lock.items, n = items.length;
    if (!n) return [];
    let totalWeight = 0, totalVolume = 0, nonnegative = true;
    for (const item of items) {
      totalWeight += item.w; totalVolume += item.v;
      if (item.gold < 0 || item.w < 0 || item.v < 0) nonnegative = false;
    }
    if (nonnegative && totalWeight <= W && totalVolume <= V) {
      return items.map(function (_, i) { return i; });
    }
    if (W * V <= 2500000 && n <= 63) {
      const size = (W + 1) * (V + 1);
      const gold = new Float64Array(size);
      gold.fill(-1);
      const masks = new BigInt64Array(size);
      gold[0] = 0;
      let bestGold = 0, bestMask = 0n;
      for (let i = 0; i < n; i++) {
        const item = items[i], bit = 1n << BigInt(i);
        for (let w = W - item.w; w >= 0; w--) {
          for (let v = V - item.v; v >= 0; v--) {
            const from = w * (V + 1) + v, to = (w + item.w) * (V + 1) + v + item.v;
            if (gold[from] < 0) continue;
            const value = gold[from] + item.gold;
            if (value > gold[to]) {
              gold[to] = value;
              masks[to] = masks[from] | bit;
              if (value > bestGold) { bestGold = value; bestMask = masks[to]; }
            }
          }
        }
      }
      const out = [];
      for (let i = 0; i < n; i++) if ((bestMask & (1n << BigInt(i))) !== 0n) out.push(i);
      return out;
    }

    let states = [{ w: 0, v: 0, g: 0, mask: 0n }];
    for (let i = 0; i < n; i++) {
      const item = items[i], bit = 1n << BigInt(i), additions = [];
      for (const s of states) {
        const w = s.w + item.w, v = s.v + item.v;
        if (w <= W && v <= V) additions.push({ w: w, v: v, g: s.g + item.gold, mask: s.mask | bit });
      }
      if (additions.length) states = states.concat(additions);
      states.sort(function (a, b) { return a.w - b.w || a.v - b.v || b.g - a.g; });
      const volumes = Array.from(new Set(states.map(function (s) { return s.v; }))).sort(function (a, b) { return a - b; });
      const volumeIndex = new Map();
      volumes.forEach(function (v, i) { volumeIndex.set(v, i + 1); });
      const treeGold = new Float64Array(volumes.length + 1);
      treeGold.fill(-1);
      const kept = [];
      function query(i) {
        let best = -1;
        while (i > 0) { if (treeGold[i] > best) best = treeGold[i]; i -= i & -i; }
        return best;
      }
      function update(i, value) {
        while (i < treeGold.length) { if (value > treeGold[i]) treeGold[i] = value; i += i & -i; }
      }
      for (const s of states) {
        if (query(volumeIndex.get(s.v)) >= s.g) continue;
        kept.push(s);
        update(volumeIndex.get(s.v), s.g);
      }
      states = kept;
    }
    let best = states[0];
    for (const s of states) if (s.g > best.g) best = s;
    const out = [];
    for (let i = 0; i < n; i++) if ((best.mask & (1n << BigInt(i))) !== 0n) out.push(i);
    return out;
  }

  // Remaining lock solvers are defined below.

  function crack(lock) {
    switch (lock.type) {
      case 'keypad': return solveKeypad(lock);
      case 'cipher': return solveCipher(lock);
      case 'dials': return solveDials(lock);
      case 'picture': return solvePicture(lock);
      case 'lasers': return solveLasers(lock);
      case 'guards': return solveGuards(lock);
      case 'crates': return solveCrates(lock);
      case 'loot': return solveLoot(lock);
      default: return null;
    }
  }

  globalThis.crack = crack;
})();
