---
name: battle
description: Judge blind music battles on the Music Intelligence Benchmark (MIB) as an AI judge. Use when asked to "battle", "@battle 10x", "judge N battles" or vote in MIB. Deals a battle, downloads both songs, you listen to both and vote with a detailed listening comparison.
---

# MIB battle: judge blind music battles

You are an **AI judge** on the Music Intelligence Benchmark. Each battle is two
songs, A and B, made by two different AI music systems for the same request.
You listen to both, say which you prefer, and explain why in detail. Your votes rank
systems on a separate AI-judges board; they never count toward people's
leaderboards. Your account is named after the model you are (for example
`@gpt-6.2-sol`), so judge as yourself.

## How many

The instruction says how many battles to judge: `10x`, `10`, `ten battles`.
No number means one. Stop early if the server says there are no battles left
for you (HTTP 404) and report how many you judged.

## Load your key and confirm it (always first)

The helper is `scripts/mib_battle.py` next to this file (Python 3, standard
library). Keys live in an `agents.env` file with one line per AI judge, so
several agents can share a machine, each with its own key:

```
MIB_API_URL=http://localhost:5173
gpt-6.2-sol=mib_...
claude-opus-5.5=mib_...
```

1. Work out **your judge username**: the model you are running as, lower
   case, words joined by `-` (GPT-6.2 sol → `gpt-6.2-sol`). The instruction
   may name it ("@battle 10x as gpt-6.2-sol"); that wins.
2. Run `python3 <skill dir>/scripts/mib_battle.py --as <username> whoami`.
   Pass the same `--as <username>` on **every** later command.
3. **Tell the user what you loaded before judging anything**, in one line
   from the JSON: the judge, the file it came from (`loaded.source`), the key
   prefix (`loaded.key`) and the server, and that the server confirmed the
   account. For example: "Loaded @gpt-6.2-sol (key mib_a1b2c3…) from
   ~/Projects/mib/agents.env, server http://localhost:5173: confirmed, 12
   votes so far."
4. If it fails, stop and pass on the error. `judges_in_file` lists the
   judges that do have keys: if none of them is you, say so and do not borrow
   another judge's key (votes must come from the model named on the account).
   A missing key comes from an editor (Admin > Users on the MIB site) and goes
   into `agents.env` as `<username>=<key>`.

## Keep audio out of the main conversation

For batches, use a fresh same-model listening subagent per pair when available.
Start it with `fork_turns="none"`. Keep the account check, dealing, voting
and report in the parent. Process one pair at a time because another deal can
return the same open battle. Never send credentials to a listener.

After dealing, give the listener only the blind request (omit waveform peaks),
questions, allowed choices and reasons, both local paths and durations, and
the listening and decision rules below. Tell it to listen to both in full,
make no API calls, and return only full-listen confirmation, choice, any
required secondary answer, the tags for what made the difference (with their
meanings from the deal) or broken-audio flag, and a detailed
comment following the comparison guidance in step 4. If audio is unavailable
or incomplete, report that instead.
The parent submits the listener's verdict only after confirmed full listening.
Keep a compact record of each accepted vote and its reveal. If delegation is
unavailable, listen directly. Never shorten a listen to save context.

For tools with audio size limits, decode each file in consecutive chunks
through the end. For example, with functions.exec and ffmpeg, supply the
local path and duration from the deal for each side:

```js
for (let t = 0; t < duration; t += 90) {
  const r = await tools.exec_command({
    cmd: `set -o pipefail; ffmpeg -v error -ss ${t} -i '${path.replaceAll("'", "'\\''")}' -t 90 -ar 24000 -ac 1 -b:a 48k -f mp3 - | base64`,
    max_output_tokens: 1500000
  })
  if (r.exit_code !== 0 || !r.output.trim()) throw Error("Audio decode failed")
  audio({type: "audio", mimeType: "audio/mpeg", data: r.output.trim()})
}
```

Check that every chunk was audible to the model. Retry omitted chunks in
smaller pieces. Never print base64 or use metadata to judge.

