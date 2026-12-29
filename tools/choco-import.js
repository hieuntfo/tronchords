#!/usr/bin/env node
/* Import open chord charts from ChoCo (the Chord Corpus, CC BY 4.0 for the partitions used here)
   into TRÒN: ChordPro chord charts (chords only, no lyrics), grouped by topic.
   Usage: node tools/choco-import.js /path/to/choco
   Writes: public/kho/index.json, public/kho/<topic>.json, data/kho-mo.csv (for the Google Sheet) */
'use strict';
const fs = require('fs'), path = require('path');
const TT = require('../src/theory.js');
const ROOT = process.argv[2] || '/home/claude/smashub/choco';
const P = p => path.join(ROOT, 'partitions', p, 'choco');
const OUT = path.join(__dirname, '..', 'public', 'kho');
fs.mkdirSync(OUT, { recursive: true });

// ---------- chord labels -> TRÒN names ----------
const SHORT = { maj: [0, 4, 7], min: [0, 3, 7], dim: [0, 3, 6], aug: [0, 4, 8], maj7: [0, 4, 7, 11], min7: [0, 3, 7, 10], '7': [0, 4, 7, 10], dim7: [0, 3, 6, 9], hdim7: [0, 3, 6, 10], hdim: [0, 3, 6, 10], minmaj7: [0, 3, 7, 11], maj6: [0, 4, 7, 9], min6: [0, 3, 7, 9], '6': [0, 4, 7, 9], '9': [0, 4, 7, 10, 14], maj9: [0, 4, 7, 11, 14], min9: [0, 3, 7, 10, 14], sus4: [0, 5, 7], sus2: [0, 2, 7], '11': [0, 4, 7, 10, 14, 17], min11: [0, 3, 7, 10, 14, 17], '13': [0, 4, 7, 10, 14, 21], maj13: [0, 4, 7, 11, 14, 21], min13: [0, 3, 7, 10, 14, 21], '1': [0], '5': [0, 7] };
const DEG = { '1': 0, b2: 1, '2': 2, '#2': 3, b3: 3, '3': 4, '4': 5, '#4': 6, b5: 6, '5': 7, '#5': 8, b6: 8, '6': 9, bb7: 9, b7: 10, '7': 11, b9: 13, '9': 14, '#9': 15, '11': 17, '#11': 18, b13: 20, '13': 21 };
const deg = d => DEG[String(d).replace(/s/g, '#')];
function classify(iv) {
  const S = new Set(iv.map(x => x % 12)), has = n => S.has(n), ext = n => iv.includes(n) || iv.includes(n - 12);
  const maj3 = has(4), min3 = has(3) && !maj3;
  if (min3 && has(6) && !has(7)) return has(10) ? 'm7b5' : has(9) ? 'dim7' : 'dim';
  if (maj3 && has(8) && !has(7)) return 'aug';
  if (!maj3 && !min3) { if (has(5) && has(10)) return '7sus4'; if (has(5)) return 'sus4'; if (has(2)) return 'sus2'; return has(7) ? '5' : ''; }
  if (maj3) {
    if (has(10)) return ext(21) ? '13' : ext(17) && !ext(21) && iv.includes(17) ? '11' : ext(14) ? '9' : '7';
    if (has(11)) return ext(14) ? 'maj9' : 'maj7';
    if (has(9)) return '6';
    if (has(2)) return 'add9';
    return '';
  }
  if (has(10)) return ext(14) ? 'm9' : 'm7';
  if (has(9) && !has(11)) return 'm6';
  return 'm';
}
const NOTE = /^([A-G])((?:#|b|-|♯|♭){0,2})/;
function rootPc(r, acc) { let pc = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[r]; for (const a of acc || '') pc += (a === '#' || a === '♯') ? 1 : -1; return (pc + 12) % 12; }
function spell(r, acc) { return r + String(acc || '').replace(/-/g, 'b').replace(/♯/g, '#').replace(/♭/g, 'b').replace(/^(bb|##)$/, m => m); }
function nameOf(rootStr, suffix, bassPc, rpc) {
  let root = rootStr; if (/bb|##/.test(root)) root = TT.name(rpc, '', -1, /b/.test(root));
  const flats = /b/.test(root);
  const n = root + suffix + (bassPc >= 0 && bassPc !== rpc ? '/' + TT.name(bassPc, '', -1, flats) : '');
  return TT.parseChord(n) ? n : TT.parseChord(root + suffix) ? root + suffix : root;
}
function harte(v) {
  if (!v || v === 'N' || v === 'X') return null;
  const m = /^([A-G])([#b]*):?([^/]*)(?:\/(.+))?$/.exec(v.trim()); if (!m) return null;
  const rpc = rootPc(m[1], m[2]); let q = m[3] || 'maj', add = '';
  const pm = /^([a-z0-9]*)\((.*)\)$/.exec(q); if (pm) { q = pm[1]; add = pm[2]; }
  let iv = q ? (SHORT[q] || SHORT.maj).slice() : [0];
  if (!q && !add) iv = SHORT.maj.slice();
  if (add) for (const t of add.split(',')) { const s = t.trim(); if (!s) continue; if (s[0] === '*') { const d = deg(s.slice(1)); iv = iv.filter(x => x % 12 !== (d % 12)); } else { const d = deg(s); if (d != null) iv.push(d); } }
  const b = m[4] ? deg(m[4]) : null;
  return nameOf(spell(m[1], m[2]), classify(iv), b != null ? (rpc + b) % 12 : -1, rpc);
}
// music21 lead-sheet and ABC labels: "E-", "B-m7", "C7 add b9", "Fpedal", "C/E"
function m21(v) {
  if (!v || /^(N|NC|N\.C\.)$/i.test(v)) return null;
  const s = v.trim(), m = NOTE.exec(s); if (!m) return null;
  const rpc = rootPc(m[1], m[2].replace(/-/g, 'b')), root = spell(m[1], m[2]);
  let rest = s.slice(m[0].length), bass = -1;
  const sl = /\/([A-G])((?:#|b|-){0,2})\s*$/.exec(rest); if (sl) { bass = rootPc(sl[1], sl[2].replace(/-/g, 'b')); rest = rest.slice(0, sl.index); }
  rest = rest.replace(/\s+(add|alter|subtract|omit).*$/i, '').replace(/pedal|power/i, '5').replace(/^M7/, 'maj7').replace(/^M9/, 'maj9').replace(/^\+$/, 'aug').replace(/^o7$/, 'dim7').replace(/^o$/, 'dim').replace(/^ø7?$/, 'm7b5').trim();
  let suf = rest;
  if (!TT.parseChord(root + suf)) suf = /^m(?!aj)/.test(rest) ? (/7/.test(rest) ? 'm7' : 'm') : /dim/.test(rest) ? 'dim' : /aug|\+/.test(rest) ? 'aug' : /sus/.test(rest) ? 'sus4' : /maj7/.test(rest) ? 'maj7' : /13/.test(rest) ? '13' : /9/.test(rest) ? '9' : /7/.test(rest) ? '7' : /6/.test(rest) ? '6' : '';
  return nameOf(root, suf, bass, rpc);
}
function keyName(v) {
  if (!v || v === 'N') return '';
  let m = /^([A-G])([#b-]*)[: ]?(.*)$/.exec(String(v).trim()); if (!m) return '';
  const minor = /min|aeol|dor|phryg|^m$|minor/i.test(m[3]);
  const k = spell(m[1], m[2]) + (minor ? 'm' : '');
  return TT.parseChord(k) ? k : '';
}

// ---------- layout helpers ----------
const SEC = { intro: 'Dạo đầu', verse: 'Phiên khúc', chorus: 'Điệp khúc', refrain: 'Điệp khúc', 'pre-chorus': 'Tiền điệp khúc', prechorus: 'Tiền điệp khúc', 'pre-verse': 'Dẫn', bridge: 'Cầu nối', solo: 'Solo', instrumental: 'Gian tấu', interlude: 'Gian tấu', break: 'Nghỉ', outro: 'Kết', coda: 'Kết', fadeout: 'Kết (nhỏ dần)', ending: 'Kết', transition: 'Chuyển đoạn', 'main theme': 'Chủ đề', theme: 'Chủ đề', 'post-chorus': 'Sau điệp khúc', vocal: 'Hát', head: 'Chủ đề' };
const secName = s => SEC[String(s).toLowerCase().trim()] || (s ? s[0].toUpperCase() + s.slice(1) : '');
function barStr(tokens, beats) {
  // tokens: chord name / null (no chord) / '.' (continue) placed on beats
  return '| ' + tokens.slice(0, beats).map(t => t === '.' || t === undefined ? '.' : t === null ? 'N.C.' : `[${t}]`).join(' ') + ' ';
}
// bars: arrays of beat slots (chord name, null = no chord, '.' = keep sounding). The chord that is
// sounding is written again at the start of each line, so every line reads on its own.
function linesFromBars(bars, perLine = 4, carry = { c: undefined }) {
  const out = [];
  for (let i = 0; i < bars.length; i += perLine) {
    const row = bars.slice(i, i + perLine).map(b => b.slice());
    if (row[0][0] === '.' && carry.c) row[0][0] = carry.c;
    for (const b of row) for (const t of b) if (t !== '.') carry.c = t;
    out.push(row.map(b => barStr(b, b.length)).join('') + '|');
  }
  return out;
}
function collapse(lines) { // identical consecutive lines -> one line with (xN)
  const out = [];
  for (const l of lines) {
    const last = out[out.length - 1];
    if (last && last.l === l) last.n++; else out.push({ l, n: 1 });
  }
  return out.map(x => x.n > 1 ? `${x.l}  (x${x.n})` : x.l);
}
function spread(chords, beats) { // k chords in a bar -> beat slots
  const k = chords.length, t = Array(beats).fill('.');
  if (!k) return t;
  if (k >= beats) return chords.slice(0, beats);
  const step = beats / k;
  chords.forEach((c, i) => { t[Math.round(i * step)] = c; });
  return t;
}

// ---------- readers ----------
const readJ = f => JSON.parse(fs.readFileSync(f, 'utf8'));
function csvRows(file) {
  const txt = fs.readFileSync(file, 'utf8'), rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < txt.length; i++) { const c = txt[i]; if (q) { if (c === '"') { if (txt[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; } else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; } else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; } else if (c !== '\r') f += c; }
  if (f || row.length) { row.push(f); rows.push(row); }
  const h = rows.shift(); return rows.filter(r => r.length > 1).map(r => Object.fromEntries(h.map((k, i) => [k, r[i]])));
}
function ann(d, ns) { return d.annotations.find(a => a.namespace === ns || a.namespace.startsWith(ns)); }
const beatsOf = d => { const ts = ann(d, 'timesig'); const v = ts && ts.data[0] && ts.data[0].value; if (!v) return [4, 4]; return [v.numerator || 4, v.denominator || 4]; };

// score partitions: time = measure.beat
function fromScore(d, conv) {
  const ch = ann(d, 'chord'); if (!ch || !ch.data.length) return null;
  let [num, den] = beatsOf(d); const compound = den === 8 && num % 3 === 0 && num > 3; const beats = compound ? num / 3 : num;
  const bars = new Map(); let maxM = 0;
  for (const x of ch.data) {
    const s = String(x.time), [mStr, bStr] = s.split('.'); const m = parseInt(mStr, 10); let b = parseInt(bStr || '1', 10) || 1;
    if (compound) b = Math.ceil(b / 3);
    const name = conv(x.value); if (!bars.has(m)) bars.set(m, Array(beats).fill('.'));
    if (b >= 1 && b <= beats) bars.get(m)[b - 1] = name; maxM = Math.max(maxM, m);
  }
  const minM = Math.min(...bars.keys()); const list = [];
  for (let m = minM; m <= maxM; m++) list.push(bars.get(m) || Array(beats).fill('.'));
  const lines = linesFromBars(list), out = [];
  lines.forEach((l, i) => { out.push(l); if (i % 2 === 1 && i + 1 < lines.length) out.push(''); });
  const key = ann(d, 'key'); return { text: collapse(out).join('\n').replace(/\n{3,}/g, '\n\n'), time: compound ? num + '/' + den : num + '/' + den, key: key ? keyName(key.data[0].value) : '', bars: maxM - minM + 1 };
}
// Billboard raw (sections, bars, metre, timing)
function fromBillboard(file) {
  const L = fs.readFileSync(file, 'utf8').split('\n'); const meta = {}; const out = []; let beats = 4, sec = null, secLines = [], prevT = null, prevBars = 0; const spb = [], carry = { c: undefined };
  const flush = () => { if (secLines.length) { const lab = secName(sec || ''); if (/Điệp khúc/.test(lab)) { out.push('{soc}'); out.push(...collapse(secLines)); out.push('{eoc}'); } else { if (lab) out.push(`{sov: ${lab}}`); out.push(...collapse(secLines)); if (lab) out.push('{eov}'); } } secLines = []; };
  for (const raw of L) {
    if (raw.startsWith('#')) { const m = /^#\s*(\w+):\s*(.*)$/.exec(raw); if (m) meta[m[1]] = m[2].trim(); if (m && m[1] === 'metre') { const p = m[2].split('/'); beats = +p[0] || 4; if (+p[1] === 8 && beats % 3 === 0) beats = beats / 3; } continue; }
    const tab = raw.indexOf('\t'); if (tab < 0) continue; const t = parseFloat(raw.slice(0, tab)), body = raw.slice(tab + 1);
    if (prevT != null && prevBars) spb.push((t - prevT) / prevBars);
    const parts = body.split(','); let barsTxt = null, label = null;
    for (let p of parts) { p = p.trim(); if (p.startsWith('|')) barsTxt = p; else if (/^[a-z][a-z \-]*$/.test(p) && !/^(silence|end)$/.test(p)) label = p; }
    if (label) { flush(); sec = label; }
    prevT = t; prevBars = 0;
    if (!barsTxt) continue;
    const rep = /x(\d+)\s*$/.exec(body); const segs = barsTxt.split('|').map(s => s.trim()).filter(s => s.length);
    const bars = segs.map(sg => { const toks = sg.split(/\s+/).filter(Boolean).map(x => x === '.' ? '.' : x === '*' ? '.' : harte(x)); const slots = toks.length === beats ? toks : spread(toks.filter(x => x !== '.'), beats); return slots.map(c => { if (c === carry.last && c !== '.') return '.'; if (c !== '.') carry.last = c; return c; }).concat(Array(Math.max(0, beats - slots.length)).fill('.')); });
    prevBars = bars.length * (rep ? +rep[1] : 1);
    const ls = linesFromBars(bars, 4, carry); if (rep) ls[ls.length - 1] += `  (x${rep[1]})`;
    secLines.push(...ls);
  }
  flush();
  spb.sort((a, b) => a - b); const med = spb.length ? spb[Math.floor(spb.length / 2)] : 0;
  const bpm = med > 0 ? Math.round(60 * beats / med) : 0;
  return { text: out.join('\n'), title: meta.title, artist: meta.artist, key: keyName(meta.tonic), time: (meta.metre || '4/4').trim(), bpm: bpm >= 40 && bpm <= 220 ? bpm : 0 };
}
// audio annotations with beats (isophonics): bars from downbeats, sections from structure
function fromBeats(d) {
  const ch = ann(d, 'chord'), bt = d.annotations.find(a => a.namespace === 'beat'), sg = ann(d, 'segment');
  if (!ch || !bt || bt.data.length < 8) return null;
  const chordAt = t => { for (const x of ch.data) if (t >= x.time - 0.05 && t < x.time + x.duration - 0.05) return harte(x.value); return null; };
  const beats = bt.data.map(b => ({ t: b.time, p: b.value }));
  const bars = []; let cur = null;
  for (const b of beats) { if (b.p === 1 || !cur) { cur = { t: b.t, slots: [] }; bars.push(cur); } cur.slots.push(chordAt(b.t + 0.02)); }
  const lens = {}; bars.forEach(b => { lens[b.slots.length] = (lens[b.slots.length] || 0) + 1; });
  const per = Math.max(2, +Object.entries(lens).sort((a, b) => b[1] - a[1])[0][0]);
  const segAt = t => { if (!sg) return null; for (const s of sg.data) if (t >= s.time - 0.1 && t < s.time + s.duration - 0.1) return s.value; return null; };
  const out = []; let lastSec = null, buf = [], prev = null; const carry = { c: undefined };
  const flushSec = () => { if (!buf.length) return; const lines = collapse(linesFromBars(buf, 4, carry)); const lab = secName(lastSec && !/silence|end/.test(lastSec) ? lastSec.replace(/_\d+$/, '').replace(/\d+$/, '') : ''); if (/Điệp khúc/.test(lab)) out.push('{soc}', ...lines, '{eoc}'); else { if (lab) out.push(`{sov: ${lab}}`); out.push(...lines); if (lab) out.push('{eov}'); } buf = []; };
  for (const b of bars) {
    const s = segAt(b.t + 0.05); if (s !== lastSec) { flushSec(); lastSec = s; }
    const slots = Array(Math.max(per, b.slots.length)).fill('.'); b.slots.forEach((c, i) => { slots[i] = c === prev ? '.' : c; prev = c; });
    buf.push(slots);
  }
  flushSec();
  const gaps = []; for (let i = 1; i < beats.length; i++) gaps.push(beats[i].t - beats[i - 1].t); gaps.sort((a, b) => a - b);
  const bpm = gaps.length ? Math.round(60 / gaps[Math.floor(gaps.length / 2)]) : 0;
  const key = ann(d, 'key'); return { text: out.join('\n'), key: key ? keyName((key.data.find(k => k.value !== 'N') || {}).value) : '', time: per + '/4', bpm: bpm >= 40 && bpm <= 220 ? bpm : 0 };
}
// audio annotations without beats: the chord sequence, 4 per line
function fromSequence(d) {
  const ch = ann(d, 'chord'); if (!ch) return null;
  const seq = []; for (const x of ch.data) { if (x.duration < 0.35) continue; const n = harte(x.value); if (!n) continue; if (seq[seq.length - 1] !== n) seq.push(n); }
  if (seq.length < 3) return null;
  const lines = []; for (let i = 0; i < seq.length; i += 4) lines.push(seq.slice(i, i + 4).map(c => `[${c}]`).join('   '));
  const key = ann(d, 'key'); return { text: '{c: Trình tự hợp âm theo bản thu, chưa chia ô nhịp}\n' + collapse(lines).join('\n'), key: key ? keyName((key.data.find(k => k.value !== 'N') || {}).value) : '', time: '4/4', bpm: 0 };
}

// ---------- partitions ----------
const songs = [], seen = new Map();
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const slug = s => norm(s).replace(/ /g, '-').slice(0, 50) || 'bai';
function fixKey(o) {
  const k = TT.parseChord(o.key || ''); if (!k) return;
  const cnt = { M: 0, m: 0 }; for (const m of o.text.matchAll(/\[([^\]]+)\]/g)) { const c = TT.parseChord(m[1]); if (c && c.root === k.root) cnt[c.minor ? 'm' : 'M']++; }
  if (k.minor && cnt.M > cnt.m * 2) o.key = o.key.replace(/m$/, ''); else if (!k.minor && cnt.m > cnt.M * 2) o.key = o.key + 'm';
}
function add(p, i, o) {
  if (!o || !o.text || !o.title) return;
  fixKey(o);
  if (o.text.length > 45000) return; // a Google Sheets cell holds at most 50.000 characters
  const chords = (o.text.match(/\[([^\]]+)\]/g) || []).length; if (chords < 3) return;
  const k = norm(o.title) + '|' + norm(o.artist).split(' ')[0];
  if (seen.has(k)) return; seen.set(k, 1);
  const key = o.key || ((o.text.match(/\[([^\]]+)\]/) || [])[1] || '').replace(/\/.*$/, '');
  songs.push({ id: `mo-${p}-${i}`, t: o.title.trim(), a: (o.artist || '').trim(), c: o.topic, k: TT.parseChord(key) ? key : '', b: o.bpm || 0, m: o.time || '4/4', x: o.text.trim(), s: o.source });
}
const PRIOR = ['isophonics', 'billboard', 'robbie-williams', 'uspop2002', 'real-book', 'wikifonia', 'nottingham'];
const stats = {};
for (const p of PRIOR) {
  const meta = csvRows(path.join(P(p), 'meta.csv')); let ok = 0;
  meta.forEach((r, i) => {
    const jp = path.join(P(p), 'jams', path.basename(r.jams_path || `${p}_${i}.jams`));
    let d; try { d = readJ(jp); } catch (e) { return; }
    const sb = d.sandbox || {}, fm = d.file_metadata || {};
    let o = null;
    try {
      if (p === 'billboard') { const raw = path.join(ROOT, 'partitions', 'billboard', 'raw', 'original', String(r.billboard_id).padStart(4, '0'), 'salami_chords.txt'); o = fs.existsSync(raw) ? fromBillboard(raw) : null; if (o) { o.title = r.track_title || o.title; o.artist = r.track_performer || o.artist; o.topic = 'Pop – Rock Billboard 1958–1991'; o.source = 'ChoCo · McGill Billboard · CC BY 4.0'; } }
      else if (p === 'isophonics') { o = fromBeats(d) || fromSequence(d); if (o) { o.title = r.file_title; o.artist = r.file_performer; o.topic = r.file_performer === 'The Beatles' ? 'The Beatles' : r.file_performer === 'Queen' ? 'Queen' : r.file_performer === 'Carole King' ? 'Carole King' : 'Rock – Pop châu Âu'; o.source = 'ChoCo · Isophonics · CC BY 4.0'; } }
      else if (p === 'robbie-williams') { o = fromSequence(d); if (o) { o.title = r.file_title; o.artist = r.file_performer; o.topic = 'Robbie Williams'; o.source = 'ChoCo · Robbie Williams dataset · CC BY 4.0'; } }
      else if (p === 'uspop2002') { o = fromSequence(d); if (o) { o.title = r.file_title; o.artist = r.file_performer; o.topic = 'Pop – Rock quốc tế'; o.source = 'ChoCo · USPop2002 · CC BY 4.0'; } }
      else if (p === 'real-book') { o = fromScore(d, harte); if (o) { o.title = r.file_title || fm.title; o.artist = (r.file_artists || '').replace(/[\[\]']/g, ''); o.topic = 'Jazz standards'; o.source = 'ChoCo · Real Book · CC BY 4.0'; } }
      else if (p === 'wikifonia') { o = fromScore(d, m21); if (o) { o.title = r.score_title || r.file_title || fm.title; o.artist = (r.score_composers || r.file_authors || '').replace(/[\[\]']/g, ''); const t = norm(o.title); o.topic = /christmas|noel|santa|jingle|sleigh|xmas|holy night|reindeer|snow/.test(t) ? 'Giáng sinh quốc tế' : 'Ca khúc quốc tế (lead sheet)'; o.source = 'ChoCo · Wikifonia · CC BY 4.0'; } }
      else if (p === 'nottingham') { o = fromScore(d, m21); if (o) { o.title = r.title || fm.title; o.artist = 'Dân gian Anh'; o.topic = /jig/.test(r.subset) ? 'Dân gian Anh – Jig' : /reel/.test(r.subset) ? 'Dân gian Anh – Reel' : /waltz/.test(r.subset) ? 'Dân gian Anh – Waltz' : 'Dân gian Anh – khác'; o.source = 'ChoCo · Nottingham Folk · CC BY 4.0'; } }
    } catch (e) { o = null; }
    const before = songs.length; add(p, i, o); if (songs.length > before) ok++;
  });
  stats[p] = { total: meta.length, ok };
  console.error(p, stats[p]);
}

// ---------- quality checks ----------
let bad = 0, chordN = 0; const unk = new Map();
for (const s of songs) for (const m of s.x.matchAll(/\[([^\]]+)\]/g)) { chordN++; if (!TT.parseChord(m[1])) { bad++; unk.set(m[1], (unk.get(m[1]) || 0) + 1); } }
console.error('songs', songs.length, 'chords', chordN, 'unparsed', bad, [...unk].slice(0, 10));

// ---------- write: chunks per topic + index ----------
const topics = {}; for (const s of songs) (topics[s.c] = topics[s.c] || []).push(s);
const tslug = t => slug(t) || 'khac';
const ORDER = ['The Beatles', 'Queen', 'Carole King', 'Robbie Williams', 'Pop – Rock Billboard 1958–1991', 'Pop – Rock quốc tế', 'Rock – Pop châu Âu', 'Ca khúc quốc tế (lead sheet)', 'Giáng sinh quốc tế', 'Jazz standards', 'Dân gian Anh – Jig', 'Dân gian Anh – Reel', 'Dân gian Anh – Waltz', 'Dân gian Anh – khác'];
const tnames = Object.keys(topics).sort((a, b) => (ORDER.indexOf(a) + 99) % 99 - (ORDER.indexOf(b) + 99) % 99);
const index = [], tlist = [];
tnames.forEach((t, ti) => {
  const list = topics[t]; list.sort((a, b) => a.t.localeCompare(b.t));
  const file = tslug(t) + '.json';
  fs.writeFileSync(path.join(OUT, file), JSON.stringify(Object.fromEntries(list.map(s => [s.id, s.x]))));
  tlist.push({ name: t, file, n: list.length, source: list[0].s });
  for (const s of list) index.push([s.id, s.t, s.a, ti, s.k, s.b, s.m]);
});
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify({ at: new Date().toISOString(), credit: 'ChoCo: the Chord Corpus (de Berardinis, Meroño-Peñuela, Poltronieri, Presutti, Scientific Data 2023) · CC BY 4.0', n: index.length, topics: tlist, cols: ['id', 'title', 'artist', 'topic', 'key', 'bpm', 'time'], rows: index }));
// CSV for the Google Sheet (same columns as the main tab)
const q = v => { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
const H = ['id', 'Tên bài', 'Tác giả / Ca sĩ', 'Thể loại', 'Tông', 'BPM', 'Nhịp', 'Capo', 'Hợp âm (ChordPro hoặc hợp âm trên lời)', 'YouTube', 'Bản quyền', 'Trạng thái', 'Ghi chú'];
const csv = [H.map(q).join(',')].concat(songs.map(s => [s.id, s.t, s.a, s.c, s.k, s.b || '', s.m, 0, s.x, '', s.s, '', 'Chỉ hợp âm, không lời'].map(q).join(','))).join('\n');
fs.mkdirSync(path.join(__dirname, '..', 'data'), { recursive: true });
fs.writeFileSync(path.join(__dirname, '..', 'data', 'kho-mo.csv'), '\uFEFF' + csv);
console.error('topics', Object.fromEntries(Object.entries(topics).map(([t, l]) => [t, l.length])));
