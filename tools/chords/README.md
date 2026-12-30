# Chord engine on real songs

`src/engine.js` decodes chords from beat-synchronous chroma with a Viterbi pass. Its settings (`DEC`) were
chosen on the 79 songs of JamendoLyrics MultiLang (real mixes with singing, CC licensed), comparing with a
reference chord recogniser.

- `mm.py`: reference chords from madmom's CNN+CRF chord recogniser. **Evaluation only**: madmom's models are
  CC BY-NC-SA, they are never shipped with TRÒN.
- `feat.js`: caches the engine's beat features per song, so decoding variants run in seconds.
- `ceval.js`: agreement with the reference (root, major/minor, segmentation); `folds.js`: per fold;
  `tune.js`: coordinate search over the decoding settings; `thu3cmp.js`: one song.

Result (agreement with the reference, 0.1 s frames, all 79 songs):

| settings | root | maj/min | segmentation |
|---|---|---|---|
| before (sticky chords) | 61% | 55% | 45% |
| now | 77% | 71% | 79% |

The gain is the same on every fold (fold 1, never used for the first search: 59% → 74% root). The
synthetic test (`node test/eval.js`) moved from 95% to 92% root: synthetic songs hold each chord for a
whole bar and favour sticky settings; real songs do not.
