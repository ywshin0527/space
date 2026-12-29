import * as THREE from 'three/webgpu';
import { Fn, vec2, vec3, float, mix, smoothstep, uniform, time, sin, texture, positionLocal, positionGeometry, positionWorld, normalWorld, normalGeometry, normalView, positionViewDirection, uv, mx_noise_float as noise, mx_fractal_noise_float as fnoise } from 'three/tsl';
import { V, rng, fbm, noise3, smooth, clamp, lerp, bump, rand } from './util.js';
import { merge, loft, place, both, tube, hullMaterial } from './ship.js';
import { rockGeometry } from './asteroids.js';
import { triplanar } from './textures.js';
import { createFX } from './fx.js';

const SIZE = 860, N = 240, CELL = SIZE / N, SUND = V(.55, .42, -.5).normalize();
export function createSurface(renderer, panel, rockTex, rockMat) {
  const scene = new THREE.Scene(), U = {}, col = k => (U[k] = uniform(new THREE.Color())), num = (k, v = 0) => (U[k] = uniform(v));
  for (const k of ['lo', 'hi', 'glow', 'sky0', 'sky1', 'liq', 'sunC']) col(k); num('rough', .9); num('metal'); num('seed'); num('liqE'); num('flash'); num('portal'); num('stars');
  scene.fog = new THREE.FogExp2(0xffffff, .004);

  // ---- Terrain
  const H = new Float32Array((N + 1) * (N + 1)), geo = new THREE.PlaneGeometry(SIZE, SIZE, N, N).rotateX(-Math.PI / 2), pos = geo.attributes.position;
  const tm = new THREE.MeshStandardNodeMaterial(); { const a = triplanar(rockTex, .035, 5), b = triplanar(rockTex, .21, 5), c = triplanar(rockTex, .9, 5), slope = smoothstep(.72, .95, normalGeometry.y), h = a.r.mul(.45).add(b.r.mul(.35)).add(c.r.mul(.2)), tone = a.g.mul(.5).add(b.g.mul(.5)), vein = smoothstep(.90, 1.04, a.b);
    tm.colorNode = mix(U.lo, U.hi, slope.mul(.65).add(tone.sub(.35).mul(.8)).clamp(0, 1)).mul(smoothstep(.1, .6, h).mul(.55).add(.5)); tm.roughnessNode = U.rough.mul(tone.mul(.3).add(.82)).clamp(.55, 1); tm.metalnessNode = U.metal; tm.normalNode = bump(b.r.mul(.8).add(c.r.mul(.2)), .42);
    tm.emissiveNode = vec3(U.glow).mul(vein).mul(smoothstep(5, -4, positionGeometry.y)).mul(.3); }
  const ground = new THREE.Mesh(geo, tm); ground.receiveShadow = true; ground.castShadow = true; scene.add(ground);
  const height = (x, z) => { const u = clamp((x + SIZE / 2) / CELL, 0, N - .001), v = clamp((z + SIZE / 2) / CELL, 0, N - .001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * (N + 1) + i, h00 = H[k], h10 = H[k + 1], h01 = H[k + N + 1], h11 = H[k + N + 2]; return a + b < 1 ? h00 + (h10 - h00) * a + (h01 - h00) * b : h11 + (h01 - h11) * (1 - a) + (h10 - h11) * (1 - b); };

  // ---- Sky, sun, neighbour world, liquid
  const dm = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false }), sd = uniform(SUND);
  dm.colorNode = Fn(() => {
    const d = positionLocal.normalize(), y = d.y.max(0), base = mix(vec3(U.sky1), vec3(U.sky0), smoothstep(0, .55, y).pow(.7)), s = d.dot(sd).max(0), q = d.xz.div(y.add(.16)).mul(.9);
    const cl = smoothstep(.02, .6, fnoise(vec3(q.x.add(time.mul(.012)), q.y, U.seed), 5)).mul(smoothstep(.02, .22, y)), sun = vec3(U.sunC);
    return mix(base, mix(vec3(U.sky1), vec3(U.sky0), .3).mul(1.25).add(sun.mul(s.pow(5)).mul(.14)), cl.mul(.6)).add(sun.mul(s.pow(9).mul(.18).add(smoothstep(.9992, .9996, s).mul(22)).add(s.pow(420).mul(1.3)))).add(U.flash.mul(cl.mul(.8).add(.15)));
  })();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(9000, 48, 32), dm); dome.frustumCulled = false; scene.add(dome);
  const mm = new THREE.MeshBasicNodeMaterial({ fog: false }), nl = normalWorld.dot(sd); mm.colorNode = mix(vec3(U.sky1), vec3(U.hi).mul(noise(positionLocal.mul(.004)).mul(.3).add(.9)).mul(nl.max(0)).mul(1.3).add(vec3(U.sky1).mul(.35)), .55); const moon = new THREE.Mesh(new THREE.SphereGeometry(900, 64, 40), mm); scene.add(moon);
  const lm = new THREE.MeshStandardNodeMaterial(), wv = p => fnoise(vec3(positionWorld.x.mul(p), positionWorld.z.mul(p), time.mul(.25)), 3); const w1 = wv(.12); lm.colorNode = vec3(U.liq).mul(w1.mul(.3).add(.8)); num('liqR', .05); num('liqM'); lm.roughnessNode = U.liqR; lm.metalnessNode = U.liqM; lm.normalNode = bump(w1, .5); lm.emissiveNode = vec3(U.liq).mul(U.liqE).mul(smoothstep(-.2, .5, w1).mul(.8).add(.25));
  const liquid = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2), lm); liquid.receiveShadow = true; scene.add(liquid);

  // ---- Rocks and scenery
  const stone = new THREE.MeshStandardNodeMaterial(); { const a = triplanar(rockTex, .6), b = triplanar(rockTex, 2.2); stone.colorNode = mix(U.lo, U.hi, a.g).mul(smoothstep(.1, .6, a.r).mul(.5).add(.45)); stone.roughnessNode = U.rough.mul(.95).clamp(.26, 1); stone.metalnessNode = U.metal; stone.normalNode = bump(a.r.mul(.7).add(b.r.mul(.3)), .7); }
  const glowy = (k, rough) => { const m = new THREE.MeshPhysicalNodeMaterial({ roughness: rough, metalness: .1, clearcoat: .6 }); m.colorNode = mix(vec3(U.hi).mul(.35), vec3(U.glow).mul(.55), smoothstep(0, 1, positionGeometry.y)); const f = float(1).sub(normalView.dot(positionViewDirection).clamp(0, 1)); m.emissiveNode = vec3(U.glow).mul(smoothstep(.1, 1.1, positionGeometry.y).mul(k).add(f.pow(3).mul(k))); return m; };
  const ruinM = hullMaterial(panel, { base: [.30, .28, .25], second: [.05, .05, .05], accent: [0, 0, 0], metal: .25, rough: .3, scale: .3, sootA: 900, sootB: 999, lights: (p, a) => vec3(U.glow).mul(smoothstep(.12, .07, a.r.sub(.24).abs())).mul(1.4) });
  const crystalG = merge([[0, 0, 0, 1, .2], [.28, .1, .5, .62, .12], [-.3, .05, -.45, .7, .14], [.1, -.3, .3, .5, .1], [-.2, .3, -.3, .45, .1]].map(([x, z, r, h, w]) => { const g = merge([new THREE.CylinderGeometry(w * .8, w, h, 6).translate(0, h / 2, 0), new THREE.CylinderGeometry(0, w * .8, h * .28, 6).translate(0, h * 1.14, 0)]); return g.rotateZ(r).translate(x, -.05, z); }));
  const plantG = merge([loft([[-.95, .03, .03, 0, 2], [-.5, .04, .04, 0, 2], [0, .09, .09, 0, 2]], 10, 3).rotateX(Math.PI / 2), new THREE.SphereGeometry(.34, 20, 10, 0, 6.284, 0, 1.75).scale(1, .55, 1).translate(0, .9, 0), ...[0, 2.1, 4.2].map(a => new THREE.SphereGeometry(.12, 10, 8).scale(1, .7, 1).translate(Math.cos(a) * .32, .45 + a * .05, Math.sin(a) * .32)), ...[0, 2.1, 4.2].map(a => new THREE.CylinderGeometry(.015, .03, .45 + a * .05, 6).translate(Math.cos(a) * .32, .22 + a * .025, Math.sin(a) * .32))]);
  const boneG = merge([0, 1, 2, 3, 4].flatMap(i => both(new THREE.TorusGeometry(.9 - i * .09, .05 - i * .004, 8, 24, 1.9).rotateZ(-.35).translate(.05, .1, i * .42 - .84)))), spikeG = merge([new THREE.ConeGeometry(.22, 1.15, 7, 5).translate(0, .5, 0), new THREE.ConeGeometry(.13, .7, 6, 3).rotateZ(.35).translate(-.2, .3, .1), new THREE.ConeGeometry(.12, .6, 6, 3).rotateZ(-.4).translate(.22, .25, -.08)]);
  const ruinG = merge([new THREE.BoxGeometry(.34, 1, .34).translate(0, .5, 0), new THREE.BoxGeometry(.5, .08, .5).translate(0, .04, 0), new THREE.BoxGeometry(.44, .06, .44).translate(0, .78, 0), new THREE.CylinderGeometry(.10, .12, .3, 8).translate(0, 1.12, 0)]);
  const boneM = stone.clone(); boneM.colorNode = vec3(.72, .66, .54).mul(triplanar(rockTex, .7).g.mul(.6).add(.55));
  const inst = (g, m, n) => { const k = new THREE.InstancedMesh(g, m, n); k.castShadow = k.receiveShadow = true; k.frustumCulled = false; k.count = 1; scene.add(k); return k; };
  const rocks = [3, 41, 77].map(s => inst(rockGeometry(s, 7), stone, 130)), props = { crystal: inst(crystalG, glowy(1.5, .16), 230), plant: inst(plantG, glowy(2.6, .5), 420), bone: inst(boneG, boneM, 64), spike: inst(spikeG, stone, 150), ruin: inst(ruinG, ruinM, 120), float: inst(rockGeometry(9, 8), stone, 60) };

  // ---- Ancient pylons and the gate
  const pm = new THREE.MeshBasicNodeMaterial({ fog: false }); pm.colorNode = vec3(U.glow).mul(sin(time.mul(3)).mul(.3).add(1.4)).mul(2.4);
  const pylonG = merge([loft([[-7.5, .2, .2, 0, 6], [-6.8, .62, .62, 0, 7], [-2, .95, .95, 0, 7], [0, 1.5, 1.5, 0, 7]], 24, 3).rotateX(Math.PI / 2), new THREE.CylinderGeometry(3, 3.4, .5, 8).translate(0, .2, 0)]), pylonL = merge([new THREE.TorusGeometry(1.7, .06, 8, 48).rotateX(Math.PI / 2).translate(0, 5.6, 0), ...[0, 1, 2, 3].map(i => new THREE.BoxGeometry(.09, 4.4, .04).translate(0, 3.3, -.99).rotateY(i * Math.PI / 2))]);
  const pylons = [0, 1, 2].map(() => { const g = new THREE.Group(), a = new THREE.Mesh(pylonG, ruinM), b = new THREE.Mesh(pylonL, pm); a.castShadow = a.receiveShadow = true; g.add(a, b); g.lit = b; scene.add(g); return g; });
  const gate = new THREE.Group(); { const gm = new THREE.Mesh(merge([new THREE.TorusGeometry(11, 1.3, 10, 56), ...Array.from({ length: 14 }, (_, i) => new THREE.BoxGeometry(2, 3.2, 3.4).translate(0, 11.4, 0).rotateZ(i / 14 * 6.2832)), new THREE.BoxGeometry(16, 2.4, 8).translate(0, -11.4, 0), new THREE.BoxGeometry(24, 1.2, 13).translate(0, -12.4, 0)]), ruinM); gm.castShadow = gm.receiveShadow = true; const gl = new THREE.Mesh(new THREE.TorusGeometry(9.8, .1, 8, 96), pm); gate.add(gm, gl); }
  const ptm = new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }), pc = uv().sub(.5).mul(2), pr = pc.length(), pa = pc.y.atan(pc.x).add(pr.mul(5)).sub(time.mul(1.3)); ptm.colorNode = vec3(U.glow).mul(fnoise(vec3(pa.cos().mul(2), pa.sin().mul(2), pr.mul(3).sub(time)), 4).mul(.6).add(.55)).add(pr.pow(7).mul(1.5)).mul(smoothstep(1, .97, pr)).mul(U.portal).mul(1.7); ptm.opacityNode = float(1); gate.add(new THREE.Mesh(new THREE.CircleGeometry(9.9, 64), ptm)); scene.add(gate);
  const bmMat = new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }); bmMat.colorNode = vec3(U.glow).mul(normalView.dot(positionViewDirection).abs().pow(1.6)).mul(noise(vec3(positionWorld.y.mul(.03).sub(time.mul(3)), 0, 0)).mul(.3).add(.8)).mul(smoothstep(1, .3, uv().y)).mul(U.portal).mul(1.5); bmMat.opacityNode = float(1); const beam = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 1400, 40, 1, true).translate(0, 700, 0), bmMat); scene.add(beam);
  const relic = [0, 1, 2].map(() => { const g = new THREE.Group(), a = new THREE.Mesh(new THREE.OctahedronGeometry(.55, 0).scale(.7, 1.3, .7), pm), b = new THREE.Mesh(merge([new THREE.CylinderGeometry(.9, 1.3, .7, 8).translate(0, .35, 0), ...[0, 1, 2].map(i => new THREE.BoxGeometry(.2, 1.7, .35).translate(0, .9, 1).rotateY(i * 2.094))]), ruinM); a.position.y = 2.1; b.castShadow = b.receiveShadow = true; g.add(a, b); g.gem = a; scene.add(g); return g; });

  // ---- Lights and effects
  const sun = new THREE.DirectionalLight(0xffffff, 4); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0007; sun.shadow.normalBias = .12; Object.assign(sun.shadow.camera, { left: -58, right: 58, top: 58, bottom: -58, near: 1, far: 320 }); scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, .9); scene.add(hemi); const fx = createFX(scene, rockMat);
  const S = { scene, U, sun, fx, rockTex, height, pylons, gate, relic, colliders: [], sites: [], world: null, ship: V(), wind: V(), SIZE, sundir: SUND };
  let env = null, bolt = 3; const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = V(), p3 = V();

  // Build a new landing zone. gateRun: three pylons and the gate; otherwise three relics.
  S.build = (w, seed, gateRun) => {
    S.world = w; S.gateRun = gateRun; const r = rng(seed * 31 + 7), sx = r() * 500, off = r() * 6.28;
    for (const [k, v] of [['lo', w.lo], ['hi', w.hi], ['glow', w.glow], ['sky0', w.sky0], ['sky1', w.sky1]]) U[k].value.set(v); U.rough.value = w.rough; U.metal.value = w.metal * .6; U.seed.value = seed % 97; U.portal.value = 0; U.sunC.value.set(w.sky1).lerp(new THREE.Color(1, .95, .88), .75).multiplyScalar(w.sun / 4);
    const L = w.liquid; liquid.visible = !!L; if (L) { liquid.position.y = L.y; U.liq.value.set(L.c); U.liqE.value = L.e; U.liqR.value = L.r; U.liqM.value = L.m || 0; }
    S.sites = [0, 1, 2].map(i => { const a = off + i * 1.75 + r() * .4, d = 105 + r() * 50 + i * 18; return { i, p: V(Math.cos(a) * d, 0, Math.sin(a) * d), r: 20, done: false, spawned: false, hold: 0 }; }); const ga = off + 5.0; S.arena = V(Math.cos(ga) * 190, 0, Math.sin(ga) * 190);
    const amp = 26 * w.amp, raw = (x, z) => { const n = fbm(x * .0058 + sx, z * .0058, seed % 50, 5) * 1.7, rg = 1 - Math.abs(noise3(x * .0085 + sx, z * .0085, 7)) * 2.6; return (n + Math.max(0, rg) * .55 * smooth(-.1, .5, n + .2)) * amp + 2; };
    const flats = [{ p: V(0, 0, 0), r: 24 }, ...S.sites, ...(gateRun ? [{ p: S.arena, r: 44 }] : [])]; for (const f of flats) f.p.y = Math.max(raw(f.p.x, f.p.z) * .6, L ? L.y + 3 : -99);
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), z = pos.getZ(i); let h = raw(x, z); for (const f of flats) { const d = Math.hypot(x - f.p.x, z - f.p.z); if (d < f.r * 2.4) h = lerp(f.p.y, h, smooth(f.r, f.r * 2.4, d)); } const d = Math.hypot(x, z); h += smooth(285, 400, d) * (95 + noise3(x * .02, z * .02, 3) * 70); pos.setY(i, h); H[i] = h; }
    pos.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere(); S.ship.copy(flats[0].p);
    S.colliders = []; const free = (x, z, m) => flats.every(f => Math.hypot(x - f.p.x, z - f.p.z) > f.r * .8 + m) && (!L || height(x, z) > L.y + .3), spot = () => { const a = r() * 6.28, d = 24 + Math.sqrt(r()) * 270; return [Math.cos(a) * d, Math.sin(a) * d]; };
    for (const k of rocks) { let n = 0; for (let i = 0; i < 130; i++) { const [x, z] = spot(), s = r() < .72 ? .5 + r() * 1.5 : 2.5 + r() * 6; if (!free(x, z, s)) continue; const y = height(x, z) - s * .15; k.setMatrixAt(n++, m4.compose(p3.set(x, y, z), q.setFromEuler(e.set(r() * .6, r() * 6.3, r() * .6)), sc.set(s, s * (.8 + r() * .6), s))); if (s > 1.1) S.colliders.push([x, y, z, s * .92]); } k.count = n; k.instanceMatrix.needsUpdate = true; }
    for (const k in props) props[k].visible = false; const P = props[w.prop]; if (P) { P.visible = true; const cap = P.instanceMatrix.count; let n = 0; for (let i = 0; i < cap * 1.6 && n < cap; i++) { const [x, z] = spot(); if (w.prop !== 'float' && !free(x, z, 3)) continue; const s = { crystal: 2 + r() * r() * 14, plant: 1.5 + r() * r() * 9, bone: 4 + r() * 11, spike: 3 + r() * r() * 17, ruin: 4 + r() * 10, float: 4 + r() * 13 }[w.prop], fl = w.prop === 'float', y = height(x, z) + (fl ? 14 + r() * 50 : -.1 * s * .5); P.setMatrixAt(n++, m4.compose(p3.set(x, y, z), q.setFromEuler(e.set((r() - .5) * (w.prop === 'ruin' ? .25 : .3), r() * 6.3, (r() - .5) * .3)), sc.set(s, s * (.8 + r() * .5), s))); if (fl) S.colliders.push([x, y, z, s * .85]); else if (w.prop !== 'bone') S.colliders.push([x, y + s * .1, z, s * (w.prop === 'plant' ? .08 : .22)]); } P.count = n; P.instanceMatrix.needsUpdate = true; }
    pylons.forEach((g, i) => { g.visible = gateRun; g.position.copy(S.sites[i].p); g.lit.visible = false; if (gateRun) S.colliders.push([g.position.x, g.position.y + 1, g.position.z, 1.6]); }); relic.forEach((g, i) => { g.visible = !gateRun; g.position.copy(S.sites[i].p); g.gem.visible = true; });
    gate.visible = beam.visible = gateRun; if (gateRun) { gate.position.copy(S.arena).add(p3.copy(S.arena).setY(0).normalize().multiplyScalar(30)); gate.position.y = S.arena.y + 12.6; gate.lookAt(p3.copy(S.arena).setY(gate.position.y)); beam.position.copy(gate.position).y -= 12; }
    S.colliders.push([S.ship.x, S.ship.y + 2.6, S.ship.z - 1, 2.4]);
    scene.fog.color.set(w.sky1).lerp(new THREE.Color(w.sky0), .25); scene.fog.density = w.fog; sun.color.copy(U.sunC.value).multiplyScalar(4 / w.sun); sun.intensity = w.sun; { const k = new THREE.Color(w.sky1), dark = clamp(1 - (k.r + k.g + k.b) / 1.1, 0, 1); hemi.color.copy(k).lerp(new THREE.Color(.75, .85, 1), .35); hemi.groundColor.set(w.lo).lerp(k, .3); hemi.intensity = .9 + dark * 3.2; S.envK = .7 + dark * .9; } moon.position.set(-3600, 1900, -5200);
    const g = new THREE.Color(w.glow), hc = new THREE.Color(w.sky1); fx.dustGain = { none: .25, sand: 1.1, snow: 3.2, rain: 1.6, spore: 2.4, ember: 4 }[w.weather]; fx.dustColor = w.weather === 'snow' ? [1, 1, 1] : w.weather === 'ember' ? [2, .6, .12] : w.weather === 'spore' ? [g.r + .1, g.g + .1, g.b + .1] : [hc.r, hc.g, hc.b]; S.wind.set(...({ none: [1, 0, 0], sand: [26, -1, 8], snow: [5, -7, 2], rain: [4, -48, 2], spore: [1, .6, .6], ember: [3, 4, 1] }[w.weather])); fx.clear();
  };
  S.bake = () => { env?.dispose(); scene.environment = null; const v = ground.visible; env = new THREE.PMREMGenerator(renderer).fromScene(scene, .02, .5, 20000, { size: 256, position: V(0, S.ship.y + 14, 0) }); ground.visible = v; scene.environment = env.texture; scene.environmentIntensity = S.envK; };
  S.warm = () => { for (const k in props) { props[k].visible = true; props[k].count = Math.max(1, props[k].count); } fx.warm(); };
  S.unwarm = () => { for (const k in props) props[k].visible = k === S.world?.prop; };
  S.update = (dt, cam, focus, camVel) => {
    dome.position.copy(cam.position); sun.target.position.copy(focus); sun.position.copy(focus).addScaledVector(SUND, 150); U.flash.value *= Math.exp(-7 * dt); const t = performance.now() * .001; relic.forEach((g, i) => { g.gem.rotation.y = t + i; g.gem.position.y = 2.1 + Math.sin(t * 2 + i) * .15; });
    if (S.world?.rule === 'storm' && (bolt -= dt) <= 0) { bolt = rand(2.5, 6); U.flash.value = 1.6; const a = rand(6.28), d = rand(6, 60), x = focus.x + Math.cos(a) * d, z = focus.z + Math.sin(a) * d, p = V(x, height(x, z), z), top = p.clone().add(V(rand(-14, 14), 90, rand(-14, 14))); let prev = top; for (let i = 1; i <= 7; i++) { const n = top.clone().lerp(p, i / 7).add(i < 7 ? V(rand(-5, 5), 0, rand(-5, 5)) : V()); fx.arc(prev, n, 7, 9, 14, .7); prev = n; } fx.flash(p, 0xaaccff, 9000); fx.sparks(p, 20, 20, 5, 7, 12); S.onBolt?.(p); }
    fx.update(dt, cam, S.wind.lengthSq() > 4 ? S.wind : camVel, S.wind);
  };
  return S;
}
