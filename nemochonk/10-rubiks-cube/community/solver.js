/* A self-contained Rubik's Cube solver.  This is deliberately a classic script. */
(function () {
  'use strict';

  var FACE_NAMES = 'URFDLB';
  var SOLVED = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB';
  var CORNER_NAMES = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
  var EDGE_NAMES = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

  function fi(face, number) {
    return FACE_NAMES.indexOf(face) * 9 + number - 1;
  }

  // The facelet order is the one used by the usual cubie representation.  In
  // particular, U is viewed with B at the top and D with F at the top.
  var cornerFacelet = [
    [fi('U', 9), fi('R', 1), fi('F', 3)],
    [fi('U', 7), fi('F', 1), fi('L', 3)],
    [fi('U', 1), fi('L', 1), fi('B', 3)],
    [fi('U', 3), fi('B', 1), fi('R', 3)],
    [fi('D', 3), fi('F', 9), fi('R', 7)],
    [fi('D', 1), fi('L', 9), fi('F', 7)],
    [fi('D', 7), fi('B', 9), fi('L', 7)],
    [fi('D', 9), fi('R', 9), fi('B', 7)]
  ];
  var edgeFacelet = [
    [fi('U', 6), fi('R', 2)],
    [fi('U', 8), fi('F', 2)],
    [fi('U', 4), fi('L', 2)],
    [fi('U', 2), fi('B', 2)],
    [fi('D', 6), fi('R', 8)],
    [fi('D', 2), fi('F', 8)],
    [fi('D', 4), fi('L', 8)],
    [fi('D', 8), fi('B', 8)],
    [fi('F', 6), fi('R', 4)],
    [fi('F', 4), fi('L', 6)],
    [fi('B', 6), fi('L', 4)],
    [fi('B', 4), fi('R', 6)]
  ];

  var faceDefs = [
    { n: [0, 1, 0], r: [1, 0, 0], u: [0, 0, -1], axis: 1, sign: 1 },  // U
    { n: [1, 0, 0], r: [0, 0, -1], u: [0, 1, 0], axis: 0, sign: 1 },  // R
    { n: [0, 0, 1], r: [1, 0, 0], u: [0, 1, 0], axis: 2, sign: 1 },  // F
    { n: [0, -1, 0], r: [1, 0, 0], u: [0, 0, 1], axis: 1, sign: -1 }, // D
    { n: [-1, 0, 0], r: [0, 0, 1], u: [0, 1, 0], axis: 0, sign: -1 }, // L
    { n: [0, 0, -1], r: [-1, 0, 0], u: [0, 1, 0], axis: 2, sign: -1 }  // B
  ];

  function add3(a, b, c) {
    return [a[0] + b[0] + c[0], a[1] + b[1] + c[1], a[2] + b[2] + c[2]];
  }
  function scale3(a, s) {
    return [a[0] * s, a[1] * s, a[2] * s];
  }
  function key3(p, n) {
    return p[0] + ',' + p[1] + ',' + p[2] + '|' + n[0] + ',' + n[1] + ',' + n[2];
  }
  function rotateQuarter(v, axis, sign) {
    var x = v[0], y = v[1], z = v[2];
    if (axis === 0) return sign === 1 ? [x, z, -y] : [x, -z, y];
    if (axis === 1) return sign === 1 ? [-z, y, x] : [z, y, -x];
    return sign === 1 ? [y, -x, z] : [-y, x, z];
  }

  // Build the six facelet permutations geometrically.  This avoids having to
  // maintain six separate, easily-misremembered facelet cycle tables.
  var faceletKey = new Map();
  var faceletPosition = new Array(54);
  var faceletNormal = new Array(54);
  var f, r, c, p, n, idx;
  for (f = 0; f < 6; f++) {
    var def = faceDefs[f];
    for (r = 0; r < 3; r++) {
      for (c = 0; c < 3; c++) {
        idx = f * 9 + r * 3 + c;
        p = add3(def.n, scale3(def.r, c - 1), scale3(def.u, 1 - r));
        n = def.n.slice();
        faceletPosition[idx] = p;
        faceletNormal[idx] = n;
        faceletKey.set(key3(p, n), idx);
      }
    }
  }
  var basicFaceletMoves = [];
  for (f = 0; f < 6; f++) {
    var map = new Int16Array(54);
    var fd = faceDefs[f];
    for (idx = 0; idx < 54; idx++) {
      if (faceletPosition[idx][fd.axis] === fd.sign) {
        var np = rotateQuarter(faceletPosition[idx], fd.axis, fd.sign);
        var nn = rotateQuarter(faceletNormal[idx], fd.axis, fd.sign);
        map[idx] = faceletKey.get(key3(np, nn));
      } else {
        map[idx] = idx;
      }
    }
    basicFaceletMoves.push(map);
  }

  function turnFacelets(facelets, map) {
    var out = new Array(54);
    for (var i = 0; i < 54; i++) out[map[i]] = facelets[i];
    return out;
  }

  var solvedFacelets = SOLVED.split('');
  var cornerMaskToIndex = new Int8Array(64);
  var edgeMaskToIndex = new Int8Array(64);
  for (var i = 0; i < 64; i++) {
    cornerMaskToIndex[i] = -1;
    edgeMaskToIndex[i] = -1;
  }
  var cornerReference = new Array(8);
  var edgeReference = new Array(12);
  var cornerMasks = new Array(8);
  var edgeMasks = new Array(12);
  for (i = 0; i < 8; i++) {
    var cm = 0;
    for (var k = 0; k < 3; k++) cm |= 1 << FACE_NAMES.indexOf(solvedFacelets[cornerFacelet[i][k]]);
    cornerMasks[i] = cm;
    cornerMaskToIndex[cm] = i;
    cornerReference[i] = FACE_NAMES.indexOf(solvedFacelets[cornerFacelet[i][0]]);
  }
  for (i = 0; i < 12; i++) {
    var em = 0;
    for (k = 0; k < 2; k++) em |= 1 << FACE_NAMES.indexOf(solvedFacelets[edgeFacelet[i][k]]);
    edgeMasks[i] = em;
    edgeMaskToIndex[em] = i;
    edgeReference[i] = FACE_NAMES.indexOf(solvedFacelets[edgeFacelet[i][0]]);
  }

  function parseCube(text) {
    if (typeof text !== 'string' || text.length !== 54) throw new Error('Cube text must contain 54 letters');
    var colors = new Array(54);
    for (var i = 0; i < 54; i++) {
      var color = FACE_NAMES.indexOf(text[i]);
      if (color < 0) throw new Error('Invalid cube letter');
      colors[i] = color;
    }
    var cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
    for (i = 0; i < 8; i++) {
      var cc = [colors[cornerFacelet[i][0]], colors[cornerFacelet[i][1]], colors[cornerFacelet[i][2]]];
      var mask = (1 << cc[0]) | (1 << cc[1]) | (1 << cc[2]);
      var ci = cornerMaskToIndex[mask];
      if (ci < 0) throw new Error('Invalid corner colours');
      cp[i] = ci;
      co[i] = cc.indexOf(cornerReference[ci]);
      if (co[i] < 0) throw new Error('Invalid corner orientation');
    }
    for (i = 0; i < 12; i++) {
      var ec = [colors[edgeFacelet[i][0]], colors[edgeFacelet[i][1]]];
      var emask = (1 << ec[0]) | (1 << ec[1]);
      var ei = edgeMaskToIndex[emask];
      if (ei < 0) throw new Error('Invalid edge colours');
      ep[i] = ei;
      eo[i] = ec[0] === edgeReference[ei] ? 0 : 1;
    }
    return { cp: cp, co: co, ep: ep, eo: eo };
  }

  function stateFromFacelets(facelets) {
    return parseCube(facelets.join(''));
  }

  // For a move, moveCp[i] is the cubie which arrives at position i.  The
  // orientation entries are the orientation added at that destination.
  var moveCp = [], moveCo = [], moveEp = [], moveEo = [];
  var moveNames = [];
  var basicNames = ['U', 'R', 'F', 'D', 'L', 'B'];
  for (f = 0; f < 6; f++) {
    for (var power = 1; power <= 3; power++) {
      var colors = solvedFacelets.slice();
      for (k = 0; k < power; k++) colors = turnFacelets(colors, basicFaceletMoves[f]);
      var st = stateFromFacelets(colors);
      moveCp[f * 3 + power - 1] = st.cp;
      moveCo[f * 3 + power - 1] = st.co;
      moveEp[f * 3 + power - 1] = st.ep;
      moveEo[f * 3 + power - 1] = st.eo;
      moveNames[f * 3 + power - 1] = basicNames[f] + (power === 1 ? '' : power === 2 ? '2' : "'");
    }
  }

  function applyStateMove(state, m) {
    var cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
    var i, src;
    for (i = 0; i < 8; i++) {
      src = moveCp[m][i];
      cp[i] = state.cp[src];
      co[i] = (state.co[src] + moveCo[m][i]) % 3;
    }
    for (i = 0; i < 12; i++) {
      src = moveEp[m][i];
      ep[i] = state.ep[src];
      eo[i] = (state.eo[src] + moveEo[m][i]) & 1;
    }
    return { cp: cp, co: co, ep: ep, eo: eo };
  }

  function solvedState() {
    var cp = [], co = [], ep = [], eo = [];
    for (var i = 0; i < 8; i++) { cp[i] = i; co[i] = 0; }
    for (i = 0; i < 12; i++) { ep[i] = i; eo[i] = 0; }
    return { cp: cp, co: co, ep: ep, eo: eo };
  }

  function faceletsFromState(state) {
    var colors = new Array(54);
    var i, k, cubie;
    for (i = 0; i < 6; i++) colors[i * 9 + 4] = FACE_NAMES[i];
    for (i = 0; i < 8; i++) {
      cubie = state.cp[i];
      for (k = 0; k < 3; k++) {
        // The reference colour is in destination slot co.  Consequently the
        // solved source slot is destination slot minus co (modulo three).
        var sourceSlot = (k - state.co[i] + 3) % 3;
        colors[cornerFacelet[i][k]] = solvedFacelets[cornerFacelet[cubie][sourceSlot]];
      }
    }
    for (i = 0; i < 12; i++) {
      cubie = state.ep[i];
      for (k = 0; k < 2; k++) {
        var sourceSlot2 = (k - state.eo[i] + 2) & 1;
        colors[edgeFacelet[i][k]] = solvedFacelets[edgeFacelet[cubie][sourceSlot2]];
      }
    }
    return colors.join('');
  }

  // Permutation ranking helpers.
  var fact = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
  function rankPerm(a) {
    var n = a.length, rank = 0;
    for (var i = 0; i < n; i++) {
      var smaller = 0;
      for (var j = i + 1; j < n; j++) if (a[j] < a[i]) smaller++;
      rank += smaller * fact[n - i - 1];
    }
    return rank;
  }
  function unrankPerm(rank, n) {
    var a = [], i, j;
    for (i = 0; i < n; i++) a[i] = i;
    var out = new Array(n);
    for (i = 0; i < n; i++) {
      var fct = fact[n - i - 1];
      var q = Math.floor(rank / fct);
      rank -= q * fct;
      out[i] = a[q];
      a.splice(q, 1);
    }
    return out;
  }

  // All four-element subsets of the twelve edge positions, indexed by mask.
  var combinations = [];
  var maskToSlice = new Int16Array(4096);
  for (i = 0; i < 4096; i++) maskToSlice[i] = -1;
  function makeCombinations(start, left, chosen, mask) {
    if (left === 0) {
      maskToSlice[mask] = combinations.length;
      combinations.push({ mask: mask, positions: chosen.slice() });
      return;
    }
    for (var pos = start; pos <= 12 - left; pos++) {
      chosen.push(pos);
      makeCombinations(pos + 1, left - 1, chosen, mask | (1 << pos));
      chosen.pop();
    }
  }
  makeCombinations(0, 4, [], 0);
  // Make the solved UD-slice coordinate zero; all tables use zero as their
  // goal coordinate.  Swapping two entries preserves the 495-value encoding.
  var combinationSwap = combinations[0];
  combinations[0] = combinations[combinations.length - 1];
  combinations[combinations.length - 1] = combinationSwap;
  for (i = 0; i < combinations.length; i++) maskToSlice[combinations[i].mask] = i;

  function sliceOfEp(ep) {
    var mask = 0;
    for (var i = 0; i < 12; i++) if (ep[i] >= 8) mask |= 1 << i;
    return maskToSlice[mask];
  }
  function epForSlice(slice) {
    var ep = new Array(12), normal = 0, middle = 0;
    var selected = combinations[slice].positions;
    for (var i = 0; i < 12; i++) ep[i] = -1;
    for (i = 0; i < 4; i++) ep[selected[i]] = 8 + i;
    for (i = 0; i < 12; i++) if (ep[i] < 0) ep[i] = normal++;
    return ep;
  }

  function encodeCorners(co) {
    var x = 0, sum = 0;
    for (var i = 0; i < 7; i++) { x = x * 3 + co[i]; sum += co[i]; }
    return x;
  }
  function decodeCorners(x) {
    var co = new Array(8), sum = 0, i;
    for (i = 6; i >= 0; i--) { co[i] = x % 3; x = Math.floor(x / 3); sum += co[i]; }
    co[7] = (3 - (sum % 3)) % 3;
    return co;
  }
  function encodeEdges(eo) {
    var x = 0;
    for (var i = 0; i < 11; i++) x = x * 2 + eo[i];
    return x;
  }
  function decodeEdges(x) {
    var eo = new Array(12), sum = 0, i;
    for (i = 10; i >= 0; i--) { eo[i] = x & 1; x >>= 1; sum += eo[i]; }
    eo[11] = sum & 1;
    return eo;
  }

  var coMove, eoMove, sliceMove, cpMove, udMove, slicePermMove;
  var phase1A, phase1B, phase1C, phase2A, phase2B;
  // Moves are generated as quarter, half, inverse within each face:
  // U,U2,U', R,R2,R', ... .  Phase two uses U/D turns and side half-turns.
  var phase2Moves = [0, 1, 2, 9, 10, 11, 13, 4, 7, 16];

  function buildCoordinateTables() {
    var m, x, i;
    coMove = new Uint16Array(2187 * 18);
    eoMove = new Uint16Array(2048 * 18);
    sliceMove = new Uint16Array(495 * 18);
    cpMove = new Uint16Array(40320 * 18);
    udMove = new Uint16Array(40320 * 18);
    slicePermMove = new Uint8Array(24 * 18);
    for (m = 0; m < 18; m++) {
      for (x = 0; x < 2187; x++) {
        var st = solvedState();
        st.co = decodeCorners(x);
        var ns = applyStateMove(st, m);
        coMove[x * 18 + m] = encodeCorners(ns.co);
      }
      for (x = 0; x < 2048; x++) {
        st = solvedState();
        st.eo = decodeEdges(x);
        ns = applyStateMove(st, m);
        eoMove[x * 18 + m] = encodeEdges(ns.eo);
      }
      for (x = 0; x < 495; x++) {
        st = solvedState();
        st.ep = epForSlice(x);
        ns = applyStateMove(st, m);
        sliceMove[x * 18 + m] = sliceOfEp(ns.ep);
      }
      for (x = 0; x < 40320; x++) {
        st = solvedState();
        st.cp = unrankPerm(x, 8);
        ns = applyStateMove(st, m);
        cpMove[x * 18 + m] = rankPerm(ns.cp);
      }
      for (x = 0; x < 40320; x++) {
        st = solvedState();
        st.ep = unrankPerm(x, 8).concat([8, 9, 10, 11]);
        ns = applyStateMove(st, m);
        udMove[x * 18 + m] = rankPerm(ns.ep.slice(0, 8));
      }
      for (x = 0; x < 24; x++) {
        st = solvedState();
        st.ep = [0, 1, 2, 3, 4, 5, 6, 7].concat(unrankPerm(x, 4).map(function (v) { return v + 8; }));
        ns = applyStateMove(st, m);
        slicePermMove[x * 18 + m] = rankPerm(ns.ep.slice(8).map(function (v) { return v - 8; }));
      }
    }
  }

  function makePruningTable(size, components, moves) {
    // components is a list of [name, size].  The table index uses the same
    // order, with the last component varying fastest.
    var table = new Uint8Array(size);
    var queue = new Uint32Array(size);
    var head = 0, tail = 0;
    table[0] = 1; // use 1 for visited, then convert distances to 0-based
    queue[tail++] = 0;
    var coords = new Array(components.length);
    while (head < tail) {
      var index = queue[head++];
      var rem = index, d = table[index] - 1;
      for (var q = components.length - 1; q >= 0; q--) {
        coords[q] = rem % components[q][1];
        rem = Math.floor(rem / components[q][1]);
      }
      for (var mi = 0; mi < moves.length; mi++) {
        var m = moves[mi];
        var ni = 0;
        for (q = 0; q < components.length; q++) {
          var comp = components[q];
          var nv;
          if (comp[0] === 'co') nv = coMove[coords[q] * 18 + m];
          else if (comp[0] === 'eo') nv = eoMove[coords[q] * 18 + m];
          else if (comp[0] === 'slice') nv = sliceMove[coords[q] * 18 + m];
          else if (comp[0] === 'cp') nv = cpMove[coords[q] * 18 + m];
          else if (comp[0] === 'ud') nv = udMove[coords[q] * 18 + m];
          else nv = slicePermMove[coords[q] * 18 + m];
          ni = ni * comp[1] + nv;
        }
        if (table[ni] === 0) {
          table[ni] = d + 2;
          queue[tail++] = ni;
        }
      }
    }
    for (i = 0; i < size; i++) table[i]--;
    return table;
  }

  var initialized = false;
  function initialize() {
    if (initialized) return;
    buildCoordinateTables();
    phase1A = makePruningTable(2187 * 2048, [['co', 2187], ['eo', 2048]],
      Array.from({ length: 18 }, function (_, i) { return i; }));
    phase1B = makePruningTable(2187 * 495, [['co', 2187], ['slice', 495]],
      Array.from({ length: 18 }, function (_, i) { return i; }));
    phase1C = makePruningTable(2048 * 495, [['eo', 2048], ['slice', 495]],
      Array.from({ length: 18 }, function (_, i) { return i; }));
    phase2A = makePruningTable(40320 * 24, [['cp', 40320], ['slicePerm', 24]], phase2Moves);
    phase2B = makePruningTable(40320 * 24, [['ud', 40320], ['slicePerm', 24]], phase2Moves);
    initialized = true;
  }

  function coordsFromState(st) {
    return {
      co: encodeCorners(st.co), eo: encodeEdges(st.eo), slice: sliceOfEp(st.ep),
      cp: rankPerm(st.cp), ud: rankPerm(st.ep.slice(0, 8)),
      slicePerm: rankPerm(st.ep.slice(8).map(function (v) { return v - 8; }))
    };
  }

  function phase1Heuristic(co, eo, slice) {
    var a = phase1A[co * 2048 + eo];
    var b = phase1B[co * 495 + slice];
    var c = phase1C[eo * 495 + slice];
    return a > b ? (a > c ? a : c) : (b > c ? b : c);
  }
  function phase2Heuristic(cp, ud, sp) {
    var a = phase2A[cp * 24 + sp];
    var b = phase2B[ud * 24 + sp];
    return a > b ? a : b;
  }

  function cloneState(state) {
    return { cp: state.cp.slice(), co: state.co.slice(), ep: state.ep.slice(), eo: state.eo.slice() };
  }

  function isSolvedState(state) {
    for (var i = 0; i < 8; i++) if (state.cp[i] !== i || state.co[i] !== 0) return false;
    for (i = 0; i < 12; i++) if (state.ep[i] !== i || state.eo[i] !== 0) return false;
    return true;
  }

  function simplifyMoves(moves) {
    var stack = [];
    for (var i = 0; i < moves.length; i++) {
      var m = moves[i], face = Math.floor(m / 3), power = m % 3 + 1;
      if (stack.length && Math.floor(stack[stack.length - 1] / 3) === face) {
        var previous = stack.pop(), total = (previous % 3 + 1 + power) % 4;
        if (total) stack.push(Math.floor(previous / 3) * 3 + total - 1);
      } else {
        stack.push(m);
      }
    }
    return stack;
  }

  var phase2DfsNodes = 0;
  function phase2Dfs(cp, ud, sp, remaining, lastFace, path, deadline) {
    phase2DfsNodes++;
    if ((phase2DfsNodes & 2047) === 0 && Date.now() > deadline) throw new Error('search timeout');
    var h = phase2Heuristic(cp, ud, sp);
    if (h > remaining) return null;
    if (h === 0) return path.slice();
    if (remaining === 0) return null;

    // Trying the most promising move first substantially reduces the number
    // of nodes without changing the exhaustive IDA* search.
    var choices = [];
    for (var q = 0; q < phase2Moves.length; q++) {
      var m = phase2Moves[q];
      if (Math.floor(m / 3) === lastFace) continue;
      var nc = cpMove[cp * 18 + m], nu = udMove[ud * 18 + m], ns = slicePermMove[sp * 18 + m];
      choices.push({ m: m, cp: nc, ud: nu, sp: ns, h: phase2Heuristic(nc, nu, ns) });
    }
    choices.sort(function (a, b) { return a.h - b.h; });
    for (q = 0; q < choices.length; q++) {
      var choice = choices[q];
      path.push(choice.m);
      var result = phase2Dfs(choice.cp, choice.ud, choice.sp, remaining - 1,
        Math.floor(choice.m / 3), path, deadline);
      if (result) return result;
      path.pop();
    }
    return null;
  }

  function phase2Solve(start, maxDepth, deadline) {
    var h = phase2Heuristic(start.cp, start.ud, start.slicePerm);
    for (var limit = h; limit <= maxDepth; limit++) {
      var result = phase2Dfs(start.cp, start.ud, start.slicePerm, limit, -1, [], deadline);
      if (result) return result;
    }
    return null;
  }

  var phase1DfsNodes = 0;
  function phase1Dfs(co, eo, slice, remaining, lastFace, path, initial, maxTotal, deadline, best) {
    phase1DfsNodes++;
    if ((phase1DfsNodes & 1023) === 0 && Date.now() > deadline) throw new Error('search timeout');
    var h = phase1Heuristic(co, eo, slice);
    if (h > remaining) return false;
    if (h === 0) {
      var st = cloneState(initial);
      for (var i = 0; i < path.length; i++) st = applyStateMove(st, path[i]);
      var coords = coordsFromState(st);
      var p2 = phase2Solve(coords, maxTotal - path.length, deadline);
      if (p2) {
        best.solution = simplifyMoves(path.concat(p2));
        return true;
      }
      // Continue through a phase-one goal as well.  This is needed for the
      // occasional short solution whose phase-one path visits that goal twice.
    }
    if (remaining === 0) return false;
    var choices = [];
    for (var m = 0; m < 18; m++) {
      if (Math.floor(m / 3) === lastFace) continue;
      var nc = coMove[co * 18 + m], ne = eoMove[eo * 18 + m], ns = sliceMove[slice * 18 + m];
      choices.push({ m: m, co: nc, eo: ne, slice: ns, h: phase1Heuristic(nc, ne, ns) });
    }
    choices.sort(function (a, b) { return a.h - b.h; });
    for (var q = 0; q < choices.length; q++) {
      var choice = choices[q];
      path.push(choice.m);
      if (phase1Dfs(choice.co, choice.eo, choice.slice, remaining - 1,
        Math.floor(choice.m / 3), path, initial, maxTotal, deadline, best)) return true;
      path.pop();
    }
    return false;
  }

  function phase1Solve(initial, start, maxTotal, deadline) {
    var h = phase1Heuristic(start.co, start.eo, start.slice);
    var best = { solution: null };
    var maxPhase1 = Math.min(12, maxTotal);
    for (var limit = h; limit <= maxPhase1; limit++) {
      var found = phase1Dfs(start.co, start.eo, start.slice, limit, -1, [],
        initial, maxTotal, deadline, best);
      if (found) return best.solution;
    }
    return null;
  }

  function solveCube(text) {
    initialize();
    var initial = parseCube(text);
    if (isSolvedState(initial)) return '';
    var start = coordsFromState(initial);
    var deadline = Date.now() + 4000;
    var solution = null;
    function attempt(bound, until) {
      var candidate = null;
      try { candidate = phase1Solve(initial, start, bound, until); }
      catch (error) { return null; }
      if (!candidate) return null;
      var state = cloneState(initial);
      for (var i = 0; i < candidate.length; i++) state = applyStateMove(state, candidate[i]);
      return isSolvedState(state) ? candidate : null;
    }
    // The 22-move pass is both fast and usually near-optimal.  Keep a longer
    // two-phase pass as a safety net for unusually awkward positions.
    solution = attempt(22, Math.min(deadline, Date.now() + 1800));
    if (!solution) solution = attempt(30, deadline);
    // If the first pass found 22 moves, give the tighter pass the remaining
    // time.  A timeout simply preserves the already verified 22-move answer.
    if (solution && solution.length > 21 && Date.now() < deadline - 50) {
      var shorter = attempt(21, deadline);
      if (shorter && shorter.length < solution.length) solution = shorter;
    }
    // A short final pass can prove a 20-move solution on easy positions.  It
    // is capped so it never jeopardises the valid answer already in hand.
    if (solution && solution.length > 20 && Date.now() < deadline - 50) {
      var optimal = attempt(20, Math.min(deadline, Date.now() + 700));
      if (optimal && optimal.length < solution.length) solution = optimal;
    }
    if (!solution) throw new Error('Unable to find a solution within the search limit');
    return solution.map(function (m) { return moveNames[m]; }).join(' ');
  }

  globalThis.solveCube = solveCube;
  // Initialize eagerly so the per-solve deadline does not include table setup.
  initialize();
})();
