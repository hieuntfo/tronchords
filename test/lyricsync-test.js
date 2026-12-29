// Unit checks: Whisper tokenizer on Vietnamese, word splitting, and the word placement DP on a made-up signal
'use strict';
const fs = require('fs'), WH = require('../src/whisper.js'), S = require('../src/lyricsync.js');
let fail = 0; const ok = (name, c) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + name); if (!c) fail++; };
const tok = WH.makeTokenizer(JSON.parse(fs.readFileSync(__dirname + '/../public/models/whisper-tiny/tokenizer.json')));
const vi = ' Em đi về ngang qua phố cũ, nghe lòng mình bỗng thấy chơi vơi';
const ids = tok.encode(vi); ok('tokenizer round trip (Vietnamese)', tok.decode(ids) === vi);
ok('tokenizer round trip (English)', tok.decode(tok.encode(' through days of thunders')) === ' through days of thunders');
ok('Vietnamese detected', S.isVietnamese(vi) && !S.isVietnamese("allez tournes, été à l'école"));
const lines = [{ text: 'Em đi về ngang qua phố cũ' }, { text: 'Nghe lòng mình bỗng thấy chơi vơi', sec: true }];
const W = S.words(lines); ok('one syllable per Vietnamese word', W.length === 14 && W.every(w => w.syl === 1));
// singing at 5-8 s (7 words) and 10-13.5 s (7 words), 50 frames a second, onsets every word
const fps = 50, T = 20 * fps, v = new Float32Array(T).fill(0.05), o = new Float32Array(T).fill(0.02);
const truth = [];
[[5, 7], [10, 7]].forEach(([a, n]) => { for (let k = 0; k < n; k++) { const s = a + k * 0.45; truth.push(s); for (let f = Math.round(s * fps); f < Math.round((s + 0.42) * fps); f++) v[f] = 0.95; o[Math.round(s * fps)] = 0.9; } });
const r = S.align(v, o, fps, lines);
ok('line starts found', Math.abs(r.lines[0].s - 5) < 0.2 && Math.abs(r.lines[1].s - 10) < 0.2);
const err = r.words.map((w, i) => Math.abs(w.s - truth[i])); ok('words within 0.2 s', Math.max(...err) < 0.2);
// chords land on the word being sung
const rows = S.placeChords(r, lines, [{ start: 4, end: 6.4, name: 'C' }, { start: 6.4, end: 10, name: 'G' }, { start: 10, end: 14, name: 'Am' }]);
const l0 = rows.find(x => x.kind === 'lyric' && x.line === 0), k = l0.segs.findIndex(sg => sg.chords.includes('G'));
ok('G on the word sung at 6.4 s', k === 3);
console.log(fail ? `${fail} FAILED` : 'ALL OK'); process.exit(fail ? 1 : 0);
