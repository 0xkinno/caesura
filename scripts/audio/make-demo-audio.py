"""
Generates the demo conversation: two generated voices (Piper, offline neural TTS), a supplier and the wearer,
laid out on a timeline with realistic gaps and two deliberate pauses. Writes a 16 kHz mono WAV and a JSON sidecar
with the role of every utterance. The voices are generated and are labelled as such everywhere they are used.

  python3 scripts/audio/make-demo-audio.py --voices /path/to/voices --out apps/site/public/demo
"""
import argparse, json, wave, io, random
import numpy as np
from piper import PiperVoice

ap = argparse.ArgumentParser()
ap.add_argument('--voices', required=True)
ap.add_argument('--out', required=True)
args = ap.parse_args()

SR = 16000
other = PiperVoice.load(f'{args.voices}/en_US-ryan-medium.onnx')
self_ = PiperVoice.load(f'{args.voices}/en_GB-jenny_dioco-medium.onnx')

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
    return x

# (role, text, gap before in seconds). Gaps of 0.2 to 0.6 s are normal turn gaps. Two longer pauses are the lulls.
SCRIPT = [
    ('other', 'Thanks for coming in today. As I said on the phone, our new pallet rates start next month, and I wanted to walk you through the details.', 1.5),
    ('self',  'Yes, please go ahead. We move about forty pallets a week through the port.', 0.35),
    ('other', 'That is good volume. For that tier the rate drops by about eight percent, and we can guarantee the loading windows in the morning.', 0.3),
    ('self',  'That works for us. Can you put the loading windows in writing?', 0.45),
    ('other', 'Of course. I will send that over today. Is there anything else you would like to cover?', 2.3),   # a short pause: a card appears and is hidden when speech resumes
    ('self',  'Just the insurance terms, and then I think we are done.', 0.4),
    ('other', 'Sure. Insurance is included up to the declared value, and anything above that is a small surcharge per shipment.', 7.4),   # a long pause (under the 8 s that ends a conversation): time to read, tap, send and see it confirmed
    ('self',  'Understood. That is fair.', 0.4),
    ('other', 'Then we have a deal. I will have the contract ready for you on Thursday.', 0.35),
    ('self',  'Perfect. Thank you for your time.', 2.5),
]

rng = np.random.default_rng(7)
room = lambda n: (rng.standard_normal(n) * 0.0016).astype(np.float32)   # quiet room tone
out = [room(int(SR * 1.0))]
segments = []
t = 1.0
for role, text, gap in SCRIPT:
    g = int(SR * gap)
    out.append(room(g)); t += gap
    x = say(other if role == 'other' else self_, text)
    x = x / (np.max(np.abs(x)) + 1e-6) * 0.5
    out.append(x + room(len(x)))
    segments.append({'role': role, 'start': round(t, 3), 'end': round(t + len(x) / SR, 3), 'text': text})
    t += len(x) / SR
out.append(room(int(SR * 11)))
audio = np.concatenate(out)
pcm = np.clip(audio, -1, 1)
pcm = (pcm * 32767).astype(np.int16)
with wave.open(f'{args.out}/conversation.wav', 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
json.dump({'generated': True, 'voices': {'other': 'Piper en_US-ryan-medium (generated)', 'self': 'Piper en_GB-jenny_dioco-medium (generated)'},
           'sampleRate': SR, 'durationSec': round(len(pcm) / SR, 2), 'segments': segments}, open(f'{args.out}/conversation.json', 'w'), indent=2)
print('wrote', f'{args.out}/conversation.wav', round(len(pcm) / SR, 1), 's')
