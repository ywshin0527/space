import { clamp } from './util.js';
export function createInput(el) {
  const keys = new Set(), hit = new Set(), I = {
    aimX: 0, aimY: 0, fire: false, sens: 1, locked: false, touch: matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches, onUnlock: null, enabled: false,
    down: c => keys.has(c), pressed: c => hit.has(c), end() { hit.clear(); }, press: c => hit.add(c),
    lock() { if (I.touch) return; try { const p = el.requestPointerLock(); p?.catch?.(() => {}); } catch { /* absolute mouse is used instead */ } },
    reset() { keys.clear(); hit.clear(); I.fire = false; I.aimX = I.aimY = 0; },
  };
  const round = () => { const l = Math.hypot(I.aimX, I.aimY); if (l > 1) { I.aimX /= l; I.aimY /= l; } };
  addEventListener('keydown', e => { if (!I.enabled) return; if (!e.repeat) hit.add(e.code); keys.add(e.code); if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); I.fire = false; });
  addEventListener('mousemove', e => {
    if (!I.enabled || I.touch) return;
    if (I.locked) { I.aimX += e.movementX * .0023 * I.sens; I.aimY += e.movementY * .0023 * I.sens; }
    else { const m = Math.min(innerWidth, innerHeight) * .40; I.aimX = (e.clientX - innerWidth / 2) / m; I.aimY = (e.clientY - innerHeight / 2) / m; }
    round();
  });
  el.addEventListener('mousedown', e => { if (!I.enabled || I.touch) return; if (!I.locked) I.lock(); if (e.button === 0) I.fire = true; if (e.button === 2) hit.add('Missile'); });
  addEventListener('mouseup', e => { if (e.button === 0) I.fire = false; });
  addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('wheel', e => { if (I.enabled) hit.add('Swap'); }, { passive: true });
  document.addEventListener('pointerlockchange', () => { const was = I.locked; I.locked = document.pointerLockElement === el; if (was && !I.locked) I.onUnlock?.(); });

  // Touch: drag anywhere on the left to steer, buttons on the right.
  let id = null, sx = 0, sy = 0;
  el.addEventListener('touchstart', e => { for (const t of e.changedTouches) if (id === null && t.clientX < innerWidth * .6) { id = t.identifier; sx = t.clientX; sy = t.clientY; } e.preventDefault(); }, { passive: false });
  el.addEventListener('touchmove', e => { for (const t of e.changedTouches) if (t.identifier === id) { I.aimX = clamp((t.clientX - sx) / 85, -1, 1); I.aimY = clamp((t.clientY - sy) / 85, -1, 1); round(); } e.preventDefault(); }, { passive: false });
  const up = e => { for (const t of e.changedTouches) if (t.identifier === id) { id = null; I.aimX = I.aimY = 0; } };
  el.addEventListener('touchend', up); el.addEventListener('touchcancel', up);
  document.querySelectorAll('[data-touch]').forEach(b => {
    const k = b.dataset.touch;
    b.addEventListener('touchstart', e => { e.preventDefault(); if (k === 'fire') I.fire = true; else { keys.add(k); hit.add(k); } b.classList.add('on'); }, { passive: false });
    const off = e => { e.preventDefault(); if (k === 'fire') I.fire = false; else keys.delete(k); b.classList.remove('on'); };
    b.addEventListener('touchend', off); b.addEventListener('touchcancel', off);
  });
  return I;
}
