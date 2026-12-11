#!/usr/bin/env python3
"""mib adapter for ACE Music v1 Flash on an NVIDIA GPU worker: one song through
the model's own resident service (start_acemusic.sh starts it before the take),
the same HTTP flow mib uses for the service on a Mac.

mib's inputs: --prompt (the brief's prompt, as the caption), --lyrics (as
written; empty for an instrumental, which the model turns into [Instrumental]),
--seed, --output (a .flac path). Length, tempo, key and language are left to the
model, as for any user.

Before the song the service's own description is checked against --expect
(KEY=VALUE on GET /api/info, e.g. flash_precision=BF16): a service started in
another setup is refused, nothing is generated.

Prints one line starting with "MIB_ACEMUSIC " holding JSON for mib's record: the
request and the service's answer with every default filled in, its /api/info,
/api/launch and /api/service/config, the CLI build (build.json), the weights
(hf_fetch.py's manifest), the GPU, peak GPU memory (the whole card, so the
resident service's models count), the machine, the song's events and timings.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from runinfo import VramPeak, audio_info, gpu_info, machine_info, sha256  # noqa: E402


def call(base: str, method: str, path: str, body: dict | None = None, timeout: float = 60) -> object:
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(base + path, data=data, method=method, headers={"content-type": "application/json"} if data else {})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        raw = r.read()
    try:
        return json.loads(raw)
    except ValueError:
        return raw.decode(errors="replace")


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--url", default="http://127.0.0.1:23765")
    p.add_argument("--bin", required=True, help="folder with the acemusic binary and build.json")
    p.add_argument("--models", required=True, help="models folder (hf_fetch.py's manifest)")
    p.add_argument("--prompt", required=True)
    p.add_argument("--lyrics", default="")
    p.add_argument("--seed", type=int, required=True)
    p.add_argument("--output", required=True, help=".flac path")
    p.add_argument("--expect", action="append", default=[], metavar="KEY=VALUE", help="refuse unless /api/info has it")
    p.add_argument("--timeout", type=float, default=3600)
    a = p.parse_args()
    base = a.url.rstrip("/")
    out = Path(a.output).resolve()

    described = {path: call(base, "GET", path) for path in ("/api/identity", "/api/info", "/api/launch", "/api/service/config")}
    info = described["/api/info"]
    for kv in a.expect:
        k, v = kv.split("=", 1)
        if str(info.get(k)) != v:  # type: ignore[union-attr]
            sys.exit(f"the service reports {k}={info.get(k)!r}, the system is declared with {v!r}; nothing was generated")  # type: ignore[union-attr]
    if info.get("readiness") != "ready":  # type: ignore[union-attr]
        sys.exit(f"the service is not ready: {info.get('readiness')}")  # type: ignore[union-attr]

    bin_dir, models = Path(a.bin), Path(a.models)
    build = bin_dir / "build.json"
    manifest = models / ".mib-manifest.json"
    request = {"caption": a.prompt, "lyrics": a.lyrics, "seed": a.seed, "concurrency": 1}
    record: dict = {
        "engine": "acemusic service (PyTorch DiT and decoder, vLLM language model)",
        "binary_sha256": sha256(bin_dir / "acemusic") if (bin_dir / "acemusic").exists() else None,
        "build": json.loads(build.read_text()) if build.is_file() else None,
        "weights": json.loads(manifest.read_text()) if manifest.is_file() else None,
        "service": described, "request": request, "seed": a.seed,
        "gpu": gpu_info(), "machine": machine_info(),
    }

    vram = VramPeak()
    t0 = time.time()
    code = 0
    try:
        session = call(base, "POST", "/api/sessions", request)
        sid = session["id"]  # type: ignore[index]
        record["session"] = session
        print(f"session {sid}", flush=True)
        last = ""
        while True:
            st = call(base, "GET", f"/api/sessions/{sid}")
            status = st.get("status")  # type: ignore[union-attr]
            if status != last:
                print(f"{status} ({time.time() - t0:.0f}s)", flush=True)
                last = status
            if status == "complete":
                record["answer"] = st
                break
            if status in ("failed", "stopped"):
                record["answer"] = st
                record["events"] = call(base, "GET", f"/api/sessions/{sid}/events")
                raise RuntimeError(f"the song {status}")
            if time.time() - t0 > a.timeout:
                call(base, "POST", f"/api/sessions/{sid}/stop")
                raise RuntimeError(f"not done after {a.timeout:.0f}s; stopped")
            time.sleep(2)
        record["generate_s"] = round(time.time() - t0, 1)
        record["events"] = call(base, "GET", f"/api/sessions/{sid}/events")
        # Lossless export: 48 kHz stereo FLAC, loudness-matched by the service to -16 LUFS.
        with urllib.request.urlopen(f"{base}/api/sessions/{sid}/flac", timeout=300) as r:
            out.write_bytes(r.read())
        record["audio"] = audio_info(out)
    except Exception as e:  # noqa: BLE001
        record["error"] = str(e)
        code = 1
    finally:
        record["peak_vram_mib"] = vram.stop()
        record["total_s"] = round(time.time() - t0, 1)
        print("MIB_ACEMUSIC " + json.dumps(record, ensure_ascii=False), flush=True)
    if code:
        sys.exit(record["error"])


if __name__ == "__main__":
    main()
