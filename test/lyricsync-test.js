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

// repeats written once: explicit marks are written out
const ex = S.expandRepeats('Câu một\nCâu hai\n\nĐK:\nĐiệp một\nĐiệp hai (x2)\n\nCâu ba\n\nLặp lại ĐK').split('\n').filter(Boolean);
ok('"(x2)" and "Lặp lại ĐK" written out', ex.filter(x => x === 'Điệp một').length === 3 && !ex.some(x => /x2|Lặp lại/.test(x)));
ok('plain lyrics unchanged', S.expandRepeats('Một\nHai\n\nBa') === 'Một\nHai\n\nBa');
ok('"[Chorus]" is a header, "(ĐK)" repeats it', S.expandRepeats('A b\n\n[Chorus]\nG h\n\nK l\n\n(ĐK)').split('\n').filter(x => x === 'G h').length === 2);
// unmarked repeat: the last block is sung twice; alignBest must add it, and must not add anything when nothing is missing
{
  const L2 = [{ text: 'Em đi về ngang qua phố cũ' }, { text: 'Nghe lòng mình bỗng thấy chơi vơi', sec: true }];
  const T2 = 26 * fps, v2 = new Float32Array(T2).fill(0.05), o2 = new Float32Array(T2).fill(0.02);
  [[5, 7], [10, 7], [16, 7]].forEach(([a, n]) => { for (let k = 0; k < n; k++) { const s = a + k * 0.45; for (let f = Math.round(s * fps); f < Math.round((s + 0.42) * fps); f++) v2[f] = 0.95; o2[Math.round(s * fps)] = 0.9; } });
  const b2 = S.alignBest(v2, o2, fps, L2, { repPen: 3 });
  ok('sung-twice last block added', b2.idx.join(',') === '0,1,1' && Math.abs(b2.lines[2].s - 16) < 0.3);
  const b1 = S.alignBest(v, o, fps, lines, { repPen: 3 });
  ok('nothing added when lyrics are complete', b1.idx.join(',') === '0,1');
}

// the order lines are really sung in, from what Whisper heard (tones wrong, words half right)
{
  const ly = ['Ngày mới vừa đến trong bản nhạc quen', 'Cà phê buổi sáng chưa kịp pha', 'Dù biết đường nào rồi cũng dừng chân', 'Sao ai vẫn tự lừa dối mình', 'Bật lên một bài nhạc cũ thôi', 'Bỏ quên muộn phiền ngày qua đi'].map((text, i) => ({ text, sec: i === 2 || i === 4 }));
  const hear = (pairs) => pairs.map(([t, text]) => ({ s: t, e: t + 3.5, text }));
  const inOrder = hear([[10, 'Ngày mới vừa đền trong bàn nhạc quen'], [18, 'Cà phê bôi sáng chưa kịp pha'], [26, 'Dù biết đường nào rồi cũng dừng'], [34, 'Sao ai vẫn tự lừa dối'], [42, 'Bật lên một bài nhạc cũ'], [50, 'Bỏ quên muộn phiền ngày qua']]);
  ok('lyrics sung as written: order kept', !S.structure(ly, inOrder).changed);
  const again = hear([[10, 'Ngày mới vừa đền trong bàn nhạc quen'], [18, 'Cà phê bôi sáng chưa kịp pha'], [26, 'Dù biết đường nào rồi cũng dừng'], [34, 'Sao ai vẫn tự lừa dối'], [42, 'Dù biết đừng nào rồi cũng dừng chân'], [50, 'Sao ai vẫn từ lừa dối mình'], [58, 'Bật lên một bài nhạc cũ'], [66, 'Bỏ quên muộn phiền ngày qua']]);
  const st = S.structure(ly, again);
  ok('pre-chorus sung twice: written out twice', st.changed && st.order.join(',') === '0,1,2,3,2,3,4,5');
  ok('a few stray words do not reorder', !S.structure(ly, hear([[10, 'Ngày mới vừa đền trong bàn nhạc quen'], [20, 'Sao ai vẫn'], [30, 'Hãy subscribe cho kênh']])).changed);
}
console.log(fail ? `${fail} FAILED` : 'ALL OK'); process.exit(fail ? 1 : 0);
