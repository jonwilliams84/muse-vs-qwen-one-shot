// driver.js — autonomous racing driver for the Grand Prix simulator.
//
// Physics (sim.js, one tick = 1/60 s):
//   steer moves toward the request by at most STEER_RATE*DT = 0.1 per tick.
//   ay = speed^2 * steer * MAX_CURVE                       lateral acceleration
//   ax = throttle * min(ENGINE, POWER/speed)  if throttle >= 0, else throttle*BRAKE
//   hypot(ax, ay) must stay <= GRIP or both are scaled down and a slide penalty bites.
//   ax then loses DRAG*speed^2 (and much more on grass).
//   heading rate = ay / speed = speed * steer * MAX_CURVE
//
// createDriver  builds a racing line inside the 12 m corridor and a grip-aware
//               speed profile for it.
// drive(state)  tracks that line and picks throttle from the profile.

const ENGINE = 12, POWER = 420, BRAKE = 20, DRAG = 0.0022, GRASS_DRAG = 0.5;
const GRIP = 22, GRIP_GRASS = 7, MC = 0.18, HALF = 6;

export const team = { name: 'Understeer Is A Lifestyle', colour: '#ffb300' };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ------------------------------------------------------------------ tunables
const CFG = {
  alat: 21.0,     // lateral acceleration planned for in corners
  vtop: 52.0,     // planned top speed
  grimp: 21.2,    // grip the planner is willing to spend
  wmax: 4.6,      // how far the racing line may leave the centre line
  ctrl: 10,       // track points per racing-line control point
  sweeps: 14,     // coordinate-descent passes over the control points
  lineOn: true,   // false = drive the centre line
  kp: 2.6,        // cross-track error gain
  kd: 7.5,        // heading-error gain
  sk: 30.0,       // speed-error gain when accelerating
  skb: 3.0,       // speed-error gain when braking
  ff: 0.7,        // feed-forward weight on the profile's own acceleration
  latRes: 1.0,    // fraction of grip the steering may claim
  margin: 1.03,   // safety factor on the planned speed
  bfac: 0.88,     // planner braking margin (<1 brakes earlier)
  raceOn: true,   // react to other cars on track
  rslow: 0.62,    // only react to a car far slower than us (a stalled rival)
  rlat: true,     // shift across to pass a car in the way
  rcap: true,     // also ease off when a pass is not available
};

