import * as THREE from 'three/webgpu';
import { vec3, float, mix, smoothstep, uv, texture, time, sin, uniform, positionWorld, positionLocal, normalView, positionViewDirection, mx_noise_float as noise, normalGeometry } from 'three/tsl';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { V, bump, rng, damp, clamp, rand } from './util.js';
import { loft, merge, place, both, tube, hullMaterial } from './ship.js';
import { triplanar, rockTexture } from './textures.js';
import { createAstronaut, createSuitMaterials } from './character.js';
import { SUN } from './sky.js';

export const LOGS = [
  ['탐사 기록 01', '우리는 원정대 아홉 명이었다. ORION을 떠나 SECTOR X로 향한다. 다들 들떠 있다.'],
  ['탐사 기록 02', 'KRONOS-4 상공에서 이상한 신호를 잡았다. 자연 현상이 아니다. 같은 문장이 반복된다.'],
  ['탐사 기록 03', '행성마다 거대한 문이 묻혀 있다. 누가, 왜 만들었는지는 아무도 모른다.'],
  ['탐사 기록 04', '해적들도 신호를 쫓고 있다. 그들에게 좌표를 빼앗기면 안 된다. 조각내어 숨겼다.'],
  ['탐사 기록 05', '이 기록을 찾은 사람에게. 문은 안에서도 열린다. 우리는 아직 살아 있다.'],
];

function sign(text, sub, w, color = '#dfe9f2', bg = null) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const x = c.getContext('2d'); if (bg) { x.fillStyle = bg; x.fillRect(0, 0, 1024, 256); }
  x.fillStyle = color; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '88px Michroma, sans-serif'; const k = Math.min(1, 940 / x.measureText(text).width); x.font = `${88 * k}px Michroma, sans-serif`; x.fillText(text, 512, sub ? 98 : 128);
  if (sub) { x.font = '600 50px "Noto Sans KR","Malgun Gothic","Apple SD Gothic Neo",sans-serif'; x.globalAlpha = .75; x.fillText(sub, 512, 196); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }); m.colorNode = texture(t).rgb.mul(1.5); m.opacityNode = texture(t).a;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), m);
}

