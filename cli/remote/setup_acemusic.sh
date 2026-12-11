#!/usr/bin/env bash
# Prepare ACE Music v1 Flash for an NVIDIA GPU worker, at a pinned release commit:
# its Python environment (PyTorch for the DiT and decoder, vLLM for the language
# model, as the release's uv.lock resolves them) and its native `acemusic` CLI and
# HTTP service (Rust). Sent by ssh_worker.py and run before each take; when both
# are in place for that commit it returns at once.
#
#   setup_acemusic.sh COMMIT SRC BIN
#
# SRC gets the checkout and its .venv (about 10 GB, rebuilt on each new worker).
# BIN gets the `acemusic` binary and build.json (commit, rustc, the Python
# environment's torch and vllm versions), which acemusic_http.py copies into the
# take's record; ssh_worker.py --cache keeps BIN for the next worker.
set -euo pipefail
COMMIT=${1:?commit}
SRC=${2:?checkout dir}
BIN=${3:?binary dir}
REPO=https://github.com/ACE-Music/ACE-Music-V1-Flash.git
log() { echo "setup_acemusic: $*" >&2; }
export PATH="$HOME/.local/bin:$HOME/.cargo/bin:$PATH"

# The code at the pinned commit.
if [[ "$(git -C "$SRC" rev-parse HEAD 2>/dev/null)" != "$COMMIT" ]]; then
	command -v git >/dev/null || { apt-get update -qq && apt-get install -y -qq git >/dev/null; }
	log "fetching ${COMMIT:0:8}"
	rm -rf "$SRC"
	git init -q "$SRC"
	git -C "$SRC" fetch -q --depth 1 "$REPO" "$COMMIT"
	git -C "$SRC" checkout -q FETCH_HEAD
fi

# The Python environment the release locks (Python 3.12, CUDA wheels), on uv's own
# Python build: an image's system Python often lacks its headers (Python.h), and
# Triton compiles a small C helper against them when vLLM first runs on the GPU.
want_env="$COMMIT managed-python"
if [[ ! -f "$SRC/.venv/.mib-ok" ]] || [[ "$(cat "$SRC/.venv/.mib-ok")" != "$want_env" ]]; then
	command -v uv >/dev/null || { log "installing uv"; curl -LsSf https://astral.sh/uv/install.sh | sh >/dev/null; }
	log "installing the PyTorch + vLLM environment (a few minutes)"
	t0=$(date +%s)
	rm -rf "$SRC/.venv"
	(cd "$SRC" && UV_PYTHON_PREFERENCE=only-managed uv sync --locked --extra pytorch --extra vllm --python 3.12 >&2)
	echo "$want_env" >"$SRC/.venv/.mib-ok"
	log "environment ready in $(($(date +%s) - t0)) s"
fi

# The native CLI and service (kept by --cache; rebuilt only for another commit).
if [[ -x "$BIN/acemusic" && -f "$BIN/build.json" ]] && grep -q "\"commit\": \"$COMMIT\"" "$BIN/build.json"; then
	log "acemusic @${COMMIT:0:8} already in $BIN"
else
	if ! command -v cargo >/dev/null; then
		log "installing Rust"
		curl -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal >/dev/null
	fi
	command -v cc >/dev/null || { apt-get update -qq && apt-get install -y -qq build-essential pkg-config >/dev/null; }
	log "building acemusic (release)"
	t0=$(date +%s)
	(cd "$SRC" && cargo build --release --locked >&2)
	mkdir -p "$BIN"
	cp "$SRC/target/release/acemusic" "$BIN/acemusic"
	built_s=$(($(date +%s) - t0))
	log "built in ${built_s} s"
	py="$SRC/.venv/bin/python"
	versions=$("$py" -c 'import json, importlib.metadata as m
v = {}
for p in ("torch", "vllm", "transformers", "acemusic"):
    try: v[p] = m.version(p)
    except Exception: v[p] = None
print(json.dumps(v))')
	cat >"$BIN/build.json" <<EOF
{"commit": "$COMMIT", "repo": "$REPO", "rustc": "$(rustc --version)", "built_s": $built_s,
 "python": "$("$py" --version 2>&1)", "packages": $versions,
 "uv_lock_sha256": "$(sha256sum "$SRC/uv.lock" | cut -d' ' -f1)"}
EOF
fi
