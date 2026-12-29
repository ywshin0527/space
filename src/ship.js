import * as THREE from 'three/webgpu';
import { vec3, float, mix, smoothstep, uniform, positionGeometry, uv, normalView, positionViewDirection, texture, time, mx_noise_float as noise, sin } from 'three/tsl';
import { mergeGeometries, mergeVertices } from 'three/addons/BufferGeometryUtils.js';
import { V, bump } from './util.js';
import { triplanar } from './textures.js';

// Superellipse loft along Z. sections: [z, halfWidth, halfHeight, yOffset, exponent]
export function loft(sec, seg = 36, sub = 5) {
  const c = k => new THREE.CatmullRomCurve3(sec.map((s, i) => V(s[k], i, 0)), false, 'catmullrom', .35);
  const z = c(0), w = c(1), h = c(2), y = c(3), e = c(4), rows = (sec.length - 1) * sub, pos = [], idx = [], t = V();
  const at = (cv, u) => cv.getPoint(u, t).x;
  for (let i = 0; i <= rows; i++) {
    const u = i / rows, Z = at(z, u), W = Math.max(.001, at(w, u)), H = Math.max(.001, at(h, u)), Y = at(y, u), E = 2 / Math.max(1, at(e, u));
    for (let j = 0; j < seg; j++) { const a = j / seg * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a); pos.push(Math.sign(ca) * Math.abs(ca) ** E * W, Y + Math.sign(sa) * Math.abs(sa) ** E * H, Z); }
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + (j + 1) % seg; idx.push(a, b, a + seg, b, b + seg, a + seg); }
  for (const [row, flip] of [[0, 0], [rows, 1]]) { const o = pos.length / 3, q = row * seg; let cy = 0; for (let j = 0; j < seg; j++) cy += pos[(q + j) * 3 + 1] / seg; pos.push(0, cy, pos[q * 3 + 2]); for (let j = 0; j < seg; j++) { const a = q + j, b = q + (j + 1) % seg; flip ? idx.push(o, a, b) : idx.push(o, b, a); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// Plan-view outline (x, z) given thickness; root thicker than tip.
function wing(pts, thick, { x = 0, y = 0, z = 0, dihedral = 0, taper = .75, span = 6 } = {}) {
  const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]);
  for (const p of pts.slice(1)) p.length === 2 ? s.lineTo(p[0], p[1]) : s.quadraticCurveTo(p[0], p[1], p[2], p[3]);
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelSize: thick * .9, bevelThickness: thick * .42, bevelSegments: 2, curveSegments: 14 });
  g.translate(0, 0, -thick / 2); g.rotateX(Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * (1 - taper * Math.min(1, Math.abs(p.getX(i)) / span)));
  g.rotateZ(dihedral); g.translate(x, y, z); g.deleteAttribute('uv'); g.computeVertexNormals(); return g;
}
export const place = (g, x, y, z, rx = 0, ry = 0, rz = 0) => { g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); g.translate(x, y, z); return g; };
const mirror = g => { const m = g.clone(); m.scale(-1, 1, 1); const n = m.index ? m.toNonIndexed() : m, p = n.attributes.position, q = n.attributes.normal; for (const a of [p, q]) for (let i = 0; i < a.count; i += 3) { const t = [a.getX(i), a.getY(i), a.getZ(i)]; a.setXYZ(i, a.getX(i + 1), a.getY(i + 1), a.getZ(i + 1)); a.setXYZ(i + 1, ...t); } return n; };
export const both = g => [g, mirror(g)];
export const merge = list => mergeGeometries(list.map(g => { const n = g.index ? g.toNonIndexed() : g.clone(); for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k); return n; }));
export const tube = (r1, r2, l, s = 20) => { const g = new THREE.CylinderGeometry(r1, r2, l, s); g.rotateX(Math.PI / 2); return g; };

