# reference chords from madmom (evaluation only; madmom models are CC BY-NC-SA, never shipped)
import sys, json, os, numpy as np, librosa
from madmom.audio.signal import Signal
from madmom.features.chords import CNNChordFeatureProcessor, CRFChordRecognitionProcessor
M=json.load(open('/home/claude/data/manifest.json'))
part,parts=int(sys.argv[1]),int(sys.argv[2])
fp=CNNChordFeatureProcessor(); crf=CRFChordRecognitionProcessor()
for i in range(part,len(M),parts):
    s=M[i]; out=f"/home/claude/data/mm/{s['id']}.json"
    if os.path.exists(out): continue
    x=np.fromfile(f"/home/claude/data/jl/{s['id']}.f32",dtype=np.float32).reshape(-1,2).mean(1)
    y=librosa.resample(x,orig_sr=22050,target_sr=44100).astype(np.float32)
    ch=crf(fp(Signal(y,sample_rate=44100)))
    json.dump([[float(a),float(b),str(c)] for a,b,c in ch],open(out,'w'))
    print(i,s['id'],flush=True)
