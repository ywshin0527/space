import { rng, pick, rand } from './util.js';
import { SHIPS } from './ship.js';
import { WEAPONS } from './combat.js';
import { GUNS } from './ground.js';

// ---- Weapon families: every base weapon branches in two
const w = (id, desc, o) => ({ id, desc, ...o });
const [PHOTON, VULCAN] = WEAPONS;
export const EVO_COST = 2400;
export const FAMILIES = {
  photon: [PHOTON, w('SUNLANCE', '모든 적을 꿰뚫는 굵은 광선', { ...PHOTON, id: 'SUNLANCE', desc: '모든 적을 꿰뚫는 굵은 광선', rate: .19, dmg: 30, speed: 1300, heat: .055, w: .6, len: 15, color: [7, 4.6, 1.2], pierce: true }), w('PRISM-X', '', { ...PHOTON, id: 'PRISM-X', desc: '맞으면 갈라져 주변 적을 쫓는 광선', dmg: 15, color: [4.5, 1.4, 7], split: 3 })],
  vulcan: [VULCAN, w('RAILGUN ZEUS', '', { ...VULCAN, id: 'RAILGUN ZEUS', desc: '한 발이 모든 것을 꿰뚫는 레일건', rate: .85, speed: 2400, dmg: 150, vsShield: .9, heat: .2, color: [2, 5, 7], len: 26, w: .5, spread: 0, pierce: true, snd: 'missile' }), w('HYPERSTORM', '', { ...VULCAN, id: 'HYPERSTORM', desc: '세 갈래로 퍼붓는 탄막', rate: .05, dmg: 4.6, heat: .021, n: 3, spread: .02, color: [7, 1.6, .5] })],
  arc: [w('ARC-V', '', { id: 'ARC-V', desc: '가까운 적에게 번개가 옮겨붙음', rate: .22, speed: 700, dmg: 15, vsShield: 1.4, vsHull: 1, rock: .7, heat: .05, color: [1.6, 3, 7], len: 4, w: .55, spread: .01, chain: 2, snd: 'enemyShot' }), w('CHAINBOLT', '', { id: 'CHAINBOLT', desc: '다섯 적을 잇는 연쇄 번개', rate: .2, speed: 750, dmg: 20, vsShield: 1.4, vsHull: 1, rock: .7, heat: .048, color: [2.4, 2.4, 7], len: 5, w: .65, spread: .01, chain: 5, snd: 'enemyShot' }), w('BLACKOUT', '', { id: 'BLACKOUT', desc: '적의 전원을 끊어 멈추는 EMP', rate: .5, speed: 520, dmg: 20, vsShield: 3.2, vsHull: .7, rock: .4, heat: .11, color: [1, 6, 5], len: 3, w: 1.1, spread: 0, chain: 1, stun: 1.7, snd: 'mirror' })],
  missile: [{ id: 'HUNTER-M', desc: '적을 추적하는 미사일' }, { id: 'SWARM-20', desc: '작은 미사일 여덟 발이 흩어져 추적', kind: 'swarm' }, { id: 'SINGULARITY', desc: '작은 블랙홀이 적을 끌어모아 폭발', kind: 'hole' }],
};
export const ARC_COST = 1500;
export const evolved = (save, f) => FAMILIES[f][save.evo[f] || 0];

// ---- Cores: endless prefixes and marks
export const CORES = { FROZEN: ['적을 얼려 느리게 만듭니다', [2, 5.5, 7]], VOLTAIC: ['가끔 번개가 옮겨붙습니다', [3, 3.4, 7]], VOID: ['실드를 뚫고 선체를 깎습니다', [5, 1, 7]], SOLAR: ['피해가 크게 늘어납니다', [7, 4.6, 1]] };
export const roman = n => { let s = ''; for (const [v, r] of [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]) while (n >= v) { s += r; n -= v; } return s; };
export const newCore = lv => ({ id: Math.random().toString(36).slice(2, 9), fx: pick(Object.keys(CORES)), mk: Math.max(1, Math.round(lv * .7 + rand(0, 3))) });
export const coreName = c => `${c.fx} CORE MK-${roman(c.mk)}`;
const withCore = (W, c) => c ? { ...W, id: `${c.fx} ${W.id} MK-${roman(c.mk)}`, dmg: W.dmg * (1 + c.mk * .04 + (c.fx === 'SOLAR' ? .25 : 0)), fx: c.fx, color: W.color.map((v, i) => v * .55 + CORES[c.fx][1][i] * .45) } : W;
export const loadout = save => ['photon', 'vulcan', ...(save.arc ? ['arc'] : [])].map(f => ({ ...withCore(evolved(save, f), save.core[f]), family: f }));

