---
title: Evaluation method
description: Which kind of evidence each claim needs, what every experiment must record, and how votes become published rankings.
part: method
order: 10
---

Every family in the suite follows the same method. It has three parts: **choose the evidence** that fits the claim, **record the experiment** so it can be traced and repeated, and **apply the statistics** that decide when a difference is real enough to publish.

## Choosing the evidence

A preference judgement, an objectively correct answer and the time needed to produce an output are **different kinds of evidence**. Each claim MIB makes must use the evidence that fits it.

### Capability dimensions

| Dimension | Question | Evidence |
| --- | --- | --- |
| **Perceptual quality** | Is the output musically or practically desirable? | Blind human comparisons; validated automated judges |
| **Task correctness** | Does it recover the known answer or meet the specified target? | Reference metrics, verified annotations |
| **Creative control** | Does it follow instructions and respond predictably to changes? | Constraint tests, counterfactual prompts, parameter sweeps |
| **Preservation** | Does an edit, effect or separation keep what should stay? | Reference signals, musical features, human verification |
| **Diversity** | Does it produce useful variation across repeated inputs? | Within-prompt diversity, conditional on quality and adherence |
| **Originality** | Are the ideas interesting, surprising and not copied? | Blind originality comparisons, similarity screening, expert review |
| **Robustness** | Does performance hold across paraphrases and perturbations? | Paired stress tests, failure rates, score dispersion |
| **Efficiency & reliability** | What does a successful output cost? | Latency, cost, memory, energy, success rate |
| **Collaboration** | Does the system improve a human creative workflow? | Controlled workflow studies, project audits, time, satisfaction |

Not every dimension applies to every task. For transcription, note accuracy matters far more than aesthetics. For generative composition, where many outputs are valid, human judgement is essential.

> [!PRINCIPLE] Publish dimensions separately
> Individual metrics are published as they are. MIB never builds an arbitrary aggregate across families, and never mixes objective compliance with taste.

### Choosing an evaluation method

| If the claim is about… | Use |
| --- | --- |
| A known right answer (notes, chords, stems, lyrics) | Reference metrics on held-out annotated data |
| Whether explicit constraints were met (tempo, key, instruments) | Deterministic analysis, validated detectors, human verification of edge cases |
| What people prefer | Blind pairwise listening with randomised order and matched loudness |
| Fidelity to a reference at intermediate quality | MUSHRA-style tests with trained listeners |
| Long-form musical structure | Full-composition listening sessions, not excerpts |
| Cost or speed | Measured runs under declared hardware or observed API timings |
| Usefulness to creators | Controlled workflow studies |

### Safeguards

