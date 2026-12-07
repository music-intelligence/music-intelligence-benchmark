#!/usr/bin/env python3
"""mib adapter: run a command on a rented GPU machine over SSH and bring the
song back, so a `kind: command` system can generate where the GPU is.

    MIB_WORKER=ssh://root@sshN.vast.ai:PORT ./mib brief generate ...

The worker is any machine you can reach with `ssh` (key login, no password):
a Vast.ai instance, a box under your desk. Nothing here rents or stops one.

    ssh_worker.py [--send FILE]... [--fetch FILE] -- COMMAND...

--send FILE   copy a local file to the run's folder on the worker; where FILE
              appears in COMMAND it becomes that remote copy.
--fetch FILE  where FILE appears in COMMAND it becomes a path in the run's folder
              on the worker; after the run that file is copied back to FILE.
--receipt FILE  like --fetch for a JSON receipt (mib's generate.output: json): after
              the run the receipt is copied back, then every file it names
              (songs[].file, beside it) is copied back next to it.
--cache DIR   a folder on the worker that COMMAND builds once (an engine compiled
              for that GPU, with a build.json describing it). After a good run
              it is copied home once, to ~/.cache/mib/worker-cache/; on a fresh
              worker it is uploaded before the run, so the build is skipped.
              The command still decides whether that build fits (commit, GPU).

COMMAND runs on the worker inside a fresh folder (removed afterwards), with the
worker's own environment. Its output streams through unchanged, so the remote
program's log ends up in mib's record. Exits with the remote exit code.

Settings (environment):
  MIB_WORKER          ssh://user@host[:port]  (required)
  MIB_WORKER_SSH_KEY  optional identity file

Needs only the standard library and the system's ssh and scp.
"""
from __future__ import annotations

import json
import os
import shlex
import subprocess
import sys
from pathlib import Path
from urllib.parse import urlparse


def worker() -> tuple[str, str]:
    url = os.environ.get("MIB_WORKER", "").strip()
    if not url:
        sys.exit("MIB_WORKER is not set: give the GPU machine as ssh://user@host:port "
                 "(Vast shows it under Connect, e.g. ssh -p PORT root@sshN.vast.ai)")
    u = urlparse(url if "://" in url else "ssh://" + url)
    if u.scheme != "ssh" or not u.hostname:
        sys.exit(f"MIB_WORKER must look like ssh://user@host:port, not {url}")
    return f"{u.username + '@' if u.username else ''}{u.hostname}", str(u.port or 22)


def ssh_opts(port: str, scp: bool = False) -> list[str]:
    # One shared connection per worker: the setup check, the run and the copies
    # each reuse it instead of a new SSH handshake.
    opts = ["-P" if scp else "-p", port, "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=accept-new",
            "-o", "ConnectTimeout=20", "-o", "ServerAliveInterval=30", "-o", "ServerAliveCountMax=6",
            "-o", "ControlMaster=auto", "-o", f"ControlPath={Path.home()}/.ssh/mib-worker-%C",
            "-o", "ControlPersist=120"]
    if key := os.environ.get("MIB_WORKER_SSH_KEY"):
        opts += ["-i", key]
    return opts


CACHE = Path.home() / ".cache" / "mib" / "worker-cache"


def cache_dir(remote_dir: str) -> Path:
    return CACHE / remote_dir.strip("/").replace("/", "__")


def restore(ssh: list[str], d: str, env: dict) -> None:
    """Upload a kept build to a worker that has none."""
    bundle = cache_dir(d) / "bundle.tar.gz"
    if not bundle.is_file():
        return
    q = shlex.quote(d)
    with open(bundle, "rb") as f:
        r = subprocess.run([*ssh, f"if [ -f {q}/build.json ]; then exit 0; fi; mkdir -p {q} && tar xzf - -C {q} && echo restored"],
                           stdin=f, capture_output=True, text=True, env=env)
    if "restored" in r.stdout:
        print(f"ssh_worker: restored {d} from {bundle} ({bundle.stat().st_size / 1e6:.0f} MB)", file=sys.stderr)