// ---- Abilities, fitted into the ship's slots
export const ABILITIES = {
  BLINK: { desc: '앞이나 옆으로 순간 이동합니다', cost: 0, cd: 4 }, MIRROR: { desc: '적의 탄을 되돌려 보냅니다', cost: 0, cd: 12 },
  CHRONO: { desc: '4초 동안 나를 뺀 모든 시간이 느려집니다. MIRROR와 쓰면 반사 피해 2배', cost: 1800, cd: 20 },
  GHOST: { desc: '4초 동안 사라집니다. 첫 공격은 피해 3배, BLINK를 쓰면 있던 자리가 폭발', cost: 2600, cd: 18 },
  WINGMAN: { desc: '전투 드론 2기를 15초 동안 부릅니다. CHRONO와 쓰면 두 배로 쏩니다', cost: 3600, cd: 30 },
};
export const SLOT_KEYS = [['Space', 'SPACE'], ['KeyF', 'F'], ['KeyC', 'C'], ['KeyX', 'X']];

// ---- Suit
export const SUIT = {
  armor: { name: '외골격', desc: '더 많은 피해를 견딥니다', max: 15, val: l => `체력 ${100 + l * 20}` }, shield: { name: '우주복 실드', desc: '지상에서 회복되는 실드가 커집니다', max: 15, val: l => `실드 ${60 + l * 15}` },
  power: { name: '광선총 출력', desc: '모든 광선총의 피해가 늘어납니다', max: 20, val: l => `피해 ${100 + l * 12}%` }, jet: { name: '제트팩', desc: '더 오래 떠 있습니다', max: 8, val: l => `연료 ${100 + l * 20}%` }, oxygen: { name: '산소통', desc: '더 오래 탐사합니다', max: 8, val: l => `산소 ${100 + l * 20}%` },
};
export const SUIT_COLORS = [['BLUE', [.05, .30, .95]], ['ORANGE', [.95, .32, .02]], ['CRIMSON', [.75, .02, .03]], ['GREEN', [.05, .62, .22]], ['GOLD', [.85, .55, .06]], ['VIOLET', [.38, .10, .85]]];

// ---- Ships, including an endless line of prototypes
const PN = ['RAVEN', 'SPECTRE', 'HALBERD', 'NIGHTFALL', 'COMET', 'WRAITH', 'PALADIN', 'MANTIS', 'AURORA', 'CERBERUS', 'ZEPHYR', 'OBSIDIAN'], TRAIT = [['화력 특화', { dmg: 1.45, hull: .85 }], ['요새형', { hull: 1.6, shield: 1.3, speed: .9 }], ['고속형', { speed: 1.25, hull: .9 }], ['화물형', { cargo: 2.2 }], ['균형형', { dmg: 1.12, hull: 1.12, shield: 1.12, speed: 1.06 }]];
export function prototype(save) {
  const lv = save.opened + save.galaxy * 6, s = save.done * 131 + lv * 7 + 5, r = rng(s), k = Math.min(3, Math.floor(r() * (1.6 + lv * .6))), B = SHIPS[k], [tn, m] = TRAIT[Math.floor(r() * TRAIT.length)], g = 1.05 + lv * .07 + r() * .12, h = r(), c = (a, l) => { const f = n => { const q = (n + a * 12) % 12; return l * (.65 - .35 * Math.max(-1, Math.min(q - 3, 9 - q, 1))); }; return [f(0), f(8), f(4)].map(v => +v.toFixed(3)); };
  const d = { id: `${PN[Math.floor(r() * PN.length)]} MK-${roman(1 + lv * 2 + Math.floor(r() * 9))}`, cls: `시제기 · ${tn}`, kind: k, seed: s, paint: { base: c(h, r() < .5 ? .5 : .1), second: c((h + .4) % 1, .1), accent: c((h + .5) % 1, .8) }, slots: B.slots, desc: `${B.id} 기반의 단 하나뿐인 기체`, cost: Math.round((2200 + B.cost * .75) * g / 100) * 100 };
  for (const q of ['hull', 'shield', 'speed', 'dmg', 'cargo', 'missiles']) d[q] = +(B[q] * (m[q] || 1) * (q === 'speed' ? 1.02 : g)).toFixed(2); return d;
}
export const shipDef = save => { const i = save.ship; return i < SHIPS.length ? { ...SHIPS[i], kind: i } : save.protos[i - SHIPS.length] || { ...SHIPS[0], kind: 0 }; };

// ---- Trade
export const GOODS = [['헬륨-3', 40], ['고대 회로', 130], ['생체 결정', 320]];
export const prices = save => GOODS.map(([, p], i) => { const a = rng(save.region * 577 + i * 31 + save.galaxy)(), b = rng(save.done * 91 + i * 7 + save.region)(); return Math.round(p * (.6 + a * .85) * (.88 + b * .24)); });
export const HOLD = save => Math.round(20 * shipDef(save).cargo);
export const DRONE_COST = n => 900 + n * 700;
export const droneYield = save => Math.min(save.drones * 30 * 8, Math.floor((Date.now() - (save.droneT || Date.now())) / 60000 * save.drones * .5));
export { GUNS, SHIPS };
