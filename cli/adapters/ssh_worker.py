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
--prepare SH  a shell snippet run in the run's folder before COMMAND, outside the
              GPU lock: downloading weights, building an engine. A queued take
              prepares while another one generates, so the GPU never waits for
              it. Runs with the same snippet take turns (their own lock), so two
              takes never download the same files at once.
--no-lock     run without the worker's GPU lock: for quick checks (versions,
              nvidia-smi) that must not wait behind a take that is generating.
--cache DIR   a folder on the worker that COMMAND builds once (an engine compiled
              for that GPU, with a build.json describing it). After a good run
              it is copied home once, to ~/.cache/mib/worker-cache/; on a fresh
              worker it is uploaded before the run, so the build is skipped.
              The command still decides whether that build fits (commit, GPU).

COMMAND runs on the worker inside a fresh folder (removed afterwards), with the
worker's own environment. Its output streams through unchanged, so the remote
program's log ends up in mib's record. Exits with the remote exit code.

One COMMAND at a time per worker: it runs holding a lock on the worker
(/tmp/mib-worker.lock), so the GPU makes one song at a time and its timings
stay clean, while copying a finished run's songs back happens outside the lock.
That lets mib start the next take while the last one is still coming home
(generate.run.concurrency: 2): the next run waits on the worker, not here.

Last line on stderr (stdout is the remote program's, whose own MIB_* report
mib keeps as `adapter`): MIB_WORKER {json}, the run's own timings (seconds spent
preparing, waiting for the GPU lock, running, copying back; bytes copied back),
which mib keeps in the record as `worker`.

Settings (environment):
  MIB_WORKER          ssh://user@host[:port]  (required)
  MIB_WORKER_SSH_KEY  optional identity file

