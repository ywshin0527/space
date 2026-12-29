import * as THREE from 'three/webgpu';
import { rng } from './util.js';
const C = h => new THREE.Color(h), pickr = (r, a) => a[Math.floor(r() * a.length)];

// ---- Endless names
const A = ['Xan', 'Nyx', 'Vor', 'Kael', 'Thal', 'Zeph', 'Ori', 'Cael', 'Drax', 'Lyr', 'Ser', 'Umbr', 'Hel', 'Cor', 'Aet', 'Myr', 'Sol', 'Pyr', 'Ish', 'Quor'], B = ['thera', 'or', 'aris', 'ion', 'eth', 'ax', 'enna', 'ium', 'os', 'andra', 'yx', 'una', 'ara', 'eon'];
const SUF = r => pickr(r, [() => '-' + (2 + Math.floor(r() * 97)), () => ' PRIME', () => '-X', () => ' ' + pickr(r, ['II', 'IV', 'VII', 'IX']), () => ''])();
export const planetName = r => (pickr(r, A) + pickr(r, B)).toUpperCase() + SUF(r);
const RA = ['CRIMSON', 'SILENT', 'HOLLOW', 'GLASS', 'IRON', 'PALE', 'BURNING', 'SUNKEN', 'GOLDEN', 'BROKEN'], RB = ['REACH', 'EXPANSE', 'VEIL', 'DRIFT', 'ABYSS', 'CROWN', 'FRONTIER', 'TIDE', 'SPIRE', 'GARDEN'];
const STN = ['ORION', 'VEGA', 'ALTAIR', 'RIGEL', 'DENEB', 'POLARIS', 'SIRIUS', 'CAPELLA', 'ANTARES', 'MIRA'];
const BA = ['ARG', 'MOL', 'KHAR', 'BEL', 'TYR', 'GOR', 'NEM', 'OZ'], BB = ['OTH', 'ARIUS', 'EMON', 'YRION', 'ANTIS', 'ULUS'];

