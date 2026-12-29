import * as THREE from 'three/webgpu';
import { V, rand, randDir, rng, pick } from './util.js';
import { PLANET_DIR } from './sky.js';
import { region, sideWorld } from './regions.js';
import { newCore, roman } from './gear.js';

export const UPGRADES = {
  engine: { at: 'hangar', name: '엔진 출력', desc: '속도와 부스터가 빨라집니다', max: 12, val: l => `속도 ${100 + l * 8}%` },
  hull: { at: 'hangar', name: '선체 장갑', desc: '더 많은 피해를 견딥니다', max: 20, val: l => `선체 ${100 + l * 25}` },
  shield: { at: 'hangar', name: '실드 발생기', desc: '자동으로 회복되는 실드가 커집니다', max: 20, val: l => `실드 ${100 + l * 20}` },
  cargo: { at: 'hangar', name: '화물칸', desc: '광물을 더 많이 싣습니다', max: 12, val: l => `${40 + l * 20}칸` },
  power: { at: 'armory', name: '무기 출력', desc: '모든 무기의 피해가 늘어납니다', max: 25, val: l => `피해 ${100 + l * 12}%` },
  cooling: { at: 'armory', name: '냉각 장치', desc: '더 오래 연속 발사합니다', max: 12, val: l => `발열 ${Math.round(100 / (1 + l * .14))}%` },
  missile: { at: 'armory', name: '미사일 탑재량', desc: 'HUNTER-M을 더 싣습니다', max: 8, val: l => `${6 + l * 2}발` },
};
export const cost = l => Math.round(300 * 1.6 ** l / 10) * 10;
export const ORE_PRICE = 12;

export const level = s => 1 + (s.region + s.galaxy * 6) * 3 + Math.min(4, Math.floor(s.rd * .6)), pickr = (r, a) => a[Math.floor(r() * a.length)];
const PRE = ['잊힌', '붉은', '침묵하는', '떠도는', '얼어붙은', '검은', '마지막', '부서진'], NOUN = ['항로', '등대', '파편', '메아리', '궤도', '닻', '그림자', '불씨'];
export function offers(save) {
  if (!save.done) return [{ type: 'story', title: '사라진 신호', text: '돌아오지 않은 원정대의 비상 신호가 잡혔습니다. 발신지를 찾아 조사하세요.', pay: 500, lv: 1 }];
  const r = rng(save.done * 977 + 13), nm = () => `${PRE[Math.floor(r() * 8)]} ${NOUN[Math.floor(r() * 8)]}`, lv = level(save), R = region(save.region), pir = R.rule === 'pirate' ? 2 : 0, gate = save.region === save.opened && save.frags >= 3, side = sideWorld(save.sides), k = 1 + (lv - 1) * .28, n = 8 + Math.min(20, lv * 2), foes = Math.min(10, 2 + pir + Math.ceil(lv * .5)), ace = `${pickr(r, ['RAVEN', 'VIPER', 'SABLE', 'JACKAL', 'MORDRED', 'HYDRA', 'REAPER'])} MK-${roman(1 + Math.floor(r() * 30))}`;
  return [
    ...(gate ? [{ type: 'gate', title: `${R.world.name} 강하`, text: '세 좌표 조각이 관문 행성을 가리킵니다. 궤도 방어선을 뚫고 착륙해 고대 관문을 여세요.', pay: Math.round(1500 * k), lv, n: Math.min(9, 4 + Math.ceil(lv * .4)) }] : []),
    { type: 'land', title: `미지의 행성 ${side.name}`, text: `아무도 밟지 않은 행성입니다. 유물 3개를 찾으세요. ${side.note || ''}`, pay: Math.round(620 * k), lv },
    { type: 'mine', title: nm(), text: `빛나는 소행성에서 광물 ${n}개를 모아 돌아오세요. 광물은 따로 팔 수 있습니다.`, pay: Math.round(260 * k), lv, n },
    { type: 'survey', title: nm(), text: '정체불명의 신호 3곳을 조사하세요. 무엇이 있을지는 가봐야 압니다.', pay: Math.round(420 * k), lv, n: 3 },
    { type: 'bounty', title: nm(), text: `${ace}가 이끄는 해적 ${foes}기를 소탕하세요.`, pay: Math.round(560 * k), lv, n: foes },
    { type: 'endless', title: '끝없는 습격', text: `몰려오는 해적을 버틸 수 있을 때까지 버티세요. 습격을 막을 때마다 보상이 늘어납니다.${save.best ? ` 최고 ${save.best}` : ''}`, pay: 0, lv },
  ];
}

