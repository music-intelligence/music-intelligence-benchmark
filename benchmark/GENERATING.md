# Generating outputs for an experiment

Songs are generated through a system's MCP server with `./mib brief generate`,
or by hand, and then imported. The
tools make sure every brief gets every system, nothing is hand-picked, and each
file is traceable.

## 1. Briefs

There are two experiments, one per task:

| Experiment | Task | Briefs | Systems get |
| --- | --- | --- | --- |
| `2026-12-f1-text-to-song` | text-to-song | `songs@v1`: 10 starter briefs by the editors | the prompt only; the system writes the lyrics |
| `2026-12-f1-lyrics-to-song` | lyrics-to-song | `lyrics@v1`: 10 basic songs with original lyrics by the editors | the prompt and the lyrics |
| `2026-12-f1-native-instrumental` | native instrumental | `instrumentals@v2`: 20 vocal-free pieces by the editors (v1's four plus sixteen across genres, prompt styles and difficulty) | the prompt only |

Both pools phrase their prompts in ten different ways (`prompt_style`: minimal,
emotional, tag-based, descriptive, structural, technical, narrative,
instructional, conversational, conceptual), so no prompting convention is
favoured. Only native text-to-song systems enter the text-to-song experiment: a
system that needs lyrics from somewhere else is an assisted pipeline and a
separate entry.

Lyrics-to-song is the task where YuE2, ACE-Step and Suno can all be compared:
every system sings the same words in the style the prompt describes, so
differences come from the music. The `lyrics` briefs are mainstream genres in
English, Mandarin, Japanese, Korean and Spanish, with plain section tags
(`[verse]`, `[chorus]`…) that all three read.

Native instrumental compares music without vocals on the vocal-free
`instrumentals` briefs: Stable Audio 3, which cannot sing, and every song model
with its own instrumental mode: ACE-Step and MiniMax Music 3 (`[Instrumental]` /
`[instrumental]` as the lyrics), Eleven Music (`lyrics_type: instrumental`),
Lyria 3.5 (Flow's `--instrumental`), Suno v6 (simple mode with
`instrumental: true`), ACE Music (style only, no lyrics) and Treblo Melodia v3
(its Instrumental switch, `--instrumental` in the adapter) and LeVo 2
(upstream's pure-music route, `--bgm` in the adapter: lyrics `.`, the
description after `[Musicality-very-high], [Pure-Music]`, and only the
accompaniment decoded). HeartMuLa always sings, so it is not in it. YuE2 can
make instrumentals only through its maker's separate workflow (plan a score,
move the vocal melody to the instrument part, render without lyrics), which MIB
does not run yet.

The task says which brief fields systems receive (`inputs.supplied`). `mib`
refuses a system whose `generate:` block uses any other field, `prompts.md`
lists only those fields, and voters see the same request.

Your own briefs go in `benchmark/briefs/<pool>/items/`. Check them with
`make validate`, and freeze them with `./mib release <pool>` when a task should
use them. A frozen release can't change; fix a brief by adding a new one.

## 2. Choose the systems

Edit the experiment file, e.g. `benchmark/experiments/2026-12-f1-lyrics-to-song.yaml`: the list of systems and
`outputs_per_brief`. Each system has a file in `benchmark/systems/`. Before
generating, check its terms (may you use and publish the outputs?) and set
`verified: true`.

Every system declares its `output_policy`: which outputs are kept (`all`,
`first`, or `best_of_n` with the rule that picks) and how many one call returns.
`curated` (people chose) and `unknown` cannot enter an experiment, so
`mib validate` refuses them. A best-of-N or quantised variant is its own entry,
and `pipeline` lists every model and tool one generation uses.

A system is a **variant** of a model: `model:` names its file in
`benchmark/models/<vendor>/`, and `variant:` is the short label that tells
variants apart (`BF16`, `Q8_0`, `LM 0.6B`); leave it out when the model has only
one. Each model belongs to a vendor in `benchmark/vendors/`. The site has one
page per model, listing every variant with its ratings, and one per vendor.
Write what the model is in the model file's `description`, and how MIB runs the
variant (runtime, precision, settings) in the system file's.

Model files also make the site's **Catalog**, which lists apps, plugins and
libraries too, benchmarked or not. Every file says what it does in
`capabilities` (family codes: `[F1]` for music generation, `[F5]` for source
separation…); `kind` is `model` (the default), `app`, `plugin` or `library`;
`status` is `available` (the default), `announced`, `research` or
`discontinued` (an `announced` weights value implies `announced`). An
announced entry gives `expected`, when its maker says it will come out
(`"2027"`, `"2026-Q4"`, `"2027-H1"` or `"2027-03"`); the catalog lists
announced entries first, soonest first. Models of one line share a `series`,
their model family by name (`Suno v6` for v6, v6 mini and v6 wild), which the
catalog can filter by. A catalog entry needs no system file.

