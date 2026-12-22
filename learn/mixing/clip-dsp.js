/* Audio maths for the clipping demo. No DOM here, so it also runs in Node. */
(root => {
const SR = 44100, BPM = 122, STEP = 60 / BPM / 4, BARS = 2;
const N = Math.round(STEP * 16 * BARS * SR);
const db = x => 20 * Math.log10(Math.max(x, 1e-9)), lin = d => Math.pow(10, d / 20);
const peak = x => { let p = 0; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > p) p = a } return p };
const rms = x => { let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i]; return Math.sqrt(s / x.length) };
const scale = (x, g) => x.map(v => v * g);
const add = (...xs) => { const o = new Float64Array(N); xs.forEach(x => { for (let i = 0; i < N; i++) o[i] += x[i] }); return o };

function biquad(x, b0, b1, b2, a1, a2) {
  const o = new Float64Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = x[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; o[i] = y }
  return o;
}
function filt(x, type, f, q = .707) {
  const w = 2 * Math.PI * f / SR, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
  const b = type === 'lp' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : type === 'hp' ? [(1 + c) / 2, -(1 + c), (1 + c) / 2] : [al, 0, -al];
  return biquad(x, b[0] / a0, b[1] / a0, b[2] / a0, -2 * c / a0, (1 - al) / a0);
}

/* A two-bar melodic house loop, balanced to the starting levels taught on the page. */
function makeStems() {
  let seed = 7; const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1 };
  const at = (s, len, f) => (o) => { const i0 = Math.round(s * STEP * SR), n = Math.round(len * SR); for (let i = 0; i < n; i++) o[(i0 + i) % N] += f(i / SR) };
  const lay = evs => { const o = new Float64Array(N); evs.forEach(e => e(o)); return o };
  const beats = [...Array(8).keys()].map(i => i * 4);
  const kick = lay(beats.map(s => { let ph = 0; return at(s, .32, t => { ph += 2 * Math.PI * (49 + 170 * Math.exp(-t / .018)) / SR; return Math.sin(ph) * Math.exp(-t / .13) * Math.min(1, (.32 - t) / .03) + noise() * .25 * Math.exp(-t / .003) }) }));
  const clap = filt(lay([4, 12, 20, 28].map(s => at(s, .22, t => noise() * (Math.exp(-t / .055) * .7 + (t < .03 ? Math.exp(-(t % .01) / .003) : 0))))), 'bp', 1500, .8);
  const hat = filt(lay(beats.map(s => at(s + 2, .1, t => noise() * Math.exp(-t / .03)))), 'hp', 7000);
  const tops = filt(lay([...Array(32).keys()].map(s => at(s, .04, t => noise() * Math.exp(-t / .01) * (s % 4 === 3 ? 1 : .5)))), 'hp', 9000);
  const root = s => s < 8 ? 0 : s < 16 ? -4 : s < 24 ? 3 : -2;
  const roll = []; for (let b = 0; b < 8; b++) for (let k = 1; k < 4; k++) roll.push(b * 4 + k);
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  const env = (t, L) => Math.min(1, t / .004) * Math.min(1, (L - t) / .012);
  const L16 = STEP * .95;
  const sub = lay(roll.map(s => { const f = hz(33 + root(s)); return at(s, L16, t => Math.sin(2 * Math.PI * f * t) * env(t, L16)) }));
  const saw = (f, t) => { let v = 0; for (let h = 1; h <= 14; h++) v += Math.sin(2 * Math.PI * f * h * t) / h; return v };
  const mid = filt(filt(lay(roll.map(s => { const f = hz(45 + root(s)); return at(s, L16, t => saw(f, t) * env(t, L16) * Math.exp(-t / .08)) })), 'lp', 900), 'hp', 90);
  const chord = [[57, 60, 64, 67], [53, 57, 60, 64], [60, 64, 67, 71], [55, 59, 62, 64]];
  const duck = t => { const p = (t / (STEP * 4)) % 1; return Math.min(1, .45 + .55 * Math.min(1, p / .45)) };
  let pad = filt(lay(chord.flatMap((c, k) => c.map((m, j) => at(k * 8, STEP * 8, t => saw(hz(m) * (1 + (j - 1.5) * .0012), t) * Math.min(1, t / .02) * Math.min(1, (STEP * 8 - t) / .03))))), 'lp', 1800);
  pad = filt(pad, 'hp', 150).map((v, i) => v * duck(i / SR));
  const toPeak = (x, d) => scale(x, lin(d) / peak(x)), toRms = (x, d) => scale(x, lin(d) / rms(x));
  const kickL = toPeak(kick, -12), top = add(toPeak(clap, -14), toPeak(hat, -16), toRms(tops, -36));
  const subL = toRms(sub, -20), rest = add(toRms(mid, -28), toRms(pad, -28));
  return {
    drums: add(kickL, top), kick: kickL, top,
    music: add(subL, rest), sub: subL, rest
  };
}