export function hullMaterial(tex, o) {
  const m = new THREE.MeshStandardNodeMaterial();
  const a = triplanar(tex, o.scale ?? .125, 6), b = triplanar(tex, (o.scale ?? .125) * 3.1, 6), p = positionGeometry;
  const tone = a.b.mul(1.5).add(.1);
  let col = vec3(...o.base).mul(tone);
  const dark = o.dark ? o.dark(p, a) : smoothstep(.36, .30, a.b);
  col = mix(col, vec3(...o.second).mul(tone.add(.2)), dark);
  if (o.stripe) col = mix(col, vec3(...o.accent), o.stripe(p));
  const soot = smoothstep(o.sootA ?? 2.5, o.sootB ?? 7, p.z).mul(a.g.mul(.8).add(.2)).mul(.55);
  const groove = smoothstep(.25, .6, a.r);
  m.colorNode = col.mul(groove.mul(.7).add(.3)).mul(float(1).sub(soot));
  m.roughnessNode = a.g.mul(.5).add(b.g.mul(.18)).add(o.rough ?? .06).clamp(.12, 1);
  m.metalnessNode = mix(float(o.metal ?? .35), float(.75), dark);
  m.normalNode = bump(a.r.mul(.75).add(b.r.mul(.25)), .055);
  if (o.lights) m.emissiveNode = o.lights(p, a);
  return m;
}

export function plumeMaterial(color, throttle) {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const l = uv().y.oneMinus(), face = normalView.dot(positionViewDirection).abs();
  const diamonds = sin(l.mul(38).sub(time.mul(26))).mul(.22).add(.85), fl = noise(vec3(l.mul(5).sub(time.mul(16)), time.mul(7), 0)).mul(.25).add(1);
  m.colorNode = mix(vec3(1.2, 1.25, 1.3), vec3(...color), smoothstep(0, .22, l)).mul(l.oneMinus().pow(2.3)).mul(face.pow(1.7)).mul(diamonds).mul(fl).mul(throttle.mul(5).add(.25));
  m.opacityNode = float(1); return m;
}
const plumeGeo = (r, len) => { const g = new THREE.CylinderGeometry(r, r * .12, len, 20, 8, true); g.translate(0, -len / 2, 0); g.rotateX(-Math.PI / 2); return g; };

