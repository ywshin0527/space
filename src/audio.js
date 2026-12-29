import { rand } from './util.js';
// Every sound is synthesised, so there is nothing to download.
export function createAudio() {
  let ac, master, sfx, music, noiseBuf, eng, engF, engG, wind, windG, pulse, muted = localStorage.getItem('vrx.mute') === '1', chord = 0, nextChord = 0;
  const init = () => {
    if (ac) { ac.resume(); return; }
    ac = new (window.AudioContext || window.webkitAudioContext)();
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.connect(ac.destination);
    master = ac.createGain(); master.gain.value = muted ? 0 : .8; master.connect(comp);
    sfx = ac.createGain(); sfx.connect(master); music = ac.createGain(); music.gain.value = .32; music.connect(master);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    eng = ac.createOscillator(); eng.type = 'sawtooth'; engF = ac.createBiquadFilter(); engF.type = 'lowpass'; engG = ac.createGain(); engG.gain.value = 0; eng.connect(engF).connect(engG).connect(sfx); eng.start();
    wind = ac.createBufferSource(); wind.buffer = noiseBuf; wind.loop = true; const wf = ac.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 320; windG = ac.createGain(); windG.gain.value = 0; wind.connect(wf).connect(windG).connect(sfx); wind.start();
    const po = ac.createOscillator(); po.type = 'triangle'; po.frequency.value = 55; pulse = ac.createGain(); pulse.gain.value = 0; const lfo = ac.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 3.6; const lg = ac.createGain(); lg.gain.value = .5; const vca = ac.createGain(); vca.gain.value = .5; lfo.connect(lg).connect(vca.gain); po.connect(vca).connect(pulse).connect(music); po.start(); lfo.start();
  };
  const env = (g, v, t, d) => { g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0008, t + d); };
  const tone = (type, f0, f1, d, v, delay = 0) => { if (!ac) return; const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d); env(g, v, t, d); o.connect(g).connect(sfx); o.start(t); o.stop(t + d); };
  const hiss = (f0, f1, d, v, type = 'lowpass', q = 1) => { if (!ac) return; const t = ac.currentTime, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + d); env(g, v, t, d); s.connect(f).connect(g).connect(sfx); s.start(t, rand(1)); s.stop(t + d); };
  const CH = [[55, 110, 164.8, 220, 329.6], [43.65, 87.3, 130.8, 174.6, 261.6], [65.4, 98, 130.8, 196, 293.7], [49, 98, 146.8, 185, 246.9]];
  return {
    init, get muted() { return muted; },
    toggle() { muted = !muted; localStorage.setItem('vrx.mute', muted ? '1' : '0'); if (master) master.gain.setTargetAtTime(muted ? 0 : .8, ac.currentTime, .05); return muted; },
    suspend() { ac?.suspend(); }, resume() { ac?.resume(); },
    laser() { tone('sawtooth', rand(1500, 1700), 240, .13, .11); tone('square', 3100, 500, .05, .035); hiss(5000, 900, .05, .05, 'highpass'); },
    cannon() { tone('square', rand(190, 220), 52, .07, .15); hiss(2600, 400, .06, .20); },
    missile() { hiss(500, 3200, .7, .32, 'bandpass', .8); tone('sawtooth', 120, 60, .5, .12); },
    enemyShot(v = .8) { tone('sawtooth', 720, 130, .16, .09 * v); },
    hit(shield) { shield ? tone('sine', 1500, 720, .07, .08) : (tone('triangle', 520, 210, .06, .12), hiss(3000, 700, .04, .07)); },
    explosion(v = 1) { hiss(1700, 55, 1.5, .85 * v); tone('sine', 120, 26, .9, .8 * v); hiss(6000, 700, .16, .35 * v, 'highpass'); },
    rock(v = 1) { hiss(800, 90, .7, .55 * v); tone('sine', 85, 32, .4, .35 * v); },
    hurt(shield) { shield ? (tone('sine', 380, 120, .28, .3), hiss(1900, 300, .2, .16, 'bandpass', 2)) : (hiss(700, 80, .4, .6), tone('square', 95, 38, .3, .28)); },
    pickup() { tone('sine', 740, 760, .09, .11); tone('sine', 1110, 1130, .16, .11, .06); },
    blink() { tone('sine', 180, 2300, .16, .25); hiss(400, 7000, .28, .28, 'bandpass', 2); },
    mirror() { tone('sine', 300, 900, .4, .2); tone('sine', 452, 1350, .4, .14); },
    reflect() { tone('triangle', 2200, 900, .14, .16); },
    deny() { tone('square', 150, 130, .1, .07); },
    alarm() { tone('square', 880, 880, .1, .05); tone('square', 660, 660, .1, .05, .13); },
    wave() { for (const [f, d] of [[110, 0], [138.6, .12], [164.8, .24]]) tone('sawtooth', f, f, 1.1, .1, d); },
    clear() { [440, 554, 659, 880].forEach((f, i) => tone('triangle', f, f, .5, .1, i * .09)); },
    ui() { tone('sine', 980, 1240, .07, .07); },
    step() { hiss(rand(240, 330), 90, .09, .20); },
    jet() { hiss(1500, 800, .13, .10, 'bandpass', .7); },
    buy() { [523, 784, 1046].forEach((f, i) => tone('triangle', f, f, .22, .12, i * .06)); },
    lock() { tone('sine', 1760, 1760, .05, .06); },
    update(th, boost, combat) {
      if (!ac || ac.state !== 'running') return; const t = ac.currentTime;
      eng.frequency.setTargetAtTime(34 + th * 26 + boost * 34, t, .12); engF.frequency.setTargetAtTime(90 + th * 260 + boost * 700, t, .12); engG.gain.setTargetAtTime(.05 + th * .11 + boost * .08, t, .1); windG.gain.setTargetAtTime(th * .10 + boost * .32, t, .15);
      pulse.gain.setTargetAtTime(combat ? .42 : 0, t, .8);
      if (t > nextChord) {
        const len = 9; nextChord = t + len; const notes = CH[chord++ % 4];
        for (const f of notes) for (const det of [-5, 6]) { const o = ac.createOscillator(), g = ac.createGain(), fl = ac.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det; fl.type = 'lowpass'; fl.frequency.setValueAtTime(180, t); fl.frequency.linearRampToValueAtTime(850, t + len * .5); fl.frequency.linearRampToValueAtTime(200, t + len * 1.35); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.055, t + 3.4); g.gain.linearRampToValueAtTime(0, t + len * 1.4); o.connect(fl).connect(g).connect(music); o.start(t); o.stop(t + len * 1.42); }
      }
    },
  };
}