// ---- Worlds you can land on
// lo/hi ground, glow accent, sky zenith/horizon, prop, weather, g gravity, liquid, rule
const W = (name, o) => ({ name, amp: 1, rough: .9, metal: 0, g: 11, fog: .0032, sun: 4, prop: 'rock', weather: 'none', liquid: null, rule: '', ...o });
export const WORLDS = {
  kronos: W('KRONOS-4', { lo: 0x5a2410, hi: 0xc98a52, glow: 0x53b8ff, sky0: 0x7a4a30, sky1: 0xe0a874, prop: 'ruin', weather: 'sand', fog: .0042, boss: 'EXCAVATOR PRIME' }),
  glacius: W('GLACIUS', { lo: 0x5d7f99, hi: 0xe6f1f8, glow: 0x7fe3ff, sky0: 0x24506e, sky1: 0xb4d4e6, prop: 'crystal', weather: 'snow', rough: .45, liquid: { y: -5, c: 0x9fcfe4, e: 0, r: .06 }, boss: 'THE FROZEN MAW' }),
  vulcan: W('VULCAN PRIME', { lo: 0x231917, hi: 0x6b4a3c, glow: 0xff5a14, sky0: 0x2a1210, sky1: 0x9c4d2c, prop: 'spike', weather: 'ember', fog: .005, sun: 2.4, amp: 1.3, liquid: { y: -4, c: 0xff4a0a, e: 5, r: .6, dmg: 22 }, boss: 'WARLORD REDLINE' }),
  null: W('NULL-X', { lo: 0x2b2740, hi: 0x7d76a3, glow: 0xc07bff, sky0: 0x07060d, sky1: 0x3a2b5c, prop: 'float', weather: 'spore', g: 4.2, sun: 3, amp: 1.4, rule: 'gravity', boss: 'GRAVITON' }),
  axiom: W('AXIOM', { lo: 0x3d4a45, hi: 0xb8b79a, glow: 0xffd36b, sky0: 0x1c5560, sky1: 0xd9cf9c, prop: 'ruin', weather: 'spore', liquid: { y: -6, c: 0x174a4a, e: 0, r: .05 }, boss: 'THE LAST ARCHIVIST' }),
  terminus: W('TERMINUS', { lo: 0x222a38, hi: 0xa9bad0, glow: 0x66ffe0, sky0: 0x02040a, sky1: 0x1b5a66, prop: 'crystal', weather: 'spore', g: 7, amp: 1.5, sun: 3.4, boss: 'GATEKEEPER X' }),
  vitreon: W('VITREON', { lo: 0x1c4a44, hi: 0x8fe0c8, glow: 0x7dffd8, sky0: 0x145066, sky1: 0xbfeedd, prop: 'crystal', rough: .10, metal: .35, rule: 'glass', note: '유리 지형: 광선이 바닥에 튕깁니다' }),
  magnara: W('MAGNARA', { lo: 0x4a4232, hi: 0x9aa36a, glow: 0xffc45a, sky0: 0x3a7fb5, sky1: 0xd8e6d6, prop: 'float', g: 5.5, amp: 1.3, note: '중력이 약합니다. 제트팩으로 멀리 뛰어 보세요' }),
  lumina: W('LUMINA-6', { lo: 0x18323a, hi: 0x3d6f60, glow: 0x3dffb0, sky0: 0x040812, sky1: 0x1b3f56, prop: 'plant', weather: 'spore', sun: 1.5, fog: .005, note: '밤의 숲이 빛을 냅니다' }),
  ferrox: W('FERROX', { lo: 0x2b2a2e, hi: 0x8d8780, glow: 0xff9a4a, sky0: 0x4a4f5c, sky1: 0xb9a48f, prop: 'spike', metal: .7, rough: .35, liquid: { y: -3.5, c: 0xa7a9b0, e: 0, r: .03, m: 1 }, note: '액체 금속의 바다가 출렁입니다' }),
  halcyon: W('HALCYON RING', { lo: 0x4c3a33, hi: 0xc7a68c, glow: 0x7cc6ff, sky0: 0x05070d, sky1: 0x3b3440, prop: 'float', g: 3.6, amp: 1.7, fog: .0014, note: '부서진 행성의 조각 위입니다' }),
  tempest: W('TEMPEST-0', { lo: 0x1d2329, hi: 0x56626b, glow: 0x9fd0ff, sky0: 0x12171f, sky1: 0x4d5c6b, prop: 'spike', weather: 'rain', sun: 1.5, fog: .006, rule: 'storm', note: '번개가 적과 당신을 가리지 않고 떨어집니다' }),
  ossuary: W('OSSUARY', { lo: 0x5b4c3c, hi: 0xd9cdb4, glow: 0xff7a5a, sky0: 0x6b6a58, sky1: 0xe3d6b2, prop: 'bone', weather: 'sand', note: '거대 생물의 뼈가 산맥을 이룹니다' }),
  echo: W('ECHO-13', { lo: 0x2b2440, hi: 0x8a7bb8, glow: 0xff8ad8, sky0: 0x1c1436, sky1: 0xc08ab0, prop: 'crystal', weather: 'spore', rule: 'echo', note: '시간의 메아리: 과거의 내가 함께 싸웁니다' }),
};
const SIDE = ['vitreon', 'magnara', 'lumina', 'ferrox', 'halcyon', 'tempest', 'ossuary', 'echo'];
export function randomWorld(seed) {
  const r = rng(seed * 7919 + 3), h = r(), h2 = (h + .08 + r() * .5) % 1, hs = (h + .3 + r() * .4) % 1, c = (a, s, l) => new THREE.Color().setHSL(a, s, l).getHex(), night = r() < .3, liq = r() < .45, lava = liq && r() < .3;
  return W(planetName(r), { lo: c(h, .2 + r() * .4, .10 + r() * .12), hi: c(h2, .15 + r() * .4, .42 + r() * .3), glow: c((h + .5) % 1, 1, .62), sky0: c(hs, .5, night ? .04 : .28), sky1: c((hs + .06) % 1, .45, night ? .2 : .68), sun: night ? 1.1 : 2.8 + r() * 1.6, prop: pickr(r, ['crystal', 'plant', 'bone', 'float', 'spike', 'ruin']), weather: pickr(r, ['none', 'sand', 'snow', 'rain', 'spore', 'ember']), g: 4 + r() * 9, amp: .7 + r() * 1, rough: .15 + r() * .8, metal: r() < .2 ? .6 : 0, fog: .002 + r() * .004,
    liquid: liq ? { y: -5 + r() * 2, c: lava ? 0xff4a0a : c(r(), .6, .25), e: lava ? 5 : 0, r: .05, dmg: lava ? 22 : 0 } : null, rule: pickr(r, ['', '', '', 'glass', 'storm', 'echo']), note: '처음 보는 환경입니다', boss: `${pickr(r, BA)}${pickr(r, BB)}` });
}
export const sideWorld = n => n < SIDE.length ? WORLDS[SIDE[n]] : randomWorld(5000 + n);

