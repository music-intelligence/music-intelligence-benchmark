---
title: Catalog profiles
description: What a catalog entry's page shows, where each fact comes from, and how capabilities, specs and community signals are kept apart from results.
part: delivery
order: 40.5
---

The [vision](/spec/vision) names the **Catalog** as one of MIB's four pillars: every model, app, plugin and library in music AI, whether released, announced or research only. A catalog entry's page is its **profile**. A profile answers *what is it, what can it do, how do I use it, and how good is it?* in one place, and it says where each answer comes from.

The registry, described in [Systems & access](/spec/systems-and-access#the-registry), records exactly what was tested. The catalog describes the product. Each entry on a leaderboard is a system in the registry, and each system belongs to one catalog entry as a *variant*.

## Layers of a profile

| Layer | What it holds | Who supplies it |
| --- | --- | --- |
| **Knowledge** | Maker, what it does (benchmark families), model family, lifecycle, licence, ways to use it, commercial rights, pricing, links, history, relations to other entries | Maker documentation, through the entry's declaration |
| **Capabilities** | Features from a shared registry, each with a support status | The maker, verified by MIB where its experiments use the feature |
| **Specifications** | Declared specs (longest result, sample rate, languages, size, …) and the properties MIB *measured* in the audio it received | The maker and MIB |
| **Evaluation** | Ratings with 95% intervals per benchmark and per task, head-to-head records, the variants MIB runs | MIB only |
| **Community** | How many judges use it, have tried it or want to, and how many asked MIB to benchmark it | Registered judges |

On the page, a strip under the title answers the most common questions first: how it rated, whether its outputs may be used commercially, how to get it, and one key spec. The main column holds the evaluation and what it can do, how MIB runs it, its weights and its licence. A side column holds the facts, community counts, related entries, history and links.

The layers are shown separately and never merged. A community count does not change a rating, and a maker's claim does not count as a result.

An entry's **weights** are open (anyone can download and run it) or closed. A model its maker has announced for an open release counts as open weights from the announcement, marked *planned* until it is out, so the open-weights filter shows what is coming as well as what is here.

## Weights to download

An open model's page has a **Weights** section: the sets of files people can download and run themselves. A set is one repository or folder. Sets are grouped by format:

- **Original weights** (safetensors or a checkpoint) are the files as published, for the maker's own code, usually on an NVIDIA GPU.
- **GGUF** files run in small C++ engines such as audio.cpp, on a CPU, an NVIDIA GPU or a Mac.
- **MLX** builds are for Macs with Apple silicon.
- **Other builds** are made for one engine or one kind of hardware, such as TensorRT.

Each set lists its precisions (BF16, Q8_0, 4-bit, …). Each precision has its download size and who it is for, in the publisher's own words. A set also says what runs it, the memory its publisher measured, and its licence if that differs from the model's. A precision that an engine makes from a larger file as it loads, such as MLX quantising BF16 weights to 4-bit, has no download of its own. It is shown as using those files. Sets that need an account and accepting terms say so.

There can be dozens of conversions of a popular model, so the list is kept short. It holds:

- every set the maker publishes;
- every set an MIB variant runs;
- at most two other community sets per format, chosen as the most used ones.

A link at the end leads to the rest on Hugging Face.

A precision that an MIB variant runs is marked **✓ MIB** and links to that variant's results. That is the only quality claim in the section. The *How to choose* guide is a general rule of thumb for formats and precisions (8-bit usually matches 16-bit closely; 4-bit is the most likely to lose detail), not a measurement of the model. Sizes and guidance are dated, because conversions change.

## Licences

What you may do with a model depends on its licence. Licence names alone (CC BY-NC 4.0, a maker's community licence) don't tell most people what they can do. So an open model's page has a **Licence** section that answers a fixed list of questions.

**What it makes**
- Use it commercially.
- Train other AI models on it.

**The model itself**
- Run it yourself.
- Use it in a business.
- Offer it to others as a service or API.
- Fine-tune or modify it.
- Share a modified version.
- Share the original weights.

Each question is answered *allowed*, *with conditions*, *needs a separate licence*, *not allowed* or *unclear*. A short note gives the condition and the section of the licence it comes from. The licence's main conditions follow, such as revenue thresholds, required attribution and banned uses.

The answers come from a **licence registry** (`benchmark/licences.yaml`), read from each licence's own text. Each licence is defined once, so every model under CC BY-NC 4.0 answers the same way. A model records only its own **exceptions**, such as YuE2's permission for individual creators to sell what they make. Those are marked *Maker's own permission*.

The registry answers *unclear* rather than guess. That happens, for example, when a non-commercial licence does not say whether what the model makes is covered. Every section is dated, links the licence and the maker's statement, and says it is a summary, not legal advice.

The compare page lines the answers up side by side. Closed models have no weights licence, so they fill only the row about using what they make, from their terms of service. The models list can be filtered to entries whose outputs may be used commercially, or that may be self-hosted in a business.

## The capability registry

Features and specs come from one registry (`benchmark/capabilities.yaml`). Model pages, the catalog and the compare page all use it, so *"writes its own lyrics"* means the same thing everywhere. Each capability has:

- a permanent **id**. A label can be renamed and a definition sharpened, but an id is never reused for something else;
- a **group**: generation, inputs, musical control, editing, output or workflow;
- a one-sentence **definition**, shown on hover;
- the **benchmark families** it applies to, so a profile only lists the capabilities that make sense for what the entry does.

A feature has one of four **support statuses**:

| Status | Meaning |
| --- | --- |
| Yes | Supported as documented |
| Partly | Supported with limits, which the entry's note explains |
| No | Documented as not supported |
| Planned | Announced by the maker, not yet available |

A feature left out of a declaration is shown as **unknown**, never as *no*. Profiles list unknown features by name, so missing knowledge is visible and can be filled in.

Specs have a type: a duration, a number with a unit, a list or text. This lets them be formatted consistently and compared across entries.

## Evidence

Every capability claim records where it comes from:

- **Maker:** the maker's documentation, model card, paper or announcement. This is the default, and the claim can link its source.
- **Verified by MIB:** MIB saw the feature in use. Each [task](/spec/music-generation) declares the features its briefs exercise. For example, *lyrics to song* exercises custom lyrics, a text description and full songs. When a variant produces outputs for that task's experiments, the entry's profile marks those features as verified and names the tasks. Properties of the delivered audio, such as stereo or lossless output, are verified by measurement.
- **Community:** reported by people, with a note. Community claims are labelled as such and are never upgraded to MIB-verified without MIB evidence.

### Measured by MIB

For each variant, the profile reports what the imported audio actually was, measured on import before any [loudness matching](/spec/integrity):

- the number of outputs;
- the codec, and the bit rate for lossy formats;
- the sample rate and channels;
- the shortest, median and longest length;
- the median loudness as delivered;
- for generated music, how often its takes fail each [technical check](/spec/music-generation#technical-checks) (clipping, gaps, a cut-off ending and others).

These measurements can differ from a maker's stated specs. For example, a service may deliver MP3 even though its model works at a higher quality.

## Evaluation on a profile

- **Evaluation status:** *not benchmarked yet*, *being benchmarked* (in an experiment, no ratings yet) or *rated in N benchmarks*.
- **Ratings:** rank, rating and 95% interval on each benchmark and each task, per variant, exactly as the [leaderboards](/spec/leaderboards) show them.
- **Head to head:** wins, losses and ties in counted blind battles against each other model. Few battles say little. The rating combines all battles, so the head-to-head record never replaces it.

A profile **does not play the benchmark's own outputs** while its experiments are open for voting. Hearing a system's outputs alongside its name would let judges recognise it in a blind battle. Profiles link only to the maker's official demos.

## Community signals

A registered judge can mark an entry as *I use it*, *I've tried it* or *I want to try it*, and can **ask MIB to benchmark it**. Profiles show counts only, never names. Benchmark requests are one input to choosing what MIB runs next, alongside the [roadmap](/spec/roadmap) and what access allows. Only registered judges can add to the counts. AI judges and guests cannot.

Comments, written reviews and following an entry are **deferred**. They need moderation, notifications and protection against brigading before they can be trusted, and a review that names a system must never feed back into blind voting.

## Model families

Catalog entries that share a `series` in their declarations form a **model family**, such as Suno v6 or Stable Audio. Each family has its own page with:

- its models side by side;
- each model's rating and 95% interval;
- battles within the family, and the family's combined record against other families;
- the capability and spec matrix;
- a combined history.

A family has **no rating of its own**. Leaderboards can be switched to a *Families* view. That view shows one row per family, using its best model's rating, interval and battle count. Ratings are never pooled across models, because each model is rated on its own battles.

## Compare

Any two to four entries can be compared side by side. The comparison shows:

- ratings with intervals on shared benchmarks, marking where intervals overlap and the order is not settled;
- head-to-head records among the selected entries;
- the capability matrix, with an *only differences* view;
- declared and measured specs, including how long each took per song in MIB's runs, as the [Inference](/spec/systems-and-access) page measures it;
- ways to use each entry, licences and lifecycle;
- community counts.

The selection is part of the address, so a comparison can be shared.

## Corrections

Every fact on a profile comes from the entry's declaration in the repository (`benchmark/models/{maker}/{name}.yaml`). Each profile links to that file, to edit it on GitHub, and to a pre-filled issue for suggesting a correction. Changes are reviewed like any other change to the benchmark, and claims about rights and pricing must give a source and an *as of* date, because both change often.

The date an entry was **added** and last **changed** is its declaration's first and last commit. The catalog lists the latest additions at the top and can be sorted newest first. Search engines get the same last-changed dates in the sitemap. A link to a profile or a maker's page previews with an image of its own, made from the same facts: name and logo, what it is, open or closed, and its best rating.
