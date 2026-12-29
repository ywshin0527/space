import * as THREE from 'three/webgpu';
import { pass, screenUV, float, uniform, vec4, mix } from 'three/tsl';
import { bloom } from 'three/addons/BloomNode.js';
import { V, clamp, lerp, damp, rand, randDir } from './util.js';
import { panelTexture } from './textures.js';
import { createSky, PLANET_DIR } from './sky.js';
import { createAsteroids } from './asteroids.js';
import { createShip } from './ship.js';
import { createFX } from './fx.js';
import { createCombat, sweep } from './combat.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { createQuality } from './quality.js';
import { createHUD } from './hud.js';
import { createStation, createExterior, LOGS } from './station.js';
import { createMissions, level } from './missions.js';
import { region, sideWorld } from './regions.js';
import { createSurface } from './surface.js';
import { createGround } from './ground.js';
import { loadout, evolved, newCore, coreName, ABILITIES, SLOT_KEYS, SUIT_COLORS, shipDef, GUNS } from './gear.js';
import { createUI } from './ui.js';
import { hullMaterial, loft, merge } from './ship.js';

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

  await progress(.15, '우주와 행성 생성 중'); await document.fonts.load('62px Michroma').catch(() => {});
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, .5, 45000);
  const sky = createSky(renderer, scene);
  await progress(.4, '소행성 지대 생성 중');
  const rocks = createAsteroids(scene, 900);
  await progress(.6, '우주선 조립 중'); const panel = panelTexture();
  const fx = createFX(scene, rocks.material), audio = createAudio(), input = createInput(canvas);

  let store = {}; try { store = JSON.parse(localStorage.getItem('vrx.save') || '{}'); } catch { /* start fresh */ }
  const save = { credits: 0, best: 0, ore: 0, done: 0, up: {}, logs: [], met: false, flown: false, region: 0, opened: 0, frags: Math.min(3, store.done || 0), rd: 0, sides: 0, galaxy: 0, diff: 1, ship: 0, ships: [0], protos: [], shipName: '', arc: false, evos: [], evo: {}, cores: [], core: {}, abil: ['BLINK', 'MIRROR'], slots: ['BLINK', 'MIRROR'], guns: [0], gun: 0, suit: {}, suitColor: 0, codex: [], goods: {}, drones: 0, droneT: 0, ...store }, persist = () => localStorage.setItem('vrx.save', JSON.stringify(save));

  const P = { pos: V(), vel: V(), q: new THREE.Quaternion(), fwd: V(0, 0, -1), right: V(1, 0, 0), up: V(0, 1, 0), yaw: 0, pitch: 0, bank: 0 };
  for (const k in save.core) { save.core[k] = save.cores.find(c => c.id === save.core[k].id); if (!save.core[k]) delete save.core[k]; }
  const lvl = k => save.up[k] || 0, sl = k => save.suit[k] || 0, boon = () => 1 + save.galaxy * .25, shipName = () => save.shipName || shipDef(save).id;
  let here = region(save.region), ship, shipKey = '';
  const buildShip = () => { const d = shipDef(save), k = `${save.ship}|${d.id}|${shipName()}`; if (k === shipKey) return; shipKey = k; const old = ship; ship = createShip(panel, d.kind, shipName(), d.paint); ship.group.traverse(o => { if (o.isMesh) o.frustumCulled = false; }); (old ? old.group.parent : scene).add(ship.group); if (old) { ship.group.position.copy(old.group.position); ship.group.quaternion.copy(old.group.quaternion); old.group.removeFromParent(); old.group.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); } };
  buildShip();
  const resetPlayer = () => { const D = shipDef(save); G.guns = loadout(save); Object.assign(P, { hullMax: Math.round((100 + lvl('hull') * 25) * D.hull), shieldMax: Math.round((100 + lvl('shield') * 20) * D.shield), speedK: (1 + lvl('engine') * .08) * D.speed, dmgK: (1 + lvl('power') * .12) * D.dmg * boon(), coolK: 1 + lvl('cooling') * .14, missileMax: Math.round((6 + lvl('missile') * 2) * D.missiles), cds: {}, chrono: 0, ghost: 0, wing: 0, alive: true, hull: 100, shield: 100, boost: 100, heat: 0, over: false, cd: 0, mz: 0, weapon: 0, missiles: 6, mcd: 0, mload: 0, mirror: 0, hitFlash: 0, hurtFlash: 0, sinceHit: 9, cargo: 0, cargoMax: Math.round((40 + lvl('cargo') * 20) * D.cargo), target: null, lead: null, roll: 0, boosting: 0, throttle: 0, turnX: 0, turnY: 0 }); P.hull = P.hullMax; P.shield = P.shieldMax; P.missiles = P.missileMax; P.vel.set(0, 0, 0); P.yaw = P.pitch = P.bank = 0; };
  let trauma = 0, stop = 0, state = 'menu', time = 0, deadT = 0, hintT = 0, launchT = 0, busy = false;
  const G = { scene, fx, audio, rocks, panel, player: P, input, save, shake: v => { trauma = Math.min(1, trauma + v); }, hitstop: v => { stop = v; }, hitmark: (s, k) => hud.hit(s, k), showOre: false, stationPos: V(0, 0, 5000) };
  G.guns = []; G.station = () => here.station; G.shipName = shipName; G.abils = () => save.slots.slice(0, shipDef(save).slots).map(id => [id, ABILITIES[id].cd]); Object.defineProperty(G, 'diff', { get: () => save.diff }); resetPlayer();
  G.rustMat = hullMaterial(panel, { base: [.20, .13, .09], second: [.03, .025, .02], accent: [0, 0, 0], metal: .5, rough: .35, scale: .13 });
  const C = G.combat = createCombat(G), hud = createHUD(G);
  await progress(.7, '정거장 건설 중');
  const ST = createStation(renderer, sky, panel), EX = createExterior(panel); scene.add(EX.group); if (save.region) ST.setName(here.station);
  const say = (a, b) => ui.say(a, b), ui = createUI(G, { opened: () => { input.enabled = false; input.reset(); }, closed: () => { input.enabled = state === 'station'; persist(); }, sound: k => audio[k](), fitted: rebuilt => { if (rebuilt) buildShip(); resetPlayer(); paintSuit(); persist(); if (rebuilt) { shipLabel(); parkShip(); renderer.compileAsync(ST.scene, camera); } audio.lock(); }, travel: i => travel(i), jump: () => jump(), accept: o => { M.accept(o); audio.wave(); say('NOVA', o.type === 'story' ? `좋아요. 격납고로 가서 ${shipName()}에 탑승하세요. 제가 길을 안내할게요.` : o.type === 'gate' ? '관문 강하라니, 드디어네요. 무기고에서 광선총도 확인하고 출발하세요.' : `"${o.title}" 의뢰를 받았습니다. 격납고에서 출항하세요.`); }, bought: () => { audio.buy(); resetPlayer(); persist(); } });
  const M = G.missions = createMissions(G, { say, sound: k => audio[k](), earn: v => { save.credits += Math.round(v * boon()); persist(); }, station: () => here.station, core: c => gotCore(c) });
  const gotCore = c => { save.cores.push(c); if (save.cores.length > 12) { const i = save.cores.reduce((m, x, k) => Object.values(save.core).includes(x) ? m : m < 0 || x.mk < save.cores[m].mk ? k : m, -1); if (i >= 0) save.cores.splice(i, 1); } persist(); hud.banner(coreName(c), '새 코어 발견 · 무기고에서 장착할 수 있습니다', 3400); audio.pickup(); };
  const paintSuit = () => { for (const h of [ST.hero, GR?.hero]) h?.own.accent.color.setRGB(...SUIT_COLORS[save.suitColor][1]); }, shipLabel = () => { SPOT.ship[0] = shipName(); ST.points.find(p => p.id === 'ship').label = `${shipName()} 탑승`; };
  let SF = null, GR = null, padGear = null;
  const enter = where => { const s = where === 'station' ? ST.scene : where === 'surface' ? SF.scene : scene; if (where !== 'surface') s.add(sky.group); s.add(ship.group); scenePass.scene = s; };

  // ---- Post processing and automatic quality
  const scenePass = pass(scene, camera), col = scenePass.getTextureNode('output'), glow = bloom(col, .42, .55, 1.0), warp = uniform(0);
  const d = screenUV.sub(.5), vig = float(1).sub(d.dot(d).mul(1.05));
  const pipeline = new THREE.RenderPipeline(renderer); pipeline.outputNode = vec4(col.rgb.add(glow.rgb).mul(vig).mul(mix(float(1), float(1.12), warp)), 1);
  let curShadow = -1, tierNow = null;
  const surfTier = () => { if (!SF || !tierNow) return; const T = tierNow; for (const k of [SF.fx.glow, SF.fx.fire, SF.fx.spark]) k.limit = T.particles; SF.sun.castShadow = T.shadow > 0; if (T.shadow && SF.sun.shadow.mapSize.x !== T.shadow) { SF.sun.shadow.mapSize.set(T.shadow, T.shadow); SF.sun.shadow.map?.setSize?.(T.shadow, T.shadow); } };
  const quality = createQuality((T, scale) => {
    tierNow = T; surfTier();
    renderer.setPixelRatio(scale); glow.setResolutionScale(T.bloom); for (const s of [fx.glow, fx.fire, fx.spark]) s.limit = T.particles;
    rocks.active = Math.floor(rocks.list.length * T.rocks); rocks.lodBias = T.lod;
    if (curShadow !== T.shadow) { curShadow = T.shadow; sky.light.castShadow = T.shadow > 0; if (T.shadow) { sky.light.shadow.mapSize.set(T.shadow, T.shadow); sky.light.shadow.map?.setSize?.(T.shadow, T.shadow); ST.sun.shadow.mapSize.set(T.shadow, T.shadow); ST.sun.shadow.map?.setSize?.(T.shadow, T.shadow); } ST.sun.castShadow = T.shadow > 0; }
  }, { touch: input.touch, webgpu });
  $('engine').textContent = webgpu ? 'WebGPU' : 'WebGL2'; $('q').value = quality.mode; $('q').onchange = e => quality.setMode(e.target.value);
  $('diff').value = String(save.diff); $('diff').onchange = e => { save.diff = +e.target.value; persist(); };
  const muteLabel = () => $('mute').textContent = audio.muted ? '소리 꺼짐' : '소리 켜짐'; muteLabel(); $('mute').onclick = () => { audio.init(); audio.toggle(); muteLabel(); };
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
  document.body.classList.toggle('istouch', input.touch);

  // ---- Player
  const t = V(), u = V(), w = V(), q = new THREE.Quaternion(), e = new THREE.Euler(), aimDir = V(0, 0, -1), camQ = new THREE.Quaternion(), camPos = V(), camVel = V(), lastCam = V(), shotVel = V();
  let fov = 62, fpv = false, zoom = 0;
  P.hurt = (dmg, at) => {
    if (!P.alive || state !== 'play') return; dmg *= save.diff; P.sinceHit = 0; const sh = P.shield > 0; let left = dmg;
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
    audio.blink(); if (P.ghost > 0) { fx.explode(P.pos, V(), 10); audio.explosion(.8); C.splash(P.pos, 110, 160 * P.dmgK); }
    u.set(Math.abs(input.moveX) > .4 ? Math.sign(input.moveX) : 0, 0, 0); u.lengthSq() ? u.applyQuaternion(P.q) : u.copy(P.fwd);
    let dist = 95; for (const a of rocks.near) { const k = sweep(P.pos, t.copy(u).multiplyScalar(dist), a.pos, a.r + 9); if (k >= 0) dist *= Math.max(0, k); }
    for (let i = 0; i < 16; i++) fx.glow.add(t.copy(P.pos).addScaledVector(u, dist * i / 16), null, .3 + i * .014, 3.5, .6, .4, 1.5, 5);
    fx.ring.add(P.pos, null, .4, 3, 17, .7, 1.8, 5); P.pos.addScaledVector(u, dist); fx.ring.add(P.pos, P.vel, .4, 15, 4, .7, 1.8, 5); fx.flash(P.pos, 0x66aaff, 5000); zoom = 1; G.shake(.25);
  }
  const cast = { BLINK: blink, MIRROR() { P.mirror = 2.6; audio.mirror(); fx.ring.add(P.pos, P.vel, .5, 4, 14, .5, 1.6, 4); }, CHRONO() { P.chrono = 4; audio.mirror(); fx.ring.add(P.pos, P.vel, .9, 5, 160, 1.6, 1.2, 3); }, GHOST() { P.ghost = 4; audio.blink(); fx.ring.add(P.pos, P.vel, .5, 14, 3, 1.4, .6, 3); }, WINGMAN() { P.wing = 15; audio.wave(); } };
  const ability = i => { const a = G.abils()[i]; if (!a) return; if (P.cds[a[0]] > 0) return audio.deny(); P.cds[a[0]] = a[1]; cast[a[0]](); };
  const wingG = merge([loft([[-1.6, .05, .04, 0, 2], [-.6, .3, .2, 0, 3], [.8, .34, .24, 0, 3], [1.3, .2, .16, 0, 3]], 18), new THREE.BoxGeometry(3, .06, .7).translate(0, 0, .5), new THREE.BoxGeometry(.06, .7, .6).translate(0, .3, .8)]), wingM = hullMaterial(panel, { base: [.7, .71, .73], second: [.04, .04, .05], accent: [.02, .3, .7], metal: .4, scale: .6 }), wings = [-1, 1].map(k => { const m = new THREE.Mesh(wingG, wingM); m.k = k; m.cd = 0; m.frustumCulled = false; scene.add(m); return m; });
  const wingmen = dt => { P.wing -= dt; for (const m of wings) { m.visible = P.wing > 0 && P.alive; if (!m.visible) continue; const a = time * 1.6 + m.k; m.position.copy(P.pos).addScaledVector(P.right, m.k * 15 + Math.sin(a) * 2).addScaledVector(P.up, 3 + Math.cos(a) * 2).addScaledVector(P.fwd, 2); const en = C.enemies.reduce((b, x) => { const d = x.pos.distanceTo(P.pos); return d < 520 && (!b || d < b.d) ? { x, d } : b; }, null); m.quaternion.copy(P.q); if (!en) continue; const v = t.copy(en.x.pos).addScaledVector(en.x.vel, en.d / 850).sub(m.position).normalize().clone(); m.lookAt(u.copy(m.position).sub(v)); if ((m.cd -= dt * (P.chrono > 0 ? 2 : 1)) <= 0) { m.cd = .2; C.shoot({ pos: m.position.clone(), vel: v.multiplyScalar(850), w: .22, len: 5, color: [1, 6, 4], dmg: 9 * P.dmgK, W: { vsShield: 1, vsHull: 1, rock: 1 } }); } } };

  function fly(dt) {
    const I = input, [lx, ly] = I.takeLook(), rollIn = (I.down('KeyQ') ? 1 : 0) - (I.down('KeyE') ? 1 : 0);
    P.turnX = clamp(P.turnX + lx, -.9, .9); P.turnY = clamp(P.turnY + ly, -.9, .9);
    const boost = I.down('ShiftLeft') && P.boost > 1 && !P.boostLock; P.boosting = damp(P.boosting, boost ? 1 : 0, 6, dt);
    if (boost) { P.boost -= 24 * dt; if (P.boost <= 1) P.boostLock = true; } else { P.boost = Math.min(100, P.boost + (here.rule === 'ice' ? 9 : 17) * dt); if (P.boost > 25) P.boostLock = false; }
    const agility = 1 - P.boosting * .35; { // spend the dragged angle smoothly, within the ship's turn rate
      const k = 1 - Math.exp(-11 * dt), cap = 2.7 * agility * dt, dx = clamp(P.turnX * k, -cap, cap), dy = clamp(P.turnY * k, -cap, cap); P.turnX -= dx; P.turnY -= dy; P.yaw = damp(P.yaw, -dx / Math.max(dt, 1e-3), 22, dt); P.pitch = damp(P.pitch, -dy / Math.max(dt, 1e-3), 22, dt); } P.roll = damp(P.roll, rollIn * 2.4, 6, dt);
    // Gently level the horizon so new pilots never get lost
    let level = 0; if (!rollIn && Math.abs(P.fwd.y) < .8) level = -Math.atan2(P.right.y, P.up.y) * .55 * (1 - Math.abs(P.fwd.y));
    q.setFromEuler(e.set(P.pitch * dt, P.yaw * dt, (P.roll + level) * dt, 'YXZ')); P.q.multiply(q).normalize();
    P.fwd.set(0, 0, -1).applyQuaternion(P.q); P.right.set(1, 0, 0).applyQuaternion(P.q); P.up.set(0, 1, 0).applyQuaternion(P.q);
    const strafe = I.moveX, my = I.moveY, th = my < -.2 ? -.35 : boost ? 1 : Math.max(.12, my);
    P.throttle = damp(P.throttle, Math.max(0, th), 5, dt);
    t.copy(P.fwd).multiplyScalar((th * 125 + P.boosting * 190) * P.speedK).addScaledVector(P.right, strafe * 62); P.vel.lerp(t, 1 - Math.exp(-(my < -.2 ? 2.6 : 1.9) * dt)); P.pos.addScaledVector(P.vel, dt); if (here.rule === 'gravity') P.pos.addScaledVector(PLANET_DIR, 13 * dt);
    P.bank = damp(P.bank, clamp(P.yaw * .42 - strafe * .4, -.9, .9), 5, dt);

    for (const a of rocks.near) {
      const R = a.r * .93 + 4.2; u.copy(P.pos).sub(a.pos); const d = u.length(); if (d >= R) continue; u.divideScalar(d || 1); P.pos.copy(a.pos).addScaledVector(u, R);
      const vn = P.vel.dot(u); if (vn < 0) { P.vel.addScaledVector(u, -vn * 1.5); if (vn < -28) { P.hurt(clamp(-vn * .16, 5, 45), a.pos); audio.rock(.8); fx.sparks(t.copy(P.pos).addScaledVector(u, -4), 14, 40, 8, 4, 1.5); } a.vel.addScaledVector(u, vn * 12 / (12 + a.r * a.r)); }
    }
    P.sinceHit += dt; if (P.sinceHit > 3.5) P.shield = Math.min(P.shieldMax, P.shield + (here.rule === 'silence' ? 8 : 16) * dt * P.shieldMax / 100);
    for (const k in P.cds) P.cds[k] -= dt; P.chrono -= dt; P.ghost -= dt; P.mirror = Math.max(0, P.mirror - dt); if (P.missiles < P.missileMax && (P.mload += dt) > 7) { P.mload = 0; P.missiles++; }

    SLOT_KEYS.forEach(([k], i) => { if (I.pressed(k)) ability(i); });
    G.guns.forEach((_, i) => { if (I.pressed(`Digit${i + 1}`)) P.weapon = i; }); if (I.pressed('Swap')) P.weapon = (P.weapon + 1) % G.guns.length; if (I.pressed('KeyV')) fpv = !fpv; if (I.pressed('KeyM')) { audio.toggle(); muteLabel(); } if (I.pressed('KeyP')) document.body.classList.toggle('showfps');
  }

  function weapons(dt) {
    const W = G.guns[P.weapon] || G.guns[0], m = Math.min(innerWidth, innerHeight) * .40;
    t.set(input.aimX * m / (innerWidth / 2), -input.aimY * m / (innerHeight / 2), .5).unproject(camera).sub(camera.position).normalize(); aimDir.copy(t);
    let best = .972, tgt = null; for (const en of C.enemies) { u.copy(en.pos).sub(camera.position); const d = u.length(); if (d > 720) continue; const k = u.dot(aimDir) / d; if (k > best) { best = k; tgt = en; } }
    if (tgt && tgt !== P.target) audio.lock(); P.target = tgt; P.lead = null; let point = u.copy(camera.position).addScaledVector(aimDir, 520).clone();
    if (tgt) { let tt = tgt.pos.distanceTo(P.pos) / W.speed; P.lead = tgt.pos.clone().addScaledVector(w.copy(tgt.vel).sub(shotVel.copy(P.vel).multiplyScalar(.35)), tt); const a = w.copy(P.lead).sub(camera.position).normalize().dot(aimDir); if (a > (input.touch ? .975 : .9935)) point = P.lead; } // light aim assist
    P.cd -= dt; P.mcd -= dt; P.heat = Math.max(0, P.heat - dt * (P.over ? .55 : input.fire ? .12 : .5)); if (P.over && P.heat < .05) P.over = false;
    if (input.fire && !P.over) while (P.cd <= 0) {
      P.cd += W.rate; const sneak = P.ghost > 0 ? 3 : 1; P.ghost = 0; const p = ship.muzzles[P.mz++ % 2].clone().applyQuaternion(ship.group.quaternion).add(P.pos), v = point.clone().sub(p).normalize().addScaledVector(randDir(u), W.spread).normalize().multiplyScalar(W.speed).addScaledVector(P.vel, .35);
      for (let k = 0; k < (W.n || 1); k++) C.shoot({ pos: p, vel: k ? v.clone().addScaledVector(randDir(u), W.speed * W.spread) : v, w: W.w, len: W.len, color: W.color, dmg: W.dmg * P.dmgK * sneak, W }); fx.glow.add(p, P.vel, .06, 1.1, 1.7, ...W.color.map(c => c * .8)); if (P.mz % 3 === 0) fx.flash(p, new THREE.Color(...W.color).multiplyScalar(.14), 260); audio[W.snd](); trauma = Math.max(trauma, W.dmg > 100 ? .5 : .13);
      P.heat += W.heat / P.coolK; if (P.heat >= 1) { P.heat = 1; P.over = true; audio.deny(); break; }
    }
    if (P.cd < 0) P.cd = 0;
    if (input.pressed('KeyR')) { if (P.missiles < 1 || P.mcd > 0) audio.deny(); else { P.missiles--; P.mcd = .35; const s = P.missiles % 2, kind = evolved(save, 'missile').kind, K = P.dmgK; for (let i = 0; i < (kind === 'swarm' ? 8 : 1); i++) { const v = w.copy(P.vel).addScaledVector(P.up, -14).addScaledVector(P.right, s ? 26 : -26).addScaledVector(P.fwd, 60); if (kind === 'swarm') v.addScaledVector(randDir(t), 55); C.launch(u.copy(ship.pods[s]).applyQuaternion(P.q).add(P.pos), v, kind === 'swarm' && C.enemies.length ? C.enemies[(i + (tgt ? C.enemies.indexOf(tgt) : 0)) % C.enemies.length] : tgt, kind === 'swarm' ? { dmg: 24 * K, R: 14, quiet: i > 0 } : { dmg: 85 * K, kind }); } } }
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
  C.onClear = n => { const r = 80 + n * 40; save.credits += Math.round(r * boon()); save.best = Math.max(save.best, n); persist(); P.hull = Math.min(P.hullMax, P.hull + 25); hud.banner('SECTOR CLEAR', `+${r}C  선체 일부 수리됨`); audio.clear(); G.showOre = true; };
  C.onKill = en => { save.credits += Math.round(en.T.bounty * boon()); persist(); };
  C.onPickup = k => { audio.pickup(); if (k === 'ore') { if (P.cargo < P.cargoMax) P.cargo++; M.oreGot(); } else { P.hull = Math.min(P.hullMax, P.hull + 8); if (P.missiles < P.missileMax) P.missiles++; } };

  // ---- States: menu -> station -> launch -> play -> station
  const show = s => { const old = state; state = s; const fps = document.body.classList.contains('showfps'); document.body.className = [s === 'menu' ? 'menu' : '', s === 'play' ? 'playing' : '', s === 'station' ? 'station' : '', s === 'ground' ? 'playing ground' : '', s === 'pause' || s === 'over' || s === 'ending' ? 'paused' : '', ['launch', 'descend', 'ascend'].includes(s) ? 'cine' : '', input.touch ? 'istouch' : '', fps ? 'showfps' : ''].join(' '); $('pause').hidden = s !== 'pause'; $('dead').hidden = s !== 'over'; $('ending').hidden = s !== 'ending'; input.enabled = s === 'play' || s === 'station' || s === 'ground'; input.mode = s === 'play' || s === 'ground' ? 'flight' : 'station'; if (old !== s && s === 'play') spaceLoadout(); if (old !== s && s === 'ground') groundLoadout(); if (old !== s) input.reset(); if (s !== 'play') ui.prompt(''); $('sector').textContent = s === 'station' ? `${here.station} STATION` : ['ground', 'descend', 'ascend'].includes(s) && SF?.world ? SF.world.name : here.name; $('cargo').nextElementSibling.textContent = s === 'station' ? '창고 광물' : '광물'; };
  const touchLabels = m => document.querySelectorAll('#touch .fl [data-touch]').forEach(b => { const v = m[b.dataset.touch]; if (v !== undefined) { b.textContent = v; b.classList.toggle('none', !v); } });
  const spaceLoadout = () => { const A = G.abils(), M2 = evolved(save, 'missile').id; hud.loadout(G.guns, [{ key: 'R', name: M2, count: true }, ...A.map(([id], i) => ({ key: SLOT_KEYS[i][1], name: id }))], 'BOOST'); touchLabels({ Space: A[0]?.[0] || '', KeyF: A[1]?.[0] || '', KeyC: A[2]?.[0] || '', KeyX: A[3]?.[0] || '', KeyR: 'MISSILE' }); };
  const groundLoadout = () => { hud.loadout(save.guns.map(i => GUNS[i]), [{ key: 'R', name: '궤도 포격' }, { key: 'F', name: '구르기' }, { key: 'SPACE', name: '제트팩' }], 'O2'); touchLabels({ Space: '점프', KeyF: '구르기', KeyC: '', KeyX: '', KeyR: '포격' }); };
  const record = () => { $('record').textContent = save.met ? `${here.name} · 의뢰 ${save.done}건 완료 · ${save.credits.toLocaleString()}C` : ''; $('start').textContent = save.met ? '이어하기' : '시작하기'; };
  const parkShip = () => { P.pos.copy(ST.PAD); P.q.identity(); P.vel.set(0, 0, 0); P.yaw = P.pitch = P.bank = P.boosting = P.throttle = 0; ship.group.visible = true; ST.gear.visible = true; };
  const SPOT = { board: ['의뢰 게시판', V(0, 1.6, 0)], ship: [shipName(), V(0, 2.4, -47)], hangar: ['우주선 강화', V(-17, 1.8, -34)] };
  const goal = () => !M.cur ? (save.done && !save.up.engine && !Object.keys(save.up).length && save.credits >= 300 ? SPOT.hangar : SPOT.board) : SPOT.ship;
  function toStation(first) { C.reset(); resetPlayer(); parkShip(); enter('station'); shipLabel(); paintSuit(); ST.spawn(first); G.showOre = false; hud.hint(''); hud.clearMarks(); lastCam.copy(camera.position); show('station'); ui.unfade(); }
  function begin() {
    audio.init(); toStation(!save.met);
    if (!save.met) {
      save.met = true; persist(); hud.banner(`${here.station} STATION`, '심우주 관문 정거장', 3800); hintT = 11;
      hud.hint(input.touch ? '왼쪽 조이스틱으로 걷고, 오른쪽 화면을 끌어 둘러보세요' : '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>로 걷고, <kbd>우클릭</kbd>을 누른 채 움직여 둘러보세요');
      say('NOVA', '깨어나셨군요, 조종사님. ORION STATION에 오신 걸 환영합니다. 저는 안내 드론 NOVA예요.'); say('NOVA', '사라진 원정대의 신호가 방금 잡혔어요. 저를 따라 의뢰 게시판으로 가시죠. 천천히 둘러보셔도 좋아요.');
    } else hud.banner(`${here.station} STATION`, '다시 오신 걸 환영합니다');
  }
  function interact(p) {
    if (p.id === 'npc') { const n = p.n; ui.clearTalk(); say(n.name, n.say[n.i++ % n.say.length]); return; }
    if (p.id === 'ship') { if (!save.done && !M.cur) { say('NOVA', '먼저 게시판에서 의뢰를 받아야 해요.'); return; } return launch(); }
    ui.show(p.id); audio.ui();
  }
  function launch() { ui.clearTalk(); hud.hint(''); hud.clearMarks(); resetPlayer(); parkShip(); show('launch'); launchT = 0; ST.hero.root.visible = false; ST.nova.visible = false; ST.gear.visible = false; audio.mirror(); }
  function toSpace(back) { // back: undefined = launching, true/false = returning from a planet
    if (back === undefined && M.cur?.type === 'land') { sky.setPlanet({ world: sideWorld(save.sides), seed: 60 + save.sides * 7, ring: save.sides % 3 === 1 }); skyDirty = true; }
    P.alive = true; enter('space'); ST.nova.visible = true; C.reset(); fx.clear(); P.pos.set(0, 0, 0); P.q.identity(); P.fwd.set(0, 0, -1); camQ.identity(); P.vel.set(0, 0, -150); P.throttle = 1; G.stationPos.set(0, 0, 190); if (back !== undefined) G.stationPos.set(-160, 30, -820); EX.group.position.copy(G.stationPos); rocks.home = { p: G.stationPos, r: 190 };
    back === undefined ? M.launch(G.stationPos) : M.back(back); show('play'); input.lock(); ui.unfade(); hud.objective(M.objective); hud.banner(here.name, back === undefined ? M.cur?.title ?? '자유 비행' : '궤도 복귀');
    if (!save.flown) { save.flown = true; persist(); hintT = 14; hud.hint(input.touch ? '조이스틱을 위로 밀면 전진, 오른쪽을 끌면 회전합니다' : '<kbd>W</kbd> 전진 · <kbd>우클릭</kbd>을 누른 채 움직이면 회전 · <kbd>좌클릭</kbd> 발사'); say('NOVA', '파란 표시를 따라가세요. 빛나는 소행성을 만나면 쏴 보세요. 광물이 나와요.'); }
  }
  // ---- Planet landings
  let skyDirty = false, landT = 0, landK = 0, groundOK = false;
  const applyRegion = () => { here = region(save.region); sky.setRegion(here); rocks.tint.value.set(here.rock); skyDirty = false; };
  const heatWave = (F, k) => { for (let i = 0; i < 4; i++) { randDir(u).multiplyScalar(5); F.fire.add(t.copy(P.pos).addScaledVector(P.fwd, 8).add(u), w.copy(P.fwd).multiplyScalar(-90 * k), .3, 2, 6, 3 * k, 1 * k, .25 * k); } };
  function descend() { ui.clearTalk(); hud.hint(''); hud.clearMarks(); input.unlock(); show('descend'); landT = 0; landK = 0; audio.mirror(); }
  async function touchdown() {
    busy = true; await ui.fade(420, true); const o = M.cur, gate = o?.type === 'gate', wld = gate ? here.world : sideWorld(save.sides), seed = gate ? 900 + save.region : 100 + save.sides, first = !SF;
    await new Promise(r => setTimeout(r, 40)); if (!SF) { SF = createSurface(renderer, panel, rocks.tex, rocks.material); GR = createGround(G, SF, panel, groundApi); padGear = new THREE.Mesh(ST.gear.geometry, ST.gear.material); padGear.castShadow = true; SF.scene.add(padGear); paintSuit(); surfTier(); }
    SF.build(wld, seed, gate); GR.reset(); GR.hide(); enter('surface'); padGear.position.set(SF.ship.x, SF.ship.y, SF.ship.z + 52); padGear.visible = false; ship.group.visible = false; SF.bake(); ship.group.visible = true;
    if (first) { SF.warm(); GR.warm(); padGear.visible = true; camera.position.set(0, SF.ship.y + 12, 30); camera.lookAt(0, SF.ship.y, 0); camera.updateMatrixWorld(); await renderer.compileAsync(SF.scene, camera); pipeline.render(); await new Promise(r => setTimeout(r, 40)); SF.unwarm(); padGear.visible = false; }
    GR.start(1 + (save.region + save.galaxy * 6) * 2 + (gate ? 1 : 0), { gun: save.guns.includes(save.gun) ? save.gun : 0, hpMax: 100 + sl('armor') * 20, shieldMax: 60 + sl('shield') * 15, dmgK: (1 + sl('power') * .12) * boon(), jetK: 1 + sl('jet') * .2, o2K: 1 + sl('oxygen') * .2 });
    landK = 1; landT = 0; busy = false; show('descend'); ui.unfade(); audio.blink();
  }
  function discover() {
    const wld = SF.world; if (save.codex.some(c => c.n === wld.name)) return hud.banner(wld.name, wld.note || '');
    save.codex.push({ n: wld.name, d: 1, r: save.region }); save.credits += 200; persist(); hud.banner(wld.name, 'FIRST DISCOVERY · 최초 발견 +200C', 4600); audio.clear();
  }
  const groundApi = {
    hurtFrom: p => hud.hurtFrom(p), hit: (a, b) => hud.hit(a, b), say, banner: (a, b) => hud.banner(a, b, 3600), jet: on => { if (on) jetOn = .06; }, down: () => hud.banner('SIGNAL LOST', '비상 회수 중입니다'),
    kill: v => { save.credits += Math.round(v * boon()); persist(); }, relic: left => { const c = Math.round(120 * boon()); save.credits += c; persist(); hud.banner(`유물 확보 ${3 - left}/3`, `+${c}C`); if (!left) say('NOVA', '유물을 모두 찾았어요! 우주선으로 돌아오세요.'); },
    bossDown: n => { gotCore(newCore(level(save) + 3)); hud.banner(`${n} 격파`, '관문이 응답합니다', 4200); say('NOVA', '해냈어요! 이제 관문 앞에 서서 가동하세요.'); }, gate: () => { hud.banner('GATE ONLINE', '다음 지역으로 가는 길이 열렸습니다', 4600); say('NOVA', '관문이 열렸습니다. 우주선으로 돌아가 문을 통과하세요!'); },
  };
  function takeoff() { groundOK = GR.done; save.gun = GR.P.gun; persist(); ui.clearTalk(); hud.hint(''); hud.clearMarks(); input.unlock(); GR.hero.root.visible = false; padGear.visible = false; show('ascend'); landT = 0; audio.mirror(); }
  async function leavePlanet() {
    busy = true; const gated = GR.gateOpen; await ui.fade(420, true); GR.hide(); SF.fx.clear();
    if (gated) return passGate(); const o = M.cur; if (groundOK && o?.type === 'land') save.sides++; persist(); toSpace(groundOK); busy = false;
  }
  function passGate() {
    const o = M.cur, last = save.region === 5; if (save.region === save.opened) { save.opened++; save.frags = 0; } save.region++; save.rd = 0; save.done++; const pay = Math.round((o?.pay || 0) * boon()); save.credits += pay; M.done(); applyRegion(); ST.setName(here.station); persist();
    toSpace(true); hud.banner(here.name, `새로운 지역 진입  +${pay.toLocaleString()}C`, 5200); audio.clear(); if (here.note) say('NOVA', `${here.name}에 들어왔어요. ${here.note}.`); say('NOVA', `${here.station} STATION의 신호가 잡힙니다. 먼저 들러서 정비하죠.`); busy = false;
    if (last && !save.ended) { save.ended = true; persist(); input.unlock(); $('ending-stats').textContent = `의뢰 ${save.done}건 · 발견한 행성 ${save.codex.length}개 · ${shipName()}`; show('ending'); }
  }
  $('onward').onclick = () => { show('play'); input.lock(); };
  async function travel(i) { if (busy) return; busy = true; await ui.fade(420, true); save.region = i; save.rd = 0; persist(); applyRegion(); ST.setName(here.station); toStation(false); ST.bake(); hud.banner(here.name, `${here.station} STATION 도착`, 3600); audio.blink(); busy = false; }
  async function jump() { save.galaxy++; Object.assign(save, { credits: 0, ore: 0, up: {}, suit: {}, opened: 0, frags: 0, rd: 0, goods: {} }); await travel(0); hud.banner(`${save.galaxy + 1}번째 은하`, '보상과 피해가 영원히 25% 늘었습니다', 5000); }

  function shakeCam(dt) { trauma = Math.max(0, trauma - dt * 1.5); const k = trauma * trauma, n = time * 38; camera.quaternion.multiply(q.setFromEuler(e.set((Math.sin(n) + Math.sin(n * 1.7)) * .013 * k, (Math.sin(n * 1.3 + 2) + Math.sin(n * .7)) * .013 * k, Math.sin(n * 1.1 + 4) * .03 * k))); camera.updateMatrixWorld(); }
  const setFov = f => { if (Math.abs(camera.fov - f) > .05) { camera.fov = f; camera.updateProjectionMatrix(); } };
  function simPlanet(dt) {
    let boost = 0;
    if (state === 'ground') {
      if (input.pressed('Swap')) GR.cycle(1); GUNS.forEach((_, i) => { if (input.pressed(`Digit${i + 1}`) && save.guns[i] !== undefined) while (GR.P.gun !== save.guns[i]) GR.cycle(1); });
      GR.update(dt, input, camera, input.enabled); GR.camera(camera, dt); shakeCam(dt); P.throttle = 0; jetOn -= dt; for (const j of SF.jets ??= mountJets(GR.hero.root)) { j.visible = jetOn > 0; j.scale.setScalar(rand(.7, 1.15)); }
      ui.prompt(GR.near?.label ?? ''); hud.objective(GR.objective); hud.ground(dt, camera, GR, { pos: t.copy(SF.ship).setY(SF.ship.y + 5).clone(), name: shipName() }); if (GR.near && input.pressed('KeyE')) takeoff();
      if (input.pressed('KeyM')) { audio.toggle(); muteLabel(); } if (input.pressed('KeyP')) document.body.classList.toggle('showfps');
    } else if (state === 'descend') { // falling out of the sky, then a braking burn
      landT += dt; const k = clamp(landT / 5.6, 0, 1), h = 300 * (1 - k) ** 2.6, base = u.copy(SF.ship).setY(SF.ship.y + 2.55).clone(); P.pos.copy(base).add(t.set(0, h, h * 1.5)); P.vel.set(0, -h, -h * 1.5).multiplyScalar(.5); P.q.setFromEuler(e.set(-.32 * smoothK(h / 90) + .1 * smoothK((60 - h) / 60) * smoothK(h / 8), 0, Math.sin(landT * 1.3) * .08 * smoothK(h / 60))); P.fwd.set(0, 0, -1).applyQuaternion(P.q); P.throttle = k < .97 ? .5 + .6 * smoothK((80 - h) / 80) : 0; if (h > 45) heatWave(SF.fx, clamp((h - 45) / 160, 0, 1)); padGear.visible = h < 6;
      if (h < 24 && h > .15) for (let i = 0; i < 3; i++) { const a = rand(6.28); SF.fx.fire.add(t.set(P.pos.x + Math.cos(a) * 3, SF.height(P.pos.x, P.pos.z) + .5, P.pos.z + Math.sin(a) * 3), w.set(Math.cos(a) * 17, 2, Math.sin(a) * 17), .9, 1.5, 6, .22, .18, .14); } G.shake(dt * (h > 40 ? 1.7 : .9));
      camera.position.set(base.x + 21, 0, base.z + 30); camera.position.y = Math.max(SF.height(camera.position.x, camera.position.z) + 3, base.y + 2.5); camera.lookAt(t.copy(P.pos).lerp(base, .1)); setFov(56); shakeCam(dt); if (landT > 6.4) { P.pos.copy(base); P.q.identity(); padGear.visible = true; GR.disembark(); fov = 62; GR.camera(camera, 1); show('ground'); input.lock(); discover(); hintT = 12; hud.hint(input.touch ? '조이스틱으로 걷고, FIRE로 광선총을 쏩니다. 점프를 누르고 있으면 제트팩' : '<kbd>좌클릭</kbd> 광선총 · <kbd>우클릭</kbd>을 누른 채 움직여 회전 · <kbd>SPACE</kbd> 길게 제트팩'); say('NOVA', GR && SF.gateRun ? '착륙했어요. 고대 첨탑 세 개를 깨우면 관문의 수호자가 깨어날 거예요.' : `착륙했어요. 유물 세 개의 위치를 표시했습니다. ${SF.world.note || ''}`); }
    } else { // ascend
      landT += dt; const base = u.copy(SF.ship).setY(SF.ship.y + 2.55).clone(), up = clamp(landT / 2.6, 0, 1), rise = up * up * (3 - 2 * up), go = Math.max(0, landT - 2.6); let end = 2.3;
      if (GR.gateOpen) { const g = SF.gate.position, from = t.copy(base).setY(g.y + 4), dir = w.copy(g).sub(from), L = dir.length(); dir.normalize(); P.pos.copy(base).lerp(from, rise).addScaledVector(dir, Math.min(1.15, (go / 2.5) ** 2.2) * L); const yaw = Math.atan2(-dir.x, -dir.z); P.q.setFromEuler(e.set(go > 0 ? Math.asin(clamp(dir.y, -1, 1)) : 0, yaw * rise, 0, 'YXZ')); end = 2.62; SF.U.portal.value = 1 + go * .5; }
      else { P.pos.copy(base).add(t.set(0, 26 * rise + go * go * 46, -go * go * 34)); P.q.setFromEuler(e.set(.75 * smoothK(go / 1.4), 0, 0)); }
      P.fwd.set(0, 0, -1).applyQuaternion(P.q); P.throttle = .5 + rise * .6; boost = clamp(go, 0, 1); if (landT < 1.3) for (let i = 0; i < 3; i++) { const a = rand(6.28); SF.fx.fire.add(t.set(base.x + Math.cos(a) * 3, base.y - 2, base.z + Math.sin(a) * 3), w.set(Math.cos(a) * 18, 2, Math.sin(a) * 18), .9, 1.5, 6, .22, .18, .14); }
      G.shake(dt * 1.7); camera.position.copy(P.pos).addScaledVector(P.fwd, -(25 + go * 9)).add(t.set(9 * (1 - Math.min(1, go)), 6, 0)); camera.position.y = Math.max(camera.position.y, SF.height(camera.position.x, camera.position.z) + 2); camera.lookAt(t.copy(P.pos).addScaledVector(P.fwd, 12)); setFov(60 + boost * 16); shakeCam(dt); if (go > end - .4 && !busy) leavePlanet();
    }
    if (scenePass.scene !== SF.scene) { input.end(); return; }
    ship.group.position.copy(P.pos); ship.group.quaternion.copy(P.q); ship.set(P.throttle + boost * .4, 0, 0, time); camVel.copy(camera.position).sub(lastCam).divideScalar(Math.max(dt, 1e-3)); lastCam.copy(camera.position); if (camVel.length() > 900) camVel.set(0, 0, 0); SF.update(dt, camera, state === 'ground' ? GR.P.pos : t.copy(P.pos).setY(Math.max(SF.ship.y, P.pos.y - 30)).clone(), camVel); audio.update(P.throttle, boost, state === 'ground' && GR.combat); input.end();
  }
  const smoothK = x => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k); };
  function simEntry(dt) { // the last seconds in space before the atmosphere
    landT += dt; const k = clamp(landT / 2.6, 0, 1); q.setFromUnitVectors(t.set(0, 0, -1), PLANET_DIR); P.q.slerp(q, 1 - Math.exp(-2.4 * dt)); P.fwd.set(0, 0, -1).applyQuaternion(P.q); P.right.set(1, 0, 0).applyQuaternion(P.q); P.up.set(0, 1, 0).applyQuaternion(P.q); P.vel.copy(P.fwd).multiplyScalar(120 + k * 260); P.pos.addScaledVector(P.vel, dt); P.throttle = 1; P.boosting = k; if (k > .3) { heatWave(fx, (k - .3) * 1.5); G.shake(dt * 2.4 * k); } chase(dt); if (landT > 2.3 && !busy) touchdown();
  }
  async function dock() {
    if (busy) return; busy = true; audio.blink(); P.alive = true; show('launch'); launchT = -99; input.unlock(); await ui.fade(); const o = M.dock(), ore = P.cargo; save.ore += ore; let frag = false; if (o) { o.pay = Math.round(o.pay * boon()); save.credits += o.pay; save.done++; save.rd++; if (save.region === save.opened && save.frags < 3) { save.frags++; frag = true; } if (o.type === 'land') gotCore(newCore(o.lv)); } persist(); if (skyDirty) applyRegion(); toStation(false); busy = false;
    if (o) { hud.banner('MISSION COMPLETE', `${o.title}  +${o.pay.toLocaleString()}C`, 4200); audio.clear(); if (o.type === 'story') { say('NOVA', '블랙박스를 해독했어요. 원정대는 KRONOS-4의 거대한 문을 찾아냈습니다. 문의 좌표는 세 조각으로 나뉘어 있고, 방금 첫 조각을 얻었어요.'); say('NOVA', '보상 500C로 오른쪽 단말기에서 우주선을 강화해 보세요. 게시판에는 새 의뢰가 들어왔습니다.'); } else if (frag) say('NOVA', save.frags < 3 ? `관문 좌표 조각을 얻었어요. ${save.frags}/3입니다.` : `좌표가 완성됐어요! 게시판에 ${here.world.name} 강하 의뢰가 올라왔습니다.`); }
    if (ore) say('NOVA', `광물 ${ore}개를 창고로 옮겼습니다. 거래소에서 팔 수 있어요.`);
  }
  const pause = () => { if ((state === 'play' && P.alive) || state === 'station' || state === 'ground') { back = state; ui.close(); show('pause'); audio.suspend(); input.unlock(); } }, resume = () => { audio.resume(); show(back); if (back !== 'station') input.lock(); }; let back = 'station';
  input.onUnlock = () => { if (state === 'play' || state === 'ground') pause(); }; $('start').onclick = begin; $('resume').onclick = resume; $('retry').onclick = async () => { await ui.fade(); if (skyDirty) applyRegion(); toStation(false); say('NOVA', '다행이에요, 비상 탈출이 성공했어요. 우주선은 새로 조립해 두었습니다.'); };
  $('home').onclick = async () => { audio.resume(); if (back !== 'station') { M.fail(); await ui.fade(); GR?.hide(); if (skyDirty) applyRegion(); toStation(false); } else resume(); };
  $('prompt').onclick = () => input.press('KeyE'); $('menu-btn').onclick = pause;
  addEventListener('keydown', ev => { if (ev.code === 'Escape' && !input.locked) { if (state === 'play' || state === 'station' || state === 'ground') pause(); else if (state === 'pause') resume(); } }); document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

  function shift(o) { P.pos.sub(o); lastCam.sub(o); camera.position.sub(o); rocks.shift(o); fx.shift(o); C.shift(o); hud.shift(o); if (P.lead) P.lead.sub(o); G.stationPos.sub(o); M.shift(o); }

  function flightExtras(dt) {
    const d = P.pos.distanceTo(G.stationPos), can = d < 215 && time > 0 && C.state !== 'fight' && (M.stage === 'home' || P.vel.dot(u.copy(G.stationPos).sub(P.pos)) > 0 || M.cur === null);
    const low = M.stage === 'orbit' && M.way.distanceTo(P.pos) < 260;
    ui.prompt(can ? `${here.station} STATION 도킹` : low ? `${M.cur.type === 'gate' ? here.world.name : sideWorld(save.sides).name}에 강하` : ''); if ((can || low) && input.pressed('KeyE')) can ? dock() : descend();
    if (d < 118) { u.copy(P.pos).sub(G.stationPos).normalize(); P.pos.copy(G.stationPos).addScaledVector(u, 118); const vn = P.vel.dot(u); if (vn < 0) P.vel.addScaledVector(u, -vn * 1.3); }
  }
  function simStation(dt) {
    if (state === 'station') {
      const g = goal(); if (ST.update(dt, input, input.enabled, g[1])) audio.step(); if (ST.jet && Math.random() < .5) audio.jet(); ST.camera(camera, dt);
      if (ST.jet) for (const s of [-1, 1]) sfxJet(s); ui.prompt(ST.near?.label ?? ''); jetOn -= dt; for (const j of jets) { j.visible = jetOn > 0; j.scale.setScalar(rand(.7, 1.15)); } if (ST.near && input.pressed('KeyE')) interact(ST.near);
      ST.logs.forEach((l, i) => { l.visible = !save.logs.includes(i); if (l.visible && l.position.distanceTo(u.copy(ST.pos).setY(ST.pos.y + 1)) < 1.5) { save.logs.push(i); save.credits += 100; persist(); audio.clear(); ui.clearTalk(); say(...LOGS[i]); hud.banner(`기록 발견 ${save.logs.length}/5`, '+100C'); if (save.logs.length === 5) { save.credits += 1000; persist(); say('NOVA', '원정대의 기록을 모두 찾으셨네요! 보너스 1,000C를 드릴게요.'); } } });
      hud.objective(M.cur ? `${shipName()}에 탑승해 출항하세요` : save.done ? '의뢰를 고르거나 장비를 강화하세요' : '의뢰 게시판으로 가세요');
      hud.station(camera, ST.pos, g[1], g[0], ST.fuel); if (input.pressed('KeyM')) { audio.toggle(); muteLabel(); } if (input.pressed('KeyP')) document.body.classList.toggle('showfps');
    } else {
      launchT += dt; const a = Math.min(1, launchT / 1.5), k = Math.max(0, launchT - 1.5); P.pos.set(0, 2.55 + a * a * (3 - 2 * a) * 3.6, -52 - 14 * k * k * (1 + k * 1.6)); P.throttle = clamp(launchT * .4 + k, 0, 1.3); P.boosting = clamp(k, 0, 1); P.vel.set(0, 0, -k * 40);
      camera.position.set(7.5 - k * 2.5, 3.2 + a * 2.2, -31 - k * 7); camera.lookAt(u.copy(P.pos).add(t.set(0, .5, -3))); camera.fov = 58 + k * 9; camera.updateProjectionMatrix(); camera.quaternion.multiply(q.setFromEuler(e.set(Math.sin(time * 47) * .004 * a, Math.sin(time * 39) * .004 * a, 0))); camera.updateMatrixWorld();
      if (k > 1.15 && !busy) { busy = true; ui.fade(300).then(() => { busy = false; fov = 75; toSpace(); }); }
    }
    ship.group.position.copy(P.pos); ship.group.quaternion.copy(P.q); ship.set(P.throttle, 0, 0, time); sky.update(camera, P.pos); audio.update(state === 'launch' ? P.throttle : 0, P.boosting, false); input.end();
  }
  const mountJets = root => { const jets = []; for (let i = 0; i < 2; i++) { const m = new THREE.Mesh(new THREE.ConeGeometry(.055, .55, 12, 1, true).translate(0, -.275, 0).rotateX(Math.PI), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(1.2, 3, 7), transparent: true, opacity: .75, blending: THREE.AdditiveBlending, depthWrite: false })); m.rotation.x = Math.PI; m.position.set(i ? .115 : -.115, .98, .33); root.add(m); jets.push(m); } return jets; }, jets = mountJets(ST.hero.root);
  const sfxJet = () => { jetOn = .06; }; let jetOn = 0;

  function sim(dt) {
    time += dt; if (hintT > 0 && (hintT -= dt) <= 0) hud.hint('');
    if (state === 'station' || (state === 'launch' && launchT > -50)) return simStation(dt);
    if (state === 'ground' || state === 'ascend' || (state === 'descend' && landK)) return simPlanet(dt);
    if (state === 'menu') {
      const a = .75 + Math.sin(time * .07) * .5; P.q.setFromEuler(e.set(.05, .5, Math.sin(time * .3) * .06)); P.fwd.set(0, 0, -1).applyQuaternion(P.q); P.vel.copy(P.fwd).multiplyScalar(9); P.pos.addScaledVector(P.vel, dt); P.throttle = .5;
      const side = innerWidth > innerHeight ? 1 : 0; camera.position.copy(P.pos).add(t.set(Math.sin(a) * 23, 5 + Math.sin(time * .1) * 2, Math.cos(a) * 23)); camera.lookAt(u.copy(P.pos).add(w.set(-Math.cos(a) * 8 * side, 0, Math.sin(a) * 8 * side))); camera.updateMatrixWorld();
      for (const r of rocks.near) if (r.pos.distanceTo(P.pos) < r.r + 32) r.pos.y -= 60;
    } else if (state === 'descend') { if (!busy) simEntry(dt); }
    else if (state === 'ending') { P.vel.copy(P.fwd).multiplyScalar(30); P.pos.addScaledVector(P.vel, dt); chase(dt); }
    else if (P.alive) { fly(dt); chase(dt); weapons(dt); flightExtras(dt); }
    else { P.vel.multiplyScalar(Math.exp(-1.5 * dt)); P.pos.addScaledVector(P.vel, dt); P.boosting = 0; camera.position.addScaledVector(u.set(0, 0, 1).applyQuaternion(camera.quaternion), dt * 14); camera.updateMatrixWorld(); if (state === 'play' && (deadT -= dt) <= 0) { show('over'); input.unlock(); } }
    P.hitFlash = Math.max(0, P.hitFlash - dt * 3.5); P.hurtFlash = Math.max(0, P.hurtFlash - dt * 2.2);
    ship.group.position.copy(P.pos); ship.group.quaternion.copy(P.q).multiply(q.setFromEuler(e.set(P.pitch * .1, P.yaw * .08, P.bank))); if (state !== 'menu') ship.group.visible = P.alive && !fpv;
    ship.set(clamp(P.throttle * .75 + P.boosting * .6, 0, 1.35), Math.min(1, P.mirror * 3), P.hitFlash, time);
    if (state === 'play') { C.update(dt); wingmen(dt); if (P.ghost > 0) ship.group.visible = Math.sin(time * 40) > .75; }
    if (state === 'play' && P.alive) { M.update(dt, G.stationPos); hud.objective(M.objective); }
    EX.group.position.copy(G.stationPos); EX.beacon.visible = time % 2 < .25;
    rocks.update(dt, P.pos);
    camVel.copy(camera.position).sub(lastCam).divideScalar(Math.max(dt, 1e-3)); lastCam.copy(camera.position); if (camVel.length() > 900) camVel.copy(P.vel);
    fx.update(dt, camera, camVel); sky.update(camera, P.pos); audio.update(P.alive && state === 'play' ? P.throttle : 0, P.boosting, C.state === 'fight');
    if (P.pos.lengthSq() > 4e6) shift(P.pos.clone());
    if (state === 'play') hud.update(dt, camera); input.end();
  }

  // Compile every shader now so the first explosion does not stutter.
  await progress(.8, '셰이더 준비 중'); applyRegion(); quality.start(); wings.forEach(m => { m.visible = true; }); rocks.warm(); fx.warm(); C.warm(); ship.set(1, 1, 1, 0); camera.position.set(0, 6, 24); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(); sky.update(camera, P.pos);
  await renderer.compileAsync(scene, camera); pipeline.render(); await new Promise(r => setTimeout(r, 60)); C.hideAll(); wings.forEach(m => { m.visible = false; });
  await progress(.92, '정거장 조명 켜는 중'); enter('station'); shipLabel(); paintSuit(); parkShip(); ST.spawn(true); ST.update(.016, input, false, null); ST.camera(camera, 1); sky.update(camera, ST.pos); ship.group.position.copy(P.pos); await renderer.compileAsync(ST.scene, camera); ST.bake(); pipeline.render(); await new Promise(r => setTimeout(r, 60)); enter('space'); resetPlayer(); P.pos.set(0, 0, 0);
  await progress(1, '준비 완료'); $('loading').hidden = true; $('ready').hidden = false; record(); show('menu');

  let prev = performance.now(), acc = 0;
  const frame = now => {
    const ms = now - prev; prev = now; if (state === 'pause') { return; }
    let dt = Math.min(ms / 1000, .05); if (stop > 0) { stop -= dt; dt *= .12; }
    sim(dt); pipeline.render(); quality.frame(ms); if ((acc += ms) > 500) { acc = 0; $('fps').textContent = `${Math.round(quality.fps)} FPS · ${quality.label} · ${Math.round(quality.scale * 100)}%`; }
  };
  if (args.has('test')) window.VRX = { resetPlayer, get SF() { return SF; }, get GR() { return GR; }, region, travel, descend, takeoff, get busy() { return busy; }, G, C, P, ST, M, ui, save, launch, dock, toSpace, state: () => state, interact, quality, renderer, sim, begin, camera, frame , render: () => pipeline.render(), pipeline, THREE };
  if (!args.has('manual')) renderer.setAnimationLoop(frame); else { sim(.016); pipeline.render(); }
}
boot().catch(err => { console.error(err); $('error').hidden = false; $('error').textContent = `게임을 시작하지 못했습니다.\n최신 버전의 Chrome 또는 Edge에서 다시 열어 주세요.\n\n${err.message}`; });
