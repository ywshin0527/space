import * as THREE from 'three/webgpu';
import { Fn, vec2, vec3, vec4, float, uv, texture, positionWorld, cameraPosition, normalWorld, positionLocal,
  mx_fractal_noise_float as fnoise, mx_noise_float as noise, smoothstep, mix, uniform, time, cameraViewMatrix } from 'three/tsl';
import { V, rng, bump } from './util.js';
import { spriteTexture } from './textures.js';

export const SUN = V(.78, .26, -.52).normalize();
export const PLANET_DIR = V(-.52, -.17, -.84).normalize(), PLANET_DIST = 13500, PLANET_R = 5000;

const N = { milky: uniform(new THREE.Color(0xa8794f)), teal: uniform(new THREE.Color(0x0d3a45)), rust: uniform(new THREE.Color(0x662108)), seed: uniform(0) };
const nebula = Fn(([d0]) => {
  const d = d0.add(N.seed);
  const warp = vec3(fnoise(d.mul(2.1), 3), fnoise(d.mul(2.1).add(7.3), 3), fnoise(d.mul(2.1).add(13.1), 3));
  const p = d.add(warp.mul(.26));
  const n = fnoise(p.mul(3.4), 7).mul(.5).add(.5), dust = fnoise(p.mul(6.4).add(31), 7);
  const h = d0.dot(vec3(.32, .87, .36).normalize()).add(warp.x.mul(.12));
  const band = h.mul(h).mul(-9).exp();
  const lane = smoothstep(-.05, .42, dust.add(h.abs().mul(1.4)));
  const milky = mix(vec3(N.milky), vec3(N.milky).mul(.45).add(.36), n).mul(band).mul(lane).mul(n.pow(1.8)).mul(.26);
  const teal = vec3(N.teal).mul(5.5).mul(smoothstep(.55, 1.0, n)).mul(.13);
  const rust = vec3(N.rust).mul(3).mul(smoothstep(.12, .7, dust)).mul(smoothstep(.45, .9, n)).mul(.16);
  return milky.add(teal).add(rust).add(vec3(.0022, .0028, .004));
});