export function createDriver(track) {
  const P = track.points;
  const n = P.length;

  const PX = new Float64Array(n), PY = new Float64Array(n);
  for (let i = 0; i < n; i++) { PX[i] = P[i][0]; PY[i] = P[i][1]; }

  const NX = new Float64Array(n), NY = new Float64Array(n);   // left normals
  for (let i = 0; i < n; i++) {
    const a = i === 0 ? n - 1 : i - 1, b = i === n - 1 ? 0 : i + 1;
    let dx = PX[b] - PX[a], dy = PY[b] - PY[a];
    const L = Math.sqrt(dx * dx + dy * dy) || 1;
    dx /= L; dy /= L;
    NX[i] = -dy; NY[i] = dx;
  }

  const OFF = new Float64Array(n);
  const QX = new Float64Array(n), QY = new Float64Array(n);
  const KQ = new Float64Array(n);
  const DS = new Float64Array(n);
  const VC = new Float64Array(n);

  const ALAT = CFG.alat, VTOP = CFG.vtop, GRIMP = CFG.grimp, WMAX = CFG.wmax;

  // ---------------------------------------------------- racing-line basis
  // Offsets live on a coarse periodic control grid and are lifted to every
  // track point with a Catmull-Rom spline, so the line is always smooth.
  const J = Math.max(8, Math.round(n / CFG.ctrl));
  const CO = new Float64Array(J);
  const STEP = n / J;                       // track points per control step

  function upsample() {
    for (let i = 0; i < n; i++) {
      const fi = i / STEP;
      const j0 = Math.floor(fi);
      const t = fi - j0;
      const p0 = CO[((j0 - 1) % J + J) % J], p1 = CO[((j0 % J) + J) % J];
      const p2 = CO[((j0 + 1) % J + J) % J], p3 = CO[((j0 + 2) % J + J) % J];
      const t2 = t * t, t3 = t2 * t;
      OFF[i] = 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
        + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
      if (OFF[i] > WMAX) OFF[i] = WMAX; else if (OFF[i] < -WMAX) OFF[i] = -WMAX;
    }
  }

  function rebuild() {
    if (CFG.lineOn) upsample();
    for (let i = 0; i < n; i++) {
      QX[i] = PX[i] + OFF[i] * NX[i];
      QY[i] = PY[i] + OFF[i] * NY[i];
    }
    for (let i = 0; i < n; i++) {
      const a = i === 0 ? n - 1 : i - 1, c = i === n - 1 ? 0 : i + 1;
      const ax = QX[i] - QX[a], ay = QY[i] - QY[a];
      const bx = QX[c] - QX[i], by = QY[c] - QY[i];
      const cx = QX[c] - QX[a], cy = QY[c] - QY[a];
      const la = Math.sqrt(ax * ax + ay * ay), lb = Math.sqrt(bx * bx + by * by);
      const lc = Math.sqrt(cx * cx + cy * cy);
      KQ[i] = (la < 1e-9 || lb < 1e-9 || lc < 1e-9) ? 0
        : (2 * (ax * by - ay * bx)) / (la * lb * lc);
    }
    for (let i = 0; i < n; i++) {
      const j = i === n - 1 ? 0 : i + 1;
      const dx = QX[j] - QX[i], dy = QY[j] - QY[i];
      DS[i] = Math.sqrt(dx * dx + dy * dy);
    }
  }

  function profile() {
    for (let i = 0; i < n; i++) {
      const k = KQ[i] < 0 ? -KQ[i] : KQ[i];
      VC[i] = k > 1e-7 ? Math.min(VTOP, Math.sqrt(ALAT / k)) : VTOP;
    }
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      for (let i = n - 1; i >= 0; i--) {                 // braking reach-back
        const j = i === n - 1 ? 0 : i + 1;
        const v = VC[i];
        const ay = v * v * (KQ[i] < 0 ? -KQ[i] : KQ[i]);
        const room = GRIMP * GRIMP - ay * ay;
        const cap = room > 0 ? Math.sqrt(room) : 0;
        const dec = Math.min(BRAKE * CFG.bfac, cap) + DRAG * v * v;
        const lim = Math.sqrt(VC[j] * VC[j] + 2 * dec * DS[i]);
        if (lim < VC[i]) { VC[i] = lim; moved = true; }
      }
      for (let i = 0; i < n; i++) {                      // traction reach-forward
        const j = i === n - 1 ? 0 : i + 1;
        const v0 = VC[i];
        const ay = v0 * v0 * (KQ[i] < 0 ? -KQ[i] : KQ[i]);
        const room = GRIMP * GRIMP - ay * ay;
        const cap = room > 0 ? Math.sqrt(room) : 0;
        const thrust = Math.min(ENGINE, POWER / (v0 > 1 ? v0 : 1));
        const a = Math.min(thrust, cap) - DRAG * v0 * v0;
        const lim = Math.sqrt(v0 * v0 + 2 * (a > 0 ? a : 0) * DS[i]);
        if (lim < VC[j]) { VC[j] = lim; moved = true; }
      }
      if (!moved) break;
    }
  }

  function lapTime() {
    let t = 0;
    for (let i = 0; i < n; i++) {
      const j = i === n - 1 ? 0 : i + 1;
      const v = (VC[i] + VC[j]) * 0.5;
      t += DS[i] / (v > 0.5 ? v : 0.5);
    }
    return t;
  }

  rebuild();
  profile();

  // ------------------------------------------------------------ optimiser
  if (CFG.lineOn) {
    // only bother with control points near curvature
    const imp = new Float64Array(J);
    for (let j = 0; j < J; j++) {
      let s = 0;
      for (let k = -3; k <= 3; k++) {
        const i = ((Math.round(j * STEP) + k * 2) % n + n) % n;
        const q = KQ[i]; s += q < 0 ? -q : q;
      }
      imp[j] = s;
    }
    const ord = [];
    for (let j = 0; j < J; j++) if (imp[j] > 0.002) ord.push(j);
    if (ord.length === 0) for (let j = 0; j < J; j++) ord.push(j);

    // Move shapes. A single control point makes a kink, so most of the useful
    // moves shift a whole neighbourhood together.
    const PAT = [[1], [0.55, 1, 0.55], [0.3, 0.8, 1, 0.8, 0.3]];
    const NP = PAT.length;
    const saved = new Float64Array(5);
    const idx = new Int32Array(5);

    CO.fill(0);
    rebuild(); profile();
    let best = lapTime();
    // Descend from the centre line. Restarting the descent from other
    // deterministic starting lines was tried and rejected: the extra basins it
    // finds score better on the analytic lap estimate but are harder for the
    // car to track, so they are slower on the road.
    for (let s = 0; s < CFG.sweeps; s++) {
      const stepAmt = s < 2 ? 2.6 : s < 5 ? 1.3 : s < 9 ? 0.6 : 0.25;
      for (let oi = 0; oi < ord.length; oi++) {
        const j = ord[oi];
        for (let p = 0; p < NP; p++) {
          const pat = PAT[p];
          const w = pat.length, h = (w - 1) >> 1;
          for (let sgn = 0; sgn < 2; sgn++) {
            const amt = sgn ? -stepAmt : stepAmt;
            for (let k = 0; k < w; k++) {
              const jj = ((j + k - h) % J + J) % J;
              idx[k] = jj; saved[k] = CO[jj];
            }
            let any = false;
            for (let k = 0; k < w; k++) {
              const v = clamp(saved[k] + amt * pat[k], -WMAX, WMAX);
              if (v !== saved[k]) { CO[idx[k]] = v; any = true; }
            }
            if (!any) continue;
            rebuild(); profile();
            const t = lapTime();
            if (t < best - 1e-9) { best = t; }
            else { for (let k = 0; k < w; k++) CO[idx[k]] = saved[k]; }
          }
        }
      }
      rebuild(); profile();
      best = lapTime();
    }
  }

  rebuild();
  profile();

  // ------------------------------------------------------------ lookups
  const ARC = new Float64Array(n);
  for (let i = 1; i < n; i++) ARC[i] = ARC[i - 1] + DS[i - 1];
  const LENGTH = ARC[n - 1] + DS[n - 1];

  const HEAD = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const j = i === n - 1 ? 0 : i + 1;
    HEAD[i] = Math.atan2(QY[j] - QY[i], QX[j] - QX[i]);
  }

  const plan = {
    n, J, STEP, LENGTH,
    off: Float64Array.from(OFF), qx: Float64Array.from(QX), qy: Float64Array.from(QY),
    kq: Float64Array.from(KQ), ds: Float64Array.from(DS), vc: Float64Array.from(VC),
    head: Float64Array.from(HEAD), arc: Float64Array.from(ARC),
  };

  // ---------------------------------------------------------------- driving
  function nearest(x, y, h) {
    let bd = Infinity, bi = 0, bu = 0;
    for (let k = -18; k <= 18; k++) {
      const i = ((h + k) % n + n) % n;
      const j = i === n - 1 ? 0 : i + 1;
      const dx = QX[j] - QX[i], dy = QY[j] - QY[i];
      const dd = dx * dx + dy * dy || 1e-9;
      let u = ((x - QX[i]) * dx + (y - QY[i]) * dy) / dd;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const ex = x - (QX[i] + u * dx), ey = y - (QY[i] + u * dy);
      const d = ex * ex + ey * ey;
      if (d < bd) { bd = d; bi = i; bu = u; }
    }
    return { i: bi, u: bu };
  }

  function lerpA(arr, i, u) { return arr[i] + (arr[i === n - 1 ? 0 : i + 1] - arr[i]) * u; }

  const SP = LENGTH / n;                 // metres per track point
  const EDGE = HALF - 0.9;               // stay this far inside the kerb

  function drive(state) {
    // Never let a non-finite field reach the output: a NaN steer would poison
    // the simulator's car state for the rest of the race.
    let x = state.x, y = state.y, v = state.speed, head = state.heading;
    if (!Number.isFinite(x)) x = 0;
    if (!Number.isFinite(y)) y = 0;
    if (!Number.isFinite(v)) v = 0;
    if (!Number.isFinite(head)) head = 0;
    let at = state.at;
    if (!Number.isFinite(at)) at = 0;

    const r = nearest(x, y, Math.floor(at));
    const i = r.i, u = r.u, j = i === n - 1 ? 0 : i + 1;

    const sdx = QX[j] - QX[i], sdy = QY[j] - QY[i];
    const sl = Math.sqrt(sdx * sdx + sdy * sdy) || 1;
    const ex = x - (QX[i] + u * sdx), ey = y - (QY[i] + u * sdy);
    const e = (ex * -sdy + ey * sdx) / sl;          // + = left of the line

    let dphi = HEAD[j] - HEAD[i];
    while (dphi > Math.PI) dphi -= 2 * Math.PI;
    while (dphi < -Math.PI) dphi += 2 * Math.PI;
    const phi = HEAD[i] + dphi * u;
    let psi = head - phi;
    while (psi > Math.PI) psi -= 2 * Math.PI;
    while (psi < -Math.PI) psi += 2 * Math.PI;

    const kappa = lerpA(KQ, i, u);
    const v2 = v * v > 4 ? v * v : 4;

    // ---- race awareness: clear cars that are in my path, hold back if I cannot
    let avoid = 0, capSp = Infinity;
    const oth = CFG.raceOn ? state.others : null;
    if (oth && oth.length) {
      const half = n * 0.5;
      const lineOff = lerpA(OFF, i, u);
      for (let q = 0; q < oth.length; q++) {
        const o = oth[q];
        if (!o || !Number.isFinite(o.x) || !Number.isFinite(o.at)) continue;
        let dAt = o.at - at;
        if (dAt > half) dAt -= n; else if (dAt < -half) dAt += n;
        const gap = dAt * SP;
        if (gap < -4 || gap > 32 || v < 3) continue;
        const dLat = o.offset - state.offset;      // + = they sit left of me
        if (dLat <= -4.1 || dLat >= 4.1) continue; // already clear alongside
        // Only a rival who is far slower is worth disturbing the line for:
        // trading paint costs the chaser 3%, which is cheaper than a bad pass.
        if (o.speed > v * CFG.rslow) continue;
        const want = dLat > 0 ? dLat - 4.1 : dLat + 4.1;
        const room = want < 0 ? lineOff + EDGE : EDGE - lineOff;
        if (Math.abs(want) <= room) {
          if (Math.abs(want) > Math.abs(avoid)) avoid = want;
        } else {
          if (CFG.rlat) {
            const part = want < 0 ? -room : room;
            if (Math.abs(part) > Math.abs(avoid)) avoid = part;
          }
          if (CFG.rcap && gap < 26) {
            const c = o.speed * 0.93 + Math.max(0, gap - 10) * 0.35;
            if (c < capSp) capSp = c;
          }
        }
      }
    }

    // ---- steering: curvature feed-forward + error feedback
    const steerRaw = (kappa - (CFG.kp * (e - avoid) + CFG.kd * v * psi) / v2) / MC;

    // ---- speed target, plus the profile's own acceleration as feed-forward
    let tgt = lerpA(VC, i, u) * CFG.margin;
    if (capSp < tgt) tgt = capSp;
    const vN = lerpA(VC, j, u);
    const dsSeg = DS[i] > 0.05 ? DS[i] : 0.05;
    const aFF = (vN * vN - tgt * tgt) / (2 * dsSeg);
    const dv = tgt - v;
    let aWant = CFG.ff * aFF + (dv >= 0 ? dv * CFG.sk : dv * CFG.skb);
    if (aWant > ENGINE) aWant = ENGINE; else if (aWant < -BRAKE) aWant = -BRAKE;

    const grass = Math.abs(state.offset) > HALF;
    const dragNow = DRAG * v * v + (grass ? GRASS_DRAG * v : 0);
    let aCmd = aWant + dragNow;                    // what the engine must produce

    // ---- lateral acceleration the steering wants.
    //      Use the true speed here, not the floored one: a car that has nearly
    //      stopped must not claim the whole grip budget and refuse to move.
    const vv = v * v;
    let ay = vv * MC * steerRaw;

    // ---- grip circle: cap the steering claim, give the rest to the pedals
    const ayCap = (grass ? GRIP_GRASS : GRIP) * CFG.latRes;
    if (ay > ayCap) ay = ayCap; else if (ay < -ayCap) ay = -ayCap;
    const room = ayCap * ayCap - ay * ay;
    const budget = room > 0 ? Math.sqrt(room) : 0;
    if (aCmd > budget) aCmd = budget;
    if (-aCmd > budget) aCmd = -budget;

    const steer = clamp(ay / (vv > 1e-6 ? vv : 1e-6) / MC, -1, 1);

    let throttle;
    if (aCmd >= 0) {
      const cap = Math.min(ENGINE, POWER / (v > 1 ? v : 1));
      throttle = cap > 0.01 ? aCmd / cap : 0;
    } else {
      throttle = aCmd / BRAKE;
    }
    return { steer, throttle: clamp(throttle, -1, 1) };
  }

  drive.plan = plan;
  return drive;
}