// Every hull shares the same interface so the game can swap ships freely. Forward is -Z.
export const SHIPS = [
  { id: 'FALX-1', cls: '정찰선', desc: '가볍고 균형 잡힌 첫 우주선', cost: 0, hull: 1, shield: 1, speed: 1, dmg: 1, cargo: 1, slots: 2, missiles: 1 },
  { id: 'VALKYR-X', cls: '전투선', desc: '빠르고 화력이 강한 전투 특화 기체', cost: 4000, hull: 1.35, shield: 1.4, speed: 1.15, dmg: 1.35, cargo: 1.2, slots: 3, missiles: 1.5 },
  { id: 'TITAN-7', cls: '순양함', desc: '두꺼운 장갑과 거대한 화물칸', cost: 14000, hull: 2.6, shield: 2, speed: .95, dmg: 1.6, cargo: 3, slots: 3, missiles: 2.5 },
  { id: 'ECLIPSE ZERO', cls: '기함', desc: '별을 가리는 궁극의 기체', cost: 45000, hull: 3.2, shield: 3.4, speed: 1.3, dmg: 2.4, cargo: 3, slots: 4, missiles: 3 },
];
const SPEC = [null,
  { // VALKYR-X: forward-swept hunter
    base: [.10, .105, .115], second: [.42, .11, .02], accent: [.95, .28, .02], metal: .55, plume: [1.5, .5, .10], eng: [[-1.5, 0, 6.6, .52], [1.5, 0, 6.6, .52], [0, .75, 6.2, .36]], muzzles: [[-3.6, -.4, -6], [3.6, -.4, -6]], label: [3.6, .16, 2.2], glass: [0, .1, -.6], edge: 7.2,
    hull: () => [loft([[-9.6, .05, .03, -.2, 2], [-7.6, .45, .2, -.12, 3], [-4, .95, .5, 0, 4], [0, 1.25, .8, .1, 4], [3.5, 1.35, .75, .1, 4], [5.8, .9, .5, .1, 3]], 40), loft([[1, .1, .05, .9, 2], [2.2, .45, .4, .85, 2.4], [5, .42, .42, .78, 2.2], [6.1, .36, .36, .75, 2]], 24),
      ...both(loft([[-3, .3, .3, 0, 4], [-2, .62, .55, 0, 4], [2, .72, .66, 0, 3.4], [6, .56, .56, 0, 2]], 28).translate(1.5, 0, 0)), ...both(wing([[.2, -1.5], [3.4, -2.6], [8.6, -7.6], [9, -7], [6.4, -.6], [3.4, 2.6], [.2, 4]], .22, { x: .9, y: .05, dihedral: .06, span: 8.4 })), ...both(place(wing([[0, 0], [2.6, 2.2], [2.9, 3.4], [0, 3]], .1, { span: 3 }), 1.4, .45, 3, 0, 0, .95)), ...both(place(wing([[0, 0], [1.8, 1.6], [2, 2.4], [0, 2.3]], .1, { span: 2.4 }), 1.4, -.35, 3.4, 0, 0, -.8))] },
  { // TITAN-7: armoured cruiser
    base: [.50, .50, .47], second: [.07, .07, .075], accent: [.85, .55, .02], metal: .4, plume: [.2, .55, 1.4], eng: [[-3.4, .1, 9.2, .95], [3.4, .1, 9.2, .95], [-1.2, .5, 9.4, .7], [1.2, .5, 9.4, .7]], muzzles: [[-4.9, -.6, -7], [4.9, -.6, -7]], label: [3.7, 1.42, 1], glass: [0, 1.05, -2.6], edge: 99,
    hull: () => [loft([[-9.5, .6, .4, -.2, 5], [-8, 1.7, .9, -.05, 6], [-3, 2.3, 1.35, .1, 6], [4, 2.5, 1.5, .1, 6], [8.6, 2, 1.2, .2, 5]], 40), ...both(loft([[-6.5, .4, .4, 0, 5], [-5, 1.1, 1.05, 0, 6], [4, 1.35, 1.25, 0, 6], [8.6, 1.05, 1.05, 0, 3]], 28).translate(3.5, .05, 0)), ...both(wing([[0, -3], [3.4, -1.6], [4.4, 1.8], [3.6, 5], [0, 6]], .38, { x: 4.4, y: -.1, dihedral: -.12, span: 5, taper: .5 })), new THREE.BoxGeometry(2, 1, 3.6).translate(0, 1.9, 4), new THREE.BoxGeometry(3, .35, 1.4).translate(0, 2.55, 4.6)],
    dark: () => [...both(place(new THREE.BoxGeometry(1.5, .9, 4), 3.5, 1.3, 2)), ...both(place(tube(.2, .26, 4, 12), 4.9, -.6, -5)), place(new THREE.BoxGeometry(3, .5, 6), 0, -1.35, 1)] },
  { // ECLIPSE ZERO: black crescent flagship
    base: [.018, .018, .024], second: [.16, .12, .05], accent: [.85, .6, .18], metal: .8, plume: [.75, .35, 1.6], eng: [[-1.1, 0, 7, .62], [1.1, 0, 7, .62], [-4.6, -.15, 4.6, .5], [4.6, -.15, 4.6, .5]], muzzles: [[-5.4, -.3, -7.5], [5.4, -.3, -7.5]], label: [3.1, .3, 1.4], glass: [0, .12, -1.2], edge: 8.4,
    hull: () => [loft([[-11, .04, .03, -.1, 2], [-8, .5, .24, -.05, 3], [-4, 1.15, .6, .05, 3], [1, 1.7, .85, .1, 3], [5, 1.5, .7, .1, 3], [6.6, 1.1, .5, .1, 3]], 44), ...both(wing([[.2, -4], [3, -2.6, 5.4, -4.2], [9, -7, 9.6, -12], [11.6, -5, 9.4, 1.2], [7, 5.4, 3.6, 5], [.2, 5.6]], .34, { x: .8, y: 0, dihedral: -.04, span: 9.5 })), ...both(loft([[-3, .2, .2, 0, 3], [-1.4, .5, .42, 0, 4], [2.4, .6, .5, 0, 3], [4.4, .5, .46, 0, 2]], 26).translate(4.6, -.15, 0)), ...both(place(wing([[0, 0], [2.2, 2.6], [3.4, 4.8], [2, 4], [0, 3.6]], .12, { span: 3.6 }), 1.2, .5, 1.8, 0, 0, 1.15))] },
];
export function createShip(tex, kind = 0, name = '', paint = null) {
  const X = SPEC[kind] && { ...SPEC[kind], ...paint };
  const g = new THREE.Group();
  const hull = X ? X.hull() : [
    loft([[-8.6, .04, .03, -.12, 2], [-7.4, .30, .17, -.09, 2.2], [-5, .72, .42, 0, 2.5], [-2.4, 1.05, .74, .1, 2.8], [.6, 1.32, .86, .14, 3], [3.4, 1.25, .78, .14, 3], [5.4, .92, .55, .12, 3]], 44),
    loft([[.4, .1, .05, .95, 2], [1.4, .42, .34, .98, 2.2], [3.4, .36, .34, .96, 2.4], [5.6, .10, .12, .82, 2]], 24),
    ...both(loft([[-1.8, .34, .38, 0, 3.4], [-1.2, .56, .56, 0, 3.4], [1.5, .70, .66, 0, 3], [4.4, .66, .64, 0, 2.4], [6.1, .55, .55, 0, 2]], 32).translate(1.95, -.05, 0)),
    ...both(wing([[.4, -1.6], [2.8, -1.1, 4.6, -.6], [7.2, .2, 7.7, -5.6], [9.0, .4, 5.9, 2.7], [4.0, 3.6, 2.2, 4.4], [.4, 4.6]], .24, { x: 1.3, y: -.12, dihedral: -.07, span: 7.6 })),
    ...both(place(wing([[0, 0], [1.9, 1.7], [2.05, 2.7], [0, 2.5]], .10, { span: 2.4 }), 1.95, .42, 3.4, 0, 0, 1.08)),
    ...both(wing([[0, 0], [1.6, 1.0], [1.65, 1.45], [0, 1.6]], .07, { x: .55, y: .02, z: -5.4, dihedral: -.12, span: 2 })),
  ];
  const nozzles = X && X.eng.flatMap(([x, y, z, r]) => [place(tube(r * 1.22, r, 1, 28), x, y, z - .45), place(new THREE.TorusGeometry(r * 1.12, r * .14, 10, 32), x, y, z + .05)]);
  const dark = X ? [...nozzles, ...X.muzzles.flatMap(([x, y, z]) => [place(tube(.09, .14, 4.4, 12), x, y, z + 2), place(new THREE.BoxGeometry(.3, .4, 2), x, y + .1, z + 4)]), ...(X.dark ? X.dark() : [])] : [
    ...both(place(tube(.60, .50, 1.0, 28), 1.95, -.05, 6.4)), ...both(place(new THREE.TorusGeometry(.56, .07, 10, 32), 1.95, -.05, 6.9)),
    ...both(place(new THREE.BoxGeometry(.78, .74, .1), 1.95, 0, -1.83)),
    ...both(place(tube(.13, .17, 2.6, 14), 4.5, -.62, -1.6)), ...both(place(tube(.075, .075, 2.2, 12), 4.5, -.62, -3.6)), ...both(place(tube(.11, .11, .4, 12), 4.5, -.62, -4.6)),
    ...both(place(new THREE.BoxGeometry(.16, .4, 1.5), 4.5, -.42, -.9)),
    ...both(place(new THREE.BoxGeometry(.5, .28, 2.4), 3.1, -.5, 1.2)),
    place(tube(.22, .28, .5, 16), 0, .12, 5.6),
  ];
  const white = X ? hullMaterial(tex, { base: X.base, second: X.second, accent: X.accent, metal: X.metal, rough: .04, stripe: p => smoothstep(X.edge, X.edge + .04, p.x.abs()).max(smoothstep(.07, .05, p.x.abs().sub(.4).abs()).mul(smoothstep(.2, .3, p.y))) }) : hullMaterial(tex, {
    base: paint?.base || [.80, .81, .82], second: paint?.second || [.032, .035, .04], accent: paint?.accent || [.02, .20, .62], metal: .22,
    dark: (p, a) => smoothstep(.36, .30, a.b).max(smoothstep(-.10, -.16, p.y).mul(smoothstep(2.6, 2.5, p.x.abs()))).max(smoothstep(6.55, 6.6, p.x.abs())).max(smoothstep(-6.5, -6.55, p.z).mul(smoothstep(2, 1.9, p.x.abs()))),
    stripe: p => smoothstep(6.25, 6.28, p.x.abs()).mul(smoothstep(6.48, 6.45, p.x.abs())).max(smoothstep(.07, .05, p.x.abs().sub(.26).abs()).mul(smoothstep(.3, .4, p.y)).mul(smoothstep(-2.3, -2.2, p.z.negate().sub(1.2)))),
  });
  const metal = hullMaterial(tex, { base: [.10, .10, .11], second: [.03, .03, .03], accent: [0, 0, 0], metal: .9, rough: .02, scale: .5 });
  const add = (geo, mat, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = shadow; g.add(m); return m; };
  add(merge(hull), white); add(merge(dark), metal);

  const glass = new THREE.MeshPhysicalNodeMaterial({ color: 0x0a0705, roughness: .06, metalness: .55, clearcoat: 1, clearcoatRoughness: .03 });
  glass.emissiveNode = vec3(.9, .42, .12).mul(normalView.dot(positionViewDirection).clamp(0, 1).pow(4)).mul(.05);
  const gl = loft([[-4.6, .05, .04, .42, 2], [-3.7, .40, .30, .52, 2], [-2.3, .60, .50, .68, 2.1], [-.7, .55, .46, .80, 2.1], [.9, .16, .16, .88, 2]], 32); if (X) gl.translate(...X.glass); add(gl, glass);
  const frame = [-3.1, -1.5].map((z, i) => place(new THREE.TorusGeometry([.56, .66][i], .035, 8, 32, Math.PI), 0, [.57, .72][i] - .06, z)); if (!X) add(merge(frame), metal);

  // Hull lettering
  const c = document.createElement('canvas'); c.width = 512; c.height = 96; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.font = '62px Michroma, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; { const label = name || SHIPS[kind].id; const w = x.measureText(label).width; if (w > 490) x.font = `${62 * 490 / w}px Michroma, 'Malgun Gothic', sans-serif`; x.fillText(label, 256, 50); }
  const ct = new THREE.CanvasTexture(c); ct.anisotropy = 8;
  const dm = new THREE.MeshStandardNodeMaterial({ transparent: true, roughness: .6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
  dm.colorNode = X && kind !== 2 ? vec3(.75, .72, .65) : vec3(.03, .035, .045); dm.opacityNode = texture(ct).r.mul(.9);
  for (const s of [-1, 1]) { const d = new THREE.Mesh(new THREE.PlaneGeometry(2.5, .47), dm); d.rotation.set(-Math.PI / 2, 0, 0); d.rotation.y = -s * .07; X ? d.position.set(s * X.label[0], X.label[1] + .12, X.label[2]) : d.position.set(s * 4.5, .02, 1.5); g.add(d); }

  const throttle = uniform(0), pc = X ? X.plume : [.10, .42, 1.5], pm = plumeMaterial(pc, throttle), engs = X ? X.eng : [[-1.95, -.05, 6.8, .5], [1.95, -.05, 6.8, .5]], plumes = [];
  const gm = new THREE.MeshBasicNodeMaterial(); gm.colorNode = mix(vec3(...pc).add(1.2), vec3(...pc), uv().sub(.5).length().mul(2)).mul(throttle.mul(3).add(.5));
  for (const [x, y, z, r] of engs) { const p = new THREE.Mesh(plumeGeo(r, 1), pm); p.position.set(x, y, z); g.add(p); plumes.push(p); const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 24), gm); disc.position.set(x, y, z - .08); g.add(disc); }
  const navs = [[-1, 0x20ff60], [1, 0xff2010]].map(([s, col]) => { const m = new THREE.Mesh(new THREE.SphereGeometry(.07, 8, 6), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(col).multiplyScalar(8) })); m.position.set(s * 8.8, -.72, -5.0); if (!X) g.add(m); return m; });

  // MIRROR field
  const power = uniform(0), hit = uniform(0), sm = new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const fr = float(1).sub(normalView.dot(positionViewDirection).abs()).pow(3), pg = positionGeometry;
  const grid = smoothstep(.95, 1, sin(pg.x.mul(5)).abs().max(sin(pg.x.mul(2.5).add(pg.y.mul(4.33))).abs()).max(sin(pg.x.mul(2.5).sub(pg.y.mul(4.33))).abs()));
  sm.colorNode = vec3(.25, .65, 1.6).mul(fr.mul(.75).add(grid.mul(.05)).add(noise(pg.mul(.8).add(time)).max(0).mul(.05))).mul(power.add(hit.mul(.7))); sm.opacityNode = float(1);
  g.traverse(o => { if (o.material?.transparent) o.material.fog = false; }); sm.fog = false; const bubble = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 12).scale(kind === 3 ? 12.5 : 10, 4.6, kind ? 12 : 10.5), sm); g.add(bubble);

  return { group: g, bubble, kind, muzzles: X ? X.muzzles.map(m => V(...m)) : [V(-4.5, -.62, -5), V(4.5, -.62, -5)], pods: [V(-3.1, -.8, 0), V(3.1, -.8, 0)], engines: [V(-1.95, -.05, 7.2), V(1.95, -.05, 7.2)],
    set(th, mirrorOn, hitFlash, t) { throttle.value = th; for (const p of plumes) p.scale.set(1 + th * .1, 1 + th * .1, .8 + th * 5.2); power.value = mirrorOn; hit.value = hitFlash; bubble.visible = mirrorOn + hitFlash > .01; for (const n of navs) n.visible = (t % 1.4) < .12; } };
}