export function createSky(renderer, scene) {
  // Bake the nebula once; afterwards the background costs a single cube lookup.
  const bake = new THREE.Scene();
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false });
  m.colorNode = nebula(positionLocal.normalize());
  bake.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 32), m));
  const cube = new THREE.CubeRenderTarget(768, { type: THREE.HalfFloatType });
  const cubeCam = new THREE.CubeCamera(.1, 200, cube);
  scene.background = cube.texture;

  // Lighting environment: nebula plus a sun lamp and the glow of the planet.
  const lamps = new THREE.Group(); bake.add(lamps);
  const lamp = (dir, size, color) => {
    const s = new THREE.Mesh(new THREE.SphereGeometry(size, 24, 16), new THREE.MeshBasicNodeMaterial({ color }));
    s.position.copy(dir).multiplyScalar(40); lamps.add(s); return s;
  };
  lamp(SUN, 3.2, new THREE.Color(15, 13.2, 11));
  const bounce = lamp(PLANET_DIR, 13, new THREE.Color(.55, .27, .13));
  lamp(V(.2, 1, .7).normalize(), 9, new THREE.Color(.35, .45, .6));
  scene.environmentIntensity = 1.15;

  const far = new THREE.Group(); scene.add(far);

  // Stars
  const SN = 5200, r = rng(99), stars = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), SN);
  stars.material.colorNode = texture(spriteTexture('glow', 32)).rgb; stars.material.opacity = 1;
  const o = new THREE.Object3D(), c = new THREE.Color(), pole = V(.32, .87, .36).normalize();
  for (let i = 0; i < SN; i++) {
    const p = V();
    do { const z = r() * 2 - 1, a = r() * 6.2832, q = Math.sqrt(1 - z * z); p.set(q * Math.cos(a), q * Math.sin(a), z); }
    while (r() > .25 + .75 * Math.exp(-6 * p.dot(pole) ** 2));
    const mag = Math.pow(r(), 9), t = r();
    o.position.copy(p).multiplyScalar(26000); o.lookAt(0, 0, 0); o.scale.setScalar(44 + mag * 130); o.updateMatrix(); stars.setMatrixAt(i, o.matrix);
    c.setRGB(t < .25 ? 1 : .8, .85, t > .5 ? 1.05 : .72).multiplyScalar(.45 + r() * .8 + mag * 14); stars.setColorAt(i, c);
  }
  stars.frustumCulled = false; far.add(stars);

  // Sun
  const sm = new THREE.SpriteNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const sd = uv().sub(.5).mul(2), sr = sd.length(), edge = smoothstep(1, .55, sr);
  const core = smoothstep(.034, .027, sr).mul(40), halo = float(.0011).div(sr.mul(sr).add(.0012)).mul(2.2).add(sr.mul(-7).exp().mul(.10));
  const flare = sd.y.abs().mul(-170).exp().mul(sd.x.abs().mul(-6).exp()).mul(.35);
  sm.colorNode = vec3(1, .95, .88).mul(core).add(vec3(1, .80, .58).mul(halo)).add(vec3(.75, .85, 1).mul(flare)).mul(edge); sm.opacityNode = float(1);
  const sun = new THREE.Sprite(sm); sun.position.copy(SUN).multiplyScalar(25000); sun.scale.setScalar(17000); far.add(sun);

  const planet = createPlanet(renderer); far.add(planet.group); const hole = createHole(); far.add(hole);
  let env = null;
  const setRegion = r => {
    N.milky.value.set(r.milky); N.teal.value.set(r.teal); N.rust.value.set(r.rust); N.seed.value = r.seed;
    lamps.visible = false; cubeCam.update(renderer, bake); lamps.visible = true; bounce.material.color.set(r.world.hi).multiplyScalar(.8);
    env?.dispose(); env = new THREE.PMREMGenerator(renderer).fromScene(bake, .01); scene.environment = env.texture;
    planet.group.visible = !r.hole; hole.visible = r.hole; if (!r.hole) planet.set(r);
  };

  const light = new THREE.DirectionalLight(0xfff0dd, 3.7);
  light.castShadow = true; light.shadow.mapSize.set(2048, 2048); light.shadow.bias = -.0006; light.shadow.normalBias = .06;
  Object.assign(light.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 500 });
  scene.add(light, light.target);

  return { setRegion, setPlanet: r => { hole.visible = false; planet.group.visible = true; planet.set(r); }, group: far, light, background: cube.texture, update(cam, focus) {
    far.position.copy(cam.position);
    light.target.position.copy(focus); light.position.copy(focus).addScaledVector(SUN, 250);
  } };
}

