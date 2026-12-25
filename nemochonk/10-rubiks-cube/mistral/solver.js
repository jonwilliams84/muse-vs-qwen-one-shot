/* A self-contained two-phase Rubik's Cube solver.
 * This is deliberately a classic script: loading it creates globalThis.solveCube.
 */
(function () {
  'use strict';

  var FACES = ['U', 'R', 'F', 'D', 'L', 'B'];
  var FACE_NORMALS = [
    [0, 1, 0], [1, 0, 0], [0, 0, 1],
    [0, -1, 0], [-1, 0, 0], [0, 0, -1]
  ];
  // Row and column directions for each face as viewed directly at that face.
  var FACE_ROWS = [
    [0, 0, 1], [0, -1, 0], [0, -1, 0],
    [0, 0, -1], [0, -1, 0], [0, -1, 0]
  ];
  var FACE_COLS = [
    [1, 0, 0], [0, 0, -1], [1, 0, 0],
    [1, 0, 0], [0, 0, 1], [-1, 0, 0]
  ];

  // Kociemba's cubie order, with positions expressed in x/right, y/up, z/front.
  var CORNER_POS = [
    [1, 1, 1], [-1, 1, 1], [-1, 1, -1], [1, 1, -1],
    [1, -1, 1], [-1, -1, 1], [-1, -1, -1], [1, -1, -1]
  ];
  // The two twisted labels are exchanged at these positions. This choice
  // makes the sum of corner orientations invariant modulo three.
  var CORNER_FLIP = [0, 1, 0, 1, 1, 0, 1, 0];
  var EDGE_POS = [
    [1, 1, 0], [0, 1, 1], [-1, 1, 0], [0, 1, -1],
    [1, -1, 0], [0, -1, 1], [-1, -1, 0], [0, -1, -1],
    [1, 0, 1], [-1, 0, 1], [-1, 0, -1], [1, 0, -1]
  ];

  // Moves are grouped by face: clockwise, anticlockwise, half turn.
  var MOVES = [];
  var MOVE_NAMES = [];
  for (var mf = 0; mf < 6; mf++) {
    for (var mt = 0; mt < 3; mt++) {
      MOVES.push({ face: mf, turn: mt });
      MOVE_NAMES.push(FACES[mf] + (mt === 1 ? "'" : mt === 2 ? '2' : ''));
    }
  }
  var PHASE2_MOVES = [0, 1, 2, 9, 10, 11, 5, 14, 8, 17];
  var INVERSE = new Uint8Array(18);
  for (var mi = 0; mi < 18; mi++) {
    var face = MOVES[mi].face, turn = MOVES[mi].turn;
    INVERSE[mi] = face * 3 + (turn === 0 ? 1 : turn === 1 ? 0 : 2);
  }

  var TABLES = null;
  var FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];

  function vkey(v) { return v[0] + ',' + v[1] + ',' + v[2]; }
  function sign(v) { return v < 0 ? -1 : 1; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) {
    return [a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]];
  }
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function scale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
  function sameVec(a, b) { return a[0] === b[0] && a[1] === b[1] && a[2] === b[2]; }

  // A clockwise turn as seen from outside is -90 degrees about the outward normal.
  function rotateVec(v, normal, turn) {
    if (turn === 2) return subtract(scale(normal, 2 * dot(normal, v)), v);
    var d = dot(normal, v);
    var c = cross(normal, v);
    var s = turn === 0 ? -1 : 1;
    return [c[0] * s + normal[0] * d,
      c[1] * s + normal[1] * d,
      c[2] * s + normal[2] * d];
  }
  function subtract(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }

  function outwardNormals(p) {
    var out = [];
    for (var a = 0; a < 3; a++) if (p[a] !== 0) {
      var n = [0, 0, 0]; n[a] = sign(p[a]); out.push(n);
    }
    return out;
  }
  function normalFace(n) {
    if (n[1] === 1) return 0;
    if (n[0] === 1) return 1;
    if (n[2] === 1) return 2;
    if (n[1] === -1) return 3;
    if (n[0] === -1) return 4;
    return 5;
  }
  function cornerReference(p, co) {
    for (var i = 0; i < 8; i++) if (sameVec(p, CORNER_POS[i]) && CORNER_FLIP[i]) {
      co = co === 0 ? 0 : 3 - co;
      break;
    }
    if (co === 0) return [0, sign(p[1]), 0];
    if (co === 1) return [sign(p[0]), 0, 0];
    return [0, 0, sign(p[2])];
  }
  function edgeReference(p) {
    if (p[1] !== 0) return [0, sign(p[1]), 0];
    return [0, 0, sign(p[2])];
  }
  function edgeOtherReference(p) {
    var ns = outwardNormals(p), r = edgeReference(p);
    for (var i = 0; i < ns.length; i++) if (!sameVec(ns[i], r)) return ns[i];
    return r;
  }
  function cornerOrientationFromDirection(p, d) {
    var co;
    if (sameVec(d, [0, sign(p[1]), 0])) co = 0;
    else if (sameVec(d, [sign(p[0]), 0, 0])) co = 1;
    else co = 2;
    for (var i = 0; i < 8; i++) if (sameVec(p, CORNER_POS[i]) && CORNER_FLIP[i]) {
      co = co === 0 ? 0 : 3 - co;
      break;
    }
    return co;
  }

  function rankPerm(a, n) {
    var rank = 0;
    for (var i = 0; i < n; i++) {
      var smaller = 0;
      for (var j = i + 1; j < n; j++) if (a[j] < a[i]) smaller++;
      rank += smaller * FACT[n - 1 - i];
    }
    return rank;
  }
  function unrankPerm(rank, n) {
    var available = [], i, j;
    for (i = 0; i < n; i++) available.push(i);
    var out = new Array(n);
    for (i = 0; i < n; i++) {
      var f = FACT[n - 1 - i];
      var k = Math.floor(rank / f);
      rank -= k * f;
      out[i] = available.splice(k, 1)[0];
    }
    return out;
  }

  function buildGeometry() {
    var faceletAt = Object.create(null);
    var faceletPos = new Array(54), faceletNormal = new Array(54);
    for (var f = 0; f < 6; f++) {
      for (var r = 0; r < 3; r++) for (var c = 0; c < 3; c++) {
        var idx = f * 9 + r * 3 + c;
        var p = add(FACE_NORMALS[f], add(scale(FACE_ROWS[f], r - 1), scale(FACE_COLS[f], c - 1)));
        faceletPos[idx] = p;
        faceletNormal[idx] = FACE_NORMALS[f];
        faceletAt[vkey(p) + '|' + vkey(FACE_NORMALS[f])] = idx;
      }
    }

    var moveRotation = new Array(18), moveNormal = new Array(18);
    for (var m = 0; m < 18; m++) {
      moveNormal[m] = FACE_NORMALS[MOVES[m].face];
      moveRotation[m] = MOVES[m].turn;
    }
    function movedPosition(p, m) {
      if (dot(p, moveNormal[m]) !== 1) return p;
      return rotateVec(p, moveNormal[m], moveRotation[m]);
    }
    function positionMap(positions, m) {
      var map = new Array(positions.length), lookup = Object.create(null);
      for (var i = 0; i < positions.length; i++) lookup[vkey(positions[i])] = i;
      for (i = 0; i < positions.length; i++) map[i] = lookup[vkey(movedPosition(positions[i], m))];
      return map;
    }

    var cornerPosMove = new Array(18), edgePosMove = new Array(18);
    var cornerOriMove = new Array(18), edgeOriMove = new Array(18);
    for (m = 0; m < 18; m++) {
      cornerPosMove[m] = positionMap(CORNER_POS, m);
      edgePosMove[m] = positionMap(EDGE_POS, m);
      cornerOriMove[m] = [];
      edgeOriMove[m] = [];
      for (var cp = 0; cp < 8; cp++) {
        cornerOriMove[m][cp] = new Uint8Array(3);
        for (var co = 0; co < 3; co++) {
          var oldPos = CORNER_POS[cp];
          var newIndex = cornerPosMove[m][cp];
          var d = rotateVec(cornerReference(oldPos, co), moveNormal[m], moveRotation[m]);
          if (dot(oldPos, moveNormal[m]) !== 1) d = cornerReference(oldPos, co);
          cornerOriMove[m][cp][co] = cornerOrientationFromDirection(CORNER_POS[newIndex], d);
        }
      }
      for (var ep = 0; ep < 12; ep++) {
        edgeOriMove[m][ep] = new Uint8Array(2);
        for (var eo = 0; eo < 2; eo++) {
          oldPos = EDGE_POS[ep];
          var newEdgeIndex = edgePosMove[m][ep];
          var oldD = eo === 0 ? edgeReference(oldPos) : edgeOtherReference(oldPos);
          d = dot(oldPos, moveNormal[m]) === 1 ? rotateVec(oldD, moveNormal[m], moveRotation[m]) : oldD;
          edgeOriMove[m][ep][eo] = sameVec(d, edgeReference(EDGE_POS[newEdgeIndex])) ? 0 : 1;
        }
      }
    }

    return {
      faceletAt: faceletAt, faceletPos: faceletPos, faceletNormal: faceletNormal,
      cornerPosMove: cornerPosMove, edgePosMove: edgePosMove,
      cornerOriMove: cornerOriMove, edgeOriMove: edgeOriMove
    };
  }

  function buildOrientationMoveTables(g) {
    var coMove = new Uint16Array(6561 * 18);
    var eoMove = new Uint16Array(4096 * 18);
    var coPow = [1, 3, 9, 27, 81, 243, 729, 2187];
    var eoPow = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048];
    var code, m, i;
    for (code = 0; code < 6561; code++) {
      var digits = new Uint8Array(8), x = code;
      for (i = 0; i < 8; i++) { digits[i] = x % 3; x = Math.floor(x / 3); }
      for (m = 0; m < 18; m++) {
        var next = new Uint8Array(8);
        for (i = 0; i < 8; i++) {
          var np = g.cornerPosMove[m][i];
          next[np] = g.cornerOriMove[m][i][digits[i]];
        }
        var nc = 0;
        for (i = 0; i < 8; i++) nc += next[i] * coPow[i];
        coMove[code * 18 + m] = nc;
      }
    }
    for (code = 0; code < 4096; code++) {
      var bits = new Uint8Array(12);
      for (i = 0; i < 12; i++) bits[i] = (code >> i) & 1;
      for (m = 0; m < 18; m++) {
        var nextBits = new Uint8Array(12), ne = 0;
        for (i = 0; i < 12; i++) {
          var nep = g.edgePosMove[m][i];
          nextBits[nep] = g.edgeOriMove[m][i][bits[i]];
        }
        for (i = 0; i < 12; i++) ne += nextBits[i] * eoPow[i];
        eoMove[code * 18 + m] = ne;
      }
    }
    return { coMove: coMove, eoMove: eoMove };
  }

  function buildSliceTable(g) {
    var combos = [], comboIndex = new Int16Array(4096);
    comboIndex.fill(-1);
    for (var a = 0; a < 9; a++) for (var b = a + 1; b < 10; b++)
      for (var c = b + 1; c < 11; c++) for (var d = c + 1; d < 12; d++) {
        var mask = (1 << a) | (1 << b) | (1 << c) | (1 << d);
        comboIndex[mask] = combos.length;
        combos.push([a, b, c, d]);
      }
    var goalMask = (1 << 8) | (1 << 9) | (1 << 10) | (1 << 11);
    var goal = comboIndex[goalMask];
    var move = new Uint16Array(495 * 18);
    for (var code = 0; code < 495; code++) for (var m = 0; m < 18; m++) {
      var mask = 0, ps = combos[code];
      for (var i = 0; i < 4; i++) mask |= 1 << g.edgePosMove[m][ps[i]];
      move[code * 18 + m] = comboIndex[mask];
    }
    return { combos: combos, comboIndex: comboIndex, goal: goal, move: move };
  }

  function buildReducedOrientationTables(full) {
    var coMove = new Uint16Array(2187 * 18);
    var eoMove = new Uint16Array(2048 * 18);
    var i, m, red;
    for (red = 0; red < 2187; red++) {
      var x = red, sum = 0, digits = new Uint8Array(7);
      for (i = 0; i < 7; i++) { digits[i] = x % 3; sum += digits[i]; x = Math.floor(x / 3); }
      var last = (3 - (sum % 3)) % 3;
      var fullCode = red + last * 2187;
      for (m = 0; m < 18; m++) coMove[red * 18 + m] = full.coMove[fullCode * 18 + m] % 2187;
    }
    for (red = 0; red < 2048; red++) {
      var parity = 0, y = red;
      while (y) { parity ^= y & 1; y >>= 1; }
      var fullEdge = red | (parity << 11);
      for (m = 0; m < 18; m++) eoMove[red * 18 + m] = full.eoMove[fullEdge * 18 + m] & 2047;
    }
    return { coMove: coMove, eoMove: eoMove };
  }

  function makePermutationMoveTables(n, moves, positionMaps) {
    var table = new Uint16Array(FACT[n] * moves.length);
    for (var rank = 0; rank < FACT[n]; rank++) {
      var perm = unrankPerm(rank, n);
      for (var k = 0; k < moves.length; k++) {
        var map = positionMaps[k], next = new Array(n);
        for (var i = 0; i < n; i++) next[map[i]] = perm[i];
        table[rank * moves.length + k] = rankPerm(next, n);
      }
    }
    return table;
  }

  function buildPhase2PermutationTables(g) {
    var cpMaps = [], udMaps = [], sliceMaps = [];
    for (var k = 0; k < PHASE2_MOVES.length; k++) {
      var m = PHASE2_MOVES[k];
      cpMaps.push(g.cornerPosMove[m]);
      var ud = new Array(8), sl = new Array(4);
      for (var i = 0; i < 8; i++) ud[i] = g.edgePosMove[m][i];
      for (i = 0; i < 4; i++) sl[i] = g.edgePosMove[m][i + 8] - 8;
      udMaps.push(ud); sliceMaps.push(sl);
    }
    return {
      cp: makePermutationMoveTables(8, PHASE2_MOVES, cpMaps),
      ud: makePermutationMoveTables(8, PHASE2_MOVES, udMaps),
      slice: makePermutationMoveTables(4, PHASE2_MOVES, sliceMaps)
    };
  }

  function bfsAB(coMove, eoMove) {
    var B = 2048, size = 2187 * B;
    var dist = new Uint8Array(size); dist.fill(255);
    var queue = new Uint32Array(size), head = 0, tail = 0;
    dist[0] = 0; queue[tail++] = 0;
    while (head < tail) {
      var index = queue[head++], a = Math.floor(index / B), b = index - a * B;
      var nd = dist[index] + 1, baseA = a * 18, baseB = b * 18;
      for (var m = 0; m < 18; m++) {
        var na = coMove[baseA + m], nb = eoMove[baseB + m], ni = na * B + nb;
        if (dist[ni] === 255) { dist[ni] = nd; queue[tail++] = ni; }
      }
    }
    return dist;
  }
  function bfsAC(coMove, sliceMove, goal) {
    var C = 495, size = 2187 * C;
    var dist = new Uint8Array(size); dist.fill(255);
    var queue = new Uint32Array(size), head = 0, tail = 0;
    dist[goal] = 0; queue[tail++] = goal;
    while (head < tail) {
      var index = queue[head++], a = Math.floor(index / C), c = index - a * C;
      var nd = dist[index] + 1, baseA = a * 18, baseC = c * 18;
      for (var m = 0; m < 18; m++) {
        var na = coMove[baseA + m], nc = sliceMove[baseC + m], ni = na * C + nc;
        if (dist[ni] === 255) { dist[ni] = nd; queue[tail++] = ni; }
      }
    }
    return dist;
  }
  function bfsBC(eoMove, sliceMove, goal) {
    var C = 495, size = 2048 * C;
    var dist = new Uint8Array(size); dist.fill(255);
    var queue = new Uint32Array(size), head = 0, tail = 0;
    dist[goal] = 0; queue[tail++] = goal;
    while (head < tail) {
      var index = queue[head++], b = Math.floor(index / C), c = index - b * C;
      var nd = dist[index] + 1, baseB = b * 18, baseC = c * 18;
      for (var m = 0; m < 18; m++) {
        var nb = eoMove[baseB + m], nc = sliceMove[baseC + m], ni = nb * C + nc;
        if (dist[ni] === 255) { dist[ni] = nd; queue[tail++] = ni; }
      }
    }
    return dist;
  }
  function bfsPhase2(cpMove, udMove, sliceMove, mode) {
    var C = 24, size = mode === 0 ? 40320 * C : 40320 * C;
    var dist = new Uint8Array(size); dist.fill(255);
    var queue = new Uint32Array(size), head = 0, tail = 0;
    dist[0] = 0; queue[tail++] = 0;
    while (head < tail) {
      var index = queue[head++], a = Math.floor(index / C), c = index - a * C;
      var nd = dist[index] + 1, baseA = a * 10, baseC = c * 10;
      for (var k = 0; k < 10; k++) {
        var na, nc, ni;
        if (mode === 0) { // corner permutation + equatorial edge permutation
          na = cpMove[baseA + k]; nc = sliceMove[baseC + k];
        } else { // U/D edge permutation + equatorial edge permutation
          na = udMove[baseA + k]; nc = sliceMove[baseC + k];
        }
        ni = na * C + nc;
        if (dist[ni] === 255) { dist[ni] = nd; queue[tail++] = ni; }
      }
    }
    return dist;
  }

  function initialize() {
    if (TABLES) return TABLES;
    var g = buildGeometry();
    var fullOrientation = buildOrientationMoveTables(g);
    var slice = buildSliceTable(g);
    var reduced = buildReducedOrientationTables(fullOrientation);
    var phase2 = buildPhase2PermutationTables(g);
    var pruneAB = bfsAB(reduced.coMove, reduced.eoMove);
    var pruneAC = bfsAC(reduced.coMove, slice.move, slice.goal);
    var pruneBC = bfsBC(reduced.eoMove, slice.move, slice.goal);
    var pruneCPSlice = bfsPhase2(phase2.cp, phase2.ud, phase2.slice, 0);
    var pruneUDSlice = bfsPhase2(phase2.cp, phase2.ud, phase2.slice, 1);
    TABLES = {
      g: g, slice: slice, reduced: reduced, phase2: phase2,
      pruneAB: pruneAB, pruneAC: pruneAC, pruneBC: pruneBC,
      pruneCPSlice: pruneCPSlice, pruneUDSlice: pruneUDSlice
    };
    return TABLES;
  }

  function stickerMapForPosition(text, g, p) {
    var ns = outwardNormals(p), result = [];
    for (var i = 0; i < ns.length; i++) {
      var idx = g.faceletAt[vkey(p) + '|' + vkey(ns[i])];
      result.push({ normal: ns[i], color: text[idx] });
    }
    return result;
  }
  function colorSet(stickers) {
    return stickers.map(function (s) { return s.color; }).sort().join('');
  }
  function homeCornerMap() {
    var map = Object.create(null);
    for (var i = 0; i < 8; i++) {
      var colors = outwardNormals(CORNER_POS[i]).map(normalFace).map(function (f) { return FACES[f]; }).sort().join('');
      map[colors] = i;
    }
    return map;
  }
  function homeEdgeMap() {
    var map = Object.create(null);
    for (var i = 0; i < 12; i++) {
      var colors = outwardNormals(EDGE_POS[i]).map(normalFace).map(function (f) { return FACES[f]; }).sort().join('');
      map[colors] = i;
    }
    return map;
  }

  function stateFromFacelets(text) {
    var g = TABLES.g;
    var corners = homeCornerMap(), edges = homeEdgeMap();
    var st = { cp: new Array(8), co: new Array(8), ep: new Array(12), eo: new Array(12) };
    var i, p, stickers, home, udColor, sticker;
    for (i = 0; i < 8; i++) {
      p = CORNER_POS[i]; stickers = stickerMapForPosition(text, g, p);
      home = corners[colorSet(stickers)];
      if (home === undefined) throw new Error('Invalid cube facelets');
      st.cp[i] = home;
      udColor = CORNER_POS[home][1] === 1 ? 'U' : 'D';
      for (var j = 0; j < stickers.length; j++) if (stickers[j].color === udColor) sticker = stickers[j];
      st.co[i] = cornerOrientationFromDirection(p, sticker.normal);
    }
    for (i = 0; i < 12; i++) {
      p = EDGE_POS[i]; stickers = stickerMapForPosition(text, g, p);
      home = edges[colorSet(stickers)];
      if (home === undefined) throw new Error('Invalid cube facelets');
      st.ep[i] = home;
      var primary = home < 8 ? (EDGE_POS[home][1] === 1 ? 'U' : 'D')
        : (EDGE_POS[home][2] === 1 ? 'F' : 'B');
      for (j = 0; j < stickers.length; j++) if (stickers[j].color === primary) sticker = stickers[j];
      st.eo[i] = sameVec(sticker.normal, edgeReference(p)) ? 0 : 1;
    }
    return st;
  }

  function orientationCodes(st) {
    var co = 0, eo = 0, i;
    for (i = 0; i < 8; i++) co += st.co[i] * [1, 3, 9, 27, 81, 243, 729, 2187][i];
    for (i = 0; i < 12; i++) eo += st.eo[i] * (1 << i);
    return { co: co, eo: eo };
  }
  function sliceCodeFromState(st, slice) {
    var positions = [];
    for (var p = 0; p < 12; p++) if (st.ep[p] >= 8) positions.push(p);
    positions.sort(function (a, b) { return a - b; });
    var mask = 0;
    for (var i = 0; i < 4; i++) mask |= 1 << positions[i];
    return slice.comboIndex[mask];
  }

  function applyFullMove(st, m, g) {
    var cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
    var i, np;
    for (i = 0; i < 8; i++) {
      np = g.cornerPosMove[m][i]; cp[np] = st.cp[i]; co[np] = g.cornerOriMove[m][i][st.co[i]];
    }
    for (i = 0; i < 12; i++) {
      np = g.edgePosMove[m][i]; ep[np] = st.ep[i]; eo[np] = g.edgeOriMove[m][i][st.eo[i]];
    }
    return { cp: cp, co: co, ep: ep, eo: eo };
  }
  function replay(initial, path, g) {
    var st = { cp: initial.cp.slice(), co: initial.co.slice(), ep: initial.ep.slice(), eo: initial.eo.slice() };
    for (var i = 0; i < path.length; i++) st = applyFullMove(st, path[i], g);
    return st;
  }
  function isSolvedState(st) {
    for (var i = 0; i < 8; i++) if (st.cp[i] !== i || st.co[i] !== 0) return false;
    for (i = 0; i < 12; i++) if (st.ep[i] !== i || st.eo[i] !== 0) return false;
    return true;
  }
  function isG1State(st) {
    for (var i = 0; i < 8; i++) if (st.co[i] !== 0) return false;
    for (i = 0; i < 12; i++) if (st.eo[i] !== 0) return false;
    for (i = 8; i < 12; i++) if (st.ep[i] < 8) return false;
    return true;
  }

  function phase1Heuristic(a, b, c, t) {
    var x = t.pruneAB[a * 2048 + b];
    var y = t.pruneAC[a * 495 + c];
    var z = t.pruneBC[b * 495 + c];
    return x > y ? (x > z ? x : z) : (y > z ? y : z);
  }
  function phase2Heuristic(cp, ud, slice, t) {
    var x = t.pruneCPSlice[cp * 24 + slice];
    var y = t.pruneUDSlice[ud * 24 + slice];
    return x > y ? x : y;
  }

  function redundantMove(last, m) {
    if (last < 0) return false;
    var lf = Math.floor(last / 3), f = Math.floor(m / 3);
    if (lf === f) return true;
    var opposite = (lf === 0 && f === 3) || (lf === 3 && f === 0) ||
      (lf === 1 && f === 4) || (lf === 4 && f === 1) ||
      (lf === 2 && f === 5) || (lf === 5 && f === 2);
    return opposite && f < lf;
  }

  function makeContext(deadline, nodeLimit) {
    return { deadline: deadline, nodeLimit: nodeLimit || 1000000000, nodes: 0, aborted: false };
  }
  function checkContext(ctx) {
    if (ctx.aborted) return true;
    if ((ctx.nodes & 2047) === 0 && (ctx.nodes >= ctx.nodeLimit || Date.now() > ctx.deadline)) {
      ctx.aborted = true; return true;
    }
    return false;
  }

  // The scratch arrays avoid allocating a child list at every search node.
  var childMove = new Int16Array(18 * 64), childScore = new Int16Array(18 * 64);
  var childA = new Int16Array(18 * 64), childB = new Int16Array(18 * 64), childC = new Int16Array(18 * 64);

  function phase1DFS(a, b, c, remaining, path, last, ctx, t, onGoal) {
    ctx.nodes++;
    if (checkContext(ctx)) return false;
    if (a === 0 && b === 0 && c === t.slice.goal) {
      return onGoal(path.slice()) === true;
    }
    if (remaining === 0) return false;
    var h = phase1Heuristic(a, b, c, t);
    if (h > remaining) return false;
    var count = 0, m, na, nb, nc, nh;
    var slot = path.length * 18;
    for (m = 0; m < 18; m++) {
      if (redundantMove(last, m)) continue;
      na = t.reduced.coMove[a * 18 + m];
      nb = t.reduced.eoMove[b * 18 + m];
      nc = t.slice.move[c * 18 + m];
      nh = phase1Heuristic(na, nb, nc, t);
      if (nh > remaining - 1) continue;
      var pos = count++;
      while (pos > 0 && childScore[slot + pos - 1] > nh) {
        childScore[slot + pos] = childScore[slot + pos - 1]; childMove[slot + pos] = childMove[slot + pos - 1];
        childA[slot + pos] = childA[slot + pos - 1]; childB[slot + pos] = childB[slot + pos - 1]; childC[slot + pos] = childC[slot + pos - 1];
        pos--;
      }
      childScore[slot + pos] = nh; childMove[slot + pos] = m; childA[slot + pos] = na; childB[slot + pos] = nb; childC[slot + pos] = nc;
    }
    for (var i = 0; i < count; i++) {
      var cm = childMove[slot + i], ca = childA[slot + i], cb = childB[slot + i], cc = childC[slot + i];
      path.push(cm);
      if (phase1DFS(ca, cb, cc, remaining - 1, path, cm, ctx, t, onGoal)) return true;
      path.pop();
      if (ctx.aborted) return false;
    }
    return false;
  }

  var p2ChildMove = new Int16Array(10 * 64), p2ChildScore = new Int16Array(10 * 64);
  var p2ChildCp = new Uint16Array(10 * 64), p2ChildUd = new Uint16Array(10 * 64), p2ChildSlice = new Uint8Array(10 * 64);
  function phase2DFS(cp, ud, slice, remaining, path, last, ctx, t) {
    ctx.nodes++;
    if (checkContext(ctx)) return false;
    if (cp === 0 && ud === 0 && slice === 0) return true;
    if (remaining === 0) return false;
    var h = phase2Heuristic(cp, ud, slice, t);
    if (h > remaining) return false;
    var count = 0, k, m, nc, nu, ns, nh;
    var slot = path.length * 10;
    for (k = 0; k < 10; k++) {
      m = PHASE2_MOVES[k];
      if (redundantMove(last, m)) continue;
      nc = t.phase2.cp[cp * 10 + k]; nu = t.phase2.ud[ud * 10 + k]; ns = t.phase2.slice[slice * 10 + k];
      nh = phase2Heuristic(nc, nu, ns, t);
      if (nh > remaining - 1) continue;
      var pos = count++;
      while (pos > 0 && p2ChildScore[slot + pos - 1] > nh) {
        p2ChildScore[slot + pos] = p2ChildScore[slot + pos - 1]; p2ChildMove[slot + pos] = p2ChildMove[slot + pos - 1];
        p2ChildCp[slot + pos] = p2ChildCp[slot + pos - 1]; p2ChildUd[slot + pos] = p2ChildUd[slot + pos - 1]; p2ChildSlice[slot + pos] = p2ChildSlice[slot + pos - 1];
        pos--;
      }
      p2ChildScore[slot + pos] = nh; p2ChildMove[slot + pos] = m; p2ChildCp[slot + pos] = nc; p2ChildUd[slot + pos] = nu; p2ChildSlice[slot + pos] = ns;
    }
    for (var i = 0; i < count; i++) {
      var pm = p2ChildMove[slot + i], pc = p2ChildCp[slot + i], pu = p2ChildUd[slot + i], ps = p2ChildSlice[slot + i];
      path.push(pm);
      if (phase2DFS(pc, pu, ps, remaining - 1, path, pm, ctx, t)) return true;
      path.pop();
      if (ctx.aborted) return false;
    }
    return false;
  }

  function phase2IDA(cp, ud, slice, maxDepth, ctx, t) {
    var start = phase2Heuristic(cp, ud, slice, t);
    if (start === 0) return [];
    for (var depth = start; depth <= maxDepth; depth++) {
      var path = [];
      if (phase2DFS(cp, ud, slice, depth, path, -1, ctx, t)) return path;
      if (ctx.aborted) return null;
    }
    return null;
  }

  function turnAmount(m) { var t = m % 3; return t === 0 ? 1 : t === 1 ? 3 : 2; }
  function moveFromAmount(face, amount) {
    amount = ((amount % 4) + 4) % 4;
    if (amount === 0) return -1;
    return face * 3 + (amount === 1 ? 0 : amount === 2 ? 2 : 1);
  }
  function oppositeFace(a, b) {
    return (a === 0 && b === 3) || (a === 3 && b === 0) ||
      (a === 1 && b === 4) || (a === 4 && b === 1) ||
      (a === 2 && b === 5) || (a === 5 && b === 2);
  }
  function simplifyMoves(input) {
    var a = input.slice(), changed = true, guard = 0;
    while (changed && guard++ < 100) {
      changed = false;
      var out = [];
      for (var i = 0; i < a.length; i++) {
        var m = a[i];
        if (out.length && Math.floor(out[out.length - 1] / 3) === Math.floor(m / 3)) {
          var combined = moveFromAmount(Math.floor(m / 3), turnAmount(out[out.length - 1]) + turnAmount(m));
          out.pop();
          if (combined >= 0) out.push(combined);
          changed = true;
        } else out.push(m);
      }
      a = out;
      for (i = 0; i + 1 < a.length; i++) {
        var f1 = Math.floor(a[i] / 3), f2 = Math.floor(a[i + 1] / 3);
        if (oppositeFace(f1, f2) && f2 < f1) {
          var tmp = a[i]; a[i] = a[i + 1]; a[i + 1] = tmp; changed = true;
        }
      }
    }
    return a;
  }
  function formatMoves(path) { return path.map(function (m) { return MOVE_NAMES[m]; }).join(' '); }

  function solveCube(text) {
    var t = initialize();
    if (typeof text !== 'string' || text.length !== 54 || !/^[URFDLB]{54}$/.test(text)) {
      throw new Error('Cube text must contain 54 U R F D L B letters');
    }
    var initial = stateFromFacelets(text, t.g);
    if (isSolvedState(initial)) return '';
    var codes = orientationCodes(initial);
    // Legal cubes have zero total corner twist and edge flip. The reduced
    // coordinates omit the last digit/bit, which is fixed by those invariants.
    var a = codes.co % 2187, b = codes.eo & 2047;
    var c = sliceCodeFromState(initial, t.slice);
    var deadline = Date.now() + 4000;
    var initialDeadline = Math.min(deadline, Date.now() + 1200);
    var ctx = makeContext(initialDeadline, 10000000);
    var best = null;
    var stopAfterFirst = true;

    function consider(path) {
      if (ctx.aborted) return true;
      var st = replay(initial, path, t.g);
      if (!isG1State(st)) return false;
      var cp = rankPerm(st.cp, 8);
      var ud = rankPerm(st.ep.slice(0, 8), 8);
      var sl = rankPerm(st.ep.slice(8).map(function (x) { return x - 8; }), 4);
      var h2 = phase2Heuristic(cp, ud, sl, t);
      if (best && path.length + h2 >= best.length) return false;
      var maxDepth = best ? best.length - path.length - 1 : 18;
      if (maxDepth < h2) return false;
      var p2ctx = makeContext(ctx.deadline, 3000000);
      var p2 = phase2IDA(cp, ud, sl, maxDepth, p2ctx, t);
      if (!p2) return false;
      var candidate = simplifyMoves(path.concat(p2));
      if (!best || candidate.length < best.length) {
        var check = replay(initial, candidate, t.g);
        if (isSolvedState(check)) best = candidate;
      }
      return stopAfterFirst && !!best;
    }

    var startH = phase1Heuristic(a, b, c, t);
    // First obtain a valid solution, then use the remaining budget to improve it.
    for (var depth = startH; depth <= 12 && !best && !ctx.aborted; depth++) {
      phase1DFS(a, b, c, depth, [], -1, ctx, t, consider);
    }
    if (!best && !ctx.aborted) {
      // A deeper fallback is rarely needed, but keeps the solver total.
      for (depth = 13; depth <= 16 && !best && !ctx.aborted; depth++) {
        phase1DFS(a, b, c, depth, [], -1, ctx, t, consider);
      }
    }
    if (!best) {
      // Use the remaining (not a fresh) budget for the last-resort search.
      ctx = makeContext(deadline, 10000000);
      for (depth = Math.max(1, startH); depth <= 18 && !best && !ctx.aborted; depth++) {
        phase1DFS(a, b, c, depth, [], -1, ctx, t, consider);
      }
    }
    if (best && !ctx.aborted) {
      // A different phase-one state can have a much shorter phase-two tail.
      // Keep the first solution as a fallback, then spend the remaining bounded
      // budget looking for a shorter combination.
      stopAfterFirst = false;
      ctx.deadline = deadline;
      var improveThrough = Math.min(12, best.length - 1);
      for (depth = startH; depth <= improveThrough && !ctx.aborted; depth++) {
        phase1DFS(a, b, c, depth, [], -1, ctx, t, consider);
      }
    }
    if (!best) throw new Error('Solver could not find a solution');
    return formatMoves(best);
  }

  globalThis.solveCube = solveCube;
})();
