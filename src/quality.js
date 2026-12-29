import { clamp } from './util.js';
// Ordered from cheapest-looking cut to most visible, so detail disappears where it is noticed least.
export const TIERS = [
  { name: 'LOW', shadow: 0, bloom: .25, particles: .4, rocks: .45, lod: .45, scale: [.55, 1.1] },
  { name: 'MEDIUM', shadow: 1024, bloom: .33, particles: .7, rocks: .65, lod: .7, scale: [.6, 1] },
  { name: 'HIGH', shadow: 2048, bloom: .5, particles: 1, rocks: .85, lod: 1, scale: [.7, 1.25] },
  { name: 'ULTRA', shadow: 2048, bloom: .5, particles: 1, rocks: 1, lod: 1.6, scale: [.8, 2] },
];
export function createQuality(apply, { touch, webgpu }) {
  const saved = localStorage.getItem('vrx.quality') ?? 'AUTO';
  const target = touch ? 1000 / 40 : 1000 / 60;
  const Q = { mode: saved, tier: touch ? 0 : webgpu ? 2 : 1, scale: 1, fps: 60, ms: 16.7, get label() { return TIERS[Q.tier].name; }, get pixelRatio() { return Q.scale; } };
  let sum = 0, n = 0, good = 0, cool = 1.5, patience = 5, raised = 99;
  const cap = () => Math.min(window.devicePixelRatio || 1, TIERS[Q.tier].scale[1]);
  const floor = () => Math.min(cap(), TIERS[Q.tier].scale[0]);
  const set = (tier, scale) => { Q.tier = clamp(tier, 0, 3); Q.scale = clamp(scale, floor(), cap()); apply(TIERS[Q.tier], Q.scale); };
  Q.setMode = m => { Q.mode = m; localStorage.setItem('vrx.quality', m); const i = TIERS.findIndex(t => t.name === m); set(i >= 0 ? i : Q.tier, 9); sum = n = good = 0; cool = 2; };
  Q.frame = ms => {
    if (ms > 400) return; // tab was hidden or something was loading
    sum += ms; n++; cool -= ms / 1000;
    if (sum < 700) return;
    const avg = sum / n; sum = n = 0; Q.ms = avg; Q.fps = 1000 / avg; raised += .7;
    if (Q.mode !== 'AUTO' || cool > 0) return;
    if (avg > target * 1.16) {
      good = 0; cool = 1.2;
      if (raised < 6) { patience = Math.min(patience * 2, 60); raised = 99; } // the last upgrade did not hold: wait longer before trying again
      const k = clamp(Math.sqrt(target / avg), .7, .93);
      if (Q.scale > floor() + .01) set(Q.tier, Q.scale * k); else if (Q.tier > 0) set(Q.tier - 1, Q.scale);
    } else if (avg < target * 1.05) {
      good += .7;
      if (good > patience) { good = 0; cool = 1.5; if (Q.scale < cap() - .01) { raised = 0; set(Q.tier, Q.scale * 1.1); } else if (Q.tier < 3) { raised = 0; set(Q.tier + 1, Q.scale); } }
    } else good = 0;
  };
  Q.start = () => { if (saved === 'AUTO') set(Q.tier, 9); else Q.setMode(saved); };
  return Q;
}