export function createStation(renderer, sky, panel) {
  const scene = new THREE.Scene(), solids = [], G = { light: [], dark: [], floor: [], glow: [], warm: [], glass: [] }, r = rng(5);
  scene.background = sky.background;
  const box = (k, x0, y0, z0, x1, y1, z1, solid = true) => { const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); G[k].push(g); if (solid) solids.push([x0, y0, z0, x1, y1, z1]); };
  // A wall with rectangular openings. axis 'x' runs along x at z = at. Holes: [from, to, bottom, top, glazed]
  const T = .35, wall = (axis, at, a, b, h, holes = [], y = 0) => {
    const put = (k, u0, v0, u1, v1, t = T, s = true) => { if (u1 - u0 < .01 || v1 - v0 < .01) return; axis === 'x' ? box(k, u0, v0, at - t, u1, v1, at + t, s) : box(k, at - t, v0, u0, at + t, v1, u1, s); };
    let u = a; for (const [p, q, b0, t0, glass] of holes) { put('light', u, y, p, h); put('light', p, y, q, b0); put('light', p, t0, q, h); for (const [e0, e1, f0, f1] of [[p - .18, p + .06, b0 - .1, t0 + .18], [q - .06, q + .18, b0 - .1, t0 + .18], [p, q, t0 - .04, t0 + .18]]) put('dark', e0, f0, e1, f1, T + .1, false); if (glass) { put('glass', p, b0, q, t0, .03); put('dark', p, b0 - .14, q, b0 + .03, T + .12, false); for (let m = p + 3; m < q - 1; m += 3) put('dark', m - .06, b0, m + .06, t0, .12, false); } u = q; } put('light', u, y, b, h);
  };
  const strip = (x0, y0, z0, x1, y1, z1, k = 'glow') => box(k, x0, y0, z0, x1, y1, z1, false);

  // Arrival corridor
  box('floor', -4, -.5, 20, 4, 0, 50); box('light', -4, 5, 20, 4, 5.5, 50); wall('x', 50, -4, 4, 5);
  for (const s of [-1, 1]) wall('z', s * 4, 20, 50, 5, [[24, 32, 1, 4.2, true], [36, 46, 1, 4.2, true]]);
  for (let z = 22; z < 50; z += 4) { box('dark', -4, 4.55, z - .2, 4, 5, z + .2, false); strip(-1.6, 4.92, z + 1.2, 1.6, 4.98, z + 2.6); for (const s of [-1, 1]) if ((z - 22) % 12 === 0) box('dark', Math.min(s * 3.3, s * 3.7), 0, z - .35, Math.max(s * 3.3, s * 3.7), 5, z + .35); }
  for (const s of [-1, 1]) strip(s * 3.55 - .04, .02, 20.5, s * 3.55 + .04, .07, 49.5);

  // Atrium
  box('floor', -20, -.5, -20, 20, 0, 20); wall('x', 20, -20, 20, 13, [[-3.4, 3.4, 0, 4.4]]); wall('x', -20, -20, 20, 13, [[-7, 7, 0, 6.5]]);
  wall('z', -20, -20, 20, 13, [[-3.6, 3.6, 0, 4]]); wall('z', 20, -20, 20, 13, [[-3.6, 3.6, 0, 4]]);
  for (const [a, b, c, d] of [[-20, -20, 20, -10], [-20, 10, 20, 20], [-20, -10, -10, 10], [10, -10, 20, 10]]) box('light', a, 13, b, c, 13.5, d);
  box('glass', -10, 13.1, -10, 10, 13.16, 10, false); for (const p of [-10, -5, 0, 5, 10]) { box('dark', p - .15, 12.9, -10, p + .15, 13.4, 10, false); box('dark', -10, 12.9, p - .15, 10, 13.4, p + .15, false); }
  for (const s of [-1, 1]) { // balconies, reached with the jetpack
    const x0 = Math.min(s * 14.5, s * 20), x1 = Math.max(s * 14.5, s * 20), e = s * 14.5; box('floor', x0, 4.5, -19.6, x1, 4.9, 19.6); strip(e - .06, 4.55, -19.5, e + .06, 4.62, 19.5);
    for (let z = -19; z <= 19; z += 3.8) box('dark', e - .05, 4.9, z - .05, e + .05, 5.9, z + .05, false); box('dark', e - .06, 5.86, -19.5, e + .06, 5.95, 19.5, false); box('glass', e - .02, 5, -19.4, e + .02, 5.8, 19.4, false);
    for (const z of [-15, -7.5, 7.5, 15]) { box('dark', e - .4, 0, z - .4, e + .4, 13, z + .4); strip(e - s * .42 - .03, .4, z - .08, e - s * .42 + .03, 12.2, z + .08); }
    strip(x0 + 1, 4.44, -18, x1 - 1, 4.5, -10); strip(x0 + 1, 4.44, 10, x1 - 1, 4.5, 18);
  }
  for (const z of [-19.6, 19.6]) for (const x of [-11, 11]) { box('dark', x - .5, 0, z - .3, x + .5, 13, z + .3); strip(x - .1, .4, z - Math.sign(z) * .34 - .02, x + .1, 12.4, z - Math.sign(z) * .34 + .02); }
  for (const s of [-1, 1]) { strip(s * 3 - .05, .005, -20, s * 3 + .05, .03, -5.4, 'warm'); strip(s * 3 - .05, .005, 5.4, s * 3 + .05, .03, 20, 'glow'); }
  // Planters-turned-benches
  for (const [x, z] of [[-9, 13], [9, 13], [-9, -13], [9, -13]]) { box('dark', x - 2, 0, z - .7, x + 2, .45, z + .7); box('light', x - 2.1, .45, z - .8, x + 2.1, .56, z + .8, false); strip(x - 1.9, .06, z - .72, x + 1.9, .1, z + .72); }

  // Trade (east) and armory (west)
  for (const s of [-1, 1]) {
    const a = Math.min(s * 20, s * 38), b = Math.max(s * 20, s * 38); box('floor', a, -.5, -9, b, 0, 9); box('light', a, 6, -9, b, 6.5, 9); wall('x', -9, a, b, 6); wall('x', 9, a, b, 6); wall('z', s * 38, -9, 9, 6, [[-7.5, 7.5, .9, 4.8, true]]);
    for (const z of [-5, 0, 5]) strip(a + 3, 5.93, z - .2, b - 3, 5.98, z + .2); for (const x of [24, 29, 34]) for (const z of [-8.5, 8.5]) box('dark', s * x - .3, 0, z - .25, s * x + .3, 6, z + .25);
  }
  for (let i = 0; i < 5; i++) { const z = -5.6 + i * 2.8; box('dark', -30.6, 0, z - .1, -30.2, 2.6, z + .1); } // weapon racks
  for (const y of [.9, 1.6, 2.3]) box('dark', -30.5, y, -5.8, -30.3, y + .07, 5.8, false);
  for (let i = 0; i < 4; i++) for (const y of [1.15, 1.85]) { const z = -4.2 + i * 2.8; G.light.push(place(tube(.07, .07, 1.3, 12), -30.25, y, z), new THREE.BoxGeometry(.13, .24, .75).translate(-30.25, y - .1, z + .25)); G.dark.push(place(tube(.035, .035, .8, 10), -30.25, y, z - .9)); strip(-30.17, y + .03, z - .3, -30.15, y + .06, z + .4, i % 2 ? 'warm' : 'glow'); }

  // Hangar
  box('floor', -26, -.5, -84, 26, 0, -20); box('light', -26, 20, -84, 26, 20.6, -20); for (const s of [-1, 1]) wall('z', s * 26, -84, -20, 20, [[-74, -62, 6, 13, true], [-46, -34, 6, 13, true]]);
  wall('x', -20.72, -26, 26, 20, [[-7, 7, 0, 6.5]]); wall('x', -84, -26, 26, 20, [[-19, 19, 0, 14.5]]);
  for (let z = -80; z <= -26; z += 9) { box('dark', -26, 18.8, z - .4, 26, 20, z + .4, false); for (const s of [-1, 1]) { box('dark', Math.min(s * 25, s * 26), 0, z - .6, Math.max(s * 25, s * 26), 20, z + .6); strip(s * 25 - s * .04 - .02, 1, z - .1, s * 25 - s * .04 + .02, 17, z + .1); strip(s * 13 - 3.5, 18.72, z - .16, s * 13 + 3.5, 18.79, z + .16); } }
  const pad = new THREE.RingGeometry(12.4, 12.8, 72); pad.rotateX(-Math.PI / 2); pad.translate(0, .02, -52); const pad2 = new THREE.RingGeometry(9.8, 9.9, 72); pad2.rotateX(-Math.PI / 2); pad2.translate(0, .02, -52);
  for (let z = -82; z < -66; z += 2.5) for (const s of [-1, 1]) strip(s * 9 - .3, .005, z, s * 9 + .3, .03, z + 1.1, 'warm');
  for (let i = 0; i < 26; i++) { const s = r() < .5 ? -1 : 1, w = .7 + r() * .8, h = .7 + r() * .8, x = s * (17 + r() * 7), z = -26 - r() * 54, k = r() < .5 ? 'light' : 'dark'; if (Math.abs(x) > 24.2 || (s < 0 && z > -42)) continue; box(k, x - w, 0, z - w, x + w, h * 1.4, z + w); if (r() < .5) box(k === 'light' ? 'dark' : 'light', x - w * .7, h * 1.4, z - w * .7, x + w * .7, h * 2.4, z + w * .7); strip(x - w * .5, h * .7, z + w, x + w * .5, h * .7 + .05, z + w + .01, 'warm'); }
  box('dark', 15, 6.4, -58, 25, 6.8, -48); for (const z of [-57.6, -48.4]) box('dark', 15, 0, z - .2, 15.4, 6.4, z + .2); strip(15, 6.5, -58.02, 25, 6.56, -58, 'warm'); // gantry

  // ---- Materials
  const surf = o => { const a = triplanar(panel, o.s, 8), b = triplanar(panel, o.s * 3.3, 8), m = new THREE.MeshStandardNodeMaterial(); m.colorNode = vec3(...o.c).mul(a.b.mul(o.v).add(1 - o.v * .5)).mul(smoothstep(.2, .55, a.r).mul(.6).add(.4)); m.roughnessNode = a.g.mul(o.rv).add(o.r).clamp(.1, 1); m.metalness = o.m; m.normalNode = bump(a.r.mul(.8).add(b.r.mul(.2)), o.b); return m; };
  const mats = { light: surf({ s: .075, c: [.46, .48, .51], v: .4, r: .22, rv: .55, m: .25, b: .02 }), dark: surf({ s: .4, c: [.055, .058, .065], v: .6, r: .2, rv: .4, m: .75, b: .01 }), floor: surf({ s: .09, c: [.115, .12, .13], v: .6, r: .06, rv: .5, m: .45, b: .008 }) };
  mats.glow = new THREE.MeshBasicNodeMaterial(); mats.glow.colorNode = vec3(2.6, 3.4, 4.2); mats.warm = new THREE.MeshBasicNodeMaterial(); mats.warm.colorNode = vec3(4.6, 2.1, .6);
  mats.glass = new THREE.MeshPhysicalNodeMaterial({ color: 0x0a1118, roughness: .04, metalness: 0, transparent: true, opacity: .13, depthWrite: false });
  G.warm.push(pad.toNonIndexed(), pad2.toNonIndexed());
  for (const k in G) { const m = new THREE.Mesh(merge(G[k]), mats[k]); m.castShadow = k === 'light' || k === 'dark' || k === 'floor'; m.receiveShadow = m.castShadow; scene.add(m); }

  const put = (m, x, y, z, ry = 0) => { m.position.set(x, y, z); m.rotation.y = ry; scene.add(m); return m; };
  let nameSign = sign('ORION STATION', '심우주 관문 정거장', 8); put(nameSign, 0, 9.6, 19.6, Math.PI); put(sign('HANGAR', '격납고', 6), 0, 8, -19.6); put(sign('ARMORY', '무기고', 4.4), -14.3, 6.75, 0, Math.PI / 2); put(sign('TRADE', '거래소', 4.4), 14.3, 6.75, 0, -Math.PI / 2); put(sign('MISSION CONTROL', '의뢰 게시판', 3.6), 0, 4.75, 0); put(sign('01', null, 14, '#ff9a3c'), -20, 10, -20.3);

  // Force field over the hangar mouth
  const fm = new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), e = uv().sub(.5).abs().mul(2), rim = e.x.max(e.y).pow(14);
  fm.colorNode = vec3(.10, .42, .9).mul(rim.mul(1.3).add(noise(vec3(uv().mul(vec3(26, 11, 0).xy), time.mul(.6))).abs().mul(.05)).add(sin(uv().y.mul(130).add(time.mul(2))).max(0).mul(.012))); fm.opacityNode = float(1); put(new THREE.Mesh(new THREE.PlaneGeometry(38, 14.5), fm), 0, 7.25, -83.9);

  // Mission table hologram
  const table = new THREE.Mesh(merge([new THREE.CylinderGeometry(2.6, 2.2, .85, 40).translate(0, .43, 0), new THREE.CylinderGeometry(3, 3.2, .16, 40).translate(0, .08, 0)]), mats.dark); table.castShadow = table.receiveShadow = true; scene.add(table); solids.push([-2.2, 0, -2.2, 2.2, .95, 2.2]);
  const hm = new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), fr = float(1).sub(normalView.dot(positionViewDirection).abs()).pow(2);
  const la = positionLocal.normalize(); hm.colorNode = vec3(.25, .85, 1.7).mul(fr.add(smoothstep(.93, 1, sin(la.y.asin().mul(22)).abs()).mul(.35)).add(smoothstep(.05, .22, noise(la.mul(2.6))).mul(.3))).mul(sin(positionWorld.y.mul(90).sub(time.mul(5))).mul(.15).add(.85)); hm.opacityNode = float(1);
  const holo = new THREE.Mesh(new THREE.SphereGeometry(1.15, 48, 32), hm); put(holo, 0, 2.55, 0); const ringH = put(new THREE.Mesh(new THREE.RingGeometry(1.5, 2.15, 64), hm), 0, 2.55, 0); ringH.rotation.set(-1.25, .2, 0);
  G.top = put(new THREE.Mesh(new THREE.RingGeometry(1.5, 2.4, 48).rotateX(-Math.PI / 2), mats.glow), 0, .87, 0);

  // Terminals
  const screens = (x, z, ry, title, sub, col) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; const b = new THREE.Mesh(merge([new THREE.BoxGeometry(1.7, .95, .55).translate(0, .475, 0), place(new THREE.BoxGeometry(1.8, .07, .75), 0, 1.03, .08, .35), new THREE.BoxGeometry(2.6, 1.5, .08).translate(0, 2.2, -.25), new THREE.BoxGeometry(.2, 1.2, .1).translate(0, 1.3, -.28)]), mats.dark); b.castShadow = b.receiveShadow = true; g.add(b);
    const s = sign(title, sub, 2.45, col, '#071019'); s.position.set(0, 2.2, -.2); g.add(s); scene.add(g); solids.push([x - 1, 0, z - 1, x + 1, 1.2, z + 1]);
  };
  screens(-26, 0, Math.PI / 2, 'ARMORY', '무기 강화', '#ffb454'); screens(31, 0, -Math.PI / 2, 'TRADE', '광물 판매', '#8fe3b0'); screens(-17, -34, Math.PI / 4, 'HANGAR', '우주선 강화', '#7cc6ff');

  // ---- Lights: sun through the windows, plus one lamp per area
  const sun = new THREE.DirectionalLight(0xffe9cf, 5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0008; sun.shadow.normalBias = .05; Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 260 }); scene.add(sun, sun.target);
  const lamp = (x, y, z, c, i, d) => { const l = new THREE.PointLight(c, i, d, 1.7); l.position.set(x, y, z); scene.add(l); };
  lamp(0, 4.2, 38, 0xcfe4ff, 34, 22); lamp(0, 9.5, 8, 0xd8e8ff, 130, 34); lamp(0, 9.5, -9, 0xffe2c0, 110, 34); lamp(-29, 4.6, 0, 0xffbe80, 55, 20); lamp(29, 4.6, 0, 0xc8ffe0, 45, 20); lamp(0, 15, -40, 0xdfeaff, 210, 52); lamp(0, 13, -68, 0xffd6a8, 170, 48);
  scene.add(new THREE.HemisphereLight(0x8fa4bd, 0x2a2622, .35));

  // ---- People, NOVA and the data logs
  const suits = createSuitMaterials(rockTexture(256)), hero = createAstronaut(suits, [.05, .30, .95]); scene.add(hero.root);
  const npcs = [
    { p: [6.6, 0, -4.4], ry: 2.2, c: [.95, .42, .04], name: '정비사 하루', say: ['FALX-1은 낡았지만 빠르기로는 최고예요. 제가 밤새 손봤거든요.', '돌아오면 꼭 격납고에 들러요. 엔진부터 강화하는 걸 추천해요.'] },
    { p: [-7.5, 0, 9.6], ry: .6, c: [.1, .75, .35], name: '항해사 리오', say: ['창밖의 저 고리 보여요? THE SHATTER BELT는 원래 위성 하나였대요.', '정거장 안에 원정대가 남긴 기록이 다섯 개 숨겨져 있다는 소문이 있어요. 제트팩으로 높은 곳도 찾아봐요.'] },
    { p: [27, 0, 4.5], ry: -2.2, c: [.85, .75, .1], name: '상인 도윤', say: ['빛나는 소행성을 부수면 광물이 나와요. 가져오면 제값을 쳐드리죠.'] },
    { p: [-24.5, 0, -5], ry: -1.2, c: [.9, .08, .05], name: '포술장 카이', say: ['레이저로 실드를 벗기고, 기관포로 선체를 때려요. 그게 기본이에요.', '적의 탄막이 몰려오면 MIRROR를 켜요. 전부 돌려줄 수 있죠.'] },
    { p: [11, 0, -38], ry: 1.2, c: [.95, .42, .04], name: '정비병 소라', say: ['안전선 밖으로 물러나 주세요. 농담이에요, 조종사님은 괜찮아요.'], walk: [[11, -38], [14, -60], [11, -38]] },
  ].map(n => { const a = createAstronaut(suits, n.c); a.root.position.set(...n.p); a.root.rotation.y = n.ry; scene.add(a.root); if (!n.walk) solids.push([n.p[0] - .3, 0, n.p[2] - .3, n.p[0] + .3, 1.8, n.p[2] + .3]); return { ...n, a, i: 0, wi: 0, wait: 0 }; });
  const nova = new THREE.Group(); { const shell = new THREE.Mesh(merge([new THREE.SphereGeometry(.17, 32, 24), new THREE.TorusGeometry(.215, .022, 10, 40).rotateX(Math.PI / 2 + .25)]), suits.make([.1, .4, 1]).plate); const eye = new THREE.Mesh(merge([new THREE.CircleGeometry(.075, 24).rotateY(Math.PI).translate(0, .01, -.166), new THREE.RingGeometry(.095, .105, 32).rotateY(Math.PI).translate(0, .01, -.155)]), mats.glow); shell.castShadow = true; nova.add(shell, eye); scene.add(nova); }
  const logM = new THREE.MeshBasicNodeMaterial(); logM.colorNode = vec3(3.6, 1.7, .35); const logs = [[-17.5, 5.7, -16], [17.5, 5.7, 14], [20, 7.7, -53], [-36.6, .9, -7.6], [3, .8, 47.8]].map(p => { const g = new THREE.Mesh(merge([new THREE.BoxGeometry(.26, .36, .03), new THREE.TorusGeometry(.34, .012, 8, 40)]), logM); g.position.set(...p); scene.add(g); return g; });
  const gear = new THREE.Mesh(merge([[0, -56.6], [-1.95, -49], [1.95, -49]].flatMap(([x, z]) => [new THREE.CylinderGeometry(.09, .11, 2, 12).translate(x, 1, z), new THREE.CylinderGeometry(.42, .5, .14, 20).translate(x, .07, z)])), mats.dark); gear.castShadow = true; scene.add(gear);
  solids.push([-2.8, 1.6, -60, 2.8, 3.4, -45], [-9, 1.9, -56, 9, 2.6, -47]);
  for (const [x, z] of [[0, -56.6], [-1.95, -49], [1.95, -49]]) solids.push([x - .4, 0, z - .4, x + .4, 2, z + .4]);

  // ---- Walking
  const R = .34, H = 1.8, S = { scene, sun, hero, nova, logs, npcs, solids, gear, pos: V(0, 0, 44), vel: V(), yaw: 0, camYaw: 0, camPitch: -.12, dist: 4.6, fuel: 1, ground: true, jet: false, near: null, PAD: V(0, 2.55, -52) };
  const hitH = (x, y, z, rad) => solids.some(b => x + rad > b[0] && x - rad < b[3] && z + rad > b[2] && z - rad < b[5] && y + .36 < b[4] && y + H > b[1]);
  const inside = (p, m) => solids.some(b => p.x + m > b[0] && p.x - m < b[3] && p.y + m > b[1] && p.y - m < b[4] && p.z + m > b[2] && p.z - m < b[5]);
  const dir = V(), t = V(), camAt = V(), tgt = V(); let dist = 4.6, np = V(0, 2, 42);
  S.points = [
    { id: 'board', p: V(0, 1.2, 0), r: 4.6, label: '의뢰 게시판 보기' }, { id: 'ship', p: V(0, 1.5, -46), r: 7.5, label: 'FALX-1 탑승' }, { id: 'hangar', p: V(-17, 1.4, -34), r: 3.4, label: '우주선 강화하기' },
    { id: 'armory', p: V(-26, 1.4, 0), r: 3.4, label: '무기 강화하기' }, { id: 'trade', p: V(31, 1.4, 0), r: 3.4, label: '광물 팔기' },
    ...npcs.map((n, i) => ({ id: 'npc', n, i, get p() { return n.a.root.position; }, r: 2.3, label: `${n.name}와 대화` })),
  ];
  S.spawn = (first) => { first ? S.pos.set(0, 0, 45.5) : S.pos.set(0, 0, -34); S.yaw = S.camYaw = first ? 0 : Math.PI; S.vel.set(0, 0, 0); S.camPitch = -.1; np.set(S.pos.x + 1, 1.9, S.pos.z - 2); dist = 4.6; };
  S.update = (dt, I, active, goal) => {
    const [lx, ly] = active ? I.takeLook() : [0, 0]; S.camYaw -= lx; S.camPitch = clamp(S.camPitch - ly, -1.1, .85); if (active && I.zoom) { S.dist = clamp(S.dist + I.zoom * .6, 2.6, 8); }
    const mx = active ? I.moveX : 0, my = active ? I.moveY : 0, mag = Math.min(1, Math.hypot(mx, my)), run = I.down('ShiftLeft') || (I.touch && mag > .92), sp = mag * (run ? 8.2 : 4.6), cs = Math.cos(S.camYaw), sn = Math.sin(S.camYaw);
    dir.set(mx * cs - my * sn, 0, -mx * sn - my * cs); if (mag > .05) { dir.normalize(); const want = Math.atan2(-dir.x, -dir.z); let d = want - S.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); S.yaw += d * (1 - Math.exp(-11 * dt)); }
    S.vel.x = damp(S.vel.x, dir.x * sp, S.ground ? 12 : 4, dt); S.vel.z = damp(S.vel.z, dir.z * sp, S.ground ? 12 : 4, dt);
    let jumped = false; if (active && I.pressed('Space') && S.ground) { S.vel.y = 4.6; S.ground = false; jumped = true; }
    S.jet = active && I.down('Space') && !S.ground && S.fuel > 0 && S.vel.y < 6; if (S.jet) { S.fuel -= dt / 1.25; S.vel.y = Math.min(6.4, S.vel.y + 24 * dt); } else if (S.ground) S.fuel = Math.min(1, S.fuel + dt * 1.6); S.vel.y -= 11 * dt;
    let x = S.pos.x + S.vel.x * dt; if (hitH(x, S.pos.y, S.pos.z, R)) { S.vel.x = 0; x = S.pos.x; } S.pos.x = x; let z = Math.max(-82.5, S.pos.z + S.vel.z * dt); if (hitH(S.pos.x, S.pos.y, z, R)) { S.vel.z = 0; z = S.pos.z; } S.pos.z = z;
    const y0 = S.pos.y; let y = y0 + S.vel.y * dt, g = false; for (const b of solids) if (S.pos.x + R * .8 > b[0] && S.pos.x - R * .8 < b[3] && S.pos.z + R * .8 > b[2] && S.pos.z - R * .8 < b[5]) { if (b[4] <= y0 + .37 && y <= b[4] && S.vel.y <= 0) { y = b[4]; g = true; } else if (S.vel.y > 0 && y + H > b[1] && y0 + H <= b[1] + .05) { y = b[1] - H; S.vel.y = 0; } }
    if (y <= 0) { y = 0; g = true; } if (g) S.vel.y = 0; S.ground = g || (S.ground && S.vel.y > -.6 && !jumped); S.pos.y = y;
    const speed = Math.hypot(S.vel.x, S.vel.z), step = hero.update(dt, speed, !S.ground, S.jet); hero.root.position.copy(S.pos); hero.root.rotation.y = S.yaw;

    S.near = null; let best = 1; if (active) for (const q of S.points) { const d = Math.hypot(q.p.x - S.pos.x, q.p.z - S.pos.z) / q.r; if (d < best && S.pos.y < 3) { best = d; S.near = q; } }
    for (const n of npcs) {
      const o = n.a.root, dx = S.pos.x - o.position.x, dz = S.pos.z - o.position.z, d = Math.hypot(dx, dz); let v = 0;
      if (d < 4) { let a = Math.atan2(-dx, -dz) - o.rotation.y; a = Math.atan2(Math.sin(a), Math.cos(a)); n.a.look = clamp(a, -1, 1); if (n.walk || d < 2.6) o.rotation.y += a * (1 - Math.exp(-3 * dt)); }
      else { n.a.look = Math.sin(performance.now() * .0004 + n.p[0]) * .4; if (n.walk) { if (n.wait > 0) n.wait -= dt; else { const w = n.walk[n.wi], ex = w[0] - o.position.x, ez = w[1] - o.position.z, l = Math.hypot(ex, ez); if (l < .3) { n.wi = (n.wi + 1) % n.walk.length; n.wait = 3; } else { v = 1.5; o.position.x += ex / l * v * dt; o.position.z += ez / l * v * dt; const a = Math.atan2(-ex, -ez) - o.rotation.y; o.rotation.y += Math.atan2(Math.sin(a), Math.cos(a)) * (1 - Math.exp(-5 * dt)); } } } }
      n.a.update(dt, v);
    }
    // NOVA hovers a few steps ahead, toward the current goal
    t.set(Math.cos(S.camYaw) * 1.3, 1.85, -Math.sin(S.camYaw) * 1.3); if (goal) { dir.copy(goal).sub(S.pos); dir.y = 0; const l = dir.length(); if (l > 3) t.addScaledVector(dir.normalize(), Math.min(2.6, l * .3)); } t.add(S.pos); t.y += Math.sin(performance.now() * .002) * .09; np.lerp(t, 1 - Math.exp(-3.2 * dt)); nova.position.copy(np); tgt.copy(goal && best > 1 ? goal : S.pos).setY(goal ? 1.6 : S.pos.y + 1.6); dir.copy(np).multiplyScalar(2).sub(tgt); nova.lookAt(dir);
    holo.rotation.y += dt * .25; const now = performance.now() * .001; logs.forEach((l, i) => { l.rotation.y = now * 1.2 + i; });
    sun.target.position.set(S.pos.x * .8, 0, S.pos.z); sun.position.copy(sun.target.position).addScaledVector(SUN, 130);
    return step;
  };
  S.camera = (cam, dt) => {
    tgt.copy(S.pos); tgt.y += 1.62; dir.set(Math.sin(S.camYaw) * Math.cos(S.camPitch), -Math.sin(S.camPitch), Math.cos(S.camYaw) * Math.cos(S.camPitch)); const sx = Math.cos(S.camYaw) * .45, sz = -Math.sin(S.camYaw) * .45; t.set(tgt.x + sx, tgt.y, tgt.z + sz); if (!inside(t, .15)) tgt.copy(t);
    let d = .4; for (; d < S.dist; d += .2) { camAt.copy(tgt).addScaledVector(dir, d); if (camAt.y < .25 || inside(camAt, .18)) { d -= .2; break; } } d = Math.max(.4, d); dist = d < dist ? d : damp(dist, d, 5, dt);
    cam.position.copy(tgt).addScaledVector(dir, dist); cam.lookAt(tgt); if (Math.abs(cam.fov - 60) > .01) { cam.fov = 60; cam.updateProjectionMatrix(); } cam.updateMatrixWorld(); hero.root.visible = dist > .9;
  };
  S.setName = n => { const o = nameSign, k = sign(`${n} STATION`, '심우주 관문 정거장', 8); k.position.copy(o.position); k.quaternion.copy(o.quaternion); o.parent.add(k); o.parent.remove(o); nameSign = k; };
  S.bake = () => { // interior reflections from the room itself
    const v = hero.root.visible; hero.root.visible = false; const p = new THREE.PMREMGenerator(renderer), o = { size: 256 }; scene.environment = p.fromScene(scene, .02, .1, 45000, { ...o, position: V(0, 5, -8) }).texture; scene.environmentIntensity = .7; hero.root.visible = v;
  };
  return S;
}

