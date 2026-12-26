// driver.js — "Apex Predators"
// A racing driver for the Grand Prix sim. Uses only track + state. No files, clock, network or randomness.

const KMAX = 0.18;                       // max curvature the steering can command
const GRIP = 22;                         // tyre grip on road
const ENGINE = 12, POWER = 420, BRAKE = 20, DRAG = 0.0022;

export const team = { name: 'Apex Predators', colour: '#e10600' };

export function createDriver(track) {
  const P = track.points;
  const n = P.length;
  const dsAvg = track.length / n;

  // ---------- centre line tangents and left normals ----------
  const nx = new Float64Array(n), ny = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = P[(i - 1 + n) % n], b = P[(i + 1) % n];
    let dx = b[0] - a[0], dy = b[1] - a[1];
    const L = Math.hypot(dx, dy) || 1e-9;
    dx /= L; dy /= L;
    nx[i] = -dy; ny[i] = dx;             // left-hand normal
  }

  // ---------- racing line ----------
  // Coordinate descent on the per-point lateral offsets, minimising a
  // grip-limited lap-time proxy: sum over segments of ds / v(sqrt(GL/|k|)),
  // plus a small smoothing regulariser. This prefers big-radius lines
  // (outside-inside-outside) rather than the shortest path, which would
  // hug the inside edge of tight corners.
  const LIM = 5.75;                      // stay a little off the grass
  const GL0 = 20.5;                      // grip used by the time proxy
  const VTOP0 = 57;
  const REG = 0.004;                     // smoothness weight
  const Wc = 2;                          // curvature window (points)
  const off = new Float64Array(n);       // line offset from centre line (+ = left)
  const qx = new Float64Array(n), qy = new Float64Array(n);
  const rebuild = () => {
    for (let i = 0; i < n; i++) { qx[i] = P[i][0] + off[i] * nx[i]; qy[i] = P[i][1] + off[i] * ny[i]; }
  };
  rebuild();

  // time to cross segment j (Q_j -> Q_j+1) at grip-limited speed
  const segTime = (j) => {
    const a = (j - Wc + n) % n, c = (j + Wc) % n;
    const abx = qx[j] - qx[a], aby = qy[j] - qy[a];
    const wx = qx[c] - qx[a], wy = qy[c] - qy[a];
    const la = Math.hypot(abx, aby) || 1e-9;
    const lb = Math.hypot(qx[c] - qx[j], qy[c] - qy[j]) || 1e-9;
    const lc = Math.hypot(wx, wy) || 1e-9;
    const k = Math.abs(2 * (abx * wy - aby * wx) / (la * lb * lc));
    let v = Math.sqrt(GL0 / Math.max(k, 1e-4));
    if (v > VTOP0) v = VTOP0;
    const dsj = Math.hypot(qx[(j + 1) % n] - qx[j], qy[(j + 1) % n] - qy[j]);
    return dsj / v;
  };

  // local cost of index i: segments Wc either side + regulariser terms
  const localCost = (i) => {
    let s = 0;
    for (let j = i - Wc; j <= i + Wc; j++) s += segTime((j + n) % n);
    const im = (i - 1 + n) % n;
    s += REG * (off[i] - off[im]) * (off[i] - off[im]);
    s += REG * (off[(i + 1) % n] - off[i]) * (off[(i + 1) % n] - off[i]);
    return s;
  };

  const USE_LINE = false;                // true: coordinate-descent racing line
  const STEPS = USE_LINE ? [4, 2, 1, 0.5, 0.25, 0.1, 0.05] : [];
  for (let p = 0; p < STEPS.length; p++) {
    const step = STEPS[p];
    let improved = true, guard = 0;
    while (improved && guard < 12) {
      improved = false; guard++;
      const rev = p & 1;
      for (let m = 0; m < n; m++) {
        const i = rev ? n - 1 - m : m;
        const o0 = off[i];
        let bestO = o0, bestC = localCost(i);
        for (const d of [step, -step]) {
          let o = o0 + d;
          if (o > LIM) o = LIM; else if (o < -LIM) o = -LIM;
          if (o === o0) continue;
          off[i] = o; qx[i] = P[i][0] + o * nx[i]; qy[i] = P[i][1] + o * ny[i];
          const c = localCost(i);
          if (c < bestC - 1e-12) { bestC = c; bestO = o; }
        }
        off[i] = bestO; qx[i] = P[i][0] + bestO * nx[i]; qy[i] = P[i][1] + bestO * ny[i];
        if (bestO !== o0) improved = true;
      }
    }
  }
  rebuild();

  // ---------- curvature, spacing and heading of the racing line ----------
  const kap = new Float64Array(n);       // signed curvature (+ = left turn)
  const ds = new Float64Array(n);
  const W = 2;
  for (let i = 0; i < n; i++) {
    const a = (i - W + n) % n, c = (i + W) % n;
    const abx = qx[i] - qx[a], aby = qy[i] - qy[a];
    const wx = qx[c] - qx[a], wy = qy[c] - qy[a];
    const la = Math.hypot(abx, aby) || 1e-9;
    const lb = Math.hypot(qx[c] - qx[i], qy[c] - qy[i]) || 1e-9;
    const lc = Math.hypot(wx, wy) || 1e-9;
    kap[i] = 2 * (abx * wy - aby * wx) / (la * lb * lc);
    ds[i] = Math.hypot(qx[(i + 1) % n] - qx[i], qy[(i + 1) % n] - qy[i]);
  }
  const kapS = new Float64Array(n);      // smoothed curvature
  for (let i = 0; i < n; i++) kapS[i] = (kap[(i - 1 + n) % n] + kap[i] + kap[(i + 1) % n]) / 3;

  const hQ = new Float64Array(n);        // heading of the line
  for (let i = 0; i < n; i++) {
    const a = (i - 1 + n) % n, c = (i + 1) % n;
    hQ[i] = Math.atan2(qy[c] - qy[a], qx[c] - qx[a]);
  }

  // ---------- speed profile ----------
  // Grip-aware: braking and cornering share one grip circle, so the
  // longitudinal force left while carrying curvature k at speed v is
  // sqrt(G2 - (v^2*k)^2). Planning with this yields proper trail braking
  // instead of full-brake zones the car cannot physically deliver.
  const GL = 21.0;                       // cornering grip budget (margin under 22)
  const G2 = 22 * 22;                    // combined grip budget (full grip)
  const VTOP = 57;
  const v2 = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let vc = GL / Math.max(Math.abs(kapS[i]), 1e-4);
    if (vc > VTOP * VTOP) vc = VTOP * VTOP;
    if (vc < 49) vc = 49;                // never plan slower than 7 m/s
    v2[i] = vc;
  }
  for (let round = 0; round < 4; round++) {
    // braking pass (backwards), grip-aware: settle v2[i] <= v2[ip] + 2*aB*ds
    // with aB = min(brake+drag, sqrt(G2 - (v2[i]*k)^2)) by sub-iteration
    for (let i = n - 1; i >= 0; i--) {
      const ip = (i + 1) % n;
      const k = Math.abs(kapS[i]);
      let v2i = v2[i];
      for (let s = 0; s < 3; s++) {
        const ay = v2i * k;
        const aB = Math.min(BRAKE + DRAG * v2i, Math.sqrt(Math.max(4, G2 - ay * ay)));
        const lim = v2[ip] + 2 * aB * ds[i];
        if (lim < v2i) v2i = lim;
      }
      const vg = GL / Math.max(k, 1e-4);
      if (vg < v2i) v2i = vg;
      v2[i] = v2i;
    }
    // acceleration pass (forwards), grip-aware
    for (let i = 0; i < n; i++) {
      const im = (i - 1 + n) % n;
      const vPrev2 = v2[im];
      const vPrev = Math.sqrt(vPrev2);
      const eng = Math.min(ENGINE, POWER / Math.max(vPrev, 0.5)) - DRAG * vPrev2;
      const ay = vPrev2 * Math.abs(kapS[im]);
      const axMax = Math.sqrt(Math.max(0, G2 - ay * ay));
      let aF = Math.min(eng, axMax);
      if (aF < 0.5) aF = 0.5;
      const lim = vPrev2 + 2 * aF * ds[im];
      if (lim < v2[i]) v2[i] = lim;
    }
  }
  const vprof = new Float64Array(n);
  for (let i = 0; i < n; i++) vprof[i] = Math.sqrt(v2[i]);

  // debug hook (harmless at runtime; used by bench tooling)
  const dbg = { off, kapS, vprof, qx, qy };

  // ---------- helpers ----------
  const wrapPi = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const lerpIdx = (arr, x) => {
    x %= n; if (x < 0) x += n;
    const i0 = Math.floor(x), f = x - i0, i1 = (i0 + 1) % n;
    return arr[i0] + (arr[i1] - arr[i0]) * f;
  };
  const lerpAng = (x) => {
    x %= n; if (x < 0) x += n;
    const i0 = Math.floor(x), f = x - i0, i1 = (i0 + 1) % n;
    return hQ[i0] + wrapPi(hQ[i1] - hQ[i0]) * f;
  };

  // tunables
  const KP = 0.9, KY = 0.16;             // heading / lateral feedback gains
  const LD0 = 6.5, LDV = 0.38, LD_MAX = 20;

  function drive(state) {
    try {
      // ----- sanitize every input so a malformed state can never NaN-propagate -----
      const num = (val, d) => (typeof val === 'number' && Number.isFinite(val)) ? val : d;
      const st = state || {};
      const heading = num(st.heading, 0);
      let v = num(st.speed, 0);
      if (v < 0) v = 0; else if (v > 80) v = 80;
      let at = num(st.at, 0);
      at = ((at % n) + n) % n;                       // wrap into [0, n), keeps fraction
      let offset = num(st.offset, 0);
      if (offset > 60) offset = 60; else if (offset < -60) offset = -60;
      const grass = st.grass === true;
      const px = num(st.x, 0), py = num(st.y, 0);

      // ----- race awareness: bias and speed caps from other cars -----
      let bias = 0, vtCap = Infinity;
      const others = Array.isArray(st.others) ? st.others : null;
      if (others) {
        const ch = Math.cos(heading), sh = Math.sin(heading);
        for (let q = 0; q < others.length; q++) {
          const o = others[q];
          if (!o) continue;
          const ox = num(o.x, px), oy = num(o.y, py);   // NaN car -> our pos -> skipped below
          const osp = num(o.speed, 0);
          const dx = ox - px, dy = oy - py;
          const fwd = dx * ch + dy * sh;
          if (fwd <= 0 || fwd > 24) continue;
          const lat = -dx * sh + dy * ch;               // + = they are on our left
          if (lat > 4.5 || lat < -4.5) continue;
          if (v > osp + 0.5) {                          // we are catching a slower car: give room
            let closeness = (24 - fwd) / 16; if (closeness > 1) closeness = 1;
            const sf = Math.min(1, 0.35 + (v - osp) / 5);
            bias += (lat >= 0 ? -1 : 1) * 3.4 * closeness * sf;
          } else if (fwd < 10) {                        // a faster car is pulling away: don't overshoot into it
            const cap = osp - 1.0;
            if (cap < vtCap) vtCap = cap;
          }
        }
      }

      // ----- steering: follow the racing line -----
      let Ld = LD0 + LDV * v; if (Ld > LD_MAX) Ld = LD_MAX;
      const ja = at + Ld / dsAvg;
      const hTar = lerpAng(ja);
      let offTar = lerpIdx(off, ja) + bias;
      if (offTar > 5.6) offTar = 5.6; else if (offTar < -5.6) offTar = -5.6;
      const ePsi = wrapPi(hTar - heading);
      let eY = offTar - offset;
      if (eY > 4) eY = 4; else if (eY < -4) eY = -4;
      let kappa = lerpIdx(kapS, at) + KP * ePsi + KY * eY;
      if (kappa > KMAX) kappa = KMAX; else if (kappa < -KMAX) kappa = -KMAX;
      let steer = kappa / KMAX;
      if (!Number.isFinite(steer)) steer = 0;
      if (steer > 1) steer = 1; else if (steer < -1) steer = -1;

      // ----- throttle: energy-based tracking of the speed profile -----
      let vt = lerpIdx(vprof, at + 1.0);
      if (!Number.isFinite(vt)) vt = 0;
      if (vt > vtCap) vt = vtCap;
      if (grass) {
        const gv = Math.sqrt(6.3 / Math.max(Math.abs(lerpIdx(kapS, at)), 1e-3));
        if (vt > gv) vt = gv;
      }
      const err2 = vt * vt - v * v;
      let th;
      if (err2 >= 0) {
        const dA = 4 + 0.25 * v;
        const aNeed = err2 / (2 * dA);
        const aEng = Math.min(ENGINE, POWER / Math.max(v, 1)) - DRAG * v * v;
        th = aNeed / (aEng > 1 ? aEng : 1);
      } else {
        const dB = 6 + 0.4 * v;
        th = (err2 / (2 * dB)) / BRAKE;
      }
      if (!Number.isFinite(th)) th = 0;
      if (th > 1) th = 1; else if (th < -1) th = -1;
      if (grass && th > 0.5) th = 0.5;

      return { steer, throttle: th };
    } catch (e) {
      return { steer: 0, throttle: 0 };               // never throw; coast is safer than braking
    }
  }
  drive._dbg = dbg;
  return drive;
}
