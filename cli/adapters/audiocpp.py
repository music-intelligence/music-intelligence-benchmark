#!/usr/bin/env python3
"""mib adapter for audio.cpp (github.com/0xShug0/audio.cpp): one song from any
music family audio.cpp runs, through its audiocpp_cli.

audio.cpp gives every family the same command line (--task gen --family X --model
M --backend B --out F), but each family reads the prompt, lyrics and length from
different flags. FAMILIES below holds that mapping, taken from audio.cpp's
docs/music_generation.md; a new model needs one entry there and a system YAML.

mib's inputs: --prompt (the brief's prompt, passed unchanged), --lyrics (the
brief's lyrics; a family may rename section tags to the ones it was trained on),
--max-duration (the task's limit; capped at the family's own maximum where it
has one), --seed, --output. Anything after "--" goes to audiocpp_cli as is (for
example --temperature 1.0 or --request-option key=value), so a system YAML can
pin settings without a new adapter.

Needs only the standard library: run it with any python3. Prints one line
starting with "MIB_AUDIOCPP " holding JSON about the run, for mib's record:
the exact command, the audio.cpp build (version and sha256 of the binary), the
GPU (name, memory, driver, CUDA), peak GPU memory during the run, audio.cpp's
metrics and stage timings, the output's length and format, the machine (CPU,
RAM, Vast instance id when there is one) and the weights' manifest
(.mib-manifest.json from hf_fetch.py: repo, commit, sha256 per file).
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from runinfo import VramPeak, audio_info, gpu_info, machine_info, sh, sha256  # noqa: E402


def heartmula_lyrics(text: str) -> tuple[str, list[dict]]:
    """HeartMuLa (heartlib's README) uses [Intro] [Verse] [Prechorus] [Chorus]
    [Bridge] [Outro]. Brief tags are lower case, numbered ("verse 2") or
    hyphenated ("pre-chorus"); only the tag is rewritten, the words stay."""
    names = {"intro": "Intro", "verse": "Verse", "pre-chorus": "Prechorus", "prechorus": "Prechorus",
             "chorus": "Chorus", "bridge": "Bridge", "outro": "Outro"}
    mapping: list[dict] = []

    def tag(m: re.Match) -> str:
        brief = m.group(1).strip()
        base = re.sub(r"\s*\d+$", "", brief).lower()
        new = names.get(base)
        if new is None:
            return m.group(0)
        if new != brief:
            mapping.append({"brief": brief, "model": new})
        return f"[{new}]"

    lines = [re.sub(r"^\s*\[([^\]]+)\]\s*$", tag, l) for l in text.splitlines()]
    return "\n".join(lines), mapping


# Per family: how mib's inputs become audiocpp_cli flags.
#   prompt / lyrics / duration: a flag ("--text") or a request option ("@tags").
#   max_s: the family's own length limit, if it has one.
#   lyrics_fn: optional section-tag conversion.
#   fixed: flags always added for this family.
# Only heartmula is tried in mib so far; the rest follow audio.cpp's docs.
FAMILIES: dict[str, dict] = {
    "heartmula": {
        "prompt": "@tags", "lyrics": "--lyrics", "duration": "@duration_sec",
        "max_s": 240.0,  # heartlib's max_audio_length_ms default (240000)
        "lyrics_fn": heartmula_lyrics, "needs_lyrics": True,
    },
    "ace-step": {
        "prompt": "--text", "lyrics": "--lyrics", "duration": "--duration-seconds",
        "fixed": ["--task-route", "text2music"],
    },
    "stable-audio": {"prompt": "--text", "lyrics": None, "duration": "--duration-seconds"},
    # duration_sec is MiniMax's frame budget, not a fixed length: the song may end sooner.
    "minimax_music3": {"prompt": "--text", "lyrics": "@lyrics", "duration": "@duration_sec", "needs_lyrics": True},
}


def opt(flag: str, value: str) -> list[str]:
    """A flag, or a request option when the name starts with "@"."""
    return ["--request-option", f"{flag[1:]}={value}"] if flag.startswith("@") else [flag, value]


def find_cli(given: str | None) -> str:
    for c in (given, os.environ.get("AUDIOCPP_CLI"), shutil.which("audiocpp_cli"),
              "/opt/homebrew/bin/audiocpp_cli", "/usr/local/bin/audiocpp_cli"):
        if c and Path(c).exists():
            return c
    sys.exit("audiocpp_cli not found: install audio.cpp (brew tap 0xShug0/audio-cpp && brew install audio-cpp) or set AUDIOCPP_CLI")


def main() -> None:
    argv = sys.argv[1:]
    extra = argv[argv.index("--") + 1:] if "--" in argv else []
    argv = argv[: argv.index("--")] if "--" in argv else argv

    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--family", required=True, choices=sorted(FAMILIES))
    p.add_argument("--model", required=True, help="GGUF file or model directory")
    p.add_argument("--prompt", required=True)
    p.add_argument("--lyrics", default="")
    p.add_argument("--max-duration", type=float, help="the task's limit in seconds")
    p.add_argument("--seed", type=int, required=True)
    p.add_argument("--output", required=True, help="WAV path")
    p.add_argument("--backend", default="metal")
    p.add_argument("--cli", help="audiocpp_cli path (default: $AUDIOCPP_CLI or PATH)")
    a = p.parse_args(argv)

    fam = FAMILIES[a.family]
    cli = find_cli(a.cli)
    model = Path(a.model).resolve()
    if not model.exists():
        sys.exit(f"model not found: {model}")

    lyrics, mapping = a.lyrics, []
    if lyrics.strip() and fam.get("lyrics_fn"):
        lyrics, mapping = fam["lyrics_fn"](lyrics)
    if fam.get("needs_lyrics") and not lyrics.strip():
        sys.exit(f"{a.family} needs lyrics")
    if lyrics.strip() and not fam.get("lyrics"):
        sys.exit(f"{a.family} takes no lyrics")

    cap = None
    if a.max_duration is not None and fam.get("duration"):
        cap = min(a.max_duration, fam["max_s"]) if fam.get("max_s") else a.max_duration

    cmd = [cli, "--task", "gen", "--family", a.family, "--model", str(model), "--backend", a.backend,
           *fam.get("fixed", []), *opt(fam["prompt"], a.prompt)]
    if lyrics.strip():
        cmd += opt(fam["lyrics"], lyrics)
    if cap is not None:
        cmd += opt(fam["duration"], f"{cap:g}")
    out = Path(a.output).resolve()
    cmd += ["--seed", str(a.seed), "--out", str(out), "--out-format", "pcm24", "--metrics", "--log", *extra]

    manifest = (model if model.is_dir() else model.parent) / ".mib-manifest.json"
    info = {"cli": cli, "cli_sha256": sha256(cli), "version": sh([cli, "--version"]),
            "family": a.family, "model": str(model), "backend": a.backend, "seed": a.seed,
            "cap_s": cap, "family_max_s": fam.get("max_s"), "lyrics": lyrics if lyrics != a.lyrics else None,
            "section_mapping": mapping, "extra": extra, "command": cmd,
            "weights": json.loads(manifest.read_text()) if manifest.is_file() else None,
            "gpu": gpu_info(), "machine": machine_info()}
    t0 = time.time()
    vram = VramPeak()
    # --log prints a [TIMING] line per stage and chunk: those are summed into
    # info["timings_ms"] instead of filling mib's record; everything else
    # streams through. --metrics prints key=value lines (wall time, RTF, …).
    metrics: dict[str, str] = {}
    timings: dict[str, float] = {}
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace")
    for line in proc.stdout:
        t = re.match(r"\[TIMING [^\]]*\]\s+(\S+_ms)\s+([\d.]+)\s*$", line)
        if t:
            timings[t.group(1)] = round(timings.get(t.group(1), 0) + float(t.group(2)), 1)
            continue
        m = re.match(r"^(metrics\.[\w.]+)=(.*)$", line.strip())
        if m:
            metrics[m.group(1)[8:]] = m.group(2)
        sys.stdout.write(line)
        sys.stdout.flush()
    code = proc.wait()
    info.update(exit_code=code, generate_s=round(time.time() - t0, 1), peak_vram_mib=vram.stop(),
                metrics=metrics, timings_ms={k: v for k, v in timings.items() if k.endswith("total_ms") or k == "session.wall_ms"},
                audio=audio_info(out) if out.exists() else None)
    print("MIB_AUDIOCPP " + json.dumps(info, ensure_ascii=False), flush=True)
    if code != 0:
        sys.exit(f"audiocpp_cli failed with exit code {code}")
    if not out.exists():
        sys.exit(f"audiocpp_cli finished but wrote nothing at {out}")


if __name__ == "__main__":
    main()
