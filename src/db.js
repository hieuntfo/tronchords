/* TRÒN song database: a Google Sheet published as CSV.
   Columns are matched by header name (accents and case ignored), so the sheet can grow new columns.
   The chord cell takes ChordPro ([Am]word) or the common "chords on the line above the lyrics" layout. */
(function (root) {
  'use strict';
  const DB_CSV = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vQtfW8COzcLKF4WI1vgj4NLMTcJEM8n9vCH8VpiipBsXmFbm3FkfMfxpruONfofJWpp1P492TmVZt2Q/pub?output=csv';
  const DB_SHEET = 'https://docs.google.com/spreadsheets/d/1Hir-IhTmk8mROn-gBYMIAsR4p8LiUor00RzLangpuUU/edit';

  // RFC 4180 CSV (quoted fields may hold commas, quotes and newlines). Tab-separated text works too.
  function parseCSV(text) {
    text = String(text || '').replace(/^\uFEFF/, '');
    const first = text.split('\n', 1)[0];
    const sep = first.includes('\t') && !first.includes(',') ? '\t' : ',';
    const rows = []; let row = [], f = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
        else f += c;
      } else if (c === '"' && f === '') q = true;
      else if (c === sep) { row.push(f); f = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
      else f += c;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    return rows.filter(r => r.some(x => String(x).trim() !== ''));
  }

  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/\s+/g, ' ').trim();
  const COLS = {
    id: ['id', 'ma', 'ma bai', 'slug'],
    title: ['ten bai', 'ten bai hat', 'bai hat', 'title', 'ten'],
    artist: ['tac gia / ca si', 'tac gia', 'ca si', 'nhac si', 'artist'],
    cat: ['the loai', 'nhom', 'category', 'genre'],
    key: ['tong', 'giong', 'key'],
    bpm: ['bpm', 'nhip do', 'tempo', 'toc do'],
    time: ['nhip', 'so chi nhip', 'time', 'time signature'],
    capo: ['capo'],
    text: ['hop am (chordpro hoac hop am tren loi)', 'hop am', 'chordpro', 'loi va hop am', 'ban soan', 'loi + hop am'],
    yt: ['youtube', 'link youtube', 'video'],
    license: ['ban quyen', 'license', 'giay phep'],
    status: ['trang thai', 'status'],
  };
  function mapHeader(header) {
    const h = header.map(norm), out = {};
    for (const [k, al] of Object.entries(COLS)) {
      let i = h.findIndex(x => al.includes(x));
      if (i < 0) i = h.findIndex(x => al.some(a => a.length > 3 && x.startsWith(a)));
      if (i >= 0) out[k] = i;
    }
    return out;
  }
  const slug = s => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'bai';

  // "chords above lyrics" -> ChordPro
  const EXTRA = new Set(['|', '||', '/', '//', '-', '%', '.', '..', '...', 'x2', 'x3', 'x4', '(x2)', '(x3)', 'n.c.', 'nc', ':', '|:', ':|']);
  function isChordLine(line, parseChord) {
    const toks = line.trim().split(/\s+/).filter(Boolean);
    if (!toks.length) return false;
    let n = 0;
    for (const t of toks) {
      const c = t.replace(/^\(|\)$/g, '');
      if (parseChord(c)) n++;
      else if (!EXTRA.has(t.toLowerCase())) return false;
    }
    return n > 0;
  }
  const SEC_RE = /^(?:\[\s*)?(đk|dk|điệp khúc|diep khuc|chorus|refrain|verse|phiên khúc|phien khuc|pk|bridge|intro|outro|dạo đầu|dao dau|kết|ket|coda|interlude|gian tấu|gian tau|solo|pre-?chorus|rap)\s*\d*\s*(?:\])?\s*:?$/i;
  function chordsOverToChordPro(text, parseChord) {
    text = String(text || '').replace(/\r/g, '').normalize('NFC');
    // already ChordPro: at least one [Chord]
    const br = text.match(/\[([^\]\n]+)\]/g) || [];
    if (br.some(b => parseChord(b.slice(1, -1)))) return text;
    const L = text.split('\n'), out = [];
    for (let i = 0; i < L.length; i++) {
      const line = L[i].replace(/\t/g, '    ');
      if (/^\s*\{.*\}\s*$/.test(line)) { out.push(line.trim()); continue; }
      if (SEC_RE.test(line.trim())) { out.push(`{c: ${line.trim().replace(/^\[|\]$|:$/g, '').trim()}}`); continue; }
      const m = /^\s*\[([^\]]+)\]\s*:?\s*$/.exec(line);
      if (m && !parseChord(m[1])) { out.push(`{c: ${m[1].trim()}}`); continue; }
      if (!isChordLine(line, parseChord)) { out.push(line); continue; }
      const marks = []; const re = /\S+/g; let t;
      while ((t = re.exec(line))) { const c = t[0].replace(/^\(|\)$/g, ''); if (parseChord(c)) marks.push({ col: t.index, c }); }
      const next = L[i + 1] != null ? L[i + 1].replace(/\t/g, '    ') : null;
      const lyric = next != null && next.trim() && !isChordLine(next, parseChord) && !/^\s*\{.*\}\s*$/.test(next) && !SEC_RE.test(next.trim()) && !/^\s*\[[^\]]+\]\s*:?\s*$/.test(next);
      if (lyric) {
        let s = next.replace(/\s+$/, '');
        for (let k = marks.length - 1; k >= 0; k--) {
          let col = marks[k].col;
          if (col > s.length) s = s + ' '.repeat(col - s.length);
          // never split a word: move the chord back to the start of the word it lands in
          if (s[col] === ' ') { let j = col; while (j < s.length && s[j] === ' ') j++; if (j < s.length) col = j; }
          while (col > 0 && col < s.length && s[col - 1] !== ' ' && s[col] !== ' ') col--;
          s = s.slice(0, col) + `[${marks[k].c}]` + s.slice(col);
        }
        out.push(s); i++;
      } else out.push(marks.map(x => `[${x.c}]`).join('  '));
    }
    return out.join('\n');
  }

  function rowsToSongs(rows, parseChord) {
    if (!rows || rows.length < 2) return [];
    const H = mapHeader(rows[0]); if (H.title == null) return [];
    const get = (r, k) => H[k] == null ? '' : String(r[H[k]] == null ? '' : r[H[k]]).trim();
    const seen = new Set(), out = [];
    for (const r of rows.slice(1)) {
      const title = get(r, 'title'); if (!title) continue;
      const status = norm(get(r, 'status'));
      if (status === 'an' || status === 'hidden') continue;
      let id = slug(get(r, 'id') || title); while (seen.has(id)) id += '-2'; seen.add(id);
      const text = chordsOverToChordPro(get(r, 'text'), parseChord) || '{c: Bài này chưa có bản soạn.}';
      const tm = /(\d{1,2})\s*\/\s*(\d{1,2})/.exec(get(r, 'time')), tA = tm ? +tm[1] : 0, tB = tm ? +tm[2] : 0;
      const bpm = parseInt(get(r, 'bpm'), 10), capo = parseInt(get(r, 'capo'), 10);
      const yt = get(r, 'yt'), ytOk = /^https:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//.test(yt);
      const key = get(r, 'key').replace(/\s+/g, '');
      out.push({
        id, source: 'library', db: true, title, artist: get(r, 'artist'), cat: get(r, 'cat') || 'Khác',
        key: parseChord(key) ? key : '', bpm: bpm >= 30 && bpm <= 260 ? bpm : 90, time: tA >= 1 && tA <= 12 && [2, 4, 8, 16].includes(tB) ? tA + '/' + tB : '4/4',
        capo: capo > 0 && capo < 12 ? capo : 0, text, license: get(r, 'license'), ytWatch: ytOk ? yt : null,
        verified: status === 'da duyet' || status === 'approved', draft: status === 'nhap' || status === 'draft',
      });
    }
    return out;
  }

  const api = { DB_CSV, DB_SHEET, parseCSV, mapHeader, chordsOverToChordPro, isChordLine, rowsToSongs, slug };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TronDB = api;
})(typeof self !== 'undefined' ? self : this);
