#!/usr/bin/env bash
# Prepare YuE2's official inference package on an NVIDIA GPU worker: a Python 3.12
# environment with the yue2_infer wheel the model's own Hugging Face repo ships
# (fetched with the weights, at the same pinned commit) and the huggingface-hub
# version its README names. Sent by ssh_worker.py and run before each take; when
# the environment holds that wheel it returns at once.
#
#   setup_yue2.sh WHEEL ENV
#
# ENV/.mib-ok names the wheel and its sha256; yue2_official.py records the
# installed versions (yue2_infer, torch, transformers) in each take.
set -euo pipefail
WHEEL=${1:?wheel}
ENV=${2:?environment dir}
log() { echo "setup_yue2: $*" >&2; }
export PATH="$HOME/.local/bin:$PATH"
want="$(basename "$WHEEL") $(sha256sum "$WHEEL" | cut -d' ' -f1) managed-python"
if [[ -f "$ENV/.mib-ok" && "$(cat "$ENV/.mib-ok")" == "$want" ]]; then
	log "environment for $(basename "$WHEEL") already in $ENV"
	exit 0
fi
command -v uv >/dev/null || { log "installing uv"; curl -LsSf https://astral.sh/uv/install.sh | sh >/dev/null; }
log "installing $(basename "$WHEEL") and its dependencies (a few minutes)"
t0=$(date +%s)
rm -rf "$ENV"
# uv's own Python build: it has the headers (Python.h) Triton compiles against on the GPU.
UV_PYTHON_PREFERENCE=only-managed uv venv -q --python 3.12 "$ENV"
VIRTUAL_ENV="$ENV" uv pip install -q "huggingface-hub==0.36.2" "$WHEEL" >&2
echo "$want" >"$ENV/.mib-ok"
log "environment ready in $(($(date +%s) - t0)) s"
