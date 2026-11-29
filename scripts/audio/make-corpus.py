"""
Six generated two-voice conversations to measure the real audio front end against a known timeline.
The voices are generated (Piper). Sentences and gaps are seeded: turn gaps mostly 0.2 to 0.7 s, one in six a
real pause of 1.8 to 3.2 s. Writes WAV (kept out of git) and a JSON annotation (committed).

  python3 scripts/audio/make-corpus.py --voices /path/to/voices --out data/generated
"""
import argparse, json, wave, io
import numpy as np
from piper import PiperVoice

ap = argparse.ArgumentParser()
ap.add_argument('--voices', required=True)
ap.add_argument('--out', required=True)
args = ap.parse_args()
SR = 16000
names = ['en_US-ryan-medium', 'en_GB-jenny_dioco-medium', 'en_US-lessac-medium', 'en_GB-alan-medium']
V = {n: PiperVoice.load(f'{args.voices}/{n}.onnx') for n in names}
PAIRS = [('en_US-ryan-medium', 'en_GB-jenny_dioco-medium'), ('en_GB-alan-medium', 'en_US-lessac-medium'), ('en_US-lessac-medium', 'en_GB-alan-medium'),
         ('en_GB-jenny_dioco-medium', 'en_US-ryan-medium'), ('en_US-ryan-medium', 'en_GB-alan-medium'), ('en_GB-jenny_dioco-medium', 'en_US-lessac-medium')]
BANK = [
    'The shipment left the warehouse at nine and should reach the port before noon.',
    'Can you confirm the price for the larger order before we sign anything?',
    'I think we should move the delivery to Thursday, the drivers are fully booked on Wednesday.',
    'That sounds reasonable, as long as the paperwork is ready on our side.',
    'We had a similar problem last quarter and it took almost two weeks to fix.',
    'Let me check with the team and come back to you this afternoon.',
    'The new route saves about forty minutes, but it adds a toll on the way back.',
    'I would rather keep the old schedule until the contract is renewed.',
    'Could you send me the updated invoice with the revised rates?',
    'Yes, of course. I will ask accounts to send it over today.',
    'The customer has asked for a signature at the loading dock this time.',
    'Then we need two people on site, one to load and one to check the count.',
    'I am not sure the warehouse can handle that many pallets on a single day.',
    'We can split it across two days if that helps your planning.',
    'That would be much better. Thank you for being flexible about it.',
    'Before we finish, I want to go over the insurance terms one more time.',
    'Everything is covered up to the declared value, nothing above that.',
    'Good. Then I think we have covered everything we needed to today.',
    'One last thing, who will be the contact for urgent changes next month?',
    'It will be Omar in operations, and I will copy you on every message.',
]

def say(voice, text):
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as w:
        voice.synthesize_wav(text, w)
    buf.seek(0)
    with wave.open(buf, 'rb') as r:
        sr = r.getframerate()
        x = np.frombuffer(r.readframes(r.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    if sr != SR:
        n = int(len(x) * SR / sr)
        x = np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x)
    return x / (np.max(np.abs(x)) + 1e-6) * 0.5

import os
os.makedirs(args.out, exist_ok=True)
for k, (va, vb) in enumerate(PAIRS, start=1):
    rng = np.random.default_rng(100 + k)
    room = lambda n: (rng.standard_normal(n) * 0.0016 * (1 + 0.5 * (k % 3))).astype(np.float32)
    out = [room(SR)]; segs = []; t = 1.0
    speaker = 'other'
    sents = list(rng.permutation(len(BANK)))[:11]
    for i, si in enumerate(sents):
        if i > 0 and rng.random() > 0.25:
            speaker = 'self' if speaker == 'other' else 'other'
        gap = float(rng.uniform(1.8, 3.2)) if (i > 0 and rng.random() < 1 / 6) else float(rng.uniform(0.2, 0.7))
        if i == 0: gap = 0.8
        g = int(SR * gap); out.append(room(g)); t += gap
        x = say(V[va if speaker == 'other' else vb], BANK[si])
        out.append(x + room(len(x)))
        segs.append({'role': speaker, 'start': round(t, 3), 'end': round(t + len(x) / SR, 3), 'gapBefore': round(gap, 2), 'text': BANK[si]})
        t += len(x) / SR
    out.append(room(SR * 4))
    pcm = (np.clip(np.concatenate(out), -1, 1) * 32767).astype(np.int16)
    with wave.open(f'{args.out}/conv-{k}.wav', 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
    json.dump({'generated': True, 'voices': {'other': va, 'self': vb}, 'sampleRate': SR, 'durationSec': round(len(pcm) / SR, 2), 'segments': segs}, open(f'{args.out}/conv-{k}.json', 'w'), indent=1)
    print('conv', k, round(len(pcm) / SR, 1), 's', va, vb)
