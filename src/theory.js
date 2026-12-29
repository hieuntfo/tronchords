/* TRÒN theory — chord names, transposition, voicings, scales. */
(function (root) {
  'use strict';
  const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const SOLFEGE = ['Đô', 'Đô♯', 'Rê', 'Rê♯', 'Mi', 'Fa', 'Fa♯', 'Son', 'Son♯', 'La', 'La♯', 'Si'];
  const SOLFEGE_FLAT = ['Đô', 'Rê♭', 'Rê', 'Mi♭', 'Mi', 'Fa', 'Son♭', 'Son', 'La♭', 'La', 'Si♭', 'Si'];
  const LETTER = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

  // suffix -> intervals, Vietnamese name, formula, level (0 Dễ, 1 Vừa, 2 Nâng cao)
  const TYPES = [
    { s: '', iv: [0, 4, 7], vi: 'trưởng', f: '1 3 5', level: 0 },
    { s: 'm', iv: [0, 3, 7], vi: 'thứ', f: '1 ♭3 5', level: 0 },
    { s: '7', iv: [0, 4, 7, 10], vi: 'bảy (át)', f: '1 3 5 ♭7', level: 1 },
    { s: 'm7', iv: [0, 3, 7, 10], vi: 'thứ bảy', f: '1 ♭3 5 ♭7', level: 1 },
    { s: 'maj7', iv: [0, 4, 7, 11], vi: 'trưởng bảy', f: '1 3 5 7', level: 1 },
    { s: 'sus4', iv: [0, 5, 7], vi: 'treo bốn', f: '1 4 5', level: 1 },
    { s: 'sus2', iv: [0, 2, 7], vi: 'treo hai', f: '1 2 5', level: 2 },
    { s: '6', iv: [0, 4, 7, 9], vi: 'sáu', f: '1 3 5 6', level: 2 },
    { s: 'm6', iv: [0, 3, 7, 9], vi: 'thứ sáu', f: '1 ♭3 5 6', level: 2 },
    { s: 'add9', iv: [0, 4, 7, 14], vi: 'thêm chín', f: '1 3 5 9', level: 2 },
    { s: '9', iv: [0, 4, 7, 10, 14], vi: 'chín', f: '1 3 5 ♭7 9', level: 2 },
    { s: 'm9', iv: [0, 3, 7, 10, 14], vi: 'thứ chín', f: '1 ♭3 5 ♭7 9', level: 2 },
    { s: 'maj9', iv: [0, 4, 7, 11, 14], vi: 'trưởng chín', f: '1 3 5 7 9', level: 2 },
    { s: '7sus4', iv: [0, 5, 7, 10], vi: 'bảy treo bốn', f: '1 4 5 ♭7', level: 2 },
    { s: 'dim', iv: [0, 3, 6], vi: 'giảm', f: '1 ♭3 ♭5', level: 2 },
    { s: 'dim7', iv: [0, 3, 6, 9], vi: 'giảm bảy', f: '1 ♭3 ♭5 ♭♭7', level: 2 },
    { s: 'm7b5', iv: [0, 3, 6, 10], vi: 'nửa giảm', f: '1 ♭3 ♭5 ♭7', level: 2 },
    { s: 'aug', iv: [0, 4, 8], vi: 'tăng', f: '1 3 ♯5', level: 2 },
    { s: '5', iv: [0, 7], vi: 'power (năm)', f: '1 5', level: 1 },
    { s: '11', iv: [0, 4, 7, 10, 14, 17], vi: 'mười một', f: '1 3 5 ♭7 9 11', level: 2 },
    { s: '13', iv: [0, 4, 7, 10, 14, 21], vi: 'mười ba', f: '1 3 5 ♭7 9 13', level: 2 },
  ];
  const ALIAS = { M: '', maj: '', min: 'm', '-': 'm', M7: 'maj7', 'Δ7': 'maj7', Δ: 'maj7', ma7: 'maj7', 'mi7': 'm7', '-7': 'm7', sus: 'sus4', '°': 'dim', o: 'dim', o7: 'dim7', '°7': 'dim7', ø: 'm7b5', 'ø7': 'm7b5', 'm7-5': 'm7b5', '+': 'aug', '#5': 'aug', add2: 'add9', '2': 'sus2', '4': 'sus4', mmaj7: 'maj7', dom7: '7' };
  const bySuffix = Object.fromEntries(TYPES.map(t => [t.s, t]));

  function pcOf(note) {
    const m = /^([A-Ga-g])([#b♯♭]*)$/.exec(note); if (!m) return -1;
    let pc = LETTER[m[1].toUpperCase()];
    for (const a of m[2]) pc += (a === '#' || a === '♯') ? 1 : -1;
    return (pc + 12) % 12;
  }

  function parseChord(name) {
    if (!name) return null;
    const m = /^\s*([A-G])([#b♯♭]?)([^/\s]*)(?:\/([A-G][#b♯♭]?))?\s*$/.exec(name);
    if (!m) return null;
    const root = pcOf(m[1] + (m[2] || ''));
    let suf = m[3] || '';
    if (!(suf in bySuffix)) suf = ALIAS[suf] !== undefined ? ALIAS[suf] : suf;
    const type = bySuffix[suf];
    if (!type) return null;
    const bass = m[4] ? pcOf(m[4]) : -1;
    const engineQ = { '': '', m: 'm', '7': '7', m7: 'm7', maj7: 'maj7', sus4: 'sus4', sus2: 'sus2', dim: 'dim' }[suf];
    return { root, suffix: suf, type, bass: bass === root ? -1 : bass, minor: [3].includes(type.iv[1]) && suf !== 'dim' && suf !== 'dim7' && suf !== 'm7b5', engineQ, flat: m[2] === 'b' || m[2] === '♭' };
  }

  function name(root, suffix, bass, flats) {
    const N = flats ? FLAT : SHARP;
    return N[root] + suffix + (bass >= 0 && bass !== root ? '/' + N[bass] : '');
  }
  const FLAT_KEYS_MAJOR = new Set([5, 10, 3, 8, 1, 6]); // F Bb Eb Ab Db Gb
  function prefersFlats(keyRoot, minor) { const r = minor ? (keyRoot + 3) % 12 : keyRoot; return FLAT_KEYS_MAJOR.has(r); }

  function transpose(chordName, semis, flats) {
    const p = parseChord(chordName); if (!p) return chordName;
    return name((p.root + semis + 120) % 12, p.suffix, p.bass >= 0 ? (p.bass + semis + 120) % 12 : -1, flats);
  }

  // Reduce a chord to the chosen difficulty level
  function simplify(chordName, level, flats) {
    const p = parseChord(chordName); if (!p) return chordName;
    if (p.type.level <= level) return name(p.root, p.suffix, level >= 2 ? p.bass : -1, flats);
    let s;
    if (level === 0) s = p.minor || p.suffix === 'dim' || p.suffix === 'm7b5' || p.suffix === 'dim7' ? 'm' : '';
    else {
      const map = { sus2: '', '6': '', m6: 'm', add9: '', '9': '7', m9: 'm7', maj9: 'maj7', '7sus4': '7', dim: 'm', dim7: 'dim7', m7b5: 'm7', aug: '', '11': '7', '13': '7' };
      s = map[p.suffix] !== undefined ? map[p.suffix] : (p.minor ? 'm' : '');
      if (s === 'dim7') s = 'm';
    }
    return name(p.root, s, -1, flats);
  }

  function chordNotes(chordName) {
    const p = parseChord(chordName); if (!p) return [];
    return p.type.iv.map(iv => (p.root + iv) % 12);
  }

  // ---------- instruments & voicings ----------
  const INSTRUMENTS = {
    guitar: { name: 'Guitar', tuning: [40, 45, 50, 55, 59, 64], frets: 15, bassRule: true },
    ukulele: { name: 'Ukulele', tuning: [67, 60, 64, 69], frets: 12, bassRule: false },
    piano: { name: 'Piano' },
  };
  // Shapes most Vietnamese learners already know (standard tuning). -1 = mute.
  const GUITAR_SHAPES = {
    C: 'x32010', C7: 'x32310', Cmaj7: 'x32000', Cm: 'x35543', Cm7: 'x35343', Csus4: 'x33011', Cadd9: 'x32030', Csus2: 'x30013', C6: 'x32210',
    D: 'xx0232', D7: 'xx0212', Dm: 'xx0231', Dm7: 'xx0211', Dmaj7: 'xx0222', Dsus4: 'xx0233', Dsus2: 'xx0230', D6: 'xx0202',
    E: '022100', E7: '020100', Em: '022000', Em7: '022030', Emaj7: '021100', Esus4: '022200', Em6: '022020',
    F: '133211', Fmaj7: 'xx3210', F7: '131211', Fm: '133111', Fm7: '131111',
    G: '320003', G7: '320001', Gmaj7: '320002', Gm: '355333', Gsus4: '330013', G6: '320000', Gadd9: '300003',
    A: 'x02220', A7: 'x02020', Am: 'x02210', Am7: 'x02010', Amaj7: 'x02120', Asus4: 'x02230', Asus2: 'x02200', A6: 'x02222', Am6: 'x02212',
    B: 'x24442', B7: 'x21202', Bm: 'x24432', Bm7: 'x20202', 'A#': 'x13331', 'A#m': 'x13321', 'A#7': 'x13131', 'A#maj7': 'x13231',
    'F#m': '244222', 'F#': '244322', 'F#7': '242322', 'F#m7': '242222', 'C#m': 'x46654', 'C#m7': 'x46454', 'G#m': '466444', 'D#': 'x68886',
    'C/G': '332010', 'C/E': '032010', 'D/F#': '200232', 'G/B': 'x20003', 'Am/G': '3x2210', 'F/C': 'x33211', 'G/D': 'xx0003', 'Am/C': 'x32210', 'E/G#': '4x2100',
  };
  const UKE_SHAPES = {
    C: '0003', C7: '0001', Cmaj7: '0002', Cm: '0333', D: '2220', D7: '2223', Dm: '2210', Dm7: '2213', E: '4442', E7: '1202', Em: '0432', Em7: '0202',
    F: '2010', Fmaj7: '2413', F7: '2313', Fm: '1013', G: '0232', G7: '0212', Gm: '0231', Gmaj7: '0222', A: '2100', A7: '0100', Am: '2000', Am7: '0000',
    B: '4322', B7: '2322', Bm: '4222', 'A#': '3211', 'A#m': '3111', 'F#m': '2120', 'C#m': '1104', Asus4: '2200', Dsus4: '0230', Gsus4: '0233', Csus4: '0013',
  };
  const shapeArr = s => s.split('').map(c => c === 'x' ? -1 : parseInt(c, 36));

  function voicings(chordName, instKey) {
    const inst = INSTRUMENTS[instKey]; const p = parseChord(chordName);
    if (!inst || !inst.tuning || !p) return [];
    const key = name(p.root, p.suffix, p.bass, false);
    const dict = instKey === 'guitar' ? GUITAR_SHAPES : UKE_SHAPES;
    const out = [];
    if (dict[key]) out.push(shapeArr(dict[key]));
    const found = searchVoicings(p, inst);
    for (const v of found) if (!out.some(o => o.join() === v.join())) out.push(v);
    return out.slice(0, 6);
  }

  const cache = new Map();
  function searchVoicings(p, inst) {
    const ck = inst.name + p.root + p.suffix + p.bass;
    if (cache.has(ck)) return cache.get(ck);
    const pcs = new Set(p.type.iv.map(iv => (p.root + iv) % 12));
    const must = new Set([p.root]);
    const third = p.type.iv.find(iv => iv === 3 || iv === 4 || iv === 2 || iv === 5);
    if (third !== undefined) must.add((p.root + third) % 12);
    const sev = p.type.iv.find(iv => iv === 10 || iv === 11 || iv === 9);
    if (sev !== undefined && p.type.iv.length >= 4) must.add((p.root + sev) % 12);
    if (p.bass >= 0) pcs.add(p.bass);
    const bassPc = p.bass >= 0 ? p.bass : p.root;
    const T = inst.tuning, S = T.length, results = [];
    for (let base = 0; base <= 10; base++) {
      const opts = T.map(open => {
        const o = [-1];
        for (let f = 0; f <= base + 3; f++) { if (f > 0 && f < base) continue; if (pcs.has((open + f) % 12)) o.push(f); }
        return o;
      });
      const cur = new Array(S);
      (function rec(i) {
        if (i === S) { evaluate(cur.slice()); return; }
        for (const f of opts[i]) { cur[i] = f; rec(i + 1); }
      })(0);
    }
    function evaluate(v) {
      const sounding = v.map((f, i) => f < 0 ? null : T[i] + f).filter(x => x !== null);
      if (sounding.length < (S === 6 ? 4 : 4)) return;
      // mutes only on the lowest strings for guitar, none inside
      if (inst.bassRule) {
        let k = 0; while (k < S && v[k] < 0) k++;
        for (let j = k; j < S; j++) if (v[j] < 0) return;
        if (k > 2) return;
        const low = Math.min(...sounding);
        if (low % 12 !== bassPc) return;
      } else if (v.some(f => f < 0)) return;
      const got = new Set(sounding.map(m => m % 12));
      for (const m of must) if (!got.has(m)) return;
      const fretted = v.filter(f => f > 0);
      const minF = fretted.length ? Math.min(...fretted) : 0, maxF = fretted.length ? Math.max(...fretted) : 0;
      if (maxF - minF > 3) return;
      // finger count with barre on min fret
      const atMin = v.filter(f => f === minF && f > 0).length;
      let fingers = fretted.length; if (atMin >= 2) fingers = fretted.length - atMin + 1;
      if (fingers > 4) return;
      let score = sounding.length * 1.1 + got.size * 0.6 - minF * 0.55 - fingers * 0.35 + v.filter(f => f === 0).length * 0.25;
      if (atMin >= 2 && v.some((f, i) => f === 0 && i > v.indexOf(minF))) score -= 1.5; // open string under a barre
      results.push({ v, score });
    }
    results.sort((a, b) => b.score - a.score);
    const seen = new Set(), out = [];
    for (const r of results) { const k = r.v.join(); if (seen.has(k)) continue; seen.add(k); out.push(r.v); if (out.length >= 6) break; }
    cache.set(ck, out);
    return out;
  }

  // Piano voicing in midi numbers, root position around middle C, bass note an octave below
  function pianoNotes(chordName) {
    const p = parseChord(chordName); if (!p) return [];
    const rootMidi = 48 + p.root + (p.root < 5 ? 12 : 0);
    const notes = p.type.iv.map(iv => rootMidi + iv);
    const bass = (p.bass >= 0 ? p.bass : p.root) + 36;
    return { bass, notes };
  }

  // ---------- keys, scales ----------
  const SCALES = [
    { id: 'major', vi: 'Trưởng (Ionian)', iv: [0, 2, 4, 5, 7, 9, 11] },
    { id: 'minor', vi: 'Thứ tự nhiên (Aeolian)', iv: [0, 2, 3, 5, 7, 8, 10] },
    { id: 'harmonic', vi: 'Thứ hòa âm', iv: [0, 2, 3, 5, 7, 8, 11] },
    { id: 'melodic', vi: 'Thứ giai điệu', iv: [0, 2, 3, 5, 7, 9, 11] },
    { id: 'pentaMaj', vi: 'Ngũ cung trưởng', iv: [0, 2, 4, 7, 9] },
    { id: 'pentaMin', vi: 'Ngũ cung thứ', iv: [0, 3, 5, 7, 10] },
    { id: 'blues', vi: 'Blues', iv: [0, 3, 5, 6, 7, 10] },
    { id: 'dorian', vi: 'Dorian', iv: [0, 2, 3, 5, 7, 9, 10] },
    { id: 'phrygian', vi: 'Phrygian', iv: [0, 1, 3, 5, 7, 8, 10] },
    { id: 'lydian', vi: 'Lydian', iv: [0, 2, 4, 6, 7, 9, 11] },
    { id: 'mixolydian', vi: 'Mixolydian', iv: [0, 2, 4, 5, 7, 9, 10] },
    { id: 'locrian', vi: 'Locrian', iv: [0, 1, 3, 5, 6, 8, 10] },
  ];
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
  function diatonic(rootPc, scaleIv, sevenths) {
    if (scaleIv.length !== 7) return [];
    return scaleIv.map((iv, i) => {
      const r = (rootPc + iv) % 12;
      const third = (scaleIv[(i + 2) % 7] - iv + 12) % 12, fifth = (scaleIv[(i + 4) % 7] - iv + 12) % 12, sev = (scaleIv[(i + 6) % 7] - iv + 12) % 12;
      let s = third === 4 && fifth === 7 ? '' : third === 3 && fifth === 7 ? 'm' : third === 3 && fifth === 6 ? 'dim' : third === 4 && fifth === 8 ? 'aug' : '';
      let roman = third === 4 ? ROMAN[i] : ROMAN[i].toLowerCase();
      if (s === 'dim') roman += '°'; if (s === 'aug') roman += '+';
      if (sevenths) {
        if (s === '' && sev === 11) s = 'maj7'; else if (s === '' && sev === 10) s = '7'; else if (s === 'm' && sev === 10) s = 'm7'; else if (s === 'dim' && sev === 10) s = 'm7b5'; else if (s === 'dim' && sev === 9) s = 'dim7';
        if (s === 'm7b5') roman = ROMAN[i].toLowerCase() + 'ø7';
        else roman += s === 'maj7' ? 'maj7' : s === '7' ? '7' : s === 'm7' ? '7' : s === 'dim7' ? '7' : '';
      }
      return { root: r, suffix: s, roman };
    });
  }
  // Nashville / Roman for a chord relative to key
  function degreeLabel(chordName, keyRoot) {
    const p = parseChord(chordName); if (!p) return chordName;
    const names = ['1', '♭2', '2', '♭3', '3', '4', '♯4', '5', '♭6', '6', '♭7', '7'];
    let s = names[(p.root - keyRoot + 12) % 12] + p.suffix;
    if (p.bass >= 0) s += '/' + names[(p.bass - keyRoot + 12) % 12];
    return s;
  }

  const INTERVALS = [
    [0, 'Đồng âm', 'P1'], [1, 'Quãng 2 thứ', 'm2'], [2, 'Quãng 2 trưởng', 'M2'], [3, 'Quãng 3 thứ', 'm3'], [4, 'Quãng 3 trưởng', 'M3'],
    [5, 'Quãng 4 đúng', 'P4'], [6, 'Quãng 4 tăng / 5 giảm', 'TT'], [7, 'Quãng 5 đúng', 'P5'], [8, 'Quãng 6 thứ', 'm6'], [9, 'Quãng 6 trưởng', 'M6'],
    [10, 'Quãng 7 thứ', 'm7'], [11, 'Quãng 7 trưởng', 'M7'], [12, 'Quãng 8 đúng', 'P8'],
  ];

  // Identify chord names from a set of pitch classes (and the lowest note)
  function identify(pcsArr, lowPc) {
    const set = new Set(pcsArr); const res = [];
    for (let r = 0; r < 12; r++) for (const t of TYPES) {
      const tp = new Set(t.iv.map(iv => (r + iv) % 12));
      if (tp.size !== set.size) continue;
      let ok = true; for (const x of set) if (!tp.has(x)) { ok = false; break; }
      if (!ok) continue;
      res.push({ name: name(r, t.s, lowPc >= 0 && lowPc !== r ? lowPc : -1, false), type: t, root: r, score: (lowPc === r ? 2 : 0) - t.level });
    }
    return res.sort((a, b) => b.score - a.score);
  }

  // Capo suggestion: choose capo whose shapes are the easiest open chords
  const EASY = new Set(['C', 'A', 'G', 'E', 'D', 'Am', 'Em', 'Dm', 'A7', 'E7', 'D7', 'G7', 'C7', 'B7', 'Am7', 'Em7', 'Dm7', 'Cmaj7', 'Fmaj7', 'Gmaj7', 'Amaj7', 'Dmaj7', 'Asus4', 'Dsus4', 'Esus4', 'Asus2', 'Dsus2', 'Csus4', 'Gsus4', 'Cadd9']);
  const OK = new Set(['F', 'Bm', 'Bm7', 'F7', 'Fmaj7', 'B']);
  function suggestCapo(chordNames) {
    const uniq = [...new Set(chordNames)];
    let best = { capo: 0, score: -1 }, base = 0;
    for (let c = 0; c <= 7; c++) {
      let sc = 0;
      for (const n of uniq) { const sh = transpose(n, -c, false); const base = sh.split('/')[0]; sc += EASY.has(base) ? 3 : OK.has(base) ? 1 : 0; }
      sc -= c * 0.6;
      if (c === 0) base = sc;
      if (sc > best.score) best = { capo: c, score: sc };
    }
    // only worth a capo when the shapes get clearly easier
    return best.score - base >= 1 ? best.capo : 0;
  }

  // ---------- ChordPro ----------
  function parseChordPro(text) {
    const lines = text.replace(/\r/g, '').split('\n'), meta = {}, body = [];
    for (const raw of lines) {
      const d = /^\s*\{\s*([a-zA-Z_]+)\s*:?\s*(.*?)\s*\}\s*$/.exec(raw);
      if (d) {
        const k = d[1].toLowerCase(), v = d[2];
        if (['title', 't', 'artist', 'subtitle', 'st', 'key', 'tempo', 'time', 'capo', 'composer', 'license'].includes(k)) meta[{ t: 'title', st: 'subtitle' }[k] || k] = v;
        else if (['soc', 'start_of_chorus'].includes(k)) body.push({ type: 'section', label: v || 'Điệp khúc', chorus: true });
        else if (['eoc', 'end_of_chorus'].includes(k)) body.push({ type: 'endsection' });
        else if (['c', 'comment', 'ci'].includes(k)) body.push({ type: 'comment', text: v });
        else if (['sov', 'start_of_verse'].includes(k)) body.push({ type: 'section', label: v || 'Phiên khúc' });
        else if (['eov', 'end_of_verse'].includes(k)) body.push({ type: 'endsection' });
        continue;
      }
      if (!raw.trim()) { body.push({ type: 'blank' }); continue; }
      const segs = []; let re = /\[([^\]]*)\]/g, last = 0, m, pending = null;
      while ((m = re.exec(raw))) {
        const txt = raw.slice(last, m.index);
        if (pending !== null || txt) segs.push({ chord: pending, text: txt });
        pending = m[1]; last = re.lastIndex;
      }
      segs.push({ chord: pending, text: raw.slice(last) });
      body.push({ type: 'line', segs: segs.filter(s => s.chord !== null || s.text !== '') });
    }
    return { meta, body };
  }
  function chordsInChordPro(text) { const out = []; const re = /\[([^\]]+)\]/g; let m; while ((m = re.exec(text))) if (parseChord(m[1])) out.push(m[1]); return out; }

  const api = { SHARP, FLAT, SOLFEGE, SOLFEGE_FLAT, TYPES, INSTRUMENTS, SCALES, INTERVALS, parseChord, name, transpose, simplify, chordNotes, voicings, pianoNotes, diatonic, degreeLabel, identify, suggestCapo, prefersFlats, parseChordPro, chordsInChordPro, pcOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TronTheory = api;
})(typeof self !== 'undefined' ? self : this);
