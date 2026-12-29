import { clamp } from './util.js';
// PC: hold the right button and move to rotate. Touch: left joystick moves, dragging the right half rotates.
export function createInput(el) {
  const keys = new Set(), hit = new Set(), $ = id => document.getElementById(id); let lx = 0, ly = 0, kx = 0, ky = 0;
  const I = {
    aimX: 0, aimY: 0, fire: false, zoom: 0, rotating: false, locked: false, mode: 'station', touch: matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches, onUnlock: null, enabled: false,
    down: c => keys.has(c), pressed: c => hit.has(c), press: c => hit.add(c), end() { hit.clear(); I.zoom = 0; },
    get moveX() { return clamp((keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) + kx, -1, 1); }, get moveY() { return clamp((keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0) + ky, -1, 1); },
    look(dx, dy) { lx += dx; ly += dy; },
    takeLook() { const r = [lx + ((keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0)) * .03, ly + ((keys.has('ArrowDown') ? 1 : 0) - (keys.has('ArrowUp') ? 1 : 0)) * .025]; lx = ly = 0; return r; },
    lock() { if (I.touch) return; try { const p = el.requestPointerLock(); p?.catch?.(() => {}); } catch { /* works without lock too */ } },
    unlock() { if (document.pointerLockElement) document.exitPointerLock(); },
    reset() { keys.clear(); hit.clear(); I.fire = I.rotating = false; I.aimX = I.aimY = lx = ly = 0; stick(null); },
  };
  const S = .0042;
  addEventListener('keydown', e => { if (!I.enabled) return; if (!e.repeat) hit.add(e.code); keys.add(e.code); if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); });
  addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); I.fire = I.rotating = false; });
  addEventListener('mousemove', e => {
    if (!I.enabled || I.touch) return;
    if (I.rotating) { I.look(e.movementX * S, e.movementY * S); return; }
    if (I.mode !== 'flight') return; const m = Math.min(innerWidth, innerHeight) * .40;
    if (I.locked) { I.aimX += e.movementX / m; I.aimY += e.movementY / m; } else { I.aimX = (e.clientX - innerWidth / 2) / m; I.aimY = (e.clientY - innerHeight / 2) / m; }
    const l = Math.hypot(I.aimX, I.aimY); if (l > 1) { I.aimX /= l; I.aimY /= l; }
  });
  el.addEventListener('mousedown', e => { if (!I.enabled || I.touch) return; if (I.mode === 'flight' && !I.locked) I.lock(); if (e.button === 2) I.rotating = true; if (e.button === 0 && I.mode === 'flight') I.fire = true; document.body.classList.toggle('grab', I.rotating); });
  addEventListener('mouseup', e => { if (e.button === 0) I.fire = false; if (e.button === 2) { I.rotating = false; document.body.classList.remove('grab'); } });
  addEventListener('contextmenu', e => e.preventDefault()); addEventListener('wheel', e => { if (!I.enabled) return; if (I.mode === 'flight') hit.add('Swap'); else I.zoom += Math.sign(e.deltaY); }, { passive: true });
  document.addEventListener('pointerlockchange', () => { const was = I.locked; I.locked = document.pointerLockElement === el; if (was && !I.locked) I.onUnlock?.(); });

  let sid = null, ox = 0, oy = 0; const looks = new Map(), base = $('stick'), knob = $('knob'), Rm = 52;
  function stick(p) { if (!p) { sid = null; kx = ky = 0; base?.classList.remove('on'); if (base) { base.style.left = base.style.top = ''; knob.style.transform = ''; } return; } let dx = p.clientX - ox, dy = p.clientY - oy; const l = Math.hypot(dx, dy); if (l > Rm) { dx *= Rm / l; dy *= Rm / l; } knob.style.transform = `translate(${dx}px,${dy}px)`; const k = v => Math.abs(v) < .12 ? 0 : v; kx = k(dx / Rm); ky = k(-dy / Rm); }
  const track = (e, n) => { for (const t of e.changedTouches) { if (n === 'start') looks.set(t.identifier, [t.clientX, t.clientY]); else if (looks.has(t.identifier)) { const p = looks.get(t.identifier); if (n === 'move') { I.look((t.clientX - p[0]) * .0062, (t.clientY - p[1]) * .0062); p[0] = t.clientX; p[1] = t.clientY; } else looks.delete(t.identifier); } } };
  el.addEventListener('touchstart', e => { e.preventDefault(); if (!I.enabled) return; for (const t of e.changedTouches) if (t.clientX < innerWidth * .45 && sid === null) { sid = t.identifier; ox = clamp(t.clientX, 74, innerWidth); oy = clamp(t.clientY, 74, innerHeight - 74); base.style.left = ox + 'px'; base.style.top = oy + 'px'; base.classList.add('on'); stick(t); } else looks.set(t.identifier, [t.clientX, t.clientY]); }, { passive: false });
  el.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === sid) stick(t); track(e, 'move'); }, { passive: false });
  const up = e => { for (const t of e.changedTouches) if (t.identifier === sid) stick(null); track(e, 'end'); }; el.addEventListener('touchend', up); el.addEventListener('touchcancel', up);
  document.querySelectorAll('[data-touch]').forEach(b => { // dragging from FIRE keeps turning the ship
    const k = b.dataset.touch; b.addEventListener('touchstart', e => { e.preventDefault(); if (!I.enabled) return; if (k === 'fire') { I.fire = true; track(e, 'start'); } else { keys.add(k); hit.add(k); } b.classList.add('on'); }, { passive: false });
    b.addEventListener('touchmove', e => { e.preventDefault(); if (k === 'fire') track(e, 'move'); }, { passive: false });
    const off = e => { e.preventDefault(); if (k === 'fire') { I.fire = false; track(e, 'end'); } else keys.delete(k); b.classList.remove('on'); }; b.addEventListener('touchend', off); b.addEventListener('touchcancel', off);
  });
  return I;
}
