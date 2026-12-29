import * as THREE from 'three/webgpu';
import { vec3, float, mix, smoothstep, uniform } from 'three/tsl';
import { loft, merge, place, both, tube } from './ship.js';
import { triplanar } from './textures.js';
import { bump, lerp, damp } from './util.js';

const down = g => g.rotateX(Math.PI / 2);
let geo;
function parts() {
  if (geo) return geo;
  const limb = s => down(loft(s, 20, 4)), sphere = (r, x, y, z) => new THREE.SphereGeometry(r, 18, 14).translate(x, y, z);
  const box = (w, h, d, x, y, z) => place(new THREE.BoxGeometry(w, h, d, 2, 2, 2), x, y, z);
  geo = {
    torso: {
      suit: merge([limb([[-.60, .10, .10, 0, 2], [-.54, .19, .13, 0, 2.4], [-.38, .225, .155, -.005, 2.6], [-.2, .185, .135, 0, 2.4], [-.04, .175, .13, 0, 2.4], [.06, .17, .13, 0, 2.2]])]),
      plate: merge([limb([[-.55, .14, .15, 0, 3], [-.48, .205, .178, -.002, 3.2], [-.32, .215, .185, -.004, 3.4], [-.25, .17, .165, 0, 3]]), ...both(sphere(.095, .245, .50, 0).scale(1, .9, 1)),
        box(.33, .42, .15, 0, .33, .215), ...both(place(tube(.06, .06, .40, 16), .115, .30, .33, Math.PI / 2))]),
      accent: merge([limb([[-.455, .224, .19, -.003, 3.2], [-.425, .227, .192, -.003, 3.2]]), box(.335, .05, .155, 0, .44, .215), ...both(box(.028, .34, .006, .15, .33, .293))]),
      dark: merge([place(new THREE.TorusGeometry(.125, .028, 10, 28), 0, .60, 0, Math.PI / 2), limb([[-.02, .185, .142, 0, 2.6], [.03, .185, .142, 0, 2.6]]), box(.13, .09, .04, 0, .36, -.19), ...both(place(tube(.05, .035, .07, 14), .115, .07, .33, Math.PI / 2)), ...both(box(.05, .08, .05, .14, .005, -.13))]),
      glow: merge([...both(box(.016, .26, .012, .115, .33, .304)), box(.075, .025, .012, 0, .375, -.212)]),
    },
    head: {
      plate: merge([limb([[-.33, .07, .08, .01, 2], [-.27, .145, .16, .01, 2.2], [-.15, .168, .185, .005, 2.3], [-.04, .15, .165, 0, 2.2], [0, .125, .13, 0, 2]]), ...both(place(new THREE.CylinderGeometry(.05, .055, .035, 20), .17, .14, 0, 0, 0, Math.PI / 2))]),
      accent: merge([limb([[-.305, .1535, .172, .008, 2.3], [-.285, .156, .175, .008, 2.3]]).scale(.42, 1, 1.02)]),
      visor: new THREE.SphereGeometry(.168, 32, 20, Math.PI + .45, Math.PI - .9, 1.02, .98).scale(1, 1.02, 1.17).translate(0, .15, -.006),
      glow: merge([...both(box(.014, .014, .05, .172, .23, -.02))]),
    },
    upArm: { accent: merge([limb([[.115, .082, .086, 0, 2.4], [.165, .080, .084, 0, 2.4]])]), suit: merge([limb([[-.02, .075, .08, 0, 2], [.08, .073, .076, 0, 2.2], [.28, .058, .06, 0, 2.2]])]), dark: merge([sphere(.062, 0, -.29, 0)]) },
    foreArm: { suit: merge([limb([[0, .058, .06, 0, 2.2], [.2, .048, .05, 0, 2.2]])]), plate: merge([limb([[.05, .064, .068, 0, 3], [.12, .070, .072, 0, 3], [.21, .056, .06, 0, 3]])]), dark: merge([limb([[.21, .043, .045, 0, 2.4], [.28, .05, .038, 0, 2.6], [.36, .036, .026, -.01, 2.4]]), place(tube(.016, .014, .08, 8), .045, -.27, -.03, 1.1)]) },
    thigh: { suit: merge([limb([[-.05, .10, .105, 0, 2.2], [.08, .10, .11, 0, 2.3], [.40, .072, .078, 0, 2.2]])]), plate: merge([limb([[.10, .104, .114, -.006, 3], [.2, .098, .108, -.008, 3], [.27, .085, .095, -.004, 3]])]), dark: merge([sphere(.078, 0, -.42, 0)]) },
    shin: { accent: merge([limb([[.045, .080, .084, -.018, 3], [.075, .081, .086, -.014, 3]])]), suit: merge([limb([[0, .072, .078, 0, 2.2], [.12, .076, .084, .008, 2.2], [.36, .055, .06, 0, 2.2]])]), plate: merge([limb([[-.05, .05, .05, -.05, 3], [.02, .07, .07, -.03, 3], [.1, .074, .08, -.012, 3], [.28, .066, .072, -.004, 3]])]),
      dark: merge([limb([[.32, .07, .078, 0, 2.6], [.42, .072, .085, 0, 2.8]]), loft([[-.20, .04, .03, -.465, 2.6], [-.15, .06, .05, -.45, 3], [0, .068, .07, -.43, 3], [.09, .058, .062, -.435, 3]], 18, 4)]) },
  };
  return geo;
}

