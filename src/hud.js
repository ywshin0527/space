import { V, clamp } from './util.js';
const $ = id => document.getElementById(id), t = V(), f = V();
export function createHUD(G) {
  const cv = $('marks'), x = cv.getContext('2d'); let W, H, D, hitT = 9, hitK = 0, bT, hT, last = {}, damageDirs = [];
  const size = () => { D = Math.min(devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight; cv.width = W * D; cv.height = H * D; }; size(); addEventListener('resize', size);
  const put = (id, v) => { if (last[id] !== v) { last[id] = v; $(id).textContent = v; } };
  const bar = (n, v, m) => { const k = Math.round(clamp(v / m, 0, 1) * 200) / 200; if (last['b' + n] !== k) { last['b' + n] = k; $('b-' + n).style.transform = `scaleX(${k})`; $('b-' + n).closest('.bar').classList.toggle('low', k < .3 && n !== 'boost'); } put('n-' + n, String(Math.max(0, Math.ceil(v)))); };
  let wd = [], ab = [];
  const cool = (el, left, max) => { if (!el) return; el.classList.toggle('off', left > 0); el.lastElementChild.style.transform = `scaleX(${1 - clamp(left / max, 0, 1)})`; };
  const project = (p, cam) => { t.copy(p).applyMatrix4(cam.matrixWorldInverse); const behind = t.z > 0; t.applyMatrix4(cam.projectionMatrix); return { x: (t.x * .5 + .5) * W, y: (-t.y * .5 + .5) * H, behind }; };
  const way = (from, cam, p, label, faint) => {
    if (!p) return; const s = project(p, cam), d = p.distanceTo(from), pad = 58, col = faint ? 'rgba(190,210,226,.55)' : '#7cc6ff'; let X = s.x, Y = s.y; const off = s.behind || X < pad || X > W - pad || Y < pad + 46 || Y > H - pad; if (faint && off) return;
    if (off) { f.copy(p).applyMatrix4(cam.matrixWorldInverse); const a = Math.atan2(-f.y, f.x), k = Math.min((W / 2 - pad) / Math.abs(Math.cos(a) || 1e-6), (H / 2 - pad - 40) / Math.abs(Math.sin(a) || 1e-6)); X = W / 2 + Math.cos(a) * k; Y = H / 2 + Math.sin(a) * k; }
    x.save(); x.translate(X, Y); x.rotate(Math.PI / 4); const r = faint ? 5 : 8; x.strokeStyle = col; x.lineWidth = 2; x.strokeRect(-r, -r, r * 2, r * 2); if (!faint) { x.fillStyle = col; x.fillRect(-2.5, -2.5, 5, 5); } x.restore(); x.textAlign = 'center'; x.font = '600 13px Saira, "Malgun Gothic", sans-serif'; x.fillStyle = faint ? col : '#e6f3ff'; x.fillText(`${label}  ${Math.round(d)}m`, X, Y + (Y > H - 80 ? -18 : 26)); x.font = '600 12px Saira, sans-serif';
  };
  const cross = (P, ax, ay) => {
    x.strokeStyle = P.target ? '#ff7a62' : '#eef2f5'; x.lineWidth = 1.7; x.beginPath(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { x.moveTo(ax + a * 9, ay + b * 9); x.lineTo(ax + a * 17, ay + b * 17); } x.moveTo(ax + 1.4, ay); x.arc(ax, ay, 1.4, 0, 7); x.stroke();
    if (P.heat > .02) { x.strokeStyle = P.over ? '#ff5a45' : P.heat > .7 ? '#ffb454' : 'rgba(238,242,245,.75)'; x.lineWidth = 2.5; x.beginPath(); x.arc(ax, ay, 25, Math.PI * .75, Math.PI * (.75 + 1.5 * P.heat)); x.stroke(); if (P.over) { x.fillStyle = '#ff8a78'; x.fillText('OVERHEAT', ax, ay + 44); } }
    if (hitT < .22) { const k = 8 + (hitK === 3 ? 7 : 0) + hitT * 24, l = hitK === 3 ? 11 : 6; x.strokeStyle = ['rgba(238,242,245,.6)', '#7cc6ff', '#ffb454', '#ff5a45'][hitK]; x.globalAlpha = 1 - hitT / .22; x.lineWidth = hitK === 3 ? 3 : 2; x.beginPath(); for (const a of [-1, 1]) for (const b of [-1, 1]) { x.moveTo(ax + a * k, ay + b * k); x.lineTo(ax + a * (k + l), ay + b * (k + l)); } x.stroke(); x.globalAlpha = 1; }
  };
  const dirs = (dt, cam, r) => { for (let i = damageDirs.length - 1; i >= 0; i--) { const d = damageDirs[i]; d.t -= dt * 1.4; if (d.t <= 0) { damageDirs.splice(i, 1); continue; } f.copy(d.p).applyMatrix4(cam.matrixWorldInverse); const a = Math.atan2(-f.y, f.x); x.strokeStyle = `rgba(255,70,50,${d.t * .8})`; x.lineWidth = 5; x.beginPath(); x.arc(W / 2, H / 2, r, a - .22, a + .22); x.stroke(); } };
  const gauge = (k, label) => { x.strokeStyle = '#7cc6ff'; x.lineWidth = 3; x.beginPath(); x.arc(W / 2, H / 2, 58, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); x.stroke(); x.fillStyle = '#cfe8ff'; x.font = '600 15px Saira, "Malgun Gothic", sans-serif'; x.fillText(`${label} ${Math.floor(k * 100)}%`, W / 2, H / 2 + 84); x.font = '600 12px Saira, sans-serif'; };
  return {
    // list: weapons [{id, desc}], abil: [{key, name, count?}]
    loadout(list, abil, third) {
      const el = (t, s) => { const e = document.createElement(t); if (s) e.textContent = s; return e; }; $('weapons').replaceChildren(...list.map(w => { const d = el('div', w.id); d.append(el('small', w.desc)); return d; })); wd = [...$('weapons').children];
      $('abil').replaceChildren(...abil.map(a => { const d = el('div'); d.append(el('kbd', a.key), a.name, el(a.count ? 'b' : 'u')); return d; })); ab = [...$('abil').children]; $('l-boost').textContent = third; last = {};
    },
    ground(dt, cam, GR, ship) {
      const P = GR.P; hitT += dt; bar('shield', P.shield, P.shieldMax); bar('hull', P.hp, P.hpMax); bar('boost', P.o2, 100); put('credits', G.save.credits.toLocaleString()); wd.forEach((d, i) => d.classList.toggle('on', G.save.guns[i] === P.gun)); cool(ab[0], P.cdStrike, 22); cool(ab[1], P.cdDash, 1.5); cool(ab[2], 1 - P.fuel, 1);
      $('hurt').style.opacity = Math.max(P.hurtFlash, (P.hp < P.hpMax * .3 || P.o2 < 15) && P.alive ? .35 + Math.sin(performance.now() * .006) * .15 : 0); x.setTransform(D, 0, 0, D, 0, 0); x.clearRect(0, 0, W, H); if (!P.alive) return; x.textAlign = 'center'; x.font = '600 12px Saira, sans-serif';
      const life = (sx, sy, w, k) => { x.fillStyle = 'rgba(0,0,0,.5)'; x.fillRect(sx - w / 2, sy, w, 4); x.fillStyle = '#ff6a52'; x.fillRect(sx - w / 2, sy, w * clamp(k, 0, 1), 4); };
      for (const e of GR.E) { const d = e.pos.distanceTo(P.pos); t.copy(e.pos); t.y += e.kind === 'node' ? 1.8 : e.K.hy + 1.05; const p = t.clone(), s = project(p, cam); if (s.behind || s.x < 10 || s.x > W - 10) { if (d < 60) { f.copy(e.pos).applyMatrix4(cam.matrixWorldInverse); const a = Math.atan2(-f.y, f.x), r = Math.min(W, H) * .4; x.fillStyle = 'rgba(255,110,90,.85)'; x.beginPath(); x.arc(W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r, 4, 0, 7); x.fill(); } continue; } if (e === P.target || e.hp < e.maxHp || e.kind === 'node') { life(s.x, s.y, 46, e.hp / e.maxHp); if (e === P.target) { x.fillStyle = '#ffd9d2'; x.fillText(`${e.K.name}  ${Math.round(d)}m`, s.x, s.y - 7); } } }
      const b = GR.boss; if (b && b.rise > .5) { const w = Math.min(520, W * .5), y = Math.max(58, H * .1); x.font = '400 14px Michroma, sans-serif'; x.fillStyle = '#fff'; x.fillText(b.K.name, W / 2, y - 9); x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(W / 2 - w / 2, y, w, 7); x.fillStyle = b.guard ? '#7cc6ff' : '#ff5a45'; x.fillRect(W / 2 - w / 2, y, w * clamp(b.hp / b.maxHp, 0, 1), 7); x.font = '600 12px Saira, sans-serif'; }
      if (GR.goal) { t.copy(GR.goal); const g = t.clone(); g.y += 3; if (!b) way(P.pos, cam, g, GR.goalLabel); } if (GR.goalLabel !== ship.name) way(P.pos, cam, ship.pos, ship.name, true); if (GR.hold > 0) gauge(GR.hold, '가동 중');
      if (P.fuel < .99) { x.fillStyle = 'rgba(220,232,242,.2)'; x.fillRect(W / 2 - 50, H - 40, 100, 4); x.fillStyle = '#7cc6ff'; x.fillRect(W / 2 - 50, H - 40, 100 * Math.max(0, P.fuel), 4); } dirs(dt, cam, Math.min(W, H) * .31); const m = Math.min(W, H) * .40; cross(P, W / 2 + G.input.aimX * m, H / 2 + G.input.aimY * m);
    },
    station(cam, from, goal, label, fuel) { put('credits', G.save.credits.toLocaleString()); put('cargo', G.save.ore.toLocaleString()); $('hurt').style.opacity = 0; x.setTransform(D, 0, 0, D, 0, 0); x.clearRect(0, 0, W, H); way(from, cam, goal, label); if (fuel < .99) { x.fillStyle = 'rgba(220,232,242,.2)'; x.fillRect(W / 2 - 50, H - 60, 100, 4); x.fillStyle = '#7cc6ff'; x.fillRect(W / 2 - 50, H - 60, 100 * Math.max(0, fuel), 4); } },
    clearMarks() { x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cv.width, cv.height); },
    banner(a, b = '', ms = 2600) { $('banner').children[0].textContent = a; $('banner').children[1].textContent = b; $('banner').style.opacity = 1; clearTimeout(bT); bT = setTimeout(() => $('banner').style.opacity = 0, ms); },
    hint(h, ms = 0) { clearTimeout(hT); $('hint').innerHTML = h; $('hint').style.opacity = h ? 1 : 0; if (ms) hT = setTimeout(() => $('hint').style.opacity = 0, ms); },
    objective: s => put('objective', s),
    hit(kind, kill) { hitT = 0; hitK = kill ? 3 : kind === null ? 0 : kind ? 1 : 2; },
    hurtFrom(p) { damageDirs.push({ p: p.clone(), t: 1 }); if (damageDirs.length > 6) damageDirs.shift(); },
    shift(o) { for (const d of damageDirs) d.p.sub(o); },
    update(dt, cam) {
      const P = G.player, C = G.combat; hitT += dt;
      bar('shield', P.shield, P.shieldMax); bar('hull', P.hull, P.hullMax); bar('boost', P.boost, 100);
      put('speed', String(Math.round(P.vel.length()))); put('credits', G.save.credits.toLocaleString()); put('cargo', `${P.cargo}/${P.cargoMax}`);
      wd.forEach((d, i) => d.classList.toggle('on', i === P.weapon)); G.abils().forEach(([id, max], i) => cool(ab[i + 1], P.cds[id] || 0, max)); if (ab[0]) ab[0].lastElementChild.textContent = P.missiles;
      $('hurt').style.opacity = Math.max(P.hurtFlash, P.hull < P.hullMax * .3 && P.alive ? .35 + Math.sin(performance.now() * .006) * .15 : 0);
      x.setTransform(D, 0, 0, D, 0, 0); x.clearRect(0, 0, W, H); if (!P.alive) return;
      x.lineWidth = 1.5; x.textAlign = 'center'; x.font = '600 12px Saira, sans-serif';
      const cx = W / 2, cy = H / 2, ring = Math.min(W, H) * .43;
      const arrow = (p, col, s) => { f.copy(p).applyMatrix4(cam.matrixWorldInverse); const a = Math.atan2(-f.y, f.x), px = cx + Math.cos(a) * ring, py = cy + Math.sin(a) * ring; x.save(); x.translate(px, py); x.rotate(a); x.fillStyle = col; x.beginPath(); x.moveTo(s, 0); x.lineTo(-s * .6, s * .62); x.lineTo(-s * .25, 0); x.lineTo(-s * .6, -s * .62); x.fill(); x.restore(); };
      for (const e of C.enemies) {
        const s = project(e.pos, cam), d = e.pos.distanceTo(P.pos), off = s.behind || s.x < 20 || s.x > W - 20 || s.y < 20 || s.y > H - 20;
        if (off) { arrow(e.pos, e.burst > 0 ? '#ff5a45' : 'rgba(255,120,100,.8)', e.kind === 'brute' ? 15 : 11); continue; }
        const r = clamp(e.T.r * H / d * .85, 13, 130), k = r * .32, tgt = e === P.target; x.strokeStyle = tgt ? '#ff6a52' : 'rgba(255,120,100,.6)'; x.lineWidth = tgt ? 2 : 1.2; x.beginPath();
        for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { x.moveTo(s.x + a * r, s.y + b * (r - k)); x.lineTo(s.x + a * r, s.y + b * r); x.lineTo(s.x + a * (r - k), s.y + b * r); } x.stroke();
        if (tgt || d < 260) { const bw = Math.max(34, r * 1.3), yb = s.y + r + 7; x.fillStyle = 'rgba(0,0,0,.5)'; x.fillRect(s.x - bw / 2, yb, bw, 7); x.fillStyle = '#5ab4ff'; x.fillRect(s.x - bw / 2, yb, bw * clamp(e.shield / e.maxShield, 0, 1), 3); x.fillStyle = '#ff6a52'; x.fillRect(s.x - bw / 2, yb + 4, bw * clamp(e.hull / e.maxHull, 0, 1), 3); }
        x.fillStyle = '#ffd9d2'; if (tgt) x.fillText(`${e.T.name}  ${Math.round(d)}m`, s.x, s.y - r - 8);
        if (tgt && P.lead) { const l = project(P.lead, cam); if (!l.behind) { x.strokeStyle = '#ffb454'; x.lineWidth = 1.6; x.beginPath(); x.arc(l.x, l.y, 7, 0, 7); x.moveTo(l.x + 1.5, l.y); x.arc(l.x, l.y, 1.5, 0, 7); x.stroke(); } }
      }
      way(P.pos, cam, G.missions.way, G.missions.label); if (G.missions.stage !== 'home') way(P.pos, cam, G.stationPos, G.station(), true);
      if (G.missions.scanning) gauge(G.missions.scan, '스캔 중');
      if (G.showOre) { let best = null; for (const a of G.rocks.near) if (a.kind === G.rocks.ORE && (!best || a.dist < best.dist)) best = a; if (best) { const s = project(best.pos, cam); if (s.behind || s.x < 20 || s.x > W - 20 || s.y < 20 || s.y > H - 20) arrow(best.pos, '#ffb454', 11); else { const r = clamp(best.r * H / best.dist, 14, 90); x.strokeStyle = '#ffb454'; x.beginPath(); x.moveTo(s.x, s.y - r); x.lineTo(s.x + r, s.y); x.lineTo(s.x, s.y + r); x.lineTo(s.x - r, s.y); x.closePath(); x.stroke(); x.fillStyle = '#ffd9a0'; x.fillText(`ORE  ${Math.round(best.dist)}m`, s.x, s.y - r - 8); } } }
      dirs(dt, cam, ring * .72);
      // Crosshair, heat arc, hit marker
      const m = Math.min(W, H) * .40, ax = cx + G.input.aimX * m, ay = cy + G.input.aimY * m; G.cross = [ax, ay];
      x.strokeStyle = 'rgba(238,242,245,.18)'; x.lineWidth = 1; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + (ax - cx) * .82, cy + (ay - cy) * .82); x.stroke();
      cross(P, ax, ay);
    },
  };
}
