"""Generates narration WAVs with Piper (offline neural TTS). The narrator voice is generated and labelled as such in the video."""
import json, sys, wave
from piper import PiperVoice
voice = PiperVoice.load(sys.argv[1])
lines = json.load(open(sys.argv[2]))
for k, text in lines.items():
    with wave.open(f'{sys.argv[3]}/n-{k}.wav', 'wb') as w:
        voice.synthesize_wav(text, w)
    print(k)
