// Stereo synthetic songs: instruments panned, voice in the centre, phrases from real Vietnamese lyric lines.
'use strict';
const A = require('../src/align.js');
const LYR = `Không thấy vui quá, cũng chẳng buồn thêm
Cà phê buổi sáng chưa kịp pha, cầm lên chiếc áo bước ra bên ngoài
Ngoài kia đường phố đông người đi qua
Tiếng xe hòa những gương mặt vội vã
Thứ Ba là thế, ngày dài lê thê, chờ màu nắng tắt phía nơi cuối trời
Dù biết đường nào rồi cũng, dừng chân khi đèn đỏ sáng
Sao ai vẫn tự lừa dối: Rằng đường đời mãi là đèn xanh!
Bỏ quên muộn phiền ngày qua
Để thứ Ba đi qua nhẹ nhàng
Hồi chuông tan ca lại ngân xa, có những tin nhắn không cần hồi âm
Đèn phố vừa sáng bên hoàng hôn, và ta bỗng thấy bình yên trong lòng
Dù biết đường nào rồi cũng, dừng chân khi đèn đỏ sáng
Cứ bước đi không vội vã, mọi chuyện rồi cũng sẽ qua`.split('\n');
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function make(seed, opt = {}) {
  const r = rng(seed), sr = 22050, bpm = 90 + Math.floor(r() * 40), beat = 60 / bpm;
  // vocal plan
  const bar = 4 * beat; let barI = 4; const truth = [], notes = [];
  for (const line of LYR) {
    const pick = r() < 0.4 ? beat * (r() < 0.5 ? 1 : 0.5) : 0;
    let t = barI * bar - pick; truth.push(t);
    const n = A.syllables(line);
    for (let k = 0; k < n; k++) { const d = (r() < 0.12 ? 0.9 : 0.25 + r() * 0.25) * (beat / 0.55); notes.push({ t, d: d * 0.92, m: 60 + Math.floor(r() * 12) }); t += d; }
    barI = Math.ceil((t + 0.3) / bar) + (r() < 0.5 ? 0 : 1) + (r() < 0.2 ? 2 : 0);
  }
  const t = barI * bar; const dur = t + 5, n = Math.ceil(dur * sr), Lc = new Float32Array(n), Rc = new Float32Array(n);
  const add = (pan, f, t0, len, amp, H, tau, vib) => {
    const s0 = Math.floor(t0 * sr), L = Math.min(n - s0, Math.floor(len * sr)); if (L <= 0) return;
    const gl = Math.cos(pan * Math.PI / 2), gr = Math.sin(pan * Math.PI / 2);
    let ph = 0;
    for (let i = 0; i < L; i++) {
      const tt = i / sr, fv = f * (1 + (vib ? 0.012 * Math.sin(2 * Math.PI * 5.5 * tt) * Math.min(1, tt / 0.15) : 0));
      ph += 2 * Math.PI * fv / sr;
      let v = 0; for (let h = 1; h <= H; h++) v += Math.sin(h * ph) / Math.pow(h, vib ? 0.8 : 1.2);
      const env = (vib ? Math.min(1, tt / 0.03) * Math.min(1, (L - i) / (0.03 * sr)) : Math.min(1, tt / 0.005) * Math.exp(-tt / tau));
      const x = amp * env * v; Lc[s0 + i] += x * gl; Rc[s0 + i] += x * gr;
    }
  };
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  const prog = [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]];
  for (let b = 0, k = 0; b * beat < dur - 1; b++) {
    const ch = prog[Math.floor(b / 4) % 4];
    if (b % 2 === 0) ch.forEach((iv, j) => add(0.15 + 0.1 * j, mtof(55 + iv), b * beat, beat * 2, 0.07, 7, 0.9, false)); // piano left
    for (let e = 0; e < 2; e++) ch.forEach(iv => add(0.85, mtof(64 + iv), b * beat + e * beat / 2, beat * 0.45, opt.wideGtr ? 0.05 : 0.04, 6, 0.4, false)); // guitar right
    add(0.5, mtof(36 + ch[0]), b * beat, beat * 0.9, 0.18, 5, 0.6, false); // bass centre
    // drums centre
    const s0 = Math.floor(b * beat * sr); for (let i = 0; i < 0.12 * sr && s0 + i < n; i++) { const x = (b % 2 ? (r() * 2 - 1) * 0.12 : 0.35 * Math.sin(2 * Math.PI * 60 * i / sr)) * Math.exp(-i / (0.04 * sr)); Lc[s0 + i] += x * 0.7; Rc[s0 + i] += x * 0.7; }
  }
  if (!opt.instrumental) for (const nt of notes) add(0.5, mtof(nt.m), nt.t, nt.d, 0.11, 10, 0, true);
  for (let i = 0; i < n; i++) { Lc[i] += (r() - 0.5) * 0.01; Rc[i] += (r() - 0.5) * 0.01; }
  const bars = []; for (let x = 0; x < dur; x += bar) bars.push(x); return { L: Lc, R: opt.mono ? null : Rc, sr, truth, dur, bars };
}
(async () => {
  const mono = process.argv[2] === 'mono';
  let all = [];
  for (let s = 1; s <= 8; s++) {
    const g = make(100 + s * 13, { mono });
    const L = mono ? g.L.map((x, i) => x + 0) : g.L;
    const res = await A.alignLyrics(L, g.R, g.sr, LYR, { bars: process.argv[3] === 'nobars' ? null : g.bars });
    const err = res.times.map((t, i) => Math.abs(t - g.truth[i]));
    all.push(...err);
    console.log(`song ${s}: phrases ${res.phrases} fallback ${res.fallback} median err ${err.slice().sort((a, b) => a - b)[Math.floor(err.length / 2)].toFixed(2)}s  ≤0.5s ${err.filter(e => e <= 0.5).length}/${err.length}  ≤1s ${err.filter(e => e <= 1).length}/${err.length}`);
  }
  all.sort((a, b) => a - b);
  console.log(`ALL ${mono ? 'mono' : 'stereo'}: median ${all[Math.floor(all.length / 2)].toFixed(2)}s, within 0.5s ${(all.filter(e => e <= .5).length / all.length * 100).toFixed(0)}%, within 1s ${(all.filter(e => e <= 1).length / all.length * 100).toFixed(0)}%`);
})();