**Logos.** A vendor names its logo file with `logo: suno.png`; the file lives
in `web/static/logos` (SVG, or a square PNG/WebP of at least 128 px, taken
from the maker's own website or GitHub organisation). A model or a system can
give its own `logo` to override the vendor's; without any, the site shows the
maker's initial.

## 3. Plan

```bash
./mib plan 2026-12-f1-lyrics-to-song
```

This creates `generation/2026-12-f1-lyrics-to-song/` (ignored by git):

- `prompts.md`: every prompt to paste, grouped by system;
- `manifest.yaml`: the checklist, with the exact file name for each output;
- one folder per system.

## 4. Generate

Every system is generated fresh for each experiment. Songs a vendor selected
for a demo page can't be used: nobody knows how many candidates there were or
which settings were used, so they can't be compared with takes kept under a
declared policy.

### Through MCP (preferred)

A system with a `generate:` block in its YAML is generated by `mib` itself:
mib is the MCP client, so the same command works in any terminal or CI, not
only inside an AI assistant. `benchmark/systems/ace-music/v1.yaml` is a working
example: it calls `create_song`, polls `get_song` until both songs are ready, then
fetches each one with `download_song` (lossless FLAC).

Servers sign in one of two ways:

- **OAuth** (`auth: oauth`, ACE Music): run `./mib systems login ace-music/v1`
  once. It opens the sign-in page in your browser and keeps the tokens in
  `~/.config/mib/oauth/`, outside the repository, readable only by you, and
  refreshed automatically. `./mib systems logout` forgets them.
- **API key** in a header: write `Authorization: Bearer ${SOME_TOKEN}` and set the
  variable in your environment. Header values are never written to disk.

```bash
./mib systems login ace-music__v1          # once, in the browser
./mib systems tools ace-music__v1          # what the server offers
./mib systems call ace-music__v1 get_account   # call one tool, print the raw answer
./mib brief generate lyrics-0001 --model ace-music__v1 --dry-run
./mib brief generate lyrics-0001 --model ace-music__v1
./mib brief generate --all --model ace-music__v1 --experiment 2026-12-f1-lyrics-to-song --limit 10 --import
```

**Two songs per prompt.** Most generators return two versions of one prompt.
Each experiment asks for `outputs_per_brief: 2`, and mib keeps every song a call
returns in the server's order: the first fills the take you asked for, the
next ones fill the brief's next open takes. So one call usually produces t1
and t2. Songs beyond `outputs_per_brief` are kept as `-x1`, `-x2`… for the
record but not used in battles. A system that gives one song per call is called
again in the same command until the brief's takes are filled, so every system ends with the same number of
kept takes. (`takes_by_system` can override the count per system, but only for
a documented reason.)

**Asynchronous servers.** `poll` repeats a status call (`status:
songs[].status` waits until every song says `ready`), and `download` makes one
more call per song when the audio comes from a download tool. Paths use `[]` to
go over a list, and `{{result.…}}` / `{{item.…}}` put earlier answers into the
next call's arguments. `then` lists further calls after `tool` for generations
that take several steps (each sees the previous answer as `{{result.…}}` and
every earlier one as `{{steps.N.…}}`), and `poll.failed_when` names a field that
is true when the generation failed.

**What the service actually used.** Services may change the request: Suno
expands the style prompt into its own longer one (and writes lyrics in simple
mode), ACE-Step writes its own caption. A system's `used:` block names where
its answer reports the style, lyrics and title per song; mib stores them with
each take as `used`, with `style_changed` and `lyrics_changed` (`written` when
the system wrote the lyrics itself). Editors see them in the admin battle log.
Voters never do: a battle always shows the brief's own prompt and lyrics, the
request every system received.

**Generation records.** Next to every take, mib writes `<brief>-t<n>.json`
(schema `mib.generation/1`): the server's name, version and capabilities, the
tool's input schema and its hash, the exact arguments, every call with its raw
response and timing, each downloaded file with its hash and HTTP headers, URLs
that were not audio (cover art), the brief's hash and the mib commit. The
manifest is updated too. `mib import` stores the record with the output.

### ElevenLabs (official hosted MCP, Eleven Music v2.5)

`elevenlabs/eleven-music-v2.5` uses ElevenLabs' hosted MCP server
(`https://api.elevenlabs.io/v1/mcp`). Sign in once with
`./mib systems login elevenlabs/eleven-music-v2.5`. ElevenLabs has no dynamic
client registration, so mib identifies itself with a published client metadata
document (`spec/public/oauth/mib-cli.json`, served by the spec site).

- **Flow.** Music has no tool of its own; it is a node on an ElevenLabs Flow.
  Each take calls `creative_add_flow_node` (node type `music`, model
  `eleven_music_v2_5`, a new flow labelled `mib <experiment> <brief> t<take>`),
  then `creative_run_flow_nodes` with `generations_count: 1` (the default is
  four variations, each charged), and polls `creative_get_flow_run_status`
  until `all_completed`. Each generation's `content_url` is a signed link to the
  MP3 (48 kHz) that expires about two hours later; mib fetches it straight away.
  `download.url` names that field, because the answer links the same file again
  as `thumbnail_url`.
- **Per task.** Lyrics-to-song: `lyrics_type: custom` with the brief's lyrics.
  Text-to-song: `lyrics_type: auto`, the model writes the lyrics.
  Native instrumental: `lyrics_type: instrumental`. `duration_seconds` is left
  unset, so the model picks its own length.
- **Cost.** About 900 credits per take (`estimate_only`, December 2026). Check
  the balance with `./mib systems call elevenlabs/eleven-music-v2.5 account_get_usage`.
  The flows stay in the ElevenLabs app.

```bash
./mib brief generate lyrics-0001 --model elevenlabs/eleven-music-v2.5 --experiment 2026-12-f1-lyrics-to-song --dry-run
./mib brief generate --all --model elevenlabs/eleven-music-v2.5 --experiment 2026-12-f1-lyrics-to-song --limit 2
```

### Suno (MCP generation and playback audio)

The Suno systems (`suno/v6`, `suno/v6-mini`, `suno/v6-wild`) use Suno's official
MCP server (beta). Sign in once with `./mib systems login suno/v6`; the tokens
work for all three. Each call makes two songs and spends your plan's credits.

- **Text-to-song** uses Suno's simple mode: only the description, Suno writes
  the lyrics and style itself. **Lyrics-to-song** uses custom mode: the brief's
  lyrics, its prompt as the style.
- **MIB queues the audio separately.** It waits until both songs are complete,
  records them (the lyrics and style Suno wrote, ids, links), marks the takes
  `generated` and prints, per take, which song to save as which file:
  `generation/<experiment>/suno__v6/songs-0001-t1.mp3` (MP3 or WAV, keep the
  stem). Place any audio files you already have at those paths, then run `./mib import <experiment>`.
  A `generated` take is never generated again.
- **Retries are safe.** Every call carries an idempotency key
  (`mib-<experiment>-<model>-<brief>-t<take>`; plain v6 has no model part, as
  its first songs were made that way), so a retry after an error returns the
  first songs instead of paying for new ones. Keys are per account, so each
  Suno system needs its own; a reused key is refused before anything is made.

With the Suno Toolkit integration active in an already signed-in Chrome profile,
`./mib brief generate lyrics-0001 --model suno/v6` queues the songs through MCP,
saves their playback audio locally, and records the source. Rerun the same command after an
interruption to finish queued takes. `--dry-run` reports the steps without
calling Suno or opening Chrome. Use `--import` or `./mib import <experiment>`
to import the saved audio.

Run `./mib systems browser suno` once for a dedicated Chrome profile. Install
Toolkit and sign in to Suno in that window, then open or reload your Library.
MIB remembers the profile once it sees the Toolkit control. Later Suno runs
launch this profile without a Chrome connection prompt. The profile lives
under `~/.config/mib/suno/` or `$XDG_CONFIG_HOME/mib/suno/`.

Before that setup, or with `MIB_SUNO_CHROME=existing`, MIB connects to regular
Chrome using its approval flow at `chrome://inspect/#remote-debugging`.
Avoid unrelated downloads in the same Chrome profile while MIB is saving files.
MIB finds the queued song by ID in Toolkit Library and chooses M4A explicitly.
This keeps the audio Suno serves for playback without another encoding pass.
[Suno Toolkit Library formats](https://chunks.md/docs/suno-toolkit/library#download-and-export)

```bash
./mib brief generate songs-0001 --model suno/v6 --dry-run
./mib brief generate --all --model suno/v6 --experiment 2026-12-f1-text-to-song
```

### Through a local HTTP API (ACE-Step, ACE Music v1 Flash, Remiqora)

`kind: http` systems are generated through a local server's API; mib never
starts, stops or reconfigures it.

**ACE-Step** (`ace-step/1.5-turbo-lm0.6b`, shown as "ACE-Step 1.5 Turbo (LM 0.6B)")
uses ACE-Step's official API server. Start it in the ACE-Step-1.5 checkout
with `acestep-api` (it listens on `http://127.0.0.1:8001`; set
`ACESTEP_API_URL` for another address).

- **Flow.** `POST /release_task` with the request, poll `POST /query_result`
  until the status is `1` (`2` is failed), then download each song's `file`
  (`/v1/audio?path=…`, FLAC). The `result` field is JSON inside JSON; mib's
  paths read into it.
- **Per task.** Description-only mode for text-to-song (`sample_query`, its
  language model writes the lyrics), prompt plus lyrics for lyrics-to-song.
  Both use `thinking` (the LM plans the audio codes) and leave the vocal
  language to the LM, since the task does not supply it.
- **Fixed setup.** Each request names the turbo DiT and the 0.6B language
  model. `checks` refuse to start unless `/health` reports the turbo DiT, and
  `verify` checks after every job that `/health` reports the language model
  loaded. ACE-Step loads it on the first request and keeps it, so start
  `acestep-api` fresh before a run: a server that had already loaded the 1.7B
  model would ignore the request's choice. (Which LM is loaded cannot be read
  back, see the comment in the system file; the evidence is the server state
  recorded before each job and the request.)
- **One song per call.** `batch_size: 1`, so a brief's two takes are two calls.
  Two full-length songs at once ran out of memory on a 16 GB Mac (MPS out of
  memory at about 20 GB). `PYTORCH_MPS_HIGH_WATERMARK_RATIO=0.0` only lifts
  PyTorch's limit: the job then swaps instead of failing. A failed take's
  error ends with the server's reason.
- **Restarts.** ACE-Step keeps a job's last state across a restart, so a job
  the restarted server never finished still reads as in progress. `poll.active`
  asks `/v1/stats` for queued and running jobs, both when resuming and on every
  poll. If both are zero while the take is not done, the take fails at once
  ("the server has no queued or running jobs"). Run the same command again to
  submit it afresh.

```bash
./mib brief generate songs-0001 --model ace-step/1.5-turbo-lm0.6b --dry-run
./mib brief generate --all --model ace-step/1.5-turbo-lm0.6b --experiment 2026-12-f1-text-to-song --import
```

**ACE Music v1 Flash** (`ace-music/v1-flash-mlx-8bit`, shown as "ACE Music v1
Flash (MLX, 8-bit)") uses the model's own `acemusic` service. (The 4-bit entry is
parked in `benchmark/parked/`.) The code and the
weights live in `$ACEMUSIC_DIR` (default `/Volumes/RemiqoraData/ACE-Music-V1-Flash`):

```bash
git clone https://github.com/ACE-Music/ACE-Music-V1-Flash.git "$ACEMUSIC_DIR" && cd "$ACEMUSIC_DIR"
cargo build --release --locked          # the acemusic CLI and service (Rust 1.89+)
uv sync --extra mlx                     # the Python model workers (MLX, Python 3.12+)
export ACEMUSIC_PYTHON="$PWD/.venv/bin/python" ACEMUSIC_MODELS="$PWD/models"
./target/release/acemusic download --models "$ACEMUSIC_MODELS"   # lm/, drafter/, dit/, decoder/: about 13 GB
./target/release/acemusic service start --models "$ACEMUSIC_MODELS" --backend mlx --bits 8
```

- **Address.** The service listens on `http://127.0.0.1:23765` (or the next free
  port up to 23784); set `ACEMUSIC_URL` for another. It stays resident with its
  models loaded until `acemusic service stop`.
- **Flow.** `POST /api/sessions` with the caption and lyrics, poll
  `GET /api/sessions/{id}` until `complete` (`failed` or `stopped` fail; why is
  only in `/api/sessions/{id}/events`), then download `/api/sessions/{id}/flac`.
  The service exports 48 kHz stereo FLAC loudness-matched to −16 LUFS.
- **Per task.** Lyrics-to-song gets the prompt as the caption and the lyrics as
  written; native instrumental gets empty lyrics, which the model turns into
  `[Instrumental]`. It is not in text-to-song: it does not write lyrics itself.
- **Fixed setup.** `checks` refuse to start unless `/api/info` reports the MLX
  backends, an 8-bit language model and `readiness: ready`. Each record keeps
  the service's answer with every default filled in (the seed included).
- **Memory.** On a Mac that is not a Max or Ultra the service runs staged: the
  language model is unloaded before the audio models load, so audio starts only
  after all tokens. The maker's memory figures are from a 48 GB M5 Max.

```bash
./mib brief generate --all --model ace-music/v1-flash-mlx-8bit --experiment 2026-12-f1-lyrics-to-song --import
```

**Remiqora** runs YuE2 on this machine; `benchmark/systems/yue/yue2-q8_0.yaml`
calls it. Remiqora must be open.

- **Address.** The app picks its port at start. mib finds it by asking every
  listening localhost port for `/api/orchestrator/status`; set `REMIQORA_URL`
  (e.g. `http://127.0.0.1:59590`) to skip the search.
- **Flow.** `POST /api/jobs` with the spec, poll `GET /api/jobs/{id}` until
  `done` (Remiqora queues jobs and switches engines itself), then download each
  track's `audio_url` unchanged (WAV).
- **Fixed setup.** YuE2 needs lyrics, so it only has lyrics-to-song. Its
  precision (`q8_0`) and melody plan (`cot: full`) are in the request itself.
- **Records.** Each record keeps the exact request with its seed, Remiqora's
  status and engine settings at the time, every status change of the job, the
  final job answer and each file's hash. The takes also stay in Remiqora's
  library.

```bash
./mib brief generate --all --model yue/yue2-q8_0 --experiment 2026-12-f1-lyrics-to-song --limit 5 --import
```

YuE2 on Apple Silicon takes several minutes per take, so run long batches in a
terminal you can leave open. A run that stops can be started again: finished
takes are skipped, and a take whose jobs were already submitted keeps watching
those jobs instead of submitting it twice. Remiqora needs a few minutes to
switch engines; the job shows `queued` meanwhile.

### Through a local command (Stable Audio 3, MiniMax Music 3, LeVo 2, audio.cpp, Flow Music)

`kind: command` systems are a program on this machine that writes one song to
a file. mib runs it once per take, waits, and keeps the file; local systems
always make one song at a time.

**Stable Audio 3 Medium** (`stability/stable-audio-3-medium`) runs `./sa3` in
the official MLX port (`optimized/mlx` of the stable-audio-3 checkout; set
`SA3_MLX_DIR` if it is not at `/Volumes/RemiqoraData/stable-audio-3/optimized/mlx`).

- **Command.** `./sa3 --prompt … --dit medium --decoder same-l --seconds …
  --steps 8 --seed … --out …`. Missing weights are downloaded from Hugging Face
  on the first run (about 5.9 GB for the medium DiT and SAME-L).
- **Native instrumental only.** It sings no intelligible vocals and writes no
  lyrics, so it is in `2026-12-f1-native-instrumental` and nowhere else.
- **Length.** It cannot choose a length or an ending, so it is declared
  `duration: requested` and gets the task's `output.requested_duration_s`
  (180 s) as `{{duration_s}}`, or the brief's own length when it sets one
  (`constraints.duration_s`, such as the 30-second jingle); the WAV is trimmed
  to exactly that. Systems that
  choose their own length (Suno, ACE-Step, YuE2) are told nothing, and the
  leaderboard marks Stable Audio 3 as *fixed length*.
- **Records.** Each record keeps the exact command with its seed, the
  checkout's git commit and status, the weight files (their links name the
  Hugging Face snapshot), the exit code and the end of the program's output.

