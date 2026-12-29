import { UPGRADES, cost, offers, ORE_PRICE } from './missions.js';
const $ = id => document.getElementById(id), n = v => v.toLocaleString();
export function createUI(G, api) {
  const box = $('panel'), body = $('panel-body'); let q = [], typing = 0, cur = null;
  const U = {
    open: false,
    close() { if (!U.open) return; U.open = false; box.hidden = true; api.closed(); },
    show(id) { U.open = true; box.hidden = false; render(id); api.opened(); box.querySelector('button')?.focus({ preventScroll: true }); },
    say(who, text) { q.push([who, text]); if (!cur) next(); }, clearTalk() { q = []; cur = null; clearTimeout(typing); $('talk').classList.remove('on'); },
    prompt(label) { const p = $('prompt'); if (p.dataset.l !== (label || '')) { p.dataset.l = label || ''; p.classList.toggle('on', !!label); if (label) p.lastElementChild.textContent = label; } },
    fade(ms = 380) { $('fade').classList.add('on'); return new Promise(r => setTimeout(r, ms)); }, unfade() { $('fade').classList.remove('on'); },
  };
  function next() { cur = q.shift(); const el = $('talk'); if (!cur) { el.classList.remove('on'); return; } el.children[0].textContent = cur[0]; el.children[1].textContent = cur[1]; el.classList.add('on'); api.sound('ui'); clearTimeout(typing); typing = setTimeout(() => { cur = null; next(); }, Math.max(2600, 1300 + cur[1].length * 95)); }
  const row = (title, desc, right, btn, off, act) => { const d = document.createElement('div'); d.className = 'row'; d.innerHTML = `<div><b></b><p></p></div><span></span>`; d.querySelector('b').textContent = title; d.querySelector('p').textContent = desc; d.querySelector('span').textContent = right; if (btn) { const b = document.createElement('button'); b.textContent = btn; b.disabled = !!off; b.onclick = act; d.append(b); } body.append(d); };
  function render(id) {
    const s = G.save; body.innerHTML = ''; $('panel-money').textContent = `${n(s.credits)}C`; const head = (t, d) => { $('panel-title').textContent = t; $('panel-desc').textContent = d; };
    if (id === 'board') { head('의뢰 게시판', G.missions.cur ? `진행 중: ${G.missions.cur.title}` : '의뢰를 고른 뒤 격납고에서 출항하세요.'); for (const o of offers(s)) { const on = G.missions.cur?.title === o.title && G.missions.cur?.type === o.type; row(o.title, o.text, o.pay ? `${n(o.pay)}C` : '습격마다 보상', on ? '수락함' : '수락', on, () => { api.accept(o); U.close(); }); } }
    if (id === 'hangar' || id === 'armory') { head(id === 'hangar' ? '격납고' : '무기고', id === 'hangar' ? 'FALX-1의 성능을 강화합니다.' : '우주선 무기를 강화합니다.'); for (const [k, u] of Object.entries(UPGRADES)) if (u.at === id) { const l = s.up[k] || 0, c = cost(l), max = l >= u.max; row(`${u.name} ${l}단계`, u.desc, max ? u.val(l) : `${u.val(l)} → ${u.val(l + 1)}`, max ? '최고 단계' : `${n(c)}C`, max || s.credits < c, () => { s.credits -= c; s.up[k] = l + 1; api.bought(k); render(id); }); } }
    if (id === 'trade') { head('거래소', '탐사에서 가져온 광물을 크레딧으로 바꿉니다.'); row('광물', `개당 ${ORE_PRICE}C에 매입합니다.`, `${n(s.ore)}개 보유`, s.ore ? `모두 팔기 ${n(s.ore * ORE_PRICE)}C` : '팔 광물이 없습니다', !s.ore, () => { api.earn(s.ore * ORE_PRICE); s.ore = 0; api.sold(); render(id); }); }
  }
  $('panel-close').onclick = U.close; box.addEventListener('mousedown', e => { if (e.target === box) U.close(); });
  addEventListener('keydown', e => { if (U.open && (e.code === 'Escape' || e.code === 'KeyE')) { e.stopImmediatePropagation(); e.preventDefault(); U.close(); } }, true);
  return U;
}
