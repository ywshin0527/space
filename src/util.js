import * as THREE from 'three/webgpu';
import { positionView, normalView, faceDirection } from 'three/tsl';

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
export const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
export const pick = a => a[Math.floor(Math.random() * a.length)];
export const randDir = (out = V()) => {
  const z = rand(-1, 1), a = rand(Math.PI * 2), r = Math.sqrt(1 - z * z);
  return out.set(r * Math.cos(a), r * Math.sin(a), z);
};

export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Gradient noise on a hashed lattice. `per` makes it tile with that period.
function grad(ix, iy, iz, x, y, z) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(iz, 2147483647 ^ 0x5bd1e995);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  const k = h & 15, u = k < 8 ? x : y, v = k < 4 ? y : (k === 12 || k === 14 ? x : z);
  return ((k & 1) ? -u : u) + ((k & 2) ? -v : v);
}
const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
export function noise3(x, y, z, per = 0) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  const fx = x - X, fy = y - Y, fz = z - Z, u = fade(fx), v = fade(fy), w = fade(fz);
  const m = per ? n => ((n % per) + per) % per : n => n;
  const g = (a, b, c) => grad(m(X + a), m(Y + b), Z + c, fx - a, fy - b, fz - c);
  return lerp(lerp(lerp(g(0, 0, 0), g(1, 0, 0), u), lerp(g(0, 1, 0), g(1, 1, 0), u), v),
    lerp(lerp(g(0, 0, 1), g(1, 0, 1), u), lerp(g(0, 1, 1), g(1, 1, 1), u), v), w);
}
export function fbm(x, y, z, oct = 4, per = 0) {
  let a = .5, s = 0, f = 1;
  for (let i = 0; i < oct; i++) { s += a * noise3(x * f, y * f, z * f + i * 17, per * f); a *= .5; f *= 2; }
  return s;
}

// Bump mapping from any height node (in metres) using screen-space derivatives.
export function bump(h, k = 1) {
  const sx = positionView.dFdx(), sy = positionView.dFdy(), n = normalView;
  const r1 = sy.cross(n), r2 = n.cross(sx), det = sx.dot(r1).mul(faceDirection);
  const g = det.sign().mul(h.dFdx().mul(r1).add(h.dFdy().mul(r2))).mul(k);
  return det.abs().mul(n).sub(g).normalize();
}
