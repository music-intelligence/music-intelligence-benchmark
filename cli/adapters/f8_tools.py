#!/usr/bin/env python3
"""F8 tool condition: run the fixed analysis toolkit on every item's audio.

The toolkit is pinned and the same for every system: Basic Pitch transcribes the audio to note
events and librosa estimates tempo, beats and onsets. Its output is given to a system next to the
audio in the tool condition, so tool uplift measures what these tools add, not native hearing.

Run with the toolkit's own venv (basic-pitch[onnx] 0.4.0, librosa 0.11.0):
  .data/f8-tools/.venv/bin/python cli/adapters/f8_tools.py --items generation/<exp>/items
Writes <items>/tools/<id>.json for every item that has none yet, one item at a time.
"""
import argparse
import json
import logging
import sys
import warnings
from importlib.metadata import version
from pathlib import Path

warnings.filterwarnings("ignore")
logging.disable(logging.WARNING)

import librosa  # noqa: E402
import numpy as np  # noqa: E402
from basic_pitch import ICASSP_2022_MODEL_PATH  # noqa: E402
from basic_pitch.inference import Model, predict  # noqa: E402

NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]


def name(p):
    return f"{NAMES[p % 12]}{p // 12 - 1}"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--items", required=True, type=Path)
    a = ap.parse_args()
    out = a.items / "tools"
    out.mkdir(exist_ok=True)
    model_path = Path(str(ICASSP_2022_MODEL_PATH)).with_suffix(".onnx")
    model = Model(model_path)
    versions = {"basic-pitch": version("basic-pitch"), "librosa": version("librosa"), "onnxruntime": version("onnxruntime"),
                "basic_pitch_model": model_path.name}
    items = [json.loads(l) for f in ("public.jsonl", "hidden.jsonl") if (a.items / f).exists() for l in open(a.items / f)]
    for it in items:
        dest = out / f"{it['id']}.json"
        if dest.exists():
            continue
        audio = str(a.items / it["audio"])
        # Basic Pitch with its default thresholds: note events with onset, offset, pitch and amplitude.
        _, _, notes = predict(audio, model)
        notes = sorted(
            ({"onset_s": round(float(s), 3), "offset_s": round(float(e), 3), "pitch": int(p), "name": name(int(p)),
              "amplitude": round(float(amp), 2)} for s, e, p, amp, _ in notes),
            key=lambda n: (n["onset_s"], n["pitch"]),
        )
        y, sr = librosa.load(audio, sr=22050, mono=True)
        tempo, beats = librosa.beat.beat_track(y=y, sr=sr, units="time")
        onsets = librosa.onset.onset_detect(y=y, sr=sr, units="time")
        res = {
            "item": it["id"],
            "versions": versions,
            "transcription": notes,
            "tempo_bpm": round(float(np.atleast_1d(tempo)[0]), 1),
            "beats_s": [round(float(t), 3) for t in beats],
            "onsets_s": [round(float(t), 3) for t in onsets],
        }
        dest.write_text(json.dumps(res) + "\n")
        print(f"{it['id']}: {len(notes)} notes, {res['tempo_bpm']} BPM", file=sys.stderr)


if __name__ == "__main__":
    main()
