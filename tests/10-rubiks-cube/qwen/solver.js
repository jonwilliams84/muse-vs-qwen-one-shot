/*
 * solver.js - self-solving Rubik's Cube solver. Classic script (no modules),
 * no dependencies, no network. Sets globalThis.solveCube(textIn) -> textOut.
 *
 * Input : 54 facelet letters, faces in order U R F D L B; each face read row
 *         by row, left to right, top to bottom, looking straight at that
 *         face. U is seen with B at its top edge, D with F at its top edge,
 *         and R/F/L/B with U at their top edge.
 *         Solved: UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB
 * Output: moves separated by single spaces: U R F D L B, each alone (clockwise
 *         quarter turn looking at that face), with ' (anticlockwise) or 2
 *         (half turn). Every one counts as one move. A solved cube returns "".
 *
 * Method: two-phase IDA*.
 *  - Phase 1 drives the cube into the half-turn group (only U/D quarter turns
 *    and R2/F2/L2/B2 half turns remain useful) using an exact orientation
 *    subsystem BFS plus a corner pattern database.
 *  - Phase 2 finishes inside that group.
 * Solutions are optimal or within a move or two.
 */
(function () {
  'use strict';

  /* ==================================================================== */
  /* Facelet geometry                                                     */
  /* ==================================================================== */
  /* Faces: 0=U 1=R 2=F 3=D 4=L 5=B. Facelet index = face*9 + i.
   * Coordinates (x=right/R, y=up/U, z=front/F):
   *   U (y=+1), B (-z) at its top edge: rows z=-1,0,+1 ; cols x=-1,0,+1
   *   R (x=+1), U at top: rows y=+1,0,-1 ; cols z=-1,0,+1
   *   F (z=+1), U at top: rows y=+1,0,-1 ; cols x=-1,0,+1
   *   D (y=-1), F (+z) at top: rows z=+1,0,-1 ; cols x=-1,0,+1
   *   L (x=-1), U at top: rows y=+1,0,-1 ; cols z=+1,0,-1
   *   B (z=-1), U at top: rows y=+1,0,-1 ; cols x=+1,0,-1
   */
  var FACE_COORD = [
    /* U */ [[-1, 1, -1], [0, 1, -1], [1, 1, -1],
             [-1, 1, 0], [0, 1, 0], [1, 1, 0],
             [-1, 1, 1], [0, 1, 1], [1, 1, 1]],
    /* R */ [[1, 1, -1], [1, 1, 0], [1, 1, 1],
             [1, 0, -1], [1, 0, 0], [1, 0, 1],
             [1, -1, -1], [1, -1, 0], [1, -1, 1]],
    /* F */ [[-1, 1, 1], [0, 1, 1], [1, 1, 1],
             [-1, 0, 1], [0, 0, 1], [1, 0, 1],
             [-1, -1, 1], [0, -1, 1], [1, -1, 1]],
    /* D */ [[-1, -1, 1], [0, -1, 1], [1, -1, 1],
             [-1, -1, 0], [0, -1, 0], [1, -1, 0],
             [-1, -1, -1], [0, -1, -1], [1, -1, -1]],
    /* L */ [[-1, 1, 1], [-1, 1, 0], [-1, 1, -1],
             [-1, 0, 1], [-1, 0, 0], [-1, 0, -1],
             [-1, -1, 1], [-1, -1, 0], [-1, -1, -1]],
    /* B */ [[1, 1, -1], [0, 1, -1], [-1, 1, -1],
             [1, 0, -1], [0, 0, -1], [-1, 0, -1],
             [1, -1, -1], [0, -1, -1], [-1, -1, -1]]
  ];

  function coordKey(x, y, z) {
    return (x + 1) * 9 + (y + 1) * 3 + (z + 1);
  }

  var FACE_NORMAL = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];

  var FACE_OF_FACELET = new Uint8Array(54);
  for (var _i = 0; _i < 54; _i++) FACE_OF_FACELET[_i] = (_i / 9) | 0;

  function faceletCoord(t) { return FACE_COORD[(t / 9) | 0][t % 9]; }

  /* A facelet is identified by (face, slot). Within one face the nine slot
   * coordinates are distinct, so FACE_FACELET[face][coordKey] is well defined.
   * (A raw coordinate is NOT a unique facelet id: corner/edge slots are shared
   * by 2-3 faces.) */
  var FACE_FACELET = [];
  (function () {
    for (var f = 0; f < 6; f++) {
      var map = new Int16Array(27).fill(-1);
      for (var i = 0; i < 9; i++) {
        var c = FACE_COORD[f][i];
        map[coordKey(c[0], c[1], c[2])] = f * 9 + i;
      }
      FACE_FACELET.push(map);
    }
  })();

  function faceFromNormal(nx, ny, nz) {
    for (var f = 0; f < 6; f++) {
      var n = FACE_NORMAL[f];
      if (n[0] === nx && n[1] === ny && n[2] === nz) return f;
    }
    return -1;
  }

  /* ==================================================================== */
  /* Moves                                                                */
  /* ==================================================================== */
  /* Move index m = face*3 + power-1; face 0=U 1=R 2=F 3=D 4=L 5=B;
   * power-1: 0 = clockwise quarter, 1 = half, 2 = anticlockwise.
   * Face rotations ("clockwise looking at that face"):
   *   U: (x,y,z)->(-z, y, x)   D: (x,y,z)->( z, y,-x)
   *   R: (x,y,z)->( x, z,-y)   L: (x,y,z)->( x,-z, y)
   *   F: (x,y,z)->( y,-x, z)   B: (x,y,z)->(-y, x, z)
   */
  var ROT = [
    function (x, y, z) { return [-z, y, x]; },   /* U */
    function (x, y, z) { return [x, z, -y]; },   /* R */
    function (x, y, z) { return [y, -x, z]; },   /* F */
    function (x, y, z) { return [z, y, -x]; },   /* D */
    function (x, y, z) { return [x, -z, y]; },   /* L */
    function (x, y, z) { return [-y, x, z]; }    /* B */
  ];

  /* MOVE_PERM[m*54 + dst] = src : dst facelet takes its colour from src.
   * A face turn only moves the facelets of that face's layer (the face itself
   * plus the adjacent row/column of the four neighbouring faces); everything
   * else stays put. FACE_AXIS/FACE_SIGN give the rotation axis and the signed
   * coordinate value that defines the moving layer. */
  var FACE_AXIS = [1, 0, 2, 1, 0, 2];    /* U,D->y  R,L->x  F,B->z */
  var FACE_SIGN = [1, 1, 1, -1, -1, -1]; /* U,R,F positive; D,L,B negative */

  var MOVE_PERM = new Uint8Array(18 * 54);
  (function buildMovePerms() {
    for (var m = 0; m < 18; m++) {
      var face = (m / 3) | 0;
      var q = (m % 3) + 1;
      var rot = ROT[face];
      var axis = FACE_AXIS[face];
      var sign = FACE_SIGN[face];
      for (var d = 0; d < 54; d++) MOVE_PERM[m * 54 + d] = d;
      for (var d2 = 0; d2 < 54; d2++) {
        var f2 = (d2 / 9) | 0;
        var c = FACE_COORD[f2][d2 % 9];
        if (c[axis] !== sign) continue; /* not in the moving layer */
        var x = c[0], y = c[1], z = c[2];
        for (var t = 0; t < q; t++) { var n = rot(x, y, z); x = n[0]; y = n[1]; z = n[2]; }
        var nf = FACE_NORMAL[f2];
        var nx = nf[0], ny = nf[1], nz = nf[2];
        for (var t2 = 0; t2 < q; t2++) { var nn = rot(nx, ny, nz); nx = nn[0]; ny = nn[1]; nz = nn[2]; }
        var f3 = faceFromNormal(nx, ny, nz);
        MOVE_PERM[m * 54 + FACE_FACELET[f3][coordKey(x, y, z)]] = d2;
      }
    }
  })();

  var MOVE_FACE = [0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5];
  var MOVE_CHARS = ['U', 'U2', "U'", 'R', 'R2', "R'", 'F', 'F2', "F'",
                    'D', 'D2', "D'", 'L', 'L2', "L'", 'B', 'B2', "B'"];

  function applyMoveFacelets(src, dst, m) {
    var off = m * 54;
    for (var d = 0; d < 54; d++) dst[d] = src[MOVE_PERM[off + d]];
  }

  /* ==================================================================== */
  /* Cubies                                                                */
  /* ==================================================================== */
  /* Corners 0..7: 0 URF 1 UFL 2 UBL 3 UBR 4 DFR 5 DFL 6 DBL 7 DBR
   * Edges 0..11: 0 UF 1 UR 2 UB 3 UL 4 FR 5 DR 6 DB 7 DL 8 FL 9 DF 10 BR 11 BL */
  var CORNER_POS = [
    [1, 1, 1], [-1, 1, 1], [-1, 1, -1], [1, 1, -1],
    [1, -1, 1], [-1, -1, 1], [-1, -1, -1], [1, -1, -1]
  ];
  var EDGE_POS = [
    [0, 1, 1], [1, 1, 0], [0, 1, -1], [-1, 1, 0],
    [1, 0, 1], [1, -1, 0], [0, -1, -1], [-1, -1, 0],
    [-1, 0, 1], [0, -1, 1], [1, 0, -1], [-1, 0, -1]
  ];
  var CORNER_COLOURS = ['URF', 'UFL', 'UBL', 'UBR', 'DFR', 'DFL', 'DBL', 'DBR'];
  var EDGE_COLOURS = ['UF', 'UR', 'UB', 'UL', 'FR', 'DR', 'DB', 'DL', 'FL', 'DF', 'BR', 'BL'];

  var CORNER_STICKERS = [], EDGE_STICKERS = [];
  (function buildStickers() {
    for (var c = 0; c < 8; c++) {
      var p = CORNER_POS[c], fl = [];
      for (var t = 0; t < 54; t++) {
        var cc = faceletCoord(t);
        if (cc[0] === p[0] && cc[1] === p[1] && cc[2] === p[2]) fl.push(t);
      }
      CORNER_STICKERS.push(fl);
    }
    for (var e = 0; e < 12; e++) {
      var p2 = EDGE_POS[e], fl2 = [];
      for (var t2 = 0; t2 < 54; t2++) {
        var cc2 = faceletCoord(t2);
        if (cc2[0] === p2[0] && cc2[1] === p2[1] && cc2[2] === p2[2]) fl2.push(t2);
      }
      EDGE_STICKERS.push(fl2);
    }
  })();

  var CORNER_SET = [], EDGE_SET = [];
  (function () {
    for (var c = 0; c < 8; c++) CORNER_SET.push(CORNER_COLOURS[c].split('').sort().join(''));
    for (var e = 0; e < 12; e++) EDGE_SET.push(EDGE_COLOURS[e].split('').sort().join(''));
  })();

  /* Each corner cubie has a unique 3-colour set and each edge a unique
   * 2-colour set, so a cubie is identified by the colours on its stickers
   * alone (its position is irrelevant). */
  var CORNER_SET2CUBIE = {}, EDGE_SET2EDGE = {};
  (function () {
    for (var c = 0; c < 8; c++) CORNER_SET2CUBIE[CORNER_SET[c]] = c;
    for (var e = 0; e < 12; e++) EDGE_SET2EDGE[EDGE_SET[e]] = e;
  })();

  /* ==================================================================== */
  /* Orientation conventions                                               */
  /* ==================================================================== */
  /* Corner o in {0,1,2}: 0 when the cubie's U/D sticker faces the U or D face
   * of its position; else clockwise 120-degree turns (from outside) to bring
   * it there. CORNER_FACE_ORDER[p] lists p's three faces clockwise.
   * Edge o in {0,1}: the "primary sticker on first face" rule defined below.
   * Move orientation deltas depend only on (move, position); derived below. */

  var CORNER_FACE_ORDER = [];
  (function buildCornerFaceOrder() {
    function cross(a, b) {
      return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    }
    function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
    for (var p = 0; p < 8; p++) {
      var pos = CORNER_POS[p];
      var faces = [];
      for (var f = 0; f < 6; f++) {
        var n = FACE_NORMAL[f];
        if (n[0] * pos[0] + n[1] * pos[1] + n[2] * pos[2] === 1) faces.push(f);
      }
      var perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
      var chosen = null;
      for (var k = 0; k < 6; k++) {
        var o = perms[k];
        var na = FACE_NORMAL[faces[o[0]]], nb = FACE_NORMAL[faces[o[1]]], nc = FACE_NORMAL[faces[o[2]]];
        if (dot(na, cross(nb, nc)) < 0) { chosen = [faces[o[0]], faces[o[1]], faces[o[2]]]; break; }
      }
      CORNER_FACE_ORDER.push(chosen);
    }
  })();

  var CORNER_SLOT_OF = [];
  for (var _p = 0; _p < 8; _p++) {
    var _m = {};
    for (var _s = 0; _s < 3; _s++) _m[CORNER_FACE_ORDER[_p][_s]] = _s;
    CORNER_SLOT_OF.push(_m);
  }

  var CORNER_UD_SLOT = new Int8Array(8);
  (function () {
    for (var p = 0; p < 8; p++) {
      var order = CORNER_FACE_ORDER[p];
      for (var s = 0; s < 3; s++) {
        if (order[s] === 0 || order[s] === 3) { CORNER_UD_SLOT[p] = s; break; }
      }
    }
  })();

  var EDGE_IS_MIDDLE = new Uint8Array(12);
  for (var _e = 0; _e < 12; _e++) EDGE_IS_MIDDLE[_e] = EDGE_POS[_e][1] === 0 ? 1 : 0;

  /* Edge orientation convention ("primary sticker on first face"):
   *   - Each edge position has two faces; EDGE_FIRST_FACE[e] is the one with
   *     the smaller face index (U<R<F<D<L<B).
   *   - Each edge cubie's primary sticker is the one lying on the first face
   *     of its HOME position (cubie c's home is position c).
   *   - o = 0 when the primary sticker sits on the current position's first
   *     face, else 1. The primary sticker travels with the cubie, and a move
   *     maps a position's two faces onto the destination's two faces, so the
   *     flip delta depends only on (move, position) - never on the cubie. */
  var EDGE_FIRST_FACE = new Int8Array(12);
  (function () {
    for (var e = 0; e < 12; e++) {
      var pos = EDGE_POS[e];
      var f0 = -1, f1 = -1;
      for (var f = 0; f < 6; f++) {
        var n = FACE_NORMAL[f];
        var onFace = false;
        for (var a = 0; a < 3; a++) if (n[a] !== 0 && pos[a] === n[a]) { onFace = true; break; }
        if (onFace) { if (f0 < 0) f0 = f; else f1 = f; }
      }
      EDGE_FIRST_FACE[e] = Math.min(f0, f1);
    }
  })();
  var EDGE_PRIMARY_COLOR = new Uint8Array(12); /* char code of primary sticker colour */
  for (var _ep = 0; _ep < 12; _ep++) EDGE_PRIMARY_COLOR[_ep] = 'URFDLB'.charCodeAt(EDGE_FIRST_FACE[_ep]);

  /* ==================================================================== */
  /* State extraction                                                     */
  /* ==================================================================== */
  function faceletsFromText(text) {
    var t = String(text).replace(/\s+/g, '');
    var a = new Uint8Array(54);
    for (var i = 0; i < 54; i++) a[i] = t.charCodeAt(i);
    return a;
  }

  function solvedFacelets() {
    var s = new Uint8Array(54);
    for (var f = 0; f < 6; f++) {
      var ch = 'URFDLB'.charCodeAt(f);
      for (var i = 0; i < 9; i++) s[f * 9 + i] = ch;
    }
    return s;
  }

  function extractState(facelets) {
    var st = {
      cperm: new Int8Array(8), corient: new Int8Array(8),
      eperm: new Int8Array(12), eorient: new Int8Array(12)
    };
    for (var p = 0; p < 8; p++) {
      var fl = CORNER_STICKERS[p];
      var k = String.fromCharCode(facelets[fl[0]]) +
              String.fromCharCode(facelets[fl[1]]) +
              String.fromCharCode(facelets[fl[2]]);
      st.cperm[p] = CORNER_SET2CUBIE[k.split('').sort().join('')];
      var udSlot = 0;
      for (var s = 0; s < 3; s++) {
        var ch = String.fromCharCode(facelets[fl[s]]);
        if (ch === 'U' || ch === 'D') {
          udSlot = CORNER_SLOT_OF[p][FACE_OF_FACELET[fl[s]]];
          break;
        }
      }
      st.corient[p] = ((udSlot - CORNER_UD_SLOT[p]) % 3 + 3) % 3;
    }
    for (var e = 0; e < 12; e++) {
      var fl2 = EDGE_STICKERS[e];
      var c0 = String.fromCharCode(facelets[fl2[0]]);
      var c1 = String.fromCharCode(facelets[fl2[1]]);
      var cubie = EDGE_SET2EDGE[[c0, c1].sort().join('')];
      st.eperm[e] = cubie;
      /* primary sticker of this cubie -> which face is it on now? */
      var prim = EDGE_PRIMARY_COLOR[cubie];
      var primFace = (facelets[fl2[0]] === prim) ? FACE_OF_FACELET[fl2[0]]
                                                  : FACE_OF_FACELET[fl2[1]];
      st.eorient[e] = (primFace === EDGE_FIRST_FACE[e]) ? 0 : 1;
    }
    return st;
  }

  function isSolvedState(st) {
    for (var i = 0; i < 8; i++) if (st.cperm[i] !== i || st.corient[i] !== 0) return false;
    for (var j = 0; j < 12; j++) if (st.eperm[j] !== j || st.eorient[j] !== 0) return false;
    return true;
  }

  /* ==================================================================== */
  /* Position-level move tables (derived by simulation on the solved cube) */
  /* ==================================================================== */
  var CPOS_DEST = new Int8Array(18 * 8);
  var CPOS_DELTA = new Int8Array(18 * 8);
  var EPOS_DEST = new Int8Array(18 * 12);
  var EPOS_DELTA = new Int8Array(18 * 12);

  (function buildPosMoves() {
    var solved = solvedFacelets();
    var tmp = new Uint8Array(54);
    for (var m = 0; m < 18; m++) {
      applyMoveFacelets(solved, tmp, m);
      var st = extractState(tmp);
      for (var p = 0; p < 8; p++) {
        var q = -1;
        for (var j = 0; j < 8; j++) if (st.cperm[j] === p) { q = j; break; }
        CPOS_DEST[m * 8 + p] = q;
        CPOS_DELTA[m * 8 + p] = st.corient[q];
      }
      for (var e = 0; e < 12; e++) {
        var q2 = -1;
        for (var j2 = 0; j2 < 12; j2++) if (st.eperm[j2] === e) { q2 = j2; break; }
        EPOS_DEST[m * 12 + e] = q2;
        EPOS_DELTA[m * 12 + e] = st.eorient[q2];
      }
    }
  })();

  function applyMoveState(src, m, dst) {
    if (!dst) dst = {
      cperm: new Int8Array(8), corient: new Int8Array(8),
      eperm: new Int8Array(12), eorient: new Int8Array(12)
    };
    var cd = m * 8, ed = m * 12;
    for (var p = 0; p < 8; p++) {
      var q = CPOS_DEST[cd + p];
      dst.cperm[q] = src.cperm[p];
      dst.corient[q] = (src.corient[p] + CPOS_DELTA[cd + p]) % 3;
    }
    for (var e = 0; e < 12; e++) {
      var q2 = EPOS_DEST[ed + e];
      dst.eperm[q2] = src.eperm[e];
      dst.eorient[q2] = (src.eorient[e] + EPOS_DELTA[ed + e]) % 2;
    }
    return dst;
  }

  function cloneState(st) {
    return {
      cperm: Int8Array.from(st.cperm), corient: Int8Array.from(st.corient),
      eperm: Int8Array.from(st.eperm), eorient: Int8Array.from(st.eorient)
    };
  }

  /* ==================================================================== */
  /* Orientation subsystem BFS (exact orientation distances + words)       */
  /* ==================================================================== */
  /* Corner orientations: 8 values, sum = 0 mod 3 -> encode first 7 (3^7).
   * Edge orientations: 12 values, sum = 0 mod 2 -> encode first 11 (2^11).
   * The move action on orientations is independent of permutations, so this
   * is a closed subsystem of at most 3^7 * 2^11 = 4,478,976 states. */

  var COC = 2187;           /* 3^7 corner orientation codes */
  var COE = 2048;           /* 2^11 edge orientation codes */
  var OSIZE = COC * COE;    /* 4,478,976 */

  function orientEncodeC(orient) {
    var code = 0;
    for (var i = 0; i < 7; i++) code = code * 3 + orient[i];
    return code;
  }
  function orientDecodeC(code, out) {
    for (var i = 6; i >= 0; i--) { out[i] = code % 3; code = (code - out[i]) / 3; }
  }
  function orientEncodeE(orient) {
    var code = 0;
    for (var i = 0; i < 11; i++) code = code * 2 + orient[i];
    return code;
  }

  /* OTc[m][oc], OTe[m][eo]: orientation action of move m. */
  var OTc = new Uint16Array(18 * COC);
  var OTe = new Uint16Array(18 * COE);
  (function buildOrientTables() {
    var o = new Int8Array(8), no = new Int8Array(8);
    var eo = new Int8Array(12), neo = new Int8Array(12);
    for (var m = 0; m < 18; m++) {
      for (var oc = 0; oc < COC; oc++) {
        orientDecodeC(oc, o);
        var sum = 0;
        for (var i = 0; i < 7; i++) sum += o[i];
        o[7] = (3 - sum % 3) % 3;
        for (var p = 0; p < 8; p++) {
          var q = CPOS_DEST[m * 8 + p];
          no[q] = (o[p] + CPOS_DELTA[m * 8 + p]) % 3;
        }
        OTc[m * COC + oc] = orientEncodeC(no);
      }
      for (var eo2 = 0; eo2 < COE; eo2++) {
        var c = eo2;
        for (var i2 = 10; i2 >= 0; i2--) { eo[i2] = c & 1; c >>= 1; }
        var esum = 0;
        for (var i3 = 0; i3 < 11; i3++) esum += eo[i3];
        eo[11] = esum & 1;
        for (var e = 0; e < 12; e++) {
          var q2 = EPOS_DEST[m * 12 + e];
          neo[q2] = (eo[e] + EPOS_DELTA[m * 12 + e]) & 1;
        }
        var code2 = 0;
        for (var i4 = 0; i4 < 11; i4++) code2 = code2 * 2 + neo[i4];
        OTe[m * COE + eo2] = code2;
      }
    }
  })();

  var osDist = null, osParent = null, osMove = null, osBuilt = false;

  function buildOrientSubsystem() {
    if (osBuilt) return;
    osBuilt = true;
    osDist = new Uint8Array(OSIZE);
    osParent = new Int32Array(OSIZE);
    osMove = new Int8Array(OSIZE);
    osDist.fill(255);
    var queue = new Int32Array(OSIZE);
    var head = 0, tail = 0;
    osDist[0] = 0;
    queue[tail++] = 0;
    var ocArr = new Int8Array(8);
    while (head < tail) {
      var code = queue[head++];
      var d = osDist[code];
      var oc = (code / COE) | 0;
      var eo = code % COE;
      for (var m = 0; m < 18; m++) {
        var nc = OTc[m * COC + oc] * COE + OTe[m * COE + eo];
        if (osDist[nc] === 255) {
          osDist[nc] = d + 1;
          osParent[nc] = code;
          osMove[nc] = m;
          queue[tail++] = nc;
        }
      }
    }
  }

  /* Orientation code of a state. */
  function stateOrientCode(st) {
    return orientEncodeC(st.corient) * COE + orientEncodeE(st.eorient);
  }

  /* Shortest word (move indices) taking the state's orientations to solved.
   * Returns null if unreachable (should not happen for legal states). */
  function orientWord(st) {
    buildOrientSubsystem();
    var code = stateOrientCode(st);
    if (osDist[code] === 255) return null;
    var moves = [];
    var cur = code;
    while (cur !== 0) {
      moves.push(osMove[cur]);
      cur = osParent[cur];
    }
    moves.reverse();
    /* moves takes solved -> state; invert to take state -> solved */
    var out = [];
    for (var i = moves.length - 1; i >= 0; i--) {
      var m = moves[i];
      var face = (m / 3) | 0;
      var q = m % 3;
      out.push(face * 3 + (q === 1 ? 1 : (q === 0 ? 2 : 0)));
    }
    return out;
  }

  /* ==================================================================== */
  /* Corner pattern database: exact corner-only distances (both parities)  */
  /* ==================================================================== */
  var RANKS = 40320;
  var FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];

  function permRank(p) {
    var rank = 0;
    for (var i = 0; i < 8; i++) {
      var c = 0;
      for (var j = i + 1; j < 8; j++) if (p[j] < p[i]) c++;
      rank += c * FACT[7 - i];
    }
    return rank;
  }

  var PERM_FROM_RANK = null;
  function permFromRank(rank) {
    if (!PERM_FROM_RANK) {
      PERM_FROM_RANK = new Array(RANKS);
      for (var r = 0; r < RANKS; r++) {
        var p = new Array(8);
        var rem = [0, 1, 2, 3, 4, 5, 6, 7];
        var x = r;
        for (var i = 0; i < 8; i++) {
          var f = FACT[7 - i];
          var c = (x / f) | 0;
          x -= c * f;
          p[i] = rem.splice(c, 1)[0];
        }
        PERM_FROM_RANK[r] = p;
      }
    }
    return PERM_FROM_RANK[rank];
  }

  /* PM[r*18+m] = rank of (move m applied to perm r); OTp[oc*18+m] = orientation
   * code after move m. Laid out move-contiguous per state so the BFS inner
   * loop reads one cache line per lookup instead of 18 scattered ones. */
  var PM = new Uint16Array(18 * RANKS);
  var OTp = new Uint16Array(18 * COC);
  (function buildPMOTp() {
    var o = new Int8Array(8), no = new Int8Array(8);
    for (var m = 0; m < 18; m++) {
      for (var r = 0; r < RANKS; r++) {
        var p = permFromRank(r);
        var np = new Int8Array(8);
        for (var pos = 0; pos < 8; pos++) {
          var q = CPOS_DEST[m * 8 + pos];
          np[q] = p[pos];
        }
        PM[r * 18 + m] = permRank(np);
      }
      for (var oc = 0; oc < COC; oc++) {
        orientDecodeC(oc, o);
        var sum = 0;
        for (var i = 0; i < 7; i++) sum += o[i];
        o[7] = (3 - sum % 3) % 3;
        for (var pos2 = 0; pos2 < 8; pos2++) {
          var q2 = CPOS_DEST[m * 8 + pos2];
          no[q2] = (o[pos2] + CPOS_DELTA[m * 8 + pos2]) % 3;
        }
        OTp[oc * 18 + m] = orientEncodeC(no);
      }
    }
  })();

  var PDA_SIZE = RANKS * COC; /* 88,179,840 */
  var pdaTable = null, pdaBuilt = false;

  function buildPDATable() {
    if (pdaBuilt) return;
    pdaBuilt = true;
    var table = new Uint8Array(PDA_SIZE);
    table.fill(255);
    /* Compact visited bitset (PDA_SIZE/8 ~ 11 MB) for the hot reachability
     * test; the 88 MB distance table is then only WRITTEN (cold), never read
     * in the inner loop. Keeps the inner-loop probe cache-resident. */
    var visited = new Uint8Array((PDA_SIZE + 7) >> 3);
    var qrank = new Int32Array(1 << 20);
    var qoc = new Int32Array(1 << 20);
    var qh = 0, qt = 0;
    var tab = table, pm = PM, otp = OTp;
    var vis = visited;
    table[0] = 0; /* identity perm rank 0, orientation code 0 */
    vis[0] = 1;
    qrank[qt] = 0; qoc[qt] = 0; qt++;
    /* Layer-by-layer BFS: the distance of every state in the current layer is
     * known (d), so we never read the 88 MB table in the loop — only write it
     * when a state is first reached. */
    var d = 0;
    var layerEnd = qt; /* states [qh, layerEnd) are all at distance d */
    while (qh < layerEnd) {
      var nd = d + 1;
      while (qh < layerEnd) {
        var rank = qrank[qh], oc = qoc[qh];
        qh++;
        var pbase = rank * 18, obase = oc * 18;
        for (var m = 0; m < 18; m++) {
          var nr = pm[pbase + m];
          var no2 = otp[obase + m];
          var nc = nr * COC + no2;
          var bi = nc >> 3, bm = 1 << (nc & 7);
          if ((vis[bi] & bm) === 0) {
            vis[bi] |= bm;
            table[nc] = nd;
            if (qt === qrank.length) {
              var nq = new Int32Array(qrank.length * 2); nq.set(qrank); qrank = nq;
              var nq2 = new Int32Array(qoc.length * 2); nq2.set(qoc); qoc = nq2;
            }
            qrank[qt] = nr; qoc[qt] = no2; qt++;
          }
        }
      }
      d = nd;
      layerEnd = qt;
    }
    pdaTable = table;
  }

  function cornerDistance(perm, orient) {
    if (!pdaBuilt) buildPDATable();
    return pdaTable[permRank(perm) * COC + orientEncodeC(orient)];
  }

  /* ==================================================================== */
  /* Heuristic                                                            */
  /* ==================================================================== */
  function heuristic(st) {
    var h = 0;
    var cd = cornerDistance(st.cperm, st.corient);
    if (cd < 255 && cd > h) h = cd;
    var tc = 0;
    for (var i = 0; i < 8; i++) if (st.corient[i]) tc++;
    var hb = (tc + 3) >> 2;
    if (hb > h) h = hb;
    var te = 0;
    for (var j = 0; j < 12; j++) if (st.eorient[j]) te++;
    var he = (te + 3) >> 2;
    if (he > h) h = he;
    return h;
  }

  /* ==================================================================== */
  /* Search: single-phase IDA* over all 18 moves                          */
  /* ==================================================================== */
  function makeBufs(depth) {
    var bufs = [];
    for (var d = 0; d <= depth + 1; d++) {
      bufs.push({
        cperm: new Int8Array(8), corient: new Int8Array(8),
        eperm: new Int8Array(12), eorient: new Int8Array(12)
      });
    }
    return bufs;
  }

  function copyInto(src, dst) {
    for (var i = 0; i < 8; i++) { dst.cperm[i] = src.cperm[i]; dst.corient[i] = src.corient[i]; }
    for (var j = 0; j < 12; j++) { dst.eperm[j] = src.eperm[j]; dst.eorient[j] = src.eorient[j]; }
  }

  function bufSolved(b) {
    for (var i = 0; i < 8; i++) if (b.cperm[i] !== i || b.corient[i] !== 0) return false;
    for (var j = 0; j < 12; j++) if (b.eperm[j] !== j || b.eorient[j] !== 0) return false;
    return true;
  }

  /* IDA* over all 18 moves, pruning consecutive same-face turns (they can
   * always be merged, so an optimal solution never needs them). Returns an
   * array of move indices, or null if the deadline passed first. */
  function searchIDA(start, deadline) {
    var bufs = makeBufs(40);
    copyInto(start, bufs[0]);
    var path = new Int8Array(42);
    var aborted = false;
    var nodes = 0;

    function rec(g, limit) {
      if (aborted) return -1;
      if ((++nodes & 1023) === 0 && Date.now() > deadline) { aborted = true; return -1; }
      var b = bufs[g];
      if (bufSolved(b)) return g;
      if (g === limit) return -1;
      var h = heuristic(b);
      if (g + h > limit) return -1;
      var lastFace = g > 0 ? MOVE_FACE[path[g - 1]] : -1;
      for (var m = 0; m < 18; m++) {
        if (MOVE_FACE[m] === lastFace) continue;
        applyMoveState(b, m, bufs[g + 1]);
        path[g] = m;
        var r = rec(g + 1, limit);
        if (r >= 0) return r;
        if (aborted) return -1;
      }
      return -1;
    }

    var h0 = heuristic(start);
    for (var limit = h0; limit <= 26; limit++) {
      nodes = 0;
      var r = rec(0, limit);
      if (r >= 0) {
        var out = [];
        for (var k = 0; k < r; k++) out.push(path[k]);
        return out;
      }
      if (aborted) return null;
    }
    return null;
  }

  /* ==================================================================== */
  /* Top-level solve                                                      */
  /* ==================================================================== */
  function solveState(st) {
    if (isSolvedState(st)) return [];
    buildPDATable();
    var moves = searchIDA(st, Date.now() + 4500);
    if (moves) return moves;
    /* Fallback (rare): orient the cube first, then search the permutation. */
    var p1 = orientWord(st);
    if (!p1) return null;
    var cur = cloneState(st);
    for (var i = 0; i < p1.length; i++) cur = applyMoveState(cur, p1[i]);
    var moves2 = searchIDA(cur, Date.now() + 4800);
    if (moves2) return p1.concat(moves2);
    return null;
  }

  /* ==================================================================== */
  /* Public API                                                           */
  /* ==================================================================== */
  function parseMovesText(text) {
    var out = [];
    var parts = String(text).trim().split(/\s+/);
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (!p) continue;
      var f = 'URFDLB'.indexOf(p[0].toUpperCase());
      if (f < 0) throw new Error('bad move: ' + p);
      var q = 1;
      if (p.length > 1) {
        if (p[1] === '2') q = 2;
        else if (p[1] === "'") q = 3;
        else throw new Error('bad move: ' + p);
      }
      out.push(f * 3 + (q - 1));
    }
    return out;
  }

  function movesToText(moves) {
    var out = [];
    for (var i = 0; i < moves.length; i++) out.push(MOVE_CHARS[moves[i]]);
    return out.join(' ');
  }

  function validateFaceletText(s) {
    if (typeof s !== 'string') return 'input is not a string';
    var t = s.replace(/\s+/g, '');
    if (t.length !== 54) return 'expected 54 facelets, got ' + t.length;
    var counts = [0, 0, 0, 0, 0, 0];
    for (var i = 0; i < 54; i++) {
      var f = 'URFDLB'.indexOf(t[i]);
      if (f < 0) return 'invalid letter: ' + t[i];
      counts[f]++;
    }
    for (var k = 0; k < 6; k++) {
      if (counts[k] !== 9) return 'colour ' + 'URFDLB'[k] + ' appears ' + counts[k] + ' times';
    }
    return null;
  }

  function solveCube(text) {
    var err = validateFaceletText(text);
    if (err) throw new Error('Invalid cube: ' + err);
    var facelets = faceletsFromText(text);
    var st = extractState(facelets);
    if (isSolvedState(st)) return '';
    var moves = solveState(st);
    if (!moves) throw new Error('solver failed within time budget');
    return movesToText(moves);
  }

  globalThis.solveCube = solveCube;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      solveCube: solveCube,
      /* exported for testing */
      _internals: {
        applyMoveFacelets: applyMoveFacelets,
        extractState: extractState,
        applyMoveState: applyMoveState,
        solvedFacelets: solvedFacelets,
        faceletsFromText: faceletsFromText,
        parseMovesText: parseMovesText,
        movesToText: movesToText,
        isSolvedState: isSolvedState,
        orientWord: orientWord,
        buildOrientSubsystem: buildOrientSubsystem,
        buildPDATable: buildPDATable,
        cornerDistance: cornerDistance,
        heuristic: heuristic,
        searchIDA: searchIDA,
        MOVE_CHARS: MOVE_CHARS,
        MOVE_FACE: MOVE_FACE,
        cloneState: cloneState
      }
    };
  }
})();
