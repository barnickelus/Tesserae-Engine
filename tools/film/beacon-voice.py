#!/usr/bin/env python3
"""beacon-voice.py: the narration for "Why the Internet Is Still a Signal Fire".

  python beacon-voice.py <script.json> <out dir> [--model kokoro-v1.0.onnx] [--voices voices-v1.0.bin]

Speaks each line of the script with Kokoro (an open speech model that runs on this machine: pip install
kokoro-onnx soundfile; the two model files are on the kokoro-onnx releases page), one file a line in
<out dir>/lines, so a line that is changed is the only one spoken again. A line's "say" is what is spoken where
the written text would be misread (years, names); "text" is what the captions show.

Lines that have a start time "t" (seconds) are then laid into <out dir>/voice.wav at those times, and
<out dir>/captions.srt is written to match. Without times it only reports how long each line runs, which is
how the film's timings were set.
"""
import argparse, hashlib, json, os, re, sys
import numpy as np, soundfile as sf

ap = argparse.ArgumentParser(); ap.add_argument('script'); ap.add_argument('out')
ap.add_argument('--model', default='kokoro-v1.0.onnx'); ap.add_argument('--voices', default='voices-v1.0.bin')
a = ap.parse_args()
S = json.load(open(a.script)); voice, speed = S['voice'], S.get('speed', 1.0)
os.makedirs(os.path.join(a.out, 'lines'), exist_ok=True)
kokoro = None
SR = 24000
durs = {}
for L in S['lines']:
    said = L.get('say', L['text'])
    key = hashlib.sha1(f'{voice}|{speed}|{said}'.encode()).hexdigest()[:10]
    path = os.path.join(a.out, 'lines', f"{L['id']}-{key}.wav")
    if not os.path.exists(path):
        if kokoro is None:
            from kokoro_onnx import Kokoro
            kokoro = Kokoro(a.model, a.voices)
        x, sr = kokoro.create(said, voice=voice, speed=speed, lang='en-gb' if voice[0] == 'b' else 'en-us')
        assert sr == SR
        # trim the silence at each end, keep a breath of it
        loud = np.flatnonzero(np.abs(x) > 0.004); x = x[max(0, loud[0] - 600): loud[-1] + 2400]
        sf.write(path, x, SR)
    L['_path'] = path; durs[L['id']] = sf.info(path).duration
timed = [L for L in S['lines'] if 't' in L]
for L in S['lines']:
    print(f"{L['id']:4} {L.get('t', ''):>7} {durs[L['id']]:6.2f}  {L['text'][:70]}")
print(f"spoken: {sum(durs.values()):.1f} s in {len(durs)} lines, {sum(len(L['text'].split()) for L in S['lines'])} words")
if len(timed) != len(S['lines']): sys.exit(0)
end = max(L['t'] + durs[L['id']] for L in timed) + 1.0
out = np.zeros(int(end * SR), dtype=np.float32)
for i, L in enumerate(timed):
    x, _ = sf.read(L['_path'], dtype='float32'); o = int(L['t'] * SR); out[o:o + len(x)] += x
    if i + 1 < len(timed) and L['t'] + durs[L['id']] > timed[i + 1]['t'] - 0.15: print(f"!! {L['id']} runs into {timed[i + 1]['id']}")
sf.write(os.path.join(a.out, 'voice.wav'), out, SR)
# captions: a line is cut at sentence ends and long commas into pieces, timed by their share of the letters
def stamp(t): ms = int(round(t * 1000)); return f"{ms // 3600000:02}:{ms // 60000 % 60:02}:{ms // 1000 % 60:02},{ms % 1000:03}"
n = 0; srt = []
for L in timed:
    parts = [p.strip() for p in re.split(r'(?<=[.?!:])\s+', L['text']) if p.strip()]
    pieces = []
    for p in parts:
        while len(p) > 84:
            cut = p.rfind(', ', 30, 84); cut = cut + 1 if cut > 0 else p.rfind(' ', 0, 84)
            pieces.append(p[:cut].strip()); p = p[cut:].strip()
        pieces.append(p)
    total = sum(len(p) for p in pieces); t = L['t']; d = durs[L['id']] - 0.1
    for p in pieces:
        dt = d * len(p) / total; n += 1; srt.append(f"{n}\n{stamp(t)} --> {stamp(t + dt - 0.04)}\n{p}\n"); t += dt
open(os.path.join(a.out, 'captions.srt'), 'w').write('\n'.join(srt))
print(f"voice.wav {end:.1f} s, captions.srt {n} captions")