export function createSuitMaterials(rock) {
  const cloth = triplanar(rock, 5, 4), fine = triplanar(rock, 17, 4);
  const suit = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  suit.colorNode = vec3(.30, .31, .34).mul(cloth.g.mul(.4).add(.75)); suit.roughnessNode = float(.86); suit.normalNode = bump(cloth.r.mul(.6).add(fine.r.mul(.4)), .010);
  const dark = new THREE.MeshStandardNodeMaterial({ metalness: .25 }); dark.colorNode = vec3(.03, .032, .036); dark.roughnessNode = fine.g.mul(.4).add(.35);
  const visor = new THREE.MeshPhysicalNodeMaterial({ color: 0x2a1604, metalness: .95, roughness: .07, clearcoat: 1, clearcoatRoughness: .04, side: THREE.DoubleSide });
  return { suit, dark, visor, make(accent, base) {
    const plate = new THREE.MeshPhysicalNodeMaterial({ metalness: .05, clearcoat: .5, clearcoatRoughness: .25 });
    plate.colorNode = vec3(...(base || [.80, .81, .82])).mul(fine.g.mul(.25).add(.85)); plate.roughnessNode = cloth.g.mul(.3).add(.28);
    const health = uniform(1), glow = new THREE.MeshBasicNodeMaterial(); glow.colorNode = mix(vec3(6, .5, .2), vec3(accent[0] * 7 + .3, accent[1] * 7 + .3, accent[2] * 7 + .3), health);
    const paint = new THREE.MeshPhysicalNodeMaterial({ color: new THREE.Color(...accent), roughness: .4, clearcoat: .6, clearcoatRoughness: .25 }); return { plate, glow, health, accent: paint };
  } };
}

export function createAstronaut(mats, accent = [.08, .38, 1], base = null) {
  const G = parts(), own = mats.make(accent, base), M = { suit: mats.suit, dark: mats.dark, visor: mats.visor, plate: own.plate, accent: own.accent, glow: own.glow }, root = new THREE.Group();
  const part = (name, parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); for (const [k, v] of Object.entries(G[name])) { const m = new THREE.Mesh(v, M[k]); m.castShadow = k !== 'glow'; m.receiveShadow = true; g.add(m); } parent.add(g); return g; };
  const body = new THREE.Group(); body.position.y = .94; root.add(body);
  const torso = part('torso', body, 0, 0, 0), head = part('head', torso, 0, .60, 0), L = {};
  for (const [s, k] of [[-1, 'l'], [1, 'r']]) {
    L[k + 'a'] = part('upArm', torso, s * .255, .49, 0); L[k + 'f'] = part('foreArm', L[k + 'a'], 0, -.29, 0);
    L[k + 't'] = part('thigh', body, s * .10, -.02, 0); L[k + 's'] = part('shin', L[k + 't'], 0, -.42, 0);
  }
  let ph = 0, k = 0, air = 0, t = Math.random() * 9;
  return { root, head, body, hand: L.rf, own, speed: 0, look: 0, aim: 0, pitch: 0, update(dt, speed, inAir = false, jet = false) {
    t += dt; k = damp(k, Math.min(1.35, speed / 5), 9, dt); air = damp(air, inAir ? 1 : 0, 9, dt); const prev = ph; ph += dt * (3.2 + speed * .95) * (speed > .2 ? 1 : 0);
    const s = Math.sin(ph), c = Math.cos(ph), w = k * (1 - air), idle = Math.sin(t * 1.5) * .02;
    L.lt.rotation.x = s * .62 * w + air * .35; L.rt.rotation.x = -s * .62 * w + air * .05; L.ls.rotation.x = -(.08 + Math.max(0, -c) * 1.0) * w - air * .75; L.rs.rotation.x = -(.08 + Math.max(0, c) * 1.0) * w - air * .5;
    L.la.rotation.x = -s * .55 * w + idle + air * .3; L.ra.rotation.x = s * .55 * w - idle + air * .3; L.la.rotation.z = -.13 - air * .45; L.ra.rotation.z = .13 + air * .45; L.lf.rotation.x = .22 + w * .55; L.rf.rotation.x = .22 + w * .55;
    if (this.aim > .01) { const a = this.aim, up = Math.PI / 2 + this.pitch + .12 * w; L.ra.rotation.x = lerp(L.ra.rotation.x, up - .12, a); L.rf.rotation.x = lerp(L.rf.rotation.x, .06, a); L.ra.rotation.z = lerp(L.ra.rotation.z, -.10, a); L.la.rotation.x = lerp(L.la.rotation.x, up - .5, a); L.la.rotation.z = lerp(L.la.rotation.z, .55, a); L.lf.rotation.x = lerp(L.lf.rotation.x, .55, a); }
    body.position.y = .94 + Math.abs(c) * .035 * w - .015 * w + idle * .2; torso.rotation.x = -.05 - .12 * w - (jet ? .12 : 0); torso.rotation.y = s * .09 * w; head.rotation.y = damp(head.rotation.y, this.look, 6, dt); head.rotation.x = -torso.rotation.x * .7;
    return Math.floor(prev / Math.PI) !== Math.floor(ph / Math.PI) && w > .2; // footstep
  } };
}
