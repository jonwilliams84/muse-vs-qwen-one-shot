// Racing driver: precomputes an optimal racing line + speed profile, then
// follows it with pure pursuit, grip-shared throttle and late braking.
//
// Physics (from sim.js): step 1/60s, road half-width 6 m, grip 22 (grass 7),
// engine 12, power 420, brake 20, drag 0.0022, maxCurve 0.18 (steer -1..1),
// steer rate 6/s, grass drag 0.5. Tyres share one grip limit: the combined
// (longitudinal, lateral) acceleration is scaled down when it exceeds grip.

export const team = { name: "Apex Predators", colour: "#ff2d78" };

const DT = 1 / 60;
const HALF = 6.0;
const GRIP = 22;
const ENGINE = 12;
const POWER = 420;
const BRAKE = 20;
const DRAG = 0.0022;
const MAXC = 0.18;
const STEER_RATE = 6;

// Effective lateral grip used for planning (margin below the real 22).
const GRIP_EFF = 21.9;
// Lateral samples used by the DP, in metres from the centre line.
const LATS = [];
for (let k = -9; k <= 9; k++) LATS.push(k * (4.5 / 9)); // -4.5 .. 4.5
const NL = LATS.length; // 19
// Max lateral change per 2 m step (samples).
const DMAX = 3;

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

// Speed limit from curvature under the effective grip (lateral only).
function cornerSpeed(k) {
  const kk = Math.abs(k);
  if (kk < 1e-9) return 999;
  return Math.sqrt(GRIP_EFF / kk);
}

// Top speed from power/drag balance: 420/v = DRAG * v^2.
function topSpeed() { return Math.cbrt(POWER / DRAG); }

// Full-throttle net acceleration at speed v (before grip scaling).
function accelAt(v) {
  return Math.min(ENGINE, POWER / Math.max(v, 1)) - DRAG * v * v;
}

