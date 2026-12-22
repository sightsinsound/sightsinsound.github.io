/* Shared sounds, sequencer and MIDI export for the lessons. */
const Kit = (() => {
  let ctx, bus, noiseBuf;
  const mtof = m => 440 * 2 ** ((m - 69) / 12);
  const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  const nn = m => NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
  function ac() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      bus = ctx.createGain(); bus.gain.value = .8;
      const c = ctx.createDynamicsCompressor(); c.threshold.value = -8; c.ratio.value = 6; c.attack.value = .004; c.release.value = .12;
      bus.connect(c); c.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    ctx.resume(); return ctx;
  }
  const env = (t, g, a, d) => { const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(.0001, t + a + d); return e };
  function noise(t, { g = .3, d = .05, a = .001, type = 'highpass', f = 7000, q = .7, dest = bus }) {
    const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), e = env(t, g, a, d);
    s.buffer = noiseBuf; b.type = type; b.frequency.value = f; b.Q.value = q;
    s.connect(b); b.connect(e); e.connect(dest); s.start(t, Math.random() * .4); s.stop(t + a + d + .02);
  }
  function tone(t, { f = 200, f2 = f, sweep = .03, g = .3, a = .001, d = .15, type = 'sine', dest = bus }) {
    const o = ctx.createOscillator(), e = env(t, g, a, d);
    o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + sweep);
    o.connect(e); e.connect(dest); o.start(t); o.stop(t + a + d + .02);
  }
  const V = {
    kick: (t, v = 1) => { tone(t, { f: 180, f2: 48, sweep: .05, g: .95 * v, d: .3 }); noise(t, { g: .12 * v, d: .006, f: 3000 }) },
    clap: (t, v = 1) => { [0, .011, .022].forEach(o => noise(t + o, { g: .3 * v, d: .012, type: 'bandpass', f: 1500, q: .9 })); noise(t + .03, { g: .34 * v, d: .13, type: 'bandpass', f: 1400, q: .8 }) },
    snare: (t, v = 1) => { tone(t, { f: 230, f2: 180, g: .3 * v, d: .08 }); noise(t, { g: .32 * v, d: .1, type: 'bandpass', f: 2600, q: .5 }) },
    rim: (t, v = 1) => { tone(t, { f: 820, f2: 780, g: .22 * v, d: .03, type: 'triangle' }); noise(t, { g: .1 * v, d: .012, f: 4000 }) },
    hat: (t, v = 1) => noise(t, { g: .2 * v, d: .035, f: 8200 }),
    open: (t, v = 1) => noise(t, { g: .2 * v, d: .19, f: 7200 }),
    shaker: (t, v = 1) => noise(t, { g: .13 * v, a: .018, d: .05, type: 'bandpass', f: 6200, q: .8 }),
    perc: (t, v = 1) => tone(t, { f: 420, f2: 300, g: .26 * v, d: .1 }),
    tom: (t, v = 1) => tone(t, { f: 190, f2: 120, g: .35 * v, d: .18 }),
    riser: (t, v = 1, len = 4) => { const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), e = ctx.createGain(); s.buffer = noiseBuf; s.loop = true; b.type = 'bandpass'; b.Q.value = 1.4; b.frequency.setValueAtTime(400, t); b.frequency.exponentialRampToValueAtTime(7000, t + len); e.gain.setValueAtTime(.001, t); e.gain.exponentialRampToValueAtTime(.14 * v, t + len); s.connect(b); b.connect(e); e.connect(bus); s.start(t); s.stop(t + len) }
  };
  /* One synth note. cut = resting filter frequency, open = how far the envelope lifts it. */
  function note(t, len, m, { type = 'sawtooth', g = .15, a = .004, r = .06, cut = 900, open = 0, dec = .15, q = 1, det = 0, dest = bus } = {}) {
    const f = ctx.createBiquadFilter(), e = ctx.createGain(), end = t + Math.max(len, a + .01);
    f.type = 'lowpass'; f.Q.value = q; f.frequency.setValueAtTime(cut + open, t); f.frequency.exponentialRampToValueAtTime(cut, t + dec);
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.setValueAtTime(g, end); e.gain.linearRampToValueAtTime(0, end + r);
    (det ? [-det, det] : [0]).forEach(c => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = mtof(m); o.detune.value = c; o.connect(f); o.start(t); o.stop(end + r + .02) });
    f.connect(e); e.connect(dest); return e;
  }
  /* A gain node that dips on every kick: call .hit(t) with each kick. */
  function ducker(depth = .6, rel = .18) { const g = ac().createGain(); g.connect(bus); g.hit = t => { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(1 - depth, t); g.gain.linearRampToValueAtTime(1, t + rel) }; return g }

  /* 16th-note sequencer. on(step, time, stepLength) schedules; ui(step) follows on screen. */
  function transport({ bpm, swing = () => 50, steps, on, ui, state }) {
    let timer = null, step = 0, next = 0, q = [];
    const t = {
      get playing() { return !!timer },
      play(from = 0) { ac(); if (timer) t.stop(); step = from; next = ctx.currentTime + .06; q = []; timer = setInterval(t.tick, 25); t.tick(); state && state(true); requestAnimationFrame(t.follow) },
      stop() { clearInterval(timer); timer = null; state && state(false); ui && ui(-1) },
      toggle() { t.playing ? t.stop() : t.play() },
      tick() { while (next < ctx.currentTime + .13) { const L = 60 / bpm() / 4, s = step % steps(), at = next + (s % 2 ? (swing() * 2 / 100 - 1) * L : 0); on(s, at, L); q.push([s, at]); step = s + 1; next += L } },
      follow() { if (!timer) return; let s = null; while (q.length && q[0][1] <= ctx.currentTime) s = q.shift()[0]; if (s !== null && ui) ui(s); requestAnimationFrame(t.follow) }
    };
    document.addEventListener('visibilitychange', () => { if (document.hidden && timer) t.stop() });
    return t;
  }

  /* tracks: [{name, ch, notes: [[start16th, length16ths, pitch, velocity]]}] */
  function midi(bpm, tracks) {
    const T = 24, S = s => [...new TextEncoder().encode(s)], w32 = v => [v >>> 24 & 255, v >>> 16 & 255, v >>> 8 & 255, v & 255];
    const vl = n => { const o = [n & 127]; while (n >>= 7) o.unshift(n & 127 | 128); return o };
    const chunk = d => [...S('MTrk'), ...w32(d.length), ...d], us = Math.round(6e7 / bpm);
    const out = [...S('MThd'), 0, 0, 0, 6, 0, 1, 0, tracks.length + 1, 0, T * 4, ...chunk([0, 255, 81, 3, us >> 16 & 255, us >> 8 & 255, us & 255, 0, 255, 47, 0])];
    tracks.forEach(k => {
      const ev = []; k.notes.forEach(([s, l, p, v]) => { const a = Math.max(0, Math.round(s * T)); ev.push([a, 1, [144 + k.ch, p, v]], [a + Math.max(2, Math.round(l * T) - 1), 0, [128 + k.ch, p, 0]]) });
      ev.sort((x, y) => x[0] - y[0] || x[1] - y[1]); let c = 0; const nm = S(k.name), d = [0, 255, 3, nm.length, ...nm];
      ev.forEach(([a, , b]) => { d.push(...vl(a - c), ...b); c = a }); d.push(0, 255, 47, 0); out.push(...chunk(d));
    });
    return new Uint8Array(out);
  }
  function save(name, data) { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([data], { type: 'audio/midi' })); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000) }
  const store = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify(v)) } catch (e) { return null } };
  return { ac, get bus() { return bus }, get now() { return ctx.currentTime }, V, note, noise, tone, ducker, transport, midi, save, store, mtof, nn, NAMES };
})();