- Version the task set and evaluators; reserve held-out prompts.
- Validate automated judges against human or reference data on the same task before use, and report their uncertainty (see [evaluators](/spec/integrity#ai-judges)).
- Never use a model as the sole judge of its own outputs.
- Keep "unusual" separate from "wrong": an output fails only when it violates a stated constraint.

## Experiment protocol

Every published result must be traceable to a **versioned task, system configuration, input, output and evaluation procedure**. The infrastructure is common to all families; the scoring is not.

### The experiment record

| Field | Contents |
| --- | --- |
| **Task & dataset** | Task version, input, reference (if any), expected output and acceptance rules |
| **System configuration** | Exact version, settings, inference budget, provider, hardware, seed where supported, test date |
| **Evaluation** | Reference metrics, human protocol or automated-judge configuration, with versions |
| **Evidence** | Input and output hashes, per-item measurements, failures, retries, evaluator uncertainty |
| **Publication rights** | What may be published: audio, lyrics, annotations, or metrics only |

### Fairness rules

- Same task and same input for every system in a track.
- Model-specific adapters are allowed but documented and versioned.
- Fixed budget policy: the number of attempts and any selection rule are declared before generation.
- **No cherry-picking.** Outputs are sampled according to the declared policy, never chosen by hand. Demo songs a developer selected, with undisclosed candidates and settings, are never ranked; they can only be cited as developer-reported claims.
- Every system receives exactly the brief fields the task supplies, and voters see the same request. Where a task works on existing audio (a song to separate, a track to edit), the brief names that audio and its SHA-256, the hash is checked before every run, and voters hear the same audio.
- Systems that need extra inputs (a score, a reference track) compete in a separate track, rather than gaining a silent advantage in a text-only test.
- **Song length.** A system that decides its own length and ending is never told one. A system that cannot (it needs a duration, like Stable Audio 3) is told the task's single requested length, the same for every such system, and the leaderboard marks it *fixed length*. Choosing a fitting length and ending is part of what listeners judge, so the mark stays visible.

### Release policy

1. **Split the data.** Publish a development set; keep the test set private and frozen.
2. **Rotate.** Retire test items on a schedule, then publish them with hashes.
3. **Version everything.** Old results stay attached to the benchmark version they were measured on; they are never silently rewritten.
4. **Label provenance.** Distinguish *verified* results (run by MIB), *submitted* results (run by others with MIB tooling) and *developer-reported* claims. Automatic scores and human preference are reported separately, and a best-of-N result picked by an automatic scorer is not compared with single outputs without saying so.
5. **Preserve failures.** Every failed attempt and retry is kept in the record.

> [!NOTE] Reproducibility of proprietary systems
> Closed commercial systems can usually be reproduced only at the API or protocol level, not bit-for-bit. Results state which level applies.

### Pre-registration

Before a study starts, MIB publishes its task definitions, sampling plan, metrics, primary comparisons and exclusion rules. Deviations are logged and published with the results. See [statistical design](/spec/evaluation#statistics) and [integrity & robustness](/spec/integrity).

## Statistics

Studies are designed around the **smallest practically meaningful difference**, not a fixed vote target. Pilots estimate listener variance, prompt variance, tie rates and effect sizes; power is simulated under the planned comparison schedule, and the assumptions are published.

### From votes to ratings

| Component | Rule |
| --- | --- |
| **Sampling** | Stratify by task, prompt genre and listener cohort. Randomise A/B positions. Sample outputs under the declared policy. |
| **Coverage** | Keep the comparison graph connected with shared anchor configurations. Allocate new battles to under-covered pairs and strata, and to outputs with few votes so new ones are heard soon after they arrive, never based on predicted winners. When battles mix tasks, each task's share follows how many of its outputs the judge has not heard yet, not an equal split. |
| **Model** | Fit a tie-aware Bradley–Terry model or a suitable hierarchical paired model, **separately for each task**. |
| **Dependence** | Account for repeated listeners, prompts and outputs (clustered bootstrap or mixed effects). |
| **Uncertainty** | Publish 95% intervals plus counts of listeners, prompts, outputs, valid votes and failures. Statistically tied ranks are shown as tied. |
| **Multiple comparisons** | Predefine primary outcomes; label exploratory slices clearly. |

### Vote semantics

These rules hold in every arena task:

- **Tie**, **both bad** and **cannot judge** are distinct responses. *Both bad* is an absolute-quality signal, not a vote for either side. *Cannot judge* is an abstention.
- **Unlistenable** marks one side as broken: noise, damaged audio, or singing that cannot be made out. The other side wins without the usual minimum listening time, but only after the marked side was played for a few seconds. Marking both sides counts as *both bad*. Each mark is kept with the vote, so editors can find broken outputs.
- **How to judge.** Each battle protocol declares a short guide in plain words (what the sides are, what good sounds like, each reason in a sentence), shown below the battle. It explains the question, never which side to prefer.
- **Playing in step.** When both sides and the supplied input are the same length (separation), they play together and the listener switches which one is heard, from the same moment. Only the track being heard counts towards the minimum listening time.
- **One vote is one observation.** A battle tagged with three genres may appear in three genre views, but counts once in the overall ranking.
- **Optional reason tags explain preferences** ("what made the difference", from the protocol's list); they never add weight to a vote. A tag outside the list is refused, with the allowed ones named.
- **Comments** are optional for people: a few words on why they chose as they did. Only editors read them; they never change a vote's weight. An AI judge's written reasoning is public instead (see below).
- **What was played.** With each vote the web player keeps what the listener actually played of each track: the stretches heard, and every stretch in the order it was played, so seeks, replays and switches between the sides show. Only editors see it, on the battle's editor page; it never changes a vote's weight, and it lets editors see how battles are listened to.
- **Every battle has its own page**, open to everyone, with the request, both songs and the verdict. Once the battle is voted on, the page also names the systems that made the songs, as its judge saw them after voting. While a battle is still open, its page shows nothing of it.
- **Ratings from different tasks are different scales.** A vocal rating and an instrumental rating are not comparable numbers.
- **XP, reputation and professional status never change vote weight.**

### AI judges

Models can judge battles too. Each AI judge is a service account named after the model it stands for (for example `@gpt-6.2-sol`), created by editors and signed in with an API key. Through an agent (with the battle skill, or as an MCP connector in a chat app), it is dealt the same blind battles, listens to both songs with its own audio understanding, and votes with a required written reason. Like people, it tags what made the difference from the protocol's reasons (with what each tag means), whenever a difference stands out. It hears the same files people hear, unchanged; a model that cannot take them as audio input stops instead of guessing. A person can also connect a chat app to their own account and let its model listen and vote for them; those votes are theirs, marked as cast through an app. The listening-time rules, measured by the web player, do not apply to it. An AI judge's votes are public: its profile lists its latest battles with both systems, what made the difference and its reasoning, and each battle's page shows its reasoning in full.

AI judges' votes are **never pooled with people's**. They form a separate AI-judges ranking, computed the same way, published beside the human leaderboard and never inside it, as with every other automatic score ([fairness rules](#fairness-rules)). Comparing the two rankings shows where models hear music as people do and where they do not.

### Guests

Anyone can try battles without an account. The first battle makes a **guest** account in that browser (named like `@guest-3f9a1c07e2`), kept by a cookie for up to a year. Guests are dealt the same blind battles under the same listening rules, and see their history and the systems they prefer, but **their votes never enter any leaderboard** or public vote count: one browser is not one judge, and nothing stops a script from starting many guests. Every page tells a guest so.

Judges sign in with a passkey, or with a GitHub, Google or Spotify account; MIB keeps only that account's id and name, never an email. A guest who registers keeps the same account, with a username and a passkey (or a linked account) added: its history stays, and its votes count from then on, as anyone's would. A guest can also remove its account, with every battle it took part in. Guests who never voted are removed after a week.

### Your own rankings

Every judge, guest or registered, sees which systems they have preferred so far: per benchmark, the share of each system's battles they gave it (a tie counts half; *both are bad* counts as a loss for both). It is shown after each vote, on the judge's *Battles* page and on their public profile. It describes one person's taste, has no uncertainty attached and is not a rating; it only adds up votes that are already finished, and never says which battle had which system.

### XP

Judging earns **XP**, a record of how much a judge has contributed. It rewards taking part and listening, never the choice itself:

- **10 XP** for every valid vote, by anyone (people, guests and AI judges).
- **Up to 10 XP more** for listening in the web player. Each song counts up to the first 60 seconds (or its whole length, if shorter) of distinct listening: replays and skipping ahead add nothing. The song heard less sets the bonus. Votes cast without the player (AI judges, chat apps) have no measured listening and earn the base only.
- Skipped and put-back battles earn nothing, and nothing rewards agreeing with other judges or with the eventual leaderboard.
- **Achievements**, earned once each: battle milestones (25 XP for the first battle and for 10, 100 XP for 100, 250 XP for 1,000) and 25 XP for answering each question of the judge profile. No answer earns more than another, and no demographic question is ever rewarded.

**XP never changes a vote's weight.** Levels (*Newcomer* at 0 XP up to *Legendary judge* at 30,000) describe contribution, not expertise. XP is kept as an append-only ledger with a rule version on every entry, so rules can change and rewards can be audited or reversed. The *Judges* page ranks people by XP earned this week, this month or in total; AI judges are ranked apart, and guests are not listed.

### Judge profiles

After signing up, a judge is asked five optional questions: how they relate to music (enthusiast, musician, producer, DJ, audio engineer…), whether they make music, which genres they enjoy, how familiar AI-generated music is to them, and which languages they understand. Answers are fixed choices with stable identifiers from a versioned questionnaire (`judge-v2`; languages by their ISO 639 codes), never free text, and can be changed later. Every saved set of answers is kept, so a vote can be matched with the profile its judge had when voting.

Answers are **private by default**: each judge chooses whether to show them on their public profile. Either way, research uses them only in aggregate. They let later analyses ask not just which system wins, but who prefers it: musicians or casual listeners, people new to AI music or regular users. Languages will let battles about lyrics go to judges who understand them. Such cohort views are published only under the same coverage and precision gates as any slice.

Judges choose how their favourite models appear on their public profile: fully visible, only aggregated (totals for open-weights and closed systems, no model named), or hidden.

### Publication gates

A ranking is published only when:

1. its comparison graph is connected;
2. it meets the predeclared minimum coverage across prompts and listeners;
3. it reaches the predeclared precision.

Underpowered language, genre, cohort and fusion slices are **suppressed**, not shown with wide caveats.

### Balanced rankings

Overall rankings use **fixed genre and task strata or normalised weights**, never raw vote volume. Otherwise the most popular genre on the platform would decide the overall leaderboard.

> [!WARNING]
> Confidence intervals quantify uncertainty under the chosen model. They do not fix systematic selection bias in who votes or what is sampled.

### External verification

Datasets, analysis scripts, metric implementations and result manifests are versioned so that third parties can rerun the analysis. Selected experiments are rerun independently.
