/* Built-in library: only public-domain songs, folk songs and practice progressions. */
(function (root) {
  const LIB = [
    { id: 'vong-do', cat: 'Vòng hợp âm', title: 'Vòng Đô (C – Am – Dm – G7)', artist: 'Bài tập', key: 'C', bpm: 80, time: '4/4', license: 'Bài tập', text:
`{c: Vòng hợp âm nền của rất nhiều bài nhạc Việt. Mỗi hợp âm 1 ô nhịp.}
[C] . . . [Am] . . . [Dm] . . . [G7] . . .
[C] . . . [Am] . . . [Dm] . . . [G7] . . .` },
    { id: 'vong-la', cat: 'Vòng hợp âm', title: 'Vòng La thứ (Am – Dm – E7 – Am)', artist: 'Bài tập', key: 'Am', bpm: 76, time: '4/4', license: 'Bài tập', text:
`{c: Vòng cho bài buồn, điệu slow, bolero.}
[Am] . . . [Dm] . . . [E7] . . . [Am] . . .
[Am] . . . [Dm] . . . [E7] . . . [Am] . . .` },
    { id: 'vong-1564', cat: 'Vòng hợp âm', title: 'Vòng 1-5-6-4 (C – G – Am – F)', artist: 'Bài tập', key: 'C', bpm: 90, time: '4/4', license: 'Bài tập', text:
`{c: Vòng phổ biến nhất của nhạc pop thế giới.}
[C] . . . [G] . . . [Am] . . . [F] . . .
[C] . . . [G] . . . [Am] . . . [F] . . .` },
    { id: 'vong-canon', cat: 'Vòng hợp âm', title: 'Vòng Canon (C – G – Am – Em – F – C – F – G)', artist: 'Bài tập', key: 'C', bpm: 72, time: '4/4', license: 'Bài tập', text:
`{c: Vòng của Canon in D (Pachelbel), dịch về Đô trưởng.}
[C] . . . [G] . . . [Am] . . . [Em] . . .
[F] . . . [C] . . . [F] . . . [G] . . .` },
    { id: 'vong-royal', cat: 'Vòng hợp âm', title: 'Vòng 4-5-3-6 (F – G – Em – Am)', artist: 'Bài tập', key: 'C', bpm: 76, time: '4/4', license: 'Bài tập', text:
`{c: Vòng rất hay gặp trong ballad châu Á.}
[F] . . . [G] . . . [Em] . . . [Am] . . .
[Dm] . . . [G] . . . [C] . . . [C7] . . .` },
    { id: 'bac-kim-thang', cat: 'Dân ca – Đồng dao', title: 'Bắc kim thang', artist: 'Đồng dao Nam Bộ', key: 'C', bpm: 100, time: '2/4', license: 'Dân gian, phạm vi công cộng', text:
`[C]Bắc kim thang cà lang bí [G7]rợ
Cột qua kèo là kèo qua [C]cột
Chú bán dầu qua cầu mà [G7]té
Chú bán ếch ở lại làm [C]chi
Con le le đánh trống thổi [G7]kèn
Con bìm bịp thổi tò te tí [C]te` },
    { id: 'happy-birthday', cat: 'Quốc tế', title: 'Happy Birthday to You', artist: 'Mildred & Patty Hill', key: 'G', bpm: 96, time: '3/4', license: 'Phạm vi công cộng', text:
`[G]Happy birthday to [D]you
[D]Happy birthday to [G]you
[G]Happy birthday dear [C]friend
[G]Happy [D]birthday to [G]you` },
    { id: 'twinkle', cat: 'Quốc tế', title: 'Twinkle, Twinkle, Little Star', artist: 'Jane Taylor (lời), dân gian Pháp (nhạc)', key: 'C', bpm: 90, time: '4/4', license: 'Phạm vi công cộng', text:
`[C]Twinkle, twinkle, [F]little [C]star,
[F]How I [C]wonder [G]what you [C]are!
[C]Up a[F]bove the [C]world so [G]high,
[C]Like a [F]diamond [C]in the [G]sky.
[C]Twinkle, twinkle, [F]little [C]star,
[F]How I [C]wonder [G]what you [C]are!` },
    { id: 'jingle-bells', cat: 'Giáng sinh – Năm mới', title: 'Jingle Bells (điệp khúc)', artist: 'James Lord Pierpont', key: 'C', bpm: 120, time: '4/4', license: 'Phạm vi công cộng', text:
`{soc}
[C]Jingle bells, jingle bells,
Jingle all the [C7]way.
[F]Oh, what fun it [C]is to ride
In a [D7]one-horse open [G]sleigh, [G7]hey!
[C]Jingle bells, jingle bells,
Jingle all the [C7]way.
[F]Oh, what fun it [C]is to ride
In a [G]one-horse [G7]open [C]sleigh.
{eoc}` },
    { id: 'silent-night', cat: 'Giáng sinh – Năm mới', title: 'Silent Night', artist: 'Franz Xaver Gruber, J. F. Young (lời Anh)', key: 'C', bpm: 66, time: '3/4', license: 'Phạm vi công cộng', text:
`[C]Silent night, holy night!
[G]All is calm, [C]all is bright.
[F]Round yon Virgin, [C]Mother and Child.
[F]Holy Infant so [C]tender and mild,
[G]Sleep in heavenly [C]peace,
[C]Sleep in [G]heavenly [C]peace.` },
    { id: 'merry-christmas', cat: 'Giáng sinh – Năm mới', title: 'We Wish You a Merry Christmas', artist: 'Dân gian Anh', key: 'G', bpm: 104, time: '3/4', license: 'Phạm vi công cộng', text:
`We [D]wish you a [G]merry Christmas,
We [C]wish you a [A7]merry Christmas,
We [B7]wish you a [Em]merry Christmas,
And a [C]happy [D]new [G]year.` },
    { id: 'auld-lang-syne', cat: 'Giáng sinh – Năm mới', title: 'Auld Lang Syne', artist: 'Robert Burns', key: 'G', bpm: 80, time: '4/4', license: 'Phạm vi công cộng', text:
`Should [G]auld acquaintance [D]be forgot,
And [G]never brought to [C]mind?
Should [G]auld acquaintance [D]be forgot,
And [Em]days of [C]auld [D]lang [G]syne?
{soc}
For [G]auld lang [D]syne, my dear,
For [G]auld lang [C]syne,
We'll [G]take a cup o' [D]kindness yet,
For [Em]auld [C]lang [D]syne[G].
{eoc}` },
    { id: 'amazing-grace', cat: 'Quốc tế', title: 'Amazing Grace', artist: 'John Newton', key: 'G', bpm: 72, time: '3/4', license: 'Phạm vi công cộng', text:
`A[G]mazing [G7]grace! How [C]sweet the [G]sound
That saved a wretch like [D]me!
I [G]once was [G7]lost, but [C]now am [G]found;
Was [Em]blind, but [D]now I [G]see.

'Twas [G]grace that [G7]taught my [C]heart to [G]fear,
And grace my fears re[D]lieved;
How [G]precious [G7]did that [C]grace ap[G]pear
The [Em]hour I [D]first be[G]lieved.` },
    { id: 'greensleeves', cat: 'Quốc tế', title: 'Greensleeves', artist: 'Dân gian Anh', key: 'Am', bpm: 84, time: '3/4', license: 'Phạm vi công cộng', text:
`A[Am]las, my [G]love, you [Am]do me [E]wrong,
To [Am]cast me [G]off dis[E]courteous[E7]ly.
And [Am]I have [G]loved you [Am]oh so [E]long,
De[Am]lighting [E7]in your [Am]company.
{soc}
[C]Greensleeves was [G]all my joy,
[Am]Greensleeves was [E]my de[E7]light,
[C]Greensleeves was my [G]heart of gold,
And [Am]who but my [E7]lady [Am]Greensleeves.
{eoc}` },
    { id: 'oh-susanna', cat: 'Quốc tế', title: 'Oh! Susanna', artist: 'Stephen Foster', key: 'C', bpm: 110, time: '4/4', license: 'Phạm vi công cộng', text:
`I [C]come from Alabama with my [G]banjo on my knee,
I'm [C]going to Louisiana, my [G]true love [G7]for to [C]see.
{soc}
[F]Oh, Su[C]sanna, oh [G]don't you cry for me,
For I [C]come from Alabama with my [G]banjo [G7]on my [C]knee.
{eoc}` },
  ];
  if (typeof module !== 'undefined' && module.exports) module.exports = LIB; else root.TronLibrary = LIB;
})(typeof self !== 'undefined' ? self : this);
