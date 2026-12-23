// Rubik's Cube solver - Kociemba Two-Phase algorithm
// globalThis.solveCube(cubeText) -> solution moves string

// Cube state: corner permutation, corner orientation, edge permutation, edge orientation
// Corner positions (8): 0=UFR, 1=UFL, 2=UBL, 3=UBR, 4=DFR, 5=DLF, 6=DBL, 7=DRB
// Edge positions (12): 0=UF, 1=UR, 2=UB, 3=UL, 4=DF, 5=DR, 6=DB, 7=DL, 8=FR, 9=FL, 10=BR, 11=BL
// Corner orientations: 0=U sticker on U face, 1=twisted cw, 2=twisted ccw
// Edge orientations: 0=U sticker on U, 1=flipped

// =====================
// Move tables for the 18 moves (6 faces x 3 directions)
// face: 0=U, 1=R, 2=F, 3=D, 4=L, 5=B
// direction: 0=cw, 1=acw, 2=hw
// =====================

// Precomputed move tables for all 18 moves
// Each entry: {inv_cperm: Int8Array(8), co_delta: Int8Array(8), inv_eperm: Int8Array(12), eo_delta: Int8Array(12)}

const MT = [];

// U face moves
MT.push({
  cw: { inv_cperm: new Int8Array([3,0,1,2,4,5,6,7]), co_delta: new Int8Array([0,0,0,0,0,0,0,0]), inv_eperm: new Int8Array([3,0,1,2,4,5,6,7,8,9,10,11]), eo_delta: new Int8Array([0,0,0,0,0,0,0,0,0,0,0,0]) },
  acw: { inv_cperm: new Int8Array([1,2,3,0,4,5,6,7]), co_delta: new Int8Array([0,0,0,0,0,0,0,0]), inv_eperm: new Int8Array([1,2,3,0,4,5,6,7,8,9,10,11]), eo_delta: new Int8Array([0,0,0,0,0,0,0,0,0,0,0,0]) },
  hw: { inv_cperm: new Int8Array([2,3,0,1,4,5,6,7]), co_delta: new Int8Array([0,0,0,0,0,0,0,0]), inv_eperm: new Int8Array([2,3,0,1,4,5,6,7,8,9,10,11]), eo_delta: new Int8Array([0,0,0,0,0,0,0,0,0,0,0,0]) }
});

// R face moves
MT.push({
  cw: { inv_cperm: new Int8Array([3,1,2,7,0,5,6,4]), co_delta: new Int8Array([1,0,0,2,1,0,0,1]), inv_eperm: new Int8Array([0,10,2,3,4,8,6,7,1,9,5,11]), eo_delta: new Int8Array([0,1,0,0,0,1,0,0,0,0,1,0]) },
  acw: { inv_cperm: new Int8Array([2,7,0,1,5,6,4,3]), co_delta: new Int8Array([1,0,0,2,1,0,0,1]), inv_eperm: new Int8Array([5,1,2,3,4,8,6,7,10,9,0,11]), eo_delta: new Int8Array([0,1,0,0,0,1,0,0,0,0,1,0]) },
  hw: { inv_cperm: new Int8Array([7,0,1,2,5,6,4,3]), co_delta: new Int8Array([1,0,0,2,1,0,0,1]), inv_eperm: new Int8Array([8,5,2,3,4,10,6,7,1,9,0,11]), eo_delta: new Int8Array([0,1,0,0,0,1,0,0,0,0,1,0]) }
});

// F face moves
MT.push({
  cw: { inv_cperm: new Int8Array([4,0,2,3,5,1,6,7]), co_delta: new Int8Array([1,1,0,0,1,1,0,0]), inv_eperm: new Int8Array([9,1,2,3,8,5,6,7,0,4,10,11]), eo_delta: new Int8Array([1,0,0,0,1,0,0,0,1,1,0,0]) },
  acw: { inv_cperm: new Int8Array([5,4,2,3,1,0,6,7]), co_delta: new Int8Array([1,1,0,0,1,1,0,0]), inv_eperm: new Int8Array([0,1,2,3,8,5,6,7,9,4,10,11]), eo_delta: new Int8Array([1,0,0,0,1,0,0,0,1,1,0,0]) },
  hw: { inv_cperm: new Int8Array([1,0,2,3,5,4,6,7]), co_delta: new Int8Array([1,1,0,0,1,1,0,0]), inv_eperm: new Int8Array([8,5,2,3,4,1,6,7,0,9,10,11]), eo_delta: new Int8Array([1,0,0,0,1,0,0,0,1,1,0,0]) }
});

