/*
 * crack.js — The Heist. One function, eight locks.
 * Classic script (no modules). Sets globalThis.crack(lock) -> answer.
 * Works in Node and in the browser. No files, no network, no libraries.
 */
(function () {
  "use strict";

  function gcd(a, b) { while (b) { var t = a % b; a = b; b = t; } return a; }

  /* ================================================================
   * LOCK 1 — KEYPAD.  next = (a * last + c) mod m, m < 2^40.
   * The sequence obeys x[i+1] = a*x[i] + c (mod m). Rows (x[i+1],x[i],1)
   * span a rank-2 module mod m, so every 3x3 minor is 0 mod m.
   * gcd of all minors = m; factor it (Pollard rho + Miller-Rabin),
   * try every divisor > max(seen), verify on all seen codes.
   * ================================================================ */

  function bigintPowMod(b, e, m) {
    var r = 1n, bb = b % m;
    while (e > 0n) {
      if (e & 1n) r = (r * bb) % m;
      bb = (bb * bb) % m;
      e >>= 1n;
    }
    return r;
  }

  function isPrimeBM(n) {
    if (n < 2n) return false;
    var small = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n];
    for (var i = 0; i < small.length; i++) {
      if (n === small[i]) return true;
      if (n % small[i] === 0n) return false;
    }
    var d = n - 1n, r = 0n;
    while (d % 2n === 0n) { d /= 2n; r += 1n; }
    for (var j = 0; j < small.length; j++) {
      var x = bigintPowMod(small[j], d, n);
      if (x === 1n || x === n - 1n) continue;
      var ok = false;
      for (var t = 1n; t < r; t++) {
        x = (x * x) % n;
        if (x === n - 1n) { ok = true; break; }
      }
      if (!ok) return false;
    }
    return true;
  }

  function pollardRho(n) {
    if (n % 2n === 0n) return 2n;
    if (n % 3n === 0n) return 3n;
    var one = 1n;
    for (var c = 1n; c < 300n; c++) {
      var x = 2n, y = 2n, d = one, steps = 0;
      while (d === one) {
        x = (x * x + c) % n;
        y = (y * y + c) % n;
        y = (y * y + c) % n;
        var diff = x > y ? x - y : y - x;
        if (diff === 0n) { d = n; break; }
        d = gcdBig(diff, n);
        steps++;
        if (steps > 300000) { d = n; break; }
      }
      if (d > one && d < n) return d;
    }
    return n;
  }

  function gcdBig(a, b) {
    if (a < 0n) a = -a;
    if (b < 0n) b = -b;
    while (b) { var t = a % b; a = b; b = t; }
    return a;
  }

  function factorBig(n, out) {
    if (n === 1n) return;
    if (isPrimeBM(n)) { out.push(n); return; }
    var d = pollardRho(n);
    if (d === n) { out.push(n); return; } /* give up on this piece */
    factorBig(d, out);
    factorBig(n / d, out);
  }

  function divisorsOf(n) {
    var fs = [];
    factorBig(n, fs);
    var map = new Map();
    for (var i = 0; i < fs.length; i++) map.set(fs[i], (map.get(fs[i]) || 0) + 1);
    var divs = [1n];
    map.forEach(function (e, p) {
      var next = [];
      for (var i = 0; i < divs.length; i++) {
        var pk = 1n;
        for (var j = 0; j <= e; j++) {
          next.push(divs[i] * pk);
          if (j < e) pk *= p;
        }
      }
      divs = next;
    });
    return divs;
  }

  /* smallest non-negative x with a*x ≡ b (mod m), or null */
  function linearCongruence(a, b, m) {
    a = ((a % m) + m) % m;
    b = ((b % m) + m) % m;
    if (a === 0n) return b === 0n ? 0n : null;
    var g = gcdBig(a, m);
    if (b % g !== 0n) return null;
    var a1 = a / g, b1 = b / g, m1 = m / g;
    var old_r = a1, r = m1, old_s = 1n, s = 0n;
    while (r !== 0n) {
      var q = old_r / r;
      var tmp = old_r - q * r; old_r = r; r = tmp;
      tmp = old_s - q * s; old_s = s; s = tmp;
    }
    var inv = ((old_s % m1) + m1) % m1;
    return (b1 * inv) % m1;
  }

  function solveKeypad(lock) {
    var seen = lock.seen;
    var n = seen.length;
    if (n < 3) {
      var last0 = seen.length ? seen[seen.length - 1] : 0;
      return [last0, last0, last0];
    }
    var LIMIT = 1n << 40n; /* m < 2^40 per spec */
    var maxSeen = 0;
    for (var i = 0; i < n; i++) if (seen[i] > maxSeen) maxSeen = seen[i];
    var seenB = new Array(n);
    for (var si = 0; si < n; si++) seenB[si] = BigInt(seen[si]);
    var maxB = BigInt(maxSeen);

    var rows = [];
    for (var i = 0; i + 2 < n; i++) rows.push([seenB[i + 1], seenB[i], 1n]);
    var g = 0n;
    function det3(M) {
      return M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1])
           - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0])
           + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
    }
    for (var a = 0; a < rows.length; a++)
      for (var b = a + 1; b < rows.length; b++)
        for (var c = b + 1; c < rows.length; c++) {
          var d = det3([rows[a], rows[b], rows[c]]);
          if (d < 0n) d = -d;
          g = gcdBig(g, d);
        }

    var candidates;
    if (g === 0n) {
      candidates = [BigInt(maxSeen + 2)];
    } else if (maxB * 2n >= g) {
      /* m always divides g. If g were a proper multiple k*m (k >= 2) then
       * m = g/k <= g/2, and since every seen code is < m all of them would be
       * < g/2 -- contradicting maxSeen >= g/2. So here g == m exactly; use it
       * without enumerating divisors. */
      candidates = [g];
    } else {
      /* maxSeen < g/2: g may be an inflated k*m whose recurrence still fits the
       * seen codes but whose predictions run past m. The true m is the smallest
       * divisor of g above maxSeen admitting a fully consistent (a, c), so sweep
       * the divisors ascending and let the verification loop pick the first fit.
       * With ten codes maxSeen sits near m, so proper divisors of m (<= m/2)
       * fall at or below maxSeen and are filtered out, leaving m as the minimum. */
      var divs = divisorsOf(g).filter(function (d) { return d > maxB && d < LIMIT; });
      divs.sort(function (x, y) { return x < y ? -1 : x > y ? 1 : 0; });
      candidates = divs;
    }

    for (var ci = 0; ci < candidates.length; ci++) {
      var M = candidates[ci];
      /* a * (x[p+1] - x[p]) === (x[p+2] - x[p+1]) (mod M) for every pair p.
       * When gcd(e0, M) > 1 the pair has several lifts a0 + j*(M/g);
       * enumerate them instead of trusting the single base solution. */
      var seenSet = new Set();
      var aCands = [];
      function pushA(av) {
        av = ((av % M) + M) % M;
        if (!seenSet.has(av)) { seenSet.add(av); aCands.push(av); }
      }
      var liftLists = [];
      for (var p = 0; p + 2 < n; p++) {
        var e0 = (seenB[p + 1] - seenB[p]) % M;
        if (e0 < 0n) e0 += M;
        var e1 = (seenB[p + 2] - seenB[p + 1]) % M;
        if (e1 < 0n) e1 += M;
        if (e0 === 0n) continue; /* pair constrains a not at all */
        var g2 = gcdBig(e0, M);
        if (e1 % g2 !== 0n) continue; /* no solution for this pair */
        var a0 = linearCongruence(e0, e1, M);
        if (a0 === null) continue;
        pushA(a0);
        if (g2 > 1n) {
          var step = M / g2;
          var cnt = g2 <= 256n ? Number(g2) : 256;
          var lst = [];
          for (var j = 0; j < cnt; j++) lst.push((a0 + BigInt(j) * step) % M);
          liftLists.push(lst);
        }
      }
      for (var li = 0; li < liftLists.length && aCands.length < 4096; li++)
        for (var lj = 0; lj < liftLists[li].length && aCands.length < 4096; lj++)
          pushA(liftLists[li][lj]);
      for (var ai = 0; ai < aCands.length; ai++) {
        var a = aCands[ai];
        var c = ((seenB[1] - a * seenB[0]) % M + M) % M;
        var ok = true;
        for (var t = 0; t + 1 < n; t++) {
          if ((a * seenB[t] + c) % M !== seenB[t + 1]) { ok = false; break; }
        }
        if (!ok) continue;
        var out = [];
        var cur = seenB[n - 1];
        for (var k = 0; k < 3; k++) {
          cur = (a * cur + c) % M;
          out.push(Number(cur));
        }
        return out;
      }
    }
    var last = seen[n - 1];
    return [last, last, last];
  }

  /* ================================================================
   * LOCK 2 — CIPHER. Vigenere, key length 4..12, only A-Z shifted and
   * consuming key letters. Best shift per column by chi-square against
   * English letter frequencies; pick the smallest length whose score
   * is near the best (multiples of the true length score alike).
   * ================================================================ */

  var ENG_FREQ = [
    8.167, 1.492, 2.782, 4.253, 12.702, 2.228, 2.015, 6.094, 6.966, 0.153,
    0.772, 4.025, 2.406, 6.749, 7.507, 1.929, 0.095, 5.987, 6.327, 9.056,
    2.758, 0.978, 2.360, 0.150, 1.974, 0.074
  ];
  var FREQ26 = (function () {
    var tot = 0;
    for (var i = 0; i < 26; i++) tot += ENG_FREQ[i];
    var out = [];
    for (var i = 0; i < 26; i++) out.push(ENG_FREQ[i] / tot);
    return out;
  })();

  /* Common-word dictionary. The cipher keeps spaces/punctuation, so word
     boundaries are visible; scoring a decryption by how much of it is made
     of real words beats chi-square on the short columns a Vigenere hides. */
  var CIPHER_DICT = (
    "THE AND A I YOU HE SHE WE THEY IT ME HIM HER US THEM MY YOUR HIS ITS OUR " +
    "THEIR THIS THAT THESE THOSE THERE HERE AM IS ARE WAS WERE BE BEEN BEING " +
    "HAVE HAS HAD DO DOES DID DONE WILL WOULD SHALL SHOULD CAN COULD MAY MIGHT " +
    "MUST OF IN TO FOR WITH WITHOUT ON UP DOWN OFF OVER UNDER AGAIN AS BY AT " +
    "FROM INTO THROUGH DURING BEFORE AFTER ABOVE BELOW BETWEEN AMONG BUT OR " +
    "NOR NOT SO VERY JUST NOW THEN ALSO THAN WHEN WHERE WHY HOW QUITE RATHER " +
    "STILL YET ALWAYS NEVER OFTEN ALL ANY BOTH EACH FEW MORE MOST OTHER SOME " +
    "SUCH NO YES EVER EVERY MANY MUCH LESS LEAST OWN SAME ONE TWO THREE FOUR " +
    "FIVE SIX SEVEN EIGHT NINE TEN FIRST SECOND THIRD LAST NEXT GOOD BAD NEW " +
    "OLD BIG SMALL LONG SHORT HIGH LOW EARLY LATE RIGHT WRONG TRUE FALSE FULL " +
    "EMPTY OPEN CLOSED WHITE BLACK NIGHT DAY MORNING EVENING TIME WATER FIRE " +
    "EARTH WIND GOLD SILVER IRON STEEL KEY DOOR WALL FLOOR ROOM HOUSE HOME " +
    "CITY TOWN STREET ROAD PATH WAY GATE WINDOW LIGHT DARK SHADOW HAND FOOT " +
    "HEAD EYE EAR NOSE MOUTH FACE HEART BLOOD BONE ARM LEG FINGER THUMB KING " +
    "QUEEN LORD LADY MAN WOMAN CHILD BOY GIRL PERSON PEOPLE GUARD SOLDIER " +
    "THIEF CROOK POLICE PRISON CELL CHAIN CAGE LOCK BOLT LADDER ROPE KNIFE " +
    "SWORD SHIELD ARMOR HELMET CLOAK COAT SHIRT HAT CAP RING CROWN THRONE " +
    "TREASURE GEM JEWEL DIAMOND RUBY EMERALD SAPPHIRE COIN MONEY RICH POOR " +
    "MEET BRING WEAR ESCAPE ENTER SLEEP WAIT RUN HIDE SEEK FIND GIVE GET GO " +
    "COME SEE HEAR KNOW THINK SAY TELL ASK ANSWER BREAK CUT CLIMB FALL STAND " +
    "SIT LIE KEEP HOLD LET MAKE PASS CROSS REACH LEAVE RETURN FOLLOW WATCH " +
    "TILL UNTIL WHILE EITHER NEITHER QUICKLY SLOWLY SOON VIA DUCT MAT CLOCK " +
    "NOON MIDNIGHT DAWN SLEEPS PATROL WATCHMEN BANK PLEASE BROTHER SISTER " +
    "FATHER MOTHER RED COAT ROPE MAT UNDER"
  ).split(" ");
  var CIPHER_WORDS = null;
  function cipherWords() {
    if (!CIPHER_WORDS) {
      var seen = Object.create(null), out = [];
      for (var i = 0; i < CIPHER_DICT.length; i++) {
        var w = CIPHER_DICT[i];
        if (w && !seen[w]) { seen[w] = 1; out.push(w); }
      }
      CIPHER_WORDS = out;
    }
    return CIPHER_WORDS;
  }
  var CIPHER_SET = null;
  function cipherDictSet() {
    if (!CIPHER_SET) {
      CIPHER_SET = Object.create(null);
      var ws = cipherWords();
      for (var i = 0; i < ws.length; i++) CIPHER_SET[ws[i]] = 1;
    }
    return CIPHER_SET;
  }
  var DICT_BY_LEN = null;
  function dictByLen() {
    if (!DICT_BY_LEN) {
      DICT_BY_LEN = {};
      var ws = cipherWords();
      for (var i = 0; i < ws.length; i++) {
        var w = ws[i];
        (DICT_BY_LEN[w.length] || (DICT_BY_LEN[w.length] = [])).push(w);
      }
    }
    return DICT_BY_LEN;
  }
  function wordCoverage(str) {
    var set = cipherDictSet();
    var cov = 0;
    var tok = str.split(/[^A-Z]+/);
    for (var i = 0; i < tok.length; i++) {
      var w = tok[i];
      if (w.length > 0 && set[w] !== undefined) cov += w.length;
    }
    return cov;
  }

  function solveCipher(lock) {
    var text = lock.text;
    var idx = [], letters = [];
    for (var i = 0; i < text.length; i++) {
      var ch = text.charCodeAt(i);
      if (ch >= 65 && ch <= 90) { idx.push(i); letters.push(ch - 65); }
    }
    var L0 = letters.length;
    if (L0 === 0) return text;
    var maxL = Math.min(12, L0);
    if (maxL < 1) maxL = 1;

    /* word spans in the letter stream — spaces survive encryption, so the
       word boundaries of the plaintext are visible to the solver */
    var spans = [];
    {
      var start = 0;
      for (var t = 1; t <= L0; t++) {
        if (t === L0 || idx[t] !== idx[t - 1] + 1) {
          spans.push({ s: start, m: t - start });
          start = t;
        }
      }
    }

    /* deterministic PRNG (FNV-1a seed + xorshift32) so the local-search
       restarts below are reproducible run-to-run */
    var _h = 2166136261;
    for (var _i = 0; _i < L0; _i++) { _h ^= letters[_i]; _h = Math.imul(_h, 16777619) >>> 0; }
    var _xs = _h || 88172645;
    function rand32() {
      _xs ^= _xs << 13; _xs ^= _xs >>> 17; _xs ^= _xs << 5;
      return _xs >>> 0;
    }

    function decryptWith(key, L) {
      var out = text.split("");
      for (var t = 0; t < L0; t++) {
        var sh = key[t % L];
        out[idx[t]] = String.fromCharCode((letters[t] - sh + 26) % 26 + 65);
      }
      return out.join("");
    }
    /* chi-square of a decryption's column frequencies vs English (lower =
       more English-like); a smooth tie-break / plateau escape */
    function chiScoreOf(key, L) {
      var cols = [];
      for (var j = 0; j < L; j++) cols.push(new Array(26).fill(0));
      for (var t = 0; t < L0; t++) cols[t % L][(letters[t] - key[t % L] + 26) % 26]++;
      var score = 0;
      for (var j2 = 0; j2 < L; j2++) {
        var cnt = cols[j2], total = 0;
        for (var q = 0; q < 26; q++) total += cnt[q];
        if (total === 0) continue;
        var v = 0;
        for (var q2 = 0; q2 < 26; q2++) {
          var e = FREQ26[q2] * total;
          var dd = cnt[q2] - e;
          v += (dd * dd) / e;
        }
        score += v / total;
      }
      return score / L;
    }
    /* per-column best shift by chi-square (the classic starting point) */
    function chiKeyFor(L) {
      var cols = [];
      for (var j = 0; j < L; j++) cols.push(new Array(26).fill(0));
      for (var t = 0; t < L0; t++) cols[t % L][letters[t]]++;
      var key = [];
      for (var j2 = 0; j2 < L; j2++) {
        var cnt = cols[j2], total = 0;
        for (var q = 0; q < 26; q++) total += cnt[q];
        if (total === 0) { key.push(0); continue; }
        var bestS = 0, bestV = Infinity;
        for (var s = 0; s < 26; s++) {
          var v = 0;
          for (var q2 = 0; q2 < 26; q2++) {
            var e = FREQ26[q2] * total;
            var o = cnt[(q2 + s) % 26];
            var dd = o - e;
            v += (dd * dd) / e;
          }
          v /= total;
          if (v < bestV) { bestV = v; bestS = s; }
        }
        key.push(bestS);
      }
      return key;
    }

    var best = null;
    function betterCov(a, b) {
      if (a.cov !== b.cov) return a.cov > b.cov;
      if (a.chi !== b.chi) return a.chi < b.chi;
      return a.L < b.L;
    }
    function consider(key, L) {
      var str = decryptWith(key, L);
      var cand = { cov: wordCoverage(str), chi: chiScoreOf(key, L), L: L, str: str, key: key.slice() };
      if (!best || betterCov(cand, best)) best = cand;
    }
    function perfect() { return best !== null && best.cov >= L0; }

    /* coordinate ascent: raise word coverage, chi-square breaks ties */
    function ascent(key, L, passes) {
      var curCov = wordCoverage(decryptWith(key, L));
      var curChi = chiScoreOf(key, L);
      for (var pass = 0; pass < passes; pass++) {
        var improved = false;
        for (var j = 0; j < L; j++) {
          var orig = key[j];
          var bS = orig, bCov = curCov, bChi = curChi;
          for (var s = 0; s < 26; s++) {
            if (s === orig) continue;
            key[j] = s;
            var cov = wordCoverage(decryptWith(key, L));
            var chi = chiScoreOf(key, L);
            if (cov > bCov || (cov === bCov && chi < bChi)) { bCov = cov; bChi = chi; bS = s; }
          }
          key[j] = bS;
          if (bS !== orig) improved = true;
          curCov = bCov; curChi = bChi;
        }
        consider(key, L);
        if (perfect()) return;
        if (!improved) break;
      }
    }

    /* dictionary-vote seed: every word paired with every same-length
       dictionary word votes on the key residues it spans (longer words,
       stronger votes). The true key collects votes from every correctly
       guessed word; noise averages out. */
    function voteKey(L) {
      var db = dictByLen();
      var votes = [];
      for (var j = 0; j < L; j++) votes.push(new Array(26).fill(0));
      for (var wi = 0; wi < spans.length; wi++) {
        var sp = spans[wi];
        var cands = db[sp.m];
        if (!cands) continue;
        var weight = sp.m;
        for (var di = 0; di < cands.length; di++) {
          var W = cands[di];
          for (var i = 0; i < sp.m; i++) {
            var pos = (sp.s + i) % L;
            var val = (letters[sp.s + i] - (W.charCodeAt(i) - 65) + 26) % 26;
            votes[pos][val] += weight;
          }
        }
      }
      var key = [];
      for (var j = 0; j < L; j++) {
        var bV = -1, bS = 0;
        for (var s = 0; s < 26; s++) if (votes[j][s] > bV) { bV = votes[j][s]; bS = s; }
        key.push(bS);
      }
      return key;
    }

    /* longest-word seeds: hypothesize a long word equals a dictionary word,
       fixing that many key residues; the rest fall back to chi-square */
    function seedKeys(L, chi) {
      var db = dictByLen();
      var ordered = spans.slice().sort(function (a, b) { return b.m - a.m; });
      var seeds = [], cap = 6;
      for (var wi = 0; wi < ordered.length && seeds.length < cap; wi++) {
        var sp = ordered[wi];
        if (sp.m < 3) break;
        var cands = db[sp.m] || [];
        var use = Math.min(sp.m, L);
        for (var di = 0; di < cands.length && seeds.length < cap; di++) {
          var W = cands[di];
          var key = chi.slice();
          for (var i = 0; i < use; i++) {
            key[(sp.s + i) % L] = (letters[sp.s + i] - (W.charCodeAt(i) - 65) + 26) % 26;
          }
          seeds.push(key);
        }
      }
      return seeds;
    }

    for (var L = 1; L <= maxL; L++) {
      var chi = chiKeyFor(L);
      consider(chi, L);
      if (perfect()) break;
      ascent(chi.slice(), L, 3);
      if (perfect()) break;
      var kv = voteKey(L);
      consider(kv, L);
      if (perfect()) break;
      ascent(kv.slice(), L, 3);
      if (perfect()) break;
      var seeds = seedKeys(L, chi);
      for (var si = 0; si < seeds.length; si++) {
        consider(seeds[si], L);
        if (perfect()) break;
        ascent(seeds[si].slice(), L, 2);
        if (perfect()) break;
      }
    }

    /* --- iterated local search -------------------------------------
       Coordinate ascent changes one column at a time, so it stalls when two
       columns are jointly wrong (either one alone still breaks the same
       words). If full coverage was not reached, kick the best key and
       re-climb; a deterministic PRNG keeps this reproducible. */
    if (best && best.cov < L0) {
      var ILS_END = Date.now() + 2800;
      var stall = 0;
      /* Time-bounded, not stall-bounded: the old `stall < 130` cap quit at
         ~0.8s and missed ~7% of solvable hard keys (keyLen 9-10). Running to
         the 2.8s wall-clock cap lifts those to ~86-100% while staying <10s. */
      while (Date.now() < ILS_END && !perfect()) {
        var Lk = best.L;
        var k = best.key.slice();
        var maxKick = Math.max(3, (Lk / 3) | 0);
        var kicks = 1 + (rand32() % maxKick);
        if (stall > 30) kicks = Math.min(Lk, kicks + 2 + (rand32() % 3)); /* widen when stuck */
        for (var ki = 0; ki < kicks; ki++) k[rand32() % Lk] = rand32() % 26;
        var before = best.cov;
        ascent(k, Lk, 3);
        if (best.cov > before) stall = 0; else stall++;
      }
    }
    return best ? best.str : text;
  }