export function createEnemyTypes(tex) {
  const red = (p, a) => vec3(2.6, .10, .03).mul(smoothstep(.10, .06, a.b.sub(.26).abs())).mul(smoothstep(.5, .42, a.r));
  const mk = (accent, scale) => hullMaterial(tex, { base: [.13, .125, .125], second: [.02, .02, .022], accent, metal: .7, scale, rough: .1, stripe: p => smoothstep(.0, .05, p.x.abs().sub(2.2)).mul(smoothstep(.6, .5, p.x.abs().sub(2.2))), lights: red });
  const raider = merge([
    loft([[-6.2, .06, .05, -.1, 2], [-4, .42, .3, 0, 3], [-1, .95, .62, .1, 4], [2.4, .9, .7, .1, 4], [4, .6, .5, .1, 3]], 28),
    ...both(wing([[.2, -1], [2.2, -2.6], [5.6, -5.6], [5.9, -5.2], [4.3, -.4], [4.9, 2.6], [2.2, 2.2], [.2, 3]], .17, { x: .6, y: .15, dihedral: .26, span: 5.4 })),
    ...both(wing([[.2, 0], [3.2, 1.8], [3.6, 4.2], [1.6, 2.8], [.2, 2.6]], .13, { x: .5, y: -.1, dihedral: -.5, span: 3.6 })),
    ...both(place(tube(.09, .12, 2.6, 10), 2.4, .3, -3)), ...both(place(tube(.42, .36, 1.4, 16), .75, .1, 4)),
  ]);
  const brute = merge([
    loft([[-11, .9, .5, -.4, 5], [-8, 2.1, 1.3, -.2, 5], [-2, 2.7, 2.1, 0, 5], [5, 3, 2.3, .2, 5], [9.5, 2.2, 1.7, .2, 4]], 32),
    ...both(loft([[-7, .5, .5, 0, 4], [-5.4, 1.25, 1.35, 0, 5], [3, 1.45, 1.6, 0, 5], [8.5, 1.1, 1.2, 0, 3]], 24).translate(4.6, -.3, 0)),
    ...both(wing([[0, -3], [4, -1.5], [4.6, 2.6], [0, 4]], .35, { x: 5.4, y: .2, dihedral: -.3, span: 5 })),
    place(new THREE.BoxGeometry(1.8, 1.5, 3.4), 0, 2.7, 4.2), place(new THREE.BoxGeometry(2.8, .6, 1.4), 0, 3.6, 4.4),
    ...both(place(tube(.26, .32, 5, 14), 4.6, -1.5, -7.5)), ...both(place(tube(1, .85, 1.6, 20), 4.6, -.3, 9)), place(tube(1.2, 1, 1.4, 20), 0, .2, 10),
    ...[-6, -3, 0].flatMap(z => both(place(new THREE.BoxGeometry(.5, .35, 1.8), 1.5, 2.05, z))),
  ]);
  const th = uniform(1), pm = plumeMaterial([1.7, .28, .05], th);
  const pl = (list) => { const gs = list.map(([x, y, z, r, l]) => plumeGeo(r, l).translate(x, y, z)); return mergeGeometries(gs); };
  return {
    raider: { name: 'RAIDER', geo: raider, mat: mk([.42, .035, .02], .22), plume: pl([[-.75, .1, 4.6, .38, 5], [.75, .1, 4.6, .38, 5]]), pm, r: 6, hull: 60, shield: 48, speed: 98, turn: 1.55, dmg: 7, burst: 5, rate: .13, muzzles: [V(-2.4, .3, -4.4), V(2.4, .3, -4.4)], bounty: 60 },
    brute: { name: 'BRUTE', geo: brute, mat: mk([.45, .16, .015], .13), plume: pl([[-4.6, -.3, 9.6, .9, 9], [4.6, -.3, 9.6, .9, 9], [0, .2, 10.6, 1, 10]]), pm, r: 11.5, hull: 230, shield: 170, speed: 58, turn: .6, dmg: 13, burst: 8, rate: .2, muzzles: [V(-4.6, -1.5, -10), V(4.6, -1.5, -10)], bounty: 220 },
  };
}
