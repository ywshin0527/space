import * as THREE from 'three/webgpu';
import { texture, positionGeometry, normalGeometry } from 'three/tsl';
import { fbm, noise3, rng, clamp } from './util.js';

function finish(t, repeat = true) {
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4; t.needsUpdate = true; return t;
}

// R: height, G: tone, B: ridged veins
export function rockTexture(size = 512) {
  const d = new Uint8Array(size * size * 4), r = rng(7), pits = [];
  for (let i = 0; i < 90; i++) pits.push([r(), r(), .008 + r() * r() * .06, .3 + r() * .7]);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, i = (y * size + x) * 4;
    let h = .5 + fbm(u * 6, v * 6, 3, 6, 6) * .75;
    const crack = 1 - Math.abs(noise3(u * 5 + fbm(u * 8, v * 8, 9, 2, 8) * .7, v * 5, 5, 0)) * 9;
    const edge = Math.min(u, v, 1 - u, 1 - v) * 12;
    if (crack > 0) h -= crack * .16 * clamp(edge, 0, 1);
    for (const [px, py, pr, pd] of pits) {
      let dx = Math.abs(u - px), dy = Math.abs(v - py); if (dx > .5) dx = 1 - dx; if (dy > .5) dy = 1 - dy;
      const q = Math.sqrt(dx * dx + dy * dy) / pr;
      if (q < 1.35) h += q < 1 ? (q * q - .8) * .22 * pd : (1.35 - q) * .13 * pd;
    }
    const vein = 1 - Math.abs(fbm(u * 4, v * 4, 21, 3, 4)) * 7;
    d[i] = clamp(h, 0, 1) * 255; d[i + 1] = clamp(.5 + fbm(u * 3, v * 3, 40, 5, 3) * 1.1, 0, 1) * 255;
    d[i + 2] = clamp(vein, 0, 1) * 255; d[i + 3] = 255;
  }
  return finish(new THREE.DataTexture(d, size, size));
}

// Hull plating. R: height (grooves, rivets), G: roughness wear, B: panel tone
export function panelTexture(size = 1024) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true }), r = rng(42);
  g.fillStyle = 'rgb(200,120,128)'; g.fillRect(0, 0, size, size);
  const split = (x, y, w, h, n) => {
    if (n > 0 && (w > 70 || h > 70) && (n > 3 || r() > .12)) {
      const k = .3 + r() * .4;
      if (w > h * (.7 + r() * .6)) { const a = Math.round(w * k); split(x, y, a, h, n - 1); split(x + a, y, w - a, h, n - 1); }
      else { const a = Math.round(h * k); split(x, y, w, a, n - 1); split(x, y + a, w, h - a, n - 1); }
      return;
    }
    const tone = r() < .1 ? 40 + r() * 40 : 115 + r() * 50, hgt = 185 + r() * 40;
    g.fillStyle = `rgb(${hgt | 0},${95 + r() * 70 | 0},${tone | 0})`; g.fillRect(x, y, w, h);
    g.strokeStyle = 'rgb(60,215,60)'; g.lineWidth = 2.5; g.strokeRect(x, y, w, h);
    if (w > 60 && h > 60) {
      g.fillStyle = `rgb(${hgt - 60 | 0},150,${tone - 30 | 0})`;
      if (r() < .45) for (let a = 9; a < w - 5; a += 13) { g.fillRect(x + a, y + 6, 2, 2); g.fillRect(x + a, y + h - 8, 2, 2); }
      if (r() < .3) { const vw = w * .45, n2 = 5; for (let k = 0; k < n2; k++) { g.fillStyle = 'rgb(70,200,50)'; g.fillRect(x + w * .28, y + h * .3 + k * h * .09, vw, h * .045); } }
      else if (r() < .4) { g.strokeStyle = 'rgb(110,190,90)'; g.lineWidth = 2; g.strokeRect(x + w * .3, y + h * .3, w * .4, h * .4); }
    }
  };
  split(0, 0, size, size, 7);
  const im = g.getImageData(0, 0, size, size), d = im.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4, n = fbm(x / size * 8, y / size * 8, 2, 4, 8), s = noise3(x / size * 4, y / size * 128, 6, 0);
    d[i + 1] = clamp(d[i + 1] + n * 130 + s * 22, 0, 255); d[i + 2] = clamp(d[i + 2] + n * 45, 0, 255);
  }
  return finish(new THREE.DataTexture(new Uint8Array(d.buffer), size, size));
}

export function spriteTexture(kind, size = 128) {
  const d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + .5) / size * 2 - 1, v = (y + .5) / size * 2 - 1, r = Math.hypot(u, v), i = (y * size + x) * 4;
    let a = 0;
    if (kind === 'glow') a = Math.pow(clamp(1 - r, 0, 1), 2.6);
    if (kind === 'fire') a = clamp((1 - r) * 1.5, 0, 1) * clamp(.42 + fbm(u * 2.6, v * 2.6, 3, 5) * 1.9, 0, 1);
    if (kind === 'ring') a = Math.exp(-Math.pow((r - .84) * 15, 2)) + clamp(r, 0, .84) ** 5 * .28 * (r < .84 ? 1 : 0);
    a *= clamp((1 - r) * 8, 0, 1);
    d[i] = d[i + 1] = d[i + 2] = d[i + 3] = clamp(a, 0, 1) * 255;
  }
  return finish(new THREE.DataTexture(d, size, size), false);
}

// Sample a tiling texture on the three object-space planes.
export function triplanar(tex, scale, sharp = 4) {
  const p = positionGeometry.mul(scale), w0 = normalGeometry.abs().pow(sharp), w = w0.div(w0.x.add(w0.y).add(w0.z).max(1e-4));
  return texture(tex, p.zy).mul(w.x).add(texture(tex, p.xz).mul(w.y)).add(texture(tex, p.xy).mul(w.z));
}