// ORION STATION from outside
export function createExterior(panel) {
  const g = new THREE.Group(), hull = [], dark = [], torus = (R, r, a = 96) => new THREE.TorusGeometry(R, r, 18, a);
  hull.push(torus(92, 6.5), loft([[-62, 8, 7, 0, 5], [-58, 30, 15, 0, 7], [-10, 31, 17, 0, 7], [14, 22, 20, 0, 4], [40, 13, 13, 0, 2.4], [74, 7, 7, 0, 2]], 40), place(tube(16, 16, 9, 40), 0, 0, 20));
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; hull.push(place(new THREE.CylinderGeometry(2.6, 3.4, 72, 16), 0, 54, 0, 0, 0, 0).rotateZ(a)); dark.push(new THREE.BoxGeometry(11, 15, 17).translate(0, 92, 0).rotateZ(a)); }
  for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2; dark.push(new THREE.BoxGeometry(1.2, 14.4, 14.4).translate(0, 92, 0).rotateZ(a)); }
  dark.push(place(new THREE.BoxGeometry(44, 20, 5), 0, 0, -62)); for (const y of [40, -40]) for (let k = 0; k < 4; k++) dark.push(new THREE.CylinderGeometry(.5, .5, 60, 8).rotateZ(Math.PI / 2).translate(0, y * .4 + k, 62)); for (const p of [0, 1, 2]) dark.push(new THREE.CylinderGeometry(.35, .6, 40 + p * 12, 8).translate(-6 + p * 6, 26, -20 + p * 14));
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) dark.push(new THREE.BoxGeometry(34, .5, 13).translate(s * 34, 0, 44 + k * 15));
  g.rotation.z = 0; const lit = (p, a) => vec3(2.6, 2.0, 1.2).mul(smoothstep(.74, .80, triplanar(panel, .11, 8).g)).mul(smoothstep(.5, .7, triplanar(panel, .035, 8).b)).mul(1.1);
  const m1 = hullMaterial(panel, { base: [.62, .63, .65], second: [.05, .052, .06], accent: [0, 0, 0], metal: .3, scale: .028, sootA: 900, sootB: 1000, lights: lit }), m2 = hullMaterial(panel, { base: [.10, .105, .12], second: [.03, .03, .035], accent: [0, 0, 0], metal: .75, scale: .05, sootA: 900, sootB: 1000 });
  for (const [list, m] of [[hull, m1], [dark, m2]]) { const k = new THREE.Mesh(merge(list), m); k.castShadow = k.receiveShadow = true; g.add(k); }
  const glow = new THREE.MeshBasicNodeMaterial(); glow.colorNode = mix(vec3(3.4, 2.3, 1.2), vec3(.7, 1.5, 3), smoothstep(.2, 1, uv().sub(.5).abs().mul(2).x.max(uv().sub(.5).abs().mul(2).y).pow(6))).mul(.8);
  const mouth = new THREE.Mesh(new THREE.PlaneGeometry(38, 14.5), glow); mouth.rotation.y = Math.PI; mouth.position.set(0, 0, -64.6); g.add(mouth);
  const beacon = new THREE.Mesh(merge(Array.from({ length: 12 }, (_, i) => { const a = i / 12 * 6.2832; return new THREE.SphereGeometry(.9, 8, 6).translate(Math.cos(a) * 100, Math.sin(a) * 100, 0); })), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(9, 1.2, .5) })); g.add(beacon);
  return { group: g, beacon };
}