export function createMissions(G, api) {
  const { combat: C, player: P, rocks, fx } = G, M = { cur: null, stage: '', way: null, label: '', objective: '', scan: 0, scanning: false, mined: 0, left: 0, wreck: null };
  const t = V(), wreck = new THREE.Group(), T = C.types.brute;
  for (const [x, y, z, rx, ry, rz, s] of [[0, 0, 0, .3, .8, .5, 1.5], [17, 7, 24, 1.9, .2, 1.1, .8], [-22, -5, 12, .5, 2.6, 2.2, .6]]) { const m = new THREE.Mesh(T.geo, G.rustMat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.scale.setScalar(s); m.castShadow = m.receiveShadow = true; wreck.add(m); }
  wreck.visible = false; G.scene.add(wreck); M.wreck = wreck; const buoy = new THREE.PointLight(0xffa040, 0, 160, 1.6); G.scene.add(buoy); let tw = 0;
  const site = (p, w) => { M.way = p; M.scan = 0; wreck.visible = !!w; if (w) wreck.position.copy(p); rocks.clear = w ? { p, r: 75 } : null; };
  const away = d => { randDir(t); t.y *= .3; t.normalize(); return P.pos.clone().addScaledVector(t, d); };
  const home = line => { M.stage = 'home'; M.scanning = false; M.objective = `${api.station()} STATION으로 귀환`; M.label = api.station(); if (line) api.say('NOVA', line); };

  const orbit = () => { M.way = P.pos.clone().addScaledVector(PLANET_DIR, 900); rocks.clear = { p: M.way, r: 140 }; M.stage = 'orbit'; M.label = '강하 지점'; M.objective = '강하 지점으로 이동하세요'; };
  M.back = ok => { M.scanning = false; wreck.visible = false; rocks.clear = null; if (ok) home(); else { M.stage = 'free'; M.way = null; M.objective = '정거장으로 돌아가 다시 준비하세요'; } };
  M.accept = o => { M.cur = o; M.stage = 'ready'; };
  M.launch = station => {
    const o = M.cur; M.mined = 0; M.scanning = false; wreck.visible = false; rocks.clear = null; M.way = null;
    if (!o) { M.objective = '자유 비행 · 광물을 모아 돌아오세요'; M.stage = 'free'; G.showOre = true; return; }
    if (o.type === 'story') { site(station.clone().add(V(-330, 40, -1150)), true); M.label = '신호'; M.stage = 'go'; M.objective = '비상 신호 발신지로 이동'; }
    if (o.type === 'survey') { M.left = o.n; site(station.clone().add(V(rand(-300, 300), rand(-60, 60), -950)), true); M.label = '신호'; M.stage = 'go'; M.objective = `신호 조사 0/${o.n}`; }
    if (o.type === 'bounty') { site(station.clone().add(V(rand(-400, 100), rand(-60, 60), -1050)), false); M.label = '해적'; M.stage = 'hunt'; M.objective = '해적 은신처로 이동'; }
    if (o.type === 'land') orbit();
    if (o.type === 'gate') { site(station.clone().addScaledVector(PLANET_DIR, 1250), false); M.label = '궤도 방어선'; M.stage = 'hunt'; M.objective = '궤도 방어선으로 이동'; }
    if (o.type === 'mine') { M.stage = 'mine'; M.objective = `광물 채굴 0/${o.n}`; G.showOre = true; }
    if (o.type === 'endless') { M.stage = 'endless'; C.timer = 7; }
  };
  const scanned = () => {
    api.sound('clear'); fx.ring.add(M.way, null, 1.2, 8, 90, .6, 1.6, 4); M.scanning = false; const o = M.cur;
    if (o.type === 'story') { M.stage = 'wait'; M.way = null; M.objective = '블랙박스 확보'; api.say('NOVA', '블랙박스를 확보했습니다. 원정대의 마지막 좌표가 들어 있어요. 잠깐, 워프 반응입니다!'); tw = 4.2; return; }
    M.left--; const n = o.n - M.left; M.objective = `신호 조사 ${n}/${o.n}`; const luck = Math.random();
    if (luck < (region(G.save.region).rule === 'pirate' ? .6 : .4)) { api.say('NOVA', '함정입니다! 해적이 워프해 옵니다.'); M.stage = 'fight'; M.way = null; C.group(Array(Math.min(6, 1 + Math.ceil(o.lv * .6))).fill('raider'), o.lv, next); }
    else { if (luck < .75) { C.drop(M.way, V(), 9, 'ore'); api.say('NOVA', '버려진 화물입니다. 광물이 남아 있어요.'); } else { const c = 90 + o.lv * 30; api.earn(c); api.say('NOVA', `고대 기록을 발견했습니다. 탐사 데이터 값으로 ${c}C를 받았어요.`); api.core(newCore(o.lv)); } M.stage = 'wait'; M.way = null; tw = 3; }
  };
  const next = () => { if (M.left > 0) { site(away(850), true); M.stage = 'go'; M.label = '신호'; api.say('NOVA', '다음 신호를 표시했습니다.'); } else home('모든 신호를 조사했습니다. 정거장으로 돌아가죠.'); };
  M.oreGot = () => { M.mined++; if (M.stage === 'mine') { M.objective = `광물 채굴 ${Math.min(M.mined, M.cur.n)}/${M.cur.n}`; if (M.mined >= M.cur.n) home('목표량을 채웠습니다. 정거장에서 정산하세요.'); } };
  M.update = (dt, station) => {
    buoy.intensity = wreck.visible ? (Math.sin(performance.now() * .005) > .3 ? 900 : 60) : 0; if (wreck.visible) { buoy.position.copy(wreck.position).y += 26; wreck.rotation.y += dt * .02; }
    if (M.stage === 'home') M.way = station;
    if (M.stage === 'go' && M.way) {
      const d = M.way.distanceTo(P.pos); M.scanning = d < 150;
      if (M.scanning) { if (!M.scan) api.sound('mirror'); M.scan += dt / 4.5; if (Math.random() < dt * 9) fx.glow.add(t.copy(M.way).addScaledVector(randDir(V()), 26), null, .6, 1, 3, .5, 1.5, 4); if (M.scan >= 1) scanned(); } else M.scan = Math.max(0, M.scan - dt * .4);
    }
    if (M.stage === 'wait' && (tw -= dt) <= 0) { if (M.cur.type === 'story') { M.stage = 'fight'; C.group(['raider', 'raider', 'raider'], 1, () => home('전부 격추했습니다. 훌륭해요! 블랙박스를 가지고 돌아가죠.')); } else next(); }
    if (M.stage === 'hunt' && M.way.distanceTo(P.pos) < 330) { M.stage = 'fight'; M.way = null; const o = M.cur, list = Array(o.n).fill('raider'); for (let i = 0; i < Math.floor(o.lv / 2); i++) if (i < 4) list.splice(1 + i * 2, 1, 'brute'); api.say('NOVA', o.type === 'gate' ? '궤도 방어선입니다. 전부 돌파해야 내려갈 수 있어요!' : '은신처를 찾았습니다. 교전을 시작하세요!'); C.group(list, o.lv, o.type === 'gate' ? () => { orbit(); api.say('NOVA', '방어선이 무너졌어요. 이제 행성으로 강하하세요!'); } : () => home('구역 소탕 완료. 현상금을 받으러 가죠.')); }
    if (M.stage === 'fight') M.objective = `해적 ${C.enemies.length + C.queue.length}기 남음`;
    if (M.stage === 'endless') M.objective = C.state === 'fight' ? `해적 ${C.enemies.length + C.queue.length}기 남음` : `다음 습격까지 ${Math.max(0, Math.ceil(C.timer))}초 · 언제든 귀환할 수 있습니다`;
  };
  // Returns the finished mission when docking completes it
  M.done = () => { M.cur = null; M.stage = 'home'; };
  M.dock = () => { const o = M.stage === 'home' ? M.cur : null; if (o || M.cur?.type === 'endless') M.cur = null; else if (M.cur) M.stage = 'ready'; M.way = null; wreck.visible = false; rocks.clear = null; buoy.intensity = 0; return o; };
  M.fail = () => { if (M.cur?.type === 'endless') M.cur = null; else if (M.cur) M.stage = 'ready'; M.way = null; M.scanning = false; wreck.visible = false; rocks.clear = null; buoy.intensity = 0; };
  M.shift = o => { if (M.way && M.stage !== 'home') M.way.sub(o); wreck.position.sub(o); };
  return M;
}
