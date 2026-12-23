(function () {
  'use strict';

  // ================= Cubie geometry =================
  // Face order: 0=U, 1=R, 2=F, 3=D, 4=L, 5=B
  // Move index: face*3 + turn, turn 0 = clockwise (looking at face),
  //             1 = half turn, 2 = anticlockwise.
  var cornerPos = [
    [1, 1, 1], [-1, 1, 1], [-1, 1, -1], [1, 1, -1],
    [1, -1, 1], [-1, -1, 1], [-1, -1, -1], [1, -1, -1]
  ]; // URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB
  var edgePos = [
    [1, 1, 0], [0, 1, 1], [-1, 1, 0], [0, 1, -1],
    [1, -1, 0], [0, -1, 1], [-1, -1, 0], [0, -1, -1],
    [1, 0, 1], [-1, 0, 1], [-1, 0, -1], [1, 0, -1]
  ]; // UR, UF, UL, UB, DR, DF, DL, DB, FR, FL, BL, BR

  function posKey(p) { return p[0] + ',' + p[1] + ',' + p[2]; }
  var cornerIndex = {}, edgeIndex = {};
  cornerPos.forEach(function (p, i) { cornerIndex[posKey(p)] = i; });
  edgePos.forEach(function (p, i) { edgeIndex[posKey(p)] = i; });

  function inLayer(face, p) {
    switch (face) {
      case 0: return p[1] === 1;   // U
      case 1: return p[0] === 1;   // R
      case 2: return p[2] === 1;   // F
      case 3: return p[1] === -1;  // D
      case 4: return p[0] === -1;  // L
      case 5: return p[2] === -1;  // B
    }
    return false;
  }

  // Rotate a vector by a clockwise quarter turn looking at `face`.
  function rotateCW(face, v) {
    var x = v[0], y = v[1], z = v[2];
    switch (face) {
      case 0: return [-z, y, x];   // U: -90 about y
      case 1: return [x, z, -y];   // R: -90 about x
      case 2: return [y, -x, z];   // F: -90 about z
      case 3: return [z, y, -x];   // D: +90 about y
      case 4: return [x, -z, y];   // L: +90 about x
      case 5: return [-y, x, z];   // B: +90 about z
    }
    return v;
  }

  // Corner orientation from the direction of the cubie's U/D-coloured sticker.
  function cornerOrientation(pos, refDir) {
    // U/D face direction at this position:
    if (refDir[1] !== 0) return 0; // ref on U/D face
    // Cyclic order of the three faces around the diagonal (right-hand rule).
    // x*y*z > 0 : order after U/D face is the Z face, then X face.
    // x*y*z < 0 : order after U/D face is the X face, then Z face.
    if (pos[0] * pos[1] * pos[2] > 0) {
      return refDir[2] !== 0 ? 1 : 2;
    } else {
      return refDir[0] !== 0 ? 1 : 2;
    }
  }

  // Edge orientation from the direction of the cubie's primary sticker
  // (U/D colour for U/D edges, F/B colour for slice edges).
  function edgeOrientation(pos, refDir) {
    if (pos[1] !== 0) return refDir[1] !== 0 ? 0 : 1; // U/D position: axis y
    return refDir[2] !== 0 ? 0 : 1;                    // slice position: axis z
  }

  // ================= Move tables =================
  function buildQuarterTables() {
    var cpMove = [], coMove = [], epMove = [], eoMove = [];
    for (var face = 0; face < 6; face++) {
      var cp = new Array(8), co = new Array(8);
      for (var i = 0; i < 8; i++) { cp[i] = i; co[i] = 0; }
      for (var ci = 0; ci < 8; ci++) {
        if (!inLayer(face, cornerPos[ci])) continue;
        var np = rotateCW(face, cornerPos[ci]);
        var j = cornerIndex[posKey(np)];
        cp[j] = ci;
        co[j] = cornerOrientation(np, rotateCW(face, [0, cornerPos[ci][1], 0]));
      }
      cpMove[face] = cp; coMove[face] = co;
      var ep = new Array(12), eo = new Array(12);
      for (var k = 0; k < 12; k++) { ep[k] = k; eo[k] = 0; }
      for (var ei = 0; ei < 12; ei++) {
        if (!inLayer(face, edgePos[ei])) continue;
        var nep = rotateCW(face, edgePos[ei]);
        var jj = edgeIndex[posKey(nep)];
        ep[jj] = ei;
        var ref;
        if (ei < 8) ref = [0, edgePos[ei][1], 0];       // U/D colour
        else ref = [0, 0, edgePos[ei][2]];              // F/B colour
        eo[jj] = edgeOrientation(nep, rotateCW(face, ref));
      }
      epMove[face] = ep; eoMove[face] = eo;
    }
    return { cp: cpMove, co: coMove, ep: epMove, eo: eoMove };
  }

  function composeMove(Aperm, Aori, Bperm, Bori, mod) {
    var perm = new Array(Aperm.length), ori = new Array(Aperm.length);
    for (var i = 0; i < Aperm.length; i++) {
      perm[i] = Aperm[Bperm[i]];
      ori[i] = (Aori[Bperm[i]] + Bori[i]) % mod;
    }
    return { perm: perm, ori: ori };
  }

  var q = buildQuarterTables();
  var cpMove = [], coMove = [], epMove = [], eoMove = [];
  for (var f = 0; f < 6; f++) {
    var c1 = composeMove(q.cp[f], q.co[f], q.cp[f], q.co[f], 3);
    var c2 = composeMove(c1.perm, c1.ori, q.cp[f], q.co[f], 3);
    cpMove[f * 3] = q.cp[f]; coMove[f * 3] = q.co[f];
    cpMove[f * 3 + 1] = c1.perm; coMove[f * 3 + 1] = c1.ori;
    cpMove[f * 3 + 2] = c2.perm; coMove[f * 3 + 2] = c2.ori;
    var e1 = composeMove(q.ep[f], q.eo[f], q.ep[f], q.eo[f], 2);
    var e2 = composeMove(e1.perm, e1.ori, q.ep[f], q.eo[f], 2);
    epMove[f * 3] = q.ep[f]; eoMove[f * 3] = q.eo[f];
    epMove[f * 3 + 1] = e1.perm; eoMove[f * 3 + 1] = e1.ori;
    epMove[f * 3 + 2] = e2.perm; eoMove[f * 3 + 2] = e2.ori;
  }

  // ================= Pruning tables =================
  var FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
  var POPCNT = new Array(256);
  for (var pc = 0; pc < 256; pc++) {
    var c = 0, t = pc;
    while (t) { c += t & 1; t >>= 1; }
    POPCNT[pc] = c;
  }

  function encodeCo(co) {
    var idx = 0;
    for (var i = 0; i < 7; i++) idx = idx * 3 + co[i];
    return idx;
  }
  function decodeCo(idx) {
    var co = new Array(8);
    for (var i = 6; i >= 0; i--) { co[i] = idx % 3; idx = (idx / 3) | 0; }
    var s = 0;
    for (var k = 0; k < 7; k++) s += co[k];
    co[7] = (3 - (s % 3)) % 3;
    return co;
  }
  function encodeEo(eo) {
    var idx = 0;
    for (var i = 0; i < 11; i++) idx |= (eo[i] << i);
    return idx;
  }
  function decodeEo(idx) {
    var eo = new Array(12), x = 0;
    for (var i = 0; i < 11; i++) { eo[i] = (idx >> i) & 1; x ^= eo[i]; }
    eo[11] = x;
    return eo;
  }

  function buildCoTable() {
    var table = new Uint8Array(2187).fill(255);
    var trans = new Uint16Array(2187 * 18);
    table[0] = 0;
    var queue = [0], head = 0;
    while (head < queue.length) {
      var cur = queue[head++], d = table[cur];
      var co = decodeCo(cur);
      for (var m = 0; m < 18; m++) {
        var nco = new Array(8);
        for (var i = 0; i < 8; i++)
          nco[i] = (co[cpMove[m][i]] + coMove[m][i]) % 3;
        var ni = encodeCo(nco);
        trans[cur * 18 + m] = ni;
        if (table[ni] === 255) { table[ni] = d + 1; queue.push(ni); }
      }
    }
    return { dist: table, trans: trans };
  }
  function buildEoTable() {
    var table = new Uint8Array(2048).fill(255);
    var trans = new Uint16Array(2048 * 18);
    table[0] = 0;
    var queue = [0], head = 0;
    while (head < queue.length) {
      var cur = queue[head++], d = table[cur];
      var eo = decodeEo(cur);
      for (var m = 0; m < 18; m++) {
        var neo = new Array(12);
        for (var i = 0; i < 12; i++)
          neo[i] = (eo[epMove[m][i]] + eoMove[m][i]) % 2;
        var ni = encodeEo(neo);
        trans[cur * 18 + m] = ni;
        if (table[ni] === 255) { table[ni] = d + 1; queue.push(ni); }
      }
    }
    return { dist: table, trans: trans };
  }
  function sliceMaskFromEp(ep) {
    var mask = 0;
    for (var i = 0; i < 12; i++) if (ep[i] >= 8) mask |= (1 << i);
    return mask;
  }
  function buildSliceTable() {
    var table = new Uint8Array(4096).fill(255);
    var trans = new Uint16Array(4096 * 18);
    var start = 0;
    for (var i = 8; i < 12; i++) start |= (1 << i);
    table[start] = 0;
    var queue = [start], head = 0;
    while (head < queue.length) {
      var cur = queue[head++], d = table[cur];
      for (var m = 0; m < 18; m++) {
        var nm = 0;
        for (var i = 0; i < 12; i++)
          if ((cur >> epMove[m][i]) & 1) nm |= (1 << i);
        trans[cur * 18 + m] = nm;
        if (table[nm] === 255) { table[nm] = d + 1; queue.push(nm); }
      }
    }
    return { dist: table, trans: trans };
  }

  function encodePerm8(p) {
    var idx = 0, used = 0;
    for (var i = 0; i < 8; i++) {
      idx += POPCNT[((~used) & ((1 << p[i]) - 1)) & 0xFF] * FACT[7 - i];
      used |= (1 << p[i]);
    }
    return idx;
  }
  function decodePerm8(idx) {
    var avail = [0, 1, 2, 3, 4, 5, 6, 7], out = new Array(8);
    for (var i = 0; i < 8; i++) {
      var cnt = Math.floor(idx / FACT[7 - i]);
      idx %= FACT[7 - i];
      out[i] = avail.splice(cnt, 1)[0];
    }
    return out;
  }
  function encodePerm4(p) {
    var idx = 0, used = 0;
    for (var i = 0; i < 4; i++) {
      idx += POPCNT[((~used) & ((1 << p[i]) - 1)) & 0xF] * FACT[3 - i];
      used |= (1 << p[i]);
    }
    return idx;
  }
  function decodePerm4(idx) {
    var avail = [0, 1, 2, 3], out = new Array(4);
    for (var i = 0; i < 4; i++) {
      var cnt = Math.floor(idx / FACT[3 - i]);
      idx %= FACT[3 - i];
      out[i] = avail.splice(cnt, 1)[0];
    }
    return out;
  }
  function encodeEpPhase2(ep) {
    var outer = new Array(8), slice = new Array(4);
    for (var i = 0; i < 8; i++) outer[i] = ep[i];
    for (var j = 0; j < 4; j++) slice[j] = ep[8 + j] - 8;
    return encodePerm8(outer) * 24 + encodePerm4(slice);
  }
  function decodeEpPhase2(idx) {
    var ep = new Array(12);
    var outer = decodePerm8(Math.floor(idx / 24));
    var slice = decodePerm4(idx % 24);
    for (var i = 0; i < 8; i++) ep[i] = outer[i];
    for (var j = 0; j < 4; j++) ep[8 + j] = slice[j] + 8;
    return ep;
  }

  var PHASE2_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16]; // U, D, R2, L2, F2, B2
  var PHASE2_MOVE_INDEX = {};
  PHASE2_MOVES.forEach(function (m, i) { PHASE2_MOVE_INDEX[m] = i; });

  function buildCpTable() {
    var table = new Uint8Array(40320).fill(255);
    var trans = new Uint16Array(40320 * PHASE2_MOVES.length);
    table[0] = 0;
    var queue = [0], head = 0;
    while (head < queue.length) {
      var cur = queue[head++], d = table[cur];
      var cp = decodePerm8(cur);
      for (var mi = 0; mi < PHASE2_MOVES.length; mi++) {
        var m = PHASE2_MOVES[mi], ncp = new Array(8);
        for (var i = 0; i < 8; i++) ncp[i] = cp[cpMove[m][i]];
        var ni = encodePerm8(ncp);
        trans[cur * PHASE2_MOVES.length + mi] = ni;
        if (table[ni] === 255) { table[ni] = d + 1; queue.push(ni); }
      }
    }
    return { dist: table, trans: trans };
  }
  function buildEpTable() {
    var table = new Uint8Array(40320 * 24).fill(255);
    var trans = new Uint32Array(40320 * 24 * PHASE2_MOVES.length);
    table[0] = 0;
    var queue = [0], head = 0;
    while (head < queue.length) {
      var cur = queue[head++], d = table[cur];
      var ep = decodeEpPhase2(cur);
      for (var mi = 0; mi < PHASE2_MOVES.length; mi++) {
        var m = PHASE2_MOVES[mi], nep = new Array(12);
        for (var i = 0; i < 12; i++) nep[i] = ep[epMove[m][i]];
        var ni = encodeEpPhase2(nep);
        trans[cur * PHASE2_MOVES.length + mi] = ni;
        if (table[ni] === 255) { table[ni] = d + 1; queue.push(ni); }
      }
    }
    return { dist: table, trans: trans };
  }

  var _co = buildCoTable(), _eo = buildEoTable(), _sl = buildSliceTable();
  var _cp = buildCpTable(), _ep = buildEpTable();
  var coTable = _co.dist, coTrans = _co.trans;
  var eoTable = _eo.dist, eoTrans = _eo.trans;
  var sliceTable = _sl.dist, sliceTrans = _sl.trans;
  var cpTable = _cp.dist, cpTrans = _cp.trans;
  var epTable = _ep.dist, epTrans = _ep.trans;

  // ================= Facelet <-> cubie =================
  function axisLetter(v) {
    if (v[0] === 1) return 'R';
    if (v[0] === -1) return 'L';
    if (v[1] === 1) return 'U';
    if (v[1] === -1) return 'D';
    if (v[2] === 1) return 'F';
    return 'B';
  }
  // Facelet definitions in the required order.
  var faceletsDef = [];
  (function () {
    var r, c;
    for (r = 0; r < 3; r++) for (c = 0; c < 3; c++)
      faceletsDef.push({ pos: [c - 1, 1, -1 + r], n: [0, 1, 0] });      // U
    for (r = 0; r < 3; r++) for (c = 0; c < 3; c++)
      faceletsDef.push({ pos: [1, 1 - r, 1 - c], n: [1, 0, 0] });       // R
    for (r = 0; r < 3; r++) for (c = 0; c < 3; c++)
      faceletsDef.push({ pos: [c - 1, 1 - r, 1], n: [0, 0, 1] });       // F
    for (r = 0; r < 3; r++) for (c = 0; c < 3; c++)
      faceletsDef.push({ pos: [c - 1, -1, 1 - r], n: [0, -1, 0] });     // D
    for (r = 0; r < 3; r++) for (c = 0; c < 3; c++)
      faceletsDef.push({ pos: [-1, 1 - r, c - 1], n: [-1, 0, 0] });     // L
    for (r = 0; r < 3; r++) for (c = 0; c < 3; c++)
      faceletsDef.push({ pos: [1 - c, 1 - r, -1], n: [0, 0, -1] });     // B
  })();
  var byPos = {};
  faceletsDef.forEach(function (d, i) {
    var k = posKey(d.pos);
    (byPos[k] = byPos[k] || []).push(i);
  });
  var cornerHomeKey = cornerPos.map(function (p) {
    return [axisLetter([p[0], 0, 0]), axisLetter([0, p[1], 0]), axisLetter([0, 0, p[2]])]
      .sort().join('');
  });
  var edgeHomeKey = edgePos.map(function (p) {
    var letters = [];
    if (p[0] !== 0) letters.push(axisLetter([p[0], 0, 0]));
    if (p[1] !== 0) letters.push(axisLetter([0, p[1], 0]));
    if (p[2] !== 0) letters.push(axisLetter([0, 0, p[2]]));
    return letters.sort().join('');
  });

  function faceletToCubie(s) {
    var cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
    for (var i = 0; i < 8; i++) {
      var fs = byPos[posKey(cornerPos[i])];
      var key = fs.map(function (fi) { return s[fi]; }).sort().join('');
      cp[i] = cornerHomeKey.indexOf(key);
      var refDir = null;
      fs.forEach(function (fi) {
        if (s[fi] === 'U' || s[fi] === 'D') refDir = faceletsDef[fi].n;
      });
      co[i] = cornerOrientation(cornerPos[i], refDir);
    }
    for (var j = 0; j < 12; j++) {
      var fes = byPos[posKey(edgePos[j])];
      var ekey = fes.map(function (fi) { return s[fi]; }).sort().join('');
      ep[j] = edgeHomeKey.indexOf(ekey);
      var primary = null;
      fes.forEach(function (fi) {
        var ch = s[fi];
        if (ep[j] < 8) { if (ch === 'U' || ch === 'D') primary = faceletsDef[fi].n; }
        else { if (ch === 'F' || ch === 'B') primary = faceletsDef[fi].n; }
      });
      eo[j] = edgeOrientation(edgePos[j], primary);
    }
    return { cp: cp, co: co, ep: ep, eo: eo };
  }

  // ---- precomputed move applications for search hot loops ----
  // For each move m: cpSrc[m][i] = source index of cp[i] after applying m,
  // coAdd[m][i] = orientation delta for position i; likewise for edges.
  // Applying a move is then a plain index/copy loop with no table nesting.
  var cpSrc = cpMove, coAdd = coMove, epSrc = epMove, eoAdd = eoMove;
  // Integer-packed phase-1 state: orientations packed in base-3 / base-2
  // (see encodeCo / encodeEo), ep packed in base 12.  Move tables then do
  // the whole state transition with a single lookup and a couple of
  // digit-extraction loops -- no array allocation in the search.
  // CO_T[m][packed] -> new packed corner orientation after move m.
  // EO_T[m][packed] -> new packed edge orientation after move m.
  // The ep state needs no packed table: it is only needed for the slice
  // mask, which already has its own transition table (sliceTrans).
  var CO_T = [], EO_T = [];
  (function () {
    var m, packed, i;
    for (m = 0; m < 18; m++) {
      var arr = new Int32Array(2187);
      for (packed = 0; packed < 2187; packed++) {
        var co = decodeCo(packed), n = 0;
        for (i = 0; i < 7; i++) n = n * 3 + ((co[cpMove[m][i]] + coMove[m][i]) % 3);
        arr[packed] = n;
      }
      CO_T.push(arr);
      var earr = new Int32Array(2048);
      for (packed = 0; packed < 2048; packed++) {
        var eo = decodeEo(packed), en = 0;
        for (i = 0; i < 11; i++) en |= ((eo[epMove[m][i]] + eoMove[m][i]) & 1) << i;
        earr[packed] = en;
      }
      EO_T.push(earr);
    }
  })();

  // ================= Phase 1 IDA* =================
  var _p1 = null; // state: coIdx, eoIdx, mask
  function p1Apply(m) {
    _p1.coIdx = CO_T[m][_p1.coIdx];
    _p1.eoIdx = EO_T[m][_p1.eoIdx];
    _p1.mask = sliceTrans[_p1.mask * 18 + m];
  }
  function p1Heuristic() {
    var h = coTable[_p1.coIdx];
    var h2 = eoTable[_p1.eoIdx];
    if (h2 > h) h = h2;
    var h3 = sliceTable[_p1.mask];
    if (h3 > h) h = h3;
    return h;
  }
  function p1Search(bound, depth, lastFace, path, out) {
    var h = p1Heuristic();
    if (h === 0) { out.found = true; return true; }
    if (depth + h > bound) {
      if (depth + h < out.nextBound) out.nextBound = depth + h;
      return false;
    }
    for (var m = 0; m < 18; m++) {
      var face = (m / 3) | 0;
      if (face === lastFace) continue;
      var savedMask = _p1.mask, savedCoIdx = _p1.coIdx, savedEoIdx = _p1.eoIdx;
      p1Apply(m);
      path.push(m);
      if (p1Search(bound, depth + 1, face, path, out)) return true;
      path.pop();
      _p1.mask = savedMask;
      _p1.coIdx = savedCoIdx; _p1.eoIdx = savedEoIdx;
      if (out.found) return true;
    }
    return false;
  }
  function solvePhase1(cubie) {
    _p1 = {
      mask: sliceMaskFromEp(cubie.ep),
      coIdx: encodeCo(cubie.co), eoIdx: encodeEo(cubie.eo)
    };
    var path = [], out = { found: false, nextBound: Infinity };
    var bound = p1Heuristic();
    while (!out.found) {
      out.nextBound = Infinity;
      p1Search(bound, 0, -1, path, out);
      if (!out.found) {
        if (!isFinite(out.nextBound)) return null;
        bound = out.nextBound;
      }
    }
    return path.slice();
  }

  // ================= Phase 2 IDA* =================
  var _p2 = null; // state: cp, ep, cpIdx, epIdx
  function p2Apply(m) {
    var cp = _p2.cp, ep = _p2.ep;
    var ncp = new Array(8), nep = new Array(12);
    var cs = cpSrc[m], es = epSrc[m];
    for (var i = 0; i < 8; i++) ncp[i] = cp[cs[i]];
    for (var j = 0; j < 12; j++) nep[j] = ep[es[j]];
    _p2.cp = ncp; _p2.ep = nep;
    // Index transitions are taken from the precomputed successor tables
    // (cpTrans / epTrans), keyed by the move's position in PHASE2_MOVES.
    var mi = PHASE2_MOVE_INDEX[m];
    _p2.cpIdx = cpTrans[_p2.cpIdx * PHASE2_MOVES.length + mi];
    _p2.epIdx = epTrans[_p2.epIdx * PHASE2_MOVES.length + mi];
  }
  function p2Heuristic() {
    var h = cpTable[_p2.cpIdx];
    var h2 = epTable[_p2.epIdx];
    return h2 > h ? h2 : h;
  }
  function p2Search(bound, depth, lastFace, path, out) {
    var h = p2Heuristic();
    if (h === 0) { out.found = true; return true; }
    if (depth + h > bound) {
      if (depth + h < out.nextBound) out.nextBound = depth + h;
      return false;
    }
    for (var mi = 0; mi < PHASE2_MOVES.length; mi++) {
      var m = PHASE2_MOVES[mi], face = (m / 3) | 0;
      if (face === lastFace) continue;
      var savedCp = _p2.cp, savedEp = _p2.ep;
      var savedCpIdx = _p2.cpIdx, savedEpIdx = _p2.epIdx;
      p2Apply(m);
      path.push(m);
      if (p2Search(bound, depth + 1, face, path, out)) return true;
      path.pop();
      _p2.cp = savedCp; _p2.ep = savedEp;
      _p2.cpIdx = savedCpIdx; _p2.epIdx = savedEpIdx;
      if (out.found) return true;
    }
    return false;
  }
  function solvePhase2(cubie) {
    // Apply phase 1 moves to cubie's cp/ep to get phase 2 start state.
    var cp = cubie.cp.slice(), ep = cubie.ep.slice();
    for (var i = 0; i < cubie.phase1.length; i++) {
      var m = cubie.phase1[i];
      var ncp = new Array(8), nep = new Array(12);
      for (var a = 0; a < 8; a++) ncp[a] = cp[cpMove[m][a]];
      for (var b = 0; b < 12; b++) nep[b] = ep[epMove[m][b]];
      cp = ncp; ep = nep;
    }
    _p2 = { cp: cp, ep: ep, cpIdx: encodePerm8(cp), epIdx: encodeEpPhase2(ep) };
    var path = [], out = { found: false, nextBound: Infinity };
    var bound = p2Heuristic();
    while (!out.found) {
      out.nextBound = Infinity;
      p2Search(bound, 0, -1, path, out);
      if (!out.found) {
        if (!isFinite(out.nextBound)) return null;
        bound = out.nextBound;
      }
    }
    return path.slice();
  }

  var FACE_LETTERS = 'URFDLB';
  function moveToString(m) {
    var turn = m % 3;
    return FACE_LETTERS[(m / 3) | 0] + (turn === 0 ? '' : turn === 1 ? '2' : "'");
  }

  globalThis.solveCube = function (facelets) {
    if (!facelets || facelets.length !== 54) return '';
    var cubie = faceletToCubie(facelets);
    var solved = true;
    for (var i = 0; i < 8; i++)
      if (cubie.cp[i] !== i || cubie.co[i] !== 0) solved = false;
    for (var j = 0; j < 12; j++)
      if (cubie.ep[j] !== j || cubie.eo[j] !== 0) solved = false;
    if (solved) return '';
    var p1 = solvePhase1(cubie);
    if (!p1) return '';
    cubie.phase1 = p1;
    var p2 = solvePhase2(cubie);
    if (!p2) return '';
    return p1.concat(p2).map(moveToString).join(' ');
  };
})();