```bash
./mib brief generate instrumentals-0001 --model stability/stable-audio-3-medium --dry-run
./mib brief generate --all --model stability/stable-audio-3-medium --experiment 2026-12-f1-native-instrumental --import
```

**MiniMax Music 3, MLX 4-bit** (`minimax/music3-mlx-4bit`, parked in
`benchmark/parked/` for now: MiniMax Music 3 runs as Q8_0 and BF16) runs mlx-audio from the venv in
`/Volumes/RemiqoraData/minimax-music3` (set `MINIMAX_MUSIC3_DIR` otherwise) with
mlx-community's 4-bit conversion of MiniMax's open weights; the first run
downloads them (~9.2 GB) from Hugging Face.

- **Lyrics always.** It needs lyrics and does not write them, so it is in
  lyrics-to-song and native instrumental (lyrics `[instrumental]`, its own
  switch), not in text-to-song.
- **Length.** It ends its songs itself but stops at a cap that defaults to
  60 s, so it gets the task's `max_duration_s` (300 s) as
  `{{max_duration_s}}`: the limit every system already lives under, not a
  requested length. It stays `duration: own`.
- **Separate entry.** 4-bit weights are not the full-precision model, and the
  local model is not MiniMax's hosted API (system `minimax/music-3.0`).

```bash
./mib brief generate lyrics-0001 --model minimax/music3-mlx-4bit --experiment 2026-12-f1-lyrics-to-song --dry-run
./mib brief generate --all --model minimax/music3-mlx-4bit --experiment 2026-12-f1-lyrics-to-song --import
```