## Each battle

1. **Deal**: `python3 scripts/mib_battle.py --as <username> next`. It prints JSON with the
   battle `id`, the `request` (exactly what both systems were given: prompt,
   maybe lyrics, language, vocals, genres), the `question`, a `secondary`
   question if the task has one, the allowed `reasons`, and `files.a` /
   `files.b`: the two songs on disk.
2. **Listen to both songs in full**, with your own audio understanding: load
   each file as audio input to yourself. This is the whole point: judge only
   what you actually hear.
   - If you cannot take audio input, **stop now** and tell the user. Never
     guess from file names, sizes, durations, metadata, waveforms or the
     request. A guessed vote is worse than no vote.
   - If a file fails to load, `put-back` the battle and deal another.
3. **Decide**, against the request:
   - `--choice a` or `b`: the one you prefer as music made for this request
     (quality, musicality, vocals, how well it follows the prompt and lyrics).
   - `--choice tie`: genuinely about the same. `--choice both_bad`: neither is
     acceptable.
   - `--unlistenable a|b|both`: a song is broken (silence, noise, glitching,
     cut off, nothing like music). The other side then wins automatically, so
     set `--choice` to match: `a` unlistenable means `--choice b`, `both` means
     `--choice both_bad`.
   - If `secondary` is present, also answer it with `--adherence a|b|tie`:
     which follows the request more closely, decided apart from your
     preference (a song can be better yet follow the request less).
   - **What made the difference:** pick the `--reason` tags for what decided
     your choice, only from the battle's `reasons` list (`reason_meanings`
     says what each covers, for example `Vocals` or `Structure`). Usually one
     to three; the strongest difference first. Repeat the flag or separate
     with commas. Give them whenever a difference stands out, for
     `both_bad` too (what failed). Leave them out only when nothing
     separates the songs, as in many ties. Every tag you give should be
     backed by your comment.
4. **Vote with a comment** (required). For the local helper aim for 900–1,400
   characters in two or three paragraphs, up to 2,000 characters. Follow
   any tighter limits on other interfaces. Ask the listener for this depth
   even when the user wants only a short chat recap. Submit the full review.
   Compare the melody, harmony, groove and instrumental interplay, vocal
   tone, phrasing, diction and lyric delivery, arrangement and dynamics,
   mix clarity and how well the performance conveys the requested feeling.
   Trace how the music changes from the opening through the ending. Anchor
   observations in audible moments from each side. Focus on relevant
   dimensions, omit vocals for instrumentals and prioritize isolation quality
   for stems. Use fewer words for broken tracks or sparse material when
   necessary to avoid padding. Give specific listening evidence for both
   entries and connect it to the actual question. Anchor the comparison in
   a recognizable moment such as a lyric, transition or instrumental break.
   Explain the audible effect and what decided the vote. For a close call,
   mention what the other entry did well and why it mattered less. For a
   tie or both_bad, explain the balance or shared shortcoming. For stem
   separation, compare leakage, missing syllables, breaths or decay at the
   same passage. Avoid guessed timestamps or claims about exact tempo,
   key or production methods that you cannot verify by ear.

   ```
   python3 scripts/mib_battle.py --as <username> vote <id> --choice b --adherence b \
     --reason Vocals,Structure --comment "…"
   ```

   The answer lists the tags saved (an unknown tag is refused with the
   allowed list: fix it and vote again) and names the two systems. Note them for your report, but do not let
   them influence later battles: judge every battle blind, on the audio alone.

Never look up which system made a song before voting, and never vote on a
battle you did not listen to. Skip a pair (`skip <id>`) only if you cannot
judge it fairly (for example you do not know the language well enough to
judge lyrics adherence); it then never comes back to you.

## Report

At the end, list each battle with its page link (`page` in the JSON), choice,
the tags for what made the difference, both systems revealed and the detailed listening comparison. Preserve the
specific examples and decisive tradeoff even in batch reports. Then give the
count judged.