export function createDriver(track) {
  const P = track.points;
  const n = P.length;

  // Centre-line headings.
  const H = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = P[i], b = P[(i + 1) % n];
    H[i] = Math.atan2(b[1] - a[1], b[0] - a[0]);
  }

  // Offset-polyline points for every (point, lateral) pair.
  const pathX = new Float64Array(n * NL);
  const pathY = new Float64Array(n * NL);
  for (let i = 0; i < n; i++) {
    const nx = -Math.sin(H[i]), ny = Math.cos(H[i]);
    for (let j = 0; j < NL; j++) {
      pathX[i * NL + j] = P[i][0] + nx * LATS[j];
      pathY[i * NL + j] = P[i][1] + ny * LATS[j];
    }
  }

  // Segment heading / length for each (i, a -> b) transition.
  const segH = new Float64Array(n * NL * NL);
  const segL = new Float64Array(n * NL * NL);
  for (let i = 0; i < n; i++) {
    const i2 = (i + 1) % n;
    for (let a = 0; a < NL; a++) {
      for (let b = 0; b < NL; b++) {
        const dx = pathX[i2 * NL + b] - pathX[i * NL + a];
        const dy = pathY[i2 * NL + b] - pathY[i * NL + a];
        segH[i * NL * NL + a * NL + b] = Math.atan2(dy, dx);
        segL[i * NL * NL + a * NL + b] = Math.hypot(dx, dy);
      }
    }
  }

  // ---- Racing line: second-order DP over (prevLat, currLat) ----
  // Cost of a transition (a,b) -> (b,c) is the time to traverse the second
  // segment at the curvature-limited speed of the (a,b,c) triple. Running
  // two laps removes the wrap-around boundary effect.
  const M = 2 * n; // DP points m = 0..M-1, point index = m % n
  const size = M * NL * NL;
  const cost = new Float64Array(size);
  const prevA = new Int16Array(size); // for state (m, b, c): the a that led here
  const INF = 1e18;
  cost.fill(INF);
  // Initial states at m=1: (a, b) with zero cost (free start).
  for (let a = 0; a < NL; a++) {
    for (let b = 0; b < NL; b++) {
      if (Math.abs(b - a) <= DMAX) cost[(1 * NL + a) * NL + b] = 0;
    }
  }
  const VTOP = topSpeed();
  // Curvature of a straight triple is 0; guard against degenerate triples
  // (zero-length chords when the centre line reverses on itself) by
  // requiring a minimum chord length, else use the centre-line curvature.
  for (let m = 1; m < M - 1; m++) {
    const mi = m % n;
    for (let a = 0; a < NL; a++) {
      for (let b = 0; b < NL; b++) {
        const c0 = cost[(m * NL + a) * NL + b];
        if (c0 === INF) continue;
        const h1 = segH[mi * NL * NL + a * NL + b];
        const L1 = segL[mi * NL * NL + a * NL + b];
        const cLo = Math.max(0, b - DMAX), cHi = Math.min(NL - 1, b + DMAX);
        for (let c = cLo; c <= cHi; c++) {
          const h2 = segH[((mi + 1) % n) * NL * NL + b * NL + c];
          const L2 = segL[((mi + 1) % n) * NL * NL + b * NL + c];
          let dh = h2 - h1;
          if (dh > Math.PI) dh -= 2 * Math.PI;
          if (dh < -Math.PI) dh += 2 * Math.PI;
          const kappa = dh / (0.5 * (L1 + L2));
          const v = Math.min(VTOP, cornerSpeed(kappa));
          const nc = c0 + L2 / v + 0.002 * Math.abs(LATS[c] - LATS[b]);
          const idx = ((m + 1) * NL + b) * NL + c;
          if (nc < cost[idx]) { cost[idx] = nc; prevA[idx] = a; }
        }
      }
    }
  }
  // Best final state at m = M-1.
  let bestIdx = -1, bestCost = INF;
  const fm = M - 1;
  for (let b = 0; b < NL; b++) {
    for (let c = 0; c < NL; c++) {
      const idx = (fm * NL + b) * NL + c;
      if (cost[idx] < bestCost) { bestCost = cost[idx]; bestIdx = idx; }
    }
  }
  // Backtrack from m = M-1 down to m = n, recording currLat (second index).
  const lineIdx = new Int16Array(n);
  let cur = bestIdx;
  for (let m = fm; m >= n; m--) {
    const b = Math.floor(cur / NL) % NL; // currLat of state (m, prev, curr)
    lineIdx[m % n] = b;
    const a = prevA[cur];
    cur = (m * NL + a) * NL + b; // state at m-1 is (a, b) -> wait, mapping below
    // State at m-1 is (prevLat=a, currLat=b_prev) where b_prev is the first
    // index of the current state. We stored cur as (m, b, c) with b=prevLat
    // and c=currLat; the predecessor state is (m-1, a, b).
    cur = ((m - 1) * NL + a) * NL + b;
    if (m === n) break;
  }

  // Racing-line curvature and arc length.
  const lineK = new Float64Array(n);
  const lineArc = new Float64Array(n + 1);
  {
    let acc = 0;
    for (let i = 0; i < n; i++) {
      lineArc[i] = acc;
      const i2 = (i + 1) % n;
      acc += Math.hypot(
        pathX[i2 * NL + lineIdx[i2]] - pathX[i * NL + lineIdx[i]],
        pathY[i2 * NL + lineIdx[i2]] - pathY[i * NL + lineIdx[i]]);
    }
    lineArc[n] = acc;
  }
  // Centre-line curvature, used as a fallback for degenerate triples.
  const centreK = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const ip = (i - 1 + n) % n, i2 = (i + 1) % n;
    const ax = P[i][0] - P[ip][0], ay = P[i][1] - P[ip][1];
    const bx = P[i2][0] - P[i][0], by = P[i2][1] - P[i][1];
    const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    const lc = Math.hypot(P[i2][0] - P[ip][0], P[i2][1] - P[ip][1]);
    centreK[i] = 2 * (ax * by - ay * bx) / (la * lb * lc + 1e-12);
  }
  for (let i = 0; i < n; i++) {
    const ip = (i - 1 + n) % n, i2 = (i + 1) % n;
    const ax = pathX[i * NL + lineIdx[i]] - pathX[ip * NL + lineIdx[ip]];
    const ay = pathY[i * NL + lineIdx[i]] - pathY[ip * NL + lineIdx[ip]];
    const bx = pathX[i2 * NL + lineIdx[i2]] - pathX[i * NL + lineIdx[i]];
    const by = pathY[i2 * NL + lineIdx[i2]] - pathY[i * NL + lineIdx[i]];
    const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    const lc = Math.hypot(
      pathX[i2 * NL + lineIdx[i2]] - pathX[ip * NL + lineIdx[ip]],
      pathY[i2 * NL + lineIdx[i2]] - pathY[ip * NL + lineIdx[ip]]);
    // Degenerate triple (zero-length chord, e.g. a hairpin sampled with
    // duplicate consecutive points): fall back to centre-line curvature.
    lineK[i] = (la * lb * lc < 1e-6) ? centreK[i]
      : 2 * (ax * by - ay * bx) / (la * lb * lc);
  }
  // ---- Speed profile: backward (braking) then forward (accel) passes ----
  const vmax = new Float64Array(n);
  for (let i = 0; i < n; i++) vmax[i] = Math.min(VTOP, cornerSpeed(lineK[i]));
  const BRAKE_A = 19.7;
  for (let wrap = 0; wrap < 4; wrap++) {
    for (let i = n - 1; i >= 0; i--) {
      const nxt = (i + 1) % n;
      const d = nxt === 0 ? lineArc[n] - lineArc[i] : lineArc[nxt] - lineArc[i];
      const allowed = Math.sqrt(vmax[nxt] * vmax[nxt] + 2 * BRAKE_A * Math.max(0.5, d));
      if (allowed < vmax[i]) vmax[i] = allowed;
    }
  }
  const ACC_A = 11.5;
  for (let wrap = 0; wrap < 4; wrap++) {
    for (let i = 0; i < n; i++) {
      const nxt = (i + 1) % n;
      const d = nxt === 0 ? lineArc[n] - lineArc[i] : lineArc[nxt] - lineArc[i];
      const allowed = Math.sqrt(vmax[i] * vmax[i] + 2 * ACC_A * Math.max(0.5, d));
      const cap = Math.min(cornerSpeed(lineK[nxt]), VTOP);
      if (allowed > vmax[nxt] && allowed < cap) vmax[nxt] = allowed;
      else if (allowed >= cap && vmax[nxt] < cap) vmax[nxt] = cap;
    }
  }
  // Light smoothing to suppress spikes from noisy curvature.
  const vmaxS = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = vmax[(i - 1 + n) % n], b = vmax[i], c = vmax[(i + 1) % n];
    vmaxS[i] = Math.min(b, 0.5 * (a + c) + 0.5 * b);
  }
  // Target points along the line.
  const tx = new Float64Array(n), ty = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    tx[i] = pathX[i * NL + lineIdx[i]];
    ty[i] = pathY[i * NL + lineIdx[i]];
  }

  function drive(state) {
    const i0 = ((Math.floor(state.at) % n) + n) % n;
    const v = state.speed;

    // ---- Multi-car handling: avoid slower cars ahead ----
    // Only act when a car is close in *physical* distance and ahead of us.
    // (Comparing raw `at` is misleading on tight hairpins: a car can have a
    // larger `at` while being physically behind, which made the old version
    // dodge off-track and lose the race.)
    let avoidTarget = null;
    const others = state.others;
    if (others && others.length) {
      for (const o of others) {
        const dx = o.x - state.x, dy = o.y - state.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 12) continue;
        // Ahead if the other car is in front of our heading, and closing.
        const ahead = Math.cos(state.heading) * dx + Math.sin(state.heading) * dy;
        if (ahead < 2) continue;
        const closing = v - o.speed;
        if (closing > 0.5) { avoidTarget = { dist, ahead, o }; break; }
      }
    }

    // Pure-pursuit lookahead grows with speed. The target is then the
    // *closest* line point at least `look` metres ahead (rather than the
    // first point past `look`), so the car keeps steering toward a point
    // that is genuinely in front of it on tight tracks.
    const look = clamp(3 + 0.43 * v, 3.5, 15);
    let i = i0, accD = 0;
    while (accD < look) {
      const ni = (i + 1) % n;
      accD += ni === 0 ? lineArc[n] - lineArc[i] : lineArc[ni] - lineArc[i];
      i = ni;
      if (accD > 400) break;
    }
    // If the lookahead point is behind the car (sharp hairpin), step back
    // toward the nearest point that is still ahead.
    const dx0 = tx[i] - state.x, dy0 = ty[i] - state.y;
    if (Math.cos(state.heading) * dx0 + Math.sin(state.heading) * dy0 < 0) {
      let pi = i;
      for (let s = 0; s < 6; s++) {
        const q = (pi - 1 + n) % n;
        const px = tx[q] - state.x, py = ty[q] - state.y;
        if (Math.cos(state.heading) * px + Math.sin(state.heading) * py > 0) { i = q; break; }
        pi = q;
      }
    }
    const dx = tx[i] - state.x, dy = ty[i] - state.y;
    const dist = Math.hypot(dx, dy) || 1e-6;
    let dAng = Math.atan2(dy, dx) - state.heading;
    if (dAng > Math.PI) dAng -= 2 * Math.PI;
    if (dAng < -Math.PI) dAng += 2 * Math.PI;
    // When the target is nearly perpendicular (hairpin entry), pure
    // pursuit saturates; that is correct, but avoid steering past the
    // point by capping the effective angle used for the curvature request.
    let steer = (2 * Math.sin(dAng) / Math.max(dist, 1)) / MAXC;
    steer = clamp(steer, -1, 1);
    if (avoidTarget) {
      // Dodge laterally, away from the other car's lateral position. Sign
      // convention: positive steer = left. Positive offset = left of centre
      // line, so dodge to the side with more room. Do not dodge off the
      // road: clamp the desired lateral target to the road edge.
      const o = avoidTarget.o;
      const side = o.offset >= state.offset ? -1 : 1;
      const wantOff = clamp(state.offset + side * 3.2, -4.6, 4.6);
      // Steering toward the desired offset (relative to current offset).
      const dodge = clamp((wantOff - state.offset) * 0.35, -1, 1);
      const w = avoidTarget.dist < 7 ? 0.8 : 0.5;
      steer = clamp((1 - w) * steer + w * dodge, -1, 1);
    }

    // Braking-aware target speed: the fastest speed at the lookahead point
    // from which every upcoming profile speed is still reachable by braking
    // at BRAKE_A_EFF. This gives a smooth, as-late-as-possible braking curve.
    const BRAKE_A_EFF = 31;
    let targetV = vmaxS[i];
    const win = Math.min(120, Math.max(10, (v * v) / (2 * BRAKE_A_EFF) + 8));
    let j = i, accW = 0;
    while (accW < win) {
      const nj = (j + 1) % n;
      const dseg = nj === 0 ? lineArc[n] - lineArc[j] : lineArc[nj] - lineArc[j];
      accW += dseg;
      j = nj;
      const cand = Math.sqrt(vmaxS[j] * vmaxS[j] + 2 * BRAKE_A_EFF * Math.max(0.5, accW));
      if (cand < targetV) targetV = cand;
      if (accW > 400) break;
    }
    if (state.grass) targetV = Math.min(targetV, 14);
    if (avoidTarget) {
      // Match the car ahead's speed (plus a small margin) to avoid contact.
      targetV = Math.min(targetV, avoidTarget.o.speed + 0.5);
    }

    let throttle;
    if (v < targetV - 0.2) {
      // Grip-shared acceleration: use remaining lateral grip headroom.
      const latAsk = v * v * Math.abs(steer) * MAXC;
      const room = Math.sqrt(Math.max(0.25, GRIP * GRIP - latAsk * latAsk));
      const aWant = Math.min(accelAt(v), room);
      const denom = Math.min(ENGINE, POWER / Math.max(v, 1));
      throttle = aWant <= 0.2 ? 0 : clamp((aWant + DRAG * v * v) / Math.max(denom, 1), 0, 1);
    } else if (v > targetV + 0.2) {
      throttle = -clamp((v - targetV) * 0.9, 0.2, 1);
    } else {
      throttle = 0;
    }
    return { steer, throttle };
  }

  return drive;
}

export default { createDriver, team };
