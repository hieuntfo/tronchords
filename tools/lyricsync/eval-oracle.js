const C = require('./evalcore.js'), A = require('/home/claude/tron/src/align.js');
const rows = [];
for (const id of C.SPLIT.test) { const s = C.byId[id], e = C.eng(id); const st = s.lines.map(l => l.s), en = s.lines.map(l => l.e); rows.push(C.score(s, { starts: st, words: C.wordsFromLines(s, st, en, A.syllables) }, e.chords)); }
C.summary(rows, 'ORACLE lines, words by syllables');
const rows2 = [];
for (const id of C.SPLIT.test) { const s = C.byId[id], e = C.eng(id); rows2.push(C.score(s, { starts: s.lines.map(l => l.s), words: s.words }, e.chords)); }
C.summary(rows2, 'ORACLE words');
