// driver.js: racing driver for the Grand Prix sim. ES module, no libraries.
export const team = { name: 'Apex Predators', colour: '#ff3366' };

const G = 22, ENGINE = 12, POWER = 420, BRAKE = 20, DRAG = 0.0022, MC = 0.18, HALF = 6;
const TAU = 6.283185307179586;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
function wrap(a) { a %= TAU; if (a > Math.PI) a -= TAU; else if (a < -Math.PI) a += TAU; return a; }

export function createDriver(track) {
  const P = track.points, n = P.length;
  const C = {
    width: 1.0,    // fraction of HALF_WIDTH the racing line may use
    objP: 2,       // line cost exponent: 2 = min curvature^2 -> smoothest/fastest line
    sweeps: 26,
    latUse: 0.96,  // grip fraction used for cornering in the speed profile
    brakeUse: 0.95,
    accUse: 0.95,
    accLook: 2,    // how far ahead to look for curvature when accelerating
    margin: 0.995,
    lookBase: 6, lookPerV: 0.30, lookMax: 26,
    wPP: 1.0, wFF: 1.6, ke: 0.0, kp: 0.0, // wFF = curvature feed-forward
    vKp: 3.0,
  };
  const Wm = HALF * C.width;

  // ---- base normals (left of travel) ----
  const nx = new Float64Array(n), ny = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = P[(i - 1 + n) % n], b = P[(i + 1) % n];
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    nx[i] = -dy / L; ny[i] = dx / L;
  }

  // ---- racing line: coordinate descent on a local cost ----
  const o = new Float64Array(n);
  const qx = new Float64Array(n), qy = new Float64Array(n);
  const ds = new Float64Array(n), th = new Float64Array(n);
  function rebuild() {
    for (let i = 0; i < n; i++) { qx[i] = P[i][0] + o[i] * nx[i]; qy[i] = P[i][1] + o[i] * ny[i]; }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, dx = qx[j] - qx[i], dy = qy[j] - qy[i];
      ds[i] = Math.hypot(dx, dy); th[i] = Math.atan2(dy, dx);
    }
  }
  rebuild();
  const p = C.objP;
  // cost of the two heading-change terms that depend on o[i]
  function cost(i, ov) {
    const pm = (i - 1 + n) % n, nx1 = (i + 1) % n;
    const ox = P[i][0] + ov * nx[i], oy = P[i][1] + ov * ny[i];
    const ex = ox - qx[pm], ey = oy - qy[pm];
    const L0 = Math.hypot(ex, ey) || 1e-9;
    const a0 = Math.atan2(ey, ex);
    const fx = qx[nx1] - ox, fy = qy[nx1] - oy;
    const L1 = Math.hypot(fx, fy) || 1e-9;
    const a1 = Math.atan2(fy, fx);
    const d0 = wrap(a1 - a0);        // heading change at vertex i
    const d1 = wrap(th[nx1] - a1);   // heading change at vertex i+1
    const w0 = 0.5 * (L0 + L1), w1 = 0.5 * (L1 + ds[nx1]);
    return Math.pow(Math.abs(d0), p) * Math.pow(w0, 1 - p) + Math.pow(Math.abs(d1), p) * Math.pow(w1, 1 - p);
  }
  for (let sweep = 0; sweep < C.sweeps; sweep++) {
    for (let i = 0; i < n; i++) {
      let best = o[i], bestC = cost(i, best);
      for (let k = -8; k <= 8; k++) {
        const c = clamp(best + k * 0.8, -Wm, Wm);
        if (c === best) continue;
        const cc = cost(i, c);
        if (cc < bestC - 1e-12) { bestC = cc; best = c; }
      }
      let st = 0.4;
      while (st > 0.02) {
        let imp = false;
        for (const d of [-st, st]) {
          const c = clamp(best + d, -Wm, Wm);
          if (c === best) continue;
          const cc = cost(i, c);
          if (cc < bestC - 1e-12) { bestC = cc; best = c; imp = true; }
        }
        if (!imp) st *= 0.5;
      }
      o[i] = best;
      qx[i] = P[i][0] + best * nx[i]; qy[i] = P[i][1] + best * ny[i];
    }
    rebuild();
  }

  // ---- line arc length ----
  const arc = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) arc[i + 1] = arc[i] + ds[i];
  const total = arc[n];

  // ---- signed curvature from heading change, smoothed ----
  const kapS = new Float64Array(n);
  {
    const raw = new Float64Array(n), W = 3;
    for (let i = 0; i < n; i++) {
      const pm = (i - 1 + n) % n;
      const dth = wrap(th[i] - th[pm]);
      raw[i] = dth / (0.5 * (ds[pm] + ds[i]));
    }
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let k = -W; k <= W; k++) s += raw[((i + k) % n + n) % n];
      kapS[i] = s / (2 * W + 1);
    }
  }

  // ---- speed profile ----
  const vMax = Math.cbrt(POWER / DRAG);
  const vP = new Float64Array(n);
  {
    const aLat = G * C.latUse;
    for (let i = 0; i < n; i++) {
      const k = Math.abs(kapS[i]);
      vP[i] = k > 1e-6 ? Math.min(vMax, Math.sqrt(aLat / k)) : vMax;
    }
    for (let it = 0; it < 3; it++) { // backward: braking into corners
      for (let s = n - 1; s >= 0; s--) {
        const j = (s + 1) % n;
        const ay = vP[s] * vP[s] * Math.abs(kapS[s]);
        const B = Math.min(BRAKE, Math.sqrt(Math.max(0, G * G - ay * ay))) * C.brakeUse;
        const cand = Math.sqrt(vP[j] * vP[j] + 2 * Math.max(B, 0.5) * ds[s]);
        if (cand < vP[s]) vP[s] = cand;
      }
    }
    for (let it = 0; it < 3; it++) { // forward: acceleration out of corners
      const aL = C.accLook;
      for (let s = 0; s < n; s++) {
        const j = (s - 1 + n) % n;
        const kk = Math.abs(kapS[(s + aL) % n]);
        const ay = vP[s] * vP[s] * kk;
        const cap = Math.min(ENGINE, POWER / Math.max(vP[s], 1));
        const A = Math.min(cap, Math.sqrt(Math.max(0, G * G - ay * ay))) * C.accUse;
        const cand = Math.sqrt(vP[j] * vP[j] + 2 * Math.max(A, 0.5) * ds[j]);
        if (cand < vP[s]) vP[s] = cand;
      }
    }
    for (let i = 0; i < n; i++) vP[i] *= C.margin;
  }

  function idxAtArc(s) {
    let lo = 0, hi = n;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (arc[m] <= s) lo = m; else hi = m; }
    return lo;
  }

  return function drive(state) {
    const v = state.speed;
    let i0 = Math.floor(state.at); if (i0 >= n) i0 = n - 1; if (i0 < 0) i0 = 0;
    const i1 = (i0 + 1) % n;
    const u = clamp(state.at - i0, 0, 1);
    const oL = o[i0] + (o[i1] - o[i0]) * u;
    const e = state.offset - oL;
    let dth = wrap(th[i1] - th[i0]);
    const thL = th[i0] + dth * u;
    const psi = wrap(thL - state.heading);
    // lookahead target on the line (wraps around the lap)
    let sCur = arc[i0] + u * ds[i0];
    let sT = sCur + clamp(C.lookBase + C.lookPerV * v, 4, C.lookMax);
    if (sT >= total) sT -= total;
    const jT = idxAtArc(sT);
    const f = ds[jT] > 1e-9 ? clamp((sT - arc[jT]) / ds[jT], 0, 1) : 0;
    const jn = (jT + 1) % n;
    const Tx = qx[jT] + (qx[jn] - qx[jT]) * f, Ty = qy[jT] + (qy[jn] - qy[jT]) * f;
    const dx = Tx - state.x, dy = Ty - state.y;
    const ld = Math.hypot(dx, dy) || 1e-6;
    const ang = wrap(Math.atan2(dy, dx) - state.heading);
    const kPP = 2 * Math.sin(ang) / Math.max(ld, 1);
    const kCmd = C.wPP * kPP + C.wFF * kapS[i0] + C.ke * e + C.kp * psi;
    const sMax = Math.min(1, (G * 0.98) / (MC * Math.max(v * v, 1)));
    const steer = clamp(kCmd / MC, -sMax, sMax);
    // speed: feed-forward (brake at the rate the PROFILE demands, computed from
    // vP not the actual speed, so a falling target is anticipated) plus feedback
    // for the error. The old code braked from the *actual* speed which both fired
    // on straights when below profile and under-braked when the profile fell away.
    const vT = vP[i0];
    // feed-forward: the deceleration the profile demands over the braking window,
    // computed from profile speeds. Applied only when the car is at/above the
    // profile; when below it, accelerate to catch up instead of braking.
    let aFF = 0;
    const winIdx = clamp(Math.ceil((((v * v) / (2 * BRAKE)) * 1.3 + 10) / 2), 4, n - 1);
    for (let k = 0; k <= winIdx; k++) {
      const j = (i0 + k) % n;
      let d = arc[j] - arc[i0]; if (d < 0) d += total;
      if (d < 0.5) continue;
      const need = (v * v - vP[j] * vP[j]) / (2 * d); // demand from ACTUAL speed
      if (need > aFF) aFF = need;
    }
    let aDes;
    if (v > vT) aDes = -Math.min(aFF, BRAKE) + (vT - v) * C.vKp; // brake for corner + error
    else aDes = (vT - v) * C.vKp; // below profile: accelerate to catch up
    aDes = clamp(aDes, -BRAKE, ENGINE);
    const ay = v * v * MC * steer;
    const aLong = Math.sqrt(Math.max(0, G * G * 0.97 - ay * ay));
    aDes = clamp(aDes, -aLong, aLong);
    let thOut;
    if (aDes >= 0) {
      const cap = Math.min(ENGINE, POWER / Math.max(v, 1));
      thOut = clamp((aDes + DRAG * v * v) / cap, 0, 1);
    } else thOut = clamp((DRAG * v * v + aDes) / BRAKE, -1, 0);
    return { steer, throttle: thOut };
  };
}