def keep(ssh: list[str], d: str, env: dict) -> None:
    """Copy a worker's build home when it differs from the kept one."""
    q = shlex.quote(d)
    r = subprocess.run([*ssh, f"cat {q}/build.json"], capture_output=True, text=True, env=env)
    if r.returncode != 0 or not r.stdout.strip():
        return
    local = cache_dir(d)
    if (local / "build.json").is_file() and (local / "build.json").read_text().strip() == r.stdout.strip():
        return
    local.mkdir(parents=True, exist_ok=True)
    tmp = local / "bundle.tar.gz.partial"
    with open(tmp, "wb") as f:
        t = subprocess.run([*ssh, f"tar czf - -C {q} ."], stdout=f, env=env)
    if t.returncode == 0 and tmp.stat().st_size > 0:
        tmp.replace(local / "bundle.tar.gz")
        (local / "build.json").write_text(r.stdout.strip() + "\n")
        print(f"ssh_worker: kept {d} in {local} ({(local / 'bundle.tar.gz').stat().st_size / 1e6:.0f} MB)", file=sys.stderr)
    else:
        tmp.unlink(missing_ok=True)


def main() -> None:
    argv = sys.argv[1:]
    if "--" not in argv:
        sys.exit(__doc__)
    i = argv.index("--")
    opts, command = argv[:i], argv[i + 1:]
    sends: list[str] = []
    fetch: str | None = None
    receipt = False
    caches: list[str] = []
    while opts:
        flag = opts.pop(0)
        if flag not in ("--send", "--fetch", "--receipt", "--cache") or not opts:
            sys.exit(f"unknown or incomplete option {flag}\n\n{__doc__}")
        if flag == "--send":
            sends.append(opts.pop(0))
        elif flag == "--cache":
            caches.append(opts.pop(0))
        else:
            fetch = opts.pop(0)
            receipt = flag == "--receipt"
    if not command:
        sys.exit("no command after --")

    host, port = worker()
    ssh = ["ssh", *ssh_opts(port), host]
    TERM_ENV = {**os.environ, "TERM": "xterm-256color"}  # Vast's login shell rejects unknown terminals

    made = subprocess.run([*ssh, "mktemp -d /tmp/mib-run.XXXXXX"], capture_output=True, text=True, env=TERM_ENV)
    work = made.stdout.strip().splitlines()[-1] if made.stdout.strip() else ""
    if made.returncode != 0 or not work.startswith("/tmp/mib-run."):
        sys.exit(f"cannot reach the worker {host}:{port}: {made.stderr.strip() or made.stdout.strip()}")

    remote: dict[str, str] = {}
    for f in sends:
        if not Path(f).is_file():
            sys.exit(f"--send: no such file {f}")
        remote[f] = f"{work}/{Path(f).name}"
    if sends:
        r = subprocess.run(["scp", "-q", *ssh_opts(port, scp=True), *sends, f"{host}:{work}/"], env=TERM_ENV)
        if r.returncode != 0:
            sys.exit("copying files to the worker failed")
    if fetch:
        remote[fetch] = f"{work}/{Path(fetch).name}"

    for d in caches:
        restore(ssh, d, TERM_ENV)

    cmd = [remote.get(a, a) for a in command]
    script = f"cd {shlex.quote(work)} && {shlex.join(cmd)}"
    code = subprocess.run([*ssh, script], env=TERM_ENV).returncode

    try:
        if code == 0:
            for d in caches:
                keep(ssh, d, TERM_ENV)
        if code == 0 and fetch:
            Path(fetch).parent.mkdir(parents=True, exist_ok=True)
            r = subprocess.run(["scp", "-q", *ssh_opts(port, scp=True), f"{host}:{remote[fetch]}", fetch], env=TERM_ENV)
            if r.returncode != 0:
                code = r.returncode or 1
                print(f"copying {remote[fetch]} back from the worker failed", file=sys.stderr)
            elif receipt:
                names = [s.get("file") for s in json.loads(Path(fetch).read_text()).get("songs", [])]
                if not names or any(not isinstance(n, str) or "/" in n or n.startswith(".") for n in names):
                    code = 1
                    print(f"the receipt {fetch} names no files or a path outside its folder", file=sys.stderr)
                else:
                    r = subprocess.run(["scp", "-q", *ssh_opts(port, scp=True), *[f"{host}:{work}/{n}" for n in names],
                                        str(Path(fetch).parent) + "/"], env=TERM_ENV)
                    if r.returncode != 0:
                        code = r.returncode or 1
                        print("copying the receipt's songs back from the worker failed", file=sys.stderr)
    finally:
        subprocess.run([*ssh, f"rm -rf {shlex.quote(work)}"], capture_output=True, env=TERM_ENV)
    sys.exit(code)


if __name__ == "__main__":
    main()