/* ================================================================
   * LOCK 3 — DIALS. n x n board mod 5; a press adds 1 to the dial and
   * its 4 neighbours. Solve the linear system over GF(5).
   * ================================================================ */

  function dialResidual(n, grid, p) {
    var bad = 0;
    for (var r = 0; r < n; r++)
      for (var c = 0; c < n; c++) {
        var s = grid[r][c] + p[r][c];
        if (r > 0) s += p[r - 1][c];
        if (r < n - 1) s += p[r + 1][c];
        if (c > 0) s += p[r][c - 1];
        if (c < n - 1) s += p[r][c + 1];
        if (((s % 5) + 5) % 5 !== 0) bad++;
      }
    return bad;
  }

  function solveDials(lock) {
    var n = lock.n, grid = lock.grid;
    var N = n * n;
    var A = [];
    for (var r = 0; r < n; r++)
      for (var c = 0; c < n; c++) {
        var row = new Array(N + 1).fill(0);
        var idx = r * n + c;
        row[idx] = 1;
        if (r > 0) row[idx - n] = 1;
        if (r < n - 1) row[idx + n] = 1;
        if (c > 0) row[idx - 1] = 1;
        if (c < n - 1) row[idx + 1] = 1;
        row[N] = ((-grid[r][c]) % 5 + 5) % 5;
        A.push(row);
      }
    var where = new Array(N).fill(-1);
    var rowi = 0;
    for (var col = 0; col < N && rowi < N; col++) {
      var piv = -1;
      for (var r = rowi; r < N; r++) if (A[r][col] !== 0) { piv = r; break; }
      if (piv < 0) continue;
      var tmp = A[rowi]; A[rowi] = A[piv]; A[piv] = tmp;
      var inv = 1;
      for (var v = 1; v < 5; v++) if ((A[rowi][col] * v) % 5 === 1) { inv = v; break; }
      for (var cc = col; cc <= N; cc++) A[rowi][cc] = (A[rowi][cc] * inv) % 5;
      for (var r2 = 0; r2 < N; r2++) {
        if (r2 !== rowi && A[r2][col] !== 0) {
          var f = A[r2][col];
          for (var cc2 = col; cc2 <= N; cc2++)
            A[r2][cc2] = ((A[r2][cc2] - f * A[rowi][cc2]) % 5 + 5) % 5;
        }
      }
      where[col] = rowi;
      rowi++;
    }
    var pFlat = new Array(N).fill(0);
    for (var col2 = 0; col2 < N; col2++) if (where[col2] >= 0) pFlat[col2] = A[where[col2]][N];
    var p2 = [];
    for (var r = 0; r < n; r++) p2.push(pFlat.slice(r * n, r * n + n));
    if (dialResidual(n, grid, p2) === 0) return p2;

    /* fallback: hill-climb (inconsistent system should not occur) */
    var bestP = p2.map(function (row) { return row.slice(); });
    var bestRes = dialResidual(n, grid, bestP);
    for (var iter = 0; iter < 50000 && bestRes > 0; iter++) {
      var i = iter % N, rr = (i / n) | 0, cc3 = i % n;
      var old = bestP[rr][cc3];
      for (var d = 1; d < 5; d++) {
        bestP[rr][cc3] = (old + d) % 5;
        var rv = dialResidual(n, grid, bestP);
        if (rv < bestRes) { bestRes = rv; old = bestP[rr][cc3]; }
      }
      bestP[rr][cc3] = old;
    }
    return bestP;
  }

  /* ================================================================
   * LOCK 4 — PICTURE. Nonogram. Return strings of # and ..
   * Propagate (all completions of each line -> certain cells), then
   * DFS on the tightest line.
   * ================================================================ */

  function lineCompletions(len, hints, known) {
    /* known: array of -1 unknown, 0 empty, 1 filled. Returns list of
       Uint8Array completions (0 empty / 1 filled). */
    var k = hints.length;
    var minLen = k > 0 ? hints.reduce(function (s, h) { return s + h + 1; }, -1) : 0;
    if (minLen > len) return [];
    var out = [];
    var cur = new Uint8Array(len);
    (function rec(bi, pos) {
      if (bi === k) {
        for (var i = pos; i < len; i++) if (known[i] === 1) return;
        out.push(cur.slice());
        return;
      }
      var h = hints[bi];
      for (var start = pos; start + h <= len; start++) {
        var ok = true;
        for (var i = pos; i < start; i++) if (known[i] === 1) { ok = false; break; }
        if (!ok) continue;
        for (var i = start; i < start + h; i++) if (known[i] === 0) { ok = false; break; }
        if (!ok) continue;
        for (var i = start; i < start + h; i++) cur[i] = 1;
        if (bi + 1 === k) {
          rec(k, start + h);
        } else {
          if (start + h < len && known[start + h] === 1) {
            for (var i2 = start; i2 < start + h; i2++) cur[i2] = 0;
            continue;
          }
          rec(bi + 1, start + h + 1);
        }
        for (var i3 = start; i3 < start + h; i3++) cur[i3] = 0;
      }
    })(0, 0);
    return out;
  }

  function solvePicture(lock) {
    var rows = lock.rows, cols = lock.cols;
    var H = rows.length, W = cols.length;
    var st = new Uint8Array(H * W); /* 0 unknown, 1 filled, 2 empty */

    function get(r, c) { return st[r * W + c]; }
    function set(r, c, v) { st[r * W + c] = v; }
    function knownRow(r) {
      var a = new Array(W);
      for (var c = 0; c < W; c++) { var v = get(r, c); a[c] = v === 1 ? 1 : v === 2 ? 0 : -1; }
      return a;
    }
    function knownCol(c) {
      var a = new Array(H);
      for (var r = 0; r < H; r++) { var v = get(r, c); a[r] = v === 1 ? 1 : v === 2 ? 0 : -1; }
      return a;
    }

    function propagate() {
      var changed = true;
      while (changed) {
        changed = false;
        for (var r = 0; r < H; r++) {
          var comps = lineCompletions(W, rows[r], knownRow(r));
          if (comps.length === 0) return false;
          for (var c = 0; c < W; c++) {
            if (get(r, c) !== 0) continue;
            var allF = true, allE = true;
            for (var q = 0; q < comps.length; q++) {
              if (comps[q][c]) allE = false; else allF = false;
              if (!allF && !allE) break;
            }
            if (allF) { set(r, c, 1); changed = true; }
            else if (allE) { set(r, c, 2); changed = true; }
          }
        }
        for (var c2 = 0; c2 < W; c2++) {
          var comps2 = lineCompletions(H, cols[c2], knownCol(c2));
          if (comps2.length === 0) return false;
          for (var r2 = 0; r2 < H; r2++) {
            if (get(r2, c2) !== 0) continue;
            var allF = true, allE = true;
            for (var q = 0; q < comps2.length; q++) {
              if (comps2[q][r2]) allE = false; else allF = false;
              if (!allF && !allE) break;
            }
            if (allF) { set(r2, c2, 1); changed = true; }
            else if (allE) { set(r2, c2, 2); changed = true; }
          }
        }
      }
      return true;
    }

    function isSolved() {
      for (var i = 0; i < H * W; i++) if (st[i] === 0) return false;
      return true;
    }

    function checkHints() {
      for (var r = 0; r < H; r++) {
        var runs = [], run = 0;
        for (var c = 0; c < W; c++) {
          if (get(r, c) === 1) run++;
          else { if (run) runs.push(run); run = 0; }
        }
        if (run) runs.push(run);
        if (String(runs) !== String(rows[r])) return false;
      }
      for (var c = 0; c < W; c++) {
        var runs2 = [], run2 = 0;
        for (var r = 0; r < H; r++) {
          if (get(r, c) === 1) run2++;
          else { if (run2) runs2.push(run2); run2 = 0; }
        }
        if (run2) runs2.push(run2);
        if (String(runs2) !== String(cols[c])) return false;
      }
      return true;
    }

    var DEADLINE = Date.now() + 8500;

    function dfs() {
      if (Date.now() > DEADLINE) return false;
      if (!propagate()) return false;
      if (isSolved()) return checkHints();
      /* pick the UNDECIDED line (still has unknown cells) with fewest
         completions. A decided line (1 completion) is a no-op guess that
         would recurse forever, so skip lines with no unknown cells. */
      var bestType = -1, bestIdx = -1, bestCount = Infinity;
      for (var r = 0; r < H; r++) {
        var hasU = false;
        for (var c = 0; c < W; c++) if (get(r, c) === 0) { hasU = true; break; }
        if (!hasU) continue;
        var cnt = lineCompletions(W, rows[r], knownRow(r)).length;
        if (cnt < bestCount) { bestCount = cnt; bestType = 0; bestIdx = r; }
      }
      for (var c = 0; c < W; c++) {
        var hasU2 = false;
        for (var r2 = 0; r2 < H; r2++) if (get(r2, c) === 0) { hasU2 = true; break; }
        if (!hasU2) continue;
        var cnt2 = lineCompletions(H, cols[c], knownCol(c)).length;
        if (cnt2 < bestCount) { bestCount = cnt2; bestType = 1; bestIdx = c; }
      }
      if (bestIdx < 0 || bestCount === 0) return false;
      var comps, len;
      if (bestType === 0) {
        comps = lineCompletions(W, rows[bestIdx], knownRow(bestIdx));
        len = W;
      } else {
        comps = lineCompletions(H, cols[bestIdx], knownCol(bestIdx));
        len = H;
      }
      for (var q = 0; q < comps.length; q++) {
        var backup = st.slice();
        for (var i = 0; i < len; i++) {
          var v = comps[q][i] ? 1 : 2;
          if (bestType === 0) set(bestIdx, i, v); else set(i, bestIdx, v);
        }
        if (dfs()) return true;
        st.set(backup);
      }
      return false;
    }

    var ok = dfs();
    var out = [];
    for (var r = 0; r < H; r++) {
      var s = "";
      for (var c = 0; c < W; c++) s += get(r, c) === 1 ? "#" : ".";
      out.push(s);
    }
    return ok ? out : out;
  }

  /* ================================================================
   * LOCK 5 — LASERS. Beam enters at the left edge of row 0 heading
   * right. Place <= k mirrors (/ or \) on empty squares so the beam
   * passes through every crystal.
   *   "\": E->S, S->E, W->N, N->W      "/": E->N, N->E, W->S, S->W
   * ================================================================ */

  var DR = [0, 1, 0, -1], DC = [1, 0, -1, 0]; /* E S W N */
  var MIRROR_BACK = [1, 0, 3, 2];  /* "\" incoming dir -> outgoing */
  var MIRROR_SLASH = [3, 2, 1, 0]; /* "/" */

  function solveLasers(lock) {
    var grid = lock.grid;
    var H = grid.length, W = grid[0].length;
    var crystals = [], maskOf = new Map();
    for (var r = 0; r < H; r++)
      for (var c = 0; c < W; c++)
        if (grid[r][c] === "*") { maskOf.set(r * W + c, crystals.length); crystals.push(r * W + c); }
    var K = lock.mirrors;
    var nCr = crystals.length;
    if (nCr === 0) return [];
    var stamp = new Int32Array(nCr);
    var curStamp = 0;

    function simulate(mirrors) {
      var r = 0, c = -1, d = 0, count = 0;
      var path = [];
      var seenStates = new Set();
      seenStates.add(-1);
      curStamp++;
      for (;;) {
        c += DC[d]; r += DR[d];
        if (r < 0 || r >= H || c < 0 || c >= W) return { count: count, loop: false, exit: true, path: path };
        var key = (r * W + c) * 4 + d;
        if (seenStates.has(key)) return { count: count, loop: true, exit: false, path: path };
        seenStates.add(key);
        var ch = grid[r][c];
        path.push([r, c]);
        if (ch === "*") {
          var cid = maskOf.get(r * W + c);
          if (stamp[cid] !== curStamp) { stamp[cid] = curStamp; count++; }
        } else if (ch === "#") return { count: count, loop: false, exit: false, path: path };
        var mi = mirrors.get(r * W + c);
        if (mi !== undefined) d = mi === "/" ? MIRROR_SLASH[d] : MIRROR_BACK[d];
      }
    }

    var best = null;
    var nodes = 0;
    var NODE_LIMIT = 600000;
    var DEADLINE = Date.now() + 8000;

    function scoreCand(pos) {
      var r = pos[0], c = pos[1], s = 0;
      for (var d = 0; d < 4; d++) {
        var rr = r, cc = c, hits = 0;
        for (var s2 = 0; s2 < 40; s2++) {
          rr += DR[d]; cc += DC[d];
          if (rr < 0 || rr >= H || cc < 0 || cc >= W) break;
          var g = grid[rr][cc];
          if (g === "#") break;
          if (g === "*" && stamp[maskOf.get(rr * W + cc)] !== curStamp) hits++;
        }
        s += hits;
      }
      return s;
    }

    function dfs(mirrors, used) {
      if (best) return true;
      if (++nodes > NODE_LIMIT || Date.now() > DEADLINE) return false;
      var sim = simulate(mirrors);
      if (sim.count === nCr) {
        best = [];
        mirrors.forEach(function (ch, cell) {
          best.push([Math.floor(cell / W), cell % W, ch]);
        });
        return true;
      }
      if (used >= K) return false;
      var cands = [];
      for (var i = 0; i < sim.path.length; i++) {
        var pr = sim.path[i][0], pc = sim.path[i][1];
        var cell = pr * W + pc;
        if (!mirrors.has(cell) && grid[pr][pc] === ".") cands.push(sim.path[i]);
      }
      cands.sort(function (A, B) { return scoreCand(B) - scoreCand(A); });
      for (var i2 = 0; i2 < cands.length; i2++) {
        var pos = cands[i2];
        var cell2 = pos[0] * W + pos[1];
        for (var mi = 0; mi < 2; mi++) {
          var ch = mi === 0 ? "/" : "\\";
          mirrors.set(cell2, ch);
          var found = dfs(mirrors, used + 1);
          mirrors.delete(cell2);
          if (found) return true;
        }
      }
      return false;
    }

    dfs(new Map(), 0);
    return best || [];
  }

  /* ================================================================
   * LOCK 6 — GUARDS. Shortest S -> E string of U D L R W.
   * Tick t: guard g stands on path[t mod len], faces path[(t+1) mod
   * len] (stands still -> sees only its own square). Vision: own
   * square + up to 4 ahead until a wall. After every tick the player
   * must not stand on a seen square; no swapping with guards.
   * BFS over (cell, tick mod L), L = lcm of path lengths.
   * ================================================================ */

  function solveGuards(lock) {
    var grid = lock.grid;
    var H = grid.length, W = grid[0].length;
    var guards = lock.guards || [];
    var start = -1, exit = -1;
    var wall = new Uint8Array(H * W);
    for (var r = 0; r < H; r++)
      for (var c = 0; c < W; c++) {
        var ch = grid[r][c], cell = r * W + c;
        if (ch === "#") wall[cell] = 1;
        else if (ch === "S") start = cell;
        else if (ch === "E") exit = cell;
      }
    if (start < 0 || exit < 0) return "";
    if (guards.length === 0) {
      /* plain BFS */
      var prevM = new Map();
      prevM.set(start, null);
      var q = [start];
      var MV = [[-1, 0, "U"], [1, 0, "D"], [0, -1, "L"], [0, 1, "R"]];
      var foundCell = -1;
      for (var qi = 0; qi < q.length; qi++) {
        var cs = q[qi];
        if (cs === exit) { foundCell = cs; break; }
        var cr = (cs / W) | 0, cc = cs % W;
        for (var m = 0; m < 4; m++) {
          var nr = cr + MV[m][0], nc = cc + MV[m][1];
          if (nr < 0 || nr >= H || nc < 0 || nc >= W) continue;
          var ncell = nr * W + nc;
          if (wall[ncell] || prevM.has(ncell)) continue;
          prevM.set(ncell, [cs, MV[m][2]]);
          q.push(ncell);
        }
      }
      if (foundCell < 0) return "";
      var steps = [], st = foundCell;
      while (prevM.get(st)) { steps.push(prevM.get(st)[1]); st = prevM.get(st)[0]; }
      return steps.reverse().join("");
    }

    var gpaths = guards.map(function (g) { return g.path; });
    var LCM = 1;
    for (var g = 0; g < gpaths.length; g++) {
      var ln = gpaths[g].length;
      LCM = LCM / gcd(LCM, ln) * ln;
    }
    var WRAP = LCM <= 4096;
    var T = WRAP ? LCM : 8192; /* absolute ticks if we cannot wrap */

    var HW = H * W;
    var seenAt = new Uint8Array(HW * T);
    var guardAt = new Uint8Array(HW * T);
    for (var t = 0; t < T; t++) {
      for (var g2 = 0; g2 < gpaths.length; g2++) {
        var p = gpaths[g2][t % gpaths[g2].length];
        var q2 = gpaths[g2][(t + 1) % gpaths[g2].length];
        var pcell = p[0] * W + p[1];
        guardAt[pcell * T + t] = 1;
        seenAt[pcell * T + t] = 1;
        if (q2[0] === p[0] && q2[1] === p[1]) continue;
        var dr = q2[0] - p[0], dc = q2[1] - p[1];
        for (var s = 1; s <= 4; s++) {
          var rr = p[0] + dr * s, cc2 = p[1] + dc * s;
          if (rr < 0 || rr >= H || cc2 < 0 || cc2 >= W) break;
          if (wall[rr * W + cc2]) break;
          seenAt[(rr * W + cc2) * T + t] = 1;
        }
      }
    }

    var MV = [[-1, 0, "U"], [1, 0, "D"], [0, -1, "L"], [0, 1, "R"], [0, 0, "W"]];
    var NS = HW * T;
    var prevState = new Int32Array(NS).fill(-1);
    var prevMove = new Uint8Array(NS).fill(255);
    var visited = new Uint8Array(NS);
    var startState = start * T + 0;
    var queue = new Int32Array(NS);
    var qh = 0, qt = 0;
    queue[qt++] = startState;
    visited[startState] = 1;
    var goalState = -1;

    while (qh < qt) {
      var st2 = queue[qh++];
      var cell2 = (st2 / T) | 0, t2 = st2 % T;
      if (cell2 === exit) { goalState = st2; break; }
      var nt = WRAP ? (t2 + 1) % T : t2 + 1;
      if (!WRAP && nt >= T) continue;
      var cr2 = (cell2 / W) | 0, cc3 = cell2 % W;
      for (var m = 0; m < 5; m++) {
        var nr = cr2 + MV[m][0], nc = cc3 + MV[m][1];
        if (nr < 0 || nr >= H || nc < 0 || nc >= W) continue;
        var ncell = nr * W + nc;
        if (wall[ncell]) continue;
        var nst = ncell * T + nt;
        if (visited[nst]) continue;
        /* guard occupies target square at nt? */
        if (guardAt[ncell * T + nt]) continue;
        /* seen at nt? */
        if (seenAt[ncell * T + nt]) continue;
        /* swap with a guard? */
        var swap = false;
        for (var g3 = 0; g3 < gpaths.length; g3++) {
          var pp = gpaths[g3][t2 % gpaths[g3].length];
          var qq = gpaths[g3][(t2 + 1) % gpaths[g3].length];
          if (pp[0] * W + pp[1] === ncell && qq[0] * W + qq[1] === cell2) { swap = true; break; }
        }
        if (swap) continue;
        visited[nst] = 1;
        prevState[nst] = st2;
        prevMove[nst] = m;
        queue[qt++] = nst;
        if (ncell === exit) { goalState = nst; qh = qt; break; }
      }
    }
    if (goalState < 0) return "";
    var out = [], st3 = goalState;
    while (prevState[st3] >= 0) {
      out.push(MV[prevMove[st3]][2]);
      st3 = prevState[st3];
    }
    return out.reverse().join("");
  }

  /* ================================================================
   * LOCK 7 — CRATES. Sokoban. Push-BFS over (box config, player
   * region), then walk the player between pushes for the move string.
   * Need not be shortest.
   * ================================================================ */

  function solveCrates(lock) {
    var lines = lock.grid;
    var H = lines.length, W = lines[0].length;
    var walls = new Uint8Array(H * W);
    var targets = [], boxes = [], player = -1;
    for (var r = 0; r < H; r++)
      for (var c = 0; c < W; c++) {
        var ch = lines[r][c], cell = r * W + c;
        if (ch === "#") walls[cell] = 1;
        else if (ch === ".") targets.push(cell);
        else if (ch === "$") boxes.push(cell);
        else if (ch === "*") { targets.push(cell); boxes.push(cell); }
        else if (ch === "@") player = cell;
        else if (ch === "+") { targets.push(cell); player = cell; }
      }
    if (boxes.length === 0) return "";
    var targetSet = new Set(targets);
    var DRc = [-1, 1, 0, 0], DCc = [0, 0, -1, 1];
    var MVn = ["U", "D", "L", "R"];

    function boxKey(bs) {
      var a = bs.slice().sort(function (x, y) { return x - y; });
      return a.join(",");
    }

    /* player region flood fill; caller supplies the scratch buffers so that
       nested calls cannot clobber a region still in use (aliasing bug) */
    function playerRegion(p, boxSet, seenOut, qOut) {
      seenOut.fill(0);
      var qh = 0, qt = 0;
      qOut[qt++] = p;
      seenOut[p] = 1;
      var minCell = p;
      while (qh < qt) {
        var cell = qOut[qh++];
        if (cell < minCell) minCell = cell;
        var r = (cell / W) | 0, c = cell % W;
        for (var d = 0; d < 4; d++) {
          var nr = r + DRc[d], nc = c + DCc[d];
          if (nr < 0 || nr >= H || nc < 0 || nc >= W) continue;
          var ncell = nr * W + nc;
          if (walls[ncell] || boxSet.has(ncell) || seenOut[ncell]) continue;
          seenOut[ncell] = 1;
          qOut[qt++] = ncell;
        }
      }
      return minCell;
    }

    function isSolvedBS(bs) {
      for (var i = 0; i < bs.length; i++) if (!targetSet.has(bs[i])) return false;
      return true;
    }

    /* forward push BFS */
    var startSeen = new Uint8Array(H * W), startQ = new Int32Array(H * W);
    var regSeen = new Uint8Array(H * W), regQ = new Int32Array(H * W);
    var nregSeen = new Uint8Array(H * W), nregQ = new Int32Array(H * W);
    var startBS = boxes.slice();
    var startMin = playerRegion(player, new Set(startBS), startSeen, startQ);
    var startKey = boxKey(startBS) + "|" + startMin;
    var prevInfo = new Map();
    prevInfo.set(startKey, null);
    var depthMap = new Map();
    depthMap.set(startKey, 0);
    var queue = [[startBS, startMin]];
    var solvedKey = null;
    var DEADLINE = Date.now() + 7000;
    var STATE_CAP = 400000;
    var head = 0;
    while (head < queue.length) {
      if ((head & 1023) === 0 && Date.now() > DEADLINE) break;
      if (prevInfo.size > STATE_CAP) break;
      var st = queue[head++];
      var bs = st[0], pcanon = st[1];
      var key = boxKey(bs) + "|" + pcanon;
      var depth = depthMap.get(key);
      if (isSolvedBS(bs)) { solvedKey = key; break; }
      playerRegion(pcanon, new Set(bs), regSeen, regQ);
      for (var bi = 0; bi < bs.length; bi++) {
        var bcell = bs[bi];
        var br = (bcell / W) | 0, bc = bcell % W;
        for (var d = 0; d < 4; d++) {
          var pr = br - DRc[d], pc = bc - DCc[d];
          var nr2 = br + DRc[d], nc2 = bc + DCc[d];
          if (pr < 0 || pr >= H || pc < 0 || pc >= W) continue;
          if (nr2 < 0 || nr2 >= H || nc2 < 0 || nc2 >= W) continue;
          var pcell = pr * W + pc, ncell2 = nr2 * W + nc2;
          if (walls[pcell] || walls[ncell2]) continue;
          if (bs.indexOf(ncell2) >= 0) continue;
          if (!regSeen[pcell]) continue;
          var nbs = bs.slice();
          nbs[bi] = ncell2;
          var nregMin = playerRegion(bcell, new Set(nbs), nregSeen, nregQ); /* player ends on box's old cell */
          var nkey = boxKey(nbs) + "|" + nregMin;
          if (prevInfo.has(nkey)) continue;
          prevInfo.set(nkey, { from: key, box: bcell, dir: d });
          depthMap.set(nkey, depth + 1);
          queue.push([nbs, nregMin]);
        }
      }
    }

    if (!solvedKey) return greedyCrates(H, W, walls, boxes, player, targetSet, DRc, DCc, MVn);

    var pushSeq = [];
    var cur = solvedKey;
    while (prevInfo.get(cur)) {
      var info = prevInfo.get(cur);
      pushSeq.push(info);
      cur = info.from;
    }
    pushSeq.reverse();

    var moves = "";
    var p = player;
    var bs = boxes.slice();
    function walkPath(from, to, boxSet) {
      var prev = new Map();
      prev.set(from, null);
      var q = [from];
      var found = false;
      for (var i = 0; i < q.length; i++) {
        var cell = q[i];
        if (cell === to) { found = true; break; }
        var r = (cell / W) | 0, c = cell % W;
        for (var d = 0; d < 4; d++) {
          var nr = r + DRc[d], nc = c + DCc[d];
          if (nr < 0 || nr >= H || nc < 0 || nc >= W) continue;
          var ncell = nr * W + nc;
          if (walls[ncell] || boxSet.has(ncell) || prev.has(ncell)) continue;
          prev.set(ncell, [cell, d]);
          q.push(ncell);
        }
      }
      if (!found) return null;
      var path = [], st2 = to;
      while (prev.get(st2)) {
        var pr2 = prev.get(st2);
        path.push(MVn[pr2[1]]);
        st2 = pr2[0];
      }
      return path.reverse();
    }
    for (var i = 0; i < pushSeq.length; i++) {
      var push = pushSeq[i];
      var br2 = (push.box / W) | 0, bc2 = push.box % W;
      var stand = (br2 - DRc[push.dir]) * W + (bc2 - DCc[push.dir]);
      var boxSet = new Set(bs);
      var path = walkPath(p, stand, boxSet);
      if (path === null) break;
      moves += path.join("");
      moves += MVn[push.dir];
      var bi2 = bs.indexOf(push.box);
      bs[bi2] = (br2 + DRc[push.dir]) * W + (bc2 + DCc[push.dir]);
      p = push.box;
    }
    var finalOk = true;
    for (var i2 = 0; i2 < bs.length; i2++) if (!targetSet.has(bs[i2])) finalOk = false;
    if (!finalOk) return greedyCrates(H, W, walls, boxes, player, targetSet, DRc, DCc, MVn);
    return moves;
  }

  function greedyCrates(H, W, walls, boxes, player, targetSet, DRc, DCc, MVn) {
    function key(bs, p) {
      return bs.slice().sort(function (a, b) { return a - b; }).join(",") + "|" + p;
    }
    var startK = key(boxes, player);
    var prev = new Map();
    prev.set(startK, null);
    var q = [[boxes.slice(), player]];
    var head = 0;
    var DEADLINE = Date.now() + 2000;
    while (head < q.length && head < 300000) {
      if ((head & 255) === 0 && Date.now() > DEADLINE) break;
      var st = q[head++];
      var bs = st[0], p = st[1];
      var solved = true;
      for (var i = 0; i < bs.length; i++) if (!targetSet.has(bs[i])) { solved = false; break; }
      if (solved) {
        var out = [], cur = key(bs, p);
        while (prev.get(cur)) {
          var info = prev.get(cur);
          out.push(info.move);
          cur = info.from;
        }
        return out.reverse().join("");
      }
      var r = (p / W) | 0, c = p % W;
      for (var d = 0; d < 4; d++) {
        var nr = r + DRc[d], nc = c + DCc[d];
        if (nr < 0 || nr >= H || nc < 0 || nc >= W) continue;
        var ncell = nr * W + nc;
        if (walls[ncell]) continue;
        var nbs = bs, np = ncell;
        var bi = bs.indexOf(ncell);
        if (bi >= 0) {
          var br = nr + DRc[d], bnc = nc + DCc[d];
          if (br < 0 || br >= H || bnc < 0 || bnc >= W) continue;
          var bcell = br * W + bnc;
          if (walls[bcell] || bs.indexOf(bcell) >= 0) continue;
          nbs = bs.slice();
          nbs[bi] = bcell;
        }
        var k = key(nbs, np);
        if (prev.has(k)) continue;
        prev.set(k, { from: key(bs, p), move: MVn[d] });
        q.push([nbs, np]);
      }
    }
    return "";
  }

  /* ================================================================
   * LOCK 8 — LOOT. 0/1 knapsack, two constraints, maximize gold.
   * ================================================================ */

  function solveLoot(lock) {
    var W = lock.weight, V = lock.volume;
    var items = lock.items;
    var n = items.length;
    if (n === 0) return [];
    /* zero-size items never constrain the knapsack; take them whenever they
       add gold and keep them out of the DP so reconstruction cannot loop */
    var freePicks = [];
    var real = [];
    for (var z = 0; z < n; z++) {
      var zit = items[z];
      if (zit.w === 0 && zit.v === 0) {
        if (zit.gold > 0) freePicks.push(z);
        continue;
      }
      real.push({ it: zit, idx: z });
    }
    var m = real.length;
    if (m === 0) return freePicks;
    var Vw = V + 1;
    var CAP = 2500000;
    if ((W + 1) * Vw <= CAP) {
      var size = (W + 1) * Vw;
      /* Exact 0/1 knapsack via item layers: layers[k] = best gold per (w,v)
         state using only the first k real items. Reconstructing backward from
         the top layer examines each item at most once, so emitted indices are
         always distinct. The previous fromState/fromItem chain-walk could follow
         a state that the same item re-updated later in its own pass and emit it
         twice (~2% flake on random loot locks). Falls back to the frontier DP
         below when layers would exceed the memory cap. */
      var LAYER_CAP = 16000000;
      if ((m + 1) * size <= LAYER_CAP) {
        var layers = new Array(m + 1);
        layers[0] = new Int32Array(size).fill(-1);
        layers[0][0] = 0;
        for (var i = 0; i < m; i++) {
          var it = real[i].it;
          var cur = layers[i].slice();
          if (it.w <= W && it.v <= V) {
            for (var w = W; w >= it.w; w--) {
              var base = w * Vw;
              for (var v = V; v >= it.v; v--) {
                var prev = layers[i][(w - it.w) * Vw + (v - it.v)];
                if (prev < 0) continue;
                var val = prev + it.gold;
                if (val > cur[base + v]) cur[base + v] = val;
              }
            }
          }
          layers[i + 1] = cur;
        }
        var top = layers[m];
        var bestVal = -1, bestState = 0;
        for (var s = 0; s < size; s++) if (top[s] > bestVal) { bestVal = top[s]; bestState = s; }
        if (bestVal < 0) return [];
        var chosen = [];
        var st = bestState;
        for (var ri = m - 1; ri >= 0; ri--) {
          var rit = real[ri].it;
          if (layers[ri + 1][st] === layers[ri][st]) continue; /* item ri not needed */
          var cw = (st / Vw) | 0, cv = st - cw * Vw;
          var nw = cw - rit.w, nv = cv - rit.v;
          if (nw < 0 || nv < 0) continue;
          var prevSt = nw * Vw + nv;
          if (layers[ri][prevSt] >= 0 && layers[ri][prevSt] + rit.gold === layers[ri + 1][st]) {
            chosen.push(real[ri].idx);
            st = prevSt;
          }
        }
        return freePicks.concat(chosen.reverse());
      }
    }
    /* frontier DP with dominance pruning for big capacities */
    var frontier = [{ w: 0, v: 0, g: 0, picks: [] }];
    for (var i2 = 0; i2 < m; i2++) {
      var it2 = real[i2].it;
      var next = frontier.slice();
      for (var f = 0; f < frontier.length; f++) {
        var s2 = frontier[f];
        if (s2.w + it2.w > W || s2.v + it2.v > V) continue;
        next.push({ w: s2.w + it2.w, v: s2.v + it2.v, g: s2.g + it2.gold, picks: s2.picks.concat([real[i2].idx]) });
      }
      next.sort(function (a, b) { return a.w - b.w || a.v - b.v || b.g - a.g; });
      var pruned = [];
      for (var f2 = 0; f2 < next.length; f2++) {
        var s3 = next[f2];
        var dominated = false;
        for (var q = 0; q < pruned.length; q++) {
          var o = pruned[q];
          if (o.w <= s3.w && o.v <= s3.v && o.g >= s3.g) { dominated = true; break; }
        }
        if (!dominated) pruned.push(s3);
      }
      if (pruned.length > 150000) pruned.length = 150000;
      frontier = pruned;
    }
    var best = frontier[0];
    for (var f3 = 1; f3 < frontier.length; f3++) if (frontier[f3].g > best.g) best = frontier[f3];
    return freePicks.concat(best.picks);
  }

  /* ================================================================
   * DISPATCH
   * ================================================================ */

  function crack(lock) {
    if (!lock || !lock.type) return null;
    switch (lock.type) {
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
  }

  globalThis.crack = crack;
  if (typeof module !== "undefined" && module.exports) module.exports = { crack: crack };
})();
