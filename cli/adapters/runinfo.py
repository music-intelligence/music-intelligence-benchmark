"""What a generation ran on, for mib's record: shared by the adapters that run a
model themselves (audiocpp.py, yue2cpp.py), locally or on a rented GPU.

  gpu_info()      NVIDIA GPUs: name, memory, driver, CUDA, power limit
  machine_info()  host name, OS, CPU, RAM, and the Vast.ai instance id when there is one
  VramPeak()      samples used GPU memory twice a second during a run
  audio_info()    a WAV's length and format
  sha256(), sh()  a file's hash; a command's output

Only the standard library, so it runs with any python3 on any worker.
"""
from __future__ import annotations

import hashlib
import os
import platform
import re
import shutil
import subprocess
import threading
import wave
from pathlib import Path


def sh(cmd: list[str]) -> str:
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
        return (r.stdout + r.stderr).strip()
    except (OSError, subprocess.TimeoutExpired):
        return ""


def sha256(path: str | Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def gpu_info() -> dict | None:
    """NVIDIA GPU details, or None where there is no nvidia-smi (a Mac)."""
    if not shutil.which("nvidia-smi"):
        return None
    q = sh(["nvidia-smi", "--query-gpu=name,memory.total,driver_version,pci.bus_id,power.limit",
            "--format=csv,noheader,nounits"]).splitlines()
    # "CUDA Version: 12.4" on older drivers, "CUDA UMD Version: 13.4" on newer ones.
    cuda = re.search(r"CUDA(?: UMD)? Version:\s*([\d.]+)", sh(["nvidia-smi"]))
    gpus = []
    for line in q:
        p = [x.strip() for x in line.split(",")]
        if len(p) >= 5:
            gpus.append({"name": p[0], "memory_mib": int(float(p[1])), "driver": p[2], "pci": p[3], "power_limit_w": p[4]})
    return {"gpus": gpus, "cuda_driver_max": cuda.group(1) if cuda else None}


def machine_info() -> dict:
    info: dict = {"hostname": platform.node(), "os": platform.platform(), "python": platform.python_version()}
    try:
        cpu = next((l.split(":", 1)[1].strip() for l in open("/proc/cpuinfo") if l.startswith("model name")), None)
        mem = next((int(l.split()[1]) // 1024 for l in open("/proc/meminfo") if l.startswith("MemTotal")), None)
        info.update(cpu=cpu, cpus=os.cpu_count(), ram_mib=mem)
    except OSError:
        info.update(cpu=sh(["sysctl", "-n", "machdep.cpu.brand_string"]) or platform.processor() or None, cpus=os.cpu_count())
        mem = sh(["sysctl", "-n", "hw.memsize"])
        if mem.isdigit():
            info["ram_mib"] = int(mem) // (1 << 20)
    # A Vast.ai container names itself in PID 1's environment. Only these names
    # are read: the same environment holds Vast's API key.
    try:
        env = dict(l.split("=", 1) for l in open("/proc/1/environ").read().split("\0") if "=" in l)
        vast = {k: env[k] for k in ("VAST_CONTAINERLABEL", "CONTAINER_ID", "GPU_COUNT") if k in env}
        if vast:
            info["vast"] = vast
    except OSError:
        pass
    return info


class VramPeak:
    """Samples used GPU memory twice a second while the model runs (NVIDIA only)."""

    def __init__(self) -> None:
        self.peak: int | None = None
        self.proc = None
        if shutil.which("nvidia-smi"):
            self.proc = subprocess.Popen(["nvidia-smi", "--query-gpu=memory.used", "--format=csv,noheader,nounits",
                                          "-lms", "500"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
            threading.Thread(target=self._read, daemon=True).start()

    def _read(self) -> None:
        for line in self.proc.stdout:
            try:
                v = int(float(line.strip()))
                self.peak = v if self.peak is None else max(self.peak, v)
            except ValueError:
                pass

    def stop(self) -> int | None:
        if self.proc:
            self.proc.terminate()
        return self.peak


def audio_info(path: Path) -> dict | None:
    try:
        with wave.open(str(path)) as w:
            return {"seconds": round(w.getnframes() / w.getframerate(), 2), "sample_rate": w.getframerate(),
                    "channels": w.getnchannels(), "bits": w.getsampwidth() * 8, "bytes": path.stat().st_size}
    except (OSError, wave.Error, EOFError):
        return None
