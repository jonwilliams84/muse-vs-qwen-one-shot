export const team = { name: 'Apex Pixel', colour: '#ff3d81' };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;

export function createDriver(track) {
  const P = track.points, n = P.length;
  const arc = new Array(n + 1), heading = new Array(n), curvature = new Array(n);
  let total = 0;
  arc[0] = 0;
  for (let i = 0; i < n; i++) {
    const a = P[i], b = P[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1];
    total += Math.hypot(dx, dy);
    arc[i + 1] = total;
    heading[i] = Math.atan2(dy, dx);
  }

  // Small tracks need a narrower line and lower corner-speed targets.  The
  // threshold is in metres per sample, so it also works for rescaled tracks.
  const smallTrack = total / n < 1.925;
  const grip = smallTrack ? 18 : 22;
  const curveGrip = smallTrack ? 20 : 22;
  const steerGain = smallTrack ? 4.4 : 5.2;
  const lookBase = smallTrack ? 4 : 3;
  const lookSpeed = smallTrack ? 0.3 : 0.35;
  const lookMax = smallTrack ? 20 : 22;
  const elasticIterations = smallTrack ? 150 : 190;
  const elasticBound = smallTrack ? 3 : 5;

  // Elastic-band racing line, projected back onto centre-line normals.
  const Q = P.map(p => [p[0], p[1]]);
  const nx = new Array(n), ny = new Array(n), offset = new Array(n).fill(0);
  const nextOffset = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = P[(i - 1 + n) % n], b = P[(i + 1) % n];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    nx[i] = -dy / l; ny[i] = dx / l;
  }
  for (let iteration = 0; iteration < elasticIterations; iteration++) {
    for (let i = 0; i < n; i++) {
      const a = Q[(i - 1 + n) % n], b = Q[(i + 1) % n];
      const mx = (a[0] + b[0]) * 0.5, my = (a[1] + b[1]) * 0.5;
      nextOffset[i] = clamp((mx - P[i][0]) * nx[i] + (my - P[i][1]) * ny[i], -elasticBound, elasticBound);
    }
    for (let i = 0; i < n; i++) {
      offset[i] += 0.3 * (nextOffset[i] - offset[i]);
      Q[i][0] = P[i][0] + nx[i] * offset[i];
      Q[i][1] = P[i][1] + ny[i] * offset[i];
    }
  }
  for (let i = 0; i < n; i++) {
    const a = Q[i], b = Q[(i + 1) % n];
    heading[i] = Math.atan2(b[1] - a[1], b[0] - a[0]);
  }
  for (let i = 0; i < n; i++) {
    const h0 = heading[(i - 2 + n) % n], h1 = heading[(i + 1) % n];
    let d = h1 - h0;
    while (d > Math.PI) d -= TAU;
    while (d < -Math.PI) d += TAU;
    curvature[i] = d / 6;
  }

  // Corner limits followed by a braking pass make the speed profile reachable.
  const speed = new Array(n);
  for (let i = 0; i < n; i++) {
    let k = 0;
    for (let j = -2; j <= 2; j++) k = Math.max(k, Math.abs(curvature[(i + j + n) % n]));
    speed[i] = Math.min(58, Math.sqrt(grip / Math.max(k, 0.00001)));
  }
  for (let pass = 0; pass < 4; pass++) {
    for (let j = n - 1; j >= 0; j--) {
      const i = (j + n) % n, next = (i + 1) % n, ds = arc[i + 1] - arc[i];
      speed[i] = Math.min(speed[i], Math.sqrt(speed[next] * speed[next] + 40 * ds));
    }
  }

  function locateDistance(distance) {
    const d = ((distance % total) + total) % total;
    let lo = 0, hi = n;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (arc[mid] <= d) lo = mid; else hi = mid;
    }
    const i = Math.min(lo, n - 1);
    return { i, f: clamp((d - arc[i]) / (arc[i + 1] - arc[i]), 0, 1) };
  }
  function pointAt(distance) {
    const { i, f } = locateDistance(distance), a = Q[i], b = Q[(i + 1) % n];
    return { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f };
  }
  function speedAt(distance) {
    const { i, f } = locateDistance(distance);
    return speed[i] + (speed[(i + 1) % n] - speed[i]) * f;
  }

  function drive(s) {
    const v = Math.max(0, s.speed);
    const ai = Math.floor(s.at), af = s.at - ai, aiMod = ((ai % n) + n) % n;
    const atDistance = arc[aiMod] + af * (arc[aiMod + 1] - arc[aiMod]);
    const look = clamp(lookBase + v * lookSpeed, 8, lookMax);
    const target = pointAt(atDistance + look);
    const dx = target.x - s.x, dy = target.y - s.y, dist = Math.max(1, Math.hypot(dx, dy));
    const alpha = Math.atan2(dy, dx) - s.heading;
    const wrapped = Math.atan2(Math.sin(alpha), Math.cos(alpha));
    const wantedCurve = steerGain * Math.sin(wrapped) / dist;
    const curveLimit = Math.min(0.18, curveGrip / Math.max(v * v, 1));
    const wantedSteer = clamp(wantedCurve / 0.18, -curveLimit / 0.18, curveLimit / 0.18);

    let targetSpeed = speedAt(atDistance + Math.max(1.5, v * 0.08));
    // If another car is immediately ahead, brake gently but never stop:
    // a stopped car cannot steer out of a collision.
    if (s.others && s.others.length) {
      const fx = Math.cos(s.heading), fy = Math.sin(s.heading);
      for (const o of s.others) {
        const rx = o.x - s.x, ry = o.y - s.y, distance = Math.hypot(rx, ry);
        const forward = rx * fx + ry * fy, lateral = -rx * fy + ry * fx;
        if (forward > 0 && distance < 8 && Math.abs(lateral) < 3.5) {
          targetSpeed = Math.min(targetSpeed, Math.max(3, o.speed - (8 - distance)));
        }
      }
    }
    const error = targetSpeed - v;
    let throttle;
    if (error > 1.2) throttle = 1;
    else if (error < -1) throttle = -1;
    else {
      const engine = Math.min(12, 420 / Math.max(v, 1)), drag = 0.0022 * v * v;
      throttle = clamp(error * 1.4 + drag / engine, -1, 1);
    }
    if (s.grass) throttle = Math.min(throttle, 0.25);
    return { steer: wantedSteer, throttle };
  }
  return drive;
}
