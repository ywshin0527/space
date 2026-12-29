import * as THREE from 'three/webgpu';
import { float, vec3, mix, smoothstep, time, uniform } from 'three/tsl';
import { mergeVertices } from 'three/addons/BufferGeometryUtils.js';
import { V, rng, fbm, noise3, rand, randDir, smooth, bump } from './util.js';
import { rockTexture, triplanar } from './textures.js';

export const FIELD = 900;
const HALF = V(FIELD, FIELD * .5, FIELD), LODS = [22, 8, 3], ORE = 3;

export function rockGeometry(seed, detail) {
  const r = rng(seed), g0 = new THREE.IcosahedronGeometry(1, detail); g0.deleteAttribute('uv'); g0.deleteAttribute('normal');
  const g = mergeVertices(g0, 1e-4), p = g.attributes.position, v = V(), craters = [], ox = r() * 50;
  for (let i = 0; i < 11; i++) { const z = r() * 2 - 1, a = r() * 6.28, q = Math.sqrt(1 - z * z); craters.push([V(q * Math.cos(a), q * Math.sin(a), z), .14 + r() * r() * .5]); }
  const sx = .8 + r() * .5, sy = .62 + r() * .4, sz = .8 + r() * .35;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let h = 1 + fbm(v.x * 1.4 + ox, v.y * 1.4, v.z * 1.4, 4) * .75;
    h += (.25 - Math.abs(noise3(v.x * 3 + ox, v.y * 3, v.z * 3 + 9))) * .26;
    for (const [c, cr] of craters) { const q = v.distanceTo(c) / cr; if (q < 1.4) h += q < 1 ? (q * q - .85) * .26 * cr * 1.5 : (1.4 - q) * .16 * cr; }
    p.setXYZ(i, v.x * h * sx, v.y * h * sy, v.z * h * sz);
  }
  g.computeVertexNormals(); return g;
}

export function createAsteroids(scene, count) {
  const tex = rockTexture(), tint = uniform(new THREE.Color(1, 1, 1));
  const material = ore => {
    const m = new THREE.MeshStandardNodeMaterial({ metalness: ore ? .25 : .04 });
    const a = triplanar(tex, .55), b = triplanar(tex, 2.3);
    const h = a.r.mul(.7).add(b.r.mul(.3)), tone = a.g.mul(.65).add(b.g.mul(.35));
    const base = mix(vec3(.055, .046, .040), vec3(.27, .215, .17), tone).mul(smoothstep(.1, .62, h).mul(.75).add(.35)).mul(tint);
    m.normalNode = bump(h, 2.1);
    if (ore) {
      const vein = smoothstep(.66, 1.0, a.b.mul(.78).add(b.b.mul(.3)));
      m.colorNode = mix(base, vec3(.75, .42, .10), vein); m.roughnessNode = mix(float(.92), float(.28), vein);
      m.emissiveNode = vec3(1, .42, .06).mul(vein).mul(time.mul(1.6).sin().mul(.25).add(1.0)).mul(2.1);
    } else { m.colorNode = base; m.roughnessNode = tone.mul(-.2).add(.98); }
    return m;
  };
  const rockMat = material(false), oreMat = material(true), meshes = [];
  for (let v = 0; v < 4; v++) meshes.push(LODS.map((d, l) => {
    const m = new THREE.InstancedMesh(rockGeometry(100 + v * 37, d), v === ORE ? oreMat : rockMat, count);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = l < 2; m.receiveShadow = l < 2; m.count = 1; scene.add(m); return m;
  }));

  const list = [];
  const roll = a => {
    const s = Math.random();
    a.r = s < .7 ? rand(2.5, 9) : s < .95 ? rand(9, 24) : rand(28, 62);
    a.kind = Math.random() < .17 && a.r < 24 ? ORE : Math.floor(rand(3));
    if (a.kind === ORE) a.r = Math.max(a.r, 5);
    a.hp = 14 + a.r * a.r * .9; a.maxHp = a.hp; a.spin = rand(.02, .25) / Math.sqrt(a.r / 5); a.flash = 0;
  };
  for (let i = 0; i < count; i++) {
    const a = { pos: V(rand(-1, 1) * HALF.x, rand(-1, 1) * HALF.y, rand(-1, 1) * HALF.z), vel: randDir().multiplyScalar(rand(1.5)), q: new THREE.Quaternion().setFromAxisAngle(randDir(), rand(6)), axis: randDir() };
    roll(a); if (a.pos.length() < a.r + 90) a.pos.x += 200; list.push(a);
  }

  const mtx = new THREE.Matrix4(), dq = new THREE.Quaternion(), sc = V(), n = meshes.map(() => [0, 0, 0]);
  const api = {
    list, near: [], home: null, clear: null, active: count, material: rockMat, oreMaterial: oreMat, lodBias: 1,
    // Sent back to the far edge of the field instead of being removed, so the belt never runs dry.
    recycle(a, c) { roll(a); a.pos.set(c.x + rand(-1, 1) * HALF.x, c.y + rand(-1, 1) * HALF.y, c.z + (Math.random() < .5 ? -1 : 1) * HALF.z * .995); },
    update(dt, c) {
      for (const k of n) k.fill(0);
      api.near.length = 0;
      for (let i = 0; i < api.active; i++) {
        const a = list[i], p = a.pos; p.addScaledVector(a.vel, dt);
        let edge = 1;
        for (const ax of ['x', 'y', 'z']) {
          const H = HALF[ax]; let d = p[ax] - c[ax];
          if (d > H || d < -H) { const k = Math.floor((d + H) / (2 * H)); p[ax] -= k * 2 * H; d = p[ax] - c[ax]; }
          edge = Math.min(edge, 1 - Math.abs(d) / H);
        }
        dq.setFromAxisAngle(a.axis, a.spin * dt); a.q.premultiply(dq);
        const dist = p.distanceTo(c); let s = a.r * smooth(0, .12, edge);
        for (const z of [api.home, api.clear]) if (z) { const d = p.distanceTo(z.p); if (d < z.r * 1.35 + a.r) s *= smooth(z.r, z.r * 1.35 + a.r, d); }
        if (s < a.r * .6) { if (s < .05) continue; mtx.compose(p, a.q, sc.setScalar(s)); meshes[a.kind][1].setMatrixAt(n[a.kind][1]++, mtx); continue; }
        if (dist < 560) { a.dist = dist; api.near.push(a); }
        if (s < .05) continue;
        const px = a.r / Math.max(dist - a.r, 1) * api.lodBias, l = px > .13 ? 0 : px > .035 ? 1 : 2;
        mtx.compose(p, a.q, sc.setScalar(s)); meshes[a.kind][l].setMatrixAt(n[a.kind][l]++, mtx);
      }
      for (let v = 0; v < 4; v++) for (let l = 0; l < 3; l++) { const m = meshes[v][l]; m.count = n[v][l]; m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; }
    },
    warm() { for (const v of meshes) for (const m of v) { m.count = 1; m.visible = true; } },
    shift(o) { for (const a of list) a.pos.sub(o); },
    ORE, tint, tex,
  };
  return api;
}