Needs only the standard library and the system's ssh and scp.
"""
from __future__ import annotations

import hashlib
import json
import os
import shlex
import subprocess
import sys
import time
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
    # Two runs may start together on a fresh worker: only one unpacks.
    unpack = f"if [ -f {q}/build.json ]; then exit 0; fi; mkdir -p {q} && tar xzf - -C {q} && echo restored"
    with open(bundle, "rb") as f:
        r = subprocess.run([*ssh, f"{{ {locked()} {unpack}; }} 9>/tmp/mib-cache.lock"],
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
    tmp = local / f"bundle.tar.gz.{os.getpid()}.partial"
    with open(tmp, "wb") as f:
        t = subprocess.run([*ssh, f"tar czf - -C {q} ."], stdout=f, env=env)
    if t.returncode == 0 and tmp.stat().st_size > 0:
        tmp.replace(local / "bundle.tar.gz")
        (local / "build.json").write_text(r.stdout.strip() + "\n")
        print(f"ssh_worker: kept {d} in {local} ({(local / 'bundle.tar.gz').stat().st_size / 1e6:.0f} MB)", file=sys.stderr)
    else:
        tmp.unlink(missing_ok=True)


def locked() -> str:
    """Wait for fd 9's lock where flock exists (util-linux); without it, run unlocked."""
    return "if command -v flock >/dev/null 2>&1; then flock 9; fi;"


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
    lock = True
    prepare = ""
    while opts:
        flag = opts.pop(0)
        if flag == "--no-lock":
            lock = False
            continue
        if flag not in ("--send", "--fetch", "--receipt", "--cache", "--prepare") or not opts:
            sys.exit(f"unknown or incomplete option {flag}\n\n{__doc__}")
        if flag == "--send":
            sends.append(opts.pop(0))
        elif flag == "--cache":
            caches.append(opts.pop(0))
        elif flag == "--prepare":
            prepare = opts.pop(0)
        else:
            fetch = opts.pop(0)
            receipt = flag == "--receipt"
    if not command:
        sys.exit("no command after --")

    t_start = time.monotonic()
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
    # The worker's clock marks when the run asked for the GPU (.t0), got it (.t1)
    # and gave it back (.t2); the lock goes when the brace group's shell exits.
    wait = "" if not lock else ("if command -v flock >/dev/null 2>&1; then flock -n 9 || { echo 'ssh_worker: waiting for the GPU "
            "(another take is running on it)' >&2; flock 9; echo 'ssh_worker: got the GPU' >&2; }; fi;")
    # Preparing (downloads, builds) happens before the GPU lock, under a lock of
    # its own per snippet; .tp marks when it was done.
    prep = ""
    if prepare:
        key = hashlib.sha256(prepare.encode()).hexdigest()[:12]
        prep = (f"{{ if command -v flock >/dev/null 2>&1; then flock -n 8 || {{ echo 'ssh_worker: waiting for another take "
                f"to finish preparing' >&2; flock 8; }}; fi; {prepare}\n}} 8>/tmp/mib-prepare-{key}.lock && ")
    script = (f"cd {shlex.quote(work)} && date +%s.%N > .t0 && {prep}date +%s.%N > .tp && {{ {wait} date +%s.%N > .t1; "
              f"{shlex.join(cmd)}; rc=$?; date +%s.%N > .t2; exit $rc; }} 9>/tmp/mib-worker.lock")
    t_run = time.monotonic()
    code = subprocess.run([*ssh, script], env=TERM_ENV).returncode
    t_ran = time.monotonic()
    report: dict = {"setup_s": round(t_run - t_start, 1), "ssh_run_s": round(t_ran - t_run, 1)}
    q = shlex.quote(work)
    marks = subprocess.run([*ssh, f"cat {q}/.t0 {q}/.tp {q}/.t1 {q}/.t2"],
                           capture_output=True, text=True, env=TERM_ENV).stdout.split()
    try:
        t0, tp, t1, t2 = (float(x) for x in marks)
        report.update(prepare_s=round(tp - t0, 1), gpu_wait_s=round(t1 - tp, 1), run_s=round(t2 - t1, 1))
    except ValueError:
        pass
    back: list[Path] = []

    try:
        if code == 0:
            for d in caches:
                keep(ssh, d, TERM_ENV)
        if code == 0 and fetch:
            print("ssh_worker: copying the result back", file=sys.stderr, flush=True)
            Path(fetch).parent.mkdir(parents=True, exist_ok=True)
            r = subprocess.run(["scp", "-q", *ssh_opts(port, scp=True), f"{host}:{remote[fetch]}", fetch], env=TERM_ENV)
            back.append(Path(fetch))
            if r.returncode != 0:
                code = r.returncode or 1
                print(f"copying {remote[fetch]} back from the worker failed", file=sys.stderr)
            elif receipt:
                names = [s.get("file") for s in json.loads(Path(fetch).read_text()).get("songs", [])]
                if not names or any(not isinstance(n, str) or "/" in n or n.startswith(".") for n in names):
                    code = 1
                    print(f"the receipt {fetch} names no files or a path outside its folder", file=sys.stderr)
                else:
                    print(f"ssh_worker: copying {len(names)} song{'s' if len(names) > 1 else ''} back", file=sys.stderr, flush=True)
                    r = subprocess.run(["scp", "-q", *ssh_opts(port, scp=True), *[f"{host}:{work}/{n}" for n in names],
                                        str(Path(fetch).parent) + "/"], env=TERM_ENV)
                    back += [Path(fetch).parent / n for n in names]
                    if r.returncode != 0:
                        code = r.returncode or 1
                        print("copying the receipt's songs back from the worker failed", file=sys.stderr)
    finally:
        subprocess.run([*ssh, f"rm -rf {shlex.quote(work)}"], capture_output=True, env=TERM_ENV)
    report.update(copy_back_s=round(time.monotonic() - t_ran, 1),
                  bytes_back=sum(f.stat().st_size for f in back if f.is_file()),
                  total_s=round(time.monotonic() - t_start, 1))
    print("MIB_WORKER " + json.dumps(report), file=sys.stderr, flush=True)
    sys.exit(code)


if __name__ == "__main__":
    main()
