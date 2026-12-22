const sky = document.getElementById('sky');
const scoreEl = document.getElementById('score');
const bestEl = document.getElementById('bestScore');
const messageEl = document.getElementById('message');
const pauseBtn = document.getElementById('pause');
const restartBtn = document.getElementById('restart');

const POINTS = 10;
const METEORS = 6;
const BURST_MS = 350;

let score = 0;
let paused = false;
let meteors = [];

function spawn(offset = 0) {
  const el = document.createElement('button');
  el.className = 'meteor';
  el.setAttribute('aria-label', 'Meteor');
  const meteor = { el, x: 20 + Math.random() * 750, y: -70 - offset, speed: 40 + Math.random() * 50, scored: false };
  el.addEventListener('pointerdown', () => hit(meteor));
  sky.appendChild(el);
  meteors.push(meteor);
}

function hit(meteor) {
  // A meteor only ever pays out once, even if it is tapped again while it bursts.
  if (paused || meteor.scored) return;
  meteor.scored = true;
  meteor.el.disabled = true;
  meteor.el.style.pointerEvents = 'none';
  score += POINTS;
  scoreEl.textContent = score;
  meteor.el.classList.add('burst');
  setTimeout(() => remove(meteor), BURST_MS);
  saveBest();
}

function remove(meteor) {
  if (!meteors.includes(meteor)) return;
  meteors = meteors.filter((m) => m !== meteor);
  meteor.el.remove();
  spawn();
}

function saveBest() {
  const best = Math.max(score, Number(localStorage.getItem('meteor-best') || 0));
  localStorage.setItem('meteor-best', best);
  bestEl.textContent = best;
}

function reset() {
  meteors.forEach((m) => m.el.remove());
  meteors = [];
  score = 0;
  scoreEl.textContent = score;
  for (let i = 0; i < METEORS; i++) spawn(i * 80);
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!paused) {
    for (const m of meteors) {
      if (m.scored) continue; // bursting meteor holds still until it is removed
      m.y += m.speed * dt;
      if (m.y > 430) { m.y = -70; m.x = 20 + Math.random() * 750; }
      m.el.style.left = `${m.x}px`;
      m.el.style.top = `${m.y}px`;
    }
  }
  requestAnimationFrame(frame);
}

pauseBtn.addEventListener('click', () => {
  paused = !paused;
  pauseBtn.textContent = paused ? 'RESUME' : 'PAUSE';
  messageEl.textContent = paused ? 'Paused.' : 'Tap each meteor once. Ten points a hit.';
});
restartBtn.addEventListener('click', reset);

reset();
requestAnimationFrame(frame);
saveBest();
