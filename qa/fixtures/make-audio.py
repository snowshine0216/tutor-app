#!/usr/bin/env python3
"""Synthetic child lines for the voice journeys (J4, J5), spoken by macOS TTS (never the child's voice).

The scripted fake voice (qa/e2e/fake-voice-script.ts) tells the lines apart by how long they are, so the first line of
each journey has a clearly different length: J4 opens with a long sentence, J5 with a short one.

Usage: python3 qa/fixtures/make-audio.py   (macOS: say + afconvert; writes qa/fixtures/audio/*.wav and MANIFEST.json)
"""
import hashlib
import json
import os
import sys
import subprocess
import tempfile
import wave

VOICE = "Tingting"
# --out DIR writes elsewhere: the pre-commit hook regenerates into a temp folder and compares bytes (QD16).
OUT = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else os.path.join(os.path.dirname(os.path.abspath(__file__)), "audio")
LINES = {
    "check.wav": "喵老师，帮我看看今天的数学作业，好不好呀？",
    "thirteen.wav": "是十三。",
    "tian.wav": "田字怎么写？",
    "read.wav": "这个字怎么读？",
    "teach-question.wav": "为什么不用三减？",
    "teach-not-enough.wav": "不够。",
    "teach-five.wav": "五。",
    "teach-recap.wav": "从十里减。",
    "understand-ok.wav": "好。",
    "understand-fly.wav": "飞走。",
    "understand-left.wav": "剩下。",
    "understand-birds.wav": "有十三只鸟，飞走了五只，问还剩几只。",
}


def speak(name, text):
    path = os.path.join(OUT, name)
    with tempfile.TemporaryDirectory() as tmp:
        aiff = os.path.join(tmp, "line.aiff")
        subprocess.run(["say", "-v", VOICE, "-o", aiff, text], check=True)
        subprocess.run(["afconvert", "-f", "WAVE", "-d", "LEI16@16000", "-c", "1", aiff, path], check=True)
    with wave.open(path) as w:
        ms = round(w.getnframes() * 1000 / w.getframerate())
    return {"file": name, "text": text, "ms": ms, "sha256": hashlib.sha256(open(path, "rb").read()).hexdigest()}


def main():
    os.makedirs(OUT, exist_ok=True)
    files = [speak(name, text) for name, text in LINES.items()]
    manifest = {"generator": "qa/fixtures/make-audio.py", "synthetic": True, "voice": VOICE, "files": files}
    with open(os.path.join(OUT, "MANIFEST.json"), "w") as f:
        json.dump(manifest, f, indent=2, ensure_ascii=False)
        f.write("\n")
    for e in files:
        print(e["file"], e["ms"], "ms", e["sha256"][:12])


if __name__ == "__main__":
    main()