/* Clipper with first-order antiderivative anti-aliasing. knee 0 = hard, up to 1 = soft. */
function clip(x, c, knee) {
  const a = c * (1 - knee * .5), k = c - a;
  const f = v => { const s = v < 0 ? -1 : 1, u = v * s; return s * (u <= a ? u : u >= a + 2 * k ? c : u - (u - a) * (u - a) / (4 * k)) };
  const Fa = u => u * u / 2 - (k ? (u - a) ** 3 / (12 * k) : 0), top = a + 2 * k;
  const F = v => { const u = Math.abs(v); return u <= a ? u * u / 2 : u >= top ? Fa(top) + c * (u - top) : Fa(u) };
  const o = new Float64Array(x.length); let p = x[x.length - 1], Fp = F(p);
  for (let i = 0; i < x.length; i++) { const v = x[i], Fv = F(v), d = v - p; o[i] = Math.abs(d) < 1e-6 ? f((v + p) / 2) : (Fv - Fp) / d; p = v; Fp = Fv }
  return o;
}

/* Look-ahead brickwall limiter. The loop is run twice so the start is already settled. */
function limit(x, gain, ceiling, rel = .09) {
  const n = x.length, L = Math.round(.002 * SR), M = n * 2, rc = Math.exp(-1 / (rel * SR));
  const need = new Float64Array(M), out = new Float64Array(n), gr = new Float64Array(n);
  for (let i = 0; i < M; i++) { const a = Math.abs(x[i % n] * gain); need[i] = a > ceiling ? ceiling / a : 1 }
  const q = new Int32Array(M); let h = 0, t = 0, g = 1, sum = L; const hist = new Float64Array(L).fill(1);
  for (let i = 0; i < M; i++) {
    while (t > h && need[q[t - 1]] >= need[i]) t--;
    q[t++] = i; while (q[h] <= i - L) h++;
    const m = need[q[h]];
    g = m < g ? m : 1 - (1 - g) * rc; if (g > m) g = m;
    sum += g - hist[i % L]; hist[i % L] = g;
    const j = i - L + 1; if (j >= n) { const v = Math.min(1, sum / L); gr[j - n] = v; out[j - n] = x[j - n] * gain * v }
  }
  for (let j = n - L + 1; j < n; j++) { gr[j] = gr[n - L]; out[j] = Math.max(-ceiling, Math.min(ceiling, x[j] * gain * gr[j])) }
  return { out, gr };
}

/* K-weighted loudness (ITU-R BS.1770), ungated, for a mono signal on two speakers. */
function lufs(x) {
  const shelf = (() => { const G = 3.999843853973347, Q = .7071752369554196, K = Math.tan(Math.PI * 1681.974450955533 / SR), Vh = Math.pow(10, G / 20), Vb = Math.pow(Vh, .4996667741545416), a0 = 1 + K / Q + K * K;
    return [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0] })();
  const hp = (() => { const Q = .5003270373238773, K = Math.tan(Math.PI * 38.13547087602444 / SR), a0 = 1 + K / Q + K * K; return [1, -2, 1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0] })();
  const y = biquad(biquad(x, ...shelf), ...hp); let s = 0; for (let i = 0; i < y.length; i++) s += y[i] * y[i];
  return -.691 + 10 * Math.log10(2 * s / y.length);
}

/* Find the limiter gain that reaches a loudness target. */
function toLoudness(x, target, ceiling) {
  let lo = -6, hi = 36, r;
  for (let i = 0; i < 11; i++) { const m = (lo + hi) / 2; r = limit(x, lin(m), ceiling); r.gain = m; if (lufs(r.out) < target) lo = m; else hi = m }
  r.loud = lufs(r.out); let mx = 1, busy = 0;
  for (const g of r.gr) { if (g < mx) mx = g; if (g < .944) busy++ }
  r.max = -db(mx); r.busy = busy / r.gr.length; return r;
}

/* The two chains being compared: limiter alone, and bus clip + mix clip + limiter.
   on: 'drums' clips the drum group, 'kb' clips kick and sub together. */
function render(st, { drumClip, mixClip, knee, target, on = 'drums', ceiling = lin(-1) }) {
  const dry = add(st.drums, st.music);
  const bus = on === 'kb' ? add(st.kick, st.sub) : st.drums, others = on === 'kb' ? add(st.top, st.rest) : st.music;
  const cut = drumClip > 0 ? clip(bus, peak(bus) * lin(-drumClip), knee) : bus;
  let mix = add(cut, others); if (mixClip > 0) mix = clip(mix, peak(mix) * lin(-mixClip), knee);
  const a = toLoudness(dry, target, ceiling), b = toLoudness(mix, target, ceiling);
  return { dry, mix, a, b, busPeak: db(peak(bus)), cutPeak: db(peak(cut)), removed: dry.map((v, i) => v - mix[i]), dryPeak: db(peak(dry)), mixPeak: db(peak(mix)), dryLoud: lufs(dry), mixLoud: lufs(mix) };
}
const api = { SR, N, STEP, db, lin, peak, rms, add, filt, makeStems, clip, limit, lufs, render };
if (typeof module !== 'undefined') module.exports = api; else root.ClipDSP = api;
})(typeof window !== 'undefined' ? window : globalThis);
