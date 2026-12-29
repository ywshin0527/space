import * as THREE from 'three/webgpu';
import { pass, screenUV, float, uniform, vec4, mix } from 'three/tsl';
import { bloom } from 'three/addons/BloomNode.js';
import { V, clamp, lerp, damp, rand, randDir } from './util.js';
import { panelTexture } from './textures.js';
import { createSky } from './sky.js';
import { createAsteroids } from './asteroids.js';
import { createFalx } from './ship.js';
import { createFX } from './fx.js';
import { createCombat, WEAPONS, sweep } from './combat.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { createQuality } from './quality.js';
import { createHUD } from './hud.js';
import { createStation, createExterior, LOGS } from './station.js';
import { createMissions } from './missions.js';
import { createUI } from './ui.js';
import { hullMaterial } from './ship.js';

const $ = id => document.getElementById(id), args = new URLSearchParams(location.search);
const progress = (k, s) => { $('loading').querySelector('u').style.transform = `scaleX(${k})`; $('loading').lastElementChild.textContent = s; return new Promise(r => setTimeout(r, 30)); };

async function boot() {
  const canvas = $('view');
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, powerPreference: 'high-performance', forceWebGL: args.has('webgl') });
  await renderer.init();
  const webgpu = !!renderer.backend.isWebGPUBackend;
  renderer.setPixelRatio(1); renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;

  await progress(.15, '우주와 KRONOS-4 생성 중'); await document.fonts.load('62px Michroma').catch(() => {});
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, .5, 45000);
  const sky = createSky(renderer, scene);
  await progress(.4, '소행성 지대 생성 중');
  const rocks = createAsteroids(scene, 900);
  await progress(.6, 'FALX-1 조립 중');
  const panel = panelTexture(), ship = createFalx(panel); scene.add(ship.group);
  const fx = createFX(scene, rocks.material), audio = createAudio(), input = createInput(canvas);

  let store = {}; try { store = JSON.parse(localStorage.getItem('vrx.save') || '{}'); } catch { /* start fresh */ }
  const save = { credits: 0, best: 0, ore: 0, done: 0, up: {}, logs: [], met: false, flown: false, ...store }, persist = () => localStorage.setItem('vrx.save', JSON.stringify(save));

  const P = { pos: V(), vel: V(), q: new THREE.Quaternion(), fwd: V(0, 0, -1), right: V(1, 0, 0), up: V(0, 1, 0), yaw: 0, pitch: 0, bank: 0 };
  const lvl = k => save.up[k] || 0;
  const resetPlayer = () => { Object.assign(P, { hullMax: 100 + lvl('hull') * 25, shieldMax: 100 + lvl('shield') * 20, speedK: 1 + lvl('engine') * .08, dmgK: 1 + lvl('power') * .12, coolK: 1 + lvl('cooling') * .14, missileMax: 6 + lvl('missile') * 2, alive: true, hull: 100, shield: 100, boost: 100, heat: 0, over: false, cd: 0, mz: 0, weapon: 0, missiles: 6, mcd: 0, mload: 0, cdBlink: 0, cdMirror: 0, mirror: 0, hitFlash: 0, hurtFlash: 0, sinceHit: 9, cargo: 0, cargoMax: 40 + lvl('cargo') * 20, target: null, lead: null, roll: 0, boosting: 0, throttle: 0, turnX: 0, turnY: 0 }); P.hull = P.hullMax; P.shield = P.shieldMax; P.missiles = P.missileMax; P.vel.set(0, 0, 0); P.yaw = P.pitch = P.bank = 0; };
  resetPlayer();

  let trauma = 0, stop = 0, state = 'menu', time = 0, deadT = 0, hintT = 0, launchT = 0, busy = false;
  const G = { scene, fx, audio, rocks, panel, player: P, input, save, shake: v => { trauma = Math.min(1, trauma + v); }, hitstop: v => { stop = v; }, hitmark: (s, k) => hud.hit(s, k), showOre: false, stationPos: V(0, 0, 5000) };
  G.rustMat = hullMaterial(panel, { base: [.20, .13, .09], second: [.03, .025, .02], accent: [0, 0, 0], metal: .5, rough: .35, scale: .13 });
  const C = G.combat = createCombat(G), hud = createHUD(G);
  await progress(.7, 'ORION STATION 건설 중');
  const ST = createStation(renderer, sky, panel), EX = createExterior(panel); scene.add(EX.group); ship.group.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
  const say = (a, b) => ui.say(a, b), ui = createUI(G, { opened: () => { input.enabled = false; input.reset(); }, closed: () => { input.enabled = state === 'station'; persist(); }, sound: k => audio[k](), accept: o => { M.accept(o); audio.wave(); say('NOVA', o.type === 'story' ? '좋아요. 격납고로 가서 FALX-1에 탑승하세요. 제가 길을 안내할게요.' : `"${o.title}" 의뢰를 받았습니다. 격납고에서 출항하세요.`); }, bought: () => { audio.buy(); resetPlayer(); persist(); }, sold: () => { audio.buy(); persist(); }, earn: v => { save.credits += v; persist(); } });
  const M = G.missions = createMissions(G, { say, sound: k => audio[k](), earn: v => { save.credits += v; persist(); } });
  const enter = inside => { const s = inside ? ST.scene : scene; s.add(sky.group, ship.group); scenePass.scene = s; };

  // ---- Post processing and automatic quality
  const scenePass = pass(scene, camera), col = scenePass.getTextureNode('output'), glow = bloom(col, .42, .55, 1.0), warp = uniform(0);
  const d = screenUV.sub(.5), vig = float(1).sub(d.dot(d).mul(1.05));
  const pipeline = new THREE.RenderPipeline(renderer); pipeline.outputNode = vec4(col.rgb.add(glow.rgb).mul(vig).mul(mix(float(1), float(1.12), warp)), 1);
  let curShadow = -1;
  const quality = createQuality((T, scale) => {
    renderer.setPixelRatio(scale); glow.setResolutionScale(T.bloom); for (const s of [fx.glow, fx.fire, fx.spark]) s.limit = T.particles;
    rocks.active = Math.floor(rocks.list.length * T.rocks); rocks.lodBias = T.lod;
    if (curShadow !== T.shadow) { curShadow = T.shadow; sky.light.castShadow = T.shadow > 0; if (T.shadow) { sky.light.shadow.mapSize.set(T.shadow, T.shadow); sky.light.shadow.map?.setSize?.(T.shadow, T.shadow); ST.sun.shadow.mapSize.set(T.shadow, T.shadow); ST.sun.shadow.map?.setSize?.(T.shadow, T.shadow); } ST.sun.castShadow = T.shadow > 0; }
  }, { touch: input.touch, webgpu });
  $('engine').textContent = webgpu ? 'WebGPU' : 'WebGL2'; $('q').value = quality.mode; $('q').onchange = e => quality.setMode(e.target.value);
  const muteLabel = () => $('mute').textContent = audio.muted ? '소리 꺼짐' : '소리 켜짐'; muteLabel(); $('mute').onclick = () => { audio.init(); audio.toggle(); muteLabel(); };
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
  document.body.classList.toggle('istouch', input.touch);

  // ---- Player
  const t = V(), u = V(), w = V(), q = new THREE.Quaternion(), e = new THREE.Euler(), aimDir = V(0, 0, -1), camQ = new THREE.Quaternion(), camPos = V(), camVel = V(), lastCam = V(), shotVel = V();
  let fov = 62, fpv = false, zoom = 0;
  P.hurt = (dmg, at) => {
    if (!P.alive || state !== 'play') return; P.sinceHit = 0; const sh = P.shield > 0; let left = dmg;
    if (sh) { left = Math.max(0, dmg - P.shield); P.shield = Math.max(0, P.shield - dmg); P.hitFlash = 1; if (P.shield <= 0) audio.alarm(); }
    P.hull -= left; P.hurtFlash = clamp(P.hurtFlash + (left > 0 ? .55 : .15), 0, 1); G.shake(left > 0 ? .4 : .2); audio.hurt(sh && !left); if (at) hud.hurtFrom(at);
    if (P.hull <= 0) die();
  };
  function die() {
    P.alive = false; P.hull = 0; deadT = 2.4; const lost = P.cargo; fx.explode(P.pos, P.vel, 11); fx.explode(u.copy(P.pos).add(t.set(3, 1, 2)), P.vel, 7); audio.explosion(1.1); G.shake(1); ship.group.visible = false; hud.hint('');
    if (M.cur?.type === 'endless') save.best = Math.max(save.best, C.wave); persist(); M.fail();
    $('summary').textContent = `격추 ${C.kills}기, 잃은 광물 ${lost}개\n크레딧과 강화는 그대로입니다. 의뢰는 다시 도전할 수 있습니다.`;
  }
  function blink() {
    if (P.cdBlink > 0) return audio.deny(); P.cdBlink = 4; audio.blink();
    u.set(Math.abs(input.moveX) > .4 ? Math.sign(input.moveX) : 0, 0, 0); u.lengthSq() ? u.applyQuaternion(P.q) : u.copy(P.fwd);
    let dist = 95; for (const a of rocks.near) { const k = sweep(P.pos, t.copy(u).multiplyScalar(dist), a.pos, a.r + 9); if (k >= 0) dist *= Math.max(0, k); }
    for (let i = 0; i < 16; i++) fx.glow.add(t.copy(P.pos).addScaledVector(u, dist * i / 16), null, .3 + i * .014, 3.5, .6, .4, 1.5, 5);
    fx.ring.add(P.pos, null, .4, 3, 17, .7, 1.8, 5); P.pos.addScaledVector(u, dist); fx.ring.add(P.pos, P.vel, .4, 15, 4, .7, 1.8, 5); fx.flash(P.pos, 0x66aaff, 5000); zoom = 1; G.shake(.25);
  }
  const respawnAim = () => { P.target = null; P.lead = null; };

  function fly(dt) {
    const I = input, [lx, ly] = I.takeLook(), rollIn = (I.down('KeyQ') ? 1 : 0) - (I.down('KeyE') ? 1 : 0);
    P.turnX = clamp(P.turnX + lx, -.9, .9); P.turnY = clamp(P.turnY + ly, -.9, .9);
    const boost = I.down('ShiftLeft') && P.boost > 1 && !P.boostLock; P.boosting = damp(P.boosting, boost ? 1 : 0, 6, dt);
    if (boost) { P.boost -= 24 * dt; if (P.boost <= 1) P.boostLock = true; } else { P.boost = Math.min(100, P.boost + 17 * dt); if (P.boost > 25) P.boostLock = false; }
    const agility = 1 - P.boosting * .35; { // spend the dragged angle smoothly, within the ship's turn rate
      const k = 1 - Math.exp(-11 * dt), cap = 2.7 * agility * dt, dx = clamp(P.turnX * k, -cap, cap), dy = clamp(P.turnY * k, -cap, cap); P.turnX -= dx; P.turnY -= dy; P.yaw = damp(P.yaw, -dx / Math.max(dt, 1e-3), 22, dt); P.pitch = damp(P.pitch, -dy / Math.max(dt, 1e-3), 22, dt); } P.roll = damp(P.roll, rollIn * 2.4, 6, dt);
    // Gently level the horizon so new pilots never get lost
    let level = 0; if (!rollIn && Math.abs(P.fwd.y) < .8) level = -Math.atan2(P.right.y, P.up.y) * .55 * (1 - Math.abs(P.fwd.y));
    q.setFromEuler(e.set(P.pitch * dt, P.yaw * dt, (P.roll + level) * dt, 'YXZ')); P.q.multiply(q).normalize();
    P.fwd.set(0, 0, -1).applyQuaternion(P.q); P.right.set(1, 0, 0).applyQuaternion(P.q); P.up.set(0, 1, 0).applyQuaternion(P.q);
    const strafe = I.moveX, my = I.moveY, th = my < -.2 ? -.35 : boost ? 1 : Math.max(.12, my);
    P.throttle = damp(P.throttle, Math.max(0, th), 5, dt);
    t.copy(P.fwd).multiplyScalar((th * 125 + P.boosting * 190) * P.speedK).addScaledVector(P.right, strafe * 62); P.vel.lerp(t, 1 - Math.exp(-(my < -.2 ? 2.6 : 1.9) * dt)); P.pos.addScaledVector(P.vel, dt);
    P.bank = damp(P.bank, clamp(P.yaw * .42 - strafe * .4, -.9, .9), 5, dt);

    for (const a of rocks.near) {
      const R = a.r * .93 + 4.2; u.copy(P.pos).sub(a.pos); const d = u.length(); if (d >= R) continue; u.divideScalar(d || 1); P.pos.copy(a.pos).addScaledVector(u, R);
      const vn = P.vel.dot(u); if (vn < 0) { P.vel.addScaledVector(u, -vn * 1.5); if (vn < -28) { P.hurt(clamp(-vn * .16, 5, 45), a.pos); audio.rock(.8); fx.sparks(t.copy(P.pos).addScaledVector(u, -4), 14, 40, 8, 4, 1.5); } a.vel.addScaledVector(u, vn * 12 / (12 + a.r * a.r)); }
    }
    P.sinceHit += dt; if (P.sinceHit > 3.5) P.shield = Math.min(P.shieldMax, P.shield + 16 * dt * P.shieldMax / 100);
    P.cdBlink -= dt; P.cdMirror -= dt; P.mirror = Math.max(0, P.mirror - dt); if (P.missiles < P.missileMax && (P.mload += dt) > 7) { P.mload = 0; P.missiles++; }

    if (I.pressed('Space')) blink();
    if (I.pressed('KeyF')) { if (P.cdMirror > 0) audio.deny(); else { P.cdMirror = 12; P.mirror = 2.6; audio.mirror(); fx.ring.add(P.pos, P.vel, .5, 4, 14, .5, 1.6, 4); } }
    if (I.pressed('Digit1')) P.weapon = 0; if (I.pressed('Digit2')) P.weapon = 1; if (I.pressed('Swap')) P.weapon ^= 1; if (I.pressed('KeyV')) fpv = !fpv; if (I.pressed('KeyM')) { audio.toggle(); muteLabel(); } if (I.pressed('KeyP')) document.body.classList.toggle('showfps');
  }

  function weapons(dt) {
    const W = WEAPONS[P.weapon], m = Math.min(innerWidth, innerHeight) * .40;
    t.set(input.aimX * m / (innerWidth / 2), -input.aimY * m / (innerHeight / 2), .5).unproject(camera).sub(camera.position).normalize(); aimDir.copy(t);
    let best = .972, tgt = null; for (const en of C.enemies) { u.copy(en.pos).sub(camera.position); const d = u.length(); if (d > 720) continue; const k = u.dot(aimDir) / d; if (k > best) { best = k; tgt = en; } }
    if (tgt && tgt !== P.target) audio.lock(); P.target = tgt; P.lead = null; let point = u.copy(camera.position).addScaledVector(aimDir, 520).clone();
    if (tgt) { let tt = tgt.pos.distanceTo(P.pos) / W.speed; P.lead = tgt.pos.clone().addScaledVector(w.copy(tgt.vel).sub(shotVel.copy(P.vel).multiplyScalar(.35)), tt); const a = w.copy(P.lead).sub(camera.position).normalize().dot(aimDir); if (a > (input.touch ? .975 : .9935)) point = P.lead; } // light aim assist
    P.cd -= dt; P.mcd -= dt; P.heat = Math.max(0, P.heat - dt * (P.over ? .55 : input.fire ? .12 : .5)); if (P.over && P.heat < .05) P.over = false;
    if (input.fire && !P.over) while (P.cd <= 0) {
      P.cd += W.rate; const p = ship.muzzles[P.mz++ % 2].clone().applyQuaternion(ship.group.quaternion).add(P.pos), v = point.clone().sub(p).normalize().addScaledVector(randDir(u), W.spread).normalize().multiplyScalar(W.speed).addScaledVector(P.vel, .35);
      C.shoot({ pos: p, vel: v, w: W.w, len: W.len, color: W.color, dmg: W.dmg * P.dmgK, W }); fx.glow.add(p, P.vel, .06, 1.1, 1.7, ...W.color.map(c => c * .8)); if (P.mz % 3 === 0) fx.flash(p, P.weapon ? 0xff9a40 : 0x60b0ff, 260); audio[W.snd](); trauma = Math.max(trauma, P.weapon ? .16 : .11);
      P.heat += W.heat / P.coolK; if (P.heat >= 1) { P.heat = 1; P.over = true; audio.deny(); break; }
    }
    if (P.cd < 0) P.cd = 0;
    if (input.pressed('KeyR')) { if (P.missiles < 1 || P.mcd > 0) audio.deny(); else { P.missiles--; P.mcd = .35; const s = P.missiles % 2; C.launch(u.copy(ship.pods[s]).applyQuaternion(P.q).add(P.pos), w.copy(P.vel).addScaledVector(P.up, -14).addScaledVector(P.right, s ? 26 : -26).addScaledVector(P.fwd, 60), tgt); } }
  }

  function chase(dt) {
    zoom = damp(zoom, 0, 7, dt); trauma = Math.max(0, trauma - dt * 1.5); camQ.slerp(P.q, 1 - Math.exp(-7.5 * dt));
    const back = fpv ? 0 : 20 + P.boosting * 5 - zoom * 9 + P.vel.length() * .008; t.set(0, fpv ? 1.15 : 5.8, fpv ? -4.6 : back).applyQuaternion(fpv ? P.q : camQ); camPos.copy(P.pos).add(t);
    if (!fpv) for (const a of rocks.near) { const R = a.r * 1.02 + 1; u.copy(camPos).sub(a.pos); if (u.lengthSq() < R * R) camPos.copy(a.pos).addScaledVector(u.normalize(), R); }
    camera.position.copy(camPos); camera.quaternion.copy(fpv ? P.q : camQ);
    const s = trauma * trauma, n = time * 38; camera.quaternion.multiply(q.setFromEuler(e.set((Math.sin(n) + Math.sin(n * 1.7)) * .013 * s, (Math.sin(n * 1.3 + 2) + Math.sin(n * .7)) * .013 * s, Math.sin(n * 1.1 + 4) * .03 * s)));
    fov = damp(fov, 62 + P.boosting * 19 + zoom * 20, 6, dt); if (Math.abs(camera.fov - fov) > .01) { camera.fov = fov; camera.updateProjectionMatrix(); } warp.value = P.boosting;
    camera.updateMatrixWorld();
  }

  C.onOreRock = () => {};
  C.onAmbush = () => { audio.wave(); hud.banner('WARP DETECTED', '해적이 워프해 옵니다'); };
  C.onWave = n => { hud.banner(`WAVE ${n}`, n === 3 ? '중무장함 BRUTE 접근 중' : '해적이 워프해 옵니다'); audio.wave(); G.showOre = false; };
  C.onClear = n => { const r = 80 + n * 40; save.credits += r; save.best = Math.max(save.best, n); persist(); P.hull = Math.min(P.hullMax, P.hull + 25); hud.banner('SECTOR CLEAR', `+${r}C  선체 일부 수리됨`); audio.clear(); G.showOre = true; };
  C.onKill = en => { save.credits += en.T.bounty; persist(); };
  C.onPickup = k => { audio.pickup(); if (k === 'ore') { if (P.cargo < P.cargoMax) P.cargo++; M.oreGot(); } else { P.hull = Math.min(P.hullMax, P.hull + 8); if (P.missiles < P.missileMax) P.missiles++; } };

  // ---- States: menu -> station -> launch -> play -> station
  const show = s => { const old = state; state = s; const fps = document.body.classList.contains('showfps'); document.body.className = [s === 'menu' ? 'menu' : '', s === 'play' ? 'playing' : '', s === 'station' ? 'station' : '', s === 'pause' || s === 'over' ? 'paused' : '', s === 'launch' ? 'cine' : '', input.touch ? 'istouch' : '', fps ? 'showfps' : ''].join(' '); $('pause').hidden = s !== 'pause'; $('dead').hidden = s !== 'over'; input.enabled = s === 'play' || s === 'station'; input.mode = s === 'play' ? 'flight' : 'station'; if (old !== s) input.reset(); if (s !== 'play') ui.prompt(''); $('sector').textContent = s === 'station' ? 'ORION STATION' : 'THE SHATTER BELT'; $('cargo').nextElementSibling.textContent = s === 'station' ? '창고 광물' : '광물'; };
  const record = () => { $('record').textContent = save.met ? `의뢰 ${save.done}건 완료 · 보유 ${save.credits.toLocaleString()}C` : ''; $('start').textContent = save.met ? '이어하기' : '시작하기'; };
  const parkShip = () => { P.pos.copy(ST.PAD); P.q.identity(); P.vel.set(0, 0, 0); P.yaw = P.pitch = P.bank = P.boosting = P.throttle = 0; ship.group.visible = true; ST.gear.visible = true; };
  const SPOT = { board: ['의뢰 게시판', V(0, 1.6, 0)], ship: ['FALX-1', V(0, 2.4, -47)], hangar: ['우주선 강화', V(-17, 1.8, -34)] };
  const goal = () => !M.cur ? (save.done && !save.up.engine && !Object.keys(save.up).length && save.credits >= 300 ? SPOT.hangar : SPOT.board) : SPOT.ship;
  function toStation(first) { C.reset(); resetPlayer(); parkShip(); enter(true); ST.spawn(first); G.showOre = false; hud.hint(''); hud.clearMarks(); lastCam.copy(camera.position); show('station'); ui.unfade(); }
  function begin() {
    audio.init(); toStation(!save.met);
    if (!save.met) {
      save.met = true; persist(); hud.banner('ORION STATION', '심우주 관문 정거장', 3800); hintT = 11;
      hud.hint(input.touch ? '왼쪽 조이스틱으로 걷고, 오른쪽 화면을 끌어 둘러보세요' : '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>로 걷고, <kbd>우클릭</kbd>을 누른 채 움직여 둘러보세요');
      say('NOVA', '깨어나셨군요, 조종사님. ORION STATION에 오신 걸 환영합니다. 저는 안내 드론 NOVA예요.'); say('NOVA', '사라진 원정대의 신호가 방금 잡혔어요. 저를 따라 의뢰 게시판으로 가시죠. 천천히 둘러보셔도 좋아요.');
    } else hud.banner('ORION STATION', '다시 오신 걸 환영합니다');
  }
  function interact(p) {
    if (p.id === 'npc') { const n = p.n; ui.clearTalk(); say(n.name, n.say[n.i++ % n.say.length]); return; }
    if (p.id === 'ship') { if (!save.done && !M.cur) { say('NOVA', '먼저 게시판에서 의뢰를 받아야 해요.'); return; } return launch(); }
    ui.show(p.id); audio.ui();
  }
  function launch() { ui.clearTalk(); hud.hint(''); hud.clearMarks(); resetPlayer(); parkShip(); show('launch'); launchT = 0; ST.hero.root.visible = false; ST.nova.visible = false; ST.gear.visible = false; audio.mirror(); }
  function toSpace() {
    enter(false); ST.nova.visible = true; C.reset(); fx.clear(); P.pos.set(0, 0, 0); P.q.identity(); P.fwd.set(0, 0, -1); camQ.identity(); P.vel.set(0, 0, -150); P.throttle = 1; G.stationPos.set(0, 0, 190); EX.group.position.copy(G.stationPos); rocks.home = { p: G.stationPos, r: 190 };
    M.launch(G.stationPos); show('play'); input.lock(); ui.unfade(); hud.objective(M.objective); hud.banner('THE SHATTER BELT', M.cur?.title ?? '자유 비행');
    if (!save.flown) { save.flown = true; persist(); hintT = 14; hud.hint(input.touch ? '조이스틱을 위로 밀면 전진, 오른쪽을 끌면 회전합니다' : '<kbd>W</kbd> 전진 · <kbd>우클릭</kbd>을 누른 채 움직이면 회전 · <kbd>좌클릭</kbd> 발사'); say('NOVA', '파란 표시를 따라가세요. 빛나는 소행성을 만나면 쏴 보세요. 광물이 나와요.'); }
  }
  async function dock() {
    if (busy) return; busy = true; audio.blink(); P.alive = true; show('launch'); launchT = -99; input.unlock(); await ui.fade(); const o = M.dock(), ore = P.cargo; save.ore += ore; if (o) { save.credits += o.pay; save.done++; } persist(); toStation(false); busy = false;
    if (o) { hud.banner('MISSION COMPLETE', `${o.title}  +${o.pay.toLocaleString()}C`, 4200); audio.clear(); if (o.type === 'story') { say('NOVA', '블랙박스를 해독했어요. 원정대는 KRONOS-4의 거대한 문을 찾아냈습니다. 문의 좌표는 조각나 있어요.'); say('NOVA', '보상 500C로 오른쪽 단말기에서 FALX-1을 강화해 보세요. 게시판에는 새 의뢰가 들어왔습니다.'); } }
    if (ore) say('NOVA', `광물 ${ore}개를 창고로 옮겼습니다. 거래소에서 팔 수 있어요.`);
  }
  const pause = () => { if ((state === 'play' && P.alive) || state === 'station') { back = state; ui.close(); show('pause'); audio.suspend(); input.unlock(); } }, resume = () => { audio.resume(); show(back); if (back === 'play') input.lock(); }; let back = 'station';
  input.onUnlock = () => { if (state === 'play') pause(); }; $('start').onclick = begin; $('resume').onclick = resume; $('retry').onclick = async () => { await ui.fade(); toStation(false); say('NOVA', '다행이에요, 비상 탈출이 성공했어요. FALX-1은 새로 조립해 두었습니다.'); };
  $('home').onclick = async () => { audio.resume(); if (back === 'play') { M.fail(); await ui.fade(); toStation(false); } else resume(); };
  $('prompt').onclick = () => input.press('KeyE'); $('menu-btn').onclick = pause;
  addEventListener('keydown', ev => { if (ev.code === 'Escape' && !input.locked) { if (state === 'play' || state === 'station') pause(); else if (state === 'pause') resume(); } }); document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

  function shift(o) { P.pos.sub(o); lastCam.sub(o); camera.position.sub(o); rocks.shift(o); fx.shift(o); C.shift(o); hud.shift(o); if (P.lead) P.lead.sub(o); G.stationPos.sub(o); M.shift(o); }

  function flightExtras(dt) {
    const d = P.pos.distanceTo(G.stationPos), can = d < 215 && time > 0 && C.state !== 'fight' && (M.stage === 'home' || P.vel.dot(u.copy(G.stationPos).sub(P.pos)) > 0 || M.cur === null);
    ui.prompt(can ? 'ORION STATION 도킹' : ''); if (can && input.pressed('KeyE')) dock();
    if (d < 118) { u.copy(P.pos).sub(G.stationPos).normalize(); P.pos.copy(G.stationPos).addScaledVector(u, 118); const vn = P.vel.dot(u); if (vn < 0) P.vel.addScaledVector(u, -vn * 1.3); }
  }
  function simStation(dt) {
    if (state === 'station') {
      const g = goal(); if (ST.update(dt, input, input.enabled, g[1])) audio.step(); if (ST.jet && Math.random() < .5) audio.jet(); ST.camera(camera, dt);
      if (ST.jet) for (const s of [-1, 1]) sfxJet(s); ui.prompt(ST.near?.label ?? ''); jetOn -= dt; for (const j of jets) { j.visible = jetOn > 0; j.scale.setScalar(rand(.7, 1.15)); } if (ST.near && input.pressed('KeyE')) interact(ST.near);
      ST.logs.forEach((l, i) => { l.visible = !save.logs.includes(i); if (l.visible && l.position.distanceTo(u.copy(ST.pos).setY(ST.pos.y + 1)) < 1.5) { save.logs.push(i); save.credits += 100; persist(); audio.clear(); ui.clearTalk(); say(...LOGS[i]); hud.banner(`기록 발견 ${save.logs.length}/5`, '+100C'); if (save.logs.length === 5) { save.credits += 1000; persist(); say('NOVA', '원정대의 기록을 모두 찾으셨네요! 보너스 1,000C를 드릴게요.'); } } });
      hud.objective(M.cur ? 'FALX-1에 탑승해 출항하세요' : save.done ? '의뢰를 고르거나 장비를 강화하세요' : '의뢰 게시판으로 가세요');
      hud.station(camera, ST.pos, g[1], g[0], ST.fuel); if (input.pressed('KeyM')) { audio.toggle(); muteLabel(); } if (input.pressed('KeyP')) document.body.classList.toggle('showfps');
    } else {
      launchT += dt; const a = Math.min(1, launchT / 1.5), k = Math.max(0, launchT - 1.5); P.pos.set(0, 2.55 + a * a * (3 - 2 * a) * 3.6, -52 - 14 * k * k * (1 + k * 1.6)); P.throttle = clamp(launchT * .4 + k, 0, 1.3); P.boosting = clamp(k, 0, 1); P.vel.set(0, 0, -k * 40);
      camera.position.set(7.5 - k * 2.5, 3.2 + a * 2.2, -31 - k * 7); camera.lookAt(u.copy(P.pos).add(t.set(0, .5, -3))); camera.fov = 58 + k * 9; camera.updateProjectionMatrix(); camera.quaternion.multiply(q.setFromEuler(e.set(Math.sin(time * 47) * .004 * a, Math.sin(time * 39) * .004 * a, 0))); camera.updateMatrixWorld();
      if (k > 1.15 && !busy) { busy = true; ui.fade(300).then(() => { busy = false; fov = 75; toSpace(); }); }
    }
    ship.group.position.copy(P.pos); ship.group.quaternion.copy(P.q); ship.set(P.throttle, 0, 0, time); sky.update(camera, P.pos); audio.update(state === 'launch' ? P.throttle : 0, P.boosting, false); input.end();
  }
  const jets = []; for (let i = 0; i < 2; i++) { const m = new THREE.Mesh(new THREE.ConeGeometry(.055, .55, 12, 1, true).translate(0, -.275, 0).rotateX(Math.PI), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(1.2, 3, 7), transparent: true, opacity: .75, blending: THREE.AdditiveBlending, depthWrite: false })); m.rotation.x = Math.PI; m.position.set(i ? .115 : -.115, .98, .33); ST.hero.root.add(m); jets.push(m); }
  const sfxJet = () => { jetOn = .06; }; let jetOn = 0;

  function sim(dt) {
    time += dt; if (hintT > 0 && (hintT -= dt) <= 0) hud.hint('');
    if (state === 'station' || (state === 'launch' && launchT > -50)) return simStation(dt);
    if (state === 'menu') {
      const a = .75 + Math.sin(time * .07) * .5; P.q.setFromEuler(e.set(.05, .5, Math.sin(time * .3) * .06)); P.fwd.set(0, 0, -1).applyQuaternion(P.q); P.vel.copy(P.fwd).multiplyScalar(9); P.pos.addScaledVector(P.vel, dt); P.throttle = .5;
      const side = innerWidth > innerHeight ? 1 : 0; camera.position.copy(P.pos).add(t.set(Math.sin(a) * 23, 5 + Math.sin(time * .1) * 2, Math.cos(a) * 23)); camera.lookAt(u.copy(P.pos).add(w.set(-Math.cos(a) * 8 * side, 0, Math.sin(a) * 8 * side))); camera.updateMatrixWorld();
      for (const r of rocks.near) if (r.pos.distanceTo(P.pos) < r.r + 32) r.pos.y -= 60;
    } else if (P.alive) { fly(dt); chase(dt); weapons(dt); flightExtras(dt); }
    else { P.vel.multiplyScalar(Math.exp(-1.5 * dt)); P.pos.addScaledVector(P.vel, dt); P.boosting = 0; camera.position.addScaledVector(u.set(0, 0, 1).applyQuaternion(camera.quaternion), dt * 14); camera.updateMatrixWorld(); if (state === 'play' && (deadT -= dt) <= 0) { show('over'); input.unlock(); } }
    P.hitFlash = Math.max(0, P.hitFlash - dt * 3.5); P.hurtFlash = Math.max(0, P.hurtFlash - dt * 2.2);
    ship.group.position.copy(P.pos); ship.group.quaternion.copy(P.q).multiply(q.setFromEuler(e.set(P.pitch * .1, P.yaw * .08, P.bank))); if (state !== 'menu') ship.group.visible = P.alive && !fpv;
    ship.set(clamp(P.throttle * .75 + P.boosting * .6, 0, 1.35), Math.min(1, P.mirror * 3), P.hitFlash, time);
    if (state !== 'menu') C.update(dt);
    if (state === 'play' && P.alive) { M.update(dt, G.stationPos); hud.objective(M.objective); }
    EX.group.position.copy(G.stationPos); EX.beacon.visible = time % 2 < .25;
    rocks.update(dt, P.pos);
    camVel.copy(camera.position).sub(lastCam).divideScalar(Math.max(dt, 1e-3)); lastCam.copy(camera.position); if (camVel.length() > 900) camVel.copy(P.vel);
    fx.update(dt, camera, camVel); sky.update(camera, P.pos); audio.update(P.alive && state === 'play' ? P.throttle : 0, P.boosting, C.state === 'fight');
    if (P.pos.lengthSq() > 4e6) shift(P.pos.clone());
    if (state === 'play') hud.update(dt, camera); input.end();
  }

  // Compile every shader now so the first explosion does not stutter.
  await progress(.8, '셰이더 준비 중'); quality.start(); rocks.warm(); fx.warm(); C.warm(); ship.set(1, 1, 1, 0); camera.position.set(0, 6, 24); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(); sky.update(camera, P.pos);
  await renderer.compileAsync(scene, camera); pipeline.render(); await new Promise(r => setTimeout(r, 60)); C.hideAll();
  await progress(.92, '정거장 조명 켜는 중'); enter(true); parkShip(); ST.spawn(true); ST.update(.016, input, false, null); ST.camera(camera, 1); sky.update(camera, ST.pos); ship.group.position.copy(P.pos); await renderer.compileAsync(ST.scene, camera); ST.bake(); pipeline.render(); await new Promise(r => setTimeout(r, 60)); enter(false); resetPlayer(); P.pos.set(0, 0, 0);
  await progress(1, '준비 완료'); $('loading').hidden = true; $('ready').hidden = false; record(); show('menu');

  let prev = performance.now(), acc = 0;
  const frame = now => {
    const ms = now - prev; prev = now; if (state === 'pause') { return; }
    let dt = Math.min(ms / 1000, .05); if (stop > 0) { stop -= dt; dt *= .12; }
    sim(dt); pipeline.render(); quality.frame(ms); if ((acc += ms) > 500) { acc = 0; $('fps').textContent = `${Math.round(quality.fps)} FPS · ${quality.label} · ${Math.round(quality.scale * 100)}%`; }
  };
  if (args.has('test')) window.VRX = { G, C, P, ST, M, ui, save, launch, dock, toSpace, state: () => state, interact, quality, renderer, sim, begin, camera, frame , render: () => pipeline.render(), pipeline, THREE };
  if (!args.has('manual')) renderer.setAnimationLoop(frame); else { sim(.016); pipeline.render(); }
}
boot().catch(err => { console.error(err); $('error').hidden = false; $('error').textContent = `게임을 시작하지 못했습니다.\n최신 버전의 Chrome 또는 Edge에서 다시 열어 주세요.\n\n${err.message}`; });
