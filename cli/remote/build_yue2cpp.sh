#!/usr/bin/env bash
# Build yue2.cpp (the engine YuE2-RS-FTW was made for; Ruach Studio's build/
# folder, MIT engine inside an AGPL app) for CUDA on a GPU worker, at a pinned
# Ruach Studio commit. Sent by ssh_worker.py and run before each take: when the
# binary for that commit is already built it returns at once.
#
#   build_yue2cpp.sh COMMIT DEST
#
# DEST gets yue-synth and build.json (commit, nvcc, cmake flags, GPU arch), which
# yue2cpp.py copies into the take's record. Needs an Ubuntu image with NVIDIA's
# CUDA apt repository (the nvidia/cuda images, audio.cpp's CUDA image): it adds
# the compiler and headers for the CUDA version already there (~3 GB, a few minutes).
set -euo pipefail
COMMIT=${1:?commit}
DEST=${2:?dest}
REPO=https://github.com/igrbible/Ruach_Studio.git

# A build (made here, or kept by ssh_worker.py --cache from an earlier worker)
# is used only for the same commit and the same GPU architecture.
ARCH_NOW=$(nvidia-smi --query-gpu=compute_cap --format=csv,noheader | head -1)
if [[ -x "$DEST/yue-synth" && -f "$DEST/build.json" ]] && grep -q "\"commit\": \"$COMMIT\"" "$DEST/build.json" \
	&& grep -q "\"gpu_compute_cap\": \"$ARCH_NOW\"" "$DEST/build.json" \
	&& ! LD_LIBRARY_PATH="$DEST" ldd "$DEST/yue-synth" | grep -q "not found"; then
	echo "build_yue2cpp: yue-synth @${COMMIT:0:8} for sm_${ARCH_NOW/./} already in $DEST" >&2
	exit 0
fi

log() { echo "build_yue2cpp: $*" >&2; }
t0=$(date +%s)

# The CUDA version the image already runs (e.g. 12.9) decides which compiler to add.
CUDA_DIR=$(ls -d /usr/local/cuda-[0-9]* 2>/dev/null | sort -V | tail -1)
[[ -n "$CUDA_DIR" ]] || { echo "build_yue2cpp: no /usr/local/cuda-X.Y on this worker" >&2; exit 1; }
CV=${CUDA_DIR##*/cuda-}
PKG=${CV/./-}
if [[ ! -x "$CUDA_DIR/bin/nvcc" ]]; then
	log "installing the build tools and the CUDA $CV compiler"
	export DEBIAN_FRONTEND=noninteractive
	apt-get update -qq >&2
	apt-get install -y -qq --no-install-recommends build-essential cmake ninja-build git \
		"cuda-nvcc-$PKG" "cuda-cudart-dev-$PKG" "libcublas-dev-$PKG" "cuda-nvml-dev-$PKG" >&2
fi
export PATH="$CUDA_DIR/bin:$PATH"

SRC=/opt/ruach-src
if [[ ! -d "$SRC/.git" ]]; then
	log "cloning Ruach Studio"
	git clone -q "$REPO" "$SRC"
fi
git -C "$SRC" fetch -q --tags origin
git -C "$SRC" checkout -q --force "$COMMIT"
if [[ ! -f "$SRC/build/ggml/CMakeLists.txt" ]]; then
	git -C "$SRC" submodule update -q --init build/ggml 2>/dev/null || git -C "$SRC/build" submodule update -q --init ggml
fi

FLAGS=(-G Ninja -DCMAKE_BUILD_TYPE=Release -DGGML_CUDA=ON -DGGML_CUDA_FA=ON -DCMAKE_CUDA_ARCHITECTURES=native "-DCMAKE_CUDA_COMPILER=$CUDA_DIR/bin/nvcc")
log "building yue-synth @${COMMIT:0:8} (CUDA $CV)"
cd "$SRC/build"
rm -rf build-mib
cmake -S . -B build-mib "${FLAGS[@]}" >&2
cmake --build build-mib -j "$(nproc)" --target yue-synth >&2

mkdir -p "$DEST"
cp build-mib/yue-synth "$DEST/"
find build-mib -name '*.so*' -exec cp -P {} "$DEST/" \; 2>/dev/null || true
NVCC=$("$CUDA_DIR/bin/nvcc" --version | tail -1)
ARCH=$(nvidia-smi --query-gpu=compute_cap --format=csv,noheader | head -1)
cat > "$DEST/build.json" <<EOF
{
  "repo": "$REPO",
  "commit": "$COMMIT",
  "describe": "$(git -C "$SRC" describe --tags --always 2>/dev/null)",
  "ggml": "$(git -C "$SRC/build/ggml" rev-parse HEAD 2>/dev/null || echo vendored)",
  "nvcc": "$NVCC",
  "cmake_flags": "${FLAGS[*]}",
  "gpu_compute_cap": "$ARCH",
  "built_at": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "build_s": $(( $(date +%s) - t0 ))
}
EOF
log "built in $(( $(date +%s) - t0 ))s → $DEST/yue-synth"