function createPlanet(renderer) {
  // KRONOS-4 surface, baked: rgb ground, a clouds
  const U = { lo: uniform(new THREE.Color()), hi: uniform(new THREE.Color()), atm: uniform(new THREE.Color()), cloud: uniform(new THREE.Color()), seed: uniform(0), cover: uniform(0) };
  const surf = Fn(() => {
    const a = uv().x.mul(6.283185), b = uv().y.sub(.5).mul(3.14159265);
    const d0 = vec3(b.cos().mul(a.cos()).negate(), b.sin(), b.cos().mul(a.sin())), d = d0.add(U.seed);
    const w = vec3(fnoise(d.mul(2), 4), fnoise(d.mul(2).add(5), 4), fnoise(d.mul(2).add(11), 4));
    const cont = fnoise(d.mul(1.5).add(w.mul(.5)), 7).mul(.5).add(.5);
    const dune = fnoise(vec3(d.x.mul(9), d.y.mul(34).add(w.x.mul(7)), d.z.mul(9)), 5).mul(.5).add(.5);
    const canyon = smoothstep(.0, .16, fnoise(d.mul(3.1).add(w.mul(.9)), 6).abs());
    const cra = smoothstep(.35, .75, fnoise(d.mul(14), 5).mul(.5).add(.5));
    let col = mix(vec3(U.lo), vec3(U.hi).mul(.8), smoothstep(.3, .66, cont));
    col = mix(col, vec3(U.hi).mul(1.15).add(.06), smoothstep(.45, .8, dune).mul(smoothstep(.42, .7, cont)).mul(.75));
    col = col.mul(mix(float(.28), float(1), canyon)).mul(mix(float(.72), float(1.1), cra));
    col = mix(col, vec3(.8, .74, .68), smoothstep(.80, .93, d0.y.abs().add(w.y.mul(.16))));
    const s = vec3(d.x.mul(3), d.y.mul(7.5), d.z.mul(3)).add(w.mul(1.5));
    const cl = smoothstep(.52, .86, fnoise(s, 7).mul(.5).add(.5).add(w.z.mul(.16)).add(U.cover));
    return vec4(col, cl);
  });
  const rt = new THREE.RenderTarget(2048, 1024, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  rt.texture.wrapS = THREE.RepeatWrapping; rt.texture.anisotropy = 8;
  const qm = new THREE.NodeMaterial(); qm.fragmentNode = surf();
  const quad = new THREE.QuadMesh(qm);

  const g = new THREE.Group(); g.position.copy(PLANET_DIR).multiplyScalar(PLANET_DIST);
  const L = uniform(SUN.clone()), view = cameraPosition.sub(positionWorld).normalize();
  const ndl = normalWorld.dot(L), fres = float(1).sub(normalWorld.dot(view).clamp(0, 1));

  const sm = new THREE.MeshBasicNodeMaterial();
  sm.colorNode = Fn(() => {
    const t = texture(rt.texture, uv());
    const cu = uv().add(vec2(time.mul(.00035), 0)), cl = texture(rt.texture, cu).a, sh = texture(rt.texture, cu.add(vec2(.0018, .0008))).a;
    const rough = bump(t.r.add(t.g), 26).dot(cameraViewMatrix.mul(vec4(L, 0)).xyz).sub(ndl).mul(smoothstep(-.05, .25, ndl));
    const day = smoothstep(-.07, .3, ndl).mul(ndl.max(0).pow(.75).add(.03)).mul(3.1);
    let c = t.rgb.mul(day.add(rough.mul(1.7).max(day.negate()))).mul(float(1).sub(sh.mul(.45)));
    c = mix(c, vec3(U.cloud).mul(day), cl.mul(.72));
    const rim = fres.pow(3.2).mul(smoothstep(-.12, .4, ndl));
    const dusk = smoothstep(-.14, .06, ndl).mul(smoothstep(.34, .03, ndl));
    c = mix(c, vec3(U.atm).mul(1.3), rim.mul(.72)).add(vec3(U.atm).mul(vec3(.55, .25, .12)).mul(dusk).mul(.32));
    const storm = smoothstep(.55, .8, noise(positionLocal.mul(.0045).add(vec3(0, time.mul(.05), 0)))).mul(cl).mul(noise(time.mul(vec2(3.1, 1.7))).max(0).pow(2));
    return c.add(vec3(.5, .6, 1).mul(storm).mul(smoothstep(.0, -.1, ndl)).mul(3));
  })();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(PLANET_R, 192, 96), sm); ball.rotation.set(.35, 2.2, .18); g.add(ball);

  const am = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  am.colorNode = Fn(() => {
    const e = normalWorld.dot(view).negate().clamp(0, 1), glow = smoothstep(0, .33, e).pow(2.6);
    const lit = smoothstep(-.28, .45, ndl);
    return mix(vec3(U.atm).mul(vec3(.8, .45, .3)), vec3(U.atm), lit).mul(glow).mul(lit).mul(1.5);
  })(); am.opacityNode = float(1);
  g.add(new THREE.Mesh(new THREE.SphereGeometry(PLANET_R * 1.035, 128, 64), am));

  // Ring: the inner edge of the Shatter Belt
  const inner = PLANET_R * 1.35, outer = PLANET_R * 2.7, rm = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false });
  const center = uniform(g.position.clone()), camU = cameraPosition;
  const rr = positionLocal.xy.length().sub(inner).div(outer - inner);
  const bands = Fn(() => {
    const n = noise(vec2(rr.mul(26), 1.5)).mul(.5).add(.5).mul(noise(vec2(rr.mul(110), 4.5)).mul(.35).add(.75));
    const gap = smoothstep(.0, .018, rr.sub(.58).abs()).mul(smoothstep(0, .01, rr.sub(.31).abs()));
    return n.mul(gap).mul(smoothstep(0, .06, rr)).mul(smoothstep(1, .72, rr));
  })();
  const rel = positionWorld.sub(center.add(camU)), along = rel.dot(L), perp = rel.sub(L.mul(along)).length();
  const shadow = float(1).sub(smoothstep(PLANET_R * 1.02, PLANET_R * .97, perp).mul(smoothstep(0, -200, along)));
  rm.colorNode = mix(vec3(U.hi).mul(.6).add(.06), vec3(U.hi).mul(.5).add(.42), noise(vec2(rr.mul(14), 9)).mul(.5).add(.5)).mul(shadow.mul(.95).add(.015));
  rm.opacityNode = bands.mul(.85);
  const ring = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 256, 1), rm); ring.rotation.set(-1.36, .30, 0); g.add(ring);
  return { group: g, set(r) {
    const w = r.world; U.lo.value.set(w.lo).multiplyScalar(.8); U.hi.value.set(w.hi); U.atm.value.set(w.sky1); U.cloud.value.set(w.sky1).lerp(new THREE.Color(1, 1, 1), .5).multiplyScalar(.95); U.seed.value = r.seed; U.cover.value = { sand: 0, snow: .08, none: -.12, rain: .2, ember: -.04, spore: -.04 }[w.weather] ?? 0; ring.visible = r.ring;
    renderer.setRenderTarget(rt); quad.render(renderer); renderer.setRenderTarget(null);
  } };
}

