import { locate } from './sim.js';

export function createDriver(track) {
  let hint = 0;

  return function drive(state) {
    const { x, y, heading, speed, at, offset, lap, grass } = state;

    // Find position on centre line
    const pos = locate(track, x, y, Math.floor(hint));
    hint = pos.at;

    // Proportional steering with coefficient 0.005
    // Keeps car centered while avoiding grass
    const steer = -offset * 0.005;

    // Clamp to -1..1
    const clampedSteer = Math.max(-1, Math.min(1, steer));

    // Throttle strategy: full throttle when centered, reduce near edges
    const absOffset = Math.abs(offset);

    let throttle;
    if (grass) {
      // On grass: brake
      throttle = -0.2;
    } else if (speed < 5) {
      // Starting / low speed: moderate throttle
      throttle = 0.3;
    } else if (absOffset < 0.3) {
      // Very centered at speed: full throttle
      throttle = 1;
    } else if (absOffset < 0.5) {
      // Mostly centered at speed: near-full throttle
      throttle = 0.8;
    } else if (absOffset < 1) {
      // Partially centered: partial throttle
      throttle = 0.5;
    } else if (absOffset < 1.5) {
      // In corner: gentle throttle
      throttle = 0.3;
    } else if (absOffset < 2.5) {
      // Near edge: light throttle
      throttle = 0.1;
    } else {
      // Very near edge: brake
      throttle = -0.1;
    }

    // Brake hard if way off track
    if (absOffset > 5) {
      throttle = -0.5;
    }

    return { steer: clampedSteer, throttle };
  };
}

// Team identification
export const team = {
  name: "Neon Racers",
  colour: "#00ffff"
};