**LeVo 2 Medium** (`levo/levo2-medium-mlx-4bit`) uses the community MLX port
[SongGeneration-MLX](https://github.com/ailuntx/SongGeneration-MLX) in
`/Volumes/RemiqoraData/LeVo/SongGeneration-MLX` (set `LEVO_MLX_DIR` otherwise).
mlx-community's 4-bit weights generate the tokens in MLX; the official PyTorch
Flow1dVAE decoder renders 48 kHz stereo FLAC on the GPU (MPS).

- **Install.** Two Python 3.11 venvs made with uv: `.venv` (`uv pip install -e .
  huggingface_hub`) and `.venv-decoder` (`-r third_party/SongGeneration/requirements.txt
  soundfile "setuptools<81"`, then `--no-deps` the rest of `requirements_nodeps.txt`
  with `hydra-core==1.3.2` instead of its 1.0.7). Hydra 1.0.7 does not import on
  Python 3.11, and on 3.10 the newest SciPy (1.15) does not load on macOS 27;
  Hydra 1.3.2 works with the pinned OmegaConf 2.2.0. Weights:
  `mlx-community/SongGeneration-v2-medium-4bit` (1.6 GB) into
  `models/SongGeneration-v2-medium-4bit`, and from `lglg666/SongGeneration-Runtime`
  only `ckpt/model_septoken/*`, `ckpt/vae/*` and `third_party/*` (5.7 GB) into
  `third_party/SongGeneration/runtime`; the decoder needs nothing else of its
  15 GB (`tencent/SongGeneration`, named in the port's README, no longer answers).
  Use one `--include` per pattern. Keep uv's and Hugging Face's caches on the
  data volume (`UV_CACHE_DIR`, `HF_HOME`, `TMPDIR`) when the system disk is short.
- **Speed.** The first take (lyrics-0001, 2:08, ended by the model) took 5 min:
  2 min for the tokens and 2.7 min to decode, at about a 5 GB memory peak.
- **Adapter.** `cli/adapters/levo_mlx.py` (`{{repo}}` in the command is this
  repository) converts the brief's lyrics to LeVo's format (`[verse] line. line.
  ; [chorus] …`; tags LeVo lacks become the nearest one it has, e.g. pre-chorus
  → verse) and passes the prompt unchanged. It then generates the way upstream
  SongGeneration does and the port does not: up to the model's 270 s or the
  task limit, stopping once every token stream has ended and cutting at the
  first end-of-song, so LeVo chooses its own length. The record's output ends
  with a `MIB_LEVO` line: the converted lyrics, the section mapping, the
  song's length and the time each stage took.
- **Lyrics always.** It needs lyrics and does not write them, so it is in
  lyrics-to-song only.

```bash
./mib brief generate lyrics-0001 --model levo/levo2-medium-mlx-4bit --experiment 2026-12-f1-lyrics-to-song --dry-run
./mib brief generate --all --model levo/levo2-medium-mlx-4bit --experiment 2026-12-f1-lyrics-to-song --import
```

**audio.cpp** ([0xShug0/audio.cpp](https://github.com/0xShug0/audio.cpp)) runs
many audio models from GGUF files with one command line, `audiocpp_cli --task
gen --family … --model …`. One adapter, `cli/adapters/audiocpp.py`, serves every
audio.cpp music system; each family reads the prompt, lyrics and length from
different flags, and its `FAMILIES` table holds that mapping (heartmula, and
from audio.cpp's docs ace-step, stable-audio and minimax-music3). A new model
is one entry there plus a system YAML.

- **Install.** `brew tap 0xShug0/audio-cpp`, `brew trust 0xShug0/audio-cpp`,
  `brew install audio-cpp` (Metal build). The adapter finds `audiocpp_cli` on
  `PATH` or in `$AUDIOCPP_CLI`. GGUF files go in
  `/Volumes/RemiqoraData/audio-cpp-models` (set `AUDIOCPP_MODELS_DIR` otherwise),
  one folder per model, e.g. `hf download themindstudio/HeartMuLa-GGUF
  heartmula-q8_0.gguf --local-dir HeartMuLa-GGUF`.
- **Adapter.** Needs only the standard library (`python3`). Always adds
  `--backend metal --out-format pcm24 --metrics` and the seed; anything after
  `--` in the system's command goes to `audiocpp_cli` unchanged, so a system can
  pin a setting without changing the adapter. The record's output ends with a
  `MIB_AUDIOCPP` line: the exact `audiocpp_cli` command, converted lyrics,
  section mapping and time taken.

**HeartMuLa-oss-3B** (`heartmula/oss-3b-q8_0`) is MuLa Labs'
happy-new-year checkpoint with HeartCodec in one Q8_0 GGUF (7.7 GB,
themindstudio's community conversion), on audio.cpp.

- **Inputs.** The brief's prompt goes in unchanged as HeartMuLa's tags
  (`--request-option tags=…`); its lyrics with the section tags renamed to
  HeartMuLa's spelling (`[verse]` → `[Verse]`, `[pre-chorus]` → `[Prechorus]`,
  numbers dropped), the words untouched.
- **Length.** It ends its songs itself; `duration_sec` is the task limit capped
  at heartlib's default 240 s (audio.cpp's own default is 120 s). It stays
  `duration: own`.
- **Lyrics always.** It needs lyrics and does not write them, so it is in
  lyrics-to-song only.

```bash
./mib brief generate lyrics-0001 --model heartmula/oss-3b-q8_0 --experiment 2026-12-f1-lyrics-to-song --dry-run
./mib brief generate --all --model heartmula/oss-3b-q8_0 --experiment 2026-12-f1-lyrics-to-song --import
```

**Lyria 3.5** (`google/lyria-3.5`) is generated in Google's Flow Music app
through a local program: the unofficial
[flowmusic-cli](https://github.com/JvanLeeuwen4/flowmusic-cli) (`uv tool install
flowmusic-cli`, then `flowmusic auth` to sign in; `flowmusic whoami` shows the
account and credits). It uses that account's Flow credits.

- **Prompt verbatim.** Flow normally sends a request through its LLM "producer",
  which rewrites the prompt and may ask questions. The adapter
  (`cli/adapters/flowmusic.py`) uses `--direct` instead, which sends the prompt
  as is to Flow's song tool and registers the lyrics as given.
- **Per task.** Lyrics-to-song passes the brief's lyrics; text-to-song passes
  none, so Lyria writes them; native instrumental uses `--instrumental` (Flow's
  `[Instrumental]` lyrics). Lyria chooses its own length.
- **Records.** The `MIB_FLOWMUSIC` line holds the clip's id and Flow link, the
  prompt and lyrics Flow stored, its length, and the credits before and after.

```bash
./mib brief generate lyrics-0001 --model google/lyria-3.5 --experiment 2026-12-f1-lyrics-to-song --dry-run
./mib brief generate --all --model google/lyria-3.5 --experiment 2026-12-f1-lyrics-to-song --import
```

### On a rented GPU (MiniMax Music 3 BF16, YuE2-RS-FTW-4.6B v1, ACE Music v1 Flash BF16, YuE2-3B BF16)

Some `kind: command` systems run on a GPU machine reached over SSH instead of
this one: `cli/adapters/ssh_worker.py` sends the adapter scripts, runs the
command there and copies the song back. mib rents nothing: start the machine
yourself, set `MIB_WORKER`, generate, and destroy it when done (a stopped Vast
instance still bills for its disk).

- **Machine.** A Vast.ai instance from a private template with the image
  `ghcr.io/0xshug0/audio.cpp:full-cuda12-<date>` (a dated tag, so every rental
  runs the same audio.cpp), SSH launch mode, 50 GB of disk (80 GB to run ACE
  Music v1 Flash and YuE2-3B on the same machine: their Python environments are
  about 10 and 6 GB beside the weights), one GPU with 24 GB
  (an RTX PRO 4000 Blackwell was used: MiniMax peaks at 18.9 GB, FTW at 9.7 GB),
  on-demand. Add this machine's SSH key under Keys. Ghostty users log in by hand
  with `TERM=xterm-256color ssh …`; mib sets that itself.
- **Worker.** `MIB_WORKER=ssh://root@sshN.vast.ai:PORT` (the host and port Vast
  shows under Connect). One SSH connection is shared across a take's steps.
- **First take.** `cli/remote/hf_fetch.py` downloads the weights at the commit
  pinned in the system YAML (files over 512 MB in eight ranges at once; MiniMax
  29 GB in about 3 minutes, FTW 10 GB in about 1) and writes a manifest with
  each file's sha256. FTW also needs yue2.cpp built for the GPU
  (`cli/remote/build_yue2cpp.sh`, about 12 minutes on 64 cores; the downloads run
  alongside). The built engine (25 MB) is kept in `~/.cache/mib/worker-cache/`
  and uploaded to the next worker, which skips the build when the GPU
  architecture matches. Later takes only check all of this.
- **Records.** The adapter's line (`MIB_AUDIOCPP`, `MIB_YUE2CPP`) becomes the
  record's `adapter` field: GPU, machine and Vast instance, peak GPU memory,
  stage timings, engine build, weights manifest, and for YuE2 the ABC score.
  `ssh_worker.py`'s own line (`MIB_WORKER`, on stderr) becomes `worker`: seconds
  spent waiting for the GPU, running, and copying the songs back.
- **One take on the GPU, the next one queued.** Copying a run's songs home takes
  about a minute (two 24-bit WAVs), with the GPU idle. Both systems set
  `run.concurrency: 2`: mib starts the next brief while the last one's songs are
  still coming back, and `ssh_worker.py` holds a lock on the worker
  (`/tmp/mib-worker.lock`) around each run, so only one uses the GPU at a time
  and its timings stay clean. The queued run waits on the worker
  (`worker.gpu_wait_s`); the GPU stays busy between briefs. Downloading weights
  and building an engine happen before that lock (`ssh_worker.py --prepare`), so a
  queued take gets its weights while another one generates; takes with the same
  preparation take turns, so the same files are never downloaded twice at once
  (`worker.prepare_s`).
- **Live status.** While a take runs, mib keeps one line per take at the bottom
  of the terminal: elapsed time, a bar when the log shows a step count or a
  percentage, and the newest log line (downloads report GB and MB/s every few
  seconds; a queued take says it is waiting for the GPU). Off when stdout is not
  a terminal.
- **Two takes per run (FTW).** yue2.cpp makes several songs from one prompt in
  one pass (`lm_batch_size`), so FTW's YAML asks for as many songs as the brief
  has takes open (`--batch {{takes}}`, at most `per_call: 2`): one run fills both
  takes, or the last one; the music seeds are s and s+1, the sound seed s. The
  adapter renames the engine's numbered files and writes a receipt
  (`output: json`); `ssh_worker.py --receipt` copies the receipt and its songs
  back. Two songs need about 13–14 GB of GPU memory for 5-minute songs.
- **Speed and cost.** MiniMax BF16 runs at about 0.3× realtime on the RTX PRO
  4000 (a 2:12 song in 6 min 49 s); FTW at 1.8× realtime for one song (2:36 in
  89 s); two songs in one run 2.5× realtime (4:40 of audio in 114 s of
  generation, about 3 minutes per brief with setup and copying back, before
  runs overlapped).

- **ACE Music v1 Flash BF16** (`ace-music/v1-flash-bf16`) runs the model's own
  service as on the Mac, here with the language model in vLLM at BF16 and the
  DiT and decoder in PyTorch. Before the first take `setup_acemusic.sh` fetches
  the release commit the Mac runs, installs its locked PyTorch + vLLM
  environment with uv and builds the `acemusic` CLI (Rust; the binary is kept by
  `--cache` for the next worker), while `hf_fetch.py` downloads `lm/`, `dit/` and
  `decoder/` (10.5 GB). `start_acemusic.sh` then starts `acemusic serve
  --backend pytorch --lm-backend vllm --precision bf16` once, detached, and waits
  for its models; it stays up between takes, so only the first take of a worker
  waits for loading. `acemusic_http.py` refuses to run unless `/api/info` reports
  vLLM, BF16 and PyTorch audio, then makes the song through the same HTTP calls
  as on the Mac and copies the FLAC home. No draft model (the NVIDIA default).
- **YuE2-3B BF16** (`yue/yue2-bf16`) runs the official inference package the
  model's repository ships (`yue2_infer` 0.1.5 wheel, fetched with the weights at
  the pinned commit; `setup_yue2.sh` installs it with uv into `/opt/yue2-env`).
  `yue2_official.py` loads the pipeline once per run and makes the brief's two
  takes (seeds s and s+1) with the package's defaults: `cot="full"`, BF16
  language models, the FP32 YuE2-Vae decoder. Its model card measures a
  3.6-minute song in 71 s on an RTX 4090, 11 GiB peak. Lyrics-to-song only, like
  the other YuE2 builds.

```bash
MIB_WORKER=ssh://root@sshN.vast.ai:PORT ./mib brief generate --all --model minimax/music3-bf16 --experiment 2026-12-f1-lyrics-to-song
MIB_WORKER=ssh://root@sshN.vast.ai:PORT ./mib brief generate --all --model ruach-studio/yue2-rs-ftw-4.6b-v1-bf16 --experiment 2026-12-f1-lyrics-to-song
MIB_WORKER=ssh://root@sshN.vast.ai:PORT ./mib brief generate lyrics-0001 --model ace-music/v1-flash-bf16 --experiment 2026-12-f1-lyrics-to-song
MIB_WORKER=ssh://root@sshN.vast.ai:PORT ./mib brief generate --all --model ace-music/v1-flash-bf16 --experiment 2026-12-f1-native-instrumental
MIB_WORKER=ssh://root@sshN.vast.ai:PORT ./mib brief generate --all --model yue/yue2-bf16 --experiment 2026-12-f1-lyrics-to-song
```

### Separating vocals (F5: BS-RoFormer, Mel-Band RoFormers, HTDemucs, Open-Unmix)

Separation tasks give each system a finished song instead of a text brief. The
`mixes` pool names, for each song, an output already imported into MIB (its
experiment, system, brief and take) and pins the SHA-256 of its lossless file.
`{{mix}}` in a command is the path to that FLAC in `generation/`; mib checks the
hash before every run, so a separator never gets a different file. The song must
have been generated on this machine (or copied into `generation/`) first.

The open separators run on the Mac from one virtual environment in
`$SEPARATOR_DIR` (default `/Volumes/RemiqoraData/separation`):

```bash
mkdir -p "$SEPARATOR_DIR" && cd "$SEPARATOR_DIR"
python3 -m venv .venv
.venv/bin/pip install "audio-separator[cpu]" openunmix audioread   # audio-separator 0.49 imports audioread without requiring it
.venv/bin/audio-separator --env_info   # should report Apple Silicon MPS/CoreML
```

On Apple Silicon audio-separator wants PyTorch 2.13 or newer (and below 3).
Checkpoints download on first use: audio-separator's into `models/` in that
folder, Open-Unmix's into the PyTorch hub cache. `cli/adapters/separate.py` runs
either tool, keeps only the vocal stem as FLAC (no normalising, trimming or fades)
and reports the checkpoint's SHA-256. One take per song: separation is
deterministic.

```bash
./mib brief generate --all --model viperx/bs-roformer-1297 --experiment 2026-12-f5-vocals
```

### Rendering scores (F1 score-to-music)

Score briefs (`benchmark/briefs/scores/`) are written in ABC. After writing or
editing one, derive its MIDI and pin it (released briefs are never rewritten):

```bash
./mib score midi            # every pool with scores; or: ./mib score midi scores
```

A system's command gets `{{score_midi}}` (the pinned MIDI, its hash checked
before every run) and `{{score_abc}}`; the task supplies `score` and `prompt`.

The experiment's `reference` (here `fluidsynth/generaluser-gs`) is generated and
imported like a system but never battled; judges hear it as *Score*. It runs
FluidSynth (`brew install fluid-synth`) with the GeneralUser GS soundfont in
`$SCORE_DIR` (default `/Volumes/RemiqoraData/scores`, file `GeneralUser-GS.sf2`,
free to use, from <https://schristiancollins.com/generaluser.php>):

```bash
./mib brief generate --all --model fluidsynth/generaluser-gs --experiment 2026-12-f1-score-to-music
```

### By hand

For every other system and each brief, generate `outputs_per_brief` takes **with the
same settings for every brief**, and save them under the listed file name.
WAV, FLAC, MP3, M4A or OGG are all fine; only the name before the extension
matters. `mib import` keeps a WAV as FLAC: it converts it losslessly (checking
that both decode to the same samples), copies its tags, records the WAV's full
metadata, size and sha256 in `<stem>.source.json`, then removes the WAV.
`mib flac` does the same for every WAV under `generation/`. Compressed files
(MP3, M4A, OGG) are never converted.

Rules that keep the benchmark fair:

- **Keep every take.** Never regenerate because you didn't like a result.
  A failed generation (error, silence, missing vocals) is still recorded: set
  `status: failed` and add `notes:`. Import records it, and the brief
  explorer shows it as failed.
- **Same settings for everyone.** Use each system's default mode unless the
  system file says otherwise. A different mode (for example Suno "Max") is a
  different system entry.
- **Record what you used.** In `manifest.yaml`, fill in `model_version` (as the
  product shows it), `generated_at` and any `settings`.
- **Use official access only:** the product's own app, API or MCP server.

### Treblo Melodia v3 through Chrome

Install the CLI dependencies with `bun install` in `cli/` and have Google Chrome
installed. If you have already set up the dedicated MIB Chrome profile for
Suno, Treblo uses it automatically. Sign in to Treblo in that profile once,
then run a brief:

```bash
./mib systems login treblo/melodia-v3
./mib brief generate lyrics-0001 --model treblo/melodia-v3
```

For text-to-song, use `songs-0001`. The browser adapter requires Music v3,
submits the task's prompt and any supplied lyrics, then saves WAV downloads
and available song metadata in the generation folder. Use the dedicated
profile for one generation at a time. If a run stops after submission, the
same command looks for those results before it can make another submission.
A session that expires can be renewed with the sign-in command.

If the shared profile has not been set up, Treblo uses its own profile under
`~/.config/mib/treblo/` (or `$XDG_CONFIG_HOME/mib/treblo/`). Treblo's terms restrict unauthorized
web-app automation. [Treblo Terms of Service, sections 3 and 6](https://treblo.com/tos)

To opt into an existing signed-in Chrome session, keep the Treblo creator open
in Chrome 144 or later. Enable remote debugging at
`chrome://inspect/#remote-debugging` and approve Chrome's connection prompt.
This permission gives the client browser-wide debugging access. MIB opens and
closes its own Treblo tabs. During each WAV export it gives Chrome a temporary
download destination, then restores Chrome's normal download behavior. Avoid
starting unrelated downloads in that profile while MIB is exporting.
[Chrome's existing-session documentation](https://developer.chrome.com/docs/devtools/agents/get-started/configuration/#connect-to-an-existing-browser-session)

```bash
MIB_TREBLO_CHROME=existing ./mib systems login treblo/melodia-v3
MIB_TREBLO_CHROME=existing ./mib brief generate lyrics-0001 --model treblo/melodia-v3
```

Chrome asks to approve each new debugging connection, so MIB connects only
once. The first Treblo login or take starts a small background holder that
keeps that one connection open; every later take in the next 30 minutes runs
through it without another prompt. The holder stops after 30 idle minutes
(`MIB_TREBLO_CHROME_IDLE_MIN` changes this; `0` connects on every run), when
Chrome closes the connection, or when you release it:

```bash
bun cli/adapters/treblo.ts release
```

If Treblo created a project but MIB stopped before it recorded the editor URL,
copy the existing project's `https://treblo.com/editor/…` URL and rerun the
same brief with `MIB_TREBLO_RESUME_PROJECT` set to that URL. MIB checks the
project's prompt and any supplied lyrics against the brief before exporting.

## 5. Import

```bash
./mib import 2026-12-f1-lyrics-to-song
```

This hashes each file, matches loudness (-16 LUFS by default, with peaks kept
below -1 dBFS), encodes a web copy and registers it. Re-running only imports
new or changed files.

Progress is visible at http://localhost:5173/admin/briefs (editors only): pick the experiment to see
which briefs are generated, partly generated, failed or still missing. Audio of
an active experiment stays hidden there so it can't bias blind votes.

## 6. Open voting

Set `status: active` in the experiment file, then:

```bash
make sync
```

The experiment now appears on the Music generation page and voting starts.