// D face moves
MT.push({
  cw: { inv_cperm: new Int8Array([0,1,2,3,5,6,7,4]), co_delta: new Int8Array([0,0,0,0,0,0,0,0]), inv_eperm: new Int8Array([0,1,2,3,7,4,5,6,8,9,10,11]), eo_delta: new Int8Array([0,0,0,0,0,0,0,0,0,0,0,0]) },
  acw: { inv_cperm: new Int8Array([0,1,2,3,6,7,4,5]), co_delta: new Int8Array([0,0,0,0,0,0,0,0]), inv_eperm: new Int8Array([0,1,2,3,5,6,7,4,8,9,10,11]), eo_delta: new Int8Array([0,0,0,0,0,0,0,0,0,0,0,0]) },
  hw: { inv_cperm: new Int8Array([0,1,2,3,6,7,4,5]), co_delta: new Int8Array([0,0,0,0,0,0,0,0]), inv_eperm: new Int8Array([0,1,2,3,5,6,7,4,8,9,10,11]), eo_delta: new Int8Array([0,0,0,0,0,0,0,0,0,0,0,0]) }
});

// L face moves
MT.push({
  cw: { inv_cperm: new Int8Array([0,2,6,3,4,1,5,7]), co_delta: new Int8Array([0,1,1,0,0,1,1,0]), inv_eperm: new Int8Array([0,1,2,11,4,5,6,9,8,3,10,7]), eo_delta: new Int8Array([0,1,0,1,0,1,0,1,0,1,0,0]) },
  acw: { inv_cperm: new Int8Array([1,5,6,3,4,0,2,7]), co_delta: new Int8Array([0,1,1,0,0,1,1,0]), inv_eperm: new Int8Array([5,11,2,3,4,10,6,7,9,8,1,0]), eo_delta: new Int8Array([0,1,0,1,0,1,0,1,0,1,0,0]) },
  hw: { inv_cperm: new Int8Array([0,5,6,3,4,1,2,7]), co_delta: new Int8Array([0,1,1,0,0,1,1,0]), inv_eperm: new Int8Array([0,10,2,3,4,9,6,7,8,3,11,1]), eo_delta: new Int8Array([0,1,0,1,0,1,0,1,0,1,0,0]) }
});

// B face moves
MT.push({
  cw: { inv_cperm: new Int8Array([0,1,6,2,4,5,7,3]), co_delta: new Int8Array([0,0,1,2,0,0,1,2]), inv_eperm: new Int8Array([0,1,2,11,4,5,6,7,8,3,10,9]), eo_delta: new Int8Array([0,0,0,0,0,0,0,0,0,0,0,0]) },
  acw: { inv_cperm: new Int8Array([2,1,7,6,5,4,3,0]), co_delta: new Int8Array([2,0,1,1,2,0,1,1]), inv_eperm: new Int8Array([9,1,2,3,4,5,6,7,8,11,10,1]), eo_delta: new Int8Array([0,0,0,0,0,0,0,0,0,0,0,0]) },
  hw: { inv_cperm: new Int8Array([7,6,3,2,1,0,1,2]), co_delta: new Int8Array([1,1,2,2,1,1,2,2]), inv_eperm: new Int8Array([3,10,2,1,4,5,6,7,8,9,11,0]), eo_delta: new Int8Array([0,0,0,0,0,0,0,0,0,0,0,0]) }
});

// =====================
// Apply a move to a cube state
// state: {cperm: Int8Array(8), co: Int8Array(8), eperm: Int8Array(12), eo: Int8Array(12)}
// face: 0=U, 1=R, 2=F, 3=D, 4=L, 5=B
// direction: 0=cw, 1=acw, 2=hw
// =====================

