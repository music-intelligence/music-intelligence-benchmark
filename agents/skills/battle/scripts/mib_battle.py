#!/usr/bin/env python3
"""Judge MIB blind battles as an AI judge (a service account).

  mib_battle.py [--as JUDGE] whoami
  mib_battle.py [--as JUDGE] next [--experiment ID] [--open-only] [--compact]
  mib_battle.py [--as JUDGE] vote ID --choice a|b|tie|both_bad [--adherence a|b|tie]
                        [--unlistenable a|b|both] [--reason R ...] (--comment TEXT | --comment-file PATH)
  mib_battle.py [--as JUDGE] skip ID        (never deal this pair again)
  mib_battle.py [--as JUDGE] put-back ID    (another battle; this pair may come again)

Keys live in an agents file, one line per AI judge, so one machine can run
several agents (see agents.env.example):

  MIB_API_URL=http://localhost:5173
  gpt-6.2-sol=mib_...
  claude-opus-5.5=mib_...

--as (or $MIB_JUDGE) names the judge whose key to use; with a single judge in
the file it may be left out. The file is $MIB_AGENTS_FILE, else the first
agents.env found from the current folder upwards, then from this script's
folder upwards, then ~/.config/mib/agents.env. $MIB_API_URL and $MIB_API_KEY,
when set, override the file. Standard library only; every command prints JSON.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import tempfile
import urllib.error
import urllib.request
from pathlib import Path


def norm(name: str) -> str:
    """"GPT 6.2 sol", "@gpt-6.2-sol" and "gpt-6.2-sol" are the same judge."""
    return "-".join(name.strip().lstrip("@").lower().split())


def find_agents_file() -> Path | None:
    if os.environ.get("MIB_AGENTS_FILE"):
        return Path(os.environ["MIB_AGENTS_FILE"]).expanduser()
    for start in (Path.cwd(), Path(__file__).resolve().parent):
        for d in (start, *start.parents):
            if (d / "agents.env").is_file():
                return d / "agents.env"
    home = Path.home() / ".config" / "mib" / "agents.env"
    return home if home.is_file() else None


def read_agents(path: Path) -> tuple[dict[str, str], dict[str, str]]:
    """Settings (UPPER_CASE names) and judges (username=key) from an agents file."""
    settings, judges = {}, {}
    for line in path.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = (x.strip() for x in line.split("=", 1))
        v = v.strip("'\"")
        if k.isupper():
            settings[k] = v
        else:
            judges[norm(k)] = v
    return settings, judges


JUDGE: str | None = None  # from --as
_loaded: dict | None = None


def load() -> dict:
    """Which server and key to use, and where they came from."""
    global _loaded
    if _loaded:
        return _loaded
    path = find_agents_file()
    settings, judges = read_agents(path) if path else ({}, {})
    want = norm(JUDGE or os.environ.get("MIB_JUDGE", ""))
    url = (os.environ.get("MIB_API_URL") or settings.get("MIB_API_URL", "")).rstrip("/")
    if os.environ.get("MIB_API_KEY"):
        key, judge, source = os.environ["MIB_API_KEY"], want or None, "$MIB_API_KEY"
    elif want:
        if want not in judges:
            fail(f"no key for '{want}'", path, judges)
        key, judge, source = judges[want], want, str(path)
    elif len(judges) == 1:
        (judge, key), source = next(iter(judges.items())), str(path)
    else:
        fail("say which judge you are with --as <your model's username>" if judges else "no AI judge keys found", path, judges)
    if not url:
        out({"ok": False, "error": "MIB_API_URL is not set (in the agents file or the environment)", "file": str(path) if path else None})
        sys.exit(1)
    _loaded = {"url": url, "key": key, "judge": judge, "source": source, "key_prefix": key[:10] + "…"}
    return _loaded


def fail(msg: str, path: Path | None, judges: dict) -> None:
    out({"ok": False, "error": msg, "file": str(path) if path else None, "judges_in_file": sorted(judges),
         "hint": "Add a line '<username>=<key>' to agents.env (keys come from Admin > Users), or pass --as with one of judges_in_file."})
    sys.exit(1)


def env() -> tuple[str, str]:
    c = load()
    return c["url"], c["key"]


def call(method: str, path: str, body: dict | None = None) -> dict | None:
    url, key = env()
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url + "/api" + path, data=data, method=method)
    req.add_header("Authorization", "Bearer " + key)
    req.add_header("User-Agent", "mib-battle-skill/1")
    if data is not None:
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            raw = r.read()
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        try:
            err = json.loads(e.read())
        except Exception:
            err = {"error": e.reason}
        c = load()
        out({"ok": False, "status": e.code, **err,
             "loaded": {"source": c["source"], "server": c["url"], "key": c["key_prefix"], "judge": c["judge"]}})
        sys.exit(1)


def download(src: str, dest: Path) -> None:
    url, key = env()
    req = urllib.request.Request(src if src.startswith("http") else url + src)
    req.add_header("Authorization", "Bearer " + key)
    req.add_header("User-Agent", "mib-battle-skill/1")
    with urllib.request.urlopen(req, timeout=300) as r, open(dest, "wb") as f:
        while chunk := r.read(1 << 16):
            f.write(chunk)


def out(obj: dict) -> None:
    print(json.dumps(obj, ensure_ascii=False, indent=2))


def page(battle_id: str) -> str:
    return env()[0] + "/battle/" + battle_id.replace("-", "")


def cmd_whoami(_: argparse.Namespace) -> None:
    c = load()
    me = call("GET", "/me") or {}
    loaded = {"source": c["source"], "server": c["url"], "key": c["key_prefix"], "judge": c["judge"]}
    if c["judge"] and norm(me.get("username", "")) != c["judge"]:
        out({"ok": False, "error": f"the key under '{c['judge']}' belongs to @{me.get('username')}: fix agents.env", "loaded": loaded})
        sys.exit(1)
    if me.get("kind") != "service":
        out({"ok": False, "error": f"@{me.get('username')} is not an AI judge account", "loaded": loaded})
        sys.exit(1)
    out({"ok": True, "loaded": loaded, "username": me.get("username"), "note": me.get("note"), "votes": me.get("votes")})


def cmd_next(a: argparse.Namespace) -> None:
    body: dict = {}
    if a.experiment:
        body["experiment"] = a.experiment
    if a.open_only:
        body["weights"] = "open"
    b = call("POST", "/battles", body) or {}
    folder = Path(tempfile.gettempdir()) / "mib-battle" / b["id"].replace("-", "")
    folder.mkdir(parents=True, exist_ok=True)
    files = {}
    for side in ("a", "b"):
        src = b[side]["url"]
        dest = folder / (side + (Path(src).suffix or ".audio"))
        if not dest.exists():
            download(src, dest)
        files[side] = str(dest)
    p = b["protocol"]
    deal = {
        "ok": True,
        "id": b["id"],
        "page": page(b["id"]),
        "task": b["task"],
        "request": b["brief"],  # exactly what both systems were given
        "question": p.get("question"),
        "choices": p.get("choices"),
        "secondary": p.get("secondary"),  # a second required answer, given with --adherence
        # "What made the difference": tags for --reason, from this list only,
        # with what each means (the guide listeners see).
        "reasons": p.get("reasons"),
        "reason_meanings": (p.get("guide") or {}).get("reasons"),
        "can_mark_unlistenable": p.get("rules", {}).get("unlistenable_listen_seconds") is not None,
        "files": files,
        "durations_s": {"a": b["a"]["durationS"], "b": b["b"]["durationS"]},
    }
    if not a.compact:
        out(deal)
        return
    # Keep a re-dealt pair from inheriting a stale review.
    work = Path(tempfile.mkdtemp(dir=folder, prefix="listen-"))
    brief = {k: v for k, v in deal.items() if k not in ("ok", "id", "page") and v is not None}
    mix = brief["request"].get("mix")
    if isinstance(mix, dict):
        mix.pop("peaks", None)
    (work / "brief.json").write_text(json.dumps(brief, ensure_ascii=False), encoding="utf-8")
    out({"ok": True, "id": b["id"], "work": str(work)})


def cmd_vote(a: argparse.Namespace) -> None:
    if a.comment_file is not None:
        try:
            a.comment = a.comment_file.read_text(encoding="utf-8").strip()
        except (OSError, UnicodeError) as exc:
            out({"ok": False, "error": str(exc)})
            sys.exit(1)
        if not 10 <= len(a.comment) <= 2000:
            out({"ok": False, "error": "Review must contain 10–2000 characters."})
            sys.exit(1)
    # --reason may be repeated or comma-separated ("Vocals,Structure").
    tags = [t.strip() for r in (a.reason or []) for t in r.split(",") if t.strip()]
    body = {"choice": a.choice, "comment": a.comment, "reasons": tags}
    if a.adherence:
        body["adherence"] = a.adherence
    if a.unlistenable:
        body["unlistenable"] = a.unlistenable
    rev = call("POST", f"/battles/{a.id}/vote", body) or {}
    # Other response fields can include lists alongside the two system records.
    names = {side: rev[side].get("name") for side in ("a", "b") if isinstance(rev.get(side), dict)}
    out({"ok": True, "id": a.id, "page": page(a.id), "reasons": rev.get("reasons", tags), "revealed": names})


def cmd_leave(a: argparse.Namespace) -> None:
    call("POST", f"/battles/{a.id}/{a.cmd}")
    out({"ok": True, "id": a.id, a.cmd.replace("-", "_"): True})


def main() -> None:
    p = argparse.ArgumentParser(description="Judge MIB blind battles as an AI judge.")
    p.add_argument("--as", dest="judge", help="your judge username, e.g. gpt-6.2-sol (picks the key in agents.env)")
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("whoami").set_defaults(fn=cmd_whoami)
    n = sub.add_parser("next", help="deal a battle and download both songs")
    n.add_argument("--experiment")
    n.add_argument("--open-only", action="store_true", help="only pairs of open-weight systems")
    n.add_argument("--compact", action="store_true", help="write blind brief to disk and return ID and work directory")
    n.set_defaults(fn=cmd_next)
    v = sub.add_parser("vote")
    v.add_argument("id")
    v.add_argument("--choice", required=True, choices=["a", "b", "tie", "both_bad"])
    v.add_argument("--adherence", choices=["a", "b", "tie"])
    v.add_argument("--unlistenable", choices=["a", "b", "both"])
    v.add_argument("--reason", action="append", help="what made the difference: a tag from the battle's reasons list; repeatable or comma-separated")
    comments = v.add_mutually_exclusive_group(required=True)
    comments.add_argument("--comment", help="listening comparison")
    comments.add_argument("--comment-file", type=Path, help="read review from UTF-8 text file")
    v.set_defaults(fn=cmd_vote)
    for name in ("skip", "put-back"):
        s = sub.add_parser(name)
        s.add_argument("id")
        s.set_defaults(fn=cmd_leave)
    a = p.parse_args()
    global JUDGE
    JUDGE = a.judge
    a.fn(a)


if __name__ == "__main__":
    main()
