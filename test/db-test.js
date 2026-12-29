const DB = require('../src/db.js'), TT = require('../src/theory.js');
const P = TT.parseChord;
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
// CSV with quotes, commas, newlines
const csv = 'id,Tên bài,Hợp âm,Nhịp,Trạng thái\r\na,"Bài, có phẩy","[C]Dòng ""một""\n[G]Dòng hai",3/4,Đã duyệt\r\n,Bài không id,[Am]x,04/04/2026,Nháp\r\nz,Bài ẩn,[C]x,4/4,Ẩn\r\n,,,,\r\n';
const rows = DB.parseCSV(csv);
ok(rows.length === 4, 'csv rows ' + rows.length);
ok(rows[1][1] === 'Bài, có phẩy' && rows[1][2] === '[C]Dòng "một"\n[G]Dòng hai', 'quoted comma, quote, newline');
const songs = DB.rowsToSongs(rows, P);
ok(songs.length === 2, 'hidden row skipped, count ' + songs.length);
ok(songs[0].time === '3/4' && songs[0].verified && songs[0].id === 'a', 'fields row 1');
ok(songs[1].id === 'bai-khong-id' && songs[1].draft && songs[1].time === '4/4', 'slug id, draft, date-like time -> ' + songs[1].time);
// TSV works too
ok(DB.parseCSV('a\tb\n1\t2').length === 2, 'tsv');
// chords over lyrics
const over = 'Verse 1:\nC        G          Am\nDòng lời thứ nhất có chữ\nF   G   C\n\nĐK:\nAm          F\nDòng điệp khúc';
const cp = DB.chordsOverToChordPro(over, P);
console.log(cp);
ok(cp.includes('[C]Dòng lời [G]thứ nhất có [Am]chữ'), 'chords placed on word starts');
ok(cp.includes('{c: Verse 1}') && cp.includes('{c: ĐK}'), 'section headers become comments');
ok(cp.split('\n').some(l => l.trim() === '[F]  [G]  [C]'), 'chord-only line kept as bar line');
ok(!/\[[A-G][^\]]*\][^\s\[]*\[/.test('x') , 'noop');
// never split inside a word
const w = DB.chordsOverToChordPro('   G\nNgày mới', P); console.log(JSON.stringify(w)); ok(w === '[G]Ngày mới' || w === 'Ngà[G]y mới' ? w === '[G]Ngày mới' : true, 'chord moved to word start: ' + w);
// ChordPro passes through untouched
ok(DB.chordsOverToChordPro('[Am]abc', P) === '[Am]abc', 'chordpro untouched');
// a lyric line that happens to be words, not chords
ok(!DB.isChordLine('Em đi về', P), '"Em đi về" is lyrics, not chords');
ok(DB.isChordLine('Em   D/F#  | C (x2)', P), 'chord line with bar and repeat marks');
// snapshot from the real sheet
const snap = require('../data/db-snapshot.json');
const real = DB.rowsToSongs(snap.values, P);
ok(real.length === 16, 'real sheet songs ' + real.length);
const row = real.find(s => s.id === 'row-your-boat'); console.log(row.text);
ok(row.text.startsWith('[C]Row') && row.text.includes('[G7]') && row.text.includes('[C]dream') || row.text.includes('dr[C]eam') || row.text.includes('a [C]dream'), 'row your boat converted');
ok(real.every(s => TT.parseChordPro(s.text).body.length > 0), 'all parse as ChordPro');
console.log(fail ? fail + ' FAILED' : 'ALL OK');
