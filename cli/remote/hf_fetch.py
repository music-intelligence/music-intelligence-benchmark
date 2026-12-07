#!/usr/bin/env python3
"""Download chosen files of a Hugging Face model repo at a pinned commit, all at
once, and write a manifest of what is there. Runs on a GPU worker (sent by
ssh_worker.py) before each take; when the files are already in place it only
checks the manifest and returns at once.

    hf_fetch.py REPO REVISION DIR FILE...

The manifest (DIR/.mib-manifest.json) holds the repo, the commit, and each
file's size and sha256 as Hugging Face reports them, so a take's record names
the exact weights without hashing tens of GB. audiocpp.py copies it into the
record.

Files download in parallel, and a file over 512 MB in eight byte ranges at once:
one connection from Hugging Face tops out around 25–35 MB/s. Needs only python3 and curl. Set HF_TOKEN on the worker
for gated repos; it is never printed.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HF = "https://huggingface.co"
PARTS = 8                 # parallel byte ranges for one big file
PART_MIN = 512 * 1024**2  # files from this size are split


def head(url: str) -> dict[str, str]:
    cmd = ["curl", "-sSI", "--retry", "3", "-A", "mib-worker/1.0"]
    if tok := os.environ.get("HF_TOKEN"):
        cmd += ["-H", f"Authorization: Bearer {tok}"]
    out = subprocess.run([*cmd, url], capture_output=True, text=True, check=True).stdout
    h: dict[str, str] = {}
    for line in out.splitlines():
        if ":" in line:
            k, v = line.split(":", 1)
            h[k.strip().lower()] = v.strip().strip('"')
    return h


def main() -> None:
    if len(sys.argv) < 5:
        sys.exit(__doc__)
    repo, rev, root, files = sys.argv[1], sys.argv[2], Path(sys.argv[3]), sys.argv[4:]
    manifest_path = root / ".mib-manifest.json"
    if manifest_path.exists():
        m = json.loads(manifest_path.read_text())
        ok = m.get("repo") == repo and m.get("revision") == rev and all(
            (root / f).is_file() and (root / f).stat().st_size == m["files"].get(f, {}).get("size") for f in files)
        if ok:
            print(f"hf_fetch: {repo}@{rev[:8]} already in {root}", file=sys.stderr)
            return
    root.mkdir(parents=True, exist_ok=True)

    def one(f: str) -> tuple[str, dict]:
        url = f"{HF}/{repo}/resolve/{rev}/{f}"
        h = head(url)
        size = int(h.get("x-linked-size") or h.get("content-length") or -1)
        sizes[f] = size
        # LFS files carry their sha256 (64 hex); small files a git blob sha1 (40 hex).
        tag = h.get("x-linked-etag") or h.get("etag") or ""
        info = {"size": size, **({"sha256": tag} if len(tag) == 64 else {"git_sha1": tag or None})}
        dest = root / f
        if dest.is_file() and dest.stat().st_size == size:
            return f, info
        dest.parent.mkdir(parents=True, exist_ok=True)
        cmd = ["curl", "-fsSL", "--retry", "5", "-A", "mib-worker/1.0"]
        if tok := os.environ.get("HF_TOKEN"):
            cmd += ["-H", f"Authorization: Bearer {tok}"]
        if size >= PART_MIN:
            # One connection tops out around 25–35 MB/s from Hugging Face's CDN:
            # a big file comes in PARTS byte ranges at once, then is joined.
            step = -(-size // PARTS)
            ranges = [(i, i * step, min(size, (i + 1) * step) - 1) for i in range(PARTS)]
            parts = [dest.with_name(f"{dest.name}.part{i}") for i, _, _ in ranges]

            def part(r: tuple[int, int, int]) -> None:
                i, lo, hi = r
                if parts[i].is_file() and parts[i].stat().st_size == hi - lo + 1:
                    return
                subprocess.run([*cmd, "-r", f"{lo}-{hi}", "-o", str(parts[i]), url], check=True)
                if parts[i].stat().st_size != hi - lo + 1:
                    raise RuntimeError(f"{f}: part {i} is {parts[i].stat().st_size} bytes, expected {hi - lo + 1}")

            with ThreadPoolExecutor(max_workers=PARTS) as parts_pool:
                list(parts_pool.map(part, ranges))
            with open(dest, "wb") as out:
                for p in parts:
                    with open(p, "rb") as src:
                        shutil.copyfileobj(src, out, 1 << 24)
                    p.unlink()
        else:
            subprocess.run([*cmd, "-C", "-", "-o", str(dest), url], check=True)
        if dest.stat().st_size != size:
            raise RuntimeError(f"{f}: got {dest.stat().st_size} bytes, expected {size}")
        return f, info

    # A progress line every few seconds (mib shows the last one while it waits).
    sizes: dict[str, int] = {}
    done = threading.Event()

    def progress() -> None:
        last, t_last = None, time.time()
        while not done.wait(5):
            have = sum(x.stat().st_size for x in root.rglob("*") if x.is_file() and x.name != ".mib-manifest.json")
            want = sum(v for v in sizes.values() if v > 0)
            rate = (have - last) / (time.time() - t_last) / 1e6 if last is not None else 0
            last, t_last = have, time.time()
            pct = f" ({min(100, 100 * have / want):.0f}%)" if want else ""
            print(f"hf_fetch: {repo} {have / 1e9:.1f}/{want / 1e9:.1f} GB{pct}, {rate:.0f} MB/s", file=sys.stderr, flush=True)

    t0 = time.time()
    threading.Thread(target=progress, daemon=True).start()
    try:
        with ThreadPoolExecutor(max_workers=8) as pool:
            got = dict(pool.map(one, files))
    finally:
        done.set()
    total = sum(i["size"] for i in got.values())
    manifest = {"repo": repo, "revision": rev, "files": got, "total_bytes": total,
                "fetched_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "fetch_s": round(time.time() - t0, 1)}
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"hf_fetch: {repo}@{rev[:8]} {total / 1e9:.1f} GB in {manifest['fetch_s']}s → {root}", file=sys.stderr)


if __name__ == "__main__":
    main()
