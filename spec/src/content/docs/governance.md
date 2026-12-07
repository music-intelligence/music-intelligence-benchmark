---
title: Openness & independence
description: How MIB treats open-weight models, what is published, how independence is protected and how the community contributes.
part: delivery
order: 43
---

**Music Intelligence Benchmark** is a working title for independent research infrastructure. It is not a music generation service. Name and domain availability have not yet been verified.

## Open weights

MIB welcomes open-weight models. A result for an open model can be checked by anyone with the same checkpoint, settings and hardware, while a hosted product can change silently between two test dates. Open models can also run offline in a studio and be studied for questions about training data and memorisation.

In practice this means:

- MIB runs open-weight models itself and publishes the checkpoint hash, settings, seeds and hardware, so anyone can rerun an entry.
- A new open-weight release can enter the queue as soon as its weights are downloadable.
- Open-weight systems are marked wherever a system is named (a download icon beside its name, after its variant such as BF16 or Q8_0). Leaderboards can be filtered to them, judges can ask for battles between open-weight systems only, and the [gap between open and proprietary frontiers](/spec/leaderboards#historical-progress) is tracked over time.
- Each row shows the weight licence. "Open weights" with a non-commercial licence is labelled as such.

The registry records the level of openness:

| Level | What is available |
| --- | --- |
| **Fully open** | Weights, inference and training code, training-data documentation and a permissive licence |
| **Open weights** | Downloadable weights and inference code; licence may restrict use |
| **Announced** | Weights promised but not yet downloadable; listed, not ranked |
| **Hosted** | Access only through an API, MCP server or product |

Openness never changes how a system is scored. Proprietary and open systems are tested on the same tasks under the same rules.

## What is open in MIB itself

- Benchmark definitions and task contracts
- Reference implementations of adapters, metrics and statistics
- Result schemas and versioned result manifests
- Development sets, retired test sets and permitted evaluation data
- Permitted audio and anonymised, consented human judgements

## Independence

- Funding and provider involvement are disclosed.
- Inclusion criteria are documented, and apply equally to all.
- Corrections are traceable, with a public [changelog](/spec/changelog).
- **Nobody can buy a higher rank.** Providers may report factual errors; they may not remove unfavourable results.

## Working with providers

Providers (commercial companies, labs and open-weight projects) can work with MIB in defined ways. Each is disclosed beside the results it touches.

| Provider may | Provider may not |
| --- | --- |
| Give access, API credits or compute, and fund generation for a [mission](/spec/lab#missions) about its system | Choose the briefs, the systems it is compared with or the judges |
| Submit a system or a new version for evaluation | Keep a system out of a benchmark it qualifies for |
| Ask for an evaluation before a release, under embargo | Delay publication past the release, or change the result |
| Report factual errors and ask for corrections | Withdraw or hide an unfavourable result |
| Receive aggregated, anonymised feedback on its own system | Receive individual votes, judge identities or other providers' unpublished data |

> [!PRINCIPLE] Fund the process, never the outcome
> Money and access can make an evaluation happen sooner or at larger scale. They never decide what it finds, whether it is published or how it is presented. A pre-release evaluation is published, unchanged, when the system is released.

## Open data

Votes are the community's contribution, and they are published back to everyone, so anyone can check a ranking or build on it.

**Aggregates, now.** The [Data page](https://musicintelligence.xyz/data) shows counted votes in aggregate (per experiment, per system, and per brief language and prompt style), with JSON and CSV downloads. People's and AI judges' votes are kept apart, guests' are left out, and a slice appears only with at least 20 votes from 3 or more people. Nothing there links a single song to its system, so open battles stay blind.

**Vote releases.** Individual votes are released per experiment:

- **What a release contains:** every counted vote, with its brief, the two systems and their outputs, the choice, the secondary answers and how long each song was listened to.
- **Who voted:** a random judge number that changes with every release, so votes can be grouped by judge within one release but not followed across releases or linked to an account. Usernames, profile answers and guest votes are never included.
- **Cohorts:** results by listener cohort (musicians, regular users of AI music…) are published only in aggregate, under the same [publication gates](/spec/evaluation#publication-gates) as any slice.
- **Licence:** [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Each release is versioned with the leaderboard it supports.

Judges agree to this together with the [community rules](/spec/community#community-rules) (version 2 onwards). Votes already in a release stay in it; a removed account's votes leave the releases that follow.

## Licences

| What | Licence |
| --- | --- |
| **This specification** (text and figures) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| **Benchmark declarations**: families, tasks, protocols, briefs and their lyrics, system and model descriptions | CC BY 4.0 |
| **Data and results**: vote data releases, leaderboards, ratings | CC BY 4.0 |
| **Code**: the web app, API, command line and schemas | [MIT](https://github.com/music-intelligence/music-intelligence-benchmark/blob/main/LICENSE) |
| **Generated audio** | The output licence of the system that made it; MIB does not relicense it |
| **Vendor and model logos** | Their owners; shown only to identify them |

Attribute the CC BY material as *Music Intelligence Benchmark (musicintelligence.xyz), CC BY 4.0*, with a link where possible.

## Community contributions

Contributors can propose tasks, prompts and genre challenges, contribute reference material and annotations, review flagged outputs and run listening sessions. Contributions improve coverage and datasets; they never change how votes are weighted.

The community meets on [Discord](https://discord.gg/XmbGCnyQmA): ask questions, propose briefs and tasks, report problems and follow what changes.

## Core proposition

> [!NOTE] Summary
> An independent, community-powered benchmark suite for musical AI. It compares open-weight and proprietary systems through task-specific evaluation, calibrated automated metrics and human listening, and measures how effectively AI helps people create, understand and shape music.
