import * as THREE from 'three/webgpu';
import { varyingProperty } from 'three/tsl';
import { V, rand, randDir, pick, clamp, smooth } from './util.js';
import { createEnemyTypes } from './ship.js';

export const WEAPONS = [
  { id: 'PHOTON-1', desc: '실드 · 채굴에 강함', rate: .115, speed: 950, dmg: 14, vsShield: 1.7, vsHull: .8, rock: 2.3, heat: .036, color: [.5, 2.1, 7], len: 7, w: .30, spread: .001, snd: 'laser' },
  { id: 'VULCAN-20', desc: '선체에 강함', rate: .052, speed: 780, dmg: 7, vsShield: .55, vsHull: 1.75, rock: .8, heat: .0175, color: [7, 2.9, .6], len: 4.5, w: .20, spread: .006, snd: 'cannon' },
];
const t = V(), u = V(), w = V(), side = V(), q = new THREE.Quaternion(), m4 = new THREE.Matrix4(), UP = V(0, 1, 0), FW = V(0, 0, -1), Z = V();

// Closest approach of the segment p -> p+d to a sphere; returns 0..1 along the segment or -1.
export function sweep(p, d, c, r) {
  u.copy(p).sub(c); const a = d.lengthSq() || 1e-6, b = u.dot(d), cc = u.lengthSq() - r * r; if (cc < 0) return 0;
  const disc = b * b - a * cc; if (disc < 0) return -1; const s = (-b - Math.sqrt(disc)) / a; return s >= 0 && s <= 1 ? s : -1;
}

