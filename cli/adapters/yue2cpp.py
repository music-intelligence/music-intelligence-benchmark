#!/usr/bin/env python3
"""mib adapter for yue2.cpp's yue-synth (Ruach Studio's engine): one song from a
YuE2 GGUF in yue2.cpp's own format, such as goldhub/YuE2-RS-FTW-4.6B, which
audio.cpp's YuE2 loader does not read (its packed format and 28-layer config).

mib's inputs: --prompt (the brief's prompt, passed unchanged as the style line),
--lyrics (the brief's lyrics; section tags are written the way YuE2 learned
them, "[verse]" → "[Verse]", and the change is recorded), --max-duration (the
task's limit, as the request's duration cap: the model still ends the song
itself), --seed (used for both the score/music seed and the sound seed),
--output. The request is the model authors' recommended preset («Music · up to
8:00»: guidance 2.4 music / 1.6 lyrics, full score, 48 multistep steps, two
score retries); --set key=value (JSON value) overrides a field.

Prints one line starting with "MIB_YUE2CPP " holding JSON for mib's record: the
request, the engine build (build.json from build_yue2cpp.sh, sha256 of the
binary), the weights (hf_fetch.py's manifest), the GPU, peak GPU memory, the
machine, the ABC score the model wrote, the seeds and the output's format.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from runinfo import VramPeak, audio_info, gpu_info, machine_info, sha256  # noqa: E402

PRESET = {
    "cot": "full",
    "cfg_scale": 2.4,
    "cfg_lyrics": 1.6,
    "abc_sampling": {"temperature": 0.98, "top_p": 0.95, "top_k": 50, "repetition_penalty": 1.005,
                     "penalty_window": 100, "min_tokens": 200, "max_tokens": 6144},
    "semantic_sampling": {"temperature": 0.92, "top_p": 0.95, "top_k": 100, "repetition_penalty": 1.3,
                          "penalty_window": 100, "min_tokens": 750, "max_tokens": 12000},
    "steps": 48,
    "solver": "multistep",
    "plan_retries": 2,
    "output_format": "wav24",
}


def yue_lyrics(text: str) -> tuple[str, list[dict]]:
    """Brief tags are lower case and may be numbered ("verse 2", "pre-chorus");
    YuE2's are capitalised without numbers ("[Verse]", "[Pre-Chorus]"). Only the
    tag is rewritten, the words stay."""
    mapping: list[dict] = []

    def tag(m: re.Match) -> str:
        brief = m.group(1).strip()
        new = "-".join(w.capitalize() for w in re.sub(r"\s*\d+$", "", brief).split("-"))
        if new != brief:
            mapping.append({"brief": brief, "model": new})
        return f"[{new}]"

    return "\n".join(re.sub(r"^\s*\[([^\]]+)\]\s*$", tag, l) for l in text.splitlines()), mapping


def manifest_of(f: Path) -> dict | None:
    """hf_fetch.py's manifest for the folder a file was fetched into."""
    for d in [f.parent, *f.parent.parents]:
        m = d / ".mib-manifest.json"
        if m.is_file():
            return json.loads(m.read_text())
    return None


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--synth", required=True, help="yue-synth binary")
    p.add_argument("--model", required=True, help="YuE2 GGUF (yue2.cpp format)")
    p.add_argument("--vae", required=True, help="decoder GGUF")
    p.add_argument("--prompt", required=True)
    p.add_argument("--lyrics", default="")
    p.add_argument("--max-duration", type=float)
    p.add_argument("--seed", type=int, required=True)
    p.add_argument("--output", required=True, help="WAV path, or a .json path for a receipt naming the songs (mib's output: json)")
    p.add_argument("--batch", type=int, default=1,
                   help="songs from one run (lm_batch_size; music seeds seed, seed+1, …); above 1 needs a .json --output")
    p.add_argument("--device", default="CUDA0")
    p.add_argument("--set", action="append", default=[], metavar="KEY=JSON", help="override a request field")
    a = p.parse_args()
    if a.batch < 1:
        sys.exit("--batch must be 1 or more")

    synth, model, vae = Path(a.synth), Path(a.model), Path(a.vae)
    for f in (synth, model, vae):
        if not f.exists():
            sys.exit(f"not found: {f}")
    lyrics, mapping = yue_lyrics(a.lyrics) if a.lyrics.strip() else ("", [])

    req = {"style": a.prompt, "lyrics": lyrics, **json.loads(json.dumps(PRESET))}
    if a.max_duration is not None:
        req["duration"] = int(a.max_duration)
    if a.batch > 1:
        req["lm_batch_size"] = a.batch
    for kv in a.set:
        k, v = kv.split("=", 1)
        req[k] = json.loads(v)

    out = Path(a.output).resolve()
    work = out.parent
    receipt = out.suffix == ".json"
    if a.batch > 1 and not receipt:
        sys.exit("--batch above 1 needs a .json --output (a receipt)")
    # yue-synth numbers a batch's files by song and variation: x.wav -> x00.wav, x10.wav,
    # each with its replay request (x00.json: the song's exact seeds and tokens) and score.
    target = work / (out.stem + ".wav") if receipt else out
    req_path = work / (out.stem + ".request.json")
    score_path = work / (out.stem + ".abc")
    req_path.write_text(json.dumps(req, ensure_ascii=False, indent=2))

    cmd = [str(synth), "--model", str(model), "--vae", str(vae), "--request", str(req_path),
           "--device", a.device, "--lm-seed", str(a.seed), "--seed", str(a.seed),
           "--score", str(score_path), "--out", str(target)]
    build = synth.parent / "build.json"
    info = {"engine": "yue2.cpp (Ruach Studio)", "synth": str(synth), "synth_sha256": sha256(synth),
            "build": json.loads(build.read_text()) if build.is_file() else None,
            "model": str(model), "vae": str(vae), "device": a.device, "seed": a.seed, "batch": a.batch,
            "request": req, "lyrics": lyrics if lyrics != a.lyrics else None, "section_mapping": mapping,
            "command": cmd, "weights": manifest_of(model), "vae_weights": manifest_of(vae),
            "gpu": gpu_info(), "machine": machine_info()}

    env = {**os.environ, "LD_LIBRARY_PATH": f"{synth.parent}:{os.environ.get('LD_LIBRARY_PATH', '')}"}
    t0 = time.time()
    vram = VramPeak()
    log: list[str] = []
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace", env=env)
    for line in proc.stdout:
        sys.stdout.write(line)
        sys.stdout.flush()
        log.append(line.rstrip())
    code = proc.wait()

    def indexed(path: Path, i: int) -> Path:
        return path if a.batch == 1 else path.with_name(f"{path.stem}{i}0{path.suffix}")

    # One entry per song: its own seeds, music tokens, score and length.
    songs = []
    for i in range(a.batch):
        wav = indexed(target, i)
        replay = wav.with_suffix(".json")
        played = json.loads(replay.read_text()) if replay.is_file() else {}
        score = indexed(score_path, i)
        songs.append({"wav": wav, "metadata": {
            "index": i,
            "seeds": {k: played.get(k) for k in ("lm_seed", "seed") if k in played} or None,
            "semantic_tokens": len(str(played.get("semantic_tokens", "")).split(",")) if played.get("semantic_tokens") else None,
            "score_abc": score.read_text(errors="replace") if score.is_file() else None,
            "audio": audio_info(wav) if wav.exists() else None}})

    info.update(exit_code=code, generate_s=round(time.time() - t0, 1), peak_vram_mib=vram.stop(),
                stages=[l for l in log if re.search(r"(?i)\b(budget|stage|score|tokens|frames|loaded|fit|retry|guard|elapsed|took|done)\b", l)][-40:])
    if a.batch == 1:
        info.update(songs[0]["metadata"])
    else:
        info["songs"] = [s["metadata"] for s in songs]
    print("MIB_YUE2CPP " + json.dumps(info, ensure_ascii=False), flush=True)
    if code != 0:
        sys.exit(f"yue-synth failed with exit code {code}")

    if not receipt:
        if not out.exists():
            sys.exit(f"yue-synth finished but wrote nothing at {out}")
        return
    # The receipt mib reads (generate.output: json): files named <receipt>-N.wav beside it.
    made = []
    for n, s in enumerate(songs, 1):
        if not s["wav"].exists():
            sys.exit(f"yue-synth finished but wrote no song {n} at {s['wav']}")
        name = f"{out.name}-{n}.wav"
        s["wav"].rename(work / name)
        made.append({"file": name, "metadata": s["metadata"]})
    out.write_text(json.dumps({"songs": made}, ensure_ascii=False, indent=2) + "\n")

if __name__ == "__main__":
    main()
