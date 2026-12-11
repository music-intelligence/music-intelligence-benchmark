---
title: Systems & access
description: How systems are registered and accessed, and what each one costs to run and who can actually use it.
part: method
order: 11
---

A result is only meaningful if it is clear **exactly which system produced it**, how it was reached, and what it costs to use. This page covers the registry, the access rules for commercial services, and the efficiency and accessibility profiles reported beside every quality result.

## The registry

The registry identifies **exactly what was tested**. It is not a product directory.

### Registry entries

Each entry records:

- System name and **exact version**: checkpoint ID or hash, or product version plus observation date.
- Mode, voicebank, ensemble composition or agent stack where applicable.
- Parameters, input contract, output format, budget and hardware.
- Selection policy (for example "every output", "first output" or "best of 8 by declared rule"). Outputs chosen by people, or by an undocumented process, are not a configuration MIB can rank.
- The pipeline: every model and tool one generation uses (planner, decoder, separate transcriber, external LLM agent). A pipeline's result is not credited to each of its components.
- **Weights availability and licence**, recorded separately. Open weights do not imply unrestricted use.

> [!PRINCIPLE] Undisclosed versions
> If a provider does not disclose which model serves a request, the registry says so. Behavioural changes are tracked as new *observed revisions* (see [silent updates](/spec/integrity#silent-model-updates)).

### Configuration modes

| Mode | Definition |
| --- | --- |
| **Default** | Identical prompts, default settings |
| **Optimised** | Model-specific tuned settings, documented in full |
| **Budget-constrained** | Fixed compute, time or monetary budget |

Best-of-N, quantised and accelerated variants are separate entries (for example *YuE2 Standard*, *YuE2 Best-of-8*, *YuE2 Q4*).

### Access policy for commercial systems

Many commercial music services expose official APIs or MCP servers, and most do not prohibit benchmarking. MIB still treats access as part of the experiment record:

- **Use official interfaces**: public APIs, MCP servers or documented product features. No scraping, no circumventing rate limits or technical restrictions.
- **Record the terms.** Archive the applicable terms of service and output licence on each test date.
- **Respect output rights.** Generation is not the same as redistribution: audio is published only where the terms and rights allow, otherwise only metrics and hashes.
- **Disclose special access.** Free credits, early access or provider-supplied endpoints are disclosed with the result.
- **Equal treatment.** A provider cannot request removal of unfavourable results, only corrections of factual errors.

### AI judge registry

Automated judges have their own registry: judge model or endpoint, modality, rubric, tool stack, calibration dataset, eligible tasks and cohorts, cost and version. A model's general reasoning rank says nothing about its hearing. See [evaluators](/spec/integrity#ai-judges).

## Efficiency & accessibility

Quality is not the only thing creators care about. MIB reports two additional profiles: **efficiency** (what a successful result costs) and **practical accessibility** (who can actually use the system, and how). Both sit beside quality rankings and are never folded into them.

### Efficiency & reliability

| Metric | Measurement |
| --- | --- |
| **Latency** | Seconds per output (per song, per sample, per input minute) |
| **Real-time factor** | Generation time relative to output duration |
| **Memory** | Peak RAM and VRAM |
| **Monetary cost** | Cost per usable result and per generated minute, including retries |
| **Energy** | Wh per generated minute, where measurable |
| **Quality scaling** | Improvement from additional compute (best-of-N, longer sampling) |
| **Success rate** | Share of attempts that produce a usable, complete output |

Per family:

- **Sound generation:** cost per usable sample and per generated second.
- **Separation, editing, production, understanding:** latency and cost per input minute or per completed task.
- **Real-time systems:** streaming latency is reported separately from offline throughput.

Local models are measured across NVIDIA, AMD, Apple Silicon and CPU configurations where supported. Commercial systems are compared through **observed** latency and pricing; internal compute is never estimated.

The website's [Inference](https://musicintelligence.xyz/inference) page publishes these measurements for the open-weight models MIB runs, from every take generated for the benchmark: time per song against the song's own length, the machine and its memory (MIB's Mac mini M4 with 16 GB, or a rented GPU and its own memory), the engine, precision, peak memory and weight size. On a rented GPU only time on the GPU counts, not waiting for it.

Peak memory is the most a take used at one moment. On a rented GPU it is the card's own memory, read from `nvidia-smi` during the take. On a Mac, CPU and GPU share one pool of memory, and the GPU buffers MLX and Metal use are not part of a process's resident size. So MIB reads macOS's footprint (the Memory column of Activity Monitor) every 2 seconds for every process doing the work: a local service and the workers it starts, or a command and its children. The peak is the highest total at one moment. Weight size is what the engine loaded where it measures it; otherwise it is the published size of the set the system runs, from the model's Weights section. A precision converted as the model loads uses its set's full files. Systems are grouped by their job, each with its own scale: song generation apart from separation, whose models work on a song that already exists and run far faster. Hosted services are listed for reference with what can be measured from outside: how long a request took.

### Practical accessibility

| Dimension | Measurement |
| --- | --- |
| **Affordability** | Cost per usable result, subscription assumptions, retry costs |
| **Hardware** | Minimum tested viable RAM/VRAM, platform and quantisation |
| **Independence & privacy** | Offline capability, local vs remote processing, required accounts |
| **Extensibility** | Fine-tuning, custom instruments, voicebanks, plug-ins |
| **Interoperability** | MIDI, stems, WAV, scores, editable DAW project formats |
| **Reproducibility** | Seed control, deterministic settings, version pinning |
| **Openness** | Weights, source code, training data and licence, each recorded separately |

> [!PRINCIPLE] Reported separately from quality
> These attributes are descriptive. They never add points to a musical preference score. A proprietary quality leader and an open-weight accessibility leader can coexist on the same page.
