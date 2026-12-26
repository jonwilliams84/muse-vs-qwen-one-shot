export const team = { name: 'Apex Axiom', colour: '#ff6b35' };

const MAX_CURVE = 0.18;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = a => {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
};

export function createDriver(track) {
  const p = track.points;
  const n = p.length;
  const spacing = track.length / n;
  const x = new Float64Array(n), y = new Float64Array(n);
  const curvature = new Float64Array(n), speed = new Float64Array(n), raceSpeed = new Float64Array(n);
  let maxCurvature = 0;

  for (let i = 0; i < n; i++) {
    x[i] = p[i][0]; y[i] = p[i][1];
    const a = p[(i + n - 1) % n], b = p[(i + 1) % n];
    const incoming = Math.atan2(p[i][1] - a[1], p[i][0] - a[0]);
    const outgoing = Math.atan2(b[1] - p[i][1], b[0] - p[i][0]);
    const length = (Math.hypot(p[i][0] - a[0], p[i][1] - a[1]) +
      Math.hypot(b[0] - p[i][0], b[1] - p[i][1])) * 0.5;
    curvature[i] = wrap(outgoing - incoming) / Math.max(length, 0.1);
    maxCurvature = Math.max(maxCurvature, Math.abs(curvature[i]));
  }

  // Plan corner speeds and the braking distance needed to reach them. The
  // profile is deliberately a little optimistic; the input allocator below
  // enforces the tyres' actual 22-unit road grip limit.
  const grip = 24;
  for (let i = 0; i < n; i++) speed[i] = Math.min(58, Math.sqrt(grip / Math.max(Math.abs(curvature[i]), 1e-5)));
  for (let pass = 0; pass < 3; pass++) {
    for (let i = n - 1; i >= 0; i--) {
      const next = (i + 1) % n;
      const braking = 11;
      speed[i] = Math.min(speed[i], Math.sqrt(speed[next] * speed[next] + 2 * braking * spacing));
    }
  }

  // Races can use a faster profile on corner-dense layouts without long
  // straights. Solo always uses the more conservative profile above.
  let straightRun = 0, longestStraight = 0;
  for (let i = 0; i < 2 * n; i++) {
    if (Math.abs(curvature[i % n]) < 0.01) straightRun++;
    else straightRun = 0;
    longestStraight = Math.max(longestStraight, straightRun);
  }
  const raceFast = maxCurvature > 0.07 && longestStraight * spacing < 220;
  for (let i = 0; i < n; i++) raceSpeed[i] = Math.min(58, Math.sqrt(30 / Math.max(Math.abs(curvature[i]), 1e-5)));
  for (let pass = 0; pass < 3; pass++) {
    for (let i = n - 1; i >= 0; i--) {
      const next = (i + 1) % n;
      const braking = Math.max(8, 12 - 5 * Math.min(1, Math.abs(curvature[i]) / 0.06));
      raceSpeed[i] = Math.min(raceSpeed[i], Math.sqrt(raceSpeed[next] * raceSpeed[next] + 2 * braking * spacing));
    }
  }

  const sample = (values, at) => {
    const f = Math.floor(at), u = at - f;
    const i = ((f % n) + n) % n, j = (i + 1) % n;
    return values[i] * (1 - u) + values[j] * u;
  };
  const point = (at) => {
    const f = Math.floor(at), u = at - f;
    const i = ((f % n) + n) % n, j = (i + 1) % n;
    return [x[i] * (1 - u) + x[j] * u, y[i] * (1 - u) + y[j] * u];
  };

  let aggression = 1, wasRisk = false;
  return function drive(state) {
    const v = Math.max(0, state.speed || 0);
    const at = Number.isFinite(state.at) ? state.at : 0;
    const risk = state.grass || Math.abs(state.offset || 0) > 5.8;
    if (risk && !wasRisk) aggression = Math.max(0.8, aggression * 0.98);
    wasRisk = risk;

    const lookahead = clamp(6 + v * 0.8, 6, 36);
    const targetAt = at + lookahead / spacing;
    const target = point(targetAt);
    const dx = target[0] - state.x, dy = target[1] - state.y;
    const distance = Math.max(1, Math.hypot(dx, dy));
    const error = wrap(Math.atan2(dy, dx) - state.heading);
    let steer = clamp(2 * Math.sin(error) / distance / MAX_CURVE, -1, 1);

    const localAt = ((at % n) + n) % n;
    const startDistance = Math.min(localAt, n - localAt);
    const edgeGain = startDistance < 6 ? 0.14 : 0.04;
    const edge = Math.abs(state.offset || 0);
    if (edge > 4) steer = clamp(steer - Math.sign(state.offset) * (edge - 4) * edgeGain, -1, 1);

    const targetSpeed = sample(state.others && state.others.length && raceFast ? raceSpeed : speed, at + 0.5 / spacing) * aggression;
    const drag = 0.0022 * v * v + (state.grass ? 0.5 * v : 0);
    const engine = Math.min(12, 420 / Math.max(v, 1));
    let ax = clamp((targetSpeed - v) * 4 + drag, -20, engine);

    // Predict the wheel's rate-limited update. While braking, use grip for
    // deceleration first; while accelerating, preserve steering and reduce
    // longitudinal demand. This avoids the simulator's slide penalty.
    const currentSteer = state.steer || 0;
    let nextSteer = currentSteer + clamp(steer - currentSteer, -0.1, 0.1);
    const gripNow = state.grass ? 7 : 22;
    let lateral = v * v * MAX_CURVE * nextSteer;
    if (v > 0.1 && ((ax < 0 && Math.abs(lateral) > Math.sqrt(Math.max(0, gripNow * gripNow - ax * ax))) ||
      (ax >= 0 && Math.abs(lateral) > gripNow))) {
      const lateralAllowance = ax < 0 ? Math.sqrt(Math.max(0, gripNow * gripNow - ax * ax)) : gripNow;
      const maxSteer = lateralAllowance / (v * v * MAX_CURVE);
      const safeSteer = clamp(clamp(nextSteer, -maxSteer, maxSteer), currentSteer - 0.1, currentSteer + 0.1);
      steer = clamp(safeSteer, -1, 1);
      nextSteer = currentSteer + clamp(steer - currentSteer, -0.1, 0.1);
      lateral = v * v * MAX_CURVE * nextSteer;
    }
    const available = Math.sqrt(Math.max(0, gripNow * gripNow - lateral * lateral));
    if (Math.abs(ax) > available) ax = Math.sign(ax) * available;
    const throttle = clamp(ax >= 0 ? ax / Math.max(engine, 0.1) : ax / 20, -1, 1);
    return { steer, throttle };
  };
}
