import * as THREE from 'three/webgpu';
import { texture, float } from 'three/tsl';
import { V, rand, randDir, pick } from './util.js';
import { spriteTexture } from './textures.js';
import { rockGeometry } from './asteroids.js';

const right = V(), up = V(), fwd = V(), a = V(), b = V(), c = V(), m = new THREE.Matrix4(), col = new THREE.Color();

// Camera-facing additive sprites in one draw call. With `stretch`, each sprite is aligned to its velocity.
class Sprites {
  constructor(scene, kind, max, stretch = false) {
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    mat.colorNode = texture(spriteTexture(kind)).rgb; mat.opacityNode = float(1);
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.setColorAt(0, col.set(0)); this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.count = 1; this.mesh.renderOrder = 5; scene.add(this.mesh);
    this.max = max; this.limit = 1; this.stretch = stretch; this.live = []; this.free = [];
  }
  add(p, vel, life, s0, s1, r, g, bl, o) {
    if (this.live.length >= this.max * this.limit) return null;
    const q = this.free.pop() || { p: V(), v: V() };
    q.p.copy(p); vel ? q.v.copy(vel) : q.v.set(0, 0, 0); q.life = q.max = life; q.s0 = s0; q.s1 = s1; q.r = r; q.g = g; q.b = bl;
    q.drag = o?.drag ?? 0; q.len = o?.len ?? 1; q.rot = o?.rot ?? rand(6.28); q.pow = o?.pow ?? 1.5; q.delay = o?.delay ?? 0; q.keep = o?.keep ?? false; this.live.push(q); return q;
  }
  update(dt, cam) {
    cam.matrixWorld.extractBasis(right, up, fwd);
    let n = 0; const L = this.live;
    for (let i = L.length - 1; i >= 0; i--) {
      const q = L[i];
      if (q.delay > 0) { q.delay -= dt; continue; }
      q.life -= dt; if (q.life <= 0) { L[i] = L[L.length - 1]; L.pop(); this.free.push(q); continue; }
      if (q.drag) q.v.multiplyScalar(Math.exp(-q.drag * dt)); q.p.addScaledVector(q.v, dt);
      const t = 1 - q.life / q.max, s = q.s0 + (q.s1 - q.s0) * (1 - (1 - t) ** 2.4), k = q.keep ? 1 : (1 - t) ** q.pow;
      if (this.stretch) {
        a.copy(q.v).normalize(); b.copy(cam.position).sub(q.p); c.crossVectors(a, b).normalize(); b.crossVectors(c, a);
        m.makeBasis(c.multiplyScalar(s), a.multiplyScalar(q.len), b);
      } else {
        const cs = Math.cos(q.rot) * s, sn = Math.sin(q.rot) * s;
        a.copy(right).multiplyScalar(cs).addScaledVector(up, sn); b.copy(right).multiplyScalar(-sn).addScaledVector(up, cs); m.makeBasis(a, b, fwd);
      }
      m.setPosition(q.p); this.mesh.setMatrixAt(n, m); this.mesh.setColorAt(n, col.setRGB(q.r * k, q.g * k, q.b * k)); n++;
    }
    this.mesh.count = n; this.mesh.visible = n > 0; this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor.needsUpdate = true;
  }
  clear() { this.free.push(...this.live); this.live.length = 0; }
  shift(o) { for (const q of this.live) q.p.sub(o); }
}