// ---- Regions of space
const R = (name, w, o) => ({ name, world: w, seed: 0, milky: 0xa8794f, teal: 0x0d3a45, rust: 0x662108, rock: 0xffffff, ring: true, hole: false, rule: '', note: '', ...o });
const FIXED = [
  R('THE SHATTER BELT', WORLDS.kronos, {}),
  R('CRYON NEBULA', WORLDS.glacius, { seed: 11, milky: 0x6f94b5, teal: 0x1f7fa8, rust: 0x2a4f8c, rock: 0xbfe0ff, rule: 'ice', note: '엔진이 얼어붙어 부스터가 느리게 충전됩니다' }),
  R('REDLINE SECTOR', WORLDS.vulcan, { seed: 23, milky: 0xa35a3a, teal: 0x5a1410, rust: 0xb3240c, rock: 0xffc4a8, ring: false, rule: 'pirate', note: '해적의 본거지입니다. 적이 더 많이 나옵니다' }),
  R('EVENT ZERO', WORLDS.null, { seed: 37, milky: 0x6a5a8f, teal: 0x24206b, rust: 0x7a2c14, rock: 0xcfc4ff, hole: true, rule: 'gravity', note: '블랙홀이 우주선을 끌어당깁니다' }),
  R('THE ARCHIVE', WORLDS.axiom, { seed: 51, milky: 0xa39a63, teal: 0x0f5a4c, rust: 0x5c4a10, rock: 0xfff0c4, rule: 'silence', note: '고대의 침묵이 실드 회복을 늦춥니다' }),
  R('SECTOR X', WORLDS.terminus, { seed: 77, milky: 0x5fa39c, teal: 0x0c8a80, rust: 0x103a66, rock: 0xc4fff4, ring: true, note: '아무도 도달하지 못했던 구역입니다' }),
];
const cache = {};
export function region(i) {
  if (cache[i]) return cache[i]; let g = FIXED[i];
  if (!g) { const r = rng(i * 104729 + 17), c = (s, l) => new THREE.Color().setHSL(r(), s, l).getHex(), rule = pickr(r, ['', 'ice', 'pirate', 'gravity', 'silence']); g = R(`${pickr(r, RA)} ${pickr(r, RB)}`, randomWorld(i), { seed: i * 9.7, milky: c(.4, .5), teal: c(.8, .25), rust: c(.8, .25), rock: c(.35, .82), ring: r() < .6, hole: r() < .15, rule, note: { '': '미지의 구역입니다', ice: '엔진이 얼어붙어 부스터가 느리게 충전됩니다', pirate: '해적이 더 많이 나옵니다', gravity: '강한 중력이 우주선을 끌어당깁니다', silence: '실드 회복이 느려집니다' }[rule] }); }
  return cache[i] = { ...g, index: i, station: STN[i % STN.length] + (i >= STN.length ? `-${Math.floor(i / STN.length) + 1}` : '') };
}
