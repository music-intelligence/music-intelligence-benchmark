# Music Intelligence Benchmark

An independent, community-powered benchmark of music AI: blind listening battles,
reference-based tests and public leaderboards, across ten benchmark families.

- **Specification:** https://spec.musicintelligence.xyz/
- **Community:** [Discord](https://discord.gg/XmbGCnyQmA)
- **Status:** Phase 1. Two music generation experiments are being generated, both in draft: text-to-song (`2026-12-f1-text-to-song`, the 10 editors' briefs in `songs@v1`) and lyrics-to-song (`2026-12-f1-lyrics-to-song`, 10 basic songs with original lyrics in `lyrics@v1`, for comparing YuE2, ACE-Step and Suno). Native instrumental (`instrumentals`, 4 draft briefs) has a task but no experiment yet.

## Repository

| Path | What it is | Stack |
| --- | --- | --- |
| [`spec/`](spec) | The specification site | Astro |
| [`web/`](web) | Public website: families, listening battles, leaderboards, profiles | SvelteKit |
| [`api/`](api) | Backend: passkey accounts, matchmaking, votes, results, media | Go |
| [`cli/`](cli) | `mib` command line and background jobs: sync, generation (MCP servers and local APIs), import, ratings. Run it as `./mib` | TypeScript (Bun) |
| [`benchmark/`](benchmark) | **The benchmark itself, declared in YAML**: families, systems, briefs, tasks, protocols, experiments | YAML |
| [`packages/schemas/`](packages/schemas) | JSON Schemas for every YAML file | JSON Schema |
| [`db/migrations/`](db/migrations) | Database schema, plain SQL | PostgreSQL |
| [`agents/skills/battle/`](agents/skills/battle) | Agent skill for AI judges: deal, listen, vote with a reason | Agent Skills + Python |

How the pieces fit:

- YAML in `benchmark/` is the source of truth. `mib sync` validates it and loads it into Postgres.
- The Go API reads Postgres and serves the web app. It never computes statistics.
- The Go API also rates votes: a vote queues a job in the `jobs` table, and a background loop in the API recomputes the leaderboards (Bradley-Terry with bootstrap intervals, in `api/internal/ratings`). `./mib ratings` runs the same code on demand.
- Audio and avatars live in `.data/media/` locally, addressed by content hash.

## Run it locally

You need Go, Node with pnpm, Bun, ffmpeg and PostgreSQL 18 (Homebrew `postgresql@18`). The Makefile runs a project-local Postgres in `.data/` on port 54329, separate from any system database.

```bash
make setup
```

`make setup` creates the database, installs dependencies and loads `benchmark/`. Then start everything in one terminal:

```bash
./mib server
```

It starts Postgres if it is not running, applies migrations, and runs the API (:8787, which also rates votes) and the web app (:5173), each line prefixed with its name. Ctrl-C stops both. (`make api` and `make web` still run them one by one.)

Open http://localhost:5173 and create an account with a passkey. Generating and importing audio is described in [Using the CLI](#using-the-cli); the brief explorer at `/admin/briefs` (editors only) shows what is generated.

`make help` lists everything else: `validate`, `sync`, `ratings`, `check`, `spec`, `db-start` and `db-stop`.

## Using the CLI

`./mib` is the command line for everything that touches the benchmark data. Run
`./mib` alone for the full list. Systems are named as in `benchmark/systems/`:
`suno/v6` and `suno__v6` are the same.

### 1. Briefs and tasks

Briefs are YAML files in `benchmark/briefs/<pool>/items/`. A task
(`benchmark/tasks/`) uses one frozen release of a pool and says which brief
fields systems receive (`inputs.supplied`).

```bash
./mib validate          # check every YAML file against the schemas and each other
./mib release songs     # freeze the pool's current briefs as the next release (v1, v2, …)
./mib sync              # load benchmark/ into the database
```

A released brief can't change any more. To fix one, add a new brief and release
again.

### 2. Plan an experiment

An experiment (`benchmark/experiments/`) lists the systems and how many takes
each gets per brief.

```bash
./mib plan 2026-12-f1-text-to-song
```

This writes `generation/<experiment>/` (not in git): `manifest.yaml`, with one
row per take and its exact file name, `prompts.md`, with what to paste for
systems run by hand, and one folder per system.

### 3. Generate

How a system is generated is declared in its YAML (`generate:`):

| Systems | How | Audio |
| --- | --- | --- |
| `ace-music/v1`, `ace-music/v1.1-preview` | ACE Music's MCP server (sign in once) | downloaded by mib |
| `suno/v6`, `suno/v6-mini`, `suno/v6-wild` | Suno's official MCP server (sign in once) | saved locally through Suno Toolkit in Chrome |
| `ace-step/1.5-turbo-lm0.6b`, `yue/yue2-q8_0` | Remiqora's local API (the app must be open) | downloaded by mib |
| `treblo/melodia-v3` | Treblo web app (sign in once in Chrome) | downloaded by mib |
| everything else | by hand, following `prompts.md` | saved by hand |

```bash
./mib systems login suno/v6               # once per service; opens the browser
./mib brief generate songs-0001 --model suno/v6 --dry-run   # show the exact request, spend nothing
./mib brief generate songs-0001 --model suno/v6             # one brief
./mib brief generate --all --model ace-step/1.5-turbo-lm0.6b                  # every experiment it is in
./mib brief generate --all --model ace-step/1.5-turbo-lm0.6b --experiment 2026-12-f1-text-to-song --limit 3
```

- `--all` takes every brief that still needs a take from that system, in every
  draft or active experiment it takes part in (first listing what each one still
  needs), or only in `--experiment`; `--limit` caps how many in all. Takes that are done, failed or already generated are never made
  again. `--take <n>` replaces one take on purpose.
- A system only gets the fields the task supplies; mib refuses one that asks for
  more.
- Every call keeps every song it returns, and nothing is picked. One command
  fills every open take of a brief: Suno, ACE Music and ACE-Step return two
  songs per call, so one call fills t1 and t2; YuE2 makes one, so it is called
  once per missing take. A call that fails stops that brief.
- Next to each take, mib writes `<brief>-t<n>.json`: the exact request, every
  answer, seeds, timings and file hashes. Sign-in tokens live in
  `~/.config/mib/oauth/`, never in the repository or the records.
- A run that stops can be started again. A Remiqora take that was already
  submitted picks up its job instead of submitting it twice.

**Suno in Chrome.** Keep Suno open in your signed-in Chrome profile with Suno
Toolkit active. MIB saves playback audio locally. Rerun the same command to finish queued takes after
an interruption. [Suno setup and recovery](benchmark/GENERATING.md#suno-mcp-generation-and-playback-audio)

**Saving by hand.** Use the filenames in `manifest.yaml` for local audio
files and keep their extensions. For systems with no `generate:` block,
generate from `prompts.md`, then mark the take `done` in the manifest.
Record a failed generation as `failed` with a note.

### 4. Import

```bash
./mib import 2026-12-f1-text-to-song
```

Import hashes each file, matches loudness (−16 LUFS, peaks below −1 dBFS), makes
the web copy and waveform, and stores the take with its generation record.
Running it again only picks up new or changed files and lists the takes still
waiting for audio. Add `--import` to `brief generate` to import right after generating.
Progress per brief is at http://localhost:5173/admin/briefs (editors only).

### 5. Open voting and rank

Once at least two systems have takes, set `status: active` in the experiment
file and load it:

```bash
./mib sync
```

The experiment's battles go live on the site at `/battle`, which deals a battle
from a random active experiment. "New battle" skips the current pair; skips are
recorded in the admin log and never count. The API updates
the leaderboards as votes come in; `./mib ratings <experiment>` recomputes them
by hand.

### 6. Admin: battle log

Editors can open `/admin` on the site: every battle dealt, newest first, with
the systems named, the listener, the vote and listening times, and whether it
is voted, open (waiting for its listener) or abandoned (unanswered for over an
hour). Expanding a battle plays both takes and shows what voters saw (the
brief's own prompt and lyrics) next to what each service reports it actually
used: Suno rewrites the style, and some systems write or change lyrics.
Battles never show those. Admin rights are granted only from the CLI:

```bash
./mib admin <username>            # grant; --revoke to take it back
./mib admin                       # list admins
```

The full generation rules (fair conditions, output policies, what each record
contains) are in [benchmark/GENERATING.md](benchmark/GENERATING.md).

## AI judges

A model can judge battles as an AI judge. Its votes make a separate board, never pooled with people's.

1. An editor opens **Admin → Users**, creates an AI judge named after the model (`gpt-6.2-sol`) and copies its API key (shown once).
2. Put the key in `agents.env` at the repository root (git-ignored; start from [`agents.env.example`](agents.env.example)). One file holds every judge, one line each, so several agents can run side by side:
   ```
   MIB_API_URL=http://localhost:5173
   gpt-6.2-sol=mib_…
   claude-opus-5.5=mib_…
   ```
   The skill also finds the file at `~/.config/mib/agents.env`, or wherever `MIB_AGENTS_FILE` points.
3. Install the skill: link `agents/skills/battle` into `~/.codex/skills/battle` (Codex) or `.claude/skills/battle` (Claude Code).
4. Ask the agent: `@battle 10x` (or `@battle 10x as gpt-6.2-sol`). It loads its own key with `--as <its username>`, tells you which key, file and server it loaded and that the server confirmed the account, then judges. For each battle it listens to both songs with its own audio input and votes with a short reason. A model that cannot hear audio stops instead of guessing.

**As an MCP connector** (ChatGPT, or any chat app that takes remote MCP servers), with OAuth:
- **Connect:** add the custom MCP server `https://musicintelligence.xyz/api/mcp` with authentication **OAuth**. In ChatGPT: Settings → Plugins → + → *Add custom MCP server*; if that option is missing, turn on Developer mode first (on some accounts under Settings → Security and login). The app registers itself and opens the site's consent page.
- **Choose the account:** sign in there and pick the account the app votes as. Everyone can pick themselves; editors can also pick an AI judge (pick the one named after the model the app runs). A person's MCP votes count as theirs, marked `via = 'mcp'` on the battle. AI judges' votes go on the AI-judges board.
- **Use it:** ask "Judge 10 MIB battles". Connections are listed in Settings → *Connected apps*, where you can disconnect them.
- **Tools:** `whoami`, `next_battle`, `listen`, `vote`, `skip`, `put_back`. The server's instructions carry the judging rules.
- **Audio:** `listen` gives a link to the original file, unchanged; with `inline_audio: true` it also attaches the file as MCP audio content (several MB). ChatGPT passes neither to its model as sound, so it cannot judge by ear; the model is told to stop instead of guessing.
- **Tokens:** access tokens last 30 days and refresh tokens a year, rotated on use. They open only the MCP endpoint, never the rest of the API or editor pages.
- **Without OAuth:** `./mib judge-mcp gpt-6.2-sol` copies `https://<site>/api/mcp/<key>`, with an AI judge's key in the URL. Clients that send headers may use `/api/mcp` with `Authorization: Bearer <key>`. The API never logs the path; revoke the key in Admin → Users if it leaks.

**In a web chat** (ChatGPT and the like, no skill installed): `./mib judge-prompt gpt-6.2-sol -n 10` copies a prompt to the clipboard to paste into the chat. It carries the same rules, the server and the judge's key, plus the curl commands to deal a battle, download both songs, vote and report. Options:
- `--experiment <id>` and `--open-only` limit which battles are dealt;
- `--print` writes the prompt to the terminal instead of copying it.

The key is checked against the server first. The server is the public site, since a web chat cannot reach localhost; `--url` picks another. If the `agents.env` key is for your local server, set `MIB_API_KEY` to one made on the site. The prompt contains the key, so paste it only into a chat you trust, and revoke the key in Admin → Users if it leaks. The chat's code tool needs internet access, and the model must take the files as audio input: one that can only analyse them with code stops instead of voting.

## Server

The web app, API and the real database run on a server (Ubuntu, behind
Caddy) from the latest `main`; generation keeps running on your own machine.
Everything lives in one folder on the server, `/corn/music-intelligence-benchmark`:
`repo/` (a checkout of main), `mib.env` (settings and the database password),
`data/media` (audio), `bin/` and the systemd user services `mib-api` (port
8787; it also rates votes) and `mib-web` (port 3787).

- **First time**, on the server: clone the repository into `repo/`, then
  `sudo bash repo/deploy/server-setup.sh` (PostgreSQL 18, the database, `mib.env`)
  and `bash repo/deploy/deploy.sh`.
- **Deploy** the latest main: `./mib deploy`.
- **Publish generated songs**: `./mib remote import <experiment>` (or `--all` for
  every experiment) imports into the server's database through an SSH tunnel, then
  uploads the new audio. Any command
  works the same way (`./mib remote ratings`, `./mib remote admin tree`).
- **Sign in on a new domain**: passkeys belong to one domain, so
  `./mib remote login-link <username>` prints a one-time link (30 minutes) that
  signs in and opens Settings to add a passkey.
- **Try front-end changes on real data**: `./mib web` runs this checkout's web app
  at http://localhost:5174 against the server's API, next to `./mib server` if it
  is running. Passkeys don't work on localhost, so `./mib web --login <username>`
  first prints a one-time sign-in link for it. Votes cast there are real.

`./mib remote` and `./mib deploy` read the server address from `remote.env`
(see [`remote.env.example`](remote.env.example)). Caddy maps the domain to the two ports:

```
musicintelligence.xyz {
	handle /api/* {
		reverse_proxy 127.0.0.1:8787
	}
	handle {
		reverse_proxy 127.0.0.1:3787
	}
}
```

## Common tasks

- **Edit the benchmark:** change YAML in `benchmark/`, then run `make validate` and `make sync`. Editors that support `yaml-language-server` give autocompletion from the schemas.
- **Change the database:** add `db/migrations/NNNN_name.sql`, then run `make migrate`.
- **Edit the specification:** see [spec/README.md](spec/README.md). Every spec change gets a changelog entry and a version step.

## Configuration

| Variable | Used by | Default |
| --- | --- | --- |
| `DATABASE_URL` | api, mib | `postgres://mib@localhost:54329/mib?sslmode=disable` |
| `MEDIA_DIR` | api, mib | `.data/media` |
| `GENERATION_DIR` | api | `generation` (mib's local manifests: the admin brief page shows takes made but not imported yet) |
| `LISTEN` | api | `127.0.0.1:8787` |
| `RP_ID`, `ORIGINS` | api (passkeys) | `localhost`, `http://localhost:5173` |
| `COOKIE_SECURE` | api | `false`; set to `true` behind HTTPS |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GOOGLE_…`, `SPOTIFY_…` | api (sign in with GitHub, Google, Spotify) | unset: no button |
| `API_URL` | web | `http://127.0.0.1:8787` |
| `PUBLIC_SPEC_URL` | web | GitHub Pages URL |
| `REMIQORA_URL` | mib (Remiqora systems) | found automatically among local ports |
| `MIB_OAUTH_PORT` | mib (MCP sign-in callback) | `33418` |
| `XDG_CONFIG_HOME` | mib (where sign-in tokens are kept) | `~/.config` |

In production, set `RP_ID` to the site's domain and `ORIGINS` to its HTTPS origin. Passkeys are bound to that domain.

**Sign in with GitHub, Google and Spotify.** Register one OAuth app at each and put
its id and secret in `mib.env`. The callback is `<ORIGINS[0]>/api/auth/social/<provider>/callback`,
for example `https://musicintelligence.xyz/api/auth/social/github/callback`:

- **GitHub**: Settings → Developer settings → OAuth Apps. No scopes are asked for.
- **Google**: Google Cloud console → APIs & Services → Credentials → OAuth client ID
  (Web application). Scopes `openid profile` only; the consent screen needs no review for them.
- **Spotify**: developer.spotify.com → Dashboard → Create app (Web API). New apps are in
  development mode: only the Spotify accounts added under User Management can sign in
  until Spotify grants extended quota. Spotify refuses `localhost` callbacks; use `http://127.0.0.1:…`.

Only the provider's account id (to sign in) and the account's name (shown in the
judge's Settings) are kept; no email is asked for.

## Community

Questions, ideas and news: join the [MIB Discord](https://discord.gg/XmbGCnyQmA).

## Licence

- **Code** (the web app, API, CLI, schemas and everything else that runs): [MIT](LICENSE).
- **Specification, benchmark declarations and data** (the spec text, `benchmark/` YAML, vote data, leaderboards and ratings): [CC BY 4.0](LICENSE-DATA.md).
- Generated audio follows each system's own output licence, and vendor logos belong to their owners. See [LICENSE-DATA.md](LICENSE-DATA.md).
