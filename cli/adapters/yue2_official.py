#!/usr/bin/env python3
"""mib adapter for YuE2 with its official inference package (yue2_infer, from the
model's own Hugging Face repo): BF16 language models and the FP32 YuE2-Vae
decoder, as the model card documents, on an NVIDIA GPU worker.

Run with the environment setup_yue2.sh made (its python). Loads the pipeline once,
then makes --batch songs from the same brief, seeds seed, seed+1, …, so one run
fills a brief's open takes and loading is paid once.

mib's inputs: --prompt (the brief's prompt, as the style), --lyrics (the brief's
lyrics; section tags are written the way YuE2 learned them, "[verse]" →
"[Verse]", and the change is recorded, as for the GGUF builds), --seed, --output
(a .json receipt naming the songs, mib's output: json). Everything else is the
package's default: cot="full" (YuE2 writes its own melody and chords first),
its sampling settings and decoder. Nothing caps the length: YuE2 ends its songs.

Prints one line starting with "MIB_YUE2 " holding JSON for mib's record: the
package and its versions, the pipeline's call signature, the weights
(hf_fetch.py's manifests), the GPU, peak GPU memory, the machine, load and
generation times, and for each song its seed, the ABC score and its audio.
"""
from __future__ import annotations

import argparse
import importlib.metadata as md
import inspect
import json
import os
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from runinfo import VramPeak, audio_info, gpu_info, machine_info  # noqa: E402
from yue2cpp import manifest_of, yue_lyrics  # noqa: E402  (the same lyrics tags as the GGUF builds)


def versions() -> dict:
    out = {}
    for p in ("yue2_infer", "torch", "transformers", "flash_attn", "huggingface_hub"):
        try:
            out[p] = md.version(p)
        except md.PackageNotFoundError:
            out[p] = None
    return out


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--model", required=True, help="YuE2-3B folder")
    p.add_argument("--vae", required=True, help="YuE2-Vae folder")
    p.add_argument("--prompt", required=True)
    p.add_argument("--lyrics", default="")
    p.add_argument("--seed", type=int, required=True)
    p.add_argument("--batch", type=int, default=1)
    p.add_argument("--output", required=True, help=".json receipt")
    a = p.parse_args()
    out = Path(a.output).resolve()
    if out.suffix != ".json":
        sys.exit("--output must be a .json receipt")
    work = out.parent
    lyrics, mapping = yue_lyrics(a.lyrics) if a.lyrics.strip() else ("", [])
    os.environ.setdefault("HF_HUB_OFFLINE", "1")  # the weights are already here, at the pinned commit

    import torch
    from yue2 import YuE2Pipeline

    info: dict = {"engine": "yue2_infer (official, PyTorch)", "versions": versions(),
                  "python": sys.version.split()[0], "model": a.model, "vae": a.vae,
                  "weights": manifest_of(Path(a.model) / "model.safetensors"),
                  "vae_weights": manifest_of(Path(a.vae) / "model.safetensors"),
                  "call": {"style": a.prompt, "lyrics": lyrics, "cot": "full"},
                  "lyrics": lyrics if lyrics != a.lyrics else None, "section_mapping": mapping,
                  "batch": a.batch, "gpu": gpu_info(), "machine": machine_info(),
                  "cuda": torch.version.cuda}
    vram = VramPeak()
    t0 = time.time()
    pipe = YuE2Pipeline.from_pretrained(a.model, device="cuda", vae=a.vae)
    info["load_s"] = round(time.time() - t0, 1)
    try:
        info["signature"] = str(inspect.signature(pipe.__call__))
    except (TypeError, ValueError):
        info["signature"] = None

    songs, made = [], []
    t1 = time.time()
    try:
        for i in range(a.batch):
            seed = a.seed + i
            ts = time.time()
            song = pipe(style=a.prompt, lyrics=lyrics, cot="full", seed=seed)
            name = f"{out.name}-{i + 1}.flac"
            song.save(str(work / name))
            # The model's own artifacts (score, settings): only the small text ones go in the record.
            with tempfile.TemporaryDirectory() as art:
                song.save_artifacts(art)
                texts = {}
                for f in sorted(Path(art).rglob("*")):
                    if f.is_file() and f.suffix in (".abc", ".json", ".txt") and f.stat().st_size < 200_000:
                        texts[str(f.relative_to(art))] = f.read_text(errors="replace")
            meta = {"index": i, "seed": seed, "generate_s": round(time.time() - ts, 1),
                    "score_abc": next((v for k, v in texts.items() if k.endswith(".abc")), None),
                    "artifacts": {k: v for k, v in texts.items() if not k.endswith(".abc")},
                    "audio": audio_info(work / name)}
            songs.append(meta)
            made.append({"file": name, "metadata": meta})
            print(f"song {i + 1} of {a.batch}: {meta['generate_s']} s", flush=True)
    finally:
        info.update(generate_s=round(time.time() - t1, 1), peak_vram_mib=vram.stop(), songs=songs)
        try:
            pipe.close()
        except Exception:  # noqa: BLE001
            pass
        print("MIB_YUE2 " + json.dumps(info, ensure_ascii=False), flush=True)
    out.write_text(json.dumps({"songs": made}, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
