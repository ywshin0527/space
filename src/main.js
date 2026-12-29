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
  const save = { credits: 0, best: 0, tutorial: false, ...store }, persist = () => localStorage.setItem('vrx.save', JSON.stringify(save));

  const P = { pos: V(), vel: V(), q: new THREE.Quaternion(), fwd: V(0, 0, -1), right: V(1, 0, 0), up: V(0, 1, 0), yaw: 0, pitch: 0, bank: 0 };
  const resetPlayer = () => { Object.assign(P, { alive: true, hull: 100, shield: 100, boost: 100, heat: 0, over: false, cd: 0, mz: 0, weapon: 0, missiles: 6, mcd: 0, mload: 0, cdBlink: 0, cdMirror: 0, mirror: 0, hitFlash: 0, hurtFlash: 0, sinceHit: 9, cargo: 0, cargoMax: 40, target: null, lead: null, roll: 0, boosting: 0, throttle: 0 }); P.vel.set(0, 0, 0); P.yaw = P.pitch = P.bank = 0; };
  resetPlayer();

  let trauma = 0, stop = 0, state = 'menu', first = false, step = 0, stepT = 0, time = 0, deadT = 0;
  const G = { scene, fx, audio, rocks, panel, player: P, input, save, shake: v => { trauma = Math.min(1, trauma + v); }, hitstop: v => { stop = v; }, hitmark: (s, k) => hud.hit(s, k), showOre: false };
  const C = G.combat = createCombat(G), hud = createHUD(G);

  // ---- Post processing and automatic quality
  const scenePass = pass(scene, camera), col = scenePass.getTextureNode('output'), glow = bloom(col, .42, .55, 1.0), warp = uniform(0);
  const d = screenUV.sub(.5), vig = float(1).sub(d.dot(d).mul(1.05));
  const pipeline = new THREE.RenderPipeline(renderer); pipeline.outputNode = vec4(col.rgb.add(glow.rgb).mul(vig).mul(mix(float(1), float(1.12), warp)), 1);
  let curShadow = -1;
  const quality = createQuality((T, scale) => {
    renderer.setPixelRatio(scale); glow.setResolutionScale(T.bloom); for (const s of [fx.glow, fx.fire, fx.spark]) s.limit = T.particles;
    rocks.active = Math.floor(rocks.list.length * T.rocks); rocks.lodBias = T.lod;
    if (curShadow !== T.shadow) { curShadow = T.shadow; sky.light.castShadow = T.shadow > 0; if (T.shadow) { sky.light.shadow.mapSize.set(T.shadow, T.shadow); sky.light.shadow.map?.setSize?.(T.shadow, T.shadow); } }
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
    const best = C.wave > save.best; save.best = Math.max(save.best, C.wave); persist();
    $('summary').textContent = `도달한 습격 ${C.wave}${best ? ' (최고 기록)' : ''}\n격추 ${C.kills}기\n잃은 광물 ${lost}개\n보유 ${save.credits.toLocaleString()}C는 그대로 유지됩니다.`;
  }
  function blink() {
    if (P.cdBlink > 0) return audio.deny(); P.cdBlink = 4; audio.blink();
    u.set((input.down('KeyD') ? 1 : 0) - (input.down('KeyA') ? 1 : 0), 0, 0); u.lengthSq() ? u.applyQuaternion(P.q) : u.copy(P.fwd);
    let dist = 95; for (const a of rocks.near) { const k = sweep(P.pos, t.copy(u).multiplyScalar(dist), a.pos, a.r + 9); if (k >= 0) dist *= Math.max(0, k); }
    for (let i = 0; i < 16; i++) fx.glow.add(t.copy(P.pos).addScaledVector(u, dist * i / 16), null, .3 + i * .014, 3.5, .6, .4, 1.5, 5);
    fx.ring.add(P.pos, null, .4, 3, 17, .7, 1.8, 5); P.pos.addScaledVector(u, dist); fx.ring.add(P.pos, P.vel, .4, 15, 4, .7, 1.8, 5); fx.flash(P.pos, 0x66aaff, 5000); zoom = 1; G.shake(.25);
  }
  const respawnAim = () => { P.target = null; P.lead = null; };

  function fly(dt) {
    const I = input, dz = v => { const a = Math.abs(v); return a < .05 ? 0 : Math.sign(v) * ((a - .05) / .95) ** 1.35; };
    const kx = (I.down('ArrowRight') ? 1 : 0) - (I.down('ArrowLeft') ? 1 : 0), ky = (I.down('ArrowDown') ? 1 : 0) - (I.down('ArrowUp') ? 1 : 0);
    const ax = clamp(dz(I.aimX) + kx, -1, 1), ay = clamp(dz(I.aimY) + ky, -1, 1), rollIn = (I.down('KeyQ') ? 1 : 0) - (I.down('KeyE') ? 1 : 0);
    const boost = I.down('ShiftLeft') && P.boost > 1 && !P.boostLock; P.boosting = damp(P.boosting, boost ? 1 : 0, 6, dt);
    if (boost) { P.boost -= 24 * dt; if (P.boost <= 1) P.boostLock = true; } else { P.boost = Math.min(100, P.boost + 17 * dt); if (P.boost > 25) P.boostLock = false; }
    const agility = 1 - P.boosting * .35; P.yaw = damp(P.yaw, -ax * 1.45 * agility, 6.5, dt); P.pitch = damp(P.pitch, -ay * 1.25 * agility, 6.5, dt); P.roll = damp(P.roll, rollIn * 2.4, 6, dt);
    // Gently level the horizon so new pilots never get lost
    let level = 0; if (!rollIn && Math.abs(P.fwd.y) < .8) level = -Math.atan2(P.right.y, P.up.y) * .55 * (1 - Math.abs(P.fwd.y));
    q.setFromEuler(e.set(P.pitch * dt, P.yaw * dt, (P.roll + level) * dt, 'YXZ')); P.q.multiply(q).normalize();
    P.fwd.set(0, 0, -1).applyQuaternion(P.q); P.right.set(1, 0, 0).applyQuaternion(P.q); P.up.set(0, 1, 0).applyQuaternion(P.q);
    const strafe = (I.down('KeyD') ? 1 : 0) - (I.down('KeyA') ? 1 : 0), th = I.down('KeyS') ? -.35 : (I.down('KeyW') || I.touch || boost) ? 1 : .12;
    P.throttle = damp(P.throttle, Math.max(0, th), 5, dt);
    t.copy(P.fwd).multiplyScalar(th * 125 + P.boosting * 190).addScaledVector(P.right, strafe * 62); P.vel.lerp(t, 1 - Math.exp(-(I.down('KeyS') ? 2.6 : 1.9) * dt)); P.pos.addScaledVector(P.vel, dt);
    P.bank = damp(P.bank, clamp(P.yaw * .52 - strafe * .4, -.9, .9), 5, dt);

    for (const a of rocks.near) {
      const R = a.r * .93 + 4.2; u.copy(P.pos).sub(a.pos); const d = u.length(); if (d >= R) continue; u.divideScalar(d || 1); P.pos.copy(a.pos).addScaledVector(u, R);
      const vn = P.vel.dot(u); if (vn < 0) { P.vel.addScaledVector(u, -vn * 1.5); if (vn < -28) { P.hurt(clamp(-vn * .16, 5, 45), a.pos); audio.rock(.8); fx.sparks(t.copy(P.pos).addScaledVector(u, -4), 14, 40, 8, 4, 1.5); } a.vel.addScaledVector(u, vn * 12 / (12 + a.r * a.r)); }
    }
    P.sinceHit += dt; if (P.sinceHit > 3.5) P.shield = Math.min(100, P.shield + 16 * dt);
    P.cdBlink -= dt; P.cdMirror -= dt; P.mirror = Math.max(0, P.mirror - dt); if (P.missiles < 6 && (P.mload += dt) > 7) { P.mload = 0; P.missiles++; }

    if (I.pressed('Space')) blink();
    if (I.pressed('KeyF')) { if (P.cdMirror > 0) audio.deny(); else { P.cdMirror = 12; P.mirror = 2.6; audio.mirror(); fx.ring.add(P.pos, P.vel, .5, 4, 14, .5, 1.6, 4); } }
    if (I.pressed('Digit1')) P.weapon = 0; if (I.pressed('Digit2')) P.weapon = 1; if (I.pressed('Swap')) P.weapon ^= 1; if (I.pressed('KeyV')) fpv = !fpv; if (I.pressed('KeyM')) { audio.toggle(); muteLabel(); } if (I.pressed('KeyP')) document.body.classList.toggle('showfps');
  }

  function weapons(dt) {
    const W = WEAPONS[P.weapon], m = Math.min(innerWidth, innerHeight) * .40;
    t.set(input.aimX * m / (innerWidth / 2), -input.aimY * m / (innerHeight / 2), .5).unproject(camera).sub(camera.position).normalize(); aimDir.copy(t);
    let best = .972, tgt = null; for (const en of C.enemies) { u.copy(en.pos).sub(camera.position); const d = u.length(); if (d > 720) continue; const k = u.dot(aimDir) / d; if (k > best) { best = k; tgt = en; } }
    if (tgt && tgt !== P.target) audio.lock(); P.target = tgt; P.lead = null; let point = u.copy(camera.position).addScaledVector(aimDir, 520).clone();
    if (tgt) { let tt = tgt.pos.distanceTo(P.pos) / W.speed; P.lead = tgt.pos.clone().addScaledVector(w.copy(tgt.vel).sub(shotVel.copy(P.vel).multiplyScalar(.35)), tt); const a = w.copy(P.lead).sub(camera.position).normalize().dot(aimDir); if (a > (input.touch ? .985 : .9965)) point = P.lead; } // light aim assist
    P.cd -= dt; P.mcd -= dt; P.heat = Math.max(0, P.heat - dt * (P.over ? .55 : input.fire ? .12 : .5)); if (P.over && P.heat < .05) P.over = false;
    if (input.fire && !P.over) while (P.cd <= 0) {
      P.cd += W.rate; const p = ship.muzzles[P.mz++ % 2].clone().applyQuaternion(ship.group.quaternion).add(P.pos), v = point.clone().sub(p).normalize().addScaledVector(randDir(u), W.spread).normalize().multiplyScalar(W.speed).addScaledVector(P.vel, .35);
      C.shoot({ pos: p, vel: v, w: W.w, len: W.len, color: W.color, dmg: W.dmg, W }); fx.glow.add(p, P.vel, .06, 1.1, 1.7, ...W.color.map(c => c * .8)); if (P.mz % 3 === 0) fx.flash(p, P.weapon ? 0xff9a40 : 0x60b0ff, 260); audio[W.snd](); trauma = Math.max(trauma, P.weapon ? .16 : .11);
      P.heat += W.heat; if (P.heat >= 1) { P.heat = 1; P.over = true; audio.deny(); break; }
    }
    if (P.cd < 0) P.cd = 0;
    if (input.pressed('Missile')) { if (P.missiles < 1 || P.mcd > 0) audio.deny(); else { P.missiles--; P.mcd = .35; const s = P.missiles % 2; C.launch(u.copy(ship.pods[s]).applyQuaternion(P.q).add(P.pos), w.copy(P.vel).addScaledVector(P.up, -14).addScaledVector(P.right, s ? 26 : -26).addScaledVector(P.fwd, 60), tgt); } }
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

  // ---- First mission
  const STEPS = [
    { hint: () => input.touch ? '화면 왼쪽을 끌어 방향을 조종하세요' : '<kbd>W</kbd>로 전진하고 마우스로 방향을 조종하세요', obj: '소행성 지대로 진입', done: () => P.vel.length() > 85 && stepT > 3 || stepT > 12 },
    { hint: () => '빛나는 광물 소행성을 쏴서 부수세요', obj: '광물 소행성 채굴', done: () => first },
    { hint: () => '떠다니는 광물에 가까이 가면 자동으로 회수됩니다', obj: '광물 회수', done: () => P.cargo > 0 },
    { hint: () => input.touch ? 'MISSILE과 MIRROR로 싸우세요' : '<kbd>1</kbd> 레이저는 실드에, <kbd>2</kbd> 기관포는 선체에 강합니다', obj: '', done: () => stepT > 7, enter: () => C.startWave() },
  ];
  const setStep = i => { step = i; stepT = 0; G.showOre = i === 1; const s = STEPS[i]; if (s) { s.enter?.(); hud.hint(s.hint()); hud.objective(s.obj); } else { hud.hint(''); save.tutorial = true; persist(); } };
  C.onOreRock = () => { first = true; };
  C.onWave = n => { hud.banner(`WAVE ${n}`, n === 3 ? '중무장 순양함 BRUTE 접근 중' : '해적이 워프해 옵니다'); audio.wave(); G.showOre = false; };
  C.onClear = n => { const r = 80 + n * 40; save.credits += r; save.best = Math.max(save.best, n); persist(); P.hull = Math.min(100, P.hull + 25); hud.banner('SECTOR CLEAR', `+${r}C  선체 일부 수리됨`); audio.clear(); G.showOre = true; };
  C.onKill = en => { save.credits += en.T.bounty; persist(); };
  C.onPickup = k => { audio.pickup(); if (k === 'ore') { if (P.cargo < P.cargoMax) P.cargo++; else save.credits += 5; } else { P.hull = Math.min(100, P.hull + 8); if (P.missiles < 6) P.missiles++; } };

  // ---- States
  const show = s => { state = s; document.body.className = [s === 'menu' ? 'menu' : '', s === 'play' ? 'playing' : '', s === 'pause' || s === 'over' ? 'paused' : '', input.touch ? 'istouch' : '', document.body.classList.contains('showfps') ? 'showfps' : ''].join(' '); $('pause').hidden = s !== 'pause'; $('dead').hidden = s !== 'over'; input.enabled = s === 'play'; if (s !== 'play') input.reset(); };
  const record = () => { $('record').textContent = save.best ? `최고 습격 ${save.best} · 보유 ${save.credits.toLocaleString()}C` : ''; };
  function begin() {
    audio.init(); C.reset(); resetPlayer(); respawnAim(); ship.group.visible = true; first = false; for (const a of rocks.list) if (a.pos.distanceTo(P.pos) < a.r + 60) a.pos.y += 160;
    P.q.setFromUnitVectors(V(0, 0, -1), V(-.25, -.02, -.97).normalize()); camQ.copy(P.q); show('play'); input.lock();
    if (save.tutorial) { step = 99; hud.hint(''); C.timer = 9; G.showOre = true; hud.banner('THE SHATTER BELT', '습격에 대비하세요'); } else { hud.banner('THE SHATTER BELT', '첫 의뢰를 시작합니다', 3200); setStep(0); }
  }
  const pause = () => { if (state === 'play' && P.alive) { show('pause'); audio.suspend(); if (document.pointerLockElement) document.exitPointerLock(); } }, resume = () => { audio.resume(); show('play'); input.lock(); };
  input.onUnlock = pause; $('start').onclick = $('retry').onclick = begin; $('resume').onclick = resume;
  addEventListener('keydown', ev => { if (ev.code === 'Escape' && !input.locked) { if (state === 'play') pause(); else if (state === 'pause') resume(); } }); document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

  function shift(o) { P.pos.sub(o); lastCam.sub(o); camera.position.sub(o); rocks.shift(o); fx.shift(o); C.shift(o); hud.shift(o); if (P.lead) P.lead.sub(o); }

  function sim(dt) {
    time += dt;
    if (state === 'menu') {
      const a = .75 + Math.sin(time * .07) * .5; P.q.setFromEuler(e.set(.05, .5, Math.sin(time * .3) * .06)); P.fwd.set(0, 0, -1).applyQuaternion(P.q); P.vel.copy(P.fwd).multiplyScalar(9); P.pos.addScaledVector(P.vel, dt); P.throttle = .5;
      const side = innerWidth > innerHeight ? 1 : 0; camera.position.copy(P.pos).add(t.set(Math.sin(a) * 23, 5 + Math.sin(time * .1) * 2, Math.cos(a) * 23)); camera.lookAt(u.copy(P.pos).add(w.set(-Math.cos(a) * 8 * side, 0, Math.sin(a) * 8 * side))); camera.updateMatrixWorld();
      for (const r of rocks.near) if (r.pos.distanceTo(P.pos) < r.r + 32) r.pos.y -= 60;
    } else if (P.alive) { fly(dt); chase(dt); weapons(dt); stepT += dt; if (step < STEPS.length && STEPS[step].done()) setStep(step + 1); }
    else { P.vel.multiplyScalar(Math.exp(-1.5 * dt)); P.pos.addScaledVector(P.vel, dt); P.boosting = 0; camera.position.addScaledVector(u.set(0, 0, 1).applyQuaternion(camera.quaternion), dt * 14); camera.updateMatrixWorld(); if (state === 'play' && (deadT -= dt) <= 0) { show('over'); if (document.pointerLockElement) document.exitPointerLock(); } }
    P.hitFlash = Math.max(0, P.hitFlash - dt * 3.5); P.hurtFlash = Math.max(0, P.hurtFlash - dt * 2.2);
    ship.group.position.copy(P.pos); ship.group.quaternion.copy(P.q).multiply(q.setFromEuler(e.set(P.pitch * .1, P.yaw * .08, P.bank))); if (state !== 'menu') ship.group.visible = P.alive && !fpv;
    ship.set(clamp(P.throttle * .75 + P.boosting * .6, 0, 1.35), Math.min(1, P.mirror * 3), P.hitFlash, time);
    if (state !== 'menu') C.update(dt);
    if (state === 'play' && step >= 3) hud.objective(C.state === 'fight' ? `해적 ${C.enemies.length + C.queue.length}기 남음` : C.timer > 0 ? `다음 습격까지 ${Math.ceil(C.timer)}초 · 광물을 모으세요` : '');
    rocks.update(dt, P.pos);
    camVel.copy(camera.position).sub(lastCam).divideScalar(Math.max(dt, 1e-3)); lastCam.copy(camera.position); if (camVel.length() > 900) camVel.copy(P.vel);
    fx.update(dt, camera, camVel); sky.update(camera, P.pos); audio.update(P.alive && state === 'play' ? P.throttle : 0, P.boosting, C.state === 'fight');
    if (P.pos.lengthSq() > 4e6) shift(P.pos.clone());
    if (state === 'play') hud.update(dt, camera); input.end();
  }

  // Compile every shader now so the first explosion does not stutter.
  await progress(.8, '셰이더 준비 중'); quality.start(); rocks.warm(); fx.warm(); C.warm(); ship.set(1, 1, 1, 0); camera.position.set(0, 6, 24); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(); sky.update(camera, P.pos);
  await renderer.compileAsync(scene, camera); pipeline.render(); await new Promise(r => setTimeout(r, 60)); C.hideAll();
  await progress(1, '준비 완료'); $('loading').hidden = true; $('ready').hidden = false; record(); show('menu');

  let prev = performance.now(), acc = 0;
  const frame = now => {
    const ms = now - prev; prev = now; if (state === 'pause') { return; }
    let dt = Math.min(ms / 1000, .05); if (stop > 0) { stop -= dt; dt *= .12; }
    sim(dt); pipeline.render(); quality.frame(ms); if ((acc += ms) > 500) { acc = 0; $('fps').textContent = `${Math.round(quality.fps)} FPS · ${quality.label} · ${Math.round(quality.scale * 100)}%`; }
  };
  if (args.has('test')) window.VRX = { G, C, P, quality, renderer, sim, begin, camera, frame, setStep, render: () => pipeline.render(), pipeline, THREE };
  if (!args.has('manual')) renderer.setAnimationLoop(frame); else { sim(.016); pipeline.render(); }
}
boot().catch(err => { console.error(err); $('error').hidden = false; $('error').textContent = `게임을 시작하지 못했습니다.\n최신 버전의 Chrome 또는 Edge에서 다시 열어 주세요.\n\n${err.message}`; });
