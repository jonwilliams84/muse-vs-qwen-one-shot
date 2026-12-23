// sim.js: the Grand Prix car simulator. One fixed step is 1/60 second. Do not change this file.
export const DT = 1 / 60, HALF_WIDTH = 6, GRIP = 22, GRIP_GRASS = 7, ENGINE = 12, POWER = 420, BRAKE = 20, DRAG = 0.0022, GRASS_DRAG = 0.5, MAX_CURVE = 0.18, STEER_RATE = 6;
const clamp = (v, a, b) => Math.max(a, Math.min(b, Number.isFinite(v) ? v : 0));
// nearest point on the centre line. hint = last known index, so the search is local
export function locate(track, x, y, hint) {
  const P = track.points, n = P.length; let best = 1e18, at = 0, off = 0; const from = hint === undefined ? 0 : hint - 12, to = hint === undefined ? n : hint + 13;
  for (let k = from; k < to; k++) { const i = ((k % n) + n) % n, a = P[i], b = P[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], u = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy), 0, 1), ex = x - a[0] - u * dx, ey = y - a[1] - u * dy, d = ex * ex + ey * ey;
    if (d < best) { best = d; at = i + u; off = Math.sign(dx * ey - dy * ex) * Math.sqrt(d); } }
  return { at, offset: off }; // at = position along the line in points, offset = metres from the centre (positive = left)
}
export function start(track, slot = 0) { // grid slots: two metres either side of the line, eight metres apart
  const P = track.points, n = P.length, i = (n - 4 * (slot + 1)) % n, a = P[i], b = P[(i + 1) % n], h = Math.atan2(b[1] - a[1], b[0] - a[0]), s = slot % 2 ? -2 : 2;
  return { x: a[0] - Math.sin(h) * s, y: a[1] + Math.cos(h) * s, heading: h, speed: 0, steer: 0, at: i, offset: s, lap: -1, progress: i - n, time: 0, grass: false, slide: 0 };
}
export function step(track, c, input) { // input {steer: -1 right .. 1 left, throttle: -1 brake .. 1 full}
  const want = clamp(input && input.steer, -1, 1), th = clamp(input && input.throttle, -1, 1);
  c.steer += clamp(want - c.steer, -STEER_RATE * DT, STEER_RATE * DT); // the wheel takes time to turn
  let ax = th >= 0 ? th * Math.min(ENGINE, POWER / Math.max(c.speed, 1)) : th * BRAKE, k = c.steer * MAX_CURVE, ay = c.speed * c.speed * k;
  const grip = c.grass ? GRIP_GRASS : GRIP, ask = Math.hypot(ax, ay), f = ask > grip ? grip / ask : 1; c.slide = ask > grip ? ask / grip - 1 : 0; ax *= f; ay *= f; // tyres share one grip limit between turning and accelerating
  ax -= DRAG * c.speed * c.speed + (c.grass ? GRASS_DRAG * c.speed : 0) + Math.min(c.slide, 2) * 2;
  c.speed = Math.max(0, c.speed + ax * DT); c.heading += c.speed > 0.1 ? (ay / c.speed) * DT : 0; c.x += Math.cos(c.heading) * c.speed * DT; c.y += Math.sin(c.heading) * c.speed * DT;
  const n = track.points.length, l = locate(track, c.x, c.y, Math.floor(c.at)); let d = l.at - c.at; if (d > n / 2) d -= n; if (d < -n / 2) d += n;
  c.progress += d; c.at = l.at; c.offset = l.offset; c.grass = Math.abs(l.offset) > HALF_WIDTH; c.lap = Math.floor(c.progress / n); c.time += DT;
}
export function view(c) { return { x: c.x, y: c.y, heading: c.heading, speed: c.speed, steer: c.steer, at: c.at, offset: c.offset, lap: c.lap, grass: c.grass, time: c.time }; } // what a driver is told
// a solo run: standing start, two laps. Returns the times, or null if it is not finished within limit seconds
export function solo(track, driver, limit = 240) {
  const c = start(track), d = driver(structuredClone(track)), laps = []; let lap = -1, t0 = 0, grass = 0; const path = [];
  while (c.time < limit) { const o = view(c); o.others = []; step(track, c, d(o)); if (c.grass) grass++; path.push([c.x, c.y, c.heading, c.speed]); if (c.lap > lap) { if (lap >= 0) laps.push(c.time - t0); t0 = c.time; lap = c.lap; if (laps.length === 2) return { total: c.time, laps, grass: grass * DT, path }; } }
  return { total: null, laps, grass: grass * DT, path };
}
// a race: every car on track together, cars push each other apart when closer than 3.2 metres
export function race(track, drivers, laps = 3, limit = 400) {
  const cars = drivers.map((_, i) => start(track, i)), D = drivers.map(d => d(structuredClone(track))), done = drivers.map(() => null), path = drivers.map(() => []); let t = 0;
  while (t < limit && done.some(x => x === null)) {
    const V = cars.map(view), I = cars.map((c, i) => { if (done[i] !== null) return { steer: 0, throttle: 0 }; const o = V[i]; o.others = V.filter((_, j) => j !== i).map(v => ({ x: v.x, y: v.y, heading: v.heading, speed: v.speed, at: v.at, offset: v.offset, lap: v.lap })); try { return D[i](o); } catch { return { steer: 0, throttle: -1 }; } });
    cars.forEach((c, i) => { if (done[i] === null) step(track, c, I[i]); }); t += DT;
    for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) { const a = cars[i], b = cars[j]; if (done[i] !== null || done[j] !== null) continue; const dx = b.x - a.x, dy = b.y - a.y, q = Math.hypot(dx, dy) || 1e-6; if (q < 3.2) { const p = (3.2 - q) / 2 / q; a.x -= dx * p; a.y -= dy * p; b.x += dx * p; b.y += dy * p; const ahead = Math.cos(a.heading) * dx + Math.sin(a.heading) * dy > 0; (ahead ? a : b).speed *= 0.97; } }
    cars.forEach((c, i) => { path[i].push([c.x, c.y, c.heading, c.speed]); if (done[i] === null && c.lap >= laps) done[i] = t; });
  }
  return { times: done, progress: cars.map(c => c.progress / track.points.length), path };
}