export function createFX(scene, rockMat) {
  const glow = new Sprites(scene, 'glow', 900), fire = new Sprites(scene, 'fire', 420), ring = new Sprites(scene, 'ring', 40), spark = new Sprites(scene, 'glow', 700, true), bolts = new Sprites(scene, 'glow', 320, true);
  const all = [glow, fire, ring, spark, bolts], t = V(), t2 = V();

  // Tumbling debris
  const N = 160, deb = new THREE.InstancedMesh(rockGeometry(5, 2), rockMat, N), D = []; deb.frustumCulled = false; deb.count = 1; scene.add(deb);
  const dq = new THREE.Quaternion(), ds = V();

  // Speed dust around the camera
  const DN = 260, dust = Array.from({ length: DN }, () => V(rand(-60, 60), rand(-60, 60), rand(-60, 60)));
  const dmat = new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }); dmat.colorNode = texture(spriteTexture('glow', 32)).rgb; dmat.opacityNode = float(1);
  const dm = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), dmat, DN); dm.frustumCulled = false; dm.setColorAt(0, col.set(0)); scene.add(dm);

  const lights = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xffffff, 0, 220, 1.8); scene.add(l); return l; }); let li = 0;
  const flash = (p, color, power) => { const l = lights[li++ % 3]; l.position.copy(p); l.color.set(color); l.intensity = power; };

  const fx = {
    glow, fire, ring, spark, bolts, flash, lights,
    warm() { for (const s of all) { s.mesh.count = 1; s.mesh.visible = true; } deb.count = 1; deb.visible = true; },
    sparks(p, n, speed, r, g, b, dir) { for (let i = 0; i < n; i++) { randDir(t); if (dir) t.multiplyScalar(.75).add(dir); t.multiplyScalar(speed * rand(.25, 1)); spark.add(p, t, rand(.2, .75), .10, .02, r, g, b, { len: rand(.6, 2), drag: 1.6 }); } },
    debris(p, vel, n, size) { for (let i = 0; i < n && D.length < N; i++) D.push({ p: p.clone().addScaledVector(randDir(t), size * 1.5), v: randDir().multiplyScalar(rand(4, 26)).add(vel), q: new THREE.Quaternion().random(), ax: randDir(), w: rand(1, 6), s: size * rand(.25, 1), life: rand(2, 5) }); },
    impact(p, r, g, b, k = 1) { glow.add(p, null, .13, 1.6 * k, 2.6 * k, r * 2.4, g * 2.4, b * 2.4); fx.sparks(p, 5, 34, r * 5, g * 5, b * 5); },
    rockBurst(p, vel, R) {
      for (let i = 0; i < 12; i++) fire.add(t2.copy(p).addScaledVector(randDir(t), R * .5), randDir(t).multiplyScalar(rand(2, 12)), rand(.8, 1.8), R * .5, R * 1.5, .20, .14, .09, { drag: 1 });
      glow.add(p, null, .22, R * 1.6, R * 2.6, 1.8, 1.1, .5); fx.sparks(p, 16, 46, 5, 2.6, 1); fx.debris(p, vel, Math.min(26, 6 + R), R * .3);
    },
    explode(p, vel, R) {
      flash(p, 0xffa050, 5200 * R); glow.add(p, vel, .32, R * 2, R * 5, 9, 6.5, 4.5); ring.add(p, vel, .75, R * .6, R * 6, 1.3, .8, .45, { rot: 0 });
      for (let i = 0; i < 26; i++) { randDir(t); t2.copy(p).addScaledVector(t, R * rand(.1, .7)); const h = rand(.5, 1); fire.add(t2, t.multiplyScalar(R * rand(.6, 3.2)).add(vel), rand(.45, 1.5), R * rand(.25, .6), R * rand(.9, 1.9), 5.5 * h, 1.9 * h * h, .45 * h * h, { drag: 2, delay: i > 14 ? rand(.28) : 0, pow: 2.2 }); }
      fx.sparks(p, 46, R * 17, 9, 4, 1.2); fx.debris(p, vel, 12, R * .16);
    },
    dustColor: [.8, .75, .7], dustGain: 1,
    arc(p, q, r, g, b, w = .4) { t.copy(q).sub(p); const l = t.length(); bolts.add(t2.copy(p).addScaledVector(t, .5), t.normalize().multiplyScalar(.01), .14, w, w * .3, r, g, b, { len: l * .56 }); },
    update(dt, cam, camVel, wind) {
      for (const s of all) s.update(dt, cam);
      for (const l of lights) l.intensity *= Math.exp(-9 * dt);
      for (let i = D.length - 1; i >= 0; i--) { const d = D[i]; d.life -= dt; if (d.life <= 0) { D.splice(i, 1); continue; } d.p.addScaledVector(d.v, dt); dq.setFromAxisAngle(d.ax, d.w * dt); d.q.premultiply(dq); }
      D.forEach((d, i) => deb.setMatrixAt(i, m.compose(d.p, d.q, ds.setScalar(d.s * Math.min(1, d.life))))); deb.count = D.length; deb.visible = D.length > 0; deb.instanceMatrix.needsUpdate = true;
      const sp = camVel.length(); a.copy(camVel).normalize(); if (sp < .5) a.set(0, 0, 1); const len = .05 + sp * .012, I = Math.min(1, .15 + sp / 200);
      for (let i = 0; i < DN; i++) {
        const p = dust[i]; if (wind) p.addScaledVector(wind, dt); for (const x of ['x', 'y', 'z']) { let d = p[x] - cam.position[x]; if (d > 60 || d < -60) p[x] -= Math.floor((d + 60) / 120) * 120; }
        t.copy(cam.position).sub(p); const dist = t.length(); c.crossVectors(a, t).normalize(); b.crossVectors(c, a); t2.copy(a);
        m.makeBasis(c.multiplyScalar((.022 + dist * .0006) * (wind ? 1.5 : 1)), t2.multiplyScalar(len), b); m.setPosition(p); dm.setMatrixAt(i, m);
        const f = Math.max(0, 1 - dist / 60) * Math.min(1, dist / 9) * I; dm.setColorAt(i, col.setRGB(f * fx.dustColor[0] * fx.dustGain, f * fx.dustColor[1] * fx.dustGain, f * fx.dustColor[2] * fx.dustGain));
      }
      dm.instanceMatrix.needsUpdate = true; dm.instanceColor.needsUpdate = true;
    },
    clear() { for (const s of all) s.clear(); D.length = 0; },
    shift(o) { for (const s of all) s.shift(o); for (const d of D) d.p.sub(o); for (const p of dust) p.sub(o); for (const l of lights) l.position.sub(o); },
  };
  return fx;
}
