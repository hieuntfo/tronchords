/* TRÒN lyrics — read lyrics already stored in an audio file (MP3 ID3, M4A, FLAC, OGG/Opus)
   and parse LRC text with timestamps. Pure JS, runs in browser and Node. */
(function (root) {
  'use strict';
  const dec = (bytes, enc) => {
    const label = enc === 0 ? 'windows-1252' : enc === 1 ? 'utf-16' : enc === 2 ? 'utf-16be' : 'utf-8';
    let s = new TextDecoder(label).decode(bytes);
    return s.replace(/^\uFEFF/, '').replace(/\u0000+$/g, '');
  };
  // index just past the string terminator for the encoding, starting at i
  function termEnd(b, i, enc) {
    if (enc === 1 || enc === 2) { for (let j = i; j + 1 < b.length; j += 2) if (b[j] === 0 && b[j + 1] === 0) return [j, j + 2]; return [b.length, b.length]; }
    for (let j = i; j < b.length; j++) if (b[j] === 0) return [j, j + 1];
    return [b.length, b.length];
  }
  const syncsafe = (b, i) => (b[i] << 21) | (b[i + 1] << 14) | (b[i + 2] << 7) | b[i + 3];
  const be32 = (b, i) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
  const le32 = (b, i) => b[i] + (b[i + 1] << 8) + (b[i + 2] << 16) + ((b[i + 3] << 24) >>> 0);
  const str = (b, i, n) => String.fromCharCode(...b.subarray(i, i + n));

  function readID3(b) {
    if (str(b, 0, 3) !== 'ID3') return null;
    const ver = b[3], flags = b[5], size = syncsafe(b, 6);
    let body = b.subarray(10, 10 + size);
    if (flags & 0x80 && ver < 4) { // whole-tag unsynchronisation (v2.3)
      const out = []; for (let i = 0; i < body.length; i++) { out.push(body[i]); if (body[i] === 0xff && body[i + 1] === 0) i++; } body = Uint8Array.from(out);
    }
    let p = 0;
    if (flags & 0x40) p += ver >= 4 ? syncsafe(body, 0) : be32(body, 0) + 4;
    const res = {};
    while (p + 10 <= body.length) {
      const id = str(body, p, 4); if (!/^[A-Z0-9]{4}$/.test(id)) break;
      const fs = ver >= 4 ? syncsafe(body, p + 4) : be32(body, p + 4), fflags = body[p + 9];
      let f = body.subarray(p + 10, p + 10 + fs); p += 10 + fs;
      if (ver >= 4 && fflags & 0x02) { const o = []; for (let i = 0; i < f.length; i++) { o.push(f[i]); if (f[i] === 0xff && f[i + 1] === 0) i++; } f = Uint8Array.from(o); }
      if (fflags & 0x0c) continue; // compressed or encrypted frame
      const enc = f[0];
      if (id === 'TIT2' && !res.title) res.title = dec(f.subarray(1), enc).split('\u0000')[0].trim();
      else if (id === 'TPE1' && !res.artist) res.artist = dec(f.subarray(1), enc).split('\u0000')[0].trim();
      else if (id === 'USLT' && !res.lyrics) { const [, e] = termEnd(f, 4, enc); res.lyrics = dec(f.subarray(e), enc); }
      else if (id === 'SYLT' && !res.synced) {
        const fmt = f[4]; let [, i] = termEnd(f, 6, enc); const lines = [];
        while (i < f.length) { const [te, next] = termEnd(f, i, enc); if (next + 4 > f.length) break; const text = dec(f.subarray(i, te), enc); const ts = be32(f, next); lines.push({ t: fmt === 2 ? ts / 1000 : null, text }); i = next + 4; }
        if (fmt === 2 && lines.length) res.synced = mergeSyllables(lines);
      }
    }
    return res;
  }
  // SYLT stores either one entry per line, or one per syllable with "\n" marking line breaks
  function mergeSyllables(entries) {
    if (!entries.some(e => e.text.includes('\n'))) return entries.filter(e => e.text.trim()).map(e => ({ t: e.t, text: e.text.trim() }));
    const out = []; let cur = null;
    for (const e of entries) {
      e.text.replace(/\r/g, '').split('\n').forEach((part, k) => {
        if (k > 0) { if (cur && cur.text.trim()) out.push(cur); cur = null; }
        if (part === '') return;
        if (!cur) cur = { t: e.t, text: '' };
        cur.text += part;
      });
    }
    if (cur && cur.text.trim()) out.push(cur);
    return out.map(l => ({ t: l.t, text: l.text.trim() }));
  }

  function readMP4(b) {
    const res = {};
    const walk = (s, e, depth) => {
      let i = s;
      while (i + 8 <= e) {
        let size = be32(b, i); const type = str(b, i + 4, 4); let hdr = 8;
        if (size === 1) { size = be32(b, i + 12) + be32(b, i + 8) * 4294967296; hdr = 16; }
        if (size === 0) size = e - i; if (size < 8 || i + size > e) break;
        if (['moov', 'udta', 'ilst', 'trak', 'mdia', 'minf'].includes(type)) walk(i + hdr, i + size, depth + 1);
        else if (type === 'meta') walk(i + hdr + 4, i + size, depth + 1);
        else if (type === '\u00a9lyr' || type === '\u00a9nam' || type === '\u00a9ART') {
          const d = i + hdr; if (str(b, d + 4, 4) === 'data') { const v = new TextDecoder('utf-8').decode(b.subarray(d + 16, d + be32(b, d))); const k = type === '\u00a9lyr' ? 'lyrics' : type === '\u00a9nam' ? 'title' : 'artist'; if (!res[k]) res[k] = v; }
        }
        i += size;
      }
    };
    walk(0, b.length, 0);
    return res;
  }

  function readVorbisComments(b, i) {
    const res = {}; const vl = le32(b, i); i += 4 + vl; const n = le32(b, i); i += 4;
    for (let k = 0; k < n && i + 4 <= b.length; k++) {
      const l = le32(b, i); i += 4; const c = new TextDecoder('utf-8').decode(b.subarray(i, i + l)); i += l;
      const eq = c.indexOf('='); if (eq < 0) continue; const key = c.slice(0, eq).toUpperCase(), val = c.slice(eq + 1);
      if ((key === 'LYRICS' || key === 'UNSYNCEDLYRICS' || key === 'UNSYNCED LYRICS') && !res.lyrics) res.lyrics = val;
      if (key === 'TITLE' && !res.title) res.title = val; if (key === 'ARTIST' && !res.artist) res.artist = val;
    }
    return res;
  }
  function readFLAC(b) {
    if (str(b, 0, 4) !== 'fLaC') return null;
    let i = 4;
    while (i + 4 <= b.length) { const h = b[i], type = h & 0x7f, len = (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]; if (type === 4) return readVorbisComments(b, i + 4); if (h & 0x80) break; i += 4 + len; }
    return {};
  }
  function readOGG(b) {
    if (str(b, 0, 4) !== 'OggS') return null;
    const lim = Math.min(b.length, 262144);
    for (let i = 0; i < lim - 8; i++) {
      if (b[i] === 3 && str(b, i + 1, 6) === 'vorbis') return readVorbisComments(b, i + 7);
      if (str(b, i, 8) === 'OpusTags') return readVorbisComments(b, i + 8);
    }
    return {};
  }

  // LRC: [mm:ss.xx] text  (several tags per line allowed, [offset:+/-ms] honoured, word tags <..> removed)
  const LRC_TAG = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
  function isLRC(text) { return (String(text).match(/^\s*\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/gm) || []).length >= 2; }
  function parseLRC(text) {
    let offset = 0; const out = [];
    for (const raw of String(text).replace(/\r/g, '').split('\n')) {
      const off = /^\s*\[offset:\s*([+-]?\d+)\s*\]/i.exec(raw); if (off) { offset = +off[1] / 1000; continue; }
      const times = []; let m; LRC_TAG.lastIndex = 0;
      while ((m = LRC_TAG.exec(raw))) times.push(+m[1] * 60 + +m[2] + (m[3] ? +('0.' + m[3]) : 0));
      if (!times.length) continue;
      const txt = raw.replace(LRC_TAG, '').replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, '').trim();
      if (!txt) continue;
      for (const t of times) out.push({ t: Math.max(0, t - offset), text: txt });
    }
    return out.sort((a, b) => a.t - b.t);
  }

  function lyricsFromFile(buffer) {
    const b = new Uint8Array(buffer);
    let r = null;
    try { r = readID3(b) || readFLAC(b) || readOGG(b) || (str(b, 4, 4) === 'ftyp' ? readMP4(b) : null); } catch (e) { r = null; }
    if (!r) return null;
    if (r.lyrics && isLRC(r.lyrics) && !r.synced) r.synced = parseLRC(r.lyrics);
    if (r.lyrics) r.lyrics = r.lyrics.replace(/\r/g, '').trim();
    return r;
  }

  const api = { lyricsFromFile, parseLRC, isLRC };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TronLyrics = api;
})(typeof self !== 'undefined' ? self : this);
