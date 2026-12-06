---
title: Vision & growth
description: What MIB is for, who it serves, how its community grows and the rules that keep growth from bending the evidence.
part: overview
order: 4
---

MIB aims to be the **independent reference for music AI**: the place to find out what exists, how well it works and which systems suit a particular person. It brings together the people who listen to and make music, the researchers who study it, and the teams who build the systems.

Music generation is the entry point. The long-term scope is all [ten benchmark families](/spec/suite).

> [!PRINCIPLE] Growth serves the evidence
> Every community and product feature is judged by one test: does it bring more, better or more diverse **evidence**, without changing what that evidence says? Features that would reward voting a particular way, let anyone pay for an outcome, or mix personal experiments into benchmark results are not built, however much they might help growth.

## Four pillars

| Pillar | What it is | Where it lives |
| --- | --- | --- |
| **Catalog** | Every model, app, plugin and library in music and audio AI: released, announced or research only, grouped into model families, with each one's capabilities, specs and openness, and a side-by-side compare | The site's *Models* page and model profiles ([Catalog profiles](/spec/catalog)), the [registry](/spec/systems-and-access#the-registry) |
| **Benchmarks** | Controlled experiments and blind listening that produce rankings with honest uncertainty, and a record of progress over time | [Evaluation](/spec/evaluation), [leaderboards](/spec/leaderboards) |
| **Community** | Judges with a musical identity: their genres, their experience and their own taste, built from blind votes | [Community](/spec/community), [genres](/spec/genres) |
| **Lab** | Your own comparisons: your brief, the systems you pick, judged blind. Personal results, kept apart from the benchmark | [Lab & missions](/spec/lab) |

The Catalog brings people in, the Benchmarks are why MIB matters, the Community produces the evidence, and the Lab gives judges something useful in return. Only the Benchmarks publish rankings.

## Who it is for

| Who | What they get | What MIB needs from them |
| --- | --- | --- |
| **Listeners & musicians** | A map of what exists; which systems suit *their* taste, found blind rather than from marketing; a musical profile that grows with every vote | Honest, attentive votes |
| **Developers** | Independent results on fixed briefs; specialist and genre-specific feedback; a public record of progress between versions | Access to their systems; reproducible releases for open weights |
| **Researchers** | Versioned experiments, anonymised preference data with listener cohorts, and a longitudinal record of the field | Methods, critique and replication |

## Taste is plural, so results are personal too

Public leaderboards answer *which system do people prefer, on balance, for this task?* Most people also want *which system suits me?* MIB answers both, kept clearly apart:

- **Benchmark rankings** pool counted votes under fixed strata and [publication gates](/spec/evaluation#publication-gates).
- **Personal rankings** come from one judge's own blind votes. They start as the public ranking and move towards the judge's own choices as their votes accumulate (shrinkage towards the pooled estimate), so a handful of votes cannot produce an extreme claim. They are labelled as personal and never published as results.

## How the community grows

Three loops, each feeding the next. Growth is planned around them rather than around features.

1. **Discovery.** The Catalog and independent results bring visitors from search and from model releases → visitors try a blind battle → each vote shows them their own taste → they come back to see it change.
2. **Identity.** Judges vote in the genres they know → they build genre experience and a musical profile → they share it → their friends and scenes arrive as new judges in those genres.
3. **Evidence.** More judges, in more genres → rankings pass their gates sooner and with narrower intervals → results are cited and developers take part → more systems and more music to judge.

The Lab adds a fourth, smaller loop once the first three run: judges who contribute get a monthly Lab allowance, and shared Lab comparisons bring in new visitors.

### Channels

| Channel | Approach |
| --- | --- |
| **Founding jury** | Personal invitations to a few dozen people across distinct genres, before any public promotion. They shape the rules and the briefs, and carry the *Founding judge* achievement |
| **Model releases** | When a notable system is released, add it quickly and publish an independent first look once its ranking passes the gates. Open-weight releases can enter the day their weights are downloadable |
| **Genre scenes** | Recruit through communities that already exist around a genre, with briefs and rankings in that genre to point to |
| **Catalog & search** | Every model, vendor and family page is a public, indexable answer to *what is X and how good is it?* |
| **Findings** | Short, citable reports when there is something real to say, never on a fixed schedule for its own sake |
| **Shareable profiles** | A judge's taste and genre experience as a page and image worth sharing |

## Developers and independence

MIB works with developers without working *for* them. The rules are in [Openness & independence](/spec/governance#working-with-providers); in short:

- Developers may **fund the process, never the outcome**: compute, API credits, generation for missions.
- A system is included by the same criteria whether or not its maker takes part.
- Results are always published. A developer can correct facts, never withdraw a result, and early access is disclosed beside it.
- Pre-release evaluations are published unchanged when the system is released.

## Measures of success

Growth is measured by evidence, not traffic.

| Measure | Why |
| --- | --- |
| **Counted votes from returning judges, per week** | The north star: steady, honest participation |
| **Registered judges active in each genre stratum** | Diversity of taste, not one crowd's preferences |
| **Rankings that pass their publication gates**, and their interval widths | Whether the evidence is good enough to publish |
| **Coverage**: votes per system pair and per brief | Gaps the dealer and missions should fill |
| **Systems added within a week of release** | How current MIB is |
| **External citations and independent re-runs** | Authority that cannot be bought |

Page views, sign-ups and XP totals are watched but are not goals: each can rise while the evidence gets worse.

## What MIB will not do

- **Sell generation.** The Lab exists to compare systems, not to replace them. MIB never resells a provider's service (see [Lab](/spec/lab#which-systems)).
- **Pay for votes.** Nothing a judge can spend is earned per vote; that would reward voting fast over voting honestly.
- **Rank people's taste.** Judges are ranked by contribution (XP), never by how "right" their votes were.
- **Let progression weigh votes.** Levels, achievements, reputation and Lab access never change a vote's weight.
