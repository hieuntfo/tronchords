/* TRÒN app — UI. Depends on TronEngine, TronTheory, TronLibrary, TronSynth. */
(function () {
  'use strict';
  const TT = window.TronTheory, EN = window.TronEngine, LY = window.TronLyrics, DBM = window.TronDB;
  let LIB_BASE = window.TronLibrary, LIB = LIB_BASE; // the song database (Google Sheet) replaces LIB_BASE; approved contributions are laid over it
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = t => { t = Math.max(0, t || 0); return Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0'); };
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function toast(msg, ms = 2600) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), ms); }

  // ---------- storage (falls back to memory when blocked) ----------
  const mem = {};
  const store = {
    get(k, d) { try { const v = localStorage.getItem('tron.' + k); return v ? JSON.parse(v) : d; } catch (e) { return k in mem ? mem[k] : d; } },
    set(k, v) { try { localStorage.setItem('tron.' + k, JSON.stringify(v)); } catch (e) { mem[k] = v; } },
  };

  // ---------- audio ----------
  let AC = null;
  function ac() { if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); return AC; }
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  function playNotes(midis, opt = {}) {
    const c = ac(), t0 = c.currentTime + 0.02, dur = opt.dur || 1.6, strum = opt.strum == null ? 0.035 : opt.strum;
    const real = new Float32Array([0, 1, 0.5, 0.32, 0.2, 0.12, 0.08]), imag = new Float32Array(real.length);
    const wave = c.createPeriodicWave(real, imag);
    const master = c.createGain(); master.gain.value = 0.22 / Math.sqrt(midis.length || 1); master.connect(c.destination);
    midis.forEach((m, i) => {
      const o = c.createOscillator(), g = c.createGain(), t = t0 + i * strum;
      o.setPeriodicWave(wave); o.frequency.value = mtof(m);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
    });
  }
  function playChordName(name, inst) {
    const p = TT.parseChord(name); if (!p) return;
    if (inst === 'guitar' || inst === 'ukulele') {
      const v = TT.voicings(name, inst)[0]; const tun = TT.INSTRUMENTS[inst].tuning;
      if (v) return playNotes(v.map((f, i) => f < 0 ? null : tun[i] + f).filter(x => x != null));
    }
    const pn = TT.pianoNotes(name); playNotes([pn.bass, ...pn.notes], { strum: 0.012 });
  }

  // ---------- drawings ----------
  // ---------- identity: 12 notes = 12 colours on one wheel ----------
  // hue = 35° + 30° per semitone. Chords a fifth apart (C, G, Am, F…) land far apart on the wheel,
  // so the commonest progressions are the easiest to tell apart at a glance.
  const HUE = pc => (35 + (((pc % 12) + 12) % 12) * 30) % 360;
  function kAttr(name) {
    const p = name && name !== 'N' ? TT.parseChord(name) : null;
    if (!p) return { c: 'k n', s: '' };
    return { c: 'k' + (p.type.iv[1] === 3 ? ' mi' : ''), s: `--h:${HUE(p.root)}` };
  }
  const kPc = pc => ({ c: 'k', s: `--h:${HUE(pc)}` });
  const arc = (r, a0, a1) => { const p = a => `${(Math.sin(a) * r).toFixed(2)} ${(-Math.cos(a) * r).toFixed(2)}`; return `M${p(a0)} A${r} ${r} 0 0 1 ${p(a1)}`; };
  const RING_MARK = `<svg class="ring-mark" viewBox="-18 -31 36 49" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => { const g = 0.06, a0 = (i - 0.5) * Math.PI / 6 + g, a1 = (i + 0.5) * Math.PI / 6 - g; return `<path d="${arc(13, a0, a1)}" fill="none" stroke-width="5.6" stroke-linecap="butt" style="stroke:oklch(.66 .17 ${HUE(i)})"/>`; }).join('')}<circle r="2.6" fill="currentColor"/><path d="M-6.2 -28.2 L1.6 -20.6" stroke="currentColor" stroke-width="4.2" stroke-linecap="round"/></svg>`;
  const LOGO = `<span class="lw">TR</span>${RING_MARK}<span class="lw">N</span><span class="sub">Chords</span>`;
  function ringSVG() {
    const names = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
    return `<svg viewBox="-60 -60 120 120" aria-hidden="true">${names.map((n, i) => { const g = 0.035, a0 = (i - 0.5) * Math.PI / 6 + g, a1 = (i + 0.5) * Math.PI / 6 - g, a = i * Math.PI / 6;
      return `<path d="${arc(51, a0, a1)}" fill="none" stroke-width="8" style="stroke:oklch(.68 .16 ${HUE(i)})"/><text x="${(Math.sin(a) * 38).toFixed(1)}" y="${(-Math.cos(a) * 38 + 3).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="700" style="fill:oklch(.82 .1 ${HUE(i)})">${n}</text>`; }).join('')}</svg>`;
  }

  function fretDiagram(v, title, opt = {}) {
    const S = v.length, W = opt.w || (S === 6 ? 96 : 76), padX = 16, top = 30, rowH = 18, rows = 5;
    const gap = (W - padX * 2) / (S - 1);
    const fretted = v.filter(f => f > 0), maxF = fretted.length ? Math.max(...fretted) : 0, minF = fretted.length ? Math.min(...fretted) : 0;
    const base = maxF <= 5 ? 1 : minF;
    let s = `<svg viewBox="0 0 ${W} ${top + rowH * rows + 10}" width="${W}" role="img" aria-label="Thế bấm ${esc(title || '')}: ${v.map(f => f < 0 ? 'x' : f).join(' ')}">`;
    if (base === 1) s += `<rect x="${padX - 1}" y="${top - 4}" width="${gap * (S - 1) + 2}" height="4" fill="var(--ink)"/>`;
    else s += `<text x="${padX - 6}" y="${top + rowH * 0.7}" font-size="9" text-anchor="end" fill="var(--ink2)">${base}</text>`;
    for (let r = 0; r <= rows; r++) s += `<line x1="${padX}" x2="${padX + gap * (S - 1)}" y1="${top + r * rowH}" y2="${top + r * rowH}" stroke="var(--line2)" stroke-width="1"/>`;
    for (let i = 0; i < S; i++) s += `<line x1="${padX + i * gap}" x2="${padX + i * gap}" y1="${top}" y2="${top + rows * rowH}" stroke="var(--ink3)" stroke-width="1"/>`;
    // barre
    let barre = null;
    if (minF > 0) {
      const idx = v.map((f, i) => f === minF ? i : -1).filter(i => i >= 0);
      if (idx.length >= 2) { const a = idx[0], b = idx[idx.length - 1]; let ok = true; for (let i = a; i <= b; i++) if (v[i] >= 0 && v[i] < minF) ok = false; if (ok && v.slice(a, b + 1).every(f => f >= minF || f < 0)) barre = { a, b }; }
    }
    if (barre) { const y = top + (minF - base + 0.5) * rowH; s += `<rect x="${padX + barre.a * gap - 6}" y="${y - 6}" width="${(barre.b - barre.a) * gap + 12}" height="12" rx="6" fill="var(--chord)"/>`; }
    v.forEach((f, i) => {
      const x = padX + i * gap;
      if (f < 0) s += `<text x="${x}" y="${top - 9}" font-size="10" text-anchor="middle" fill="var(--ink3)">×</text>`;
      else if (f === 0) s += `<circle cx="${x}" cy="${top - 12}" r="3.6" fill="none" stroke="var(--ink2)" stroke-width="1.3"/>`;
      else if (!(barre && f === minF)) { const y = top + (f - base + 0.5) * rowH; if (f - base < rows) s += `<circle cx="${x}" cy="${y}" r="6" fill="var(--chord)"/>`; }
    });
    return s + '</svg>';
  }

  function keyboardSVG(on, opt = {}) {
    const lo = opt.lo || 48, hi = opt.hi || 76, flats = opt.flats, root = opt.root, label = opt.label !== false;
    const whites = []; for (let m = lo; m <= hi; m++) if (![1, 3, 6, 8, 10].includes(m % 12)) whites.push(m);
    const ww = opt.ww || 22, W = whites.length * ww, H = opt.h || 92;
    const set = new Set(on);
    let s = `<svg class="svgkeys" viewBox="0 0 ${W + 2} ${H + 2}" width="${Math.min(W + 2, opt.maxw || 9999)}" role="img" aria-label="Phím đàn">`;
    whites.forEach((m, i) => {
      const hit = set.has(m), isRoot = hit && root != null && m % 12 === root;
      s += `<rect data-midi="${m}" x="${i * ww + 1}" y="1" width="${ww}" height="${H}" rx="3" fill="${hit ? (isRoot ? 'var(--accent)' : 'var(--accent-soft)') : 'var(--paper)'}" stroke="var(--line2)"/>`;
      if (hit && label) s += `<text x="${i * ww + 1 + ww / 2}" y="${H - 8}" font-size="9" text-anchor="middle" font-weight="700" fill="${isRoot ? '#fff' : 'var(--accent-ink)'}" pointer-events="none">${(flats ? TT.FLAT : TT.SHARP)[m % 12]}</text>`;
      if (m % 12 === 0 && opt.octaves) s += `<text x="${i * ww + 1 + ww / 2}" y="${H - 22}" font-size="8" text-anchor="middle" fill="var(--ink3)" pointer-events="none">C${m / 12 - 1}</text>`;
    });
    whites.forEach((m, i) => {
      const b = m + 1; if (b > hi || ![1, 3, 6, 8, 10].includes(b % 12)) return;
      const hit = set.has(b), isRoot = hit && root != null && b % 12 === root;
      s += `<rect data-midi="${b}" x="${i * ww + 1 + ww * 0.66}" y="1" width="${ww * 0.68}" height="${H * 0.6}" rx="2" fill="${hit ? (isRoot ? 'var(--accent)' : 'var(--chord)') : 'var(--ink)'}"/>`;
      if (hit && label) s += `<text x="${i * ww + 1 + ww}" y="${H * 0.6 - 6}" font-size="7.5" text-anchor="middle" font-weight="700" fill="#fff" pointer-events="none">${(flats ? TT.FLAT : TT.SHARP)[b % 12]}</text>`;
    });
    return s + '</svg>';
  }

  // Grand staff with one or more chords (each a list of midi notes)
  function staffSVG(groups, opt = {}) {
    const flats = !!opt.flats, sp = 9, colW = 66, left = 44, W = left + groups.length * colW + 16;
    const tTop = 28, tBottom = tTop + 4 * sp, bTop = tBottom + 52, bBottom = bTop + 4 * sp, H = bBottom + 46;
    const L = 'CDEFGAB', LET = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
    const spell = m => { const pc = m % 12, nm = (flats ? TT.FLAT : TT.SHARP)[pc]; const oct = Math.floor(m / 12) - 1; return { d: oct * 7 + LET[nm[0]], acc: nm.length > 1 ? (nm[1] === '#' ? '♯' : '♭') : '' }; };
    let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" role="img" aria-label="Khuông nhạc">`;
    for (let i = 0; i < 5; i++) { s += `<line x1="8" x2="${W - 8}" y1="${tTop + i * sp}" y2="${tTop + i * sp}" stroke="var(--ink3)"/><line x1="8" x2="${W - 8}" y1="${bTop + i * sp}" y2="${bTop + i * sp}" stroke="var(--ink3)"/>`; }
    s += `<line x1="8" x2="8" y1="${tTop}" y2="${bBottom}" stroke="var(--ink3)" stroke-width="2"/>`;
    s += `<text x="12" y="${tTop + 34}" font-size="44" fill="var(--ink2)" font-family="'Noto Music','Segoe UI Symbol','Apple Symbols',serif">𝄞</text><text x="12" y="${bTop + 25}" font-size="32" fill="var(--ink2)" font-family="'Noto Music','Segoe UI Symbol','Apple Symbols',serif">𝄢</text>`;
    groups.forEach((g, gi) => {
      const cx = left + gi * colW + colW / 2;
      const notes = [...g.notes].sort((a, b) => a - b).map(m => ({ m, ...spell(m), tre: m >= 60 }));
      let prevD = -99, shift = false;
      for (const n of notes) {
        const bottomD = n.tre ? 30 : 18, bottomY = n.tre ? tBottom : bBottom;
        const y = bottomY - (n.d - bottomD) * sp / 2;
        shift = n.d - prevD === 1 ? !shift : false; prevD = n.d;
        const x = cx + (shift ? 10 : 0);
        // ledger lines
        const topD = bottomD + 8;
        for (let d = bottomD - 2; d >= n.d; d -= 2) s += `<line x1="${x - 9}" x2="${x + 9}" y1="${bottomY - (d - bottomD) * sp / 2}" y2="${bottomY - (d - bottomD) * sp / 2}" stroke="var(--ink3)"/>`;
        for (let d = topD + 2; d <= n.d; d += 2) s += `<line x1="${x - 9}" x2="${x + 9}" y1="${bottomY - (d - bottomD) * sp / 2}" y2="${bottomY - (d - bottomD) * sp / 2}" stroke="var(--ink3)"/>`;
        s += `<ellipse cx="${x}" cy="${y}" rx="6" ry="4.4" transform="rotate(-20 ${x} ${y})" fill="var(--ink)"/>`;
        if (n.acc) s += `<text x="${cx - 18}" y="${y + 4}" font-size="13" text-anchor="middle" fill="var(--ink)">${n.acc}</text>`;
      }
      if (g.label) s += `<text x="${cx}" y="${H - 10}" text-anchor="middle" font-size="13" font-weight="800" fill="var(--chord)">${esc(g.label)}</text>`;
    });
    return s + '</svg>';
  }

  function fretboardSVG(pcs, rootPc, flats) {
    const tun = [64, 59, 55, 50, 45, 40], frets = 15, fw = 44, sh = 22, left = 34, W = left + frets * fw + 10, H = 6 * sh + 30;
    let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" role="img" aria-label="Cần đàn guitar">`;
    s += `<rect x="${left - 4}" y="${sh / 2 - 2}" width="4" height="${5 * sh + 4}" fill="var(--ink)"/>`;
    for (let f = 1; f <= frets; f++) s += `<line x1="${left + f * fw}" x2="${left + f * fw}" y1="${sh / 2}" y2="${sh / 2 + 5 * sh}" stroke="var(--line2)"/>`;
    [3, 5, 7, 9, 15].forEach(f => s += `<circle cx="${left + (f - 0.5) * fw}" cy="${H - 10}" r="3" fill="var(--line2)"/>`);
    s += `<circle cx="${left + 11.5 * fw - 6}" cy="${H - 10}" r="3" fill="var(--line2)"/><circle cx="${left + 11.5 * fw + 6}" cy="${H - 10}" r="3" fill="var(--line2)"/>`;
    tun.forEach((o, si) => {
      const y = sh / 2 + si * sh;
      s += `<line x1="${left}" x2="${W - 10}" y1="${y}" y2="${y}" stroke="var(--ink3)" stroke-width="${1 + si * 0.25}"/>`;
      s += `<text x="10" y="${y + 4}" font-size="10" fill="var(--ink3)">${TT.SHARP[o % 12]}</text>`;
      for (let f = 0; f <= frets; f++) {
        const pc = (o + f) % 12; if (!pcs.includes(pc)) continue;
        const x = f === 0 ? left - 14 : left + (f - 0.5) * fw, isR = pc === rootPc;
        s += `<circle cx="${x}" cy="${y}" r="9" fill="${isR ? 'var(--accent)' : 'var(--paper)'}" stroke="${isR ? 'var(--accent)' : 'var(--chord)'}" stroke-width="1.5"/><text x="${x}" y="${y + 3.5}" font-size="9" text-anchor="middle" font-weight="700" fill="${isR ? '#fff' : 'var(--chord)'}">${(flats ? TT.FLAT : TT.SHARP)[pc]}</text>`;
      }
    });
    return s + '</svg>';
  }

  // ---------- navigation ----------
  const HASH = { compose: 'soan', library: 'kho-bai', tuner: 'len-day', metro: 'may-nhip', theory: 'nhac-ly', guide: 'huong-dan' };
  let curView = 'compose';
  function go(v, keepHash) {
    if (v === 'song' && !S.song) v = 'compose';
    if (v === 'song' && curView !== 'song') S.from = curView;
    curView = v;
    $$('.view').forEach(x => x.classList.toggle('on', x.id === 'v-' + v));
    document.body.classList.toggle('in-song', v === 'song');
    $('#dock').hidden = v !== 'song';
    if (v !== 'song') closePanel();
    if (v === 'compose') renderRecents();
    if (v === 'song') setTimeout(fitPanel, 30);
    if (!keepHash && HASH[v]) { try { history.replaceState(null, '', '#' + HASH[v]); } catch (e) { } }
    $$('[data-go]').forEach(b => b.classList.toggle('on', b.dataset.go === v));
    window.scrollTo({ top: 0 });
    if (v === 'library') renderLibrary();
    if (v === 'theory' && !$('#th-body').innerHTML) renderTheory('chord');
    if (v !== 'tuner') stopTuner(); else setTimeout(drawTrace, 40);
    hidePop();
  }
  document.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) { e.preventDefault(); go(b.dataset.go); } });
  // guide: table of contents scrolls in place, demo button runs the sample song
  document.addEventListener('click', e => {
    const a = e.target.closest('.g-toc a'); if (a) { e.preventDefault(); const t = document.getElementById(a.getAttribute('href').slice(1)); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (e.target.closest('[data-guide="demo"]')) { go('compose'); $('#demo').click(); return; }
    const gl = e.target.closest('[data-guide^="g-"]'); if (gl) { e.preventDefault(); closeModal(); go('guide'); setTimeout(() => { const t = document.getElementById(gl.dataset.guide); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 60); }
  });

  // ======================================================================
  // COMPOSE
  // ======================================================================
  function setProgress(p, label) {
    const box = $('#prog'); box.hidden = false; $('#prog i').style.width = Math.round(p * 100) + '%'; $('#prog span').textContent = label || '';
    $('#drop').classList.toggle('busy', p < 1);
  }
  async function analyzeBuffer(audioBuf, meta) {
    const ch = audioBuf.numberOfChannels, n = audioBuf.length, mono = new Float32Array(n);
    for (let c = 0; c < ch; c++) { const d = audioBuf.getChannelData(c); for (let i = 0; i < n; i++) mono[i] += d[i] / ch; }
    const res = await EN.analyze(mono, audioBuf.sampleRate, { yield: true, onProgress: (p, l) => setProgress(0.1 + 0.88 * p, l) });
    const wave = envelope(mono, audioBuf.sampleRate);
    setProgress(1, `Xong trong ${(res.ms / 1000).toFixed(1)} giây · ${res.chords.length} đoạn hợp âm`);
    setTimeout(() => { $('#prog').hidden = true; }, 2500);
    const keyP = TT.parseChord(res.key) || { root: 0, minor: false };
    const flats = TT.prefersFlats(keyP.root, keyP.minor);
    const song = {
      id: 'a' + Date.now(), source: 'analysis', title: meta.title, artist: meta.artist || 'Bản nháp AI', key: TT.name(keyP.root, keyP.minor ? 'm' : '', -1, flats),
      bpm: res.bpm || 90, time: '4/4', duration: res.duration, beats: res.beats, barPhase: res.barPhase, tuningCents: res.tuningCents,
      timeline: res.chords.map(c => ({ start: c.start, end: c.end, name: c.name === 'N' ? 'N' : TT.name(c.root, c.quality, -1, flats), confidence: c.confidence, alternatives: c.alternatives.map(a => { const p = TT.parseChord(a); return p ? TT.name(p.root, p.suffix, -1, flats) : a; }) })),
      wave, waveRate: WR, lyrics: null, audioURL: meta.url, audioName: meta.name, truth: meta.truth || null, ytWatch: meta.ytWatch || null, yt: meta.yt || null, created: Date.now(),
    };
    const got = applyFileLyrics(song, meta.tags);
    const pasted = meta.lyricsText != null ? meta.lyricsText : homeLyrics();
    if (pasted && got !== 'synced') song.lyrics = parseLyricsText(pasted, []);
    if (song.yt) { const c = { ...song }; delete c.audioURL; delete c.truth; delete c._buf; delete c._syncing; store.set('yt:' + song.yt.id, c); }
    openSong(song);
    if (got === 'synced') toast('Đã lấy lời có sẵn trong file, kèm mốc thời gian: hợp âm đã nằm trên từng chữ.', 5000);
    else if (song.lyrics && song.lyrics.length) { if (pasted) clearHomeLyrics(); autoSync(song, audioBuf); }
  }
  // loudness envelope, WR points a second, 0–99: drawn as the waveform in the beat strip
  const WR = 10;
  function envelope(mono, sr) {
    const hop = Math.max(1, Math.round(sr / WR)), n = Math.ceil(mono.length / hop), v = new Float32Array(n);
    for (let k = 0; k < n; k++) { let q = 0, c = 0; for (let i = k * hop, e = Math.min(mono.length, i + hop); i < e; i += 3) { q += mono[i] * mono[i]; c++; } v[k] = Math.sqrt(q / (c || 1)); }
    const ref = Array.from(v).sort((a, b) => a - b)[Math.floor(n * 0.98)] || 1e-9;
    return Array.from(v, x => Math.min(99, Math.round(Math.pow(x / ref, 0.75) * 99)));
  }
  // lyrics stored in the file (ID3, M4A, FLAC, OGG) or in an .lrc file dropped alongside
  function applyFileLyrics(song, tags) {
    if (!tags) return null;
    if (tags.title && /^(bai-mau|ban-thu)/.test(song.audioName || '') === false && (!song.title || song.title === (song.audioName || '').replace(/\.[^.]+$/, ''))) song.title = tags.title;
    if (tags.artist && (!song.artist || song.artist === 'Bản nháp AI')) song.artist = tags.artist;
    if (tags.synced && tags.synced.length) { song.lyrics = tags.synced.map(l => ({ text: l.text, t: l.t })); return 'synced'; }
    if (tags.lyrics) { song.lyrics = tags.lyrics.split('\n').map(x => x.trim()).filter(Boolean).map(text => ({ text, t: null })); return 'plain'; }
    return null;
  }
  async function readTags(file, buf, lrcFile) {
    let tags = null;
    try { tags = LY.lyricsFromFile(buf) || {}; } catch (e) { tags = {}; }
    if (lrcFile) { try { const sync = LY.parseLRC(await lrcFile.text()); if (sync.length) tags.synced = sync; } catch (e) { } }
    return tags;
  }
  async function handleFile(file, lrcFile) {
    if (!file) return;
    try {
      setProgress(0.03, 'Đang đọc file ' + file.name);
      const buf = await file.arrayBuffer();
      const tags = await readTags(file, buf, lrcFile);
      const audioBuf = await ac().decodeAudioData(buf.slice(0));
      if (audioBuf.duration > 12 * 60) { toast('Bài dài hơn 12 phút, TRÒN chỉ phân tích 12 phút đầu.'); }
      await analyzeBuffer(audioBuf, { title: file.name.replace(/\.[^.]+$/, ''), name: file.name, url: URL.createObjectURL(file), tags });
    } catch (err) {
      console.error(err); $('#prog').hidden = true; $('#drop').classList.remove('busy');
      toast('Không đọc được file này. Thử mp3, m4a hoặc wav nhé.', 4000);
    }
  }
  function pickFiles(list) {
    const files = [...(list || [])], lrc = files.find(f => /\.lrc$/i.test(f.name)), audioF = files.find(f => !/\.lrc$/i.test(f.name));
    if (!audioF) return toast(lrc ? 'Hãy chọn kèm file nhạc của bài, cùng lúc với file .lrc.' : 'Chưa có file nhạc.');
    handleFile(audioF, lrc);
  }
  $('#file').addEventListener('change', e => pickFiles(e.target.files));
  const drop = $('#drop');
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => pickFiles(e.dataTransfer.files));
  drop.addEventListener('keydown', e => { if (e.target !== drop) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#file').click(); } });

  // ---------- live: listen to what is playing and compose while it plays ----------
  // Sources: the microphone (works everywhere TRÒN may use it) or a browser tab's audio
  // (getDisplayMedia, desktop Chrome/Edge, not inside the Claude viewer). Nothing is downloaded from YouTube.
  const LV = { on: false };
  const inViewer = !!(window.claude && window.claude.use);
  const canTab = !inViewer && !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) && !/Android|iPhone|iPad/i.test(navigator.userAgent);
  let liveTpl = null;
  function liveBest(ch) {
    if (!liveTpl) liveTpl = EN.buildTemplates().filter(t => ['', 'm'].includes(t.q));
    const nc = Math.hypot(...ch) || 1e-9; let best = null, bs = -1;
    for (const t of liveTpl) { let v = 0; for (let i = 0; i < 12; i++) v += t.v[i] * ch[i]; v /= nc; if (v > bs) { bs = v; best = t; } }
    return bs > 0.62 ? best.name : null;
  }
  async function startLive(kind, meta = {}) {
    if (LV.on) { toast('TRÒN đang nghe một bài khác.'); return false; }
    if (meta.lyricsText == null) meta = { ...meta, lyricsText: homeLyrics() };
    let stream;
    try {
      if (kind === 'tab') {
        stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, preferCurrentTab: !!meta.currentTab, selfBrowserSurface: 'include', systemAudio: 'include', surfaceSwitching: 'exclude' });
        if (!stream.getAudioTracks().length) { stream.getTracks().forEach(t => t.stop()); toast('Chưa có âm thanh. Khi chọn tab, nhớ bật ô "Chia sẻ cả âm thanh của tab".', 6000); return false; }
        stream.getVideoTracks().forEach(t => { t.enabled = false; });
      } else stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (e) {
      toast(kind === 'tab' ? 'Chưa chia sẻ được âm thanh của tab.' : (inViewer ? 'Micro chưa được phép. Khung xem trên app điện thoại không có micro; trên web hãy bấm Cho phép.' : 'Không mở được micro. Hãy cho phép quyền micro.'), 5000);
      return false;
    }
    const c = ac(), src = c.createMediaStreamSource(new MediaStream(stream.getAudioTracks()));
    const proc = c.createScriptProcessor(4096, 2, 1), mute = c.createGain(), an = c.createAnalyser();
    mute.gain.value = 0; an.fftSize = 8192; an.smoothingTimeConstant = 0.6;
    src.connect(an); src.connect(proc); proc.connect(mute); mute.connect(c.destination);
    Object.assign(LV, { on: true, paused: false, kind, meta, stream, src, proc, an, mute, chunks: [], chunksR: [], n: 0, sr: c.sampleRate, rms: [], busy: false, res: null, fbuf: new Float32Array(an.frequencyBinCount), last: null });
    proc.onaudioprocess = e => {
      if (LV.paused) return;
      const d = e.inputBuffer.getChannelData(0), dr = e.inputBuffer.numberOfChannels > 1 ? e.inputBuffer.getChannelData(1) : d;
      LV.chunks.push(new Float32Array(d)); LV.chunksR.push(new Float32Array(dr)); LV.n += d.length;
      let q = 0; for (let i = 0; i < d.length; i += 4) q += d[i] * d[i]; LV.rms.push(Math.sqrt(q / (d.length / 4)));
    };
    stream.getAudioTracks()[0].addEventListener('ended', () => finishLive(true));
    $('#lv-src').textContent = kind === 'tab' ? 'Đang nghe âm thanh của tab bạn chọn.' : 'Đang nghe qua micro. Mở bài bằng loa ngoài (không dùng tai nghe), để máy gần loa.';
    $('#lv-chord').textContent = '…'; $('#lv-chips').innerHTML = ''; $('#lv-meta').textContent = 'Bản soạn hiện sau khoảng 8 giây';
    $('#live').hidden = false; $('#rec span').textContent = 'Đang nghe…';
    LV.ui = setInterval(liveUI, 200); LV.job = setInterval(liveAnalyze, 5000);
    return true;
  }
  function liveSamples(right) { const out = new Float32Array(LV.n); let o = 0; for (const ch of (right ? LV.chunksR : LV.chunks)) { out.set(ch, o); o += ch.length; } return out; }
  function liveUI() {
    if (!LV.on) return;
    const t = LV.n / LV.sr; $('#lv-time').textContent = fmt(t);
    const r = LV.rms.slice(-5), lvl = r.length ? Math.max(...r) : 0;
    $('#lv-level').style.width = Math.min(100, Math.round(Math.sqrt(lvl) * 160)) + '%';
    LV.an.getFloatFrequencyData(LV.fbuf);
    const nm = lvl > 0.004 ? liveBest(EN.liveChroma(LV.fbuf, LV.sr, LV.an.fftSize)) : null;
    if (nm && nm === LV.last) { const el = $('#lv-chord'); if (el.textContent !== nm) { el.textContent = nm; const k = kAttr(nm); el.className = k.c; el.style.cssText = k.s; } }
    if (lvl <= 0.004) { $('#lv-chord').textContent = '…'; $('#lv-chord').className = ''; }
    LV.last = nm;
    // the song has ended: 30 s or more recorded and the last 8 s far quieter than usual
    const k = Math.round(8 * LV.sr / 4096);
    if (t > 30 && LV.rms.length > 2 * k) {
      const sorted = [...LV.rms].sort((a, b) => a - b), med = sorted[Math.floor(sorted.length / 2)];
      if (Math.max(...LV.rms.slice(-k)) < Math.max(0.002, med * 0.12)) finishLive(true);
    }
    if (t > 12 * 60) finishLive(true);
  }
  async function liveAnalyze() {
    if (!LV.on || LV.busy || LV.n / LV.sr < 8) return;
    LV.busy = true;
    try {
      const res = await EN.analyze(liveSamples(), LV.sr, { yield: true });
      if (LV.on) {
        LV.res = res;
        const ch = res.chords.filter(c => c.name !== 'N').slice(-14);
        $('#lv-chips').innerHTML = ch.map(c => { const k = kAttr(c.name); return `<span class="${k.c}${c.confidence < 0.6 ? ' low' : ''}" style="${k.s}">${esc(c.name)}</span>`; }).join('');
        $('#lv-meta').textContent = `Tông ${res.key} · ${res.bpm} BPM · đã soạn ${res.chords.filter(c => c.name !== 'N').length} đoạn`;
      }
    } catch (e) { console.error(e); }
    LV.busy = false;
  }
  function stopLive() {
    clearInterval(LV.ui); clearInterval(LV.job);
    try { LV.proc.disconnect(); LV.src.disconnect(); LV.mute.disconnect(); } catch (e) { }
    LV.stream.getTracks().forEach(t => t.stop());
    LV.on = false; $('#live').hidden = true; $('#rec span').textContent = 'Thu bằng micro';
  }
  async function finishLive(auto) {
    if (!LV.on) return;
    let samples = liveSamples(), right = liveSamples(true); const sr = LV.sr, meta = LV.meta, kind = LV.kind;
    stopLive();
    // align with the video: drop what was recorded before the video started playing
    if (meta.yt && meta.ytOffset > 0) { const o = Math.min(samples.length, Math.round(meta.ytOffset * sr)); samples = samples.subarray(o); right = right.subarray(o); }
    if (samples.length / sr < 6) return toast('Bản thu ngắn quá, chưa đủ để soạn.');
    toast(auto ? 'Bài đã hết. TRÒN đang hoàn thiện bản soạn…' : 'TRÒN đang hoàn thiện bản soạn…');
    const c = ac(), buf = c.createBuffer(2, samples.length, sr); buf.copyToChannel(samples, 0); buf.copyToChannel(right, 1);
    const when = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    await analyzeBuffer(buf, { title: meta.title || 'Bản thu ' + when, artist: kind === 'tab' ? 'Thu từ tab trình duyệt' : 'Thu qua micro', name: 'ban-thu.wav', url: URL.createObjectURL(wavBlob(samples, sr)), ytWatch: meta.ytWatch, yt: meta.yt && meta.ytOffset != null ? { id: meta.yt.id } : null, lyricsText: meta.lyricsText });
  }
  // called by the YouTube box player while TRÒN is listening
  function liveVideoState(st, p) {
    if (!LV.on || !LV.meta.yt) return;
    if (st === 1) { if (LV.meta.ytOffset == null) LV.meta.ytOffset = Math.max(0, LV.n / LV.sr - p.getCurrentTime()); LV.paused = false; }
    if (st === 2) LV.paused = true;
    if (st === 0) finishLive(true);
  }
  $('#lv-stop').addEventListener('click', () => finishLive(false));
  $('#lv-cancel').addEventListener('click', () => { if (LV.on) { stopLive(); toast('Đã huỷ bản thu.'); } });
  $('#rec').addEventListener('click', () => { if (LV.on) finishLive(false); else startLive('mic'); });
  if (canTab) { $('#tabrec').hidden = false; $('#tabrec').addEventListener('click', () => startLive('tab')); }

  // demo song (synthesised, with known answer)
  $('#demo').addEventListener('click', async () => {
    setProgress(0.03, 'Đang tạo bài mẫu');
    await new Promise(r => setTimeout(r, 30));
    const seed = 1000 + Math.floor(Math.random() * 400) * 7;
    const s = window.TronSynth.makeSong(seed, { sr: 22050, hard: true, bars: 16 });
    const c = ac(); const buf = c.createBuffer(1, s.samples.length, s.sr); buf.copyToChannel(s.samples, 0);
    const url = URL.createObjectURL(wavBlob(s.samples, s.sr));
    await analyzeBuffer(buf, { title: 'Bài mẫu TRÒN #' + seed, artist: 'Nhạc tổng hợp, có đáp án để chấm', name: 'bai-mau.wav', url, truth: s.labels });
  });
  function wavBlob(samples, sr) {
    const b = new ArrayBuffer(44 + samples.length * 2), v = new DataView(b), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, clamp(Math.round(samples[i] * 32767), -32767, 32767), true);
    return new Blob([b], { type: 'audio/wav' });
  }

  // YouTube: listen alongside a manual editor. Never downloads audio.
  // YouTube needs a referrer from the embedding page (error 153 without it). The Claude viewer is a
  // sandboxed frame that sends none, so there we link out instead of embedding.
  $('#yt-go').addEventListener('click', () => {
    const u = $('#yt').value.trim();
    const m = /(?:youtu\.be\/|[?&]v=|shorts\/|embed\/|live\/)([\w-]{11})/.exec(u);
    if (!m) return toast('Link YouTube chưa đúng. Ví dụ: https://www.youtube.com/watch?v=…');
    const id = m[1], watch = `https://www.youtube.com/watch?v=${id}`;
    const blocked = inViewer;
    const player = blocked
      ? `<div class="yt-block"><b>Tự soạn bài YouTube trong 2 bước</b><ol class="steps"><li><button class="btn primary" id="yt-live-mic">Bật micro cho TRÒN nghe</button></li><li><a class="btn" href="${watch}" target="_blank" rel="noopener">Mở bài trên YouTube ↗</a><small>Bật loa ngoài, để bài chạy hết. Hết bài TRÒN tự dừng và mở bản soạn.</small></li></ol><span>Khung xem của Claude không nhúng được trình phát YouTube. Trên tron.vn chỉ cần một nút Phát và tự soạn.</span></div>`
      : `<div class="yt-frame" id="yt-host"><iframe id="yt-iframe" src="https://www.youtube.com/embed/${id}?rel=0" title="Trình phát YouTube" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div>
        <div class="row wrap" style="margin-top:10px">${canTab ? '<button class="btn primary" id="yt-live-tab">▶ Phát và tự soạn</button>' : ''}<button class="btn${canTab ? '' : ' primary'}" id="yt-live-mic">${canTab ? 'Dùng micro thay thế' : '▶ Bật micro rồi phát bài'}</button><a class="link" href="${watch}" target="_blank" rel="noopener">Video không phát? Mở trên YouTube ↗</a></div>
        ${canTab ? '<p class="muted small" style="margin:6px 0 0">Trình duyệt sẽ hỏi chia sẻ tab: chọn tab TRÒN này và bật "Chia sẻ cả âm thanh của tab".</p>' : ''}`;
    const box = $('#yt-box'); box.hidden = false;
    box.innerHTML = `<div class="row" style="justify-content:space-between;margin-bottom:12px;flex-wrap:wrap"><h3 style="margin:0">Nghe và tự soạn</h3><a class="btn" href="${watch}" target="_blank" rel="noopener">Mở trên YouTube ↗</a></div>
      <div class="yt-split"><div>${player}</div>
      <div class="yt-ed"><label class="lbl" for="yt-text" style="margin-top:0">Bản soạn (ChordPro): đặt hợp âm trong ngoặc vuông trước chữ</label><textarea id="yt-text" spellcheck="false">{title: Bài mới}\n{key: C}\n\n[C]Gõ lời ở đây, đặt [G]hợp âm trong ngoặc vuông\n[Am]Mỗi câu hát một [F]dòng\n</textarea><div class="row wrap" style="margin-top:10px"><button class="btn primary" id="yt-open">Xem bản soạn</button></div></div></div>
      <p class="muted small" style="margin-top:12px">TRÒN nghe đúng âm thanh đang phát rồi soạn hợp âm ngay khi bài chạy, không tải gì từ YouTube. Trong lúc nghe, góc phải màn hình hiện hợp âm đang vang và bản soạn dần dần.</p>`;
    const ytMeta = () => ({ title: 'Bài từ YouTube', ytWatch: watch, yt: boxPlayer ? { id } : null });
    let boxPlayer = null;
    if (!blocked) ytMount($('#yt-host'), id, liveVideoState).then(p => { boxPlayer = p; }).catch(() => { });
    const play = () => { if (boxPlayer) { boxPlayer.seekTo(0, true); boxPlayer.playVideo(); } else { const f = $('#yt-iframe'); if (f) f.src = `https://www.youtube.com/embed/${id}?rel=0&autoplay=1`; } };
    if ($('#yt-live-tab')) $('#yt-live-tab').onclick = async () => { if (await startLive('tab', { ...ytMeta(), currentTab: true })) play(); };
    $('#yt-live-mic').onclick = async () => { if (await startLive('mic', ytMeta())) { play(); if (blocked) toast('Micro đã bật. Giờ bấm Mở bài trên YouTube.', 4000); } };
    const cached = store.get('yt:' + id, null);
    if (cached && cached.timeline) {
      const note = document.createElement('div'); note.className = 'yt-cached';
      note.innerHTML = `<b>TRÒN đã soạn bài này.</b> <span>${cached.timeline.filter(c => c.name !== 'N').length} đoạn hợp âm · tông ${esc(cached.key)}</span><button class="btn primary" id="yt-cached-open">${blocked ? 'Mở bản soạn' : 'Mở và đàn theo video'}</button>`;
      box.prepend(note);
      $('#yt-cached-open').onclick = () => openSong(JSON.parse(JSON.stringify(cached)));
    }
    $('#yt-open').onclick = () => openSong({ id: 'u' + Date.now(), source: 'user', title: 'Bài mới', artist: '', key: 'C', bpm: 90, time: '4/4', text: $('#yt-text').value, ytWatch: watch });
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('#new-manual').addEventListener('click', () => openEditor({ id: 'u' + Date.now(), source: 'user', title: 'Bài mới', artist: '', key: 'C', bpm: 90, time: '4/4', text: '{title: Bài mới}\n{artist: }\n{key: C}\n{tempo: 90}\n\n[C]Dòng lời thứ nhất có [Am]hợp âm\n[F]Dòng lời thứ hai [G]tiếp theo\n' }));

  // ======================================================================
  // SONG VIEW
  // ======================================================================
  const S = { song: null, tr: 0, capo: 0, level: 1, inst: 'guitar', nota: 'name', fs: 1, scroll: false, follow: null, voice: {}, staff: false, mode: 'sheet', loop: null, vt: null, curLine: -1, curCi: -1 };
  const audio = new Audio(); audio.preload = 'auto';
  // One interface over the recorded/uploaded audio and an embedded YouTube player
  // Playback modes: 'yt' video, 'audio' file, 'clock' (a saved song: chord times but no music file),
  // 'scroll' (a ChordPro sheet: the page runs by BPM). One interface for all of them.
  const CLK = { base: 0, start: 0, on: false, rate: 1 };
  const pbMode = () => PB.yt ? 'yt' : (S.song && S.song.audioURL) ? 'audio' : (S.song && S.song.timeline) ? 'clock' : 'scroll';
  const clkNow = () => CLK.on ? CLK.base + (performance.now() - CLK.start) / 1000 * CLK.rate : CLK.base;
  const PB = {
    yt: null, ytState: -1,
    get t() { const m = pbMode(); return m === 'yt' ? (PB.yt.getCurrentTime() || 0) : m === 'audio' ? audio.currentTime : m === 'clock' ? clkNow() : 0; },
    set t(v) { v = Math.max(0, v); const m = pbMode(); if (m === 'yt') PB.yt.seekTo(v, true); else if (m === 'audio') audio.currentTime = v; else if (m === 'clock') { CLK.base = Math.min(v, S.song.duration || v); CLK.start = performance.now(); } },
    get paused() { const m = pbMode(); return m === 'yt' ? PB.ytState !== 1 : m === 'audio' ? audio.paused : m === 'clock' ? !CLK.on : !S.vt; },
    get dur() { const m = pbMode(); return m === 'yt' ? (PB.yt.getDuration() || 0) : m === 'audio' ? audio.duration : m === 'clock' ? (S.song.duration || 0) : 0; },
    play() {
      const m = pbMode();
      if (m === 'yt') PB.yt.playVideo(); else if (m === 'audio') audio.play();
      else if (m === 'clock') { if (CLK.base >= (S.song.duration || 0) - 0.2) CLK.base = 0; CLK.start = performance.now(); CLK.on = true; onPlayState(true); }
      else if (!S.scroll) $('#c-scroll').click();
    },
    pause() {
      const m = pbMode();
      if (m === 'yt') { if (PB.yt.pauseVideo) PB.yt.pauseVideo(); } else if (m === 'audio') audio.pause();
      else if (m === 'clock') { CLK.base = clkNow(); CLK.on = false; onPlayState(false); }
      else if (S.scroll) $('#c-scroll').click();
    },
    rate(r) { const m = pbMode(); if (m === 'yt') { if (PB.yt.setPlaybackRate) PB.yt.setPlaybackRate(r); } else if (m === 'audio') { audio.playbackRate = r; audio.preservesPitch = true; } else { CLK.base = clkNow(); CLK.start = performance.now(); CLK.rate = r; } },
  };
  const hasAudio = () => ['yt', 'audio'].includes(pbMode());          // real sound: needed to line up lyrics
  const hasPB = () => !!S.song && pbMode() !== 'scroll';               // a time axis to seek on
  function setPlayIcon(state) {
    const b = $('#p-play'); b.dataset.state = state;
    b.setAttribute('aria-label', state === 'pause' ? 'Dừng' : 'Phát');
    b.querySelector('use').setAttribute('href', state === 'pause' ? '#i-pause' : '#i-play');
  }
  function onPlayState(playing) {
    if (!S.counting) setPlayIcon(playing ? 'pause' : 'play');
    if (playing && pbMode() !== 'scroll') tick();
  }
  function updatePlayerUI() {
    const m = pbMode(), pl = $('#player');
    pl.hidden = !S.song; pl.dataset.mode = m; $('#dock').dataset.mode = m; $('#v-song').dataset.mode = m;
    $('#nowcard').hidden = !(S.song && S.song.timeline);
    $('#p-note').textContent = m === 'clock' ? 'Chạy theo mốc hợp âm, không có tiếng' : m === 'scroll' ? `Tự chạy theo ${S.song.bpm || 90} BPM` : '';
    $('#p-attach').hidden = m !== 'clock';
    if (m !== 'scroll') $('#p-dur').textContent = fmt(PB.dur || 0);
  }
  const songKey = () => { const p = TT.parseChord(S.song.key || 'C'); return p ? p : { root: 0, minor: false }; };
  const shapeKeyRoot = () => (songKey().root + S.tr - S.capo + 120) % 12;
  const flatsNow = () => TT.prefersFlats(shapeKeyRoot(), songKey().minor);
  function disp(raw) {
    if (!raw || raw === 'N') return raw === 'N' ? '–' : raw;
    if (!TT.parseChord(raw)) return raw;
    let c = TT.simplify(raw, S.level, false);
    c = TT.transpose(c, S.tr - S.capo, flatsNow());
    if (S.nota === 'num') return TT.degreeLabel(c, shapeKeyRoot());
    return c;
  }
  const shapeName = raw => { if (!raw || raw === 'N' || !TT.parseChord(raw)) return null; return TT.transpose(TT.simplify(raw, S.level, false), S.tr - S.capo, flatsNow()); };
  const soundingName = raw => { if (!raw || raw === 'N' || !TT.parseChord(raw)) return null; return TT.transpose(TT.simplify(raw, S.level, false), S.tr, false); };
  function rawChords() {
    if (S.song.timeline) return S.song.timeline.map(c => c.name).filter(n => n !== 'N');
    return TT.chordsInChordPro(S.song.text || '');
  }

  function openSong(song) {
    stopVirtual(); stopFollow(); audio.pause(); unmountSongVideo();
    if (S.sync) { clearInterval(S.sync.timer); S.sync = null; $('#sync-bar').hidden = true; document.body.classList.remove('syncing'); }
    S.song = song; S.tr = 0; S.capo = clamp(+song.capo || 0, 0, 9); S.curLine = -1; S.curCi = -1; S.loop = null; S.voice = {};
    if (song.text && !song.timeline) {
      const meta = TT.parseChordPro(song.text).meta;
      if (meta.title) song.title = meta.title; if (meta.artist) song.artist = meta.artist; if (meta.key) song.key = meta.key; if (meta.tempo) song.bpm = +meta.tempo || song.bpm; if (meta.time) song.time = meta.time;
      if (!song.key) { const ch = TT.chordsInChordPro(song.text); song.key = ch[0] || 'C'; }
    }
    $('#tab-song').hidden = false; $('#btab-song').hidden = false; S.nowKey = null;
    $('#s-title').textContent = song.title || 'Chưa đặt tên';
    $('#export-menu [data-x="attach"]').hidden = !song.timeline;
    $('#export-menu [data-x="suggest"]').hidden = song.source !== 'library';
    $('#export-menu [data-x="contribute"]').hidden = song.source === 'library';
    $('#export-menu [data-x="report"]').hidden = song.source !== 'library';
    $('#export-menu [data-x="hide"]').hidden = !(song.source === 'library' && CM.isAdmin && (CM.backend === 'cloud' || CM.db));
    const ft = $('#s-foot'); ft.hidden = song.source !== 'library';
    if (song.source === 'library') ft.innerHTML = `<span>Nguồn: ${esc(song.license || (song.community ? 'Cộng đồng đóng góp' : 'Kho TRÒN'))}</span><button class="link" id="ft-report">Báo vi phạm bản quyền</button><button class="link" data-guide="g-banquyen">Điều khoản</button>`;
    $('#c-bpm').value = song.bpm || 90;
    CLK.base = 0; CLK.on = false; CLK.rate = +$('#p-rate').value || 1; setPlayIcon('play');
    $('#p-time').textContent = '0:00'; $('#p-seek').value = 0; $('#p-seek').style.setProperty('--p', '0%');
    if (song.audioURL) { audio.src = song.audioURL; audio.playbackRate = +$('#p-rate').value; }
    placeVideo();
    if (song.yt && !inViewer) mountSongVideo(song);
    updatePlayerUI();
    S.mode = 'sheet';
    $('#sheet-tabs').hidden = !song.timeline;
    $('#s-lyrics').hidden = !song.timeline;
    $('#legend').hidden = !song.timeline; $('#open-note').hidden = !song.open;
    $('.sheet-bar').hidden = !song.timeline;
    $('#s-edit').textContent = song.timeline ? 'Đổi sang bản ChordPro' : 'Sửa bản soạn';
    $$('#sheet-tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === S.mode));
    renderSong();
    go('song');
  }

  function renderMeta() {
    const s = S.song, k = songKey(), flats = TT.prefersFlats(k.root, k.minor);
    const rel = k.minor ? TT.name((k.root + 3) % 12, '', -1, flats) : TT.name((k.root + 9) % 12, 'm', -1, flats);
    const sounding = TT.name((k.root + S.tr + 120) % 12, k.minor ? 'm' : '', -1, TT.prefersFlats((k.root + S.tr + 120) % 12, k.minor));
    const tags = [];
    const kk = kAttr(s.key);
    const keyShow = TT.name(k.root, k.minor ? 'm' : '', -1, flats);
    tags.push(`<span class="tag key ${kk.c}" style="${kk.s}">Tông <b>${esc(keyShow)}</b>${s.source === 'analysis' ? ` <span style="font-weight:500">(hoặc ${esc(rel)})</span>` : ''}</span>`);
    if (S.tr || S.capo) tags.push(`<span class="tag">Đang hát ở <b>${esc(sounding)}</b>${S.capo ? ` · capo ${S.capo}, bấm thế ${esc(TT.name(shapeKeyRoot(), k.minor ? 'm' : '', -1, flatsNow()))}` : ''}</span>`);
    tags.push(`<span class="tag"><b>${s.bpm || '–'}</b> BPM</span><span class="tag">Nhịp <b>${esc(s.time || '4/4')}</b></span>`);
    if (s.artist) tags.push(`<span class="tag">${esc(s.artist)}</span>`);
    if (s.source === 'analysis') {
      const low = s.timeline.filter(c => c.name !== 'N' && c.confidence < 0.6).length;
      tags.push(low ? `<span class="tag warn"><b>${low}</b> chỗ cần soát</span>` : '<span class="tag">Máy khá chắc toàn bài</span>');
      if (s.truth) tags.push(`<span class="score">Khớp đáp án ${Math.round(scoreAgainstTruth(s) * 100)}%</span>`);
    }
    if (s.verified) tags.push('<span class="score">✓ Đã duyệt</span>'); else if (s.draft) tags.push('<span class="tag warn">Bản nháp</span>');
    if (s.community) tags.push(`<span class="tag">Cộng đồng đóng góp${RIGHTS[s.rights] ? ' · ' + esc(RIGHTS[s.rights].tag) : ''}</span>`);
    if (s.license && !(s.community && s.license === 'Cộng đồng đóng góp')) tags.push(`<span class="tag">${esc(s.license)}</span>`);
    if (s.ytWatch && /^https:\/\/www\.youtube\.com\//.test(s.ytWatch)) tags.push(`<a class="tag" href="${esc(s.ytWatch)}" target="_blank" rel="noopener">Nguồn: YouTube ↗</a>`);
    $('#s-meta').innerHTML = tags.join('');
    $('#c-tr').textContent = (S.tr > 0 ? '+' : '') + S.tr; $('#c-capo').textContent = S.capo;
    $('#c-key-now').innerHTML = S.tr || S.capo ? `hát ở <b>${esc(sounding)}</b>${S.capo ? `, bấm thế <b>${esc(TT.name(shapeKeyRoot(), k.minor ? 'm' : '', -1, flatsNow()))}</b>` : ''}` : `tông gốc <b>${esc(TT.name(k.root, k.minor ? 'm' : '', -1, flats))}</b>`;
    const sug = TT.suggestCapo(rawChords().map(c => TT.transpose(TT.simplify(c, S.level), S.tr)));
    $('#c-capo-sug').textContent = sug !== S.capo ? `Gợi ý capo ${sug}` : '';
    $('#c-capo-sug').dataset.v = sug;
  }
  function scoreAgainstTruth(s) {
    const fam = q => (q === '' || q === '7' || q === 'maj7') ? 'M' : (q === 'm' || q === 'm7') ? 'm' : q;
    let ok = 0, tot = 0;
    for (let t = 0; t < s.duration - 0.1; t += 0.1) {
      const g = s.truth.find(c => t >= c.start && t < c.end), p = s.timeline.find(c => t >= c.start && t < c.end);
      if (!g) continue; tot++;
      const gp = g.name === 'N' ? null : TT.parseChord(g.name), pp = !p || p.name === 'N' ? null : TT.parseChord(p.name);
      if (!gp && !pp) ok++; else if (gp && pp && gp.root === pp.root && fam(gp.suffix) === fam(pp.suffix)) ok++;
    }
    return tot ? ok / tot : 0;
  }

  function renderDiagrams() {
    const seen = [];
    for (const r of rawChords()) { const n = shapeName(r); if (n && !seen.includes(n)) seen.push(n); }
    const html = seen.map(n => {
      let pic;
      if (S.inst === 'piano') { const pn = TT.pianoNotes(n); const p = TT.parseChord(n); pic = keyboardSVG([pn.bass + 12, ...pn.notes].filter((m, i, a) => a.indexOf(m) === i), { lo: 48, hi: 71, ww: 12, h: 52, root: p.root, label: false, flats: flatsNow() }); }
      else { const vs = TT.voicings(n, S.inst); const vi = (S.voice[n] || 0) % Math.max(1, vs.length); pic = vs.length ? fretDiagram(vs[vi], n) : '<small>Chưa có thế bấm</small>'; }
      const label = S.nota === 'num' ? TT.degreeLabel(n, shapeKeyRoot()) : n;
      const k = kAttr(n);
      return `<div class="dg ${k.c}" style="${k.s}" data-n="${esc(n)}" title="Chạm để nghe, chạm đúp để đổi thế bấm"><div class="dn">${esc(label)}</div>${pic}<small>${S.inst === 'piano' ? 'piano' : ((S.voice[n] || 0) % Math.max(1, TT.voicings(n, S.inst).length) + 1) + '/' + TT.voicings(n, S.inst).length}</small></div>`;
    }).join('');
    $('#diagrams').innerHTML = html || '<p class="muted small">Chưa có hợp âm.</p>';
    $('#diagrams-m').innerHTML = html;
  }
  ['#diagrams', '#diagrams-m'].forEach(id => {
    $(id).addEventListener('click', e => { const d = e.target.closest('.dg'); if (!d) return; playChordName(d.dataset.n, S.inst); });
    $(id).addEventListener('dblclick', e => { const d = e.target.closest('.dg'); if (!d) return; S.voice[d.dataset.n] = (S.voice[d.dataset.n] || 0) + 1; S.nowKey = null; renderDiagrams(); updateNowBar(PB.t || 0); });
  });

  function renderStaff() {
    const p = $('#staff-panel'); p.hidden = !S.staff; $('#c-staff').classList.toggle('on', S.staff);
    if (!S.staff) return;
    const seen = []; for (const r of rawChords()) { const n = soundingName(r); if (n && !seen.includes(n)) seen.push(n); }
    const flats = TT.prefersFlats((songKey().root + S.tr + 120) % 12, songKey().minor);
    p.innerHTML = `<p class="muted small" style="margin:0 0 6px">Các hợp âm trong bài theo cao độ thật (đã tính chuyển tông, chưa tính capo).</p>` + staffSVG(seen.map(n => { const pn = TT.pianoNotes(n); return { label: TT.transpose(n, 0, flats), notes: [pn.bass, ...pn.notes] }; }), { flats });
  }

  // ---- sheet rendering
  function chordSpan(raw, attrs, conf) {
    const low = conf != null && conf < 0.6 && raw !== 'N', k = kAttr(shapeName(raw) || raw);
    return `<span class="ch ${k.c}${low ? ' low' : ''}" style="${k.s}" ${attrs}>${esc(disp(raw))}</span>`;
  }
  function renderSheet() {
    const s = S.song, el = $('#sheet');
    let html = '';
    S.occ = [];
    if (s.timeline) {
      const lines = timelineLines(s);
      const hasLy = s.lyrics && s.lyrics.length, synced = hasLy && s.lyrics.some(l => l.t != null), syncing = !!S.sync;
      if (syncing) html += '';
      else if (!hasLy) html += `<div class="ly-empty"><div><b>Bài này chưa có lời.</b><span>File nhạc không kèm lời. Dán lời vào rồi khớp với nhạc; nếu lời có mốc thời gian dạng LRC <code>[01:02.50]</code> thì dán vào là tự khớp, không phải bấm.</span></div><button class="btn primary" data-ly="open">Dán lời bài hát</button></div>`;
      else if (!synced) html += `<div class="ly-empty"><div><b>${s._syncing ? 'TRÒN đang nghe giọng hát để đặt hợp âm lên chữ…' : 'Lời đã có, chưa khớp với nhạc.'}</b><span>${s._syncing ? 'Xong là bản soạn hiện ngay ở đây, mỗi hợp âm trên đúng chữ đang hát.' : hasAudio() ? 'Bấm Tự khớp lời: TRÒN nghe giọng hát và đặt từng hợp âm lên chữ đang hát.' : 'Bản này chưa gắn file nhạc nên chưa khớp được. Chọn lại đúng file nhạc của bài, rồi bấm Tự khớp lời.'}</span></div>${s._syncing ? '' : hasAudio() ? '<button class="btn primary" data-ly="sync">Tự khớp lời</button><button class="btn" data-ly="tap">Tự bấm theo nhạc</button>' : '<button class="btn primary" data-ly="attach">Gắn file nhạc</button>'}<button class="btn" data-ly="open">Sửa lời</button></div><div class="ly-plain">${s.lyrics.map(l => `<p>${esc(l.text)}</p>`).join('')}</div>`;
      html += lines.map((ln, li) => ln.sec ? `<div class="sec">${esc(ln.sec)}</div>` : ln.chips
        ? `<div class="ln chips" data-li="${li}" data-t0="${ln.t0}" data-t1="${ln.t1}">${ln.chips.map(ci => chordSpan(s.timeline[ci].name, `data-ci="${ci}"`, s.timeline[ci].confidence)).join('')}</div>`
        : ln.cells
        ? `<div class="ln barrow" data-li="${li}" data-t0="${ln.t0}" data-t1="${ln.t1}">${ln.cells.map(c => `<div class="bcell" data-t0="${c.t0}" data-t1="${c.t1}">${c.cis.length ? c.cis.map(ci => chordSpan(s.timeline[ci].name, `data-ci="${ci}"`, s.timeline[ci].confidence)).join('') : `<span class="cont">${c.cont ? '–' : '·'}</span>`}</div>`).join('')}</div>`
        : `<div class="ln" data-li="${li}" data-t0="${ln.t0}" data-t1="${ln.t1}">${ln.segs.map(sg => `<span class="sg">${sg.ci != null ? chordSpan(s.timeline[sg.ci].name, `data-ci="${sg.ci}"`, s.timeline[sg.ci].confidence) : '<span class="ch"></span>'}<span class="tx">${sg.ws && sg.ws.length ? wordSpans(sg) : (esc(sg.text) || ' ')}</span></span>`).join('')}${ln.live ? '<span class="live-tag">đang hát</span>' : ''}${ln.ly != null && !ln.live ? `<button class="lt" data-lt="${ln.ly}" title="Chỉnh lúc câu này bắt đầu">${fmt(ln.t0)}</button>` : ''}</div>`).join('');
      if (syncing) {
        const L = s.lyrics, i = S.sync.i;
        html += `<div class="sync-wait">${L.slice(i).map((l, k) => `<p class="${k === 0 ? 'next' : ''}">${k === 0 ? `<span class="nx-tag">Câu tiếp · ${canHover ? 'bấm phím cách' : 'chạm Bắt đầu câu này'} khi bắt đầu hát</span>` : ''}${esc(l.text)}</p>`).join('')}</div>`;
        if (!synced) html = `<p class="cm">Câu nào khớp xong sẽ hiện ngay ở đây kèm hợp âm.</p>` + html;
      } else if (synced) html = `<div class="ly-tools"><span>Lời chạy lệch so với nhạc?</span><button class="chip" data-shift="-0.5">Sớm hơn 0,5 giây</button><button class="chip" data-shift="0.5">Muộn hơn 0,5 giây</button>${hasAudio() ? '<button class="chip" data-ly="sync">Tự khớp lại</button><button class="chip" data-ly="tap">Tự bấm lại</button>' : ''}<span class="muted">Từng câu: bấm mốc giờ cuối câu.</span></div>` + html;
      if (!lines.length) html = '<p class="empty">Không nhận được hợp âm nào. Thử một bản thu rõ hơn.</p>';
    } else {
      const doc = TT.parseChordPro(s.text || '');
      let oi = 0, li = 0, inChorus = false;
      for (const b of doc.body) {
        if (b.type === 'section') { html += `<div class="sec">${esc(b.label)}</div>`; if (b.chorus) { html += '<div class="chorus">'; inChorus = true; } continue; }
        if (b.type === 'endsection') { if (inChorus) { html += '</div>'; inChorus = false; } continue; }
        if (b.type === 'comment') { html += `<p class="cm">${esc(b.text)}</p>`; continue; }
        if (b.type === 'blank') { html += '<div style="height:.6em"></div>'; continue; }
        const all = b.segs.map(sg => sg.text).join(''), rep = /\(x(\d+)\)\s*$/.exec(all);
        const bars = b.segs.every(sg => /^[\s.|/]*$/.test(sg.text.replace(/N\.C\./g, '').replace(/\(x\d+\)\s*$/, '')));
        if (bars && all.includes('|')) {
          // a chord-chart line "| [C] . [G] . | [Am] . . . |" -> one cell per bar, beats shown as dots
          const cells = []; let cur = null; const open = () => { cur = []; cells.push(cur); };
          for (const sg of b.segs) {
            if (sg.chord) { if (!cur) open(); const ok = TT.parseChord(sg.chord); cur.push(ok ? chordSpan(sg.chord, `data-oi="${oi++}" data-raw="${esc(sg.chord)}"`) : `<span class="ch">${esc(sg.chord)}</span>`); }
            const tx = sg.text.replace(/\(x\d+\)\s*$/, '');
            for (let k = 0; k < tx.length; k++) {
              const c = tx[k];
              if (c === '|') open();
              else if (c === '.') { if (!cur) open(); cur.push('<span class="bt">·</span>'); }
              else if (tx.startsWith('N.C.', k)) { if (!cur) open(); cur.push('<span class="nc">N.C.</span>'); k += 3; }
            }
          }
          while (cells.length && !cells[cells.length - 1].length) cells.pop();
          html += `<div class="ln barrow cp" data-li="${li++}">` + cells.map((c, i) => `<div class="bcell">${c.some(x => x.includes('class="ch') || x.includes('class="nc')) ? c.join('') : '<span class="cont">–</span>'}${rep && i === cells.length - 1 ? `<span class="rep">×${rep[1]}</span>` : ''}</div>`).join('') + '</div>';
          continue;
        }
        // a line of chords with no words ("[Gb] [Ebm] [Abm7] [Db] (x2)") -> one compact row of chords
        if (b.segs.some(sg => sg.chord) && b.segs.every(sg => /^\s*$/.test(sg.text.replace(/\(x\d+\)\s*$/, '')))) {
          html += `<div class="ln chips" data-li="${li++}">` + b.segs.filter(sg => sg.chord).map(sg => TT.parseChord(sg.chord) ? chordSpan(sg.chord, `data-oi="${oi++}" data-raw="${esc(sg.chord)}"`) : `<span class="ch">${esc(sg.chord)}</span>`).join('') + (rep ? `<span class="rep">×${rep[1]}</span>` : '') + '</div>';
          continue;
        }
        html += `<div class="ln${bars ? ' bars' : ''}" data-li="${li++}">` + b.segs.map(sg => {
          const ok = sg.chord && TT.parseChord(sg.chord);
          const ch = sg.chord ? (ok ? chordSpan(sg.chord, `data-oi="${oi++}" data-raw="${esc(sg.chord)}"`) : `<span class="ch">${esc(sg.chord)}</span>`) : '<span class="ch"></span>';
          return `<span class="sg">${ch}<span class="tx">${esc(sg.text) || (sg.chord ? ' ' : '')}</span></span>`;
        }).join('') + '</div>';
      }
      if (inChorus) html += '</div>';
    }
    el.innerHTML = html;
    el.style.setProperty('--fs', S.fs);
    S.lines = $$('.ln', el); S.kLine = null;
    S.occ = $$('.ch[data-ci], .ch[data-oi]', el);
    S.curLine = -1;
  }

  // Build display lines from an analysed timeline: lyric lines if synced, else 4 bars per line
  function timelineLines(s) {
    const tl = s.timeline, out = [], liveEnd = S.sync && hasAudioRef() ? PB.t : null;
    const ciAt = t => { for (let i = 0; i < tl.length; i++) if (t >= tl[i].start - 1e-3 && t < tl[i].end) return i; return tl.length - 1; };
    if (s.lyrics && s.lyrics.some(l => l.t != null)) {
      const L = s.lyrics.map((l, idx) => ({ ...l, idx })).filter(l => l.t != null);
      const syl = txt => String(txt).split(/[\s,.;:!?…"“”()\-–]+/).filter(Boolean).length || 1;
      // typical singing speed: lines that run straight into the next one
      const rates = []; for (let i = 0; i + 1 < L.length; i++) { const d = L[i + 1].t - L[i].t; if (d > 0.5) rates.push(syl(L[i].text) / d); }
      rates.sort((a, b) => a - b); const rate = rates.length ? rates[Math.floor(rates.length * 0.7)] : 2.5;
      const bar = 240 / (s.bpm || 90);
      const chipRow = (label, a, b) => {
        const cis = []; tl.forEach((c, ci) => { if (c.name !== 'N' && c.start < b - 0.1 && c.end > a + 0.1 && (!cis.length || tl[cis[cis.length - 1]].name !== c.name)) cis.push(ci); });
        if (!cis.length) return; out.push({ sec: label }); out.push({ t0: a, t1: b, chips: cis });
      };
      if (L[0].t > 2) chipRow('Dạo đầu', 0, L[0].t);
      // verse / chorus: lines sung more than once are the chorus; blank lines and headers in the pasted lyrics split sections
      const key = x => norm(x).replace(/[^a-z0-9 ]/g, '').trim(), count = {};
      L.forEach(l => { const k = key(l.text); count[k] = (count[k] || 0) + 1; });
      let rep = L.map(l => count[key(l.text)] >= 2);
      rep = rep.map((r, i) => (i > 0 && i + 1 < rep.length && rep[i - 1] === rep[i + 1] && r !== rep[i - 1]) ? rep[i - 1] : r);
      let verse = 0, prevBreak = true;
      L.forEach((l, i) => {
        const lastLive = liveEnd != null && i + 1 === L.length;
        const t0 = l.t, next = i + 1 < L.length ? L[i + 1].t : lastLive ? Math.max(t0 + 0.5, liveEnd) : s.duration;
        const sung = l.w && l.w.length ? l.w[l.w.length - 1].e + 0.3 : t0 + syl(l.text) / rate * 1.15 + 0.6;
        const interlude = !lastLive && next - sung > (i + 1 < L.length ? 1.5 : 2) * bar;
        const t1 = interlude ? Math.min(next, sung + 0.5 * bar) : (i + 1 < L.length || lastLive ? next : Math.min(s.duration, t0 + 12));
        if (prevBreak || l.sec || (i > 0 && rep[i] !== rep[i - 1])) {
          const label = l.label || (rep[i] ? 'Điệp khúc' : 'Phiên khúc' + (++verse > 1 ? ' ' + verse : ''));
          out.push({ sec: label });
        }
        prevBreak = false;
        const text = l.text, len = Math.max(1, text.length);
        const marks = [{ pos: 0, ci: ciAt(t0 + 0.02) }];
        const wt = l.w && l.w.length ? l.w : null, wpos = []; if (wt) { const re = /\S+/g; let m; while ((m = re.exec(text))) wpos.push(m.index); }
        if (wt && wpos.length === wt.length) {
          // each chord change goes on the word being sung then (or the next word, in a short breath)
          tl.forEach((c, ci) => {
            if (!(c.start > t0 + 0.15 && c.start < t1 - 0.1)) return;
            let k = wt.findIndex(x => x.e > c.start + 0.05); if (k < 0) return;
            marks.push({ pos: wpos[k], ci });
          });
        } else tl.forEach((c, ci) => { if (c.start > t0 + 0.15 && c.start < t1 - 0.1) marks.push({ pos: Math.round((c.start - t0) / (t1 - t0) * len), ci }); });
        // snap each chord to the nearest word start, never inside a word, never two on one spot
        const ws = [0]; for (let k = 1; k < len; k++) if (text[k - 1] === ' ' && text[k] !== ' ') ws.push(k);
        let lastUsed = -1;
        marks.forEach(m => {
          const free = ws.filter(w => w > lastUsed);
          if (!free.length) { m.pos = len; return; }
          let bestW = free[0]; for (const w of free) if (Math.abs(w - m.pos) < Math.abs(bestW - m.pos)) bestW = w;
          m.pos = bestW; lastUsed = bestW;
        });
        const segs = [], wOK = wt && wpos.length === wt.length;
        marks.forEach((m, k) => {
          const end = k + 1 < marks.length ? Math.max(m.pos, marks[k + 1].pos) : len, sg = { ci: tl[m.ci].name === 'N' ? null : m.ci, text: text.slice(m.pos, end) };
          // word timings for the karaoke highlight
          if (wOK) sg.ws = wpos.map((p, j) => ({ off: p - m.pos, s: wt[j].s, e: wt[j].e })).filter(x => x.off >= 0 && x.off < end - m.pos);
          segs.push(sg);
        });
        out.push({ t0, t1, segs, ly: l.idx, live: lastLive });
        if (interlude) { chipRow(i + 1 < L.length ? 'Gian tấu' : 'Kết', t1, next); prevBreak = true; }
      });
      return out;
    }
    return barLines(s, 0, s.duration);
  }
  function barLines(s, from, to) {
    const tl = s.timeline, beats = s.beats || [];
    const bars = [];
    for (let i = 0; i < beats.length; i++) if (((i - (s.barPhase || 0)) % 4 + 4) % 4 === 0) bars.push(beats[i]);
    if (!bars.length || bars[0] > 0.3) bars.unshift(0);
    bars.push(s.duration);
    const out = []; let line = null;
    for (let b = 0; b < bars.length - 1; b++) {
      const b0 = bars[b], b1 = bars[b + 1]; if (b1 <= from || b0 >= to) continue;
      if (!line || line.cells.length === 4) { line = { t0: b0, t1: b1, cells: [], bars: true }; out.push(line); }
      line.t1 = b1;
      // chords that begin in this bar (a little early counts: singers and players anticipate)
      let cis = []; tl.forEach((c, ci) => { if (c.name !== 'N' && c.start >= b0 - 0.12 && c.start < b1 - 0.12) cis.push(ci); });
      let cont = false;
      if (!cis.length) {
        const ci = tl.findIndex(c => c.start <= b0 + 0.05 && c.end > b0 + 0.05);
        if (ci >= 0 && tl[ci].name !== 'N') { if (line.cells.length === 0) cis = [ci]; else cont = true; }
      }
      line.cells.push({ t0: b0, t1: b1, cis, cont });
    }
    return out;
  }

  function renderGrid() {
    const s = S.song, g = $('#grid');
    if (!s.timeline) { g.innerHTML = ''; return; }
    const beats = s.beats || [], tl = s.timeline, bars = [];
    for (let i = 0; i < beats.length; i++) if (((i - (s.barPhase || 0)) % 4 + 4) % 4 === 0) bars.push(beats[i]);
    if (!bars.length || bars[0] > 0.3) bars.unshift(0);
    bars.push(s.duration);
    let html = '';
    for (let b = 0; b < bars.length - 1; b++) {
      const b0 = bars[b], b1 = bars[b + 1];
      const inside = []; tl.forEach((c, ci) => { if ((c.start <= b0 + 0.05 && c.end > b0 + 0.05) || (c.start > b0 + 0.05 && c.start < b1 - 0.08)) inside.push(ci); });
      html += `<div class="gbar" data-t0="${b0}" data-t1="${b1}"><span class="bn">${b + 1} · ${fmt(b0)}</span><div class="bc">${inside.map(ci => { const k = kAttr(shapeName(tl[ci].name)); return `<span data-ci="${ci}" class="${k.c}${tl[ci].confidence < 0.6 && tl[ci].name !== 'N' ? ' low' : ''}" style="${k.s}">${esc(disp(tl[ci].name))}</span>`; }).join('')}</div></div>`;
    }
    g.innerHTML = html;
  }

  function renderSong() {
    if (!S.song) return;
    renderMeta(); renderDiagrams(); renderStaff(); renderSheet(); renderGrid(); renderStrip();
    $('#sheet').hidden = S.mode !== 'sheet'; $('#grid').hidden = S.mode !== 'grid';
    $$('#c-level button').forEach(b => b.classList.toggle('on', +b.dataset.v === S.level));
    $$('#c-inst button').forEach(b => b.classList.toggle('on', b.dataset.v === S.inst));
    $$('#c-nota button').forEach(b => b.classList.toggle('on', b.dataset.v === S.nota));
    $('#c-scroll').classList.toggle('on', S.scroll);
    $$('#sheet-tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === S.mode));
    S.nowKey = null; updateNowBar(PB.t || 0);
  }
  $('#sheet-tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S.mode = b.dataset.v; renderSong(); });

  // ---- toolbar
  $('#toolbar').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.k === 'tr') { S.tr = clamp(S.tr + +b.dataset.d, -11, 11); renderSong(); }
    if (b.dataset.k === 'capo') { S.capo = clamp(S.capo + +b.dataset.d, 0, 9); renderSong(); }
    const seg = b.closest('.seg');
    if (seg && seg.id === 'c-level') { S.level = +b.dataset.v; store.set('level', S.level); renderSong(); }
    if (seg && seg.id === 'c-inst') { S.inst = b.dataset.v; store.set('inst', S.inst); renderSong(); }
    if (seg && seg.id === 'c-nota') { S.nota = b.dataset.v; renderSong(); }
  });
  $('#c-capo-sug').addEventListener('click', e => { S.capo = +e.target.dataset.v; renderSong(); toast(`Kẹp capo ngăn ${S.capo}, bấm các thế dễ hơn mà vẫn đúng tông.`); });
  $('#c-font-up').addEventListener('click', () => { S.fs = clamp(S.fs + 0.1, 0.7, 2); $('#sheet').style.setProperty('--fs', S.fs); store.set('fs', S.fs); });
  $('#c-font-down').addEventListener('click', () => { S.fs = clamp(S.fs - 0.1, 0.7, 2); $('#sheet').style.setProperty('--fs', S.fs); store.set('fs', S.fs); });
  $('#c-staff').addEventListener('click', () => { S.staff = !S.staff; renderStaff(); });
  $('#c-bpm').addEventListener('change', e => { S.song.bpm = clamp(+e.target.value || 90, 30, 240); renderMeta(); });
  $('#c-scroll').addEventListener('click', () => {
    S.scroll = !S.scroll; $('#c-scroll').classList.toggle('on', S.scroll);
    if (pbMode() === 'scroll') { if (S.scroll) startVirtual(); else stopVirtual(); onPlayState(S.scroll); }
    else toast(S.scroll ? 'Trang sẽ tự cuộn theo bài hát khi phát.' : 'Đã tắt tự cuộn.');
  });

  // ---- YouTube player synced with the chords (like Chordify). Needs a normal site such as tron.vn.
  let ytApi = null;
  function loadYT() {
    if (ytApi) return ytApi;
    ytApi = new Promise((res, rej) => {
      if (window.YT && window.YT.Player) return res(window.YT);
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { if (prev) prev(); res(window.YT); };
      const sc = document.createElement('script'); sc.src = 'https://www.youtube.com/iframe_api'; sc.onerror = () => rej(new Error('yt-load'));
      document.head.appendChild(sc); setTimeout(() => rej(new Error('yt-timeout')), 9000);
    }).catch(e => { ytApi = null; throw e; });
    return ytApi;
  }
  async function ytMount(host, id, onState) {
    const YT = await loadYT(); host.innerHTML = ''; const el = document.createElement('div'); host.appendChild(el);
    return new Promise(res => { const p = new YT.Player(el, { videoId: id, width: '100%', height: '100%', playerVars: { rel: 0, playsinline: 1, modestbranding: 1 }, events: { onReady: () => res(p), onStateChange: e => onState && onState(e.data, p) } }); });
  }
  async function mountSongVideo(song) {
    const box = $('#s-video'); box.hidden = false; $('#v-song').classList.add('has-video'); $('#s-video-inner').innerHTML = '<p class="muted small" style="padding:12px">Đang tải trình phát YouTube…</p>';
    try {
      const p = await ytMount($('#s-video-inner'), song.yt.id, st => { PB.ytState = st; onPlayState(st === 1); });
      if (S.song !== song) { p.destroy(); return; }
      PB.yt = p; audio.pause(); updatePlayerUI(); renderSong();
    } catch (e) {
      $('#s-video-inner').innerHTML = `<p class="small" style="padding:12px;color:#fff">Không tải được trình phát YouTube. <a href="https://www.youtube.com/watch?v=${esc(song.yt.id)}" target="_blank" rel="noopener" style="color:#fff">Mở trên YouTube ↗</a></p>`;
      updatePlayerUI();
    }
  }
  function unmountSongVideo() { if (PB.yt) { try { PB.yt.destroy(); } catch (e) { } } PB.yt = null; PB.ytState = -1; const b = $('#s-video'); if (b) { b.hidden = true; $('#s-video-inner').innerHTML = ''; } $('#v-song').classList.remove('has-video'); }
  $('#s-video-size').addEventListener('click', () => { const b = $('#s-video'); b.classList.toggle('big'); $('#s-video-size').textContent = b.classList.contains('big') ? 'Thu nhỏ' : 'Phóng to'; });
  function saveYtCache() { if (S.song && S.song.yt) { const s = { ...S.song }; delete s.audioURL; delete s.truth; delete s._buf; delete s._syncing; store.set('yt:' + s.yt.id, s); } }

  // ---- settings drawer (tablets and phones) and where the video sits
  const wideMQ = window.matchMedia ? matchMedia('(min-width:1100px)') : { matches: true, addEventListener() { } };
  function openPanel() { $('#panel').classList.add('open'); $('#scrim').hidden = false; }
  function closePanel() { $('#panel').classList.remove('open'); $('#scrim').hidden = true; }
  $('#panel-open').addEventListener('click', () => { if ($('#panel').classList.contains('open')) closePanel(); else openPanel(); });
  $('#panel-close').addEventListener('click', closePanel);
  $('#scrim').addEventListener('click', closePanel);
  function placeVideo() {
    const v = $('#s-video'), want = wideMQ.matches ? $('#panel') : $('.song-main');
    if (v.parentElement === want) return false;
    if (wideMQ.matches) want.insertBefore(v, $('#nowcard')); else want.prepend(v);
    return true;
  }
  const onWide = () => {
    if (wideMQ.matches) closePanel();
    if (S.song && S.song.yt && PB.yt) { const t = PB.t; unmountSongVideo(); placeVideo(); mountSongVideo(S.song).then(() => { if (PB.yt) PB.yt.seekTo(t, true); }); }
    else placeVideo();
  };
  if (wideMQ.addEventListener) wideMQ.addEventListener('change', onWide);
  // the side panel never reaches under the dock, stuck or not
  let fitQ = 0;
  function fitPanel() {
    fitQ = 0; const pn = $('#panel'); if (!wideMQ.matches || curView !== 'song') { pn.style.maxHeight = ''; return; }
    const top = Math.max(pn.getBoundingClientRect().top, $('.top').offsetHeight + 14), dock = $('#dock').hidden ? 0 : $('#dock').offsetHeight;
    pn.style.maxHeight = Math.max(240, window.innerHeight - top - dock - 14) + 'px';
  }
  const queueFit = () => { if (!fitQ) fitQ = requestAnimationFrame(fitPanel); };
  window.addEventListener('scroll', queueFit, { passive: true }); window.addEventListener('resize', queueFit);
  // the dock's real height, so the page and toasts never hide behind it
  if (window.ResizeObserver) new ResizeObserver(() => { const d = $('#dock'); document.body.style.setProperty('--dock-h', d.hidden ? '0px' : d.offsetHeight + 'px'); queueFit(); }).observe($('#dock'));
  $('#s-back').addEventListener('click', () => { PB.pause(); go(S.from && S.from !== 'song' ? S.from : 'compose'); });

  // ---- audio playback
  $('#p-play').addEventListener('click', () => {
    if (S.counting) return;
    if (PB.paused && S.countIn && pbMode() !== 'scroll') return countIn();
    if (PB.paused) PB.play(); else PB.pause();
  });
  function countIn() {
    const beat = 60 / (S.song.bpm || 90), c = ac(), t0 = c.currentTime + 0.08; S.counting = true;
    setPlayIcon('count');
    for (let k = 0; k < 3; k++) { clickAt(t0 + k * beat, k === 0 ? 0 : 1); setTimeout(() => { $('#p-cnt').textContent = String(3 - k); }, k * beat * 1000 + 80); }
    setTimeout(() => { S.counting = false; setPlayIcon('pause'); PB.play(); }, 3 * beat * 1000 + 80);
  }
  $('#p-restart').addEventListener('click', () => { PB.t = 0; $('#p-time').textContent = fmt(0); $('#p-seek').value = 0; $('#p-seek').style.setProperty('--p', '0%'); updateNowBar(0); if (S.loop) $('#p-loop').click(); highlightAt(0, true); updateStrip(0, true); if (S.vt) { S.vt.li = 0; S.vt.start = performance.now(); } else if (pbMode() === 'scroll') window.scrollTo({ top: 0, behavior: 'smooth' }); });
  $('#p-count').addEventListener('click', () => { S.countIn = !S.countIn; $('#p-count').classList.toggle('on', S.countIn); store.set('countIn', S.countIn); });
  $('#p-vol').addEventListener('input', e => { const v = +e.target.value; audio.volume = v / 100; if (PB.yt && PB.yt.setVolume) PB.yt.setVolume(v); });
  // the beat strip (like Chordify): one box per beat, thick line on each bar, chord name where it changes
  function renderStrip() {
    const s = S.song, box = $('#strip');
    if (!s || !s.timeline || !(s.beats || []).length) { box.hidden = true; S.strip = []; return; }
    const tl = s.timeline, b = s.beats, cells = [], wv = s.wave, wr = s.waveRate || WR; let html = '', ai = 0;
    for (let i = 0; i < b.length; i++) {
      const t0 = b[i], t1 = i + 1 < b.length ? b[i + 1] : s.duration, mid = (t0 + t1) / 2;
      while (ai < tl.length - 1 && tl[ai].end <= mid) ai++;
      const act = tl[ai] && mid >= tl[ai].start - 0.01 ? tl[ai] : null;
      const c = tl.find(x => x.name !== 'N' && x.start >= t0 - 0.12 && x.start < t1 - 0.12) || (i === 0 ? tl.find(x => x.name !== 'N' && x.start <= t0 + 0.05 && x.end > t0) : null);
      const bs = ((i - (s.barPhase || 0)) % 4 + 4) % 4 === 0;
      let a = 0.45;
      if (wv && wv.length) { const k0 = Math.floor(t0 * wr), k1 = Math.max(k0 + 1, Math.ceil(t1 * wr)); let sum = 0, n = 0; for (let k = k0; k < k1 && k < wv.length; k++) { sum += wv[k]; n++; } a = n ? Math.max(0.06, sum / n / 99) : 0.06; }
      const k = kAttr(act && act.name !== 'N' ? shapeName(act.name) : null);
      html += `<div class="sc ${k.c}${bs ? ' bs' : ''}${c && c.confidence < 0.6 ? ' low' : ''}" style="${k.s};--a:${a.toFixed(2)}" data-st="${t0}"><i></i>${c ? `<span>${esc(disp(c.name))}</span>` : ''}</div>`;
      cells.push(t0);
    }
    $('#strip-in').innerHTML = html + '<div class="played" id="played"></div>'; box.hidden = false; S.strip = cells; S.stripCur = -1;
  }
  function updateStrip(t, force) {
    const c = S.strip || []; if (!c.length) return;
    let lo = 0, hi = c.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (c[m] <= t + 0.02) lo = m; else hi = m - 1; }
    const els = $('#strip-in').children, el = els[lo]; if (!el) return;
    const t1 = lo + 1 < c.length ? c[lo + 1] : (S.song.duration || c[lo] + 0.5), f = clamp((t - c[lo]) / Math.max(0.05, t1 - c[lo]), 0, 1);
    $('#played').style.width = (t < c[0] ? 0 : el.offsetLeft + f * el.offsetWidth) + 'px';
    if (lo === S.stripCur && !force) return;
    if (S.stripCur >= 0 && els[S.stripCur]) els[S.stripCur].classList.remove('cur');
    S.stripCur = lo; el.classList.add('cur');
    const box = $('#strip'); if (!S.stripHold) box.scrollLeft = Math.max(0, el.offsetLeft - box.clientWidth * 0.3);
  }
  $('#strip').addEventListener('click', e => { const c = e.target.closest('[data-st]'); if (!c) return; const t = +c.dataset.st; PB.t = t + 0.01; $('#p-time').textContent = fmt(t); if (PB.dur) { const v = Math.round(t / PB.dur * 1000); $('#p-seek').value = v; $('#p-seek').style.setProperty('--p', v / 10 + '%'); } highlightAt(t + 0.01, true); updateStrip(t + 0.01, true); updateNowBar(t + 0.01); });
  $('#strip').addEventListener('wheel', () => { S.stripHold = true; clearTimeout(S.stripHoldT); S.stripHoldT = setTimeout(() => { S.stripHold = false; }, 2500); }, { passive: true });
  $('#strip').addEventListener('pointerdown', () => { S.stripHold = true; clearTimeout(S.stripHoldT); S.stripHoldT = setTimeout(() => { S.stripHold = false; }, 2500); });
  $('#p-attach').addEventListener('click', () => $('#attach-file').click());
  audio.addEventListener('play', () => { if (!PB.yt) onPlayState(true); });
  audio.addEventListener('pause', () => { if (!PB.yt) onPlayState(false); });
  audio.addEventListener('loadedmetadata', () => { if (!PB.yt) $('#p-dur').textContent = fmt(audio.duration); });
  $('#p-seek').addEventListener('input', e => { const t = e.target.value / 1000 * (PB.dur || 0); e.target.style.setProperty('--p', e.target.value / 10 + '%'); $('#p-time').textContent = fmt(t); if (PB.dur) PB.t = t; highlightAt(t, true); updateStrip(t, true); updateNowBar(t); });
  $('#p-rate').addEventListener('change', e => PB.rate(+e.target.value));
  $('#p-loop').addEventListener('click', () => {
    const b = $('#p-loop');
    if (!S.loop) { S.loop = { a: PB.t }; b.textContent = 'A ' + fmt(S.loop.a) + ' → B?'; b.classList.add('on'); }
    else if (S.loop.b == null) { S.loop.b = Math.max(S.loop.a + 0.5, PB.t); b.textContent = 'Lặp ' + fmt(S.loop.a) + '–' + fmt(S.loop.b); b.classList.add('live'); }
    else { S.loop = null; b.textContent = 'Lặp A-B'; b.classList.remove('on', 'live'); }
  });
  function tick() {
    if (PB.paused) return;
    const t = PB.t;
    if (pbMode() === 'clock' && t >= PB.dur) { PB.pause(); PB.t = PB.dur; }
    if (S.loop && S.loop.b != null && t >= S.loop.b) PB.t = S.loop.a;
    $('#p-time').textContent = fmt(t);
    if (PB.dur) { const v = Math.round(t / PB.dur * 1000); $('#p-seek').value = v; $('#p-seek').style.setProperty('--p', v / 10 + '%'); $('#p-dur').textContent = fmt(PB.dur); }
    highlightAt(t); updateNowBar(t); updateStrip(t);
    if (S.sync) $('#sync-time').textContent = fmt(t);
    requestAnimationFrame(tick);
  }
  function setK(el, name, base) { const k = kAttr(name); el.className = (base ? base + ' ' : '') + k.c; el.style.cssText = k.s; }
  function nowShape(n, small) {
    if (!n) return '';
    if (S.inst === 'piano') { const pn = TT.pianoNotes(n), p = TT.parseChord(n); return keyboardSVG([...new Set([pn.bass + 12, ...pn.notes])], { lo: 48, hi: 71, ww: small ? 8 : 11, h: small ? 40 : 54, root: p.root, label: false, flats: flatsNow() }); }
    const vs = TT.voicings(n, S.inst); return vs.length ? fretDiagram(vs[(S.voice[n] || 0) % vs.length], n, { w: small ? 84 : 120 }) : '';
  }
  function updateNowBar(t) {
    const s = S.song; if (!s || !s.timeline || !s.timeline.length) return;
    const tl = s.timeline; let i = tl.findIndex(c => t >= c.start && t < c.end); if (i < 0) i = t < tl[0].start ? 0 : tl.length - 1;
    let cur = i; while (cur > 0 && tl[cur].name === 'N') cur--;
    let nx = i + 1; while (nx < tl.length && (tl[nx].name === 'N' || tl[nx].name === tl[cur].name)) nx++;
    const curRaw = tl[cur].name === 'N' ? null : tl[cur].name, nxRaw = nx < tl.length ? tl[nx].name : null;
    const curTxt = curRaw ? disp(curRaw) : '–', nxTxt = nxRaw ? disp(nxRaw) : 'Hết';
    let dots = '';
    if (nxRaw) { const beat = 60 / (s.bpm || 90), left = Math.max(0, Math.ceil((tl[nx].start - t) / beat - 0.05)); dots = left <= 8 ? Array.from({ length: Math.min(4, left) }, () => '<i></i>').join('') + (left > 4 ? `<em>+${left - 4}</em>` : '') : `<em>${left} phách</em>`; }
    const key = curTxt + '|' + nxTxt + '|' + S.inst + '|' + S.tr + '|' + S.capo + '|' + S.level;
    if (key !== S.nowKey) {
      S.nowKey = key;
      const cn = curRaw && shapeName(curRaw), nn = nxRaw && shapeName(nxRaw);
      $('#nb-cur').textContent = curTxt; $('#nb-next').textContent = nxTxt;
      setK($('.now-cur'), cn, 'now-cur'); setK($('.now-next'), nn, 'now-next');
      $('#np-dg-cur').innerHTML = nowShape(cn, false); $('#np-dg-next').innerHTML = nowShape(nn, true);
      $('#dk-cur').textContent = curTxt; $('#dk-next').textContent = nxTxt;
      setK($('#dk-cur'), cn); setK($('#dk-next'), nn, 'nx');
    }
    if ($('#nb-beats').innerHTML !== dots) { $('#nb-beats').innerHTML = dots; $('#dk-beats').innerHTML = dots; }
    const L = (s.lyrics || []).filter(l => l.t != null); const nl = L.find(l => l.t > t + 0.05);
    const line = nl ? 'Câu tới: ' + nl.text : '';
    if ($('#nb-line').textContent !== line) $('#nb-line').textContent = line;
  }
  // text of a timed segment, one span per sung word (karaoke)
  function wordSpans(sg) {
    const t = sg.text, ws = sg.ws; let h = ws[0].off > 0 ? esc(t.slice(0, ws[0].off)) : '';
    ws.forEach((w, j) => { const end = j + 1 < ws.length ? ws[j + 1].off : t.length; h += `<span class="w" data-s="${w.s.toFixed(2)}" data-e="${w.e.toFixed(2)}">${esc(t.slice(w.off, end))}</span>`; });
    return h;
  }
  function karaoke(t, li) {
    if (S.kLine != null && S.kLine !== li && S.lines[S.kLine]) $$('.w', S.lines[S.kLine]).forEach(w => { w.classList.remove('sung', 'sing'); w.style.removeProperty('--p'); });
    S.kLine = li; const el = S.lines[li]; if (!el) return;
    $$('.w', el).forEach(w => {
      const a = +w.dataset.s, b = +w.dataset.e;
      if (t >= b) { if (!w.classList.contains('sung')) { w.classList.add('sung'); w.classList.remove('sing'); w.style.removeProperty('--p'); } }
      else if (t >= a) { w.classList.add('sing'); w.classList.remove('sung'); w.style.setProperty('--p', Math.round((t - a) / Math.max(0.05, b - a) * 100) + '%'); }
      else if (w.classList.contains('sung') || w.classList.contains('sing')) { w.classList.remove('sung', 'sing'); w.style.removeProperty('--p'); }
    });
  }
  function highlightAt(t, force) {
    const s = S.song; if (!s || !s.timeline) return;
    let ci = -1; for (let i = 0; i < s.timeline.length; i++) if (t >= s.timeline[i].start && t < s.timeline[i].end) { ci = i; break; }
    if (ci !== S.curCi || force) {
      $$('.ch.now, .bc span.now').forEach(x => x.classList.remove('now'));
      if (ci >= 0) $$(`[data-ci="${ci}"]`).forEach(x => x.classList.add('now'));
      S.curCi = ci;
      const tl = s.timeline[ci]; if (tl) { const n = shapeName(tl.name); $$('.dg').forEach(d => d.classList.toggle('cur', d.dataset.n === n)); }
    }
    // current line / bar by time
    let li = -1; S.lines.forEach((l, i) => { if (t >= +l.dataset.t0 && t < +l.dataset.t1) li = i; });
    if (li !== S.curLine) {
      S.lines.forEach((l, i) => l.classList.toggle('cur', i === li)); S.curLine = li;
      if (S.scroll && li >= 0 && S.mode === 'sheet') scrollToEl(S.lines[li]);
    }
    if (S.mode === 'sheet') karaoke(t, li);
    if (S.mode === 'sheet') $$('#sheet .bcell').forEach(c => c.classList.toggle('cur', t >= +c.dataset.t0 && t < +c.dataset.t1));
    if (S.mode === 'grid') {
      const bars = $$('#grid .gbar'); let cur = null;
      bars.forEach(b => { const on = t >= +b.dataset.t0 && t < +b.dataset.t1; b.classList.toggle('cur', on); if (on) cur = b; });
      if (S.scroll && cur && cur !== S.lastBar) { S.lastBar = cur; scrollToEl(cur); }
    }
  }
  function scrollToEl(el) {
    const top = $('.top').offsetHeight, dock = $('#dock').hidden ? 0 : $('#dock').offsetHeight;
    const y = el.getBoundingClientRect().top + window.scrollY - top - (window.innerHeight - top - dock) * 0.32;
    window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
  }

  // ---- virtual scroll for songs without audio
  function lineBeats(lineEl) { const n = $$('.ch[data-oi]', lineEl).length; const bpb = parseInt((S.song.time || '4/4').split('/')[0]) || 4; return Math.max(1, n) * (bpb === 6 ? 6 : bpb); }
  function startVirtual() {
    stopVirtual(); if (!S.lines.length) return;
    S.vt = { li: Math.max(0, S.curLine), start: performance.now(), raf: 0 };
    const step = () => {
      if (!S.vt) return;
      const ln = S.lines[S.vt.li]; if (!ln) { stopVirtual(); S.scroll = false; $('#c-scroll').classList.remove('on'); return; }
      const dur = lineBeats(ln) * 60 / (S.song.bpm || 90) * 1000;
      const el = (performance.now() - S.vt.start) / dur;
      if (S.curLine !== S.vt.li) { S.lines.forEach((l, i) => l.classList.toggle('cur', i === S.vt.li)); S.curLine = S.vt.li; scrollToEl(ln); }
      const chs = $$('.ch[data-oi]', ln); const k = Math.min(chs.length - 1, Math.floor(el * chs.length));
      $$('.ch.now').forEach(x => { if (x !== chs[k]) x.classList.remove('now'); }); if (chs[k]) chs[k].classList.add('now');
      if (el >= 1) { S.vt.li++; S.vt.start = performance.now(); }
      S.vt.raf = requestAnimationFrame(step);
    };
    step();
  }
  function stopVirtual() { if (S.vt) cancelAnimationFrame(S.vt.raf); S.vt = null; }
  $('#sheet').addEventListener('dblclick', e => { const ln = e.target.closest('.ln'); if (ln && S.vt) { S.vt.li = +ln.dataset.li; S.vt.start = performance.now(); } });

  // ---- follow my playing (microphone)
  $('#c-follow').addEventListener('click', async () => {
    if (S.follow) { stopFollow(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const c = ac(), src = c.createMediaStreamSource(stream), an = c.createAnalyser(); an.fftSize = 8192; an.smoothingTimeConstant = 0.5; src.connect(an);
      PB.pause(); stopVirtual();
      // sequence of chord occurrences, collapsing repeats
      const seq = []; S.occ.forEach(el => { const raw = el.dataset.raw || (S.song.timeline ? S.song.timeline[+el.dataset.ci].name : null); const n = soundingName(raw); if (!n) return; if (seq.length && seq[seq.length - 1].n === n) seq[seq.length - 1].els.push(el); else seq.push({ n, els: [el] }); });
      if (!seq.length) { stream.getTracks().forEach(t => t.stop()); return toast('Bài này chưa có hợp âm để theo.'); }
      S.follow = { stream, an, seq, i: 0, streak: 0, buf: new Float32Array(an.frequencyBinCount), timer: 0 };
      $('#c-follow').classList.add('live'); $('#c-follow-st').textContent = 'Đang nghe… đàn hợp âm đầu tiên';
      markFollow();
      S.follow.timer = setInterval(followTick, 110);
    } catch (e) { toast('Không mở được micro. Hãy cho phép quyền micro, hoặc mở TRÒN trong tab riêng.', 4500); }
  });
  function markFollow() {
    const F = S.follow; $$('.ch.now').forEach(x => x.classList.remove('now'));
    const cur = F.seq[F.i]; if (!cur) return;
    cur.els[0].classList.add('now');
    const ln = cur.els[0].closest('.ln'); S.lines.forEach(l => l.classList.toggle('cur', l === ln)); if (ln) scrollToEl(ln);
    $('#c-follow-st').textContent = `Đang chờ: ${disp(TT.transpose(cur.n, -S.tr))} → tiếp theo ${F.seq[F.i + 1] ? disp(TT.transpose(F.seq[F.i + 1].n, -S.tr)) : 'hết bài'}`;
  }
  function followTick() {
    const F = S.follow; if (!F) return;
    F.an.getFloatFrequencyData(F.buf);
    let peak = -200; for (let i = 20; i < 600; i++) if (F.buf[i] > peak) peak = F.buf[i];
    if (peak < -62) { F.streak = 0; return; }
    const ch = EN.liveChroma(F.buf, ac().sampleRate, F.an.fftSize);
    const cands = [F.seq[F.i], F.seq[F.i + 1], F.seq[F.i + 2]].filter(Boolean).map(x => x.n);
    const sc = EN.matchChord(ch, cands, TT.parseChord);
    const best = sc.indexOf(Math.max(...sc));
    if (best > 0 && sc[best] > 0.6 && sc[best] > sc[0] + 0.04) { F.streak++; if (F.streak >= 3) { F.i += best; F.streak = 0; markFollow(); } }
    else F.streak = 0;
  }
  function stopFollow() { const F = S.follow; if (!F) return; clearInterval(F.timer); F.stream.getTracks().forEach(t => t.stop()); S.follow = null; $('#c-follow').classList.remove('live'); $('#c-follow-st').textContent = ''; }

  // ---- hover card: chord shape and how to fix it (mouse and trackpad only; touch uses the tap popover)
  const canHover = !!(window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches);
  let tipFor = null;
  function hideTip() { tipFor = null; $('#tip').hidden = true; }
  function showTip(el) {
    const tl = S.song && S.song.timeline, c = el.dataset.ci != null && tl ? tl[+el.dataset.ci] : null;
    const raw = c ? c.name : el.dataset.raw; if (!raw || raw === 'N') return hideTip();
    const n = shapeName(raw), p = n && TT.parseChord(n); if (!p) return hideTip();
    let pic = '';
    if (S.inst === 'piano') { const pn = TT.pianoNotes(n); pic = keyboardSVG([...new Set([pn.bass + 12, ...pn.notes])], { lo: 48, hi: 71, ww: 13, h: 56, root: p.root, label: false, flats: flatsNow() }); }
    else { const vs = TT.voicings(n, S.inst); if (vs.length) pic = fretDiagram(vs[(S.voice[n] || 0) % vs.length], n, { w: 120 }); }
    const notes = TT.chordNotes(n).map(pc => (flatsNow() ? TT.FLAT : TT.SHARP)[pc]).join(' ');
    const low = c && c.confidence < 0.6;
    const hint = low ? `<span class="tip-warn">Máy chưa chắc (${Math.round(c.confidence * 100)}%). Bấm để nghe thử và chọn hợp âm khác.</span>`
      : c ? 'Bấm để nghe đoạn này, sửa hoặc đổi cả bài.' : 'Bấm để nghe thử hoặc đổi hợp âm.';
    const tip = $('#tip'), kk = kAttr(n); tip.className = 'tip ' + kk.c; tip.style.cssText = kk.s;
    tip.innerHTML = `<div class="tip-h"><b>${esc(n)}</b><small>${esc((flatsNow() ? TT.SOLFEGE_FLAT : TT.SOLFEGE)[p.root] + ' ' + p.type.vi)}</small></div>${pic}<div class="tip-f">${esc(notes)} · ${esc(p.type.f)}${S.capo ? ` · capo ${S.capo}` : ''}</div><div class="tip-hint">${hint}</div>`;
    tip.hidden = false;
    const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    let x = r.left + r.width / 2 - w / 2, y = r.top - h - 10;
    const minY = $('.top').getBoundingClientRect().bottom + 6, maxY = window.innerHeight - ($('#dock').hidden ? 0 : $('#dock').offsetHeight) - h - 8;
    if (y < minY) y = r.bottom + 10;
    tip.style.left = clamp(x, 8, window.innerWidth - w - 8) + 'px'; tip.style.top = Math.max(minY, Math.min(y, maxY)) + 'px';
    tipFor = el;
  }
  if (canHover) {
    document.addEventListener('mouseover', e => {
      const el = e.target.closest('#sheet .ch[data-ci], #sheet .ch[data-oi], #grid [data-ci]');
      if (!el) { if (tipFor) hideTip(); return; }
      if (el !== tipFor && $('#pop').hidden) showTip(el);
    });
    window.addEventListener('scroll', () => { if (tipFor) hideTip(); }, { passive: true });
    document.addEventListener('mousedown', () => { if (tipFor) hideTip(); });
  }

  // ---- chord edit popover
  function hidePop() { $('#pop').hidden = true; }
  document.addEventListener('click', e => { if (!e.target.closest('#pop') && !e.target.closest('[data-ci]') && !e.target.closest('[data-oi]') && !e.target.closest('[data-lt]')) hidePop(); });
  function showPop(target, html) {
    const pop = $('#pop'), host = $('#v-song'); pop.innerHTML = html; pop.hidden = false;
    const r = target.getBoundingClientRect(), h = host.getBoundingClientRect(), ph = pop.offsetHeight;
    const dockTop = window.innerHeight - ($('#dock').hidden ? 0 : $('#dock').offsetHeight) - 8;
    let x = r.left - h.left, y = r.bottom - h.top + 8; if (x + 308 > h.width) x = h.width - 308;
    if (r.bottom + 8 + ph > dockTop && r.top - ph - 8 > $('.top').offsetHeight) y = r.top - h.top - ph - 8;
    pop.style.left = Math.max(0, x) + 'px'; pop.style.top = y + 'px';
  }
  function popBody(raw, extra) {
    const n = shapeName(raw) || raw, vs = S.inst === 'piano' ? [] : TT.voicings(n, S.inst);
    const p = TT.parseChord(n), k = kAttr(n);
    const pic = S.inst === 'piano' && p ? (() => { const pn = TT.pianoNotes(n); return keyboardSVG([...new Set([pn.bass + 12, ...pn.notes])], { lo: 48, hi: 71, ww: 11, h: 50, root: p.root, label: false, flats: flatsNow() }); })() : vs[0] ? fretDiagram(vs[(S.voice[n] || 0) % vs.length], n) : '';
    return `<div class="${k.c}" style="${k.s};--chord:var(--kc)"><h4>${esc(disp(raw))}</h4><div class="muted small">${p ? esc((p.flat ? TT.SOLFEGE_FLAT : TT.SOLFEGE)[p.root] + ' ' + p.type.vi + ' · ' + p.type.f) : ''}</div>
      <div style="display:flex;gap:12px;align-items:center;margin-top:8px">${pic}<button class="btn" data-pop="play">Nghe thử</button></div></div>${extra || ''}`;
  }
  $('#v-song').addEventListener('click', e => {
    const sh = e.target.closest('[data-shift]');
    if (sh) { const d = +sh.dataset.shift; S.song.lyrics.forEach(l => { if (l.t != null) l.t = Math.max(0, l.t + d); if (l.w) l.w = l.w.map(x => ({ s: Math.max(0, x.s + d), e: Math.max(0, x.e + d) })); }); renderSong(); saveYtCache(); toast(d < 0 ? 'Đã cho cả lời sớm hơn 0,5 giây.' : 'Đã cho cả lời muộn hơn 0,5 giây.'); return; }
    const lt = e.target.closest('[data-lt]');
    if (lt) {
      const i = +lt.dataset.lt, l = S.song.lyrics[i];
      showPop(lt, `<h4 style="font-size:1rem;color:var(--ink)">“${esc(l.text)}”</h4><div class="muted small">Bắt đầu lúc ${fmt(l.t)}</div>
        <div class="row wrap" style="margin-top:10px"><button class="btn" data-lp="play">▶ Nghe từ câu này</button>${hasPB() ? `<button class="btn primary" data-lp="now">Đặt = lúc đang phát (${fmt(PB.t)})</button>` : ''}</div>
        <div class="row wrap"><button class="chip" data-lp="-0.5">Sớm 0,5 giây</button><button class="chip" data-lp="0.5">Muộn 0,5 giây</button></div>`);
      $('#pop').dataset.lt = i; delete $('#pop').dataset.ci; delete $('#pop').dataset.oi; e.stopPropagation(); return;
    }
    const ly = e.target.closest('[data-ly]');
    if (ly) { if (ly.dataset.ly === 'open') $('#s-lyrics').click(); else if (ly.dataset.ly === 'attach') $('#attach-file').click(); else if (ly.dataset.ly === 'tap') startSync(); else autoSync(S.song); return; }
    const ci = e.target.closest('[data-ci]'), oi = e.target.closest('[data-oi]');
    if (ci) {
      const i = +ci.dataset.ci, c = S.song.timeline[i];
      if (hasPB() && !S.sync) { PB.t = c.start + 0.01; highlightAt(c.start + 0.01, true); updateStrip(c.start + 0.01, true); }
      const alts = (c.alternatives || []).filter(a => a !== c.name);
      showPop(ci, popBody(c.name, `
        <div class="small" style="margin-top:10px">Máy chắc <b>${Math.round(c.confidence * 100)}%</b> · ${fmt(c.start)}–${fmt(c.end)}</div>
        <div class="conf${c.confidence < 0.6 ? ' low' : ''}"><i style="width:${Math.round(c.confidence * 100)}%"></i></div>
        ${alts.length ? `<div class="small muted" style="margin-top:6px">Có thể là:</div><div class="alts">${alts.map(a => { const k = kAttr(shapeName(a)); return `<button class="${k.c}" style="${k.s}" data-alt="${esc(a)}">${esc(disp(a))}</button>`; }).join('')}</div>` : ''}
        <div class="row"><input class="input" id="pop-in" placeholder="Gõ hợp âm, vd Am7" value=""><button class="btn primary" data-pop="set">Đổi</button></div>
        <label class="chk" style="margin-top:8px"><input type="checkbox" id="pop-all"> Đổi mọi chỗ ${esc(disp(c.name))} trong bài</label>
        <div class="row" style="margin-top:8px"><button class="link" data-pop="merge">Gộp vào hợp âm trước</button>${hasPB() ? '<button class="link" data-pop="playhere">Nghe đoạn này</button>' : ''}</div>`));
      $('#pop').dataset.ci = i; delete $('#pop').dataset.oi;
      e.stopPropagation(); return;
    }
    if (oi) {
      const raw = oi.dataset.raw;
      showPop(oi, popBody(raw, `<div class="row"><input class="input" id="pop-in" placeholder="Đổi hợp âm này thành…"><button class="btn primary" data-pop="set">Đổi</button></div>`));
      $('#pop').dataset.oi = oi.dataset.oi; delete $('#pop').dataset.ci;
      if (S.vt) { S.vt.li = +oi.closest('.ln').dataset.li; S.vt.start = performance.now(); }
      e.stopPropagation();
    }
  });
  // user input is in displayed (shape) form -> convert back to stored form
  const toRaw = input => { const p = TT.parseChord(input.trim()); if (!p) return null; return TT.transpose(input.trim(), -(S.tr - S.capo), TT.prefersFlats(songKey().root, songKey().minor)); };
  $('#pop').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const pop = $('#pop');
    if (b.dataset.lp) {
      const i = +pop.dataset.lt, L = S.song.lyrics, l = L[i];
      if (b.dataset.lp === 'play') { PB.t = Math.max(0, l.t - 1); PB.play(); return; }
      let t = b.dataset.lp === 'now' ? PB.t : l.t + +b.dataset.lp;
      let lo = 0, hi = Infinity; for (let k = i - 1; k >= 0; k--) if (L[k].t != null) { lo = L[k].t + 0.2; break; } for (let k = i + 1; k < L.length; k++) if (L[k].t != null) { hi = L[k].t - 0.2; break; }
      const nt = clamp(t, lo, hi), dd = nt - l.t; l.t = nt; if (l.w) l.w = l.w.map(x => ({ s: x.s + dd, e: x.e + dd }));
      hidePop(); renderSong(); saveYtCache(); toast(`Câu này giờ bắt đầu lúc ${fmt(l.t)}.`); return;
    }
    if (b.dataset.pop === 'play') { const ci = pop.dataset.ci, raw = ci != null ? S.song.timeline[+ci].name : $(`[data-oi="${pop.dataset.oi}"]`).dataset.raw; playChordName(soundingName(raw) || raw, S.inst); return; }
    if (b.dataset.pop === 'playhere') { PB.play(); return; }
    let newRaw = null;
    if (b.dataset.alt) newRaw = b.dataset.alt;
    if (b.dataset.pop === 'set') { newRaw = toRaw($('#pop-in').value); if (!newRaw) return toast('TRÒN chưa hiểu tên hợp âm này. Ví dụ đúng: C, Am, G7, F#m, Bb/D'); }
    if (pop.dataset.ci != null && pop.dataset.ci !== '') {
      const i = +pop.dataset.ci, tl = S.song.timeline;
      if (b.dataset.pop === 'merge') { if (i > 0) { tl[i - 1].end = tl[i].end; tl.splice(i, 1); } hidePop(); renderSong(); return; }
      if (newRaw) {
        const old = tl[i].name;
        if ($('#pop-all') && $('#pop-all').checked) tl.forEach(c => { if (c.name === old) { c.name = newRaw; c.confidence = 1; } });
        else { tl[i].name = newRaw; tl[i].confidence = 1; }
        // merge neighbours that became identical
        for (let k = tl.length - 1; k > 0; k--) if (tl[k].name === tl[k - 1].name) { tl[k - 1].end = tl[k].end; tl[k - 1].confidence = Math.min(tl[k - 1].confidence, tl[k].confidence); tl.splice(k, 1); }
        hidePop(); renderSong(); saveYtCache(); toast('Đã sửa. Hợp âm bạn sửa được tính là đã duyệt.');
      }
    } else if (pop.dataset.oi != null && newRaw) {
      let k = -1; S.song.text = S.song.text.replace(/\[([^\]]+)\]/g, (m, c) => { if (!TT.parseChord(c)) return m; k++; return k === +pop.dataset.oi ? `[${newRaw}]` : m; });
      hidePop(); renderSong();
    }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'pop-in') $('#pop [data-pop="set"]').click(); });

  // ---- attach the music to a saved song (saved songs keep chords and lyrics, not the audio file)
  $('#attach-file').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f || !S.song) return;
    const tags = await readTags(f, await f.arrayBuffer(), null);
    S.song.audioURL = URL.createObjectURL(f); S.song.audioName = f.name;
    PB.pause(); audio.src = S.song.audioURL; updatePlayerUI();
    if (tags && tags.synced && tags.synced.length && !(S.song.lyrics || []).some(l => l.t != null)) { applyFileLyrics(S.song, tags); toast('Đã gắn nhạc và lấy lời có mốc thời gian trong file.'); }
    else toast('Đã gắn nhạc. Giờ bấm Khớp lời được rồi.');
    renderSong();
  });

  // ---- automatic lyric sync: the worker hears where each word is sung, chords then land on words
  const homeLyrics = () => { const el = $('#ly-home'); const v = el ? el.value.trim() : ''; return v || null; };
  const clearHomeLyrics = () => { const el = $('#ly-home'); if (el) el.value = ''; const d = $('#drop-ly'); if (d) d.open = false; };
  async function resampleBuf(buf, rate, chans) {
    const len = Math.max(1, Math.ceil(buf.duration * rate)), oc = new OfflineAudioContext(chans, len, rate), src = oc.createBufferSource();
    src.buffer = buf; src.connect(oc.destination); src.start(); const out = await oc.startRendering();
    return chans === 2 ? [out.getChannelData(0), out.getChannelData(1)] : [out.getChannelData(0)];
  }
  let syncWorker = null;
  const assetBase = () => new URL('.', location.href).href;
  function getWorker() { if (!syncWorker) syncWorker = new Worker(assetBase() + 'sync-worker.js'); return syncWorker; }
  async function audioBufferOf(song) {
    if (song._buf) return song._buf;
    if (!song.audioURL) return null;
    const ab = await (await fetch(song.audioURL)).arrayBuffer(); return ac().decodeAudioData(ab);
  }
  function asBar(p, label) {
    const b = $('#as-bar'); if (!b) return;
    if (p == null) { b.hidden = true; return; }
    b.hidden = false; b.querySelector('i').style.width = Math.round(p * 100) + '%'; b.querySelector('span').textContent = label;
  }
  async function autoSync(song, buf) {
    if (!song || !song.lyrics || !song.lyrics.length) return;
    if (!window.Worker || !window.OfflineAudioContext) { toast('Trình duyệt này chưa tự khớp lời được. Dùng Tự bấm theo nhạc nhé.'); return; }
    if (song._syncing) return; song._syncing = true;
    if (S.song === song) renderSong();
    try {
      buf = buf || await audioBufferOf(song);
      if (!buf) { song._syncing = false; toast('Cần nhạc của bài để khớp lời. Gắn file nhạc, hoặc mở lại link YouTube cho TRÒN nghe.', 5000); return; }
      song._buf = buf;
      if (S.song === song) asBar(0.01, 'Đang chuẩn bị nghe lời');
      const [[L, R], [x16]] = await Promise.all([resampleBuf(buf, 22050, 2), resampleBuf(buf, 16000, 1)]);
      const lines = song.lyrics.map(l => ({ text: l.text, sec: !!l.sec }));
      const w = getWorker();
      const res = await new Promise((resolve, reject) => {
        w.onmessage = e => { const m = e.data; if (m.type === 'progress') { if (S.song === song) asBar(m.p, m.label); } else if (m.type === 'done') resolve(m); else if (m.type === 'error') reject(new Error(m.message)); };
        w.onerror = e => reject(new Error(e.message || 'worker'));
        const Lc = new Float32Array(L), Rc = new Float32Array(R), Xc = new Float32Array(x16);
        if (window.TRON_KEEP_AUDIO) window.TRON_LAST_X16 = new Float32Array(x16); // tests only
        w.postMessage({ type: 'run', L: Lc, R: Rc, x16: Xc, lines, base: assetBase() }, [Lc.buffer, Rc.buffer, Xc.buffer]);
      });
      // a repeat the lyrics did not write out (e.g. the last chorus sung twice): write it out now
      window.TRON_LAST_SYNC = res; // for diagnosis in tests
      // the song sings lines in another order, or repeats some the lyrics wrote once: rewrite the lyrics as sung
      let added = 0, moved = false;
      if (res.idx && (res.idx.length !== song.lyrics.length || res.idx.some((j, k) => j !== k))) {
        const src = song.lyrics, seen = new Set(); added = Math.max(0, res.idx.length - src.length); moved = true;
        song.lyrics = res.idx.map((j, k) => { const l = src[j], o = { text: l.text }; if (k > 0 && (l.sec || res.idx[k - 1] !== j - 1)) o.sec = true; if (l.label && (k === 0 || res.idx[k - 1] !== j - 1 || l.sec)) o.label = l.label; if (seen.has(j)) o.rep = true; seen.add(j); return o; });
      }
      const per = song.lyrics.map(() => []);
      res.words.forEach(x => { if (per[x.line]) per[x.line].push({ s: x.s, e: x.e }); });
      song.lyrics.forEach((l, i) => { const ws = per[i]; if (ws.length) { l.t = Math.max(0, ws[0].s - 0.05); l.w = ws; } });
      song.lyricsAuto = { how: res.how, lang: res.lang, at: Date.now(), ...(moved ? { added, reordered: !!res.reordered, expansion: res.expansion } : {}) };
      if (S.song === song) { asBar(null); S.mode = 'sheet'; renderSong(); saveYtCache(); }
      const rep = moved ? (added ? ` Ca sĩ hát lặp ${added} câu mà lời chỉ ghi một lần, TRÒN đã viết lời lại đúng thứ tự hát.` : ' Ca sĩ hát các câu theo thứ tự khác lời đã dán, TRÒN đã xếp lại lời đúng thứ tự hát.') : '';
      toast((res.how === 'whisper' ? 'Đã khớp lời: hợp âm nằm trên từng chữ.' + rep + ' Chữ nào lệch, chạm mốc giờ cuối câu để chỉnh.' : 'Đã khớp lời gần đúng (chưa tải được bộ nghe lời).' + rep + ' Câu nào lệch, chạm mốc giờ cuối câu để chỉnh.'), 7000);
    } catch (err) {
      console.warn('auto sync', err); if (S.song === song) asBar(null);
      toast(location.protocol === 'file:' ? 'Mở TRÒN qua web (tron.vn) để tự khớp lời. Ở đây dùng Tự bấm theo nhạc nhé.' : 'Chưa tự khớp lời được lần này. Thử lại, hoặc dùng Tự bấm theo nhạc.', 5000);
    }
    song._syncing = false; if (S.song === song && !song.lyricsAuto) renderSong();
  }

  // blank lines start a new section; header lines such as "ĐK:", "[Chorus]", "Verse 2" name it
  const SEC = [[/^(đk|dk|điệp khúc|diep khuc|chorus|refrain|hook)$/, 'Điệp khúc'], [/^(verse|phiên khúc|phien khuc|pk)$/, 'Phiên khúc'], [/^(bridge|cầu nối)$/, 'Cầu nối'], [/^(intro|dạo đầu)$/, 'Dạo đầu'], [/^(outro|kết|coda|ending)$/, 'Kết'], [/^(gian tấu|interlude|solo)$/, 'Gian tấu'], [/^(rap)$/, 'Rap'], [/^(pre-?chorus|tiền điệp khúc)$/, 'Tiền điệp khúc']];
  function secLabel(line) {
    const m = /^\[?\s*([^\]:\d]+?)\s*\d*\s*\]?\s*:?\s*$/.exec(line.trim()); if (!m) return null;
    const w = m[1].toLowerCase().trim(); for (const [re, lab] of SEC) if (re.test(w)) return lab; return null;
  }
  function parseLyricsText(raw, old) {
    if (window.TronLyricSync) raw = TronLyricSync.expandRepeats(raw); // "(x2)", "Lặp lại ĐK": write the repeat out
    const out = []; let brk = false, label = null;
    for (const line of String(raw).replace(/\r/g, '').split('\n')) {
      let t = line.trim();
      if (!t) { brk = true; continue; }
      const lab = secLabel(t); if (lab) { label = lab; brk = true; continue; }
      const pre = /^(đk|dk|điệp khúc)\s*[:.]\s*(.+)$/i.exec(t); if (pre) { label = 'Điệp khúc'; brk = true; t = pre[2].trim(); }
      const i = out.length, o = old[i];
      out.push({ text: t, t: o && o.text === t ? o.t : null, ...(brk && i > 0 ? { sec: true } : {}), ...(label ? { label } : {}) });
      brk = false; label = null;
    }
    return out;
  }

  // ---- lyrics + sync
  $('#s-lyrics').addEventListener('click', () => {
    const cur = (S.song.lyrics || []).map(l => (l.sec || l.label ? '\n' : '') + (l.label ? l.label + ':\n' : '') + l.text).join('\n').trim();
    modal(`<h3>Lời bài hát</h3><p class="muted small">Dán lời, mỗi câu hát một dòng. Nếu lời có mốc thời gian dạng LRC, ví dụ <code>[00:12.30]Câu hát</code>, TRÒN tự khớp luôn. Lời chỉ lưu trên máy bạn, không đăng công khai.</p><textarea id="ly-in" placeholder="Dán lời ở đây…">${esc(cur)}</textarea>
      <div class="row wrap" style="margin-top:12px;justify-content:flex-end"><button class="btn" data-close>Đóng</button><button class="btn" id="ly-save">Lưu lời</button>${hasAudio() ? '<button class="btn" id="ly-tap">Tự bấm theo nhạc</button><button class="btn primary" id="ly-sync">Lưu và tự khớp lời</button>' : ''}</div>`);
    const save = () => {
      const raw = $('#ly-in').value;
      if (LY.isLRC(raw)) { S.song.lyrics = LY.parseLRC(raw).map(l => ({ text: l.text, t: l.t })); closeModal(); return 'lrc'; }
      S.song.lyrics = parseLyricsText(raw, S.song.lyrics || []); closeModal();
    };
    const doneLrc = () => { S.mode = 'sheet'; renderSong(); saveYtCache(); toast('Lời có mốc thời gian, TRÒN đã tự khớp với nhạc.', 4000); };
    $('#ly-save').onclick = () => { if (save() === 'lrc') return doneLrc(); S.mode = 'sheet'; renderSong(); };
    if ($('#ly-sync')) $('#ly-sync').onclick = () => { if (save() === 'lrc') return doneLrc(); S.mode = 'sheet'; renderSong(); autoSync(S.song); };
    if ($('#ly-tap')) $('#ly-tap').onclick = () => { if (save() === 'lrc') return doneLrc(); startSync(); };
  });
  function startSync() {
    const L = S.song.lyrics; if (!L || !L.length) return;
    L.forEach(l => { l.t = null; delete l.w; });
    if (S.sync && S.sync.timer) clearInterval(S.sync.timer);
    S.sync = { i: 0 }; S.mode = 'sheet'; renderSong(); closePanel(); document.body.classList.add('syncing');
    const bar = $('#sync-bar'); bar.hidden = false;
    const draw = () => { const i = S.sync.i; bar.innerHTML = `<span id="sync-time">0:00</span><span class="cur"><small>Câu ${i + 1}/${L.length} · ${canHover ? 'bấm phím cách' : 'chạm nút bên dưới'} khi câu này bắt đầu</small>“${esc(L[i] ? L[i].text : '')}”</span><button class="btn" id="sy-mark">Bắt đầu câu này</button><button class="btn" id="sy-back">Lùi 1 câu</button><button class="btn" id="sy-done">Xong</button><select id="sy-rate" aria-label="Tốc độ khi khớp"><option value="1">100%</option><option value="0.75">Chậm 75%</option></select>`;
      $('#sy-rate').value = String(S.sync.rate || 1); $('#sy-rate').onchange = e => { S.sync.rate = +e.target.value; PB.rate(S.sync.rate); };
      $('#sy-mark').onclick = mark; $('#sy-back').onclick = back; $('#sy-done').onclick = done; };
    const snap = t => { const b = S.song.beats || []; let best = t, bd = 0.16; for (let k = 0; k < b.length; k++) { for (const g of [b[k], k + 1 < b.length ? (b[k] + b[k + 1]) / 2 : null]) if (g != null && Math.abs(g - t) < bd) { bd = Math.abs(g - t); best = g - 0.03; } } return Math.max(0, best); };
    const refresh = () => { if (!S.sync) return; renderSheet(); const cur = $('#sheet .ln:last-of-type') && [...$$('#sheet .ln')].pop(); const nx = $('#sheet .sync-wait .next'); const tgt = nx || cur; if (tgt) scrollToEl(tgt); };
    const mark = () => { const i = S.sync.i; if (i >= L.length) return; L[i].t = snap(PB.t - 0.15 * (PB.yt ? 1 : audio.playbackRate || 1)); S.sync.i++; if (S.sync.i >= L.length) return done(); draw(); refresh(); };
    const back = () => { if (S.sync.i > 0) { S.sync.i--; L[S.sync.i].t = null; PB.t = Math.max(0, (S.sync.i > 0 && L[S.sync.i - 1].t != null ? L[S.sync.i - 1].t : 0)); } draw(); refresh(); };
    S.sync.timer = setInterval(() => { if (S.sync && S.sync.i > 0 && !PB.paused) renderSheet(); }, 1500);
    const done = () => { clearInterval(S.sync.timer); S.sync = null; bar.hidden = true; document.body.classList.remove('syncing'); PB.rate(+$('#p-rate').value || 1); renderSong(); saveYtCache(); toast('Đã khớp lời. Lệch câu nào thì bấm mốc giờ cuối câu đó để chỉnh.', 4500); };
    S.sync.mark = mark; draw();
    PB.t = 0; PB.play();
    toast(canHover ? 'Nghe nhạc, bấm phím cách đúng lúc mỗi câu hát bắt đầu.' : 'Nghe nhạc, chạm Bắt đầu câu này đúng lúc mỗi câu hát bắt đầu.', 4000);
  }

  function hasAudioRef() { return typeof hasAudio === 'function' && hasAudio(); }

  // ---- save / export / edit
  $('#s-title').addEventListener('blur', () => { S.song.title = $('#s-title').textContent.trim() || 'Chưa đặt tên'; });
  $('#s-save').addEventListener('click', () => {
    const list = store.get('songs', []); const s = { ...S.song }; delete s.audioURL; delete s.truth; delete s._buf; delete s._syncing;
    if (s.yt) store.set('yt:' + s.yt.id, s);
    s.saved = Date.now(); if (s.source === 'library') { s.id = 'u' + Date.now(); s.source = 'user'; S.song.id = s.id; S.song.source = 'user'; }
    const i = list.findIndex(x => x.id === s.id); if (i >= 0) list[i] = s; else list.unshift(s);
    store.set('songs', list); toast(S.song.yt ? 'Đã lưu. Lần sau mở link YouTube này là có hợp âm ngay.' : S.song.audioURL ? 'Đã lưu vào Bài của tôi. Bản lưu không kèm file nhạc.' : 'Đã lưu vào Bài của tôi.');
  });
  function toChordPro(s) {
    const k = songKey(); const head = [`{title: ${s.title || ''}}`, s.artist ? `{artist: ${s.artist}}` : '', `{key: ${TT.name((k.root + S.tr + 120) % 12, k.minor ? 'm' : '', -1, TT.prefersFlats((k.root + S.tr + 120) % 12, k.minor))}}`, S.capo ? `{capo: ${S.capo}}` : '', s.bpm ? `{tempo: ${s.bpm}}` : '', s.time ? `{time: ${s.time}}` : ''].filter(Boolean);
    if (!s.timeline) {
      return (s.text || '').replace(/\[([^\]]+)\]/g, (m, c) => TT.parseChord(c) ? `[${disp(c)}]` : m);
    }
    const lines = timelineLines(s).map(ln => ln.sec ? `\n{c: ${ln.sec}}` : ln.chips ? ln.chips.map(ci => `[${disp(s.timeline[ci].name)}]`).join(' ') : ln.cells
      ? '| ' + ln.cells.map(c => c.cis.length ? c.cis.map(ci => `[${disp(s.timeline[ci].name)}] . `).join('') : (c.cont ? '. . . . ' : '. . . . ')).join('| ') + '|'
      : ln.segs.map(sg => (sg.ci != null ? `[${disp(s.timeline[sg.ci].name)}]` : '') + sg.text).join('').trimEnd());
    return head.join('\n') + '\n\n' + lines.join('\n') + '\n';
  }
  // inside claude.ai the page uses the downloads capability; on tron.vn a normal download link
  const inClaude = !!(window.claude && window.claude.use);
  async function saveText(name, text) {
    if (inClaude) {
      try { const d = await window.claude.use('downloads'); if (d) { await d.save({ filename: name, data: text }); return; } } catch (e) { }
      modal(`<h3>${esc(name)}</h3><p class="muted small">Trình xem này không cho tải file. Chép nội dung dưới đây.</p><textarea>${esc(text)}</textarea><div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn" data-close>Đóng</button></div>`); return;
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' })); a.download = name; a.click();
  }
  if (inClaude) { const pb = $('#export-menu [data-x="print"]'); if (pb) pb.hidden = true; }
  $('#s-export').addEventListener('click', e => { e.stopPropagation(); $('#export-menu').hidden = !$('#export-menu').hidden; });
  document.addEventListener('click', () => { $('#export-menu').hidden = true; });
  $('#export-menu').addEventListener('click', async e => {
    const x = e.target.dataset.x; if (!x) return;
    $('#export-menu').hidden = true;
    if (x === 'attach') return $('#attach-file').click();
    if (x === 'suggest' || x === 'contribute') return openContrib(S.song, x === 'suggest' ? 'edit' : 'new');
    if (x === 'report') return openReport(S.song);
    if (x === 'hide') return openHide(S.song);
    const txt = toChordPro(S.song);
    if (x === 'copy') { try { await navigator.clipboard.writeText(txt); toast('Đã chép bản ChordPro.'); } catch (err) { modal(`<h3>Bản ChordPro</h3><textarea>${esc(txt)}</textarea><div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn" data-close>Đóng</button></div>`); } }
    if (x === 'txt') saveText((S.song.title || 'tron') + '.txt', txt);
    if (x === 'print') { S.mode = 'sheet'; renderSong(); setTimeout(() => window.print(), 100); }
  });
  $('#s-edit').addEventListener('click', () => {
    $('#export-menu').hidden = true;
    if (S.song.timeline) {
      const text = toChordPro(S.song); const s = { id: 'u' + Date.now(), source: 'user', title: S.song.title, artist: S.song.artist, key: TT.transpose(S.song.key, S.tr), bpm: S.song.bpm, time: S.song.time, text };
      openEditor(s); return;
    }
    openEditor(S.song);
  });
  $('#open-lyr').addEventListener('click', () => {
    const base = S.song;
    modal(`<h3>Dán bản có lời</h3><p class="muted small">Dán bản hợp âm có lời mà bạn tự soạn hoặc được phép dùng. Nhận cả hai kiểu: hợp âm nằm trên dòng lời, hoặc ChordPro như <code>[Am]Em đi về</code>. TRÒN lưu bản này vào Bài của tôi trên máy bạn, không đăng công khai.</p>
      <textarea id="ol-in" spellcheck="false" placeholder="G           D\nCâu hát thứ nhất…"></textarea>
      <div class="row wrap" style="margin-top:12px;justify-content:flex-end"><button class="btn" data-close>Huỷ</button><button class="btn primary" id="ol-ok">Lưu và mở</button></div>`);
    $('#ol-ok').onclick = () => {
      const raw = $('#ol-in').value.trim(); if (!raw) return toast('Chưa có gì để lưu.');
      const text = DBM.chordsOverToChordPro(raw.slice(0, 30000), TT.parseChord);
      if (!/\[[^\]\n]+\]/.test(text)) return toast('Chưa thấy hợp âm nào. Đặt hợp âm trên dòng lời hoặc trong ngoặc vuông.');
      const s = { id: 'u' + Date.now(), source: 'user', title: base.title, artist: base.artist, key: base.key, bpm: base.bpm, time: base.time, text, saved: Date.now() };
      const list = store.get('songs', []); list.unshift(s); store.set('songs', list);
      closeModal(); openSong(JSON.parse(JSON.stringify(s))); toast('Đã lưu vào Bài của tôi.', 3500);
    };
  });
  function openEditor(song) {
    modal(`<h3>Sửa bản soạn (ChordPro)</h3><p class="muted small">Đặt hợp âm trong ngoặc vuông ngay trước chữ: <code>[Am]Em đi về</code>. Dòng chỉ có nhịp: <code>[C] . . . [G] . . .</code>. Điệp khúc đặt giữa <code>{soc}</code> và <code>{eoc}</code>.</p>
      <textarea id="ed-in" spellcheck="false">${esc(song.text || '')}</textarea>
      <div class="row wrap" style="margin-top:12px;justify-content:flex-end"><button class="btn" data-close>Huỷ</button><button class="btn primary" id="ed-ok">Xem bản soạn</button></div>`);
    $('#ed-ok').onclick = () => { const s = { ...song, text: $('#ed-in').value }; delete s.timeline; closeModal(); openSong(s); };
  }
  function modal(html) { $('#modal-body').innerHTML = html; $('#modal').hidden = false; const t = $('#modal textarea'); if (t) t.focus(); }
  function closeModal() { $('#modal').hidden = true; }
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal' || e.target.closest('[data-close]')) closeModal(); });

  // keyboard shortcuts
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && (!$('#modal').hidden || !$('#pop').hidden)) { hidePop(); closeModal(); return; }
    const typing = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable;
    if (typing) return;
    if (e.key === 'Escape') { hidePop(); closeModal(); closePanel(); $('#export-menu').hidden = true; }
    if ($('#v-metro').classList.contains('on') && e.code === 'Space') { e.preventDefault(); toggleMetro(); return; }
    if (!$('#v-song').classList.contains('on')) return;
    if (e.code === 'Space') { e.preventDefault(); if (e.target.blur && e.target !== document.body) e.target.blur(); if (S.sync) S.sync.mark(); else if (hasPB()) $('#p-play').click(); else $('#c-scroll').click(); }
    const seekBy = d => { const t = Math.max(0, PB.t + d); PB.t = t; $('#p-time').textContent = fmt(t); highlightAt(t, true); updateStrip(t, true); updateNowBar(t); };
    if (e.key === 'ArrowRight' && hasPB()) { e.preventDefault(); seekBy(5); }
    if (e.key === 'ArrowLeft' && hasPB()) { e.preventDefault(); seekBy(-5); }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); S.tr = clamp(S.tr + (e.key === 'ArrowUp' ? 1 : -1), -11, 11); renderSong(); toast(`Tông ${S.tr > 0 ? '+' : ''}${S.tr}`, 1200); }
  });

  // ======================================================================
  // LIBRARY
  // ======================================================================
  let libCat = 'Tất cả';
  function fingerprint(s) {
    let seq = s.timeline ? s.timeline.filter(c => c.name !== 'N').map(c => ({ n: c.name, w: Math.max(0.3, c.end - c.start) })) : TT.chordsInChordPro(s.text || '').map(n => ({ n, w: 1 }));
    seq = seq.slice(0, 40);
    return `<div class="fp" aria-hidden="true">${seq.map(x => { const k = kAttr(x.n); return `<i class="${k.c}" style="${k.s};flex-grow:${x.w.toFixed(2)}"></i>`; }).join('')}</div>`;
  }
  function songCard(s, canDelete) {
    const chs = [...new Set(s.timeline ? s.timeline.map(c => c.name).filter(n => n !== 'N') : TT.chordsInChordPro(s.text || ''))].slice(0, 8);
    return `<div class="song-card" data-id="${esc(s.id)}" tabindex="0" role="button" aria-label="Mở bài ${esc(s.title)}">${fingerprint(s)}<h4>${esc(s.title)}</h4><div class="sub">${esc(s.artist || ' ')}</div><div class="chs">${chs.map(c => { const k = kAttr(c); return `<span class="${k.c}" style="${k.s}">${esc(c)}</span>`; }).join('')}</div><div class="foot"><span>${s.verified ? '<b class="ok-b">✓ Đã duyệt</b> · ' : s.draft ? '<b class="dr-b">Nháp</b> · ' : ''}${s.contribPending ? '<b class="dr-b">Chờ gửi</b> · ' : ''}Tông ${esc(s.key || '?')} · ${esc(s.time || '4/4')}${s.capo ? ' · capo ' + s.capo : ''}${s.cat ? ' · ' + esc(s.cat) : ''}</span>${canDelete ? `<button class="del" data-del="${esc(s.id)}" title="Xoá bài này">Xoá</button>` : ''}</div></div>`;
  }
  function openCard(id) {
    const s = store.get('songs', []).find(x => x.id === id) || LIB.find(x => x.id === id);
    if (s) openSong(JSON.parse(JSON.stringify({ ...s, source: s.source || 'library' })));
  }
  function renderRecents() {
    const mine = store.get('songs', []).slice().sort((a, b) => (b.saved || 0) - (a.saved || 0)).slice(0, 4);
    $('#recents-sec').hidden = !mine.length;
    $('#recents').innerHTML = mine.map(s => songCard(s, false)).join('');
  }
  $('#recents').addEventListener('click', e => { const c = e.target.closest('.song-card'); if (c) openCard(c.dataset.id); });
  // ---------- song database: the published Google Sheet ----------
  // On tron.vn the sheet is read live (and cached); inside the Claude viewer pages may not fetch other sites,
  // so the snapshot baked in at build time is used.
  const DBS = { at: null, n: 0, src: 'built-in', loading: false, err: null, last: 0 };
  function useDB(rows, at, src) {
    const songs = DBM.rowsToSongs(rows, TT.parseChord);
    if (!songs.length) return false;
    LIB_BASE = songs; DBS.at = at; DBS.n = songs.length; DBS.src = src; mergeLib(); return true;
  }
  function initDB() {
    const snap = window.TRON_DB_SNAPSHOT, cache = store.get('db', null);
    const best = [cache && { ...cache, src: 'cache' }, snap && { rows: snap.values, at: snap.at, src: 'snapshot' }].filter(x => x && x.rows).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0];
    if (best) useDB(best.rows, best.at, best.src);
    if (!inViewer) refreshDB(false);
  }
  async function refreshDB(manual) {
    if (DBS.loading || inViewer) return;
    if (!manual && Date.now() - DBS.last < 5 * 60 * 1000) return;
    DBS.loading = true; DBS.err = null; if (curView === 'library') renderLibrary();
    try {
      const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 9000);
      const r = await fetch(DBM.DB_CSV + '&t=' + Date.now(), { cache: 'no-store', signal: ctl.signal }); clearTimeout(to);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const rows = DBM.parseCSV(await r.text()), at = new Date().toISOString();
      if (useDB(rows, at, 'live')) { store.set('db', { rows, at }); if (manual) toast(`Đã cập nhật kho: ${DBS.n} bài.`); }
      else throw new Error('empty');
    } catch (e) { DBS.err = e.name === 'AbortError' ? 'hết thời gian chờ' : 'không đọc được bảng'; if (manual) toast('Chưa tải được bảng dữ liệu, đang dùng bản đã lưu.'); }
    DBS.last = Date.now(); DBS.loading = false;
    if (curView === 'library') renderLibrary();
  }
  const fmtAt = iso => { try { const d = new Date(iso); return d.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }); } catch (e) { return ''; } };
  function renderDBStatus() {
    const el = $('#lib-db'); if (!el) return;
    const when = DBS.at ? fmtAt(DBS.at) : '';
    const src = DBS.src === 'live' ? `đọc trực tiếp lúc ${when}` : DBS.src === 'cache' ? `bản đã lưu lúc ${when}` : DBS.src === 'snapshot' ? `bản chụp lúc ${when}` : 'kho mẫu có sẵn';
    el.innerHTML = `<span class="db-dot${DBS.src === 'live' ? ' on' : ''}"></span><span><b>${DBS.n || LIB.length} bài</b> từ bảng TronChords database · ${esc(src)}${DBS.loading ? ' · đang tải…' : DBS.err ? ' · ' + esc(DBS.err) : ''}</span>${inViewer ? '' : `<button class="chip" id="lib-refresh"${DBS.loading ? ' disabled' : ''}>Tải lại</button>`}`;
  }
  document.addEventListener('click', e => { if (e.target.id === 'lib-refresh') refreshDB(true); });
  // ---------- Kho mở: open-licence chord charts (ChoCo, CC BY 4.0), loaded per topic from files beside the page ----------
  const KM = { idx: null, p: null, err: false, chunks: {}, topic: -1, shown: 60 };
  const nfmt = n => Number(n).toLocaleString('vi-VN');
  let libMode = 'tron';
  function loadKho() {
    if (KM.idx) return Promise.resolve(KM.idx);
    if (!KM.p) KM.p = fetch('kho/index.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(j => { KM.idx = j; KM.err = false; j.rows.forEach(r => { r.q = norm(r[1] + ' ' + r[2]); }); return j; })
      .catch(e => { KM.p = null; KM.err = true; throw e; });
    return KM.p;
  }
  function loadChunk(file) {
    if (!KM.chunks[file]) KM.chunks[file] = fetch('kho/' + file).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(e => { delete KM.chunks[file]; throw e; });
    return KM.chunks[file];
  }
  async function openKho(id) {
    if (CM.hidden.has(id)) return toast('Bài này đã được gỡ theo yêu cầu của chủ sở hữu quyền.');
    const own = LIB.find(s => s.id === id); if (own) return openSong(JSON.parse(JSON.stringify(own))); // an edit in the sheet or an approved contribution wins
    const idx = await loadKho(), r = idx.rows.find(x => x[0] === id); if (!r) return toast('Không tìm thấy bài này.');
    const T = idx.topics[r[3]];
    try {
      const texts = await loadChunk(T.file), text = texts[id]; if (!text) throw new Error('missing');
      openSong({ id, source: 'library', open: true, title: r[1], artist: r[2], cat: T.name, key: r[4] || '', bpm: r[5] || 90, time: r[6] || '4/4', text, license: T.source + ' · chỉ hợp âm' });
    } catch (e) { toast('Chưa tải được bài này. Kiểm tra mạng rồi thử lại.'); }
  }
  function renderKho() {
    const box = $('#lib-list'), chips = $('#lib-cats');
    if (!KM.idx) {
      chips.innerHTML = ''; box.innerHTML = `<p class="muted">${KM.err ? 'Chưa tải được Kho mở. <button class="link" id="km-retry">Thử lại</button>' : 'Đang tải Kho mở…'}</p>`;
      if (!KM.err) loadKho().then(() => { if (libMode === 'mo') renderLibrary(); }, () => { if (libMode === 'mo') renderLibrary(); });
      return;
    }
    const idx = KM.idx, q = norm($('#lib-q').value);
    chips.innerHTML = `<button class="chip${KM.topic < 0 ? ' on' : ''}" data-kt="-1">Tất cả (${nfmt(idx.n)})</button>` + idx.topics.map((t, i) => `<button class="chip${KM.topic === i ? ' on' : ''}" data-kt="${i}">${esc(t.name)} (${nfmt(t.n)})</button>`).join('');
    const list = idx.rows.filter(r => !CM.hidden.has(r[0]) && (KM.topic < 0 || r[3] === KM.topic) && (!q || r.q.includes(q)));
    const show = list.slice(0, KM.shown);
    box.innerHTML = (list.length ? `<p class="km-count muted small">${nfmt(list.length)} bài${q ? ' khớp' : ''}${list.length > show.length ? `, đang hiện ${nfmt(show.length)}` : ''}</p>` : '') +
      show.map(r => { const T = idx.topics[r[3]], k = kAttr(r[4]); return `<div class="song-card km" data-kid="${esc(r[0])}" tabindex="0" role="button" aria-label="Mở bài ${esc(r[1])}"><div class="km-top"><span class="km-key ${k.c}" style="${k.s}">${esc(r[4] || '?')}</span><span class="small muted">${esc(r[6] || '4/4')}${r[5] ? ' · ' + r[5] + ' BPM' : ''}</span></div><h4>${esc(r[1])}</h4><div class="sub">${esc(r[2] || ' ')}</div><div class="foot"><span>${esc(T.name)}</span><span>Chỉ hợp âm</span></div></div>`; }).join('') +
      (list.length > show.length ? `<div class="km-more"><button class="btn" id="km-more">Xem thêm ${nfmt(Math.min(120, list.length - show.length))} bài</button></div>` : '') +
      (list.length ? '' : '<p class="muted">Không có bài nào khớp trong Kho mở.</p>') +
      `<p class="km-credit small muted">Kho mở gồm bản hợp âm (không có lời) lấy từ <a href="https://github.com/smashub/choco" target="_blank" rel="noopener">ChoCo – the Chord Corpus</a> (de Berardinis, Meroño-Peñuela, Poltronieri, Presutti, Scientific Data 2023), giấy phép <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>, gồm các bộ McGill Billboard, Isophonics, Real Book, Wikifonia, Nottingham, USPop2002 và Robbie Williams. TRÒN đổi sang ChordPro, chia ô nhịp và đoạn; tên hợp âm phức tạp được rút về loại gần nhất.</p>`;
  }
  document.addEventListener('click', e => {
    const m = e.target.closest('[data-lm]'); if (m) { libMode = m.dataset.lm; KM.shown = 60; $$('#lib-mode button').forEach(b => b.classList.toggle('on', b.dataset.lm === libMode)); renderLibrary(); return; }
    const t = e.target.closest('[data-kt]'); if (t) { KM.topic = +t.dataset.kt; KM.shown = 60; renderLibrary(); return; }
    if (e.target.id === 'km-more') { KM.shown += 120; renderLibrary(); return; }
    if (e.target.id === 'km-retry') { KM.err = false; renderLibrary(); return; }
    if (e.target.id === 'km-jump') { libMode = 'mo'; $$('#lib-mode button').forEach(b => b.classList.toggle('on', b.dataset.lm === 'mo')); renderLibrary(); return; }
    const c = e.target.closest('[data-kid]'); if (c) openKho(c.dataset.kid);
  });
  document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset && e.target.dataset.kid) { e.preventDefault(); openKho(e.target.dataset.kid); } });
  function renderLibrary() {
    $('#lib-db').hidden = libMode !== 'tron';
    if (libMode === 'mo') return renderKho();
    renderDBStatus(); refreshDB(false);
    const mine = store.get('songs', []).map(s => ({ ...s, cat: 'Bài của tôi' }));
    const all = [...mine, ...LIB.map(s => ({ ...s, source: 'library' }))];
    const cats = ['Tất cả', 'Bài của tôi', ...new Set(LIB.map(s => s.cat))];
    $('#lib-cats').innerHTML = cats.map(c => `<button class="chip${c === libCat ? ' on' : ''}" data-cat="${esc(c)}">${esc(c)}${c === 'Bài của tôi' ? ` (${mine.length})` : ''}</button>`).join('');
    const q = norm($('#lib-q').value);
    if (!cats.includes(libCat)) libCat = 'Tất cả';
    const list = all.filter(s => (libCat === 'Tất cả' || s.cat === libCat) && (!q || norm([s.title, s.artist, s.key, s.cat, (s.text || '')].join(' ')).includes(q)));
    let more = '';
    if (q && KM.idx) { const n = KM.idx.rows.filter(r => !CM.hidden.has(r[0]) && r.q.includes(q)).length; if (n) more = `<p class="km-jump">Kho mở có <b>${nfmt(n)}</b> bài khớp “${esc($('#lib-q').value.trim())}”. <button class="link" id="km-jump">Xem trong Kho mở →</button></p>`; }
    $('#lib-list').innerHTML = more + (list.map(s => songCard(s, s.cat === 'Bài của tôi')).join('') || '<p class="muted">Không có bài nào khớp trong Kho TRÒN. Thử Kho mở, hoặc tự soạn bài mới ở mục Soạn hợp âm.</p>');
    if (q && !KM.idx && !KM.err) loadKho().then(() => { if (libMode === 'tron' && curView === 'library') renderLibrary(); }, () => { });
  }
  $('#lib-q').addEventListener('input', renderLibrary);
  $('#lib-cats').addEventListener('click', e => { const b = e.target.closest('[data-cat]'); if (b) { libCat = b.dataset.cat; renderLibrary(); } });
  $('#lib-list').addEventListener('click', e => {
    const del = e.target.closest('[data-del]');
    if (del) {
      e.stopPropagation();
      if (!del.dataset.armed) { del.dataset.armed = '1'; del.textContent = 'Bấm lần nữa để xoá'; setTimeout(() => { if (del.isConnected) { delete del.dataset.armed; del.textContent = 'Xoá'; } }, 3000); return; }
      store.set('songs', store.get('songs', []).filter(s => s.id !== del.dataset.del)); renderLibrary(); return;
    }
    const c = e.target.closest('.song-card'); if (c) openCard(c.dataset.id);
  });
  document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('song-card')) { e.preventDefault(); openCard(e.target.dataset.id); } });

  // ======================================================================
  // CONTRIBUTIONS: new songs and suggested edits, reviewed before they reach the library.
  // Stored in this page's own database (signed-in owner and invited editors can write).
  // Anyone else keeps the contribution in "Bài của tôi" and can copy it as a row for the sheet.
  // ======================================================================
  const CM = { db: null, user: null, canWrite: null, isAdmin: false, me: null, overlay: {}, pending: [], names: {}, hidden: new Map(), reports: [] };
  // what the contributor declares about the lyrics in a chart. Economic rights end on 31/12 of the 50th year after the author's death.
  const PD_YEAR = new Date().getFullYear() - 51;
  const RIGHTS = {
    chords: { label: 'Chỉ có hợp âm, không có lời', tag: 'Chỉ hợp âm' },
    own: { label: 'Tôi là tác giả bài hát', tag: 'Tác giả tự đăng' },
    permit: { label: 'Tác giả hoặc đơn vị giữ quyền đã đồng ý cho đăng', tag: 'Đăng có phép' },
    folk: { label: `Dân ca, hoặc tác giả đã mất từ năm ${PD_YEAR} trở về trước`, tag: 'Dân ca / hết hạn bảo hộ' },
    ugc: { label: 'Bài có bản quyền: đăng để tập đàn, gỡ khi chủ quyền yêu cầu', tag: 'Đăng để tập đàn' },
  };
  const ugcOn = () => (window.TRON_CONFIG || {}).ugcLyrics !== false;
  const hasLyrics = cp => TT.parseChordPro(cp || '').body.some(b => b.segs && b.segs.some(sg => /\p{L}{2,}/u.test(sg.text || '')));
  const rightsBadge = r => RIGHTS[r] ? `<span class="rt-b ${r === 'ugc' ? 'ugc' : ''}">${esc(RIGHTS[r].tag)}</span>` : '<span class="rt-b none">Chưa khai quyền</span>';
  $$('.pd-year').forEach(el => el.textContent = PD_YEAR);
  const ytOk = u => /^https:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//.test(String(u || ''));
  function mergeLib() {
    const m = new Map(LIB_BASE.map(s => [s.id, s]));
    for (const [id, v] of Object.entries(CM.overlay)) {
      const tm = /^(\d{1,2})\/(\d{1,2})$/.exec(String(v.time || '')), key = String(v.key || '').replace(/\s+/g, '');
      m.set(id, { id, source: 'library', db: true, community: true, verified: true,
        title: String(v.title).slice(0, 200), artist: String(v.artist || '').slice(0, 200), cat: String(v.cat || 'Khác').slice(0, 60),
        key: TT.parseChord(key) ? key : '', bpm: clamp(+v.bpm || 90, 30, 260), time: tm ? tm[0] : '4/4', capo: clamp(+v.capo || 0, 0, 9),
        text: DBM.chordsOverToChordPro(String(v.text).slice(0, 30000), TT.parseChord), license: String(v.license || '').slice(0, 120), rights: RIGHTS[v.rights] ? v.rights : '', ytWatch: ytOk(v.yt) ? v.yt : null, by: v.by || null, at: v.at || null });
    }
    LIB = [...m.values()].filter(s => !CM.hidden.has(s.id));
    if (typeof curView !== 'undefined' && curView === 'library') renderLibrary();
  }
  const CL = window.TronCloud || { enabled: false, on() { } };
  const normC = c => c.song_id ? { id: c.id, rights: c.rights || '', kind: c.kind, songId: c.song_id, baseTitle: c.base_title, title: c.title, artist: c.artist, cat: c.cat, key: c.key, bpm: c.bpm, time: c.time, capo: c.capo, text: c.text, yt: c.yt, license: c.license, note: c.note, by: c.by, byName: c.by_name, at: c.created_at, raw: c } : c;
  async function cloudRefresh() {
    CM.isAdmin = !!CL.admin; CM.me = CL.user ? CL.user.id : null; CM.canWrite = !!CL.user;
    if (CL.user && !$('#modal').hidden && $('#modal .lg')) closeModal();
    try { const hs = await CL.hidden(); CM.hidden = new Map(hs.map(h => [h.song_id, { reason: h.reason || '', at: h.created_at || '' }])); } catch (e) { }
    try { const rows = await CL.songs(); const o = {}; rows.forEach(r => { if (r.title && r.text) o[r.id] = { ...r, at: r.approved_at }; }); CM.overlay = o; mergeLib(); } catch (e) { }
    if (CM.isAdmin) { try { CM.pending = (await CL.pending()).map(normC); } catch (e) { CM.pending = []; } } else CM.pending = [];
    if (CM.isAdmin) { try { CM.reports = await CL.reports(); } catch (e) { CM.reports = []; } } else CM.reports = [];
    if (libMode === 'mo' && curView === 'library') renderLibrary();
    renderContribBar(); renderLoginChip(); if (!$('#modal').hidden && $('#rv-list')) renderReviewList();
    // back from a Facebook / Google redirect with a contribution waiting
    if (CL.user) { let d = null; try { d = JSON.parse(sessionStorage.getItem('tron.draft') || 'null'); sessionStorage.removeItem('tron.draft'); } catch (e) { } if (d) { toast('Đã đăng nhập. Bản đóng góp của bạn vẫn còn đây.'); openContrib(d.base || null, d.kind, d.form); } }
  }
  async function initCommunity() {
    if (CL.enabled) { CM.backend = 'cloud'; CL.on(() => { if (CL.ready) cloudRefresh(); else renderLoginChip(); }); renderLoginChip(); return; }
    if (!(window.claude && window.claude.use)) return;
    CM.backend = 'page';
    try {
      const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
      CM.db = db; CM.user = user;
      if (user) { try { CM.isAdmin = !!(await user.canEdit()); CM.canWrite = await user.can('data.write'); CM.me = await user.id(); } catch (e) { } }
      if (!db) return;
      db.collection('songs').onSnapshot(snap => {
        const o = {}; snap.docs.forEach(d => { const v = d.data(); if (v && v.title && v.text) o[d.id] = v; });
        CM.overlay = o; mergeLib();
      }, () => { });
      db.collection('hidden').onSnapshot(snap => {
        CM.hidden = new Map(snap.docs.map(d => { const v = d.data() || {}; return [d.id, { reason: v.reason || '', at: v.at || '' }]; }));
        mergeLib(); if (!$('#modal').hidden && $('#rv-list')) renderReviewList();
      }, () => { });
      if (CM.isAdmin) db.collection('contrib').where('status', '==', 'pending').onSnapshot(snap => {
        CM.pending = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.at).localeCompare(String(a.at)));
        renderContribBar(); if (!$('#modal').hidden && $('#rv-list')) renderReviewList();
      }, () => { });
      renderContribBar();
    } catch (e) { }
  }
  function renderLoginChip() {
    const el = $('#lib-login'); if (!el) return;
    el.hidden = !CL.enabled;
    if (!CL.enabled) return;
    el.innerHTML = CL.user ? `<span class="small muted">Đăng nhập: <b>${esc(CL.user.name)}</b></span> <button class="link" id="lg-out">Đăng xuất</button>` : `<button class="link" id="lg-in">Đăng nhập để đóng góp</button>`;
  }
  // sign-in sheet: Google on the page, Facebook by redirect; only the providers switched on in Supabase show
  function openLogin(why, draft) {
    if (draft) { try { sessionStorage.setItem('tron.draft', JSON.stringify(draft)); } catch (e) { } }
    const pv = CL.providers || {};
    modal(`<div class="lg"><h3>Đăng nhập TRÒN</h3><p class="muted">${esc(why || 'Đăng nhập để gửi bài và đề xuất sửa hợp âm. Bài bạn gửi được ghi tên bạn và chờ người quản lý kho duyệt.')}</p>
      <div class="lg-btns">${pv.google !== false ? '<div id="lg-google" class="lg-g"></div>' : ''}${pv.facebook ? '<button class="btn lg lg-fb" id="lg-fb">Tiếp tục với Facebook</button>' : ''}</div>
      ${!pv.google && !pv.facebook && Object.keys(pv).length ? '<p class="small dr-b">Chưa bật cách đăng nhập nào. Người quản lý cần bật Google hoặc Facebook trong Supabase.</p>' : ''}
      <p class="small muted">TRÒN chỉ dùng tên và ảnh đại diện của tài khoản để ghi người đóng góp, không đăng gì lên tài khoản của bạn.</p>
      <div class="row" style="justify-content:flex-end"><button class="btn" data-close>Để sau</button></div></div>`);
    if ($('#lg-google')) CL.googleButton($('#lg-google'), err => { if (err) toast('Chưa đăng nhập được: ' + err); else { closeModal(); toast('Đã đăng nhập.'); } });
    if ($('#lg-fb')) $('#lg-fb').onclick = () => CL.oauth('facebook').catch(() => toast('Chưa mở được Facebook. Thử lại sau.'));
  }
  document.addEventListener('click', e => {
    if (e.target.id === 'lg-in') openLogin();
    if (e.target.id === 'lg-out') CL.signOut().then(() => toast('Đã đăng xuất.'));
  });
  function renderContribBar() {
    const b = $('#lib-review'); if (!b) return;
    const n = CM.pending.length + CM.reports.length;
    b.hidden = !CM.isAdmin; b.textContent = CM.reports.length ? `Duyệt (${n})` : CM.pending.length ? `Duyệt đóng góp (${n})` : 'Duyệt đóng góp';
    b.classList.toggle('live', n > 0);
  }
  async function nameOf(id, c) {
    if (!id) return 'Không rõ'; if (id === CM.me) return 'Bạn';
    if (c && c.byName) return c.byName;
    if (CM.backend === 'cloud') return 'Một người đóng góp';
    if (CM.names[id]) return CM.names[id];
    try { const ps = await CM.user.profiles([id]); CM.names[id] = (ps[id] && ps[id].name) || 'Một người đóng góp'; } catch (e) { CM.names[id] = 'Một người đóng góp'; }
    return CM.names[id];
  }
  // a read-only rendering of a ChordPro text, for previews
  function previewHTML(text, max = 80) {
    const doc = TT.parseChordPro(text || ''); let h = '', n = 0;
    for (const b of doc.body) {
      if (n++ > max) { h += '<p class="cm">…</p>'; break; }
      if (b.type === 'section') { h += `<div class="sec">${esc(b.label)}</div>`; continue; }
      if (b.type === 'endsection') continue;
      if (b.type === 'comment') { h += `<p class="cm">${esc(b.text)}</p>`; continue; }
      if (b.type === 'blank') { h += '<div style="height:.4em"></div>'; continue; }
      h += '<div class="ln">' + b.segs.map(sg => { const ok = sg.chord && TT.parseChord(sg.chord), k = kAttr(ok ? sg.chord : null); return `<span class="sg">${sg.chord ? `<span class="ch ${ok ? k.c : ''}" style="${ok ? k.s : ''}">${esc(sg.chord)}</span>` : '<span class="ch"></span>'}<span class="tx">${esc(sg.text) || ' '}</span></span>`; }).join('') + '</div>';
    }
    return h || '<p class="muted small">Chưa có nội dung.</p>';
  }
  function checkText(text) {
    const cp = DBM.chordsOverToChordPro(text, TT.parseChord), all = (cp.match(/\[([^\]\n]+)\]/g) || []).map(x => x.slice(1, -1));
    const good = all.filter(c => TT.parseChord(c)), bad = [...new Set(all.filter(c => !TT.parseChord(c)))];
    return { cp, good, bad, uniq: [...new Set(good)], converted: cp !== text };
  }
  // ChordPro of the open song in its original key, whatever the current transpose, capo or level
  function rawChordPro(s) {
    if (!s.timeline) return s.text || '';
    const keep = { tr: S.tr, capo: S.capo, level: S.level, nota: S.nota }; Object.assign(S, { tr: 0, capo: 0, level: 2, nota: 'name' });
    try { return toChordPro(s).replace(/^\{(title|artist|key|capo|tempo|time):[^}]*\}\n?/gm, '').trim(); } finally { Object.assign(S, keep); }
  }
  const sheetRow = d => [d.id || '', d.title, d.artist, d.cat, d.key, d.bpm, d.time, d.capo, d.text, d.yt || '', [d.license, RIGHTS[d.rights] && RIGHTS[d.rights].tag].filter(Boolean).join(' · '), 'Nháp', d.note || ''];
  function openContrib(base, kind, form) {
    base = base || {}; const isEdit = kind === 'edit';
    if (form) base = { ...base, title: form.title, artist: form.artist, cat: form.cat, key: form.key, capo: form.capo, bpm: form.bpm, time: form.time, ytWatch: form.yt, text: form.text, source: base.source || 'library', id: base.id || form.songId };
    const cats = [...new Set(LIB.map(s => s.cat).filter(Boolean))];
    const text = base.timeline ? rawChordPro(base) : (base.text || '');
    modal(`<div class="cb">
      <h3>${isEdit ? 'Đề xuất sửa bản soạn' : 'Đóng góp bài vào Kho'}</h3>
      <p class="muted small" style="margin-top:0">${isEdit ? `Sửa trực tiếp bản soạn của <b>${esc(base.title)}</b>. Người quản lý kho duyệt xong, bản của bạn thay bản cũ cho mọi người.` : 'Bài được duyệt sẽ hiện trong Kho bài cho mọi người.'} Ô hợp âm nhận cả kiểu <code>[Am]chữ</code> lẫn kiểu dòng hợp âm nằm trên dòng lời.</p>
      <div class="cb-grid">
        <label>Tên bài<input class="input" id="cb-title" maxlength="200" value="${esc(base.title || '')}" placeholder="Bắt buộc"></label>
        <label>Tác giả / Ca sĩ<input class="input" id="cb-artist" maxlength="200" value="${esc(base.source === 'analysis' && base.artist === 'Bản nháp AI' ? '' : base.artist || '')}"></label>
        <label>Thể loại<input class="input" id="cb-cat" list="cb-cats" maxlength="60" value="${esc(base.source === 'library' ? base.cat || '' : '')}" placeholder="Ballad, Bolero, Nhạc trẻ…"><datalist id="cb-cats">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist></label>
        <label class="sm">Tông<input class="input" id="cb-key" maxlength="8" value="${esc(base.key || '')}" placeholder="Am"></label>
        <label class="sm">Capo<input class="input" id="cb-capo" type="number" min="0" max="9" value="${+base.capo || 0}"></label>
        <label class="sm">BPM<input class="input" id="cb-bpm" type="number" min="30" max="260" value="${+base.bpm || 90}"></label>
        <label class="sm">Nhịp<select class="input" id="cb-time">${['4/4', '3/4', '2/4', '6/8', '12/8'].map(t => `<option${(base.time || '4/4') === t ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="wide">Link YouTube (không bắt buộc)<input class="input" id="cb-yt" maxlength="300" value="${esc(base.ytWatch || '')}" placeholder="https://www.youtube.com/watch?v=…" inputmode="url"></label>
      </div>
      <div class="cb-two">
        <label class="cb-ed">Bản soạn<textarea id="cb-text" spellcheck="false" placeholder="[Am]Dòng lời thứ [F]nhất\n[C]Dòng thứ [G]hai">${esc(text)}</textarea></label>
        <div class="cb-pv"><div class="cb-pv-h"><b>Xem trước</b><span id="cb-check" class="small"></span></div><div class="sheet pv" id="cb-preview"></div></div>
      </div>
      <label class="wide">Ghi chú cho người duyệt<input class="input" id="cb-note" maxlength="300" placeholder="${isEdit ? 'Sửa gì, vì sao: ví dụ đoạn điệp khúc là F chứ không phải Dm' : 'Nguồn bản soạn, điệu, ghi chú khác'}"></label>
      <div class="cb-rt"><b>Lời trong bản soạn thuộc loại nào?</b>
        <select class="input" id="cb-rk"><option value="">Chọn một…</option>${Object.entries(RIGHTS).filter(([k]) => k !== 'ugc' || ugcOn()).map(([k, r]) => `<option value="${k}">${esc(r.label)}</option>`).join('')}</select>
        <p class="hint" id="cb-rk-hint"></p>
        <label class="chk cb-ok"><input type="checkbox" id="cb-rights"><span>Tôi chịu trách nhiệm về điều đã khai và đồng ý <a href="#" data-guide="g-banquyen">điều khoản bản quyền</a> của TRÒN.</span></label>
      </div>
      <div class="row wrap" style="justify-content:flex-end;margin-top:14px"><button class="btn" data-close>Huỷ</button><button class="btn primary" id="cb-send">${isEdit ? 'Gửi đề xuất' : 'Gửi đóng góp'}</button></div>
    </div>`);
    let autoChords = false;
    const rkHint = () => {
      const c = checkText($('#cb-text').value), ly = hasLyrics(c.cp), sel = $('#cb-rk'), h = $('#cb-rk-hint');
      // chords-only text picks "Chỉ có hợp âm" by itself; lyrics added later undo that pick
      if (!ly && c.good.length && !sel.value) { sel.value = 'chords'; autoChords = true; }
      else if (ly && autoChords && sel.value === 'chords') { sel.value = ''; autoChords = false; }
      const v = sel.value; let t = '', warn = false;
      if (ly && v === 'chords') { t = 'Bản soạn đang có lời. Chọn đúng loại quyền của lời, hoặc xoá lời chỉ để lại dòng hợp âm.'; warn = true; }
      else if (v === 'folk') t = 'Ghi xuất xứ ở ô Tác giả, ví dụ Dân ca quan họ Bắc Ninh, và giữ đúng lời gốc.';
      else if (v === 'permit') t = 'Ghi ở ô Ghi chú ai đã đồng ý và bằng cách nào, để người duyệt kiểm tra.';
      else if (v === 'ugc') t = 'Bản được duyệt sẽ ghi rõ là cộng đồng đăng để tập đàn. Chủ sở hữu quyền yêu cầu là TRÒN gỡ.';
      else if (ly && !ugcOn()) t = 'Bài có bản quyền hiện chỉ nhận dòng hợp âm, chưa nhận lời.';
      h.textContent = t; h.classList.toggle('warn', warn);
    };
    const upd = () => {
      rkHint();
      const c = checkText($('#cb-text').value);
      $('#cb-preview').innerHTML = previewHTML(c.cp, 60);
      $('#cb-check').innerHTML = c.good.length ? `<span class="ok-b">${c.good.length} hợp âm · ${c.uniq.length} loại</span>${c.converted ? ' · đã đổi từ kiểu hợp âm trên lời' : ''}${c.bad.length ? ` · <span class="dr-b">chưa hiểu: ${esc(c.bad.slice(0, 4).join(', '))}</span>` : ''}` : '<span class="dr-b">Chưa thấy hợp âm nào</span>';
      if (!$('#cb-key').value.trim() && c.good[0]) $('#cb-key').placeholder = TT.parseChord(c.good[0]).minor ? c.good[0].replace(/7|maj7|sus4|sus2/g, '') : c.good[0].replace(/7|maj7|sus4|sus2|m7/g, '');
    };
    if (form && form.rights && RIGHTS[form.rights]) $('#cb-rk').value = form.rights;
    else if (base.rights && RIGHTS[base.rights]) $('#cb-rk').value = base.rights;
    $('#cb-rk').addEventListener('change', () => { autoChords = false; rkHint(); });
    let to = 0; $('#cb-text').addEventListener('input', () => { clearTimeout(to); to = setTimeout(upd, 200); }); upd();
    if (form && form.note) $('#cb-note').value = form.note;
    $('#cb-send').onclick = () => sendContrib(base, kind);
  }
  async function sendContrib(base, kind) {
    const v = id => $(id).value.trim(), c = checkText($('#cb-text').value);
    const title = v('#cb-title');
    if (!title) { $('#cb-title').focus(); return toast('Cần có tên bài.'); }
    if (!c.good.length) { $('#cb-text').focus(); return toast('Bản soạn chưa có hợp âm nào TRÒN đọc được. Ví dụ đúng: [Am]Em đi về'); }
    const rk = $('#cb-rk').value, ly = hasLyrics(c.cp);
    if (!RIGHTS[rk]) { $('#cb-rk').focus(); return toast('Chọn loại quyền của lời trong bản soạn.'); }
    if (ly && rk === 'chords') { $('#cb-rk').focus(); return toast('Bản soạn có lời: chọn đúng loại quyền, hoặc xoá lời chỉ để lại hợp âm.'); }
    if (rk === 'ugc' && !ugcOn()) return toast('Bài có bản quyền hiện chỉ nhận dòng hợp âm.');
    if (rk === 'folk' && !v('#cb-artist')) { $('#cb-artist').focus(); return toast('Ghi xuất xứ dân ca ở ô Tác giả, ví dụ Dân ca Nam Bộ.'); }
    if (!$('#cb-rights').checked) return toast('Hãy tích ô đồng ý điều khoản bản quyền trước khi gửi.');
    const key = v('#cb-key') || $('#cb-key').placeholder || '';
    if (key && !TT.parseChord(key)) { $('#cb-key').focus(); return toast('Tông chưa đúng. Ví dụ: C, Am, F#m, Bb'); }
    const yt = v('#cb-yt'); if (yt && !ytOk(yt)) { $('#cb-yt').focus(); return toast('Link YouTube cần bắt đầu bằng https://www.youtube.com/ hoặc https://youtu.be/'); }
    const d = {
      kind: kind === 'edit' ? 'edit' : 'new', songId: kind === 'edit' ? base.id : DBM.slug(title) + '-' + Date.now().toString(36).slice(-5), baseTitle: kind === 'edit' ? base.title : '',
      title, artist: v('#cb-artist'), cat: v('#cb-cat') || 'Khác', key: TT.parseChord(key) ? key : '', bpm: clamp(+v('#cb-bpm') || 90, 30, 260), time: v('#cb-time'), capo: clamp(+v('#cb-capo') || 0, 0, 9),
      text: c.cp.slice(0, 30000), yt: yt || '', license: kind === 'edit' ? (ly ? String(base.license || '').replace(/ · chỉ hợp âm$/, '') : (base.license || '')) : 'Cộng đồng đóng góp', rights: rk, note: v('#cb-note'), by: CM.me || null, at: new Date().toISOString(), status: 'pending',
    };
    if (CM.backend === 'cloud') {
      if (!CL.user) return openLogin('Đăng nhập để gửi bản này. Bản bạn đang soạn được giữ lại, đăng nhập xong là gửi tiếp được.', { kind, base: base && base.id ? { id: base.id, title: base.title, source: base.source, license: base.license } : null, form: d });
      $('#cb-send').disabled = true; $('#cb-send').textContent = 'Đang gửi…';
      try { await CL.submit(d); closeModal(); toast(kind === 'edit' ? 'Đã gửi đề xuất. Bản sửa hiện cho mọi người sau khi được duyệt.' : 'Đã gửi đóng góp. Bài hiện trong Kho sau khi được duyệt.', 5000); if (CM.isAdmin) cloudRefresh(); }
      catch (e) { $('#cb-send').disabled = false; $('#cb-send').textContent = 'Gửi'; toast(/30 đóng góp/.test(e.message || '') ? e.message : 'Chưa gửi được, thử lại sau ít phút.'); }
      return;
    }
    if (CM.db && CM.canWrite !== false) {
      $('#cb-send').disabled = true; $('#cb-send').textContent = 'Đang gửi…';
      try { await CM.db.collection('contrib').add(d); closeModal(); toast(kind === 'edit' ? 'Đã gửi đề xuất. Bản sửa hiện cho mọi người sau khi được duyệt.' : 'Đã gửi đóng góp. Bài hiện trong Kho sau khi được duyệt.', 5000); return; }
      catch (e) { if (e && e.code === 'quota_exceeded') { $('#cb-send').disabled = false; $('#cb-send').textContent = 'Gửi'; return toast('Kho đóng góp đã đầy, hãy báo người quản lý.'); } CM.canWrite = false; }
    }
    contribFallback(d);
  }
  // no write access here (public link, or tron.vn without a server yet): keep it, and hand over a row for the sheet
  function contribFallback(d) {
    const list = store.get('songs', []);
    const s = { id: 'u' + Date.now(), source: 'user', title: d.title, artist: d.artist, key: d.key || 'C', bpm: d.bpm, time: d.time, capo: d.capo, text: d.text, ytWatch: d.yt || null, saved: Date.now(), contribPending: true };
    list.unshift(s); store.set('songs', list); renderRecents(); if (curView === 'library') renderLibrary();
    const row = sheetRow({ ...d, id: d.songId }).map(x => String(x == null ? '' : x).replace(/\t/g, ' ')).map(x => /[\n"]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x).join('\t');
    modal(`<h3>Đã giữ bản đóng góp của bạn</h3>
      <p>Ở chế độ xem này, trang chưa được quyền ghi thẳng vào kho chung${inViewer ? ' (chỉ người quản lý kho và người được mời làm biên tập mới ghi được)' : ''}. Bản của bạn đã nằm trong <b>Kho bài › Bài của tôi</b>, đánh dấu Chờ gửi.</p>
      <p class="muted small">Để đưa vào kho chung: chép dòng dưới đây và gửi cho người quản lý kho. Họ dán vào một dòng trống của bảng dữ liệu là xong, đúng thứ tự cột.</p>
      <textarea id="cb-row" readonly style="min-height:120px">${esc(row)}</textarea>
      <div class="row wrap" style="justify-content:flex-end;margin-top:12px"><button class="btn" data-close>Đóng</button><button class="btn" id="cb-dl">Tải file .txt</button><button class="btn primary" id="cb-copy">Chép dòng</button></div>`);
    $('#cb-copy').onclick = async () => { try { await navigator.clipboard.writeText(row); toast('Đã chép.'); } catch (e) { $('#cb-row').select(); toast('Bôi đen sẵn rồi, nhấn Ctrl+C (hoặc Cmd+C) để chép.'); } };
    $('#cb-dl').onclick = () => saveText('tron-dong-gop-' + d.songId + '.txt', `{title: ${d.title}}\n{artist: ${d.artist}}\n{key: ${d.key}}\n{tempo: ${d.bpm}}\n{time: ${d.time}}\n${d.capo ? `{capo: ${d.capo}}\n` : ''}\n${d.text}\n\n# Dòng cho bảng dữ liệu (tách bằng Tab):\n${row}\n`);
  }
  // ---- review (owner and editors)
  let rvTab = 'c';
  function openReview(tab) {
    rvTab = tab || (!CM.pending.length && CM.reports.length ? 'r' : 'c');
    modal(`<div class="rv"><div class="row" style="justify-content:space-between;flex-wrap:wrap"><h3 style="margin:0">Duyệt</h3><span class="muted small" id="rv-sub"></span></div>
      <div class="subtabs rv-tabs" id="rv-tabs"><button data-rt="c"></button><button data-rt="r"></button><button data-rt="h"></button></div><div id="rv-list"></div></div>`);
    renderReviewList();
  }
  function renderReviewList() {
    const tabs = $('#rv-tabs'); if (!tabs) return;
    const T = { c: `Đóng góp${CM.pending.length ? ` (${CM.pending.length})` : ''}`, r: `Báo vi phạm${CM.reports.length ? ` (${CM.reports.length})` : ''}`, h: `Bài đã gỡ${CM.hidden.size ? ` (${CM.hidden.size})` : ''}` };
    $$('#rv-tabs button').forEach(b => { b.textContent = T[b.dataset.rt]; b.classList.toggle('on', b.dataset.rt === rvTab); });
    tabs.querySelector('[data-rt="r"]').hidden = CM.backend !== 'cloud';
    $('#rv-sub').textContent = rvTab === 'c' ? 'Duyệt xong, bài hiện ngay trong Kho bài cho mọi người.' : rvTab === 'r' ? 'Yêu cầu gỡ bài từ người giữ quyền. Phản hồi trong 24 giờ.' : 'Bài đang ẩn với mọi người. Hiện lại khi tranh chấp đã giải quyết.';
    if (rvTab === 'r') return renderReportList();
    if (rvTab === 'h') return renderHiddenList();
    renderContribList();
  }
  async function renderContribList() {
    const box = $('#rv-list'); if (!box) return;
    if (!CM.pending.length) { box.innerHTML = '<p class="muted" style="margin:18px 0 4px">Chưa có đóng góp nào chờ duyệt.</p>'; return; }
    box.innerHTML = CM.pending.map(c => {
      const cur = c.kind === 'edit' ? LIB.find(s => s.id === c.songId) : null;
      let diff = '';
      if (cur) { const a = (cur.text || '').split('\n'), b = String(c.text || '').split('\n'); let ch = 0; for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] || '').trim() !== (b[i] || '').trim()) ch++; diff = ` · khác ${ch}/${Math.max(a.length, b.length)} dòng`; }
      return `<div class="rv-item" data-rid="${esc(c.id)}"><div class="rv-h"><div><b>${esc(c.title)}</b> <span class="muted small">${esc(c.artist || '')}</span><div class="small muted">${rightsBadge(c.rights)} ${c.kind === 'edit' ? `Đề xuất sửa “${esc(c.baseTitle || c.songId)}”` : 'Bài mới'} · <span data-who="${esc(c.by || '')}">…</span> · ${esc(fmtAt(c.at))}${diff} · tông ${esc(c.key || '?')} · ${esc(c.time || '4/4')}${c.capo ? ' · capo ' + (+c.capo) : ''} · ${esc(c.cat || '')}</div>${c.note ? `<div class="small rv-note">“${esc(c.note)}”</div>` : ''}</div>
        <div class="row"><button class="btn sm" data-rv="toggle">Xem</button><button class="btn sm" data-rv="no">Từ chối</button><button class="btn sm primary" data-rv="ok">Duyệt</button></div></div>
        <div class="rv-body" hidden><div class="rv-cols">${cur ? `<div><small class="muted">Bản đang dùng</small><div class="sheet pv">${previewHTML(cur.text, 40)}</div></div>` : ''}<div><small class="muted">${cur ? 'Bản đề xuất' : 'Bản soạn'}</small><div class="sheet pv">${previewHTML(c.text, 40)}</div></div></div></div></div>`;
    }).join('');
    $$('#rv-list [data-who]').forEach(async el => { const c = CM.pending.find(x => x.id === el.closest('.rv-item').dataset.rid); el.textContent = await nameOf(el.dataset.who, c); });
  }
  // ---- copyright: takedown requests and hidden songs
  const ROLE = { author: 'Tôi là tác giả', agent: 'Đơn vị được tác giả ủy quyền', other: 'Người khác phát hiện vi phạm' };
  const titleOf = id => { const s = LIB_BASE.find(x => x.id === id) || CM.overlay[id]; if (s) return s.title; const r = KM.idx && KM.idx.rows.find(x => x[0] === id); return r ? r[1] : id; };
  function openReport(song) {
    if (!song) return;
    modal(`<div class="rp-form"><h3 style="margin:0">Báo vi phạm bản quyền</h3>
      <p class="muted small" style="margin:0">Bạn là tác giả hoặc đơn vị giữ quyền của <b>${esc(song.title)}</b> và không đồng ý để bản này xuất hiện trên TRÒN? Gửi yêu cầu, không cần tài khoản. TRÒN phản hồi trong 24 giờ.</p>
      <label>Bạn là<select class="input" id="rp-role">${Object.entries(ROLE).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <label>Họ tên hoặc tên đơn vị<input class="input" id="rp-name" maxlength="120" autocomplete="name"></label>
      <label>Email hoặc số điện thoại để TRÒN phản hồi<input class="input" id="rp-contact" maxlength="160" autocomplete="email"></label>
      <label>Bản này xâm phạm quyền thế nào<textarea class="input" id="rp-detail" maxlength="2000" placeholder="Ví dụ: tôi là tác giả bài hát và chưa cho phép đăng lời. Kèm link giấy chứng nhận hoặc bằng chứng nếu có."></textarea></label>
      <label class="chk"><input type="checkbox" id="rp-true"> Thông tin tôi gửi là đúng sự thật.</label>
      <p class="small muted" style="margin:0">Tên và liên hệ của bạn chỉ dùng để xử lý yêu cầu này.</p>
      <div class="row wrap" style="justify-content:flex-end"><button class="btn" data-close>Huỷ</button><button class="btn primary" id="rp-send">Gửi yêu cầu</button></div></div>`);
    $('#rp-send').onclick = async () => {
      const d = { songId: song.id, title: song.title || '', role: $('#rp-role').value, name: $('#rp-name').value.trim(), contact: $('#rp-contact').value.trim(), detail: $('#rp-detail').value.trim() };
      if (d.name.length < 2) { $('#rp-name').focus(); return toast('Cần họ tên hoặc tên đơn vị.'); }
      if (d.contact.length < 5) { $('#rp-contact').focus(); return toast('Cần email hoặc số điện thoại để TRÒN phản hồi.'); }
      if (d.detail.length < 10) { $('#rp-detail').focus(); return toast('Mô tả ngắn vì sao bản này xâm phạm quyền.'); }
      if (!$('#rp-true').checked) return toast('Hãy tích ô cam đoan thông tin là đúng.');
      if (CM.backend === 'cloud') {
        $('#rp-send').disabled = true; $('#rp-send').textContent = 'Đang gửi…';
        try { await CL.report(d); closeModal(); toast('Đã nhận yêu cầu. TRÒN phản hồi trong 24 giờ qua liên hệ bạn để lại.', 5000); if (CM.isAdmin) cloudRefresh(); }
        catch (e) { $('#rp-send').disabled = false; $('#rp-send').textContent = 'Gửi yêu cầu'; toast(/quá nhiều/.test((e && e.message) || '') ? e.message : 'Chưa gửi được, thử lại sau ít phút.'); }
        return;
      }
      // no server behind this page (Claude viewer): hand over a ready-made message
      const mail = String((window.TRON_CONFIG || {}).contactEmail || ''), okMail = /^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/i.test(mail);
      const body = `Yêu cầu gỡ bài trên TRÒN\nBài: ${d.title} (mã ${d.songId})\nNgười gửi: ${d.name} (${ROLE[d.role]})\nLiên hệ: ${d.contact}\nNội dung: ${d.detail}`;
      modal(`<h3>Gửi yêu cầu cho TRÒN</h3><p class="muted small">Trang này chưa nối máy chủ nhận yêu cầu. ${okMail ? `Chép nội dung dưới đây và gửi tới <b>${esc(mail)}</b>.` : 'Chép nội dung dưới đây và gửi cho người quản lý TRÒN.'}</p><textarea readonly id="rp-body">${esc(body)}</textarea>
        <div class="row wrap" style="justify-content:flex-end;margin-top:10px"><button class="btn" data-close>Đóng</button>${okMail ? `<a class="btn" href="mailto:${mail}?subject=${encodeURIComponent('Yêu cầu gỡ bài trên TRÒN')}">Mở email</a>` : ''}<button class="btn primary" id="rp-copy">Chép nội dung</button></div>`);
      $('#rp-copy').onclick = async () => { try { await navigator.clipboard.writeText(body); toast('Đã chép nội dung.'); } catch (e) { $('#rp-body').select(); } };
    };
  }
  function openHide(song) {
    modal(`<h3>Gỡ “${esc(song.title)}” khỏi Kho bài?</h3><p class="muted small">Bài bị ẩn với mọi người, ở cả Kho TRÒN lẫn Kho mở. Bạn hiện lại được trong Duyệt › Bài đã gỡ.</p>
      <label class="wide">Lý do<input class="input" id="hd-reason" maxlength="300" placeholder="Ví dụ: tác giả yêu cầu gỡ ngày ${new Date().toLocaleDateString('vi-VN')}"></label>
      <div class="row wrap" style="justify-content:flex-end;margin-top:12px"><button class="btn" data-close>Huỷ</button><button class="btn primary" id="hd-ok">Gỡ bài</button></div>`);
    $('#hd-ok').onclick = async () => { $('#hd-ok').disabled = true; try { await hideSong(song.id, $('#hd-reason').value.trim()); closeModal(); toast(`Đã gỡ “${song.title}” khỏi Kho.`); go('library'); } catch (e) { $('#hd-ok').disabled = false; toast('Chưa gỡ được, thử lại sau ít phút.'); } };
  }
  async function hideSong(id, reason, reportId) {
    if (CM.backend === 'cloud') { await CL.hide(id, reason, reportId); await cloudRefresh(); return; }
    await CM.db.doc('hidden/' + id).set({ reason: reason || '', at: new Date().toISOString(), by: CM.me || null });
    CM.hidden.set(id, { reason: reason || '', at: new Date().toISOString() }); mergeLib();
  }
  async function unhideSong(id) {
    if (CM.backend === 'cloud') { await CL.unhide(id); await cloudRefresh(); return; }
    await CM.db.doc('hidden/' + id).delete(); CM.hidden.delete(id); mergeLib();
  }
  function renderReportList() {
    const box = $('#rv-list'); if (!box) return;
    if (!CM.reports.length) { box.innerHTML = '<p class="muted" style="margin:18px 0 4px">Chưa có yêu cầu gỡ bài nào.</p>'; return; }
    box.innerHTML = CM.reports.map(r => `<div class="rv-item rp-item" data-rpid="${esc(r.id)}"><div class="rv-h"><div><b>${esc(r.song_title || titleOf(r.song_id))}</b> <span class="muted small">${esc(r.song_id)}</span>
      <div class="small muted">${esc(ROLE[r.role] || r.role)} · ${esc(r.name)} · ${esc(r.contact)} · ${esc(fmtAt(r.created_at))}${CM.hidden.has(r.song_id) ? ' · <b>đang ẩn</b>' : ''}</div><p class="rp-detail">${esc(r.detail)}</p></div>
      <div class="row"><button class="btn sm" data-rp="open">Mở bài</button><button class="btn sm" data-rp="no">Bác bỏ</button><button class="btn sm primary" data-rp="hide">${CM.hidden.has(r.song_id) ? 'Đã ẩn, đóng yêu cầu' : 'Ẩn bài'}</button></div></div></div>`).join('');
  }
  function renderHiddenList() {
    const box = $('#rv-list'); if (!box) return;
    if (!CM.hidden.size) { box.innerHTML = '<p class="muted" style="margin:18px 0 4px">Chưa gỡ bài nào.</p>'; return; }
    box.innerHTML = [...CM.hidden.entries()].map(([id, h]) => `<div class="hd-item"><div><b>${esc(titleOf(id))}</b> <span class="muted small">${esc(id)}</span><div class="small muted">${esc(h.reason || 'Không ghi lý do')}${h.at ? ' · ' + esc(fmtAt(h.at)) : ''}</div></div><button class="btn sm" data-hd="${esc(id)}">Hiện lại</button></div>`).join('');
  }
  document.addEventListener('click', async e => {
    if (e.target.id === 'ft-report') return openReport(S.song);
    const t = e.target.closest('#rv-tabs [data-rt]'); if (t) { rvTab = t.dataset.rt; return renderReviewList(); }
    const hd = e.target.closest('[data-hd]');
    if (hd) { hd.disabled = true; try { await unhideSong(hd.dataset.hd); toast('Đã hiện lại bài.'); renderReviewList(); } catch (err) { hd.disabled = false; toast('Chưa lưu được, thử lại sau ít phút.'); } return; }
    const rb = e.target.closest('[data-rp]'); if (!rb) return;
    const r = CM.reports.find(x => x.id === rb.closest('.rp-item').dataset.rpid); if (!r) return;
    if (rb.dataset.rp === 'open') { closeModal(); const own = LIB.find(s => s.id === r.song_id); if (own) return openSong(JSON.parse(JSON.stringify(own))); return openKho(r.song_id); }
    rb.disabled = true;
    try {
      if (rb.dataset.rp === 'hide') { if (!CM.hidden.has(r.song_id)) await CL.hide(r.song_id, `Yêu cầu gỡ của ${r.name}`, r.id); await CL.setReport(r.id, 'hidden'); toast('Đã ẩn bài và đóng yêu cầu. Nhớ phản hồi người gửi.'); }
      else { await CL.setReport(r.id, 'rejected'); toast('Đã bác bỏ yêu cầu. Nhớ phản hồi người gửi lý do.'); }
      await cloudRefresh();
    } catch (err) { rb.disabled = false; toast('Chưa lưu được, thử lại sau ít phút.'); }
  });
  document.addEventListener('click', async e => {
    if (e.target.id === 'lib-contrib') return openContrib(null, 'new');
    if (e.target.id === 'lib-review') return openReview();
    const b = e.target.closest('[data-rv]'); if (!b) return;
    const it = b.closest('.rv-item'), c = CM.pending.find(x => x.id === it.dataset.rid); if (!c) return;
    if (b.dataset.rv === 'toggle') { const body = it.querySelector('.rv-body'); body.hidden = !body.hidden; b.textContent = body.hidden ? 'Xem' : 'Thu gọn'; return; }
    b.disabled = true;
    try {
      if (CM.backend === 'cloud') {
        if (b.dataset.rv === 'ok') { await CL.approve(c.raw); toast(`Đã duyệt “${c.title}”.`); } else { await CL.reject(c.raw); toast('Đã từ chối.'); }
        await cloudRefresh(); return;
      }
      if (b.dataset.rv === 'ok') {
        const song = { title: c.title, artist: c.artist || '', cat: c.cat || 'Khác', key: c.key || '', bpm: +c.bpm || 90, time: c.time || '4/4', capo: +c.capo || 0, text: c.text, yt: c.yt || '', license: c.license || '', rights: c.rights || '', by: c.by || null, at: c.at, approvedBy: CM.me || null, approvedAt: new Date().toISOString(), from: c.id };
        await CM.db.doc('songs/' + c.songId).set(song);
        await CM.db.doc('contrib/' + c.id).update({ status: 'approved', reviewedBy: CM.me || null, reviewedAt: new Date().toISOString() });
        toast(`Đã duyệt “${c.title}”.`);
      } else {
        await CM.db.doc('contrib/' + c.id).update({ status: 'rejected', reviewedBy: CM.me || null, reviewedAt: new Date().toISOString() });
        toast('Đã từ chối.');
      }
    } catch (err) { b.disabled = false; toast('Chưa lưu được, thử lại sau ít phút.'); }
  });

  // ======================================================================
  // TUNER
  // ======================================================================
  const PRESETS = [
    { g: 'Guitar', inst: 'Guitar 6 dây', n: 'Chuẩn', s: [40, 45, 50, 55, 59, 64] }, { g: 'Guitar', inst: 'Guitar 6 dây', n: 'Drop D', s: [38, 45, 50, 55, 59, 64] },
    { g: 'Guitar', inst: 'Guitar 6 dây', n: 'Hạ nửa cung', s: [39, 44, 49, 54, 58, 63], flat: true }, { g: 'Guitar', inst: 'Guitar 6 dây', n: 'Open G', s: [38, 43, 50, 55, 59, 62] },
    { g: 'Guitar', inst: 'Guitar 6 dây', n: 'DADGAD', s: [38, 45, 50, 55, 57, 62] }, { g: 'Ukulele', inst: 'Ukulele', n: 'Chuẩn', s: [67, 60, 64, 69] }, { g: 'Ukulele', inst: 'Ukulele', n: 'Low G', s: [55, 60, 64, 69] },
    { g: 'Ukulele', inst: 'Ukulele', n: 'Baritone', s: [50, 55, 59, 64] }, { g: 'Bass', inst: 'Bass 4 dây', n: 'Chuẩn', s: [28, 33, 38, 43] }, { g: 'Bass', inst: 'Bass 5 dây', n: 'Chuẩn', s: [23, 28, 33, 38, 43] },
    { g: 'Violin', inst: 'Violin', n: 'Chuẩn', s: [55, 62, 69, 76] }, { g: 'Tự do', inst: 'Mọi nốt', n: 'Chromatic', s: [] },
  ];
  const T = { on: false, preset: 0, target: null, hist: [], trace: [], done: new Set(), hold: 0, holdT: null, lastSig: 0, cs: null, auto: true, cand: null, candN: 0 };
  const pName = (m, flat) => (flat ? TT.FLAT : TT.SHARP)[((m % 12) + 12) % 12];
  const noteName = (m, flat) => pName(m, flat) + (Math.floor(m / 12) - 1);
  const presetNotes = p => p.s.map(m => pName(m, p.flat)).join(' ');
  // instrument menu, drawn by the app: the system dropdown painted light text on a light list inside this dark card
  $('#t-menu').innerHTML = [...new Set(PRESETS.map(p => p.g))].map(g => `<div class="tn-group"><h3>${esc(g)}</h3><div>${PRESETS.map((p, i) => p.g !== g ? '' : `<button type="button" class="tn-opt" data-i="${i}" aria-pressed="false"><b>${esc(g === 'Guitar' || g === 'Ukulele' ? p.n : p.inst)}</b><small>${p.s.length ? esc(presetNotes(p)) : 'Gảy nốt bất kỳ'}</small></button>`).join('')}</div></div>`).join('');
  function tunerMenu(open, focus) {
    const m = $('#t-menu'), b = $('#t-pick');
    m.hidden = !open; b.setAttribute('aria-expanded', open);
    if (open) { m.style.top = (b.offsetTop + b.offsetHeight + 8) + 'px'; m.querySelector('[aria-pressed=true]').focus(); }
    else if (focus) b.focus();
  }
  $('#t-pick').addEventListener('click', () => tunerMenu($('#t-menu').hidden));
  $('#t-menu').addEventListener('click', e => { const b = e.target.closest('.tn-opt'); if (!b) return; setPreset(+b.dataset.i); tunerMenu(false, true); });
  document.addEventListener('click', e => { if (!$('#t-menu').hidden && !e.target.closest('#t-menu,#t-pick')) tunerMenu(false); });
  $('#tn').addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#t-menu').hidden) { e.stopPropagation(); tunerMenu(false, true); } });
  function setPreset(i) {
    T.preset = i; T.target = null; T.done.clear(); T.trace = []; T.cand = null;
    const p = PRESETS[i];
    $$('#t-menu .tn-opt').forEach(b => b.setAttribute('aria-pressed', +b.dataset.i === i));
    $('#t-inst').textContent = p.inst; $('#t-kind').textContent = p.n + (p.s.length ? ' · ' + presetNotes(p) : ' · gảy nốt bất kỳ');
    $('#t-auto').closest('.tn-auto').hidden = !p.s.length;
    $('#t-tip').textContent = p.s.length ? 'Tự động: TRÒN tự biết bạn đang gảy dây nào. Tắt Tự động rồi chạm một trục để khóa vào dây đó. Kim lệch trái là dây đang thấp, vặn căng lên; lệch phải là cao, nới ra. Dây chuẩn khi kim nằm giữa vạch và chuyển xanh.' : 'Gảy nốt bất kỳ, TRÒN báo tên nốt và độ lệch. Kim lệch trái là thấp, lệch phải là cao; chuyển xanh là chuẩn.';
    drawHead(); drawDone(); resetMeter();
  }
  $('#t-auto').addEventListener('change', e => { T.auto = e.target.checked; if (T.auto) T.target = null; drawHead(); });

  // the head of the instrument: pegs on both sides, strings to the nut; low strings sit nearest the nut on the left
  const HEAD_W = 400, HEAD_H = 330;
  function headLayout(n) {
    const L = Math.ceil(n / 2), R = n - L, pos = [];
    const ys = k => Array.from({ length: k }, (_, j) => k === 1 ? 170 : 250 - j * (k === 2 ? 110 : 160 / (k - 1)));
    const yl = ys(L), yr = ys(R);
    for (let i = 0; i < n; i++) {
      if (i < L) pos.push({ side: 'l', x: 158, y: yl[i] });
      else pos.push({ side: 'r', x: 242, y: yr[n - 1 - i] });
    }
    return pos;
  }
  function drawHead(active, ok) {
    const p = PRESETS[T.preset], el = $('#t-head');
    if (!p.s.length) { el.innerHTML = ''; el.hidden = true; return; }
    el.hidden = false;
    const n = p.s.length, pos = headLayout(n), nutY = 304, nx = i => 166 + i * (68 / (n - 1));
    const lock = !T.auto && T.target != null;
    let svg = `<svg viewBox="0 0 ${HEAD_W} ${HEAD_H}" aria-hidden="true"><defs>
      <linearGradient id="tnWood" x1="0" x2="1"><stop offset="0" stop-color="#5A2A16"/><stop offset=".5" stop-color="#8A4424"/><stop offset="1" stop-color="#5A2A16"/></linearGradient>
      <linearGradient id="tnMetal" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#F4F1EC"/><stop offset=".45" stop-color="#A9A39B"/><stop offset=".55" stop-color="#7F7972"/><stop offset="1" stop-color="#E6E1DA"/></linearGradient>
      <radialGradient id="tnPost"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".6" stop-color="#C9C3BB"/><stop offset="1" stop-color="#6F6962"/></radialGradient></defs>`;
    svg += `<path d="M150,${nutY} C142,256 122,196 118,130 L116,70 C132,50 162,38 182,22 Q200,8 218,22 C238,38 268,50 284,70 L282,130 C278,196 258,256 250,${nutY} Z" fill="url(#tnWood)" stroke="#E9DCC6" stroke-width="3"/>`;
    svg += `<path d="M156,${nutY - 6} C150,258 132,200 128,134 L127,78 C142,61 168,50 186,36 Q200,25 214,36 C232,50 258,61 273,78 L272,134 C268,200 250,258 244,${nutY - 6}" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="1.5"/>`;
    svg += `<rect x="146" y="${nutY + 6}" width="108" height="30" fill="#2A1A12"/>`;
    // keys and shafts
    pos.forEach((q, i) => {
      const m = p.s[i], isAct = active != null ? active === i : (lock && T.target === m), isOk = T.done.has(i) || (isAct && ok);
      const kx = q.side === 'l' ? 58 : 284, sx0 = q.side === 'l' ? 116 : 284, sx1 = q.side === 'l' ? 104 : 296;
      const col = isOk ? 'var(--ok)' : isAct ? 'var(--accent)' : null;
      svg += `<rect x="${Math.min(sx0, sx1)}" y="${q.y - 4}" width="${Math.abs(sx1 - sx0) + (q.side === 'l' ? 0 : 0)}" height="8" fill="url(#tnMetal)"/>`;
      svg += `<g class="tn-key${isAct ? ' act' : ''}${isOk ? ' ok' : ''}" style="transform-origin:${q.side === 'l' ? kx + 46 : kx + 12}px ${q.y}px"><rect x="${kx}" y="${q.y - 25}" width="58" height="50" rx="22" fill="${col || 'url(#tnMetal)'}" stroke="rgba(0,0,0,.35)" stroke-width="1.5"/>
        <rect x="${kx + 10}" y="${q.y - 17}" width="16" height="34" rx="8" fill="rgba(255,255,255,${col ? .28 : .55})"/></g>`;
      svg += `<circle cx="${q.x}" cy="${q.y}" r="11" fill="url(#tnPost)" stroke="rgba(0,0,0,.4)"/><circle cx="${q.x}" cy="${q.y}" r="3.2" fill="#4A4540"/>`;
    });
    // strings
    pos.forEach((q, i) => {
      const isAct = active != null ? active === i : (lock && T.target === p.s[i]), isOk = T.done.has(i) || (isAct && ok);
      const w = (2.9 - 1.7 * i / Math.max(1, n - 1)).toFixed(2);
      svg += `<line x1="${q.x}" y1="${q.y}" x2="${nx(i)}" y2="${nutY}" stroke="${isOk ? 'var(--ok)' : isAct ? 'var(--accent)' : '#D8D2CA'}" stroke-width="${isAct ? +w + 1 : w}" stroke-linecap="round"${isAct ? ' class="tn-str act"' : ''}/>`;
      svg += `<line x1="${nx(i)}" y1="${nutY}" x2="${nx(i)}" y2="${HEAD_H}" stroke="${isOk ? 'var(--ok)' : isAct ? 'var(--accent)' : '#CFC8BF'}" stroke-width="${w}"/>`;
    });
    svg += `<rect x="146" y="${nutY - 3}" width="108" height="9" rx="2" fill="#F2E9D8"/></svg>`;
    const btns = pos.map((q, i) => {
      const m = p.s[i], isAct = active != null ? active === i : (lock && T.target === m), isOk = T.done.has(i) || (isAct && ok);
      const left = (q.side === 'l' ? 26 : HEAD_W - 26) / HEAD_W * 100, top = q.y / HEAD_H * 100;
      return `<button class="tn-peg${isAct ? ' act' : ''}${isOk ? ' ok' : ''}${lock && T.target === m ? ' lock' : ''}" data-i="${i}" data-m="${m}" style="left:${left}%;top:${top}%;--h:${HUE(m)}" aria-label="Dây ${n - i}, nốt ${noteName(m, p.flat)}${T.done.has(i) ? ', đã chuẩn' : ''}"><b>${pName(m, p.flat)}</b><small>${noteName(m, p.flat).replace(/^[A-G][#b]?/, '')}</small>${T.done.has(i) ? '<svg class="tn-tick" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>' : ''}</button>`;
    }).join('');
    el.innerHTML = `<div class="tn-head-in">${svg}${btns}</div>`;
  }
  function drawDone() {
    const p = PRESETS[T.preset], n = p.s.length, d = T.done.size;
    $('#t-done').innerHTML = !n ? '' : d === n ? `<b class="ok">Cả ${n} dây đã chuẩn.</b> Đàn thôi!` : d ? `Đã chuẩn <b>${d}/${n}</b> dây` : '';
  }
  $('#t-head').addEventListener('click', e => {
    const b = e.target.closest('.tn-peg'); if (!b) return; const m = +b.dataset.m;
    if (T.auto || T.target !== m) { T.auto = false; $('#t-auto').checked = false; T.target = m; }
    else { T.target = null; T.auto = true; $('#t-auto').checked = true; }
    drawHead();
    if (T.target != null) { $('#t-note').textContent = pName(m, PRESETS[T.preset].flat); const k = kPc(m); $('#t-note').className = 'tn-note ' + k.c; $('#t-note').style.cssText = k.s; }
    if ($('#t-ref').checked) { const a4 = +$('#t-a4').value || 440; const c = ac(), o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = a4 * Math.pow(2, (m - 69) / 12); g.gain.setValueAtTime(0.25, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 2); o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + 2); }
  });

  // the pitch trace: newest reading at the top, history drifts down and fades
  const TRACE_SEC = 3.2, CENTS_SPAN = 50, OK_CENTS = 4;
  function resetMeter() {
    $('#t-bubble').hidden = true; $('#t-meter').classList.remove('ok', 'live');
    $('#t-cents').textContent = T.on ? 'Gảy một dây và để dây ngân' : 'Bật micro rồi gảy một dây'; $('#t-cents').className = 'tn-hint';
    drawTrace();
  }
  function drawTrace() {
    const cv = $('#t-trace'); if (!cv) return;
    const r = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    if (!r.width) return;
    if (cv.width !== Math.round(r.width * dpr) || cv.height !== Math.round(r.height * dpr)) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
    const g = cv.getContext('2d'), W = r.width, H = r.height, top = 64, now = performance.now() / 1000;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const half = W / 2 - 30, X = c => W / 2 + clamp(c, -CENTS_SPAN, CENTS_SPAN) / CENTS_SPAN * half, Y = t => top + (now - t) * ((H - top - 60) / TRACE_SEC);
    // in-tune band
    g.fillStyle = 'rgba(76,199,154,.10)'; g.fillRect(X(-OK_CENTS), 0, X(OK_CENTS) - X(-OK_CENTS), H);
    g.lineWidth = 3; g.lineCap = 'round'; g.lineJoin = 'round';
    const pts = T.trace;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i]; if (a.c == null || b.c == null || b.t - a.t > 0.25) continue;
      const age = (now - b.t) / TRACE_SEC; if (age > 1) continue;
      const okSeg = Math.abs(b.c) <= OK_CENTS;
      g.strokeStyle = okSeg ? `rgba(76,199,154,${(1 - age).toFixed(3)})` : `rgba(255,106,69,${(1 - age).toFixed(3)})`;
      g.beginPath(); g.moveTo(X(a.c), Y(a.t)); g.lineTo(X(b.c), Y(b.t)); g.stroke();
    }
    return { X, top };
  }
  function chime() {
    try { const c = ac(), o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = 1318.5; g.gain.setValueAtTime(0.0001, c.currentTime); g.gain.exponentialRampToValueAtTime(0.12, c.currentTime + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.45); o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + 0.5); } catch (e) { }
    try { navigator.vibrate && navigator.vibrate(25); } catch (e) { }
  }
  function yin(buf, sr) {
    const N = buf.length, half = Math.floor(N / 2), d = new Float32Array(half);
    let rms = 0; for (let i = 0; i < N; i++) rms += buf[i] * buf[i]; rms = Math.sqrt(rms / N); if (rms < 0.008) return null;
    for (let tau = 1; tau < half; tau++) { let s = 0; for (let i = 0; i < half; i++) { const x = buf[i] - buf[i + tau]; s += x * x; } d[tau] = s; }
    let run = 0; d[0] = 1; for (let tau = 1; tau < half; tau++) { run += d[tau]; d[tau] = d[tau] * tau / (run || 1); }
    const minTau = Math.floor(sr / 1400), maxTau = Math.min(half - 2, Math.floor(sr / 27));
    let tau = -1; for (let t = minTau; t < maxTau; t++) if (d[t] < 0.12) { while (t + 1 < maxTau && d[t + 1] < d[t]) t++; tau = t; break; }
    if (tau < 0) return null;
    const a = d[tau - 1], b = d[tau], c = d[tau + 1]; const p = tau + 0.5 * (a - c) / (a - 2 * b + c || 1e-9);
    return sr / p;
  }
  function tunerFrame(f, sr) {
    const now = performance.now() / 1000, p = PRESETS[T.preset];
    if (!f) {
      if (now - T.lastSig > 0.25) T.trace.push({ t: now, c: null });
      if (now - T.lastSig > 1.4 && T.cs != null) { T.cs = null; T.hold = 0; resetMeter(); drawHead(); }
      return;
    }
    T.hist.push(f); if (T.hist.length > 5) T.hist.shift();
    const fm = [...T.hist].sort((x, y) => x - y)[Math.floor(T.hist.length / 2)];
    const a4 = +$('#t-a4').value || 440, midiF = 69 + 12 * Math.log2(fm / a4);
    let target = Math.round(midiF);
    if (!T.auto && T.target != null) target = T.target;
    else if (p.s.length) {
      const near = p.s.reduce((b, m) => Math.abs(m - midiF) < Math.abs(b - midiF) ? m : b, p.s[0]);
      // switch string only after it wins three frames in a row, so the needle does not jump between neighbours
      if (T.target == null || near === T.target) { T.target = near; T.candN = 0; }
      else if (T.cand === near) { if (++T.candN >= 3) { T.target = near; T.candN = 0; T.cs = null; } }
      else { T.cand = near; T.candN = 1; }
      target = T.target;
    }
    const raw = (midiF - target) * 100;
    if (Math.abs(raw) > 300) return; // a different note altogether, wait for the string
    T.lastSig = now;
    T.cs = T.cs == null ? raw : T.cs + 0.35 * (raw - T.cs);
    const cents = Math.round(T.cs), ok = Math.abs(cents) <= OK_CENTS;
    T.trace.push({ t: now, c: T.cs }); while (T.trace.length && now - T.trace[0].t > TRACE_SEC) T.trace.shift();
    const idx = p.s.indexOf(target);
    if (ok) { if (T.holdT !== target) { T.holdT = target; T.hold = now; } else if (idx >= 0 && !T.done.has(idx) && now - T.hold > 0.6) { T.done.add(idx); chime(); drawDone(); } }
    else T.holdT = null;
    // readouts
    const nt = $('#t-note'); nt.innerHTML = esc(pName(target, p.flat)) + `<sub>${Math.floor(target / 12) - 1}</sub>`; { const k = kPc(target); nt.className = 'tn-note ' + k.c; nt.style.cssText = k.s; }
    $('#t-freq').textContent = fm.toFixed(1) + ' Hz · cần ' + (a4 * Math.pow(2, (target - 69) / 12)).toFixed(1) + ' Hz';
    const meter = $('#t-meter'); meter.classList.add('live'); meter.classList.toggle('ok', ok);
    const tr = drawTrace();
    const bub = $('#t-bubble'); bub.hidden = false; $('#t-cval').textContent = ok ? '✓' : (cents > 0 ? '+' : '') + cents;
    if (tr) { bub.style.left = tr.X(T.cs) + 'px'; }
    const hint = $('#t-cents');
    hint.textContent = ok ? 'Chuẩn rồi' : cents < 0 ? (cents < -25 ? 'Thấp nhiều, vặn căng lên' : 'Vặn căng lên chút') : (cents > 25 ? 'Cao nhiều, nới dây ra' : 'Nới ra chút');
    hint.className = 'tn-hint ' + (ok ? 'ok' : cents < 0 ? 'lo' : 'hi');
    hint.style.left = tr ? tr.X(T.cs) + 'px' : '50%';
    drawHead(idx >= 0 ? idx : undefined, ok);
  }
  $('#t-start').addEventListener('click', async () => {
    if (T.on) { stopTuner(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const c = ac(), src = c.createMediaStreamSource(stream), an = c.createAnalyser(); an.fftSize = 4096; src.connect(an);
      T.on = true; T.stream = stream; T.an = an; T.buf = new Float32Array(an.fftSize); T.lastSig = 0; T.cs = null;
      $('#t-start').innerHTML = '<svg class="ic"><use href="#i-mic"/></svg>Tắt micro'; $('#t-start').classList.remove('primary');
      resetMeter();
      let last = 0;
      const loop = ts => {
        if (!T.on) return;
        if (ts - last > 30) { last = ts; T.an.getFloatTimeDomainData(T.buf); tunerFrame(yin(T.buf, c.sampleRate), c.sampleRate); }
        else drawTrace();
        T.raf = requestAnimationFrame(loop);
      };
      T.raf = requestAnimationFrame(loop);
    } catch (e) { toast('Không mở được micro. Hãy cho phép quyền micro, hoặc mở TRÒN trong tab riêng.', 4500); }
  });
  function stopTuner() { if (!T.on) return; T.on = false; cancelAnimationFrame(T.raf); T.stream.getTracks().forEach(t => t.stop()); $('#t-start').innerHTML = '<svg class="ic"><use href="#i-mic"/></svg>Bật micro'; $('#t-start').classList.add('primary'); T.cs = null; resetMeter(); drawHead(); }
  setPreset(0);
  window.addEventListener('resize', () => { if (curView === 'tuner') drawTrace(); });

  // ======================================================================
  // METRONOME
  // ======================================================================
  const M = { bpm: 90, on: false, beat: 0, sub: 0, next: 0, timer: 0, taps: [] };
  const tempoName = b => b < 60 ? 'Largo' : b < 76 ? 'Adagio' : b < 108 ? 'Andante' : b < 120 ? 'Moderato' : b < 156 ? 'Allegro' : b < 176 ? 'Vivace' : 'Presto';
  function setBpm(b) { M.bpm = clamp(Math.round(b), 30, 240); $('#m-bpm').textContent = M.bpm; $('#m-slider').value = M.bpm; $('#m-name').textContent = tempoName(M.bpm); }
  function drawDots() { const n = +$('#m-sig').value; $('#m-dots').innerHTML = Array.from({ length: n }, (_, i) => `<i class="${i === 0 ? 'acc' : ''}"></i>`).join(''); }
  function clickAt(t, kind) {
    const c = ac(), o = c.createOscillator(), g = c.createGain();
    o.frequency.value = kind === 0 ? 1600 : kind === 1 ? 1000 : 700; o.type = 'square';
    g.gain.setValueAtTime(kind === 2 ? 0.08 : 0.22, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + 0.05);
  }
  function schedule() {
    const c = ac(), n = +$('#m-sig').value, sub = +$('#m-sub').value;
    while (M.next < c.currentTime + 0.12) {
      const kind = M.sub === 0 ? (M.beat === 0 ? 0 : 1) : 2;
      clickAt(M.next, kind);
      if (M.sub === 0) { const b = M.beat, when = (M.next - c.currentTime) * 1000; setTimeout(() => { $$('#m-dots i').forEach((d, i) => d.classList.toggle('on', i === b)); }, Math.max(0, when)); }
      M.sub++; if (M.sub >= sub) { M.sub = 0; M.beat = (M.beat + 1) % n; }
      M.next += 60 / M.bpm / sub;
    }
  }
  function toggleMetro() {
    if (M.on) { M.on = false; clearInterval(M.timer); $('#m-start').textContent = 'Bắt đầu'; $$('#m-dots i').forEach(d => d.classList.remove('on')); return; }
    M.on = true; M.beat = 0; M.sub = 0; M.next = ac().currentTime + 0.06; M.timer = setInterval(schedule, 25); schedule(); $('#m-start').textContent = 'Dừng';
  }
  $('#m-start').addEventListener('click', toggleMetro);
  $('#m-slider').addEventListener('input', e => setBpm(+e.target.value));
  $$('[data-m]').forEach(b => b.addEventListener('click', () => setBpm(M.bpm + +b.dataset.m)));
  $('#m-sig').addEventListener('change', () => { drawDots(); M.beat = 0; });
  $('#m-tap').addEventListener('click', () => {
    const now = performance.now(); M.taps = M.taps.filter(t => now - t < 2500); M.taps.push(now);
    if (M.taps.length >= 3) { const d = []; for (let i = 1; i < M.taps.length; i++) d.push(M.taps[i] - M.taps[i - 1]); setBpm(60000 / (d.reduce((a, b) => a + b) / d.length)); }
  });

  // ======================================================================
  // THEORY
  // ======================================================================
  const TH = { tab: 'chord', root: 0, type: '', scaleRoot: 0, scale: 'major', key: 0, minor: false, find: new Set() };
  $('#th-tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) renderTheory(b.dataset.v); });
  const rootPicker = (cur, attr, flats) => `<div class="picker">${TT.SHARP.map((n, i) => `<button data-${attr}="${i}" style="--h:${HUE(i)}" class="k${i === cur ? ' on' : ''}">${flats && n.length > 1 ? TT.FLAT[i] : n}</button>`).join('')}</div>`;
  function notesRow(pcs, rootPc, flats) { return `<div class="notes">${pcs.map(pc => `<span style="--h:${HUE(pc)}" class="k${pc === rootPc ? ' root' : ''}"><b>${(flats ? TT.FLAT : TT.SHARP)[pc]}</b><small>${(flats ? TT.SOLFEGE_FLAT : TT.SOLFEGE)[pc]}</small></span>`).join('')}</div>`; }
  const dchord = (d, flats) => { const nm = TT.name(d.root, d.suffix, -1, flats), k = kAttr(nm); return `<button data-ch="${d.root}|${d.suffix}" class="${k.c}" style="${k.s}"><b>${esc(nm)}</b><small>${d.roman}</small></button>`; };
  function renderTheory(tab) {
    TH.tab = tab; $$('#th-tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === tab));
    const body = $('#th-body');
    if (tab === 'chord') {
      const nm = TT.name(TH.root, TH.type, -1, false), p = TT.parseChord(nm), flats = [1, 3, 8, 10].includes(TH.root) && TH.type !== '' ? true : TT.prefersFlats(TH.root, p.minor);
      const shown = TT.name(TH.root, TH.type, -1, flats);
      const pcs = p.type.iv.map(iv => (TH.root + iv) % 12), pn = TT.pianoNotes(nm);
      body.innerHTML = `<div class="th-grid"><div class="card"><label class="lbl">Nốt gốc</label>${rootPicker(TH.root, 'r')}<label class="lbl">Loại hợp âm</label><div class="picker">${TT.TYPES.map(t => `<button data-t="${t.s}" class="${t.s === TH.type ? 'on' : ''}">${t.s || 'trưởng'}</button>`).join('')}</div></div>
        <div class="card ${kAttr(nm).c}" style="${kAttr(nm).s};--chord:var(--kc)"><div class="row" style="justify-content:space-between"><div><div class="big-chord">${esc(shown)}</div><div class="muted">${esc((flats ? TT.SOLFEGE_FLAT : TT.SOLFEGE)[TH.root])} ${esc(p.type.vi)} · công thức ${esc(p.type.f)}</div></div><button class="btn primary" id="th-play">Nghe</button></div>
        ${notesRow(pcs, TH.root, flats)}<div class="scroll-x">${keyboardSVG([pn.bass, ...pn.notes], { lo: 36, hi: 76, root: TH.root, flats, ww: 18 })}</div></div></div>
        <div class="card ${kAttr(nm).c}" style="margin-top:16px;${kAttr(nm).s};--chord:var(--kc)"><h3>Guitar</h3><div class="vrow">${TT.voicings(nm, 'guitar').map(v => `<div class="dg" data-play="${v.join(',')}" data-tun="guitar">${fretDiagram(v, shown)}<small>${v.map(f => f < 0 ? 'x' : f).join(' ')}</small></div>`).join('') || '<p class="muted">Chưa có thế bấm.</p>'}</div>
        <h3 style="margin-top:14px">Ukulele</h3><div class="vrow">${TT.voicings(nm, 'ukulele').map(v => `<div class="dg" data-play="${v.join(',')}" data-tun="ukulele">${fretDiagram(v, shown)}<small>${v.join(' ')}</small></div>`).join('') || '<p class="muted">Chưa có thế bấm.</p>'}</div>
        <h3 style="margin-top:14px">Khuông nhạc</h3><div class="scroll-x">${staffSVG([{ label: shown, notes: [pn.bass, ...pn.notes] }], { flats })}</div></div>`;
      $('#th-play').onclick = () => playNotes([pn.bass, ...pn.notes], { strum: 0.02 });
    }
    if (tab === 'scale') {
      const sc = TT.SCALES.find(x => x.id === TH.scale), pcs = sc.iv.map(iv => (TH.scaleRoot + iv) % 12);
      const minorish = ['minor', 'harmonic', 'melodic', 'pentaMin', 'blues', 'dorian', 'phrygian', 'locrian'].includes(sc.id);
      const flats = TT.prefersFlats(TH.scaleRoot, minorish);
      const tri = TT.diatonic(TH.scaleRoot, sc.iv, false), sev = TT.diatonic(TH.scaleRoot, sc.iv, true);
      const mids = sc.iv.map(iv => 60 + TH.scaleRoot + iv).concat([72 + TH.scaleRoot]);
      body.innerHTML = `<div class="card"><label class="lbl">Nốt chủ âm</label>${rootPicker(TH.scaleRoot, 'sr')}<label class="lbl">Âm giai</label><div class="picker">${TT.SCALES.map(s => `<button data-sc="${s.id}" class="${s.id === TH.scale ? 'on' : ''}">${esc(s.vi)}</button>`).join('')}</div>
        <div class="row" style="justify-content:space-between;margin-top:8px"><h3 style="margin:0">${esc((flats ? TT.FLAT : TT.SHARP)[TH.scaleRoot])} ${esc(sc.vi)}</h3><button class="btn primary" id="sc-play">Nghe âm giai</button></div>${notesRow(pcs, TH.scaleRoot, flats)}
        <div class="scroll-x">${fretboardSVG(pcs, TH.scaleRoot, flats)}</div><div class="scroll-x" style="margin-top:10px">${keyboardSVG(mids, { lo: 60, hi: 84, root: TH.scaleRoot, flats })}</div></div>
        ${tri.length ? `<div class="card" style="margin-top:16px"><h3>Hợp âm thuận trong âm giai</h3><p class="muted small">Chạm để tra thế bấm. Đây là bộ hợp âm hay gặp nhất khi bài viết ở giọng này.</p><div class="dchords">${tri.map(d => dchord(d, flats)).join('')}</div>
        <div class="dchords" style="margin-top:10px">${sev.map(d => dchord(d, flats)).join('')}</div></div>` : ''}`;
      $('#sc-play').onclick = () => { const c = ac(); mids.forEach((m, i) => setTimeout(() => playNotes([m], { dur: 0.6 }), i * 280)); };
    }
    if (tab === 'circle') renderCircle(body);
    if (tab === 'interval') {
      body.innerHTML = `<div class="card"><h3>Quãng</h3><p class="muted small">Khoảng cách giữa hai nốt, tính bằng số nửa cung. Ví dụ tính từ nốt Đô.</p><table class="tb"><thead><tr><th>Nửa cung</th><th>Tên</th><th>Ký hiệu</th><th>Từ C đến</th><th></th></tr></thead><tbody>${TT.INTERVALS.map(([n, vi, ab]) => `<tr><td>${n}</td><td>${esc(vi)}</td><td>${ab}</td><td><b>${TT.SHARP[n % 12]}</b> (${TT.SOLFEGE[n % 12]})</td><td><button class="chip" data-iv="${n}">Nghe</button></td></tr>`).join('')}</tbody></table></div>`;
    }
    if (tab === 'find') {
      const notes = [...TH.find].sort((a, b) => a - b), pcs = [...new Set(notes.map(m => m % 12))];
      const ids = pcs.length >= 2 ? TT.identify(pcs, notes.length ? notes[0] % 12 : -1) : [];
      body.innerHTML = `<div class="card"><h3>Tìm tên hợp âm</h3><p class="muted small">Chạm các phím bạn đang bấm. TRÒN đọc tên hợp âm, tính cả thế đảo.</p><div class="scroll-x" id="find-keys">${keyboardSVG(notes, { lo: 48, hi: 79, ww: 26, h: 120, octaves: true })}</div>
        <div class="row wrap" style="margin-top:12px"><button class="btn" id="find-clear">Xoá</button><button class="btn" id="find-play">Nghe</button></div>
        <div style="margin-top:14px">${pcs.length < 2 ? '<p class="muted">Chọn ít nhất 2 nốt.</p>' : ids.length ? ids.slice(0, 4).map((x, i) => `<div class="${i ? 'muted' : 'big-chord'}" style="${i ? 'font-weight:700' : ''}">${esc(x.name)} <small style="font-size:.4em;color:var(--ink2)">${esc(x.type.vi)}</small></div>`).join('') : '<p class="muted">Chưa thấy tên quen thuộc cho nhóm nốt này.</p>'}</div></div>`;
      $('#find-keys').onclick = e => { const r = e.target.closest('[data-midi]'); if (!r) return; const m = +r.dataset.midi; if (TH.find.has(m)) TH.find.delete(m); else { TH.find.add(m); playNotes([m], { dur: 0.7 }); } renderTheory('find'); };
      $('#find-clear').onclick = () => { TH.find.clear(); renderTheory('find'); };
      $('#find-play').onclick = () => playNotes(notes, { strum: 0.02 });
    }
    if (tab === 'capo') {
      const shapes = ['C', 'A', 'G', 'E', 'D', 'Am', 'Em', 'Dm'];
      body.innerHTML = `<div class="card"><h3>Tính capo</h3><p class="muted small">Muốn hát ở tông nào và quen bấm thế nào, TRÒN chỉ chỗ kẹp capo.</p>
        <div class="row wrap"><label>Tông muốn hát <select id="cp-target" class="input">${TT.SHARP.map((n, i) => `<option value="${i}">${n}</option>`).join('')}</select></label><label>Thế quen bấm <select id="cp-shape" class="input">${['C', 'A', 'G', 'E', 'D'].map(n => `<option value="${TT.pcOf(n)}">${n}</option>`).join('')}</select></label><b id="cp-out" style="font-size:1.3rem"></b></div></div>
        <div class="card scroll-x" style="margin-top:16px"><h3>Bảng capo</h3><table class="tb"><thead><tr><th>Thế bấm</th>${Array.from({ length: 8 }, (_, c) => `<th>Capo ${c}</th>`).join('')}</tr></thead><tbody>${shapes.map(s => `<tr><td><b>${s}</b></td>${Array.from({ length: 8 }, (_, c) => `<td>${TT.transpose(s, c, false)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
      const upd = () => { const t = +$('#cp-target').value, s = +$('#cp-shape').value, c = (t - s + 12) % 12; $('#cp-out').textContent = c === 0 ? 'Không cần capo' : c > 7 ? `Capo ${c} (cao quá, nên đổi thế khác)` : `Kẹp capo ngăn ${c}`; };
      $('#cp-target').onchange = upd; $('#cp-shape').onchange = upd; upd();
    }
  }
  $('#th-body').addEventListener('click', e => {
    const b = e.target.closest('button, .dg'); if (!b) return;
    if (b.dataset.r != null) { TH.root = +b.dataset.r; renderTheory('chord'); }
    if (b.dataset.t != null) { TH.type = b.dataset.t; renderTheory('chord'); }
    if (b.dataset.sr != null) { TH.scaleRoot = +b.dataset.sr; renderTheory('scale'); }
    if (b.dataset.sc) { TH.scale = b.dataset.sc; renderTheory('scale'); }
    if (b.dataset.ch) { const [r, s] = b.dataset.ch.split('|'); TH.root = +r; TH.type = s; renderTheory('chord'); }
    if (b.dataset.iv) { const n = +b.dataset.iv; playNotes([60]); setTimeout(() => playNotes([60 + n]), 500); setTimeout(() => playNotes([60, 60 + n], { strum: 0 }), 1100); }
    if (b.dataset.play) { const tun = TT.INSTRUMENTS[b.dataset.tun].tuning; playNotes(b.dataset.play.split(',').map((f, i) => +f < 0 ? null : tun[i] + +f).filter(x => x != null)); }
    if (b.dataset.key != null) { TH.key = +b.dataset.key; TH.minor = b.dataset.minor === '1'; renderTheory('circle'); }
  });
  function renderCircle(body) {
    const MAJ = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5];
    const cx = 260, cy = 260, R1 = 240, R2 = 170, R3 = 108;
    const seg = (r0, r1, i) => { const a0 = (i - 0.5) * Math.PI / 6 - Math.PI / 2, a1 = (i + 0.5) * Math.PI / 6 - Math.PI / 2; const p = (r, a) => `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`; return `M${p(r1, a0)} A${r1} ${r1} 0 0 1 ${p(r1, a1)} L${p(r0, a1)} A${r0} ${r0} 0 0 0 ${p(r0, a0)} Z`; };
    const lab = (r, i) => { const a = i * Math.PI / 6 - Math.PI / 2; return [(cx + r * Math.cos(a)).toFixed(1), (cy + r * Math.sin(a)).toFixed(1)]; };
    let s = `<svg viewBox="0 0 520 520" role="img" aria-label="Vòng quãng năm">`;
    MAJ.forEach((pc, i) => {
      const fl = i >= 7, nm = (fl ? TT.FLAT : TT.SHARP)[pc], mnPc = (pc + 9) % 12, mn = (fl || i === 6 ? TT.FLAT : TT.SHARP)[mnPc] + 'm';
      const selM = !TH.minor && TH.key === pc, selm = TH.minor && TH.key === mnPc;
      const near = !TH.minor ? [TH.key, (TH.key + 7) % 12, (TH.key + 5) % 12].includes(pc) : [(TH.key + 3) % 12, (TH.key + 10) % 12, (TH.key + 8) % 12].includes(pc);
      s += `<path d="${seg(R2, R1, i)}" class="k" data-key="${pc}" data-minor="0" stroke="var(--line2)" style="--h:${HUE(pc)};cursor:pointer;fill:${selM ? 'var(--kb)' : near ? 'var(--kt)' : 'var(--paper)'}"/>`;
      s += `<path d="${seg(R3, R2, i)}" class="k mi" data-key="${mnPc}" data-minor="1" stroke="var(--line2)" style="--h:${HUE(mnPc)};cursor:pointer;fill:${selm ? 'var(--kb)' : near ? 'var(--kt)' : 'var(--paper2)'}"/>`;
      const [x1, y1] = lab((R1 + R2) / 2, i), [x2, y2] = lab((R2 + R3) / 2, i), [x3, y3] = lab(R1 + 0, i);
      s += `<text x="${x1}" y="${+y1 + 8}" text-anchor="middle" font-size="24" font-weight="800" class="k" style="--h:${HUE(pc)};fill:${selM ? '#17130F' : 'var(--kc)'}" pointer-events="none">${nm}</text>`;
      s += `<text x="${x2}" y="${+y2 + 5}" text-anchor="middle" font-size="15" font-weight="700" class="k mi" style="--h:${HUE(mnPc)};fill:${selm ? '#17130F' : 'var(--kc)'}" pointer-events="none">${mn}</text>`;
      const sig = i <= 6 ? (i ? i + '♯' : '') : (12 - i) + '♭';
      if (sig) s += `<text x="${x1}" y="${+y1 + 24}" text-anchor="middle" font-size="10" fill="${selM ? '#17130F' : 'var(--ink3)'}" pointer-events="none">${i === 6 ? '6♯ / 6♭' : sig}</text>`;
    });
    s += Array.from({ length: 12 }, (_, i) => { const g = 0.04, a0 = (i - 0.5) * Math.PI / 6 + g, a1 = (i + 0.5) * Math.PI / 6 - g, r = R3 - 16; const pt = a => `${(cx + Math.sin(a) * r).toFixed(1)} ${(cy - Math.cos(a) * r).toFixed(1)}`; return `<path d="M${pt(a0)} A${r} ${r} 0 0 1 ${pt(a1)}" fill="none" stroke-width="10" style="stroke:oklch(.68 .16 ${HUE(i)})"/>`; }).join('') + `<text x="${cx}" y="${cy + 10}" text-anchor="middle" font-size="30" font-weight="800" fill="var(--ink)">TRÒN</text></svg>`;
    const tonic = TH.key, minor = TH.minor, flats = TT.prefersFlats(tonic, minor);
    const iv = minor ? TT.SCALES[1].iv : TT.SCALES[0].iv, dia = TT.diatonic(tonic, iv, false);
    const majRoot = minor ? (tonic + 3) % 12 : tonic, idx = MAJ.indexOf(majRoot), sigTxt = idx === 0 ? 'Không có dấu hóa' : idx <= 6 ? `${idx} dấu thăng (♯)` : `${12 - idx} dấu giáng (♭)`;
    const rel = minor ? TT.name((tonic + 3) % 12, '', -1, flats) : TT.name((tonic + 9) % 12, 'm', -1, flats);
    const tk = kAttr(TT.name(tonic, minor ? 'm' : '', -1, flats));
    body.innerHTML = `<div class="circle-wrap"><div class="card">${s}</div><div class="card"><div class="big-chord ${tk.c}" style="${tk.s}">${esc(TT.name(tonic, minor ? 'm' : '', -1, flats))}</div><p class="muted">${esc((flats ? TT.SOLFEGE_FLAT : TT.SOLFEGE)[tonic])} ${minor ? 'thứ' : 'trưởng'} · ${sigTxt} · giọng song song ${esc(rel)}</p>
      ${notesRow(iv.map(x => (tonic + x) % 12), tonic, flats)}<h3 style="margin-top:12px">Hợp âm trong giọng</h3><div class="dchords">${dia.map(d => dchord(d, flats)).join('')}</div>
      <p class="muted small" style="margin-top:14px">Mẹo: ba ô tô màu nhạt là bậc I, IV, V. Đi theo chiều kim đồng hồ là lên một quãng 5, mỗi bước thêm một dấu thăng. Hai giọng cạnh nhau chỉ khác nhau một nốt, nên chuyển giọng sang ô kế bên nghe rất tự nhiên.</p></div></div>`;
  }

  // ======================================================================
  // INIT
  // ======================================================================
  $('.brand').innerHTML = LOGO; $('.drop-ring').innerHTML = ringSVG();
  $$('.eq i').forEach((el, i) => { el.style.cssText = `--h:${HUE(i)};--i:${i};--a:${[0.32, 0.55, 0.85, 0.5, 0.72, 1, 0.66, 0.46, 0.8, 0.58, 0.38, 0.26][i]}`; });
  S.countIn = store.get('countIn', false); $('#p-count').classList.toggle('on', S.countIn);
  S.level = store.get('level', 1); S.inst = store.get('inst', 'guitar'); S.fs = store.get('fs', 1);
  const theme = store.get('theme', window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = theme;
  $('#theme').addEventListener('click', () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; store.set('theme', t); });
  initDB(); initCommunity();
  drawDots(); setBpm(90); renderRecents();
  const startView = Object.keys(HASH).find(k => '#' + HASH[k] === location.hash); if (startView && startView !== 'compose') go(startView, true);
  window.addEventListener('hashchange', () => { const v = Object.keys(HASH).find(k => '#' + HASH[k] === location.hash); if (v) go(v, true); });
  window.TRON = { openSong, S, analyzeBuffer, renderTheory, go, DBS, refreshDB, get LIB() { return LIB; } };
})();