export function createCombat(G) {
  const { scene, fx, audio, rocks } = G, types = createEnemyTypes(G.panel), enemies = [], bolts = [], missiles = [], pickups = [], pool = { raider: [], brute: [] };
  const C = { enemies, bolts, missiles, pickups, wave: 0, state: 'calm', timer: 0, queue: [], kills: 0, types, onGroup: null };

  const pm = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshStandardNodeMaterial({ metalness: .8, roughness: .2 }), 80);
  pm.material.emissiveNode = varyingProperty('vec3', 'vInstanceColor').mul(1.7);
  pm.frustumCulled = false; pm.count = 1; scene.add(pm);
  const build = k => { const T = types[k], g = new THREE.Group(), h = new THREE.Mesh(T.geo, T.mat), p = new THREE.Mesh(T.plume, T.pm); h.castShadow = h.receiveShadow = true; g.add(h, p); scene.add(g); return g; };
  for (let i = 0; i < 8; i++) pool.raider.push(build('raider')); for (let i = 0; i < 4; i++) pool.brute.push(build('brute'));
  C.warm = () => { for (const k in pool) pool[k].forEach((g, i) => { g.visible = i === 0; }); pm.count = 1; pm.visible = true; };
  C.hideAll = () => { for (const k in pool) for (const g of pool[k]) g.visible = false; };

  function spawn(kind) {
    const mesh = pool[kind].pop(); if (!mesh) return false;
    const T = types[kind], P = G.player, k = 1 + Math.max(0, C.wave - 1) * .09;
    randDir(t).multiplyScalar(.55).addScaledVector(P.fwd, .9).normalize();
    const e = { T, kind, mesh, pos: P.pos.clone().addScaledVector(t, rand(430, 560)), vel: V(), q: new THREE.Quaternion(), hull: T.hull * k, maxHull: T.hull * k, shield: T.shield * k, maxShield: T.shield * k, state: 'attack', st: 0, cd: rand(1, 2.5), burst: 0, bcd: 0, mz: 0, goal: V(), hitT: 9, seed: rand(100), born: 0 };
    q.setFromRotationMatrix(m4.lookAt(e.pos, P.pos, UP)); e.q.copy(q); mesh.visible = true; enemies.push(e);
    fx.ring.add(e.pos, null, .6, 26, 3, .7, 1.2, 2.6); fx.glow.add(e.pos, null, .5, 4, 34, 2, 3.4, 7); return true;
  }
  C.startWave = () => {
    C.wave++; C.state = 'fight'; const n = C.wave, r = Math.min(12, 2 + Math.floor(n * .9)), b = n < 3 ? 0 : Math.min(5, Math.floor(n / 3));
    C.queue = [...Array(r).fill('raider')]; for (let i = 0; i < b; i++) C.queue.splice(Math.floor(rand(C.queue.length)), 0, 'brute'); C.timer = 0; C.onWave?.(n);
  };
  C.group = (list, lv, cb) => { C.wave = lv; C.state = 'fight'; C.queue = [...list]; C.timer = 0; C.onGroup = cb; C.onAmbush?.(); };
  C.reset = () => { for (const e of enemies) { e.mesh.visible = false; pool[e.kind].push(e.mesh); } enemies.length = bolts.length = missiles.length = pickups.length = holes.length = 0; C.queue = []; C.wave = 0; C.onGroup = null; C.kills = 0; C.state = 'calm'; C.timer = 0; fx.clear(); C.hideAll(); };

  C.shoot = (o) => { const s = fx.bolts.add(o.pos, o.vel, 9, o.w, o.w, ...o.color, { len: o.len, keep: true }); if (s) bolts.push({ s, life: o.life ?? 1.25, dmg: o.dmg, foe: o.foe, W: o.W, hits: null, drone: o.drone }); };
  C.launch = (pos, vel, target, o = {}) => { missiles.push({ pos: pos.clone(), vel: vel.clone(), target, life: 5, tr: 0, R: 22, dmg: 85, ...o }); if (!o.quiet) audio.missile(); };
  const holes = C.holes = [];
  const arc = (from, first, dmg, W, n) => { let at = from.clone(), seen = [first]; for (let i = 0; i < n; i++) { const e = enemies.reduce((m, x) => { const d = x.pos.distanceTo(at); return !seen.includes(x) && x.hull > 0 && d < 190 && (!m || d < m.pos.distanceTo(at)) ? x : m; }, null); if (!e) break; fx.arc(at, e.pos, 3, 4, 9, .9); seen.push(e); at = e.pos.clone(); C.damageEnemy(e, dmg, { vsShield: W.vsShield, vsHull: W.vsHull }, at); if (W.stun) e.stun = W.stun; } };
  const drop = (pos, vel, n, type) => { for (let i = 0; i < n && pickups.length < 80; i++) pickups.push({ pos: pos.clone().addScaledVector(randDir(t), 2), vel: vel.clone().multiplyScalar(.3).add(randDir().multiplyScalar(rand(5, 16))), type, life: 40, q: new THREE.Quaternion().random(), ax: randDir() }); };

  C.drop = drop;
  C.damageRock = (a, dmg, at) => {
    a.hp -= dmg; if (a.hp > 0) return;
    fx.rockBurst(a.pos, a.vel, a.r); audio.rock(clamp(1 - a.dist / 600, .15, 1) * Math.min(1, a.r / 12)); G.shake(clamp(a.r / Math.max(a.dist, 20), 0, .5));
    if (a.kind === rocks.ORE) { drop(a.pos, a.vel, 3 + Math.floor(a.r / 4), 'ore'); C.onOreRock?.(); } else if (Math.random() < .3) drop(a.pos, a.vel, 1, 'ore');
    rocks.recycle(a, G.player.pos);
  };
  C.damageEnemy = (e, dmg, W, at) => {
    if (e.hull <= 0) return; e.hitT = 0; let sh = false; if (W?.fx === 'FROZEN') e.ice = Math.min(1, (e.ice || 0) + .12); if (W?.stun) e.stun = W.stun;
    if (e.shield > 0) { sh = true; const d = dmg * (W?.vsShield ?? 1); e.shield -= d; if (W?.fx === 'VOID') e.hull -= dmg * .4; fx.glow.add(at, e.vel, .22, 2, 5, .6, 1.6, 4); if (e.shield <= 0) { fx.ring.add(e.pos, e.vel, .45, e.T.r * .8, e.T.r * 2.4, .6, 1.5, 3.5); fx.sparks(e.pos, 18, 60, 1, 3, 8); } }
    else { e.hull -= dmg * (W?.vsHull ?? 1); fx.impact(at, 1.6, .8, .3); }
    if (W?.fx === 'VOLTAIC' && Math.random() < .14) arc(at.clone(), e, dmg * .8, { vsShield: 1.2 }, 2);
    if (e.dead) return; G.hitmark(sh, e.hull <= 0); audio.hit(sh);
    if (e.hull <= 0) { e.dead = true;
      fx.explode(e.pos, e.vel, e.T.r); const d = e.pos.distanceTo(G.player.pos); audio.explosion(clamp(1.15 - d / 700, .25, 1)); G.shake(clamp(60 / Math.max(30, d), 0, 1)); G.hitstop(.05);
      drop(e.pos, e.vel, e.kind === 'brute' ? 3 : 1, 'repair'); C.kills++; C.onKill?.(e);
      e.mesh.visible = false; pool[e.kind].push(e.mesh); enemies.splice(enemies.indexOf(e), 1);
    }
  };
  C.splash = (p, R, dmg) => { for (const e of [...enemies]) { const d = e.pos.distanceTo(p) - e.T.r; if (d < R) C.damageEnemy(e, dmg * (1 - Math.max(0, d) / R * .6), null, e.pos); } for (const a of [...rocks.near]) { const d = a.pos.distanceTo(p) - a.r; if (d < R) C.damageRock(a, dmg * 2.2, p); } };

  function think(e, dt) {
    const P = G.player, T = e.T; if (e.ice > 0) { e.ice -= dt * .3; dt *= 1 - e.ice * .6; if (Math.random() < e.ice * .3) fx.glow.add(e.pos, e.vel, .4, 2, 4, .5, 1.4, 2.4); } if (e.stun > 0) { e.stun -= dt; e.burst = 0; e.vel.multiplyScalar(Math.exp(-1.5 * dt)); e.pos.addScaledVector(e.vel, dt); e.q.multiply(q.setFromAxisAngle(FW, dt * 2)); e.mesh.position.copy(e.pos); e.mesh.quaternion.copy(e.q); if (Math.random() < .3) fx.arc(t.copy(e.pos).addScaledVector(randDir(u), T.r).clone(), w.copy(e.pos).addScaledVector(randDir(u), T.r).clone(), 1, 5, 4, .3); return; }
    if (P.ghost > 0 && e.state === 'attack') { e.state = 'break'; e.st = 0; randDir(e.off ??= V()); } e.st += dt; e.hitT += dt; e.born += dt; e.cd -= dt; e.bcd -= dt;
    const to = t.copy(P.pos).sub(e.pos), dist = to.length();
    if (e.state === 'attack') {
      e.goal.copy(P.pos).addScaledVector(w.copy(P.vel).sub(e.vel), clamp(dist / 420, 0, 1.6)); // lead
      if (dist < (e.kind === 'brute' ? 130 : 85) || (e.kind === 'raider' && e.hitT < .05 && Math.random() < .05)) { e.state = 'break'; e.st = 0; randDir(e.off ??= V()).addScaledVector(P.fwd, -.4).normalize(); }
    } else { e.goal.copy(P.pos).addScaledVector(e.off, 340); if (e.st > rand(2.2, 4.2) || e.goal.distanceTo(e.pos) < 60) { e.state = 'attack'; e.st = 0; } }
    const dir = w.copy(e.goal).sub(e.pos).normalize(); side.copy(FW).applyQuaternion(e.q);
    const aim = side.dot(dir);
    // Steer around the nearest rock ahead and away from wingmen
    for (const a of rocks.near) { const r = a.r + T.r + 14; u.copy(a.pos).sub(e.pos); const al = u.dot(side); if (al < -r || al > r + 110) continue; const d2 = u.lengthSq() - al * al; if (d2 < r * r) { u.addScaledVector(side, -al).normalize(); dir.addScaledVector(u, -1.6 * (1 - Math.max(0, al) / (r + 111))); } }
    for (const o of enemies) if (o !== e) { u.copy(e.pos).sub(o.pos); const d = u.length(); if (d < 42) dir.addScaledVector(u, .8 / Math.max(d, 4)); }
    dir.normalize(); u.copy(UP).addScaledVector(side.clone().cross(dir).cross(side), -2.2 * (e.kind === 'raider' ? 1 : .3)).normalize();
    m4.lookAt(Z.set(0, 0, 0), dir, u); q.setFromRotationMatrix(m4); e.q.rotateTowards(q, T.turn * dt * (e.state === 'break' ? 1.3 : 1));
    side.copy(FW).applyQuaternion(e.q); const sp = T.speed * (e.state === 'break' ? 1.35 : dist > 350 ? 1.5 : 1);
    e.vel.lerp(u.copy(side).multiplyScalar(sp), 1 - Math.exp(-2.2 * dt)); e.pos.addScaledVector(e.vel, dt);
    // Only a few may fire at once, so later waves stay readable
    if (e.state === 'attack' && e.cd <= 0 && e.burst <= 0 && aim > .982 && dist < 480 && P.alive && enemies.filter(o => o.burst > 0).length < 3) e.burst = T.burst;
    if (e.burst > 0 && e.bcd <= 0 && !(P.ghost > 0)) {
      e.burst--; e.bcd = T.rate; if (!e.burst) e.cd = rand(1.4, 2.8) * Math.max(.6, 1 - C.wave * .02);
      const mz = T.muzzles[e.mz++ % 2], p = mz.clone().applyQuaternion(e.q).add(e.pos), sp2 = 390, d = p.distanceTo(P.pos);
      const v = P.pos.clone().addScaledVector(P.vel, d / sp2 * .8).sub(p).normalize().addScaledVector(randDir(u), .026).normalize().multiplyScalar(sp2);
      C.shoot({ pos: p, vel: v, w: T.dmg > 10 ? .7 : .42, len: 5, color: [8, .75, .25], dmg: T.dmg * (1 + Math.min(40, C.wave) * .035), foe: true, life: 2.2 }); fx.glow.add(p, e.vel, .09, 2, 3, 6, 1, .3); audio.enemyShot(clamp(1 - dist / 500, .1, 1));
    }
    e.mesh.position.copy(e.pos); e.mesh.quaternion.copy(e.q); e.mesh.scale.setScalar(smooth(0, .35, e.born));
    if (e.hull < e.maxHull * .5 && Math.random() < dt * 22) fx.fire.add(e.pos, u.copy(e.vel).multiplyScalar(.4), .8, 1.5, 4.5, 2.2, .7, .15);
    if (P.alive && dist < T.r + 5) { P.hurt(28, e.pos); C.damageEnemy(e, 60, null, e.pos); P.vel.addScaledVector(u.copy(P.pos).sub(e.pos).normalize(), 60); }
  }

  C.update = dt => {
    const P = G.player;
    if (C.state === 'fight') { C.timer -= dt; if (C.queue.length && C.timer <= 0 && enemies.length < Math.min(7, 3 + C.wave * .5)) { if (spawn(C.queue[0])) C.queue.shift(); C.timer = rand(.5, 1.6); } if (!C.queue.length && !enemies.length) { C.state = 'calm'; if (C.onGroup) { const f = C.onGroup; C.onGroup = null; C.timer = 0; f(); } else { C.timer = 16; C.onClear?.(C.wave); } } }
    else if (C.timer > 0 && P.alive) { C.timer -= dt; if (C.timer <= 0) C.startWave(); }
    const slow = P.chrono > 0 ? .28 : 1; for (const e of [...enemies]) if (e.hull > 0) think(e, dt * slow);
    for (let i = holes.length - 1; i >= 0; i--) { const h = holes[i]; h.t -= dt; for (let k = 0; k < 3; k++) { randDir(t).multiplyScalar(rand(20, 60)); fx.glow.add(u.copy(h.pos).add(t), w.copy(t).multiplyScalar(-2.4), .4, 1.6, .3, 2.6, .8, 5); } fx.glow.add(h.pos, null, .06, 9, 7, 1.6, .5, 4); for (const e of enemies) { t.copy(h.pos).sub(e.pos); const d = t.length(); if (d < 240) { e.pos.addScaledVector(t.normalize(), Math.min(d, 95 * dt)); e.vel.multiplyScalar(Math.exp(-2 * dt)); } } if (h.t <= 0) { holes.splice(i, 1); fx.explode(h.pos, Z.set(0, 0, 0), 14); fx.ring.add(h.pos, null, .8, 6, 90, 2, .8, 4); audio.explosion(1.1); G.shake(.4); C.splash(h.pos, 70, h.dmg); } }

    for (let i = bolts.length - 1; i >= 0; i--) {
      const b = bolts[i], s = b.s; b.life -= dt; let best = 2, hit = null, kind = 0; if (b.foe && slow < 1) s.p.addScaledVector(s.v, dt * (slow - 1)); const d = side.copy(s.v).multiplyScalar(b.foe ? dt * slow : dt);
      for (const a of rocks.near) { const k = sweep(s.p, d, a.pos, a.r * .93); if (k >= 0 && k < best) { best = k; hit = a; kind = 1; } }
      if (b.foe) { if (P.alive) { const k = sweep(s.p, d, P.pos, P.mirror > 0 ? 9 : 4.2); if (k >= 0 && k < best) { best = k; hit = P; kind = 3; } } }
      else for (const e of enemies) { if (b.hits?.includes(e)) continue; const k = sweep(s.p, d, e.pos, e.T.r * .95); if (k >= 0 && k < best) { best = k; hit = e; kind = 2; } }
      if (hit) {
        const at = s.p.clone().addScaledVector(d, best);
        if (kind === 3 && P.mirror > 0) { // send it back at the nearest attacker
          const e = enemies.reduce((m, x) => !m || x.pos.distanceTo(at) < m.pos.distanceTo(at) ? x : m, null); const v = e ? e.pos.clone().sub(at).normalize() : s.v.clone().normalize().negate();
          s.p.copy(at).addScaledVector(v, 10); s.v.copy(v).multiplyScalar(750); s.r = .5; s.g = 2.2; s.b = 7; b.foe = false; b.dmg *= P.chrono > 0 ? 6 : 3; b.life = 1.2; b.W = null; audio.reflect(); fx.glow.add(at, P.vel, .2, 2, 6, .6, 2, 6); P.hitFlash = 1; continue;
        }
        if (kind === 1) { fx.impact(at, b.foe ? 1.8 : 1.2, .8, .4, Math.min(2, 1 + hit.r * .03)); if (!b.foe) { C.damageRock(hit, b.dmg * (b.W?.rock ?? 1), at); G.hitmark(null); } }
        else if (kind === 2) { C.damageEnemy(hit, b.dmg, b.W, at); if (b.W?.chain) arc(at, hit, b.dmg * .7, b.W, b.W.chain); if (b.W?.split && !b.hits) for (let k = 0; k < b.W.split; k++) { const e = enemies.filter(x => x !== hit && x.pos.distanceTo(at) < 260)[k], v = e ? e.pos.clone().sub(at).normalize() : randDir(V()); const n = bolts.length; C.shoot({ pos: at, vel: v.multiplyScalar(700), w: .22, len: 5, color: b.W.color, dmg: b.dmg * .55, W: b.W, life: .5 }); if (bolts[n]) bolts[n].hits = [hit]; } if (b.W?.pierce) { (b.hits ??= []).push(hit); continue; } } else { P.hurt(b.dmg, at); fx.impact(at, 1.6, .5, .3); }
        b.life = 0;
      }
      if (b.life <= 0) { s.life = 0; bolts[i] = bolts[bolts.length - 1]; bolts.pop(); }
    }

    for (let i = missiles.length - 1; i >= 0; i--) {
      const b = missiles[i]; b.life -= dt; const age = 5 - b.life;
      if (!b.target || b.target.hull <= 0) b.target = enemies.reduce((m, x) => { const d = x.pos.distanceTo(b.pos); return d < 500 && (!m || d < m.pos.distanceTo(b.pos)) ? x : m; }, null);
      const sp = Math.min(430, 90 + age * 420); if (b.target && age > .16) { t.copy(b.target.pos).addScaledVector(b.target.vel, b.target.pos.distanceTo(b.pos) / sp).sub(b.pos).normalize(); b.vel.normalize().lerp(t, 1 - Math.exp(-7.5 * dt)).normalize().multiplyScalar(sp); } else b.vel.setLength(sp);
      const d = side.copy(b.vel).multiplyScalar(dt).clone(); let boom = b.life <= 0;
      for (const e of enemies) if (sweep(b.pos, d, e.pos, e.T.r + 2) >= 0) boom = true; if (age > .2) for (const a of rocks.near) if (sweep(b.pos, d, a.pos, a.r) >= 0) { boom = true; break; }
      b.tr -= dt; if (b.tr <= 0) { b.tr = .012; fx.fire.add(b.pos, u.copy(b.vel).multiplyScalar(.12), .55, .35, 1.5, 1.6, .75, .35); } fx.glow.add(b.pos, null, .05, 1.3, 1.6, 7, 4, 2); b.pos.add(d);
      if (boom && b.kind === 'hole') { missiles.splice(i, 1); holes.push({ pos: b.pos.clone(), t: 2.4, dmg: b.dmg * 2.6 }); audio.mirror(); } else if (boom) { missiles.splice(i, 1); fx.explode(b.pos, Z.set(0, 0, 0), b.quiet ? 2.6 : 5); audio.explosion(b.quiet ? .25 : .5); C.splash(b.pos, b.R, b.dmg); }
    }

    let n = 0;
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i]; p.life -= dt; t.copy(P.pos).sub(p.pos); const d = t.length(); p.vel.multiplyScalar(Math.exp(-1.1 * dt));
      if (d < 95 && P.alive) p.vel.lerp(t.normalize().multiplyScalar(130 + P.vel.length() * 1.25), 1 - Math.exp(-5 * dt)); p.pos.addScaledVector(p.vel, dt);
      if (d < 8 && P.alive) { C.onPickup?.(p.type); fx.glow.add(p.pos, P.vel, .25, 1, 4, ...(p.type === 'ore' ? [4, 2, .5] : [.8, 4, 1.6])); p.life = 0; }
      if (p.life <= 0) { pickups[i] = pickups[pickups.length - 1]; pickups.pop(); continue; }
      p.q.premultiply(q.setFromAxisAngle(p.ax, dt * 2)); pm.setMatrixAt(n, m4.compose(p.pos, p.q, u.setScalar(.75 * Math.min(1, p.life)))); pm.setColorAt(n++, p.type === 'ore' ? ORE : REP);
      if (Math.random() < dt * 5) fx.glow.add(p.pos, p.vel, .5, 1.2, 1.8, ...(p.type === 'ore' ? [.9, .4, .08] : [.1, .9, .35]));
    }
    pm.count = n; pm.visible = n > 0; pm.instanceMatrix.needsUpdate = true; if (pm.instanceColor) pm.instanceColor.needsUpdate = true;
  };
  const ORE = new THREE.Color(1, .46, .1), REP = new THREE.Color(.08, 1, .5); pm.setColorAt(0, ORE);
  C.shift = o => { for (const l of [enemies, missiles, pickups, holes]) for (const e of l) e.pos.sub(o); };
  return C;
}
