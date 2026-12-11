#!/usr/bin/env bash
# Start ACE Music v1 Flash's resident service on a GPU worker, once, in the exact
# setup the system declares, and wait until its models are loaded. Sent by
# ssh_worker.py and run before each take (outside the GPU lock): when a service
# with these options already answers it returns at once, so only the first take
# pays for loading the models and the next takes are timed on generation alone.
#
#   start_acemusic.sh SRC BIN MODELS PORT -- SERVE_OPTIONS...
#
# The service outlives the take (setsid): it keeps its models on the GPU for the
# next one. Its log is /tmp/acemusic-service.log. A service answering on PORT with
# other options is stopped and started again with these.
set -euo pipefail
SRC=${1:?checkout dir}; BIN=${2:?binary dir}; MODELS=${3:?models dir}; PORT=${4:?port}
shift 4; [[ "${1:-}" == "--" ]] && shift
URL="http://127.0.0.1:$PORT"
log() { echo "start_acemusic: $*" >&2; }
# The options and the environment it runs in: a new environment restarts the service too.
want="$(printf '%s ' "$@")| $(cat "$SRC/.venv/.mib-ok" 2>/dev/null)"
stamp=/tmp/acemusic-service.options

if curl -fsS -m 5 "$URL/api/identity" 2>/dev/null | grep -q acemusic; then
	if [[ -f "$stamp" && "$(cat "$stamp")" == "$want" ]]; then
		ready=$(curl -fsS -m 5 "$URL/api/info" | python3 -c 'import json,sys; print(json.load(sys.stdin).get("readiness"))')
		if [[ "$ready" == "ready" ]]; then log "service already up and ready on $PORT"; exit 0; fi
		if [[ "$ready" == "failed" ]]; then
			log "the service answers but its models failed to load: starting it again"
			curl -fsS -m 10 -X POST "$URL/api/shutdown" >/dev/null || true
			for _ in $(seq 1 60); do curl -fsS -m 2 "$URL/api/identity" >/dev/null 2>&1 || break; sleep 2; done
		fi
	else
		log "a service with other options answers on $PORT: stopping it"
		curl -fsS -m 10 -X POST "$URL/api/shutdown" >/dev/null || true
		for _ in $(seq 1 60); do curl -fsS -m 2 "$URL/api/identity" >/dev/null 2>&1 || break; sleep 2; done
	fi
fi

if ! curl -fsS -m 5 "$URL/api/identity" >/dev/null 2>&1; then
	log "starting: acemusic serve $want"
	echo "$want" >"$stamp"
	mkdir -p /tmp/acemusic-out
	ACEMUSIC_PYTHON="$SRC/.venv/bin/python" setsid nohup "$BIN/acemusic" serve --models "$MODELS" --out /tmp/acemusic-out \
		--port "$PORT" "$@" >/tmp/acemusic-service.log 2>&1 </dev/null 8>&- 9>&- &
	# 8>&- 9>&-: the service outlives this take, so it must not keep ssh_worker.py's
	# prepare and GPU locks (file descriptors 8 and 9), or every later take waits forever.
fi

# Loading the language model in vLLM, then the DiT and decoder, and their warmup.
t0=$(date +%s)
while true; do
	r=$(curl -fsS -m 5 "$URL/api/info" 2>/dev/null | python3 -c 'import json,sys; print(json.load(sys.stdin).get("readiness"))' 2>/dev/null || echo starting)
	[[ "$r" == "ready" ]] && break
	if [[ "$r" == "failed" ]] || (($(date +%s) - t0 > 1800)); then
		log "service not ready ($r); last log lines:"; tail -40 /tmp/acemusic-service.log >&2; exit 1
	fi
	log "loading models: $r ($(($(date +%s) - t0)) s)"
	sleep 10
done
log "service ready in $(($(date +%s) - t0)) s"