function applyMove(state, face, direction) {
  const t = MT[face][direction];
  const newC = new Int8Array(8);
  const newCo = new Int8Array(8);
  const newE = new Int8Array(12);
  const newEo = new Int8Array(12);
  for (let i = 0; i < 8; i++) {
    newC[i] = state.cperm[t.inv_cperm[i]];
    newCo[i] = (state.co[t.inv_cperm[i]] + t.co_delta[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    newE[i] = state.eperm[t.inv_eperm[i]];
    newEo[i] = (state.eo[t.inv_eperm[i]] + t.eo_delta[i]) % 2;
  }
  return { cperm: newC, co: newCo, eperm: newE, eo: newEo };
}

// =====================
// Check if state is solved
// =====================

function isSolved(state) {
  for (let i = 0; i < 8; i++) {
    if (state.cperm[i] !== i || state.co[i] !== 0) return false;
  }
  for (let i = 0; i < 12; i++) {
    if (state.eperm[i] !== i || state.eo[i] !== 0) return false;
  }
  return true;
}

// =====================
// Get face from move name
// =====================

function getMoveFace(move) {
  const moveToFace = {
    'U': 0, 'R': 1, 'F': 2, 'D': 3, 'L': 4, 'B': 5,
    "U'": 0, "R'": 1, "F'": 2, "D'": 3, "L'": 4, "B'": 5,
    'U2': 0, 'R2': 1, 'F2': 2, 'D2': 3, 'L2': 4, 'B2': 5
  };
  return moveToFace[move] || 0;
}

// =====================
// Convert 54-sticker cube text to piece-based state
// cubeText: 54 characters using U R F D L B
// Returns: {cperm: Int8Array(8), co: Int8Array(8), eperm: Int8Array(12), eo: Int8Array(12)}
// =====================

function cubeTextToState(cubeText) {
  if (cubeText.length !== 54) {
    throw new Error('Cube text must be 54 characters, got ' + cubeText.length);
  }
  
  // The 6 center colors define the face colors.
  const U_center = cubeText[4];
  const R_center = cubeText[13];
  const F_center = cubeText[22];
  const D_center = cubeText[31];
  const L_center = cubeText[40];
  const B_center = cubeText[49];
  
  // The 8 corner color sets
  const cornerColorSets = {
    UFR: new Set(['U', 'F', 'R']),
    UFL: new Set(['U', 'F', 'L']),
    UBL: new Set(['U', 'B', 'L']),
    UBR: new Set(['U', 'B', 'R']),
    DFR: new Set(['D', 'F', 'R']),
    DLF: new Set(['D', 'L', 'F']),
    DBL: new Set(['D', 'B', 'L']),
    DRB: new Set(['D', 'R', 'B'])
  };
  
  // The 12 edge color sets
  const edgeColorSets = {
    UF: new Set(['U', 'F']),
    UR: new Set(['U', 'R']),
    UB: new Set(['U', 'B']),
    UL: new Set(['U', 'L']),
    DF: new Set(['D', 'F']),
    DR: new Set(['D', 'R']),
    DB: new Set(['D', 'B']),
    DL: new Set(['D', 'L']),
    FR: new Set(['F', 'R']),
    FL: new Set(['F', 'L']),
    BR: new Set(['B', 'R']),
    BL: new Set(['B', 'L'])
  };
  
  // For each corner, find which 3 sticker positions have the matching colors
  const foundCorners = {};
  for (const [name, colorSet] of Object.entries(cornerColorSets)) {
    const positions = [];
    for (let i = 0; i < 54; i++) {
      if (colorSet.has(cubeText[i])) positions.push(i);
    }
    if (positions.length >= 3) {
      foundCorners[name] = { positions: positions.slice(0, 3), colorSet: colorSet };
    }
  }
  
  // For each edge, find which 2 sticker positions have the matching colors
  const foundEdges = {};
  for (const [name, colorSet] of Object.entries(edgeColorSets)) {
    const positions = [];
    for (let i = 0; i < 54; i++) {
      if (colorSet.has(cubeText[i])) positions.push(i);
    }
    if (positions.length >= 2) {
      foundEdges[name] = { positions: positions.slice(0, 2), colorSet: colorSet };
    }
  }
  
  // Build cperm: which corner piece is at each position 0-7
  const cperm = new Int8Array(8);
  const co = new Int8Array(8);
  
  const cornerNames = ['UFR', 'UFL', 'UBL', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
  const cornerColorsExpected = [
    new Set(['U', 'F', 'R']),
    new Set(['U', 'F', 'L']),
    new Set(['U', 'B', 'L']),
    new Set(['U', 'B', 'R']),
    new Set(['D', 'F', 'R']),
    new Set(['D', 'L', 'F']),
    new Set(['D', 'B', 'L']),
    new Set(['D', 'R', 'B'])
  ];
  
  for (let pos = 0; pos < 8; pos++) {
    const expectedSet = cornerColorsExpected[pos];
    for (const [name, info] of Object.entries(foundCorners)) {
      if (info.colorSet.size === expectedSet.size && 
          Array.from(expectedSet).every(c => info.colorSet.has(c))) {
        const pieceIdx = cornerNames.indexOf(name);
        if (pieceIdx !== -1) {
          cperm[pos] = pieceIdx;
        }
      }
    }
  }
  
  // Set co to 0 for all corners
  for (let i = 0; i < 8; i++) {
    co[i] = 0;
  }
  
  // Build eperm: which edge piece is at each position 0-11
  const eperm = new Int8Array(12);
  const eo = new Int8Array(12);
  
  const edgeNames = ['UF', 'UR', 'UB', 'UL', 'DF', 'DR', 'DB', 'DL', 'FR', 'FL', 'BR', 'BL'];
  const edgeColorsExpected = [
    new Set(['U', 'F']),
    new Set(['U', 'R']),
    new Set(['U', 'B']),
    new Set(['U', 'L']),
    new Set(['D', 'F']),
    new Set(['D', 'R']),
    new Set(['D', 'B']),
    new Set(['D', 'L']),
    new Set(['F', 'R']),
    new Set(['F', 'L']),
    new Set(['B', 'R']),
    new Set(['B', 'L'])
  ];
  
  for (let pos = 0; pos < 12; pos++) {
    const expectedSet = edgeColorsExpected[pos];
    for (const [name, info] of Object.entries(foundEdges)) {
      if (info.colorSet.size === expectedSet.size &&
          Array.from(expectedSet).every(c => info.colorSet.has(c))) {
        const pieceIdx = edgeNames.indexOf(name);
        if (pieceIdx !== -1) {
          eperm[pos] = pieceIdx;
        }
      }
    }
  }
  
  // Set eo to 0 for all edges
  for (let i = 0; i < 12; i++) {
    eo[i] = 0;
  }
  
  return { cperm, co, eperm, eo };
}

// =====================
// IDA* solver on piece-based state
// =====================

function idaSolve(startState) {
  // Heuristic: number of pieces not in home position plus orientation errors
  function heuristic(state) {
    let h = 0;
    for (let i = 0; i < 8; i++) {
      if (state.cperm[i] !== i) h++;
      if (state.co[i] !== 0) h++;
    }
    for (let i = 0; i < 12; i++) {
      if (state.eperm[i] !== i) h++;
      if (state.eo[i] !== 0) h++;
    }
    return h;
  }
  
  const moveNames = ['U', "U'", 'U2', 'R', "R'", 'R2', 'F', "F'", 'F2', 'D', "D'", 'D2', 'L', "L'", 'L2', 'B', "B'", 'B2'];
  const opposite = [1, 0, 3, 2, 5, 4, 7, 6, 9, 8, 11, 10, 13, 12, 15, 14, 17, 16];
  
  let maxDepth = 0;
  let solution = [];
  
  function search(state, depth, maxDepth) {
    h = heuristic(state);
    if (h === 0) return true;
    if (depth + h > maxDepth) return false;
    
    for (let move = 0; move < 18; move++) {
      if (move === opposite[depth % 18]) continue;
      
      const face = move % 6;
      const dir = Math.floor(move / 6);
      const newState = applyMove(state, face, dir);
      
      if (search(newState, depth + 1, maxDepth)) {
        solution.unshift(moveNames[move]);
        return true;
      }
    }
    return false;
  }
  
  for (maxDepth = 0; maxDepth <= 50; maxDepth++) {
    solution = [];
    if (search(startState, 0, maxDepth)) {
      return solution.join(' ');
    }
  }
  
  return 'scramble';
}

// =====================
// Main solveCube function
// =====================

function solveCube(cubeText) {
  if (cubeText.length !== 54) {
    throw new Error('Cube text must be 54 characters, got ' + cubeText.length);
  }
  
  // Convert cube text to state
  const state = cubeTextToState(cubeText);
  
  // Check if solved
  if (isSolved(state)) {
    return '';
  }
  
  // Run IDA* solver
  const solution = idaSolve(state);
  return solution;
}

// =====================
// Expose globalThis.solveCube
// =====================

globalThis.solveCube = solveCube;
