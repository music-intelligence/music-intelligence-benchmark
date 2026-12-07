#!/usr/bin/env python3
"""Separate the vocal out of a song for MIB's F5 vocal-separation task.

One adapter for the open separators MIB runs locally:

  --engine audio-separator  python-audio-separator (BS-RoFormer, Mel-Band RoFormer,
                            HTDemucs…): --model is the checkpoint's file name as
                            audio-separator lists it (audio-separator --list_models).
  --engine open-unmix       Open-Unmix (pip openunmix): --model is the pretrained
                            set (umxhq, umxl…).

It writes only the vocal stem, as FLAC, at --output. Nothing is changed in the
stem: no normalising, trimming or fades (mib normalises loudness for listening
when it imports the take, the same for every system).

Prints one line starting with "MIB_SEPARATE " holding JSON about the run (engine,
checkpoint and its SHA-256, device, timings, versions) for mib's record.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import platform
import re
import shutil
import subprocess
import sys
import tempfile
import time
from importlib import metadata
from pathlib import Path


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def version(pkg: str) -> str | None:
    try:
        return metadata.version(pkg)
    except metadata.PackageNotFoundError:
        return None


def device() -> str:
    try:
        import torch

        if torch.cuda.is_available():
            return "cuda: " + torch.cuda.get_device_name(0)
        if torch.backends.mps.is_available():
            return "mps"
    except Exception:
        pass
    return "cpu"


def to_flac(src: Path, dst: Path) -> None:
    # Lossless: same samples, same rate and channels, only the container changes.
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-c:a", "flac", str(dst)], check=True)


def audio_separator(a, work: Path) -> tuple[Path, dict]:
    model_dir = Path(a.model_dir).expanduser()
    cmd = [str(Path(sys.executable).parent / "audio-separator"), str(a.input), "--model_filename", a.model,
           "--model_file_dir", str(model_dir), "--output_format", "FLAC", "--single_stem", "Vocals",
           "--output_dir", str(work)]
    subprocess.run(cmd, check=True, stdout=sys.stderr)
    stems = [p for p in work.iterdir() if p.suffix.lower() == ".flac" and "vocals" in p.name.lower()]
    if len(stems) != 1:
        sys.exit(f"audio-separator wrote {len(stems)} vocal stems in {work}, expected one: {[p.name for p in work.iterdir()]}")
    # The checkpoint (and its config, for RoFormers) that audio-separator downloaded or found.
    stem = Path(a.model).stem
    weights = sorted(p for p in model_dir.glob(stem + ".*") if p.is_file())
    # A Demucs bag (htdemucs_ft.yaml) only names its models by signature; the
    # weights are the <signature>-<hash>.th files beside it.
    for f in list(weights):
        if f.suffix == ".yaml":
            for sig in dict.fromkeys(re.findall(r"\b[0-9a-f]{8}\b", f.read_text())):
                weights += sorted(model_dir.glob(sig + "-*.th"))
    return stems[0], {
        "command": cmd,
        "weights": [{"file": p.name, "bytes": p.stat().st_size, "sha256": sha256(p)} for p in weights],
        "versions": {"audio-separator": version("audio-separator"), "torch": version("torch"), "onnxruntime": version("onnxruntime")},
    }


def open_unmix(a, work: Path) -> tuple[Path, dict]:
    # In process, not the umx command: umx loads audio through torchaudio, which
    # now needs TorchCodec. soundfile reads the FLAC instead; the separation is
    # openunmix's own predict.separate with umx's defaults (niter 1, no residual,
    # Wiener window 300, torch filterbank) on the CPU, as umx runs on a Mac.
    import numpy as np
    import soundfile as sf
    import torch
    from openunmix import predict

    data, rate = sf.read(str(a.input), dtype="float32", always_2d=True)  # (samples, channels)
    if data.shape[1] == 1:
        data = np.repeat(data, 2, axis=1)  # the model is stereo
    audio = torch.from_numpy(data.T.copy())  # (channels, samples)
    # All four of the model's targets, as Open-Unmix is evaluated: its Wiener (EM)
    # step shares the mix out among them and refuses a single target. Only the vocal is kept.
    params = {"model": a.model, "targets": "all (vocals kept)", "niter": 1, "residual": False, "wiener_win_len": 300,
              "filterbank": "torch", "device": "cpu"}
    est = predict.separate(audio, rate=rate, model_str_or_path=a.model, targets=None, niter=1,
                           residual=False, wiener_win_len=300, filterbank="torch", device="cpu")
    vocals = est["vocals"][0].detach().cpu().numpy().T  # (samples, channels), at the model's rate
    out_rate = 44100  # Open-Unmix works at 44.1 kHz and returns its estimate there
    flac = work / "vocals.flac"
    sf.write(str(flac), vocals, out_rate, format="FLAC", subtype="PCM_24")

    # torch.hub keeps the pretrained weights in its cache.
    hub = Path(torch.hub.get_dir()) / "checkpoints"
    weights = sorted(p for p in hub.glob("vocals-*.pth")) if hub.exists() else []
    return flac, {
        "command": ["openunmix.predict.separate", params],
        "input_rate": rate,
        "output_rate": out_rate,
        "weights": [{"file": p.name, "bytes": p.stat().st_size, "sha256": sha256(p)} for p in weights],
        "versions": {"openunmix": version("openunmix"), "torch": version("torch"), "soundfile": version("soundfile")},
    }


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--engine", required=True, choices=["audio-separator", "open-unmix"])
    p.add_argument("--model", required=True)
    p.add_argument("--model-dir", default="models", help="audio-separator: where checkpoints are kept")
    p.add_argument("--input", required=True, type=Path, help="the song (lossless)")
    p.add_argument("--output", required=True, type=Path, help="the vocal stem, .flac")
    a = p.parse_args()
    if a.output.suffix.lower() != ".flac":
        sys.exit("--output must be a .flac file")
    if not a.input.exists():
        sys.exit(f"no such input: {a.input}")

    t0 = time.time()
    with tempfile.TemporaryDirectory(prefix="mib-separate-") as tmp:
        work = Path(tmp)
        stem, info = (audio_separator if a.engine == "audio-separator" else open_unmix)(a, work)
        a.output.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(stem), a.output)
    report = {
        "engine": a.engine,
        "model": a.model,
        "stem": "vocals",
        "input_sha256": sha256(a.input),
        "device": "cpu" if a.engine == "open-unmix" else device(),  # Open-Unmix is run on the CPU (see open_unmix)
        "machine": f"{platform.system()} {platform.machine()}",
        "separate_s": round(time.time() - t0, 2),
        **info,
    }
    print("MIB_SEPARATE " + json.dumps(report, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