// EVENT ZERO: shadow, photon ring, lensed halo and a hot accretion disc
function createHole() {
  const g = new THREE.Group(); g.position.copy(PLANET_DIR).multiplyScalar(PLANET_DIST); const Rh = 2300;
  const black = new THREE.Mesh(new THREE.SphereGeometry(Rh, 96, 64), new THREE.MeshBasicNodeMaterial({ color: 0 })); g.add(black);
  const hot = t => mix(vec3(1.6, .32, .05), vec3(1.7, 1.25, .85), t);
  const hm = new THREE.SpriteNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), p = uv().sub(.5).mul(2), r = p.length().mul(3), a = p.y.atan(p.x);
  const swirl = noise(vec3(a.cos().mul(2.4), a.sin().mul(2.4), r.mul(5).sub(time.mul(.12)))).mul(.3).add(.8), ph = r.sub(1.06).mul(34), halo = smoothstep(1.02, 1.12, r).mul(r.sub(1.1).max(0).mul(-3.6).exp());
  hm.colorNode = vec3(1.8, 1.4, 1).mul(ph.mul(ph).negate().exp()).mul(1.5).add(hot(halo).mul(halo).mul(swirl).mul(p.y.mul(.5).add(.8)).mul(.55)).mul(smoothstep(1, .8, p.length())); hm.opacityNode = float(1);
  const s = new THREE.Sprite(hm); s.scale.setScalar(Rh * 6); s.renderOrder = 1; g.add(s);
  const dm = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), q = positionLocal.xy, l = q.length().div(Rh), an = q.y.atan(q.x), w = an.sub(time.mul(.9).div(l.pow(1.5)));
  const band = noise(vec3(w.cos().mul(3), w.sin().mul(3), l.mul(9))).mul(.4).add(.7).mul(noise(vec2(l.mul(30), 3)).mul(.35).add(.85)), fall = smoothstep(1.25, 1.6, l).mul(smoothstep(5.2, 1.8, l).pow(1.7));
  dm.colorNode = hot(smoothstep(3.2, 1.4, l)).mul(band).mul(fall).mul(an.sub(2.6).cos().mul(.55).add(1)).mul(.85); dm.opacityNode = float(1);
  const disc = new THREE.Mesh(new THREE.RingGeometry(Rh * 1.2, Rh * 5.2, 200, 4), dm); disc.rotation.set(-1.38, .16, 0); disc.renderOrder = 2; g.add(disc); g.visible = false; return g;
}
