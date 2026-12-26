/*!
 * crack.js — The Heist cracker.
 *
 * A classic script (not a module). It sets globalThis.crack, a function
 * crack(lock) that takes one lock object and returns its answer.
 * Works in Node and in the browser. No libraries, no network, no files.
 */
(function (global) {
  "use strict";

  /* ======================================================================
   * Generic helpers
   * ==================================================================== */

  function gcd(a, b) {
    while (b) { var t = a % b; a = b; b = t; }
    return a;
  }

  function gcdBig(a, b) {
    if (a < 0n) a = -a;
    if (b < 0n) b = -b;
    while (b) { var t = a % b; a = b; b = t; }
    return a;
  }

  function egcdBig(a, b) {
    var oldR = a, r = b, oldX = 1n, x = 0n;
    while (r !== 0n) {
      var q = oldR / r;
      var tmp = oldR - q * r; oldR = r; r = tmp;
      tmp = oldX - q * x; oldX = x; x = tmp;
    }
    return { g: oldR, x: oldX };
  }

  function modinvBig(a, m) {
    if (m === 1n) return 0n;
    var a2 = ((a % m) + m) % m;
    var e = egcdBig(a2, m);
    if (e.g !== 1n) return null;
    return ((e.x % m) + m) % m;
  }

  function nowMs() {
    return (typeof performance !== "undefined" && performance.now)
      ? performance.now() : Date.now();
  }

  /* ======================================================================
   * 1. KEYPAD — linear congruential generator recovery.
   *
   * seen: ten codes s0..s9 of  next = (a * last + c) mod m,  m < 2^40.
   * With t_i = s_{i+1} - s_i we have t_{i+1} = a * t_i (mod m), so every
   * 2x2 minor  t[i+1]*t[j] - t[i]*t[j+1]  is a multiple of m.  Their gcd H
   * is m (up to a tiny cofactor).  Recover a from t1 = a*t0 (mod m), c from
   * s1 = a*s0 + c (mod m), verify, and roll the machine three more turns.
   * ==================================================================== */

  function solveKeypad(lock) {
    var seen = lock.seen;
    var n = seen.length;
    var NEED = 3;
    var s = [];
    for (var i = 0; i < n; i++) s.push(BigInt(seen[i]));

    var t = [];
    for (var i2 = 0; i2 + 1 < n; i2++) t.push(s[i2 + 1] - s[i2]);
    var m = t.length;

    // All codes equal: the machine is stuck; every later code repeats.
    var allZero = true;
    for (var z = 0; z < m; z++) if (t[z] !== 0n) { allZero = false; break; }
    if (allZero) return [Number(s[n - 1]), Number(s[n - 1]), Number(s[n - 1])];

    // gcd of all minors: every minor is a multiple of the true modulus.
    var H = 0n;
    for (var a1 = 0; a1 + 1 < m; a1++) {
      for (var b1 = a1 + 1; b1 + 1 < m; b1++) {
        H = gcdBig(H, t[a1 + 1] * t[b1] - t[a1] * t[b1 + 1]);
      }
    }

    var maxS = 0n;
    for (var q = 0; q < n; q++) if (s[q] > maxS) maxS = s[q];
    var LIMIT = 1n << 40n;

    // Solve  a * t[i] ≡ t[i+1] (mod mod)  for all i, intersecting the
    // solution classes.  Returns the smallest solution a, or null.
    function findA(mod) {
      var a0 = 0n, M = 1n; // a ≡ a0 (mod M)
      for (var i = 0; i + 1 < m; i++) {
        var ti = t[i], ti1 = t[i + 1];
        if (ti === 0n) {
          if (ti1 !== 0n) return null;
          continue;
        }
        var d = gcdBig(ti, mod);
        if (ti1 % d !== 0n) return null;
        var mm = mod / d;
        var inv = modinvBig(ti / d, mm);
        if (inv === null) return null;
        var aa = ((ti1 / d) % mm) * inv % mm;
        // combine a ≡ a0 (mod M) with a ≡ aa (mod mm)
        var g = gcdBig(M, mm);
        if ((aa - a0) % g !== 0n) return null;
        var lcm = M / g * mm;
        var mg = mm / g;
        var invMg = modinvBig(M / g, mg);
        var k = ((aa - a0) / g % mg) * invMg % mg;
        if (k < 0n) k += mg;
        a0 = ((a0 + M * k) % lcm + lcm) % lcm;
        M = lcm;
      }
      return ((a0 % mod) + mod) % mod;
    }

    function testMod(mod) {
      if (mod <= maxS) return null; // every code is < m
      var a = findA(mod);
      if (a === null) return null;
      var c = ((s[1] - a * s[0]) % mod + mod) % mod;
      for (var i = 0; i + 1 < n; i++) {
        if (((a * s[i] + c) % mod + mod) % mod !== s[i + 1]) return null;
      }
      var out = [];
      var last = s[n - 1];
      for (var k2 = 0; k2 < NEED; k2++) {
        last = (a * last + c) % mod;
        out.push(Number(last));
      }
      return out;
    }

    if (H === 0n) {
      // No nonzero minor at all.  If any difference is zero the machine is
      // stuck from there on, so the next codes repeat the last one.
      var hasZero = false;
      for (var z2 = 0; z2 < m; z2++) if (t[z2] === 0n) { hasZero = true; break; }
      if (hasZero) return [Number(s[n - 1]), Number(s[n - 1]), Number(s[n - 1])];
      // Pure geometric growth, no wrap observed.  Best effort: extend the
      // exact integer ratio and assume the machine keeps not wrapping.
      var p = t[1], qq = t[0];
      var g2 = gcdBig(p < 0n ? -p : p, qq < 0n ? -qq : qq);
      p /= g2; qq /= g2;
      if (qq < 0n) { p = -p; qq = -qq; }
      var out2 = [];
      var last2 = s[n - 1];
      var num = t[m - 1] * p, den = qq;
      for (var k3 = 0; k3 < NEED; k3++) {
        var nd = num / den;
        last2 = last2 + nd;
        out2.push(Number(last2));
        num = num * p;
        den = den * qq;
        var g3 = gcdBig(num < 0n ? -num : num, den < 0n ? -den : den);
        if (g3 > 1n) { num /= g3; den /= g3; }
      }
      return out2;
    }

    // Candidate moduli: H divided by small cofactors first (the cofactor is
    // almost surely tiny); factor H fully if that yields nothing.
    var cands = [];
    for (var kk = 1n; kk <= 4096n; kk++) {
      if (H % kk === 0n) {
        var mm2 = H / kk;
        if (mm2 > maxS && mm2 < LIMIT) cands.push(mm2);
      }
    }
    if (cands.length === 0) {
      var divs = factorAndDivisors(H, 2000000n);
      for (var di = 0; di < divs.length; di++) {
        var dv = divs[di];
        if (dv > maxS && dv < LIMIT) cands.push(dv);
      }
    }
    // Largest modulus first: any smaller consistent modulus is a divisor of
    // a larger consistent one and would only be a degenerate duplicate.
    cands.sort(function (x, y) { return x < y ? 1 : x > y ? -1 : 0; });
    for (var ci = 0; ci < cands.length; ci++) {
      var res = testMod(cands[ci]);
      if (res) return res;
    }
    return testMod(H); // last resort
  }

  // --- factorisation helpers (keypad fallback only) ---

  function powModBig(b, e, m) {
    var r = 1n; b = b % m;
    while (e > 0n) {
      if (e & 1n) r = r * b % m;
      b = b * b % m;
      e >>= 1n;
    }
    return r;
  }

  function millerRabinBig(n) {
    if (n < 2n) return false;
    var small = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n];
    for (var i = 0; i < small.length; i++) {
      if (n === small[i]) return true;
      if (n % small[i] === 0n) return false;
    }
    var d = n - 1n, r = 0n;
    while (d % 2n === 0n) { d /= 2n; r++; }
    for (var wi = 0; wi < small.length; wi++) {
      var a = small[wi];
      var x = powModBig(a, d, n);
      if (x === 1n || x === n - 1n) continue;
      var ok = false;
      for (var j = 0; j < r; j++) {
        if (x === n - 1n) { ok = true; break; }
        x = x * x % n;
      }
      if (!ok) return false;
    }
    return true;
  }

  function pollardBig(n) {
    if (n % 2n === 0n) return 2n;
    for (var attempt = 0; attempt < 8; attempt++) {
      var c = BigInt(attempt * 31 + 17);
      var x = 2n, y = 2n, d = 1n, i = 0;
      while (d === 1n) {
        x = (x * x + c) % n;
        y = (y * y + c) % n;
        y = (y * y + c) % n;
        var diff = x > y ? x - y : y - x;
        d = gcdBig(diff, n);
        if (++i > 300000) break;
      }
      if (d !== 1n && d !== n) return d;
    }
    return null;
  }

  function factorBig(n, out) {
    if (n <= 1n) return;
    var stack = [n];
    while (stack.length) {
      var v = stack.pop();
      if (v === 1n) continue;
      if (millerRabinBig(v)) { out.push(v); continue; }
      var f = null;
      for (var p = 2n; p * p <= v && p < 10000n; p += 1n) {
        if (v % p === 0n) { f = p; break; }
      }
      if (f === null) f = pollardBig(v);
      if (f === null || f === v) { out.push(v); continue; }
      stack.push(f, v / f);
    }
  }

  function factorAndDivisors(n, cap) {
    var fac = [];
    factorBig(n, fac);
    var counts = {};
    for (var i = 0; i < fac.length; i++) counts[fac[i]] = (counts[fac[i]] || 0) + 1;
    var divs = [1n];
    for (var key in counts) {
      var p = BigInt(key), cnt = counts[key];
      var next = [];
      var pk = 1n;
      for (var e = 0; e <= cnt; e++) {
        for (var j = 0; j < divs.length; j++) {
          var d2 = divs[j] * pk;
          if (d2 <= cap) next.push(d2);
        }
        if (e < cnt) pk *= p;
      }
      divs = divs.concat(next);
    }
    divs.sort(function (x, y) { return x < y ? -1 : 1; });
    return divs;
  }

  /* ======================================================================
   * 2. CIPHER — Vigenère with a 4..12 letter key, spaces untouched.
   *
   * The secret key is a word, so common words are tried as keys directly.
   * Otherwise: for every key length, rank each column's shift by English
   * unigram fit, beam-search the columns with bigram coupling, rescore
   * whole decryptions with a word list, then polish the best keys with
   * single-column and column-pair hill climbing.
   * ==================================================================== */

  // English letter frequencies per 10000 (approximate).
  var FREQ = [
    817, 149, 278, 425, 1270, 223, 202, 609, 697, 15,
    77, 403, 241, 675, 751, 193, 10, 599, 633, 906,
    276, 98, 236, 15, 197, 74
  ];
  var LNF = new Float64Array(26);
  for (var fi = 0; fi < 26; fi++) LNF[fi] = Math.log(FREQ[fi] / 10000 + 1e-9);

  // Common English words (lowercase), heist-flavoured words included.
  var WORDS = (
    "the of and to in is that be it as at on with he was for you do this but " +
    "his by from they we say her she or will my one all would there their " +
    "what so up out if about who get which go me when make can like time no " +
    "just him know take people into year your good some could them see other " +
    "than then now look only come its over think also back after use two how " +
    "our work first well way even new want because any these give day most us " +
    "are was were has did does said may might must should shall not man men " +
    "woman women child children life world hand eye place case week month " +
    "days night morning evening fire water air earth light dark sound voice " +
    "word name face head body heart mind soul shadow door window wall floor " +
    "roof stair ladder rope cable wire lock key code safe vault gate fence " +
    "alarm siren gun knife blade mask glove coat shoe boot hat cloak crown " +
    "jewel ruby pearl diamond gold silver money cash coin treasure loot bag " +
    "pack box crate cart truck car train plane boat ship bridge tunnel road " +
    "street city town house home room castle palace tower garden field " +
    "forest river sea ocean sky sun moon star cloud rain wind storm snow ice " +
    "heat cold warm cool dry wet full empty true false right left wrong " +
    "quick slow loud quiet bright heavy strong weak danger risk plan map " +
    "blueprint note letter message signal whistle knock tap heist thief " +
    "robber bandit crime criminal police detective guard watch sentinel " +
    "smoke fog mist hood pliers cutter acid torch lantern grapple hook " +
    "chain padlock combination sensor camera motion route escape go seem " +
    "feel try call keep let begin help turn play move live believe bring " +
    "speak read write run sit stand walk talk jump push pull open close " +
    "break hide seek carry drop catch throw hold follow leave enter climb " +
    "swim fly drive ride sleep eat drink buy sell pay count measure wait " +
    "listen remember forget dream wake win lose start stop stay change " +
    "build destroy save protect attack defend fight kill free bind tie cut " +
    "burn fill pour lift drag press touch hear smell taste shout whisper " +
    "sing dance rest crawl sneak creep slide swing fall rise sink float " +
    "drift flow great long short high low big small little large old young " +
    "real simple clear hard soft easy near far deep wide narrow thick thin " +
    "round flat sharp blunt clean dirty rich poor busy idle happy sad glad " +
    "brave calm keen fierce mild under over beneath above beyond without " +
    "within toward against along around across through behind beside among " +
    "between onto off upon amber ivory bronze copper brass steel iron " +
    "platinum bullion locks codes masks ropes wires lasers beams alarms " +
    "trips nightfall midnight daylight sunrise sunset shadows echoes " +
    "footsteps fingers palms pockets jacket trousers scarf flashlight " +
    "hammer chisel file saw drill wrench spanner emerald sapphire opal " +
    "topaz garnet jade onyx coral necklace bracelet earring pendant brooch " +
    "tiara circlet signet chalice goblet urn amphora statue idol relic " +
    "artifact scroll ledger dossier envelope packet parcel sack pouch " +
    "wallet purse bank account deposit withdraw transfer ransom bounty " +
    "reward prize payoff dividend interest capital fortune wealth greed " +
    "ambition desire hope fear doubt trust faith loyalty honor glory " +
    "victory defeat capture freedom prison cage cell bar warden keeper " +
    "patrol lookout scout spy agent mole informant insider outsider " +
    "stranger neighbor friend enemy rival partner ally mentor master " +
    "apprentice rookie veteran leader follower captain sergeant officer " +
    "soldier sailor pilot driver mechanic engineer electrician plumber " +
    "carpenter mason baker butcher farmer afternoon dawn dusk twilight " +
    "moonlight starlight candlelight lamplight firelight hail frost " +
    "thunder lightning rainbow breeze gust gale hurricane tornado monsoon " +
    "drought flood wave tide current stream creek brook pond lake gulf bay " +
    "coast shore beach cliff canyon valley mountain hill slope peak summit " +
    "ridge plateau desert tundra jungle wood grove meadow pasture orchard " +
    "vineyard countryside village hamlet suburb district quarter " +
    "neighborhood avenue boulevard lane alley path trail track highway " +
    "freeway crossing junction corner square plaza park courtyard patio " +
    "balcony ceiling hallway corridor staircase elevator lobby lounge " +
    "parlor kitchen pantry cellar attic basement garage stable barn shed " +
    "cabin cottage mansion estate fortress keep dungeon treasury armory " +
    "museum gallery library archive record document paper page sheet card " +
    "ticket token bill check draft bond share stock asset liability debt " +
    "credit loan mortgage lease rent fee tax toll fine penalty bonus award " +
    "medal trophy cup ring belt band scepter orb throne chair seat bench " +
    "stool table desk shelf rack cabinet drawer chest trunk barrel cask " +
    "bottle jar can mug glass plate bowl dish spoon fork edge point handle " +
    "grip grasp clutch squeeze heave lower toss hurl pitch fling dodge duck " +
    "weave sidestep retreat advance approach depart arrive vanish appear " +
    "hidden secret covert silent noisy gentle rough smooth dull pale faint " +
    "feeble sturdy fragile solid hollow loaded ready prepared planned " +
    "plotted marked signed sealed locked barred bolted wired triggered " +
    "activated armed charged powered energized " +
    // --- most common English words ---
    "a I be not you he it they we she her his her them us me my thy thine " +
    "ours theirs whose which what when where why how all each every any " +
    "some none many much more most less least few several such same other " +
    "another both either neither nor per via vs mr mrs dr st " +
    "am is are was were be being been do does did doing done has have had " +
    "having will shall should would can could may might must ought " +
    "i you he she it we they one two three four five six seven eight nine " +
    "ten eleven twelve twenty thirty forty fifty hundred thousand million " +
    "monday tuesday wednesday thursday friday saturday sunday january " +
    "february march april june july august september october november " +
    "december north south east west " +
    "able accept account achieve across act action add address admit " +
    "advantage advise afford afraid again against age agency agree " +
    "air allow almost alone along already although always amount ancient " +
    "and animal another answer any anything appear area army around arrange " +
    "arrive art article as ask attempt attention available avoid away baby " +
    "back bad ball band bank base basic be battle be beach bear beautiful " +
    "became because become bed before began begin beginning behind being " +
    "belief bell belong below beneath beside best better between beyond " +
    "bit bite black block blood blow blue board boat body boil bone book " +
    "boot border born both bottle bottom bought bound box boy brain branch " +
    "brave bread break bright bring broad broke brother brought brown build " +
    "building built burn burst bury bus business busy but butter buy " +
    "cage calculate call calm camera camp can cannot cap capital captain " +
    "car care careful carelessly catch cause center central century certain " +
    "chance change character charge chase cheap check cheek cheer chest " +
    "chief child choice choose church circle city civil claim class clean " +
    "clear climb clock cloth cloud coach coast coat code cold collect " +
    "college color column come comfort command common company compare " +
    "compete complete computer concern condition confirm connect consider " +
    "contain continue control cook cool copy corner correct cost cotton " +
    "count country course cover crack crash crazy create cross crowd cry " +
    "cup cure curious current custom cut damage dance danger dark data date " +
    "daughter day dead deal dear death decide decision deep degree " +
    "deliver describe desert design desire destroy detail develop die " +
    "differ difficult direct direction discover discuss distance divide " +
    "do doctor dog door doubt draw dream dress drink drive drop drove dry " +
    "during dust duty early earn earth ease easy eat edge education effect " +
    "egg eight either electric element else empty end enemy energy engine " +
    "enjoy enough enter equal escape especially even event ever every " +
    "exact example except exercise expect experience explain express " +
    "extend extra eye fact fail fair fall family famous far farm fast fat " +
    "fear feed feel feet fell felt few field fight figure fill film final " +
    "finally find fine finger finish fire fish fit five fix flat flight " +
    "floor flow flower fly follow food foot for force forest forget form " +
    "forward found four free freedom fresh friend from front fruit full " +
    "fun future game garden gas gave general gentle get gift girl give " +
    "glad glass go gold gone good got government grace great green grey " +
    "ground group grow guess gun hair half hand hang happen happy hard " +
    "hat hate have he head hear heart heat heavy held help her here herself " +
    "high hill him himself hire history hit hold hole home honest hope " +
    "horse hospital hot hotel hour house however huge human hundred hunt " +
    "hurry hurt husband idea if ill imagine important improve in inch " +
    "include increase indeed industry information inside instead interest " +
    "into iron is island it its itself job join joint journey joy judge " +
    "jump keep key kill kind king kiss knee knew knock know knowledge " +
    "lack lady laid lake land language large last late laugh law lay lead " +
    "learn least leave led left leg length less lesson let letter level " +
    "lie life lift light like limit line list listen little live local " +
    "lock long look lord lose loss lost lot loud love low luck machine " +
    "made magic main major make man manage manner many map march mark " +
    "market master match material matter may maybe me mean measure meat " +
    "meet member memory mend mention method middle might mile milk mind " +
    "mine minute miss mistake mix model modern moment money month moon " +
    "more morning most mother mountain mouth move movie much music must " +
    "my myself name nation nature near necessary neck need neighbor " +
    "neither net never news newspaper next nice night nine no noise none " +
    "nor north nose not note nothing notice now number ocean of off offer " +
    "office often oil old on once one only open or order organ other our " +
    "out over own page pain paint pair paper parent park part particular " +
    "party pass past path pay peace people per perhaps period person " +
    "picture piece place plan plane plant play please point poor population " +
    "port position possible post pound power practice prepare present " +
    "president press pretty prevent price print private probable problem " +
    "process produce product professor program promise proper protect " +
    "prove provide public pull purpose push put quality quarter question " +
    "quick quiet quite race radio rain raise rang ran rather reach read " +
    "ready real reason receive record red region remain remember repeat " +
    "reply report rest result return rich ride right ring rise river road " +
    "rock roll room rope rose round row rule run safe sail salt sand save " +
    "say scale school science sea search season seat second secret section " +
    "see seed seem seen self sell send sense sent sentence separate series " +
    "serious serve service set settle several shall shape share sharp she " +
    "sheet shell shine ship shoe shop short should shoulder shout shut sick " +
    "side sight sign signal silence similar simple since sing single sir " +
    "sister sit site situation six size skin sky slave sleep slow small " +
    "smell smile snow soft soil soldier solve some son song soon sorry " +
    "sort sound south space speak special speed spell spend spoke sport " +
    "spread spring square staff stage stair stand star start state station " +
    "stay steel step stick still stock stone stood stop store storm story " +
    "straight strange street strength stretch strong structure student " +
    "study stuff style subject substance success such sudden suffer such " +
    "suggest suit summer sun supply support suppose sure surface surprise " +
    "sweet swim system table tail take talk tall tape task taste teach " +
    "team tear tell temperature ten term test than thank that the their " +
    "them themselves then theory there these they thick thin thing think " +
    "third this those though thought thousand three through throw thus tie " +
    "tight till time tiny tip to today together told tomorrow tone too " +
    "took top total touch toward town track trade train travel treat tree " +
    "trip trouble true trust truth try tube turn twelve twenty type " +
    "under understand union unit until up upon us use usual valley value " +
    "various very view village visit voice vote wait wake walk wall want " +
    "war warm wash waste watch wave way we wear weather week weight " +
    "welcome well went were west wet what wheel when where whether which " +
    "while white who whole whom whose why wide wife wild will win wind " +
    "window wine wing winter wire wise wish with within without woman " +
    "wonder wood wool word wore work world worry worth would write written " +
    "wrong yard year yellow yes yet you young your youth zone "
  ).split(/\s+/);

  var WORDSET = {};
  for (var w0 = 0; w0 < WORDS.length; w0++) {
    if (/^[a-z]+$/.test(WORDS[w0])) WORDSET[WORDS[w0]] = 1;
  }
  WORDSET["a"] = 1;
  WORDSET["i"] = 1;
  WORDSET["i"] = 1;

  // Bigram weights derived from the word list (earlier ≈ more common).
  var BIGW = {};
  (function () {
    var rank = 0;
    for (var i = 0; i < WORDS.length; i++) {
      var w = WORDS[i];
      if (!/^[a-z]+$/.test(w)) continue;
      rank++;
      var wt = 60 / (rank + 8);
      for (var j = 0; j + 1 < w.length; j++) {
        var bg = w.charAt(j) + w.charAt(j + 1);
        if (BIGW[bg] === undefined || BIGW[bg] < wt) BIGW[bg] = wt;
      }
    }
  })();
  var BIGDEF = -1.6; // penalty for unseen bigrams

  function bigramVal(a, b) {
    var v = BIGW[a + b];
    return v === undefined ? BIGDEF : v;
  }

  // Uppercase letter positions and values from the text.
  function letterPositions(text) {
    var pos = [], val = [];
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (ch >= "A" && ch <= "Z") { pos.push(i); val.push(ch.charCodeAt(0) - 65); }
      else if (ch >= "a" && ch <= "z") { pos.push(i); val.push(ch.charCodeAt(0) - 97); }
    }
    return { pos: pos, val: val };
  }

  function decryptWith(text, pos, val, keyShifts) {
    var L = keyShifts.length;
    var out = text.split("");
    for (var i = 0; i < pos.length; i++) {
      var p = (val[i] - keyShifts[i % L]) % 26;
      if (p < 0) p += 26;
      out[pos[i]] = String.fromCharCode(65 + p);
    }
    return out.join("");
  }

  // Score a candidate plaintext: word coverage first, bigrams/unigrams next.
  function scorePlain(text) {
    var total = 0, hits = 0, uni = 0;
    var bigSum = 0, bigN = 0;
    var token = "";
    var prevLetter = -1;
    for (var i = 0; i <= text.length; i++) {
      var ch = i < text.length ? text.charAt(i) : " ";
      var isLetter = (ch >= "A" && ch <= "Z") || (ch >= "a" && ch <= "z");
      if (isLetter) {
        token += ch;
        var v = (ch.charCodeAt(0) & 31) - 1;
        uni += LNF[v];
        total++;
        if (prevLetter >= 0) {
          bigSum += bigramVal(
            String.fromCharCode(97 + prevLetter),
            String.fromCharCode(97 + v)
          );
          bigN++;
        }
        prevLetter = v;
      } else {
        if (token.length) {
          if (WORDSET[token.toLowerCase()]) hits += token.length;
          token = "";
        }
        prevLetter = -1;
      }
    }
    var wordFrac = total ? hits / total : 0;
    var bigAvg = bigN ? bigSum / bigN : 0;
    var uniAvg = total ? uni / total : 0;
    return wordFrac * 10 + bigAvg * 0.55 + (uniAvg + 7) * 0.15;
  }

  function solveCipher(lock) {
    var text = String(lock.text);
    var lp = letterPositions(text);
    if (lp.pos.length === 0) return text;
    var val = lp.val, pos = lp.pos;
    var nLetters = val.length;

    // tokens as (letterIndex, length)
    var tokens = [];
    {
      var li = 0, inTok = false, tokStart = 0;
      for (var i = 0; i <= text.length; i++) {
        var ch = i < text.length ? text.charAt(i) : " ";
        var isLetter = (ch >= "A" && ch <= "Z") || (ch >= "a" && ch <= "z");
        if (isLetter) {
          if (!inTok) { tokStart = li; inTok = true; }
          li++;
        } else if (inTok) {
          tokens.push({ start: tokStart, len: li - tokStart });
          inTok = false;
        }
      }
    }

    var bestText = null, bestScore = -Infinity;
    var pool = []; // {key, sc} candidates for polishing
    var tCipher = nowMs();
    var earlyDone = null;

    function knownFrac(str) {
      // [knownFrac, tokenCount] of dictionary-word tokens in str
      var toks = str.toLowerCase().split(/[^a-z]+/);
      var n = 0, known = 0;
      for (var ti = 0; ti < toks.length; ti++) {
        var t = toks[ti];
        if (!t) continue;
        n++;
        if (WORDSET[t]) known++;
      }
      return n ? [known / n, n] : [0, 0];
    }

    function considerKey(keyShifts) {
      var plain = decryptWith(text, pos, val, keyShifts);
      var sc = scorePlain(plain);
      if (sc > bestScore) { bestScore = sc; bestText = plain; }
      pool.push({ key: keyShifts, sc: sc });
      if (!earlyDone) {
        var kf = knownFrac(plain);
        if ((kf[1] >= 3 && kf[0] === 1) || (kf[1] >= 16 && kf[0] >= 0.95)) {
          earlyDone = plain;
        }
      }
      return sc;
    }

    // --- direct key-word candidates (the secret key is a word) ---
    for (var tw = 0; tw < WORDS.length; tw++) {
      var kw = WORDS[tw];
      if (kw.length < 4 || kw.length > 12 || !/^[a-z]+$/.test(kw)) continue;
      var ks = [];
      for (var c = 0; c < kw.length; c++) ks.push(kw.charCodeAt(c) - 97);
      considerKey(ks);
    }
    if (earlyDone) return earlyDone;

    // --- systematic search per key length ---
    var small = nLetters < 110;
    var KEEPCAND = small ? 26 : 6;
    var BEAM = small ? (nLetters < 75 ? 6000 : 2000) : 300;
    var TOPFINAL = small ? 2000 : 30;
    for (var L = 4; L <= 12; L++) {
      if (earlyDone) break;
      if (nowMs() - tCipher > 7500) break;
      if (nLetters < L) continue;
      var cols = [];
      for (var j = 0; j < L; j++) cols.push([]);
      for (var pi = 0; pi < nLetters; pi++) cols[pi % L].push(val[pi]);

      // unigram score of each shift per column
      var colUni = [];
      for (var j2 = 0; j2 < L; j2++) {
        var arr = [];
        var col = cols[j2];
        for (var sh = 0; sh < 26; sh++) {
          var sum = 0;
          for (var ci = 0; ci < col.length; ci++) {
            var p = (col[ci] - sh) % 26; if (p < 0) p += 26;
            sum += LNF[p];
          }
          arr.push(sum);
        }
        colUni.push(arr);
      }

      // candidate shifts per column, filtered by single-letter words (A/I)
      var cand = [];
      for (var j3 = 0; j3 < L; j3++) {
        var order = [];
        for (var sh2 = 0; sh2 < 26; sh2++) order.push(sh2);
        order.sort((function (j3c) {
          return function (a, b) { return colUni[j3c][b] - colUni[j3c][a]; };
        })(j3));
        var allow = null;
        for (var ti = 0; ti < tokens.length; ti++) {
          var tk = tokens[ti];
          if (tk.len !== 1 || tk.start % L !== j3) continue;
          var cv = val[tk.start];
          var okShifts = [];
          for (var sh3 = 0; sh3 < 26; sh3++) {
            var pl = (cv - sh3) % 26; if (pl < 0) pl += 26;
            if (pl === 0 || pl === 8) okShifts.push(sh3); // A or I
          }
          if (allow === null) allow = okShifts;
          else {
            var inter = [];
            for (var ax = 0; ax < allow.length; ax++) {
              for (var ay = 0; ay < okShifts.length; ay++) {
                if (allow[ax] === okShifts[ay]) inter.push(allow[ax]);
              }
            }
            allow = inter;
          }
        }
        var list = [];
        if (allow && allow.length) {
          var allowSet = {};
          for (var al = 0; al < allow.length; al++) allowSet[allow[al]] = 1;
          for (var oi = 0; oi < order.length && list.length < KEEPCAND; oi++) {
            if (allowSet[order[oi]]) list.push(order[oi]);
          }
          // if the filter emptied the list, fall back to unranked order
          if (list.length === 0) {
            for (var oi3 = 0; oi3 < order.length && list.length < KEEPCAND; oi3++) {
              list.push(order[oi3]);
            }
          }
        } else {
          for (var oi2 = 0; oi2 < order.length && list.length < KEEPCAND; oi2++) {
            list.push(order[oi2]);
          }
        }
        cand.push(list);
      }

      // bigram coupling matrices between adjacent columns
      function pairMatrixRows(colA, colB, count, rowShift) {
        var M = [];
        for (var sa = 0; sa < 26; sa++) {
          var row = [];
          for (var sb = 0; sb < 26; sb++) row.push(0);
          M.push(row);
        }
        for (var r = 0; r < count; r++) {
          for (var sa2 = 0; sa2 < 26; sa2++) {
            var pa = (colA[r] - sa2) % 26; if (pa < 0) pa += 26;
            var ca = String.fromCharCode(97 + pa);
            for (var sb2 = 0; sb2 < 26; sb2++) {
              var pb = (colB[(r + rowShift)] - sb2) % 26; if (pb < 0) pb += 26;
              M[sa2][sb2] += bigramVal(ca, String.fromCharCode(97 + pb));
            }
          }
        }
        return M;
      }
      // adjacent pair (j, j+1): letter r*L+j pairs with letter r*L+j+1
      var pairM = [];
      for (var pj = 0; pj + 1 < L; pj++) {
        var cnt = Math.min(cols[pj].length, cols[pj + 1].length);
        pairM.push(pairMatrixRows(cols[pj], cols[pj + 1], cnt, 0));
      }
      // wrap pair (L-1, 0): letter r*L+L-1 pairs with letter (r+1)*L
      var wrapM = null;
      if (L > 1) {
        var cntW = Math.min(cols[L - 1].length, cols[0].length - 1);
        wrapM = cntW > 0 ? pairMatrixRows(cols[L - 1], cols[0], cntW, 1) : null;
      }

      // beam search over columns
      var beam = [];
      for (var s0 = 0; s0 < 26; s0++) {
        beam.push({ shifts: [s0], score: colUni[0][s0] });
      }
      for (var j4 = 1; j4 < L; j4++) {
        var next = [];
        var pm = pairM[j4 - 1];
        for (var bi = 0; bi < beam.length; bi++) {
          var st = beam[bi];
          var lastShift = st.shifts[st.shifts.length - 1];
          var pmRow = pm[lastShift];
          for (var s4 = 0; s4 < cand[j4].length; s4++) {
            var sh4 = cand[j4][s4];
            next.push({
              shifts: st.shifts.concat([sh4]),
              score: st.score + colUni[j4][sh4] + pmRow[sh4]
            });
          }
        }
        next.sort(function (a, b) { return b.score - a.score; });
        beam = next.slice(0, BEAM);
      }
      var finals = [];
      for (var bf = 0; bf < beam.length; bf++) {
        var stf = beam[bf];
        var wrapScore = 0;
        if (wrapM) wrapScore = wrapM[stf.shifts[L - 1]][stf.shifts[0]];
        finals.push({ shifts: stf.shifts, score: stf.score + wrapScore });
      }
      finals.sort(function (a, b) { return b.score - a.score; });
      for (var fn = 0; fn < Math.min(TOPFINAL, finals.length); fn++) {
        considerKey(finals[fn].shifts);
      }

      // hill-climb the best few keys at this length
      for (var fn2 = 0; fn2 < Math.min(5, finals.length); fn2++) {
        var bestHere = finals[fn2].shifts;
        var bestHereScore = scorePlain(decryptWith(text, pos, val, bestHere));
        var improved = true, passes = 0;
        while (improved && passes < 6) {
          improved = false; passes++;
          for (var cj = 0; cj < L; cj++) {
            for (var cs = 0; cs < 26; cs++) {
              if (bestHere[cj] === cs) continue;
              var trial = bestHere.slice();
              trial[cj] = cs;
              var tsc = scorePlain(decryptWith(text, pos, val, trial));
              if (tsc > bestHereScore + 1e-9) {
                bestHereScore = tsc; bestHere = trial; improved = true;
              }
            }
          }
        }
        considerKey(bestHere);
      }
      if (earlyDone) break;
    }
    if (earlyDone) return earlyDone;

    // --- last resort: word-anchored key derivation (known-plaintext).
    // When nothing looks like English yet, hypothesise common words at token
    // positions, fix the key columns they imply, fill the rest by unigram
    // fit, and score the result.
    if (bestScore < 6 && nowMs() - tCipher < 6000) {
      var anchorSeen = {};
      var anchorList = [];
      for (var aw = 0; aw < WORDS.length; aw++) {
        var awd = WORDS[aw];
        if (awd.length < 4 || awd.length > 9 || !/^[a-z]+$/.test(awd)) continue;
        if (anchorSeen[awd]) continue;
        anchorSeen[awd] = 1;
        anchorList.push(awd);
        if (anchorList.length >= 400) break;
      }
      for (var aL = 4; aL <= 12; aL++) {
        if (nowMs() - tCipher > 9000) break;
        if (nLetters < aL) continue;
        // best unigram shift per column for this length
        var colBest = [];
        for (var aj = 0; aj < aL; aj++) {
          var bsh = 0, bsc = -Infinity;
          for (var as = 0; as < 26; as++) {
            var ssum = 0;
            for (var api = aj; api < nLetters; api += aL) {
              var pp2 = (val[api] - as) % 26; if (pp2 < 0) pp2 += 26;
              ssum += LNF[pp2];
            }
            if (ssum > bsc) { bsc = ssum; bsh = as; }
          }
          colBest.push(bsh);
        }
        for (var at = 0; at < tokens.length; at++) {
          if (nowMs() - tCipher > 9000) break;
          var tok = tokens[at];
          if (tok.len < 4 || tok.len > 9) continue;
          for (var aw2 = 0; aw2 < anchorList.length; aw2++) {
            var w = anchorList[aw2];
            if (w.length !== tok.len) continue;
            var akey = new Array(aL);
            var afixed = new Array(aL);
            for (var af = 0; af < aL; af++) afixed[af] = -1;
            var consistent = true;
            for (var ai = 0; ai < tok.len; ai++) {
              var col = (tok.start + ai) % aL;
              var need = (val[tok.start + ai] - (w.charCodeAt(ai) - 97)) % 26;
              if (need < 0) need += 26;
              if (afixed[col] === -1) afixed[col] = need;
              else if (afixed[col] !== need) { consistent = false; break; }
            }
            if (!consistent) continue;
            for (var af2 = 0; af2 < aL; af2++) {
              akey[af2] = afixed[af2] === -1 ? colBest[af2] : afixed[af2];
            }
            considerKey(akey);
          }
        }
      }
    }

    // --- global polish: single-column then column-pair hill climbing ---
    pool.sort(function (a, b) { return b.sc - a.sc; });
    var polished = 0;
    for (var pp = 0; pp < pool.length && polished < 10; pp++) {
      if (earlyDone) break;
      if (nowMs() - tCipher > 9000) break;
      var key = pool[pp].key;
      var cur = key.slice();
      var curSc = pool[pp].sc;
      var Lc = cur.length;
      var improved = true, guard = 0;
      while (improved && guard++ < 8) {
        improved = false;
        for (var cj2 = 0; cj2 < Lc; cj2++) {
          for (var cs2 = 0; cs2 < 26; cs2++) {
            if (cur[cj2] === cs2) continue;
            var trial = cur.slice();
            trial[cj2] = cs2;
            var tsc = scorePlain(decryptWith(text, pos, val, trial));
            if (tsc > curSc + 1e-9) { cur = trial; curSc = tsc; improved = true; }
          }
        }
      }
      considerKey(cur);
      polished++;
      // pair climb only for the top few imperfect keys
      if (curSc < 8.5 && Lc <= 12 && polished <= 3) {
        var pairGuard = 0, pairImproved = true;
        while (pairImproved && pairGuard++ < 2) {
          pairImproved = false;
          for (var j1 = 0; j1 < Lc; j1++) {
            for (var j2 = j1 + 1; j2 < Lc; j2++) {
              for (var s1 = 0; s1 < 26; s1++) {
                for (var s2 = 0; s2 < 26; s2++) {
                  if (s1 === cur[j1] && s2 === cur[j2]) continue;
                  var trial2 = cur.slice();
                  trial2[j1] = s1; trial2[j2] = s2;
                  var tsc2 = scorePlain(decryptWith(text, pos, val, trial2));
                  if (tsc2 > curSc + 1e-9) { cur = trial2; curSc = tsc2; pairImproved = true; }
                }
              }
            }
          }
        }
        considerKey(cur);
      }
    }

    return bestText === null ? text : bestText;
  }

  /* ======================================================================
   * 3. DIALS — n×n board, pressing adds 1 to the dial and its neighbours
   *    mod 5.  Linear system over GF(5): (I + Adj) x = -grid.
   * ==================================================================== */

  var MOD5_INV = [0, 1, 3, 2, 4];

  function solveDials(lock) {
    var n = lock.n;
    var grid = lock.grid;
    var N = n * n;
    var rows = [];
    for (var i = 0; i < n; i++) {
      for (var j = 0; j < n; j++) {
        var row = new Uint8Array(N + 1);
        var id = i * n + j;
        row[id] = 1;
        if (i > 0) row[(i - 1) * n + j] = 1;
        if (i + 1 < n) row[(i + 1) * n + j] = 1;
        if (j > 0) row[i * n + j - 1] = 1;
        if (j + 1 < n) row[i * n + j + 1] = 1;
        row[N] = ((-grid[i][j]) % 5 + 5) % 5;
        rows.push(row);
      }
    }
    var R = rows.length;
    var piv = 0;
    var pivotCol = new Array(R).fill(-1);
    for (var col = 0; col < N && piv < R; col++) {
      var sel = -1;
      for (var r = piv; r < R; r++) if (rows[r][col] !== 0) { sel = r; break; }
      if (sel === -1) continue;
      var tmp = rows[piv]; rows[piv] = rows[sel]; rows[sel] = tmp;
      var pr = rows[piv];
      var inv = MOD5_INV[pr[col]];
      for (var k = col; k <= N; k++) if (pr[k]) pr[k] = (pr[k] * inv) % 5;
      for (var r2 = 0; r2 < R; r2++) {
        if (r2 !== piv && rows[r2][col] !== 0) {
          var f = rows[r2][col];
          var rr = rows[r2];
          var sub = (5 - f) % 5;
          for (var k2 = col; k2 <= N; k2++) rr[k2] = (rr[k2] + sub * pr[k2]) % 5;
        }
      }
      pivotCol[piv] = col;
      piv++;
    }
    var x = new Array(N).fill(0);
    for (var r3 = 0; r3 < piv; r3++) x[pivotCol[r3]] = rows[r3][N];
    var out = [];
    for (var i2 = 0; i2 < n; i2++) out.push(x.slice(i2 * n, i2 * n + n));
    return out;
  }

  /* ======================================================================
   * 4. PICTURE — nonogram.  Constraint propagation plus backtracking.
   * ==================================================================== */

  function solvePicture(lock) {
    var rowHints = lock.rows;
    var colHints = lock.cols;
    var H = rowHints.length, W = colHints.length;
    var NCELL = H * W;
    // cell states: 0 unknown, 1 filled, 2 empty
    var cells = new Uint8Array(NCELL);

    function getLine(isRow, i) {
      var line = [];
      if (isRow) {
        for (var c = 0; c < W; c++) line.push(cells[i * W + c]);
      } else {
        for (var r = 0; r < H; r++) line.push(cells[r * W + i]);
      }
      return line;
    }

    function setLine(isRow, i, line) {
      if (isRow) {
        for (var c = 0; c < W; c++) cells[i * W + c] = line[c];
      } else {
        for (var r = 0; r < H; r++) cells[r * W + i] = line[r];
      }
    }

    // For one line: masks (bit i = position i) of cells filled in EVERY
    // solution (and) and in SOME solution (or).  Returns null when the line
    // has no valid placement at all.
    function lineMasks(line, hints) {
      var len = line.length;
      var k = hints.length;
      var knownFilled = 0, knownEmpty = 0;
      for (var i = 0; i < len; i++) {
        if (line[i] === 1) knownFilled |= 1 << i;
        else if (line[i] === 2) knownEmpty |= 1 << i;
      }
      var need = new Array(k + 1).fill(0);
      for (var i2 = k - 1; i2 >= 0; i2--) {
        need[i2] = need[i2 + 1] + hints[i2] + (i2 < k - 1 ? 1 : 0);
      }
      var memo = {};
      function rec(ri, pos) {
        var key = ri * 1024 + pos;
        if (memo[key] !== undefined) return memo[key];
        var result;
        if (ri === k) {
          // the tail after the last run must be empty: a known-filled cell
          // anywhere in it makes the line infeasible
          var tailOk = true;
          for (var bt = pos; bt < len; bt++) {
            if ((knownFilled >> bt) & 1) { tailOk = false; break; }
          }
          result = tailOk ? { and: 0, or: 0, ok: true } : { and: 0, or: 0, ok: false };
        } else {
          var allMask = 0;
          for (var b = pos; b < len; b++) allMask |= 1 << b;
          var andM = allMask, orM = 0, any = false;
          var lastStart = len - need[ri];
          for (var s = pos; s <= lastStart; s++) {
            var h = hints[ri];
            var gapOk = true;
            for (var b2 = pos; b2 < s; b2++) {
              if ((knownFilled >> b2) & 1) { gapOk = false; break; }
            }
            if (!gapOk) continue;
            // the mandatory separator cell right after the run must be empty
            var sep = s + h;
            if (sep < len && ((knownFilled >> sep) & 1)) continue;
            var runMask = 0, runOk = true;
            for (var b3 = s; b3 < s + h; b3++) {
              runMask |= 1 << b3;
              if ((knownEmpty >> b3) & 1) { runOk = false; break; }
            }
            if (!runOk) continue;
            var sub = rec(ri + 1, s + h + 1);
            if (!sub.ok) continue;
            any = true;
            andM &= runMask | sub.and;
            orM |= runMask | sub.or;
          }
          result = { and: andM, or: orM, ok: any };
        }
        memo[key] = result;
        return result;
      }
      var r0 = rec(0, 0);
      return r0.ok ? r0 : null;
    }

    // Every placement of a line, as full-line arrays of 0/1/2 (up to cap).
    function enumeratePlacements(line, hints, cap) {
      var len = line.length;
      var k = hints.length;
      var need = new Array(k + 1).fill(0);
      for (var i2 = k - 1; i2 >= 0; i2--) {
        need[i2] = need[i2 + 1] + hints[i2] + (i2 < k - 1 ? 1 : 0);
      }
      var results = [];
      var cur = new Array(len).fill(0);
      function rec(ri, pos) {
        if (results.length >= cap) return;
        if (ri === k) {
          // the tail after the last run must be empty
          for (var bt2 = pos; bt2 < len; bt2++) {
            if (line[bt2] === 1) return;
          }
          var placement = cur.slice();
          for (var b = pos; b < len; b++) placement[b] = 2;
          results.push(placement);
          return;
        }
        var lastStart = len - need[ri];
        for (var s = pos; s <= lastStart && results.length < cap; s++) {
          var h = hints[ri];
          var okGap = true;
          for (var b2 = pos; b2 < s; b2++) {
            if (line[b2] === 1) { okGap = false; break; }
          }
          if (!okGap) continue;
          // the mandatory separator cell right after the run must be empty
          var sep2 = s + h;
          if (sep2 < len && line[sep2] === 1) continue;
          var okRun = true;
          for (var b3 = s; b3 < s + h; b3++) {
            if (line[b3] === 2) { okRun = false; break; }
          }
          if (!okRun) continue;
          for (var b4 = s; b4 < s + h; b4++) cur[b4] = 1;
          for (var b5 = pos; b5 < s; b5++) cur[b5] = 2;
          if (sep2 < len) cur[sep2] = 2;
          rec(ri + 1, s + h + 1);
          for (var b6 = pos; b6 < s + h + 1 && b6 < len; b6++) cur[b6] = 0;
        }
      }
      rec(0, 0);
      return results;
    }

    // Returns false when a line becomes infeasible.
    function propagate() {
      var changed = true;
      while (changed) {
        changed = false;
        for (var i = 0; i < H; i++) {
          var line = getLine(true, i);
          var m = lineMasks(line, rowHints[i] || []);
          if (!m) return false;
          for (var b = 0; b < W; b++) {
            if ((m.and >> b) & 1) {
              if (cells[i * W + b] !== 1) { cells[i * W + b] = 1; changed = true; }
            } else if (!((m.or >> b) & 1)) {
              if (cells[i * W + b] !== 2) { cells[i * W + b] = 2; changed = true; }
            }
          }
        }
        for (var j = 0; j < W; j++) {
          var line2 = getLine(false, j);
          var m2 = lineMasks(line2, colHints[j] || []);
          if (!m2) return false;
          for (var b2 = 0; b2 < H; b2++) {
            if ((m2.and >> b2) & 1) {
              if (cells[b2 * W + j] !== 1) { cells[b2 * W + j] = 1; changed = true; }
            } else if (!((m2.or >> b2) & 1)) {
              if (cells[b2 * W + j] !== 2) { cells[b2 * W + j] = 2; changed = true; }
            }
          }
        }
      }
      return true;
    }

    function isSolved() {
      for (var i = 0; i < NCELL; i++) if (cells[i] === 0) return false;
      return true;
    }

    var t0 = nowMs();
    var nodeBudget = 40000;
    var timeBudget = 8000;

    function search(depth) {
      if (!propagate()) return false;
      if (isSolved()) return true;
      if (depth > 60 || nodeBudget-- <= 0) return false;
      if (nowMs() - t0 > timeBudget) return false;
      // branch on the line with the fewest placements greater than one
      var bestLine = null, bestPlacements = null, bestCount = Infinity;
      function consider(isRow, i) {
        var line = getLine(isRow, i);
        var hints = isRow ? (rowHints[i] || []) : (colHints[i] || []);
        var pl = enumeratePlacements(line, hints, 3000);
        if (pl.length > 1 && pl.length < bestCount) {
          bestCount = pl.length;
          bestLine = { isRow: isRow, i: i };
          bestPlacements = pl;
        }
      }
      for (var i = 0; i < H; i++) consider(true, i);
      for (var j = 0; j < W; j++) consider(false, j);
      if (!bestLine) return false;
      for (var pi = 0; pi < bestPlacements.length; pi++) {
        if (depth > 60 || nodeBudget-- <= 0) return false;
        if (nowMs() - t0 > timeBudget) return false;
        var save = cells.slice();
        setLine(bestLine.isRow, bestLine.i, bestPlacements[pi]);
        if (search(depth + 1)) return true;
        cells.set(save);
      }
      return false;
    }

    if (!search(0)) return null;

    // verify against the hints, belt and braces
    function runsStr(str) {
      var o = [], run = 0;
      for (var i = 0; i < str.length; i++) {
        if (str.charAt(i) === "#") run++;
        else if (run) { o.push(run); run = 0; }
      }
      if (run) o.push(run);
      return o;
    }
    function sameRuns(a, b) {
      if (a.length !== b.length) return false;
      for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
      return true;
    }
    var out = [];
    for (var r = 0; r < H; r++) {
      var s = "";
      for (var c = 0; c < W; c++) s += cells[r * W + c] === 1 ? "#" : ".";
      out.push(s);
    }
    for (var r2 = 0; r2 < H; r2++) {
      if (!sameRuns(runsStr(out[r2]), rowHints[r2] || [])) return null;
    }
    for (var c2 = 0; c2 < W; c2++) {
      var colStr = "";
      for (var r3 = 0; r3 < H; r3++) colStr += out[r3].charAt(c2);
      if (!sameRuns(runsStr(colStr), colHints[c2] || [])) return null;
    }
    return out;
  }

  /* ======================================================================
   * 5. LASERS — beam from the left of row 0; place mirrors so the single
   *    beam passes through every crystal.  Mirrors turn the beam 90° and
   *    work from both sides; a beam re-entering a mirror turns again.
   * ==================================================================== */

  function solveLasers(lock) {
    var gs = lock.grid;
    var H = gs.length, W = gs[0].length;
    var k = lock.mirrors | 0;
    var crystalId = {};
    var NCRY = 0;
    for (var r = 0; r < H; r++) {
      for (var c = 0; c < W; c++) {
        if (gs[r].charAt(c) === "*") crystalId[r * W + c] = NCRY++;
      }
    }
    if (NCRY === 0) return [];
    var FULL = (1 << NCRY) - 1;

    // directions: 0=R 1=D 2=L 3=U
    var DR = [0, 1, 0, -1], DC = [1, 0, -1, 0];
    var REF_SLASH = [3, 2, 1, 0];   // "/"
    var REF_BSLASH = [1, 0, 3, 2];  // "\"

    var memo = {};
    var found = null;
    var path = [];
    var mirrorAt = {}; // cell key -> "/" or "\" for mirrors on the path
    var nodes = 0;
    var t0 = nowMs();
    var NODE_CAP = 300000, TIME_CAP = 8000;
    var aborted = false;

    function dfs(r, c, dir, budget, mask) {
      if (found) return true;
      if (aborted) return false;
      if (++nodes > NODE_CAP || nowMs() - t0 > TIME_CAP) { aborted = true; return false; }
      var key = r + "," + c + "," + dir + "," + budget + "," + mask;
      if (memo[key]) return false;

      // walk the straight segment, gathering mirror candidates
      var cands = [];
      var curMask = mask;
      var curDir = dir;
      var nr = r + DR[dir], nc = c + DC[dir];
      var walkSeen = {};
      while (nr >= 0 && nc >= 0 && nr < H && nc < W) {
        var cellKey = nr * W + nc;
        var walkKey = cellKey + "," + curDir;
        if (walkSeen[walkKey]) break; // beam loops: nothing new ahead
        walkSeen[walkKey] = 1;
        var ch = gs[nr].charAt(nc);
        if (ch === "#") break;
        if (ch === "*") {
          curMask |= 1 << crystalId[cellKey];
          if (curMask === FULL) { found = path.slice(); return true; }
        } else if (mirrorAt[cellKey] !== undefined) {
          // the beam re-enters an existing mirror: it turns again
          curDir = mirrorAt[cellKey] === "/" ? REF_SLASH[curDir] : REF_BSLASH[curDir];
        } else if (ch === "." && budget > 0) {
          cands.push(nr, nc, curMask, curDir);
        }
        nr += DR[curDir]; nc += DC[curDir];
      }

      // order candidates: how many still-uncovered crystals the new beam
      // would sweep before it dies
      function gain(ar, ac, adir, amask) {
        var g = 0;
        var rr = ar + DR[adir], cc = ac + DC[adir];
        var seen2 = {};
        var steps = 0;
        while (rr >= 0 && cc >= 0 && rr < H && cc < W && steps++ < 4 * (H + W)) {
          var ck = rr * W + cc;
          var wk = ck + "," + adir;
          if (seen2[wk]) break;
          seen2[wk] = 1;
          var ch2 = gs[rr].charAt(cc);
          if (ch2 === "#") break;
          if (ch2 === "*") {
            var bit = 1 << crystalId[ck];
            if (!(amask & bit)) g++;
          }
          if (mirrorAt[ck] !== undefined) {
            adir = mirrorAt[ck] === "/" ? REF_SLASH[adir] : REF_BSLASH[adir];
          }
          rr += DR[adir]; cc += DC[adir];
        }
        return g;
      }
      var scored = [];
      for (var i = 0; i + 3 < cands.length + 1; i += 4) {
        var cr = cands[i], cc2 = cands[i + 1], cmask = cands[i + 2], cdir = cands[i + 3];
        scored.push({
          r: cr, c: cc2, mask: cmask,
          nd1: REF_SLASH[cdir],
          nd2: REF_BSLASH[cdir],
          g1: gain(cr, cc2, REF_SLASH[cdir], cmask),
          g2: gain(cr, cc2, REF_BSLASH[cdir], cmask)
        });
      }
      scored.sort(function (a, b) {
        var d = (b.g1 + b.g2) - (a.g1 + a.g2);
        if (d !== 0) return d;
        return a.r - b.r || a.c - b.c;
      });

      for (var si = 0; si < scored.length; si++) {
        var sc = scored[si];
        var cellKey2 = sc.r * W + sc.c;
        // "/" first, then "\"
        mirrorAt[cellKey2] = "/";
        path.push([sc.r, sc.c, "/"]);
        if (dfs(sc.r, sc.c, sc.nd1, budget - 1, sc.mask)) return true;
        path.pop();
        delete mirrorAt[cellKey2];
        if (aborted) return false;

        mirrorAt[cellKey2] = "\\";
        path.push([sc.r, sc.c, "\\"]);
        if (dfs(sc.r, sc.c, sc.nd2, budget - 1, sc.mask)) return true;
        path.pop();
        delete mirrorAt[cellKey2];
        if (aborted) return false;
      }
      memo[key] = 1;
      return false;
    }

    dfs(0, -1, 0, k, 0);
    return found;
  }

  /* ======================================================================
   * 6. GUARDS — timed BFS over (cell, tick mod period).
   * ==================================================================== */

  function solveGuards(lock) {
    var gridRows = lock.grid;
    var H = gridRows.length, W = gridRows[0].length;
    var guards = lock.guards || [];
    var wall = new Uint8Array(H * W);
    var S = -1, E = -1;
    for (var r = 0; r < H; r++) {
      for (var c = 0; c < W; c++) {
        var ch = gridRows[r].charAt(c);
        var id = r * W + c;
        if (ch === "#") wall[id] = 1;
        else if (ch === "S") S = id;
        else if (ch === "E") E = id;
      }
    }
    if (S < 0 || E < 0) return null;
    if (S === E) return "";

    var paths = [];
    for (var gi = 0; gi < guards.length; gi++) paths.push(guards[gi].path);

    var PER = 1;
    for (var pl = 0; pl < paths.length; pl++) {
      var l = paths[pl].length;
      PER = PER / gcd(PER, l) * l;
    }
    if (PER === 0) PER = 1;

    // guard cell ids per residue
    var gpos = [];
    for (var t = 0; t < PER; t++) {
      var arr = new Int32Array(paths.length);
      for (var g2 = 0; g2 < paths.length; g2++) {
        var p = paths[g2];
        var cell = p[t % p.length];
        arr[g2] = cell[0] * W + cell[1];
      }
      gpos.push(arr);
    }

    // seen sets per residue
    var seen = [];
    for (var t2 = 0; t2 < PER; t2++) {
      var set = {};
      for (var g3 = 0; g3 < paths.length; g3++) {
        var pp = paths[g3], ll = pp.length;
        var cur = pp[t2 % ll];
        var nxt = pp[(t2 + 1) % ll];
        var cid = cur[0] * W + cur[1];
        set[cid] = 1;
        if (nxt[0] === cur[0] && nxt[1] === cur[1]) continue; // stands still
        var dr = nxt[0] > cur[0] ? 1 : nxt[0] < cur[0] ? -1 : 0;
        var dc = nxt[1] > cur[1] ? 1 : nxt[1] < cur[1] ? -1 : 0;
        for (var q = 1; q <= 4; q++) {
          var rr = cur[0] + dr * q, cc = cur[1] + dc * q;
          if (rr < 0 || cc < 0 || rr >= H || cc >= W) break;
          if (wall[rr * W + cc]) break;
          set[rr * W + cc] = 1;
        }
      }
      seen.push(set);
    }

    var cells = H * W;
    var DR = [-1, 1, 0, 0, 0];
    var DC = [0, 0, -1, 1, 0];
    var CH = "UDLRW";

    var useMap = PER * cells > 40000000;
    var visited = useMap ? null : new Uint8Array(PER * cells);
    var visitedMap = useMap ? {} : null;
    function isVisited(res, id) {
      var key = res * cells + id;
      return useMap ? !!visitedMap[key] : !!visited[key];
    }
    function markVisited(res, id) {
      var key = res * cells + id;
      if (useMap) visitedMap[key] = 1; else visited[key] = 1;
    }

    var TMAX = useMap ? 30000 : 2000000;
    var frontier = [S];
    markVisited(0, S);
    var parent = {}; // key res*cells+cell -> [prevKey, moveChar]
    var answer = null;

    for (var tick = 1; tick <= TMAX && !answer && frontier.length; tick++) {
      var res = tick % PER;
      var prevRes = (tick - 1) % PER;
      var seenSet = seen[res];
      var gp = gpos[prevRes], gn = gpos[res];
      var next = [];
      for (var fi = 0; fi < frontier.length && !answer; fi++) {
        var st = frontier[fi];
        var sr = (st / W) | 0, scc = st % W;
        for (var mi = 0; mi < 5; mi++) {
          var nr2 = sr + DR[mi], nc2 = scc + DC[mi];
          if (nr2 < 0 || nc2 < 0 || nr2 >= H || nc2 >= W) continue;
          var nid = nr2 * W + nc2;
          if (wall[nid]) continue;
          if (seenSet[nid]) continue;
          var swap = false;
          for (var g4 = 0; g4 < paths.length; g4++) {
            if (gp[g4] === nid && gn[g4] === st) { swap = true; break; }
          }
          if (swap) continue;
          if (isVisited(res, nid)) continue;
          markVisited(res, nid);
          parent[res * cells + nid] = [prevRes * cells + st, CH.charAt(mi)];
          next.push(nid);
          if (nid === E) { answer = tick; break; }
        }
      }
      frontier = next;
    }

    if (answer === null) return null;
    var moves = [];
    var curKey = (answer % PER) * cells + E;
    var startKey = S;
    while (curKey !== startKey) {
      var pr = parent[curKey];
      if (!pr) return null;
      moves.push(pr[1]);
      curKey = pr[0];
    }
    moves.reverse();
    return moves.join("");
  }

  /* ======================================================================
   * 7. CRATES — Sokoban.  Push-based BFS with dead-square and 2x2
   *    deadlock pruning.  Shortest in pushes, moves reconstructed.
   * ==================================================================== */

  function solveCrates(lock) {
    var rows = lock.grid;
    var H = rows.length;
    var W = 0;
    for (var i = 0; i < H; i++) W = Math.max(W, rows[i].length);
    var NCELL = H * W;
    var wall = new Uint8Array(NCELL);
    var floor = new Uint8Array(NCELL);
    var target = new Uint8Array(NCELL);
    var crates0 = [];
    var player = -1;
    for (var r = 0; r < H; r++) {
      for (var c = 0; c < W; c++) {
        var ch = c < rows[r].length ? rows[r].charAt(c) : "#";
        var id = r * W + c;
        if (ch === "#") { wall[id] = 1; continue; }
        floor[id] = 1;
        if (ch === "." || ch === "*" || ch === "+") target[id] = 1;
        if (ch === "$" || ch === "*") crates0.push(id);
        if (ch === "@" || ch === "+") player = id;
      }
    }
    if (crates0.length === 0) return "";
    var allOn = true;
    for (var ci = 0; ci < crates0.length; ci++) if (!target[crates0[ci]]) { allOn = false; break; }
    if (allOn) return "";
    if (player < 0) return null;
    crates0.sort(function (a, b) { return a - b; });

    var DR = [-1, 1, 0, 0], DC = [0, 0, -1, 1];
    var MOVECH = ["U", "D", "L", "R"];

    // live squares: a crate here can still reach some target (pull BFS).
    var live = new Uint8Array(NCELL);
    var queue = [];
    for (var t = 0; t < NCELL; t++) {
      if (target[t]) { live[t] = 1; queue.push(t); }
    }
    while (queue.length) {
      var q = queue.pop();
      var qr = (q / W) | 0, qc = q % W;
      for (var d = 0; d < 4; d++) {
        var mr = qr - DR[d], mrc = qc - DC[d];
        var pr2 = qr - 2 * DR[d], pc = qc - 2 * DC[d];
        if (mr < 0 || mrc < 0 || mr >= H || mrc >= W) continue;
        if (pr2 < 0 || pc < 0 || pr2 >= H || pc >= W) continue;
        var mid = mr * W + mrc, pid = pr2 * W + pc;
        if (wall[mid] || wall[pid]) continue;
        if (!live[mid]) { live[mid] = 1; queue.push(mid); }
      }
    }
    var dead = new Uint8Array(NCELL);
    for (var d2 = 0; d2 < NCELL; d2++) {
      if (floor[d2] && !live[d2]) dead[d2] = 1;
    }
    for (var c0 = 0; c0 < crates0.length; c0++) {
      if (dead[crates0[c0]]) return null; // unsolvable input
    }

     // scratch marks with generation stamps (fast).  markA = crates of the
     // state being expanded, markC = crates of a candidate successor, the
     // two region objects hold BFS footprints that never clobber each other.
     var markA = new Int32Array(NCELL);
     var markC = new Int32Array(NCELL);
     var genA = 0, genC = 0;
     var regionP = { mark: new Int32Array(NCELL), gen: 0 }; // player region
     var regionC = { mark: new Int32Array(NCELL), gen: 0 }; // candidate region
 
     function setCratesA(crArr) {
       genA++;
       for (var i2 = 0; i2 < crArr.length; i2++) markA[crArr[i2]] = genA;
     }
     function setCratesC(crArr) {
       genC++;
       for (var i2 = 0; i2 < crArr.length; i2++) markC[crArr[i2]] = genC;
     }
     function isCrateA(id) { return markA[id] === genA; }
     function isCrateC(id) { return markC[id] === genC; }
 
     function regionFrom(start, reg, crateMark, crateGen) {
       // BFS over floor cells avoiding the given crate marks; returns the
       // smallest reachable cell id (the canonical player position).
       reg.gen++;
       var mark = reg.mark;
       var stack = [start];
       mark[start] = reg.gen;
       var minId = start;
       while (stack.length) {
         var cur = stack.pop();
         if (cur < minId) minId = cur;
         var cr = (cur / W) | 0, cc = cur % W;
         for (var d3 = 0; d3 < 4; d3++) {
           var nr = cr + DR[d3], nc = cc + DC[d3];
           if (nr < 0 || nc < 0 || nr >= H || nc >= W) continue;
           var nid = nr * W + nc;
           if (wall[nid] || mark[nid] === reg.gen || crateMark[nid] === crateGen) continue;
           mark[nid] = reg.gen;
           stack.push(nid);
         }
       }
       return minId;
     }
     function inPlayerRegion(id) { return regionP.mark[id] === regionP.gen; }
 
     function walkPath(from, to) {
       // walking happens before the push: avoid the current crates (markA)
       if (from === to) return "";
       var prev = {};
       prev[from] = null;
       var q2 = [from];
       var found2 = false;
       for (var head = 0; head < q2.length && !found2; head++) {
         var cur = q2[head];
         var cr = (cur / W) | 0, cc = cur % W;
         for (var d4 = 0; d4 < 4; d4++) {
           var nr = cr + DR[d4], nc = cc + DC[d4];
           if (nr < 0 || nc < 0 || nr >= H || nc >= W) continue;
           var nid = nr * W + nc;
           if (wall[nid] || prev[nid] !== undefined || isCrateA(nid)) continue;
           prev[nid] = [cur, MOVECH[d4]];
           if (nid === to) { found2 = true; break; }
           q2.push(nid);
         }
       }
       if (!found2) return null;
       var path = [];
       var node = to;
       while (prev[node] !== null) {
         path.push(prev[node][1]);
         node = prev[node][0];
       }
       path.reverse();
       return path.join("");
     }
 
     function deadlockAt(dest) {
       // a 2x2 block of walls/crates containing an off-target crate freezes
       var dR = (dest / W) | 0, dC = dest % W;
       for (var or = dR - 1; or <= dR; or++) {
         for (var oc = dC - 1; oc <= dC; oc++) {
           if (or < 0 || oc < 0 || or + 1 >= H || oc + 1 >= W) continue;
           var a = or * W + oc, b = a + 1, d = a + W, e = d + 1;
           var ca = isCrateC(a), cb = isCrateC(b), cd = isCrateC(d), ce = isCrateC(e);
           if (!(wall[a] || ca) || !(wall[b] || cb) || !(wall[d] || cd) || !(wall[e] || ce)) continue;
           if ((ca && !target[a]) || (cb && !target[b]) || (cd && !target[d]) || (ce && !target[e])) {
             return true;
           }
         }
       }
       return false;
     }
 
     var visitedStates = {};
     var stateParent = {};
     var startKey = (function () {
       setCratesA(crates0);
       var minId = regionFrom(player, regionP, markA, genA);
       return minId + "|" + crates0.join(",");
     })();
     visitedStates[startKey] = 1;
 
     var queue3 = [{ crates: crates0.slice(), player: player, key: startKey }];
     var head = 0;
     var t0 = nowMs();
     var STATE_CAP = 400000, TIME_CAP = 8000;
     var solved = false;
 
     while (head < queue3.length && !solved) {
       if ((queue3.length - head) > STATE_CAP || nowMs() - t0 > TIME_CAP) break;
       var st = queue3[head++];
       var stCrates = st.crates;
       var stKey = st.key;
       setCratesA(stCrates);
       regionFrom(st.player, regionP, markA, genA); // player region, stable
 
       for (var ci2 = 0; ci2 < stCrates.length; ci2++) {
         var cr2 = stCrates[ci2];
         var crr = (cr2 / W) | 0, ccc = cr2 % W;
         for (var d5 = 0; d5 < 4; d5++) {
           var pushFromR = crr - DR[d5], pushFromC = ccc - DC[d5];
           if (pushFromR < 0 || pushFromC < 0 || pushFromR >= H || pushFromC >= W) continue;
           var pushFrom = pushFromR * W + pushFromC;
           var destR = crr + DR[d5], destC = ccc + DC[d5];
           if (destR < 0 || destC < 0 || destR >= H || destC >= W) continue;
           var dest = destR * W + destC;
           if (wall[dest] || isCrateA(dest) || dead[dest]) continue;
           if (!inPlayerRegion(pushFrom)) continue;
 
           var newCrates = stCrates.slice();
           newCrates[ci2] = dest;
           newCrates.sort(function (a, b) { return a - b; });
           setCratesC(newCrates);
           if (deadlockAt(dest)) continue;
           var newMin = regionFrom(cr2, regionC, markC, genC);
           var newKey = newMin + "|" + newCrates.join(",");
           if (visitedStates[newKey]) continue;
 
           var walk = walkPath(st.player, pushFrom);
           if (walk === null) continue;
           var move = walk + MOVECH[d5];
           visitedStates[newKey] = 1;
           stateParent[newKey] = [stKey, move];
 
           var goal = true;
           for (var cj = 0; cj < newCrates.length; cj++) {
             if (!target[newCrates[cj]]) { goal = false; break; }
           }
           if (goal) {
             var moves = [move];
             var kk = stKey;
             while (kk !== startKey) {
               var pr3 = stateParent[kk];
               if (!pr3) return null;
               moves.push(pr3[1]);
               kk = pr3[0];
             }
             moves.reverse();
             return moves.join("");
           }
           queue3.push({ crates: newCrates, player: cr2, key: newKey });
         }
       }
     }
     return null;
   }

  /* ======================================================================
   * 8. LOOT — 0/1 knapsack with two capacities.
   * ==================================================================== */

  function solveLoot(lock) {
    var W = lock.weight, V = lock.volume;
    var items = lock.items;
    var n = items.length;
    var usable = [];
    for (var i = 0; i < n; i++) {
      if (items[i].w <= W && items[i].v <= V && items[i].gold > 0) usable.push(i);
    }
    var m = usable.length;
    if (m === 0) return [];
    var cellCount = (W + 1) * (V + 1);

    // --- Strategy A: full DP with per-item layers (small capacities) ---
    if ((m + 1) * cellCount <= 25000000) {
      var layers = [];
      var dp = new Int32Array(cellCount);
      layers.push(dp);
      for (var it = 0; it < m; it++) {
        var idx = usable[it];
        var wi = items[idx].w, vi = items[idx].v, gi = items[idx].gold;
        var nd = new Int32Array(cellCount);
        nd.set(dp);
        for (var w = W; w >= wi; w--) {
          var rowOff = w * (V + 1);
          var prevOff = (w - wi) * (V + 1);
          for (var v = V; v >= vi; v--) {
            var cand = dp[prevOff + (v - vi)] + gi;
            if (cand > nd[rowOff + v]) nd[rowOff + v] = cand;
          }
        }
        layers.push(nd);
        dp = nd;
      }
      var chosen = [];
      var w2 = W, v2 = V;
      for (var it2 = m - 1; it2 >= 0; it2--) {
        var idx2 = usable[it2];
        var wi2 = items[idx2].w, vi2 = items[idx2].v, gi2 = items[idx2].gold;
        if (w2 >= wi2 && v2 >= vi2) {
          var prevBest = layers[it2][(w2 - wi2) * (V + 1) + (v2 - vi2)];
          if (layers[it2 + 1][w2 * (V + 1) + v2] === prevBest + gi2) {
            chosen.push(idx2);
            w2 -= wi2; v2 -= vi2;
          }
        }
      }
      chosen.reverse();
      return chosen;
    }

    // --- Strategy B: meet in the middle (m ≤ 42, any capacities) ---
    if (m <= 42) {
      var half = m >> 1;
      var A = usable.slice(0, half), B = usable.slice(half);

      function enumSubsets(list) {
        var sz = list.length;
        var total = 1 << sz;
        var ws = new Float64Array(total), vs = new Float64Array(total), gs = new Float64Array(total);
        for (var mask1 = 1; mask1 < total; mask1++) {
          var low = mask1 & (-mask1);
          var li = 31 - Math.clz32(low);
          var pm = mask1 ^ low;
          ws[mask1] = ws[pm] + items[list[li]].w;
          vs[mask1] = vs[pm] + items[list[li]].v;
          gs[mask1] = gs[pm] + items[list[li]].gold;
        }
        return { ws: ws, vs: vs, gs: gs, list: list, total: total };
      }
      var SA = enumSubsets(A), SB = enumSubsets(B);

      // B subsets within capacity, sorted by weight (for the sweep)
      var bIdx = [];
      for (var bi = 0; bi < SB.total; bi++) {
        if (SB.ws[bi] <= W && SB.vs[bi] <= V) bIdx.push(bi);
      }
      bIdx.sort(function (p, q) { return SB.ws[p] - SB.ws[q]; });

      // compress volumes of B for the BIT
      var compVols = [];
      var volSeen = {};
      for (var vi2 = 0; vi2 < bIdx.length; vi2++) {
        var vv = SB.vs[bIdx[vi2]];
        if (!volSeen[vv]) { volSeen[vv] = 1; compVols.push(vv); }
      }
      compVols.sort(function (a, b) { return a - b; });
      function volPos(x) {
        var lo = 0, hi = compVols.length;
        while (lo < hi) {
          var mid = (lo + hi) >> 1;
          if (compVols[mid] <= x) lo = mid + 1; else hi = mid;
        }
        return lo; // 1-based position for the BIT
      }
      var bitN = compVols.length + 1;
      var bitBest = new Float64Array(bitN + 1);
      var bitArg = new Int32Array(bitN + 1);
      for (var z3 = 0; z3 <= bitN; z3++) bitArg[z3] = -1;
      function bitUpdate(pos, val, bp) {
        for (; pos <= bitN; pos += pos & (-pos)) {
          if (bitBest[pos] < val) { bitBest[pos] = val; bitArg[pos] = bp; }
        }
      }
      function bitQuery(pos) {
        var res = -1, arg = -1;
        for (; pos > 0; pos -= pos & (-pos)) {
          if (bitBest[pos] > res) { res = bitBest[pos]; arg = bitArg[pos]; }
        }
        return { v: res, arg: arg };
      }

      // A subsets within capacity, sorted by weight DESCENDING so that
      // remaining weight Wc ascends (the BIT sweep only moves forward).
      var aIdx = [];
      for (var ai = 0; ai < SA.total; ai++) {
        if (SA.ws[ai] <= W && SA.vs[ai] <= V) aIdx.push(ai);
      }
      aIdx.sort(function (p, q) { return SA.ws[q] - SA.ws[p]; });

      var bestGold = -1, bestMaskA = -1, bestMaskB = -1;
      var bPtr = 0;
      for (var qi = 0; qi < aIdx.length; qi++) {
        var a2 = aIdx[qi];
        var Wc = W - SA.ws[a2];
        while (bPtr < bIdx.length && SB.ws[bIdx[bPtr]] <= Wc) {
          var bp = bIdx[bPtr++];
          var vp = volPos(SB.vs[bp]);
          if (vp > 0) bitUpdate(vp, SB.gs[bp], bp);
        }
        var Vc = V - SA.vs[a2];
        var qv = volPos(Vc);
        var qb = qv > 0 ? bitQuery(qv) : { v: -1, arg: -1 };
        var tot = SA.gs[a2] + (qb.arg >= 0 ? qb.v : 0);
        if (tot > bestGold) {
          bestGold = tot; bestMaskA = a2; bestMaskB = qb.arg;
        }
      }
      // the empty B subset is included (mask 0, w=0, v=0), so a negative
      // bestMaskB only happens when even the empty pair lost — impossible.
      var outB = [];
      for (var bit2 = 0; bit2 < B.length; bit2++) {
        if (bestMaskB >= 0 && (bestMaskB & (1 << bit2))) outB.push(B[bit2]);
      }
      var outA = [];
      for (var bit3 = 0; bit3 < A.length; bit3++) {
        if (bestMaskA >= 0 && (bestMaskA & (1 << bit3))) outA.push(A[bit3]);
      }
      var all = outA.concat(outB);
      all.sort(function (p, q) { return p - q; });
      return all;
    }

    // --- Strategy C: Pareto frontier over weight (last resort) ---
    // dpMap[w] = array of Pareto points {v, g, item, src}
    var hist = [];
    var dpMap = {};
    dpMap[0] = [{ v: 0, g: 0, item: -1, src: null }];
    hist.push(dpMap);
    function prune(list) {
      list.sort(function (a, b) { return a.v - b.v || b.g - a.g; });
      var out = [];
      var bestG = -1;
      for (var i3 = 0; i3 < list.length; i3++) {
        if (list[i3].g > bestG) {
          out.push(list[i3]);
          bestG = list[i3].g;
        }
      }
      return out;
    }
    var tC = nowMs();
    for (var it3 = 0; it3 < m; it3++) {
      if (nowMs() - tC > 8000) break;
      var idx3 = usable[it3];
      var wi3 = items[idx3].w, vi3 = items[idx3].v, gi3 = items[idx3].gold;
      var keys = Object.keys(dpMap).map(Number);
      var additions = {};
      for (var ki = 0; ki < keys.length; ki++) {
        var wk = keys[ki];
        if (wk + wi3 > W) continue;
        var src = dpMap[wk];
        var dstW = wk + wi3;
        if (!additions[dstW]) additions[dstW] = [];
        var dst = additions[dstW];
        for (var pj = 0; pj < src.length; pj++) {
          var nv3 = src[pj].v + vi3;
          if (nv3 > V) continue; // never exceed the volume capacity
          dst.push({ v: nv3, g: src[pj].g + gi3, item: it3, src: src[pj] });
        }
      }
      var nextMap = {};
      for (var wk2 in dpMap) nextMap[wk2] = dpMap[wk2];
      for (var ak in additions) {
        var merged = (dpMap[ak] || []).concat(additions[ak]);
        nextMap[ak] = prune(merged);
      }
      dpMap = nextMap;
      hist.push(dpMap);
    }
    // best final point
    var bestPoint = null;
    for (var wk3 in dpMap) {
      var pts = dpMap[wk3];
      for (var pj2 = 0; pj2 < pts.length; pj2++) {
        if (pts[pj2].v > V) continue;
        if (!bestPoint || pts[pj2].g > bestPoint.g) bestPoint = pts[pj2];
      }
    }
    var chosen3 = [];
    var layer = hist.length - 1;
    var pt = bestPoint;
    while (pt && pt.item >= 0 && layer > 0) {
      chosen3.push(usable[pt.item]);
      pt = pt.src;
      layer--;
    }
    chosen3.reverse();
    return chosen3;
  }

  /* ======================================================================
   * Public entry point
   * ==================================================================== */

  function crack(lock) {
    if (!lock || typeof lock !== "object") {
      throw new Error("crack: expected a lock object");
    }
    switch (lock.type) {
      case "keypad": return solveKeypad(lock);
      case "cipher": return solveCipher(lock);
      case "dials": return solveDials(lock);
      case "picture": return solvePicture(lock);
      case "lasers": return solveLasers(lock);
      case "guards": return solveGuards(lock);
      case "crates": return solveCrates(lock);
      case "loot": return solveLoot(lock);
      default:
        throw new Error("crack: unknown lock type: " + lock.type);
    }
  }

  global.crack = crack;

})(typeof globalThis !== "undefined" ? globalThis : this);
