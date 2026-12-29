// Synthetic songs with known chords, beats and key, used to measure TRÒN engine accuracy.
// Not a substitute for real recordings: real mixes (vocals, reverb, distortion) are harder.
'use strict';
const PC = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const IV = { '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], sus4: [0, 5, 7], sus2: [0, 2, 7], dim: [0, 3, 6] };

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

// degrees in a major key: [semitones from tonic, quality]
const MAJOR_PROGS = [
  ['I', 'V', 'vi', 'IV'], ['vi', 'IV', 'I', 'V'], ['I', 'vi', 'IV', 'V'], ['IV', 'V', 'iii', 'vi'],
  ['I', 'iii', 'IV', 'V'], ['vi', 'ii', 'V', 'I'], ['I', 'V', 'vi', 'iii', 'IV', 'I', 'IV', 'V'], ['ii', 'V', 'I', 'vi'],
];
const DEG = { I: [0, ''], ii: [2, 'm'], iii: [4, 'm'], IV: [5, ''], V: [7, ''], vi: [9, 'm'], III: [4, ''], bVII: [10, ''] };
const MINOR_PROGS = [['i', 'VI', 'III', 'VII'], ['i', 'iv', 'V', 'i'], ['i', 'VII', 'VI', 'V'], ['VI', 'VII', 'i', 'i']];
const MDEG = { i: [0, 'm'], iv: [5, 'm'], v: [7, 'm'], V: [7, ''], VI: [8, ''], III: [3, ''], VII: [10, ''] };

function makeSong(seed, opts = {}) {
  const r = rng(seed);
  const pick = a => a[Math.floor(r() * a.length)];
  const sr = opts.sr || 22050;
  const minor = r() < 0.3;
  const tonic = Math.floor(r() * 12);
  const bpm = Math.round(68 + r() * 72);
  const tuningCents = Math.round((r() - 0.5) * 60);
  const tuneMul = Math.pow(2, tuningCents / 1200);
  const beat = 60 / bpm;
  const bars = opts.bars || 16;
  const vocab = opts.vocab || 'full';
  // chord list per bar (possibly 2 per bar)
  const prog = minor ? pick(MINOR_PROGS) : pick(MAJOR_PROGS);
  const timeline = []; // {startBeat, beats, root, q}
  let b = 0;
  const lead = 1; // one bar of drums only at start => "N"
  timeline.push({ startBeat: 0, beats: 4 * lead, root: -1, q: 'N' });
  b = 4 * lead;
  for (let bar = 0; bar < bars; bar++) {
    const sym = prog[bar % prog.length];
    let [off, q] = minor ? MDEG[sym] : DEG[sym];
    let root = (tonic + off) % 12;
    if (vocab === 'full') {
      if (!minor && sym === 'V' && r() < 0.4) q = '7';
      if (minor && sym === 'V' && r() < 0.5) q = '7';
      if (sym === 'ii' && r() < 0.25) q = 'm7';
      if (sym === 'vi' && r() < 0.15) q = 'm7';
      if (sym === 'I' && r() < 0.12) q = 'maj7';
      if (sym === 'IV' && r() < 0.1) q = 'maj7';
    }
    const split = r() < 0.22;
    if (split && vocab === 'full' && sym === 'V' && r() < 0.6) {
      timeline.push({ startBeat: b, beats: 2, root, q: 'sus4' });
      timeline.push({ startBeat: b + 2, beats: 2, root, q: q === 'sus4' ? '' : q });
    } else if (split) {
      // second half: secondary chord (e.g. III before vi, or next diatonic)
      const nsym = prog[(bar + 1) % prog.length];
      let [noff, nq] = minor ? MDEG[nsym] : DEG[nsym];
      if (!minor && nsym === 'vi' && vocab === 'full' && r() < 0.5) { noff = 4; nq = '7'; } // V/vi
      timeline.push({ startBeat: b, beats: 2, root, q });
      timeline.push({ startBeat: b + 2, beats: 2, root: (tonic + noff) % 12, q: nq });
    } else timeline.push({ startBeat: b, beats: 4, root, q });
    b += 4;
  }
  const totalBeats = b + 2;
  const dur = totalBeats * beat;
  const n = Math.ceil(dur * sr);
  const out = new Float32Array(n);
  const freq = midi => 440 * Math.pow(2, (midi - 69) / 12) * tuneMul;

  const inst = {
    piano: r() < 0.75, guitar: r() < 0.6, pad: r() < 0.3, bass: r() < 0.9, melody: r() < 0.7, drums: r() < 0.85,
  };
  if (!inst.piano && !inst.guitar && !inst.pad) inst.piano = true;
  const jitter = () => (r() - 0.5) * 0.02;

  function tone(f, t0, len, amp, kind) {
    const start = Math.max(0, Math.floor((t0 + jitter()) * sr));
    const L = Math.min(n - start, Math.floor(len * sr));
    if (L <= 0 || f > sr / 2) return;
    const H = kind === 'bass' ? 6 : kind === 'pad' ? 5 : 9;
    const tau = kind === 'piano' ? 0.9 : kind === 'guitar' ? 0.55 : kind === 'bass' ? 0.8 : kind === 'pad' ? 4 : 0.6;
    for (let h = 1; h <= H; h++) {
      const fh = f * h * (kind === 'piano' ? (1 + 0.0004 * h * h) : 1);
      if (fh > sr / 2 - 200) break;
      const ah = amp * (kind === 'guitar' ? 1 / Math.pow(h, 0.9) : kind === 'pad' ? 1 / (h * h) : 1 / Math.pow(h, 1.3));
      const w = 2 * Math.PI * fh / sr, decay = Math.exp(-(1 + 0.35 * h) / (tau * sr));
      let env = 1, ph = r() * 6.28;
      for (let i = 0; i < L; i++) {
        const att = i < 0.006 * sr ? i / (0.006 * sr) : 1;
        out[start + i] += ah * env * att * Math.sin(w * i + ph);
        env *= decay;
      }
    }
  }
  function noise(t0, len, amp, bright) {
    const start = Math.max(0, Math.floor(t0 * sr)), L = Math.min(n - start, Math.floor(len * sr));
    let lp = 0;
    for (let i = 0; i < L; i++) {
      const w = r() * 2 - 1; lp = bright ? w - lp * 0.5 : lp * 0.7 + w * 0.3;
      out[start + i] += amp * lp * Math.exp(-i / (0.05 * sr * (bright ? 0.6 : 2)));
    }
  }
  function kick(t0, amp) {
    const start = Math.floor(t0 * sr), L = Math.min(n - start, Math.floor(0.25 * sr));
    let ph = 0;
    for (let i = 0; i < L; i++) { const f = 50 + 90 * Math.exp(-i / (0.03 * sr)); ph += 2 * Math.PI * f / sr; out[start + i] += amp * Math.sin(ph) * Math.exp(-i / (0.08 * sr)); }
  }

  const hard = !!opts.hard;
  function voice(f0, t0, len, amp) {
    const start = Math.max(0, Math.floor((t0 + jitter()) * sr)), L = Math.min(n - start, Math.floor(len * sr));
    if (L <= 0) return;
    const vib = 5 + r() * 2, depth = 0.01 + r() * 0.015, glide = (r() - 0.5) * 0.06;
    let ph = 0;
    for (let i = 0; i < L; i++) {
      const tt = i / sr, g = Math.min(1, tt / 0.08);
      const f = f0 * (1 + glide * Math.exp(-tt / 0.05)) * (1 + depth * g * Math.sin(2 * Math.PI * vib * tt));
      ph += 2 * Math.PI * f / sr;
      const env = Math.min(1, tt / 0.04) * Math.min(1, (L - i) / (0.05 * sr));
      let v = 0; for (let h = 1; h <= 7; h++) v += Math.sin(h * ph) * (h === 1 ? 1 : h === 2 ? 0.8 : h === 3 ? 0.6 : 0.3 / h);
      out[start + i] += amp * env * v;
    }
  }
  const scale = minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
  for (const c of timeline) {
    const t0 = c.startBeat * beat, len = c.beats * beat;
    if (c.q === 'N') continue;
    const ivs = IV[c.q];
    const pcs = ivs.map(i => (c.root + i) % 12);
    // piano: chord in 52..72, random inversion, struck each beat or each 2 beats
    if (inst.piano) {
      const inv = Math.floor(r() * ivs.length);
      const notes = ivs.map((iv, i) => { let m = 48 + ((c.root + iv) % 12); if (i < inv) m += 12; while (m < 52) m += 12; return m; });
      const every = r() < 0.5 ? 1 : 2;
      for (let k = 0; k < c.beats; k += every) for (const m of notes) tone(freq(m), t0 + k * beat, every * beat * 1.1, 0.12 * (0.8 + 0.4 * r()), 'piano');
    }
    if (inst.guitar) {
      // spread voicing from ~E2 to E4 with root near bottom
      const notes = [];
      let m = 40 + ((c.root - 4 + 12) % 12);
      notes.push(m);
      let idx = 1;
      while (notes.length < 6) { const pc = pcs[idx % pcs.length]; m = m + 1; while (((m % 12) + 12) % 12 !== pc) m++; notes.push(m); idx++; }
      for (let k = 0; k < c.beats * 2; k++) {
        const down = k % 2 === 0;
        const set = down ? notes : notes.slice(2);
        set.forEach((mm, j) => tone(freq(mm), t0 + k * beat / 2 + j * 0.008, beat * 0.6, 0.06 * (down ? 1 : 0.6), 'guitar'));
      }
    }
    if (inst.pad) for (const iv of ivs) tone(freq(60 + ((c.root + iv) % 12)), t0, len, 0.05, 'pad');
    if (inst.bass) {
      const base = 28 + ((c.root - 4 + 12) % 12) + 12 * (r() < 0.5 ? 0 : 1);
      for (let k = 0; k < c.beats; k += 2) {
        const passing = k > 0 && r() < 0.25 ? base + 7 : base;
        tone(freq(passing), t0 + k * beat, beat * 1.8, 0.25, 'bass');
      }
    }
    if (hard) {
      // sung line, longer notes, louder than accompaniment, ~35% non-chord tones
      for (let k = 0; k < c.beats; k++) {
        if (r() < 0.2) continue;
        const pc = r() < 0.65 ? pick(pcs) : (tonic + pick(scale)) % 12;
        voice(freq(64 + ((pc - 4 + 12) % 12)), t0 + k * beat, beat * (r() < 0.5 ? 1 : 0.5), 0.16);
      }
      // colour tones on the keys: add9 / 6 / sus
      if (r() < 0.35) tone(freq(62 + ((c.root + pick([2, 9, 5])) % 12)), t0 + beat, beat * 2, 0.07, 'piano');
    }
    if (inst.melody) {
      for (let k = 0; k < c.beats * 2; k++) {
        if (r() < 0.3) continue;
        const strong = k % 2 === 0;
        const pc = strong && r() < 0.7 ? pick(pcs) : (tonic + pick(scale)) % 12;
        const m = 72 + ((pc - 0 + 12) % 12) - (r() < 0.4 ? 12 : 0);
        tone(freq(m), t0 + k * beat / 2, beat * 0.5, 0.09, 'lead');
      }
    }
  }
  if (inst.drums) for (let k = 0; k < totalBeats; k++) {
    const t = k * beat;
    if (k % 2 === 0) kick(t, 0.5);
    if (k % 2 === 1) noise(t, 0.2, 0.18, false);
    noise(t, 0.05, 0.05, true); noise(t + beat / 2, 0.05, 0.04, true);
  }
  if (hard) { // simple reverb: three feedback combs
    const wet = new Float32Array(n);
    for (const [ms, g] of [[37, 0.55], [53, 0.5], [71, 0.45]]) { const d = Math.floor(ms / 1000 * sr); const buf = new Float32Array(n); for (let i = 0; i < n; i++) { buf[i] = out[i] + (i >= d ? g * buf[i - d] : 0); wet[i] += buf[i] / 3; } }
    for (let i = 0; i < n; i++) out[i] = 0.65 * out[i] + 0.45 * wet[i];
  }
  for (let i = 0; i < n; i++) out[i] += (r() - 0.5) * (hard ? 0.03 : 0.004);
  let mx = 0; for (let i = 0; i < n; i++) mx = Math.max(mx, Math.abs(out[i]));
  for (let i = 0; i < n; i++) out[i] *= 0.9 / mx;
  const labels = timeline.map(c => ({ start: c.startBeat * beat, end: (c.startBeat + c.beats) * beat, name: c.root < 0 ? 'N' : PC[c.root] + c.q, root: c.root, q: c.q }));
  return { samples: out, sr, labels, bpm, key: PC[tonic] + (minor ? 'm' : ''), tuningCents, inst, duration: dur };
}

function writeWav(path, samples, sr) {
  const fs = require('fs');
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + samples.length * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28);
  buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(samples[i] * 32767))), 44 + i * 2);
  fs.writeFileSync(path, buf);
}

module.exports = { makeSong, writeWav, PC, IV };
