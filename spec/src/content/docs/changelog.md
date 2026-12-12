---
title: Changelog
description: Every change to this specification, newest first. Each change raises the version by one step.
part: appendix
order: 51
---

The specification is versioned as **v0.N** while it is a draft. Every published change raises the version by one step (v0.10 → v0.11 → v0.12) and gets an entry here. The full history of every edit is also available in the [source repository](https://github.com/music-intelligence/music-intelligence-benchmark/commits/main).

## v0.116 · 12 December 2026

**Benchmarks**
- Leaderboards now list each model once by default, shown by its best-rated variant (for example YuE2-3B by its Q8_0 run), with its own rating, interval and battles; ratings are never pooled. The row says how many variants it has and how many are rated.
- The switch above each table has three views: All variants (every system on its own row, as before), Models (the new default) and Families. Variant tags such as Q8_0 or BF16 appear only in All variants.
- The ranking chart shows one bar per model, by its best variant, named without the variant; hover a bar to see each variant's rating.

**AI judges**
- On an AI judge's profile, its latest battles now come last, after its favourite models.

## v0.115 · 12 December 2026

**Benchmarks**
- Each bar in the ranking chart now has its maker's brand colour, such as Suno's orange or ACE Music's blue, and open-weights models are hatched. The bars are also taller.
- Vendors (and models with a mark of their own) can declare a brand colour in the catalogue, as `color`; a maker without one gets grey.

## v0.114 · 12 December 2026

**Benchmarks**
- The ranking chart's axis now starts at the round hundred below the lowest rating (400 when the lowest is 469), not at zero. Ratings have no true zero, so the gaps between the leading systems now show, while the last system still has a bar. The caption names where the axis starts.

## v0.113 · 12 December 2026

**Benchmarks**
- The ranking chart's bars are a little slimmer, and each system's slanted name now ends right under its logo.
- The Benchmarks page shows the chart too, a shorter version above each live benchmark's table.

## v0.112 · 12 December 2026

**Benchmarks**
- A benchmark's leaderboard opens with a compact bar chart of the ranking: one bar per rated system, best first, with its rating, its maker's logo and name, coloured by open or closed weights. Hover a bar for its 95% interval, rank and record; click it for the model.

**AI judges**
- An AI judge's profile now lists its latest battles: when, the task and brief, both systems with the winner in bold, the verdict, what made the difference and the start of its reasoning, ten at a time with older ones a click away.
- A battle judged by an AI judge shows its written reasoning in full on the battle's page, once it voted. People's comments stay with editors.

**Battles**
- With each vote the web player now keeps what was actually played of each song: the stretches heard, and every stretch in the order it was played, with seeks, replays and switches between A and B. Only editors see it.

**Editors**
- A battle's editor page links to its battle page with a button beside the verdict, and shows what the judge played: a bar per track with the stretches heard, then each stretch in order, marking jumps back and skips ahead.

## v0.111 · 12 December 2026

**AI judges**
- AI judges now tag what made the difference, the same optional tags people pick under a vote (Composition, Groove, Vocals, Production, Structure for songs). The battle skill, the MCP connector and the web-chat prompt ask for the tags that decided the choice, usually one to three, whenever a difference stands out, and say what each tag means.
- A vote with a tag outside the battle's list is refused, naming the allowed tags, instead of the tag being silently dropped. Tags match without regard to case. The vote's answer lists the tags saved.

## v0.110 · 12 December 2026

**Battles**
- A family or all-variants entry in the battle preference searches now shows how many battles it holds, not only how many systems it has. A battle between two of its members counts once.
- A picked family or set of variants stays one entry, in the dialog and in the bar above the battle, such as "ACE Music v1 Flash · all variants". Hover it for its systems. Removing it removes all of them; to drop one system, untick it in the full list.
- The bar above the battle stays on one line: long lists of systems are shortened, and hovering shows them in full.

## v0.109 · 12 December 2026

**Battles**
- In battle preferences, the system searches for testing and for Versus also offer groups:
  - a whole family, such as Suno v6 (v6, mini and wild) or YuE2;
  - every variant of one model, such as YuE2-3B (BF16 and Q8_0).
- Picking a group adds each of its systems, and any of them can still be removed on its own.

## v0.108 · 12 December 2026

**Battles**
- New in battle preferences: **Versus**. Once you pick systems to test, you can also pick who they face. Each battle then puts a tested system against one of those, for example ACE Music v1 Flash against Suno and MiniMax Music 3 only. Each opponent shows how many battles it still holds against the systems you test.
- Battle links take `versus` too, with system ids or models: `/battle?task=f1-lyrics-to-song&model=ace-studio/ace-music-v1-flash&versus=suno/v6`.

## v0.107 · 12 December 2026

**Battles**
- Each new battle starts fresh: both songs play from the beginning, nothing counts as heard yet, and the lyrics and separated mix start at the top. Before, a battle could open with the last song's position or with the lyrics still scrolled down.

## v0.106 · 11 December 2026

**Leaderboards**
- A leaderboard is rebuilt as soon as the systems in its experiments change, not only after the next vote. A system that was set aside no longer lingers on it, listed by its id.

## v0.105 · 11 December 2026

**Battles**
- Stem separation is off by default in the mixed battles. Turn it on in battle preferences ("Include stem separation"), or pick its category on its own.
- **Battle links:** a link can open battles with chosen settings, for anyone, guests included. For example, `/battle?task=f1-lyrics-to-song&model=ace-studio/ace-music-v1-flash` deals lyrics-to-song battles with ACE Music v1 Flash on one side. The link's settings become the judge's preferences, and *Copy link* in battle preferences makes one for the current choice.

**Catalog**
- ACE Music v1 Flash (MLX 4-bit) and MiniMax Music 3 (MLX 4-bit) are set aside for now. ACE Music v1 Flash runs at 8 bits; MiniMax Music 3 runs as Q8_0 and BF16.

## v0.104 · 11 December 2026

**Inference**
- Peak memory is now measured on the Mac too, for takes made from now on.
  - On a Mac it is unified memory: the most the model's processes held at once, CPU and GPU together. It is read from macOS's footprint every 2 seconds.
  - The cell's tooltip says which kind of memory a figure is.
- Download sizes appear for every system that links to its Weights section, using the published size of the files it runs.

**Generation**
- Runs that share an experiment no longer overwrite each other's progress. A run that kept an old copy of the list of takes could mark a finished take as not done, and that take was made again.

## v0.103 · 11 December 2026

**Catalog**
- Model pages are redesigned: wider, in two columns.
  - **At a glance:** under the title, a strip shows the best rating, commercial use of outputs, ways to use it and one key spec.
  - **Main column:** Benchmarks first, then Capabilities, Specs, How MIB runs it, Weights and Licence. A section bar stays at the top while you scroll and marks where you are.
  - **Side column:** facts, community counts, related models, history and links.
  - **Weights:** formats are in tabs, opening on the one MIB runs.
  - **Licence:** one line per use, with the condition and section on hover.
  - **On phones:** the facts come right after the header and the side column follows the main one.

## v0.102 · 11 December 2026

**Catalog**
- The Weights section on model pages is easier to read:
  - each download set is one line;
  - each precision is a short row: size, who it's for and whether MIB runs it;
  - notes are behind *i* marks;
  - the format guide moved into *How to choose*.
- A precision an engine makes from the full-precision files, such as MLX 4-bit for ACE Music v1 Flash, now reads *uses BF16*, with a tooltip explaining there is nothing separate to download.
- Fixed: Stable Audio 3's MLX port showed as two separate tools.

## v0.101 · 11 December 2026

**Catalog**
- Open models have a new **Licence** section that says in plain words what their licence allows:
  - using what they make commercially, or to train other AI models;
  - running them, using them in a business or as a service, fine-tuning them, and sharing them.
- Each answer cites its section of the licence. A maker's own extra permission, such as YuE2's for individual creators, is marked.
- The answers come from 11 licences read from their text: Apache-2.0, MIT, CC BY, CC BY-NC, CC BY-NC-SA, ACE Music v1 Flash, Stability AI Community, MiniMax-Music3, LeVo, MuLaCover and SAM. They cover 29 models.
- Compare shows *What the licence allows* row by row. The models list can be filtered by commercial use of outputs and by self-hosting in a business.
- ACE-Step 1.5's weights are MIT, not Apache-2.0, as their Hugging Face pages state.

**Specification**
- [Catalog profiles](/spec/catalog#licences): how licences are summarised, where the answers come from, and their limits.

## v0.100 · 11 December 2026

**Catalog**
- Open models have a new **Weights** section: what you can download and run yourself, grouped into original weights, GGUF and MLX. Each set shows its precisions, download sizes, who it is for, the memory it needs and what runs it.
- The precisions MIB runs are marked and link to their results. *How to choose* explains formats and precisions in plain words.
- Weights are listed for ACE Music v1 Flash, YuE2, YuE2-RS-FTW-4.6B, MiniMax Music 3, HeartMuLa, LeVo 2 (medium and large) and Stable Audio 3 (medium, small music and small sound effects).

**Specification**
- [Catalog profiles](/spec/catalog#weights-to-download): what the Weights section lists, why it stays short, and what its marks mean.

## v0.99 · 11 December 2026

**Catalog**
- ACE Music v1 Flash is out: its open weights and code were released today. Its page now has the release, license, features, specs and output rights.
- ACE Music v1 Flash (MLX, 4-bit) joins lyrics-to-song and native instrumental, run locally on a Mac through the model's own service.

**Specification**
- [Music generation](/spec/music-generation#candidate-systems): ACE Music v1 Flash is listed with open weights, for songs and instrumentals.

## v0.98 · 8 December 2026

**Score-to-music**
- A new F1 track: systems turn a supplied score into music. Five original scores in ABC notation (piano waltz, string chorale, jazz blues, reel, synth piece) are the first release, each with its MIDI file pinned by hash.
- In score battles you can play the score as MIB renders it plainly, switch between Score, A and B while they play, and show the notation.
- Score battles ask which performance sounds better and, separately, which plays the score more faithfully, with their own *How to judge*.
- FluidSynth is in the catalog; it renders the plain version and is never ranked.

**Specification**
- [Music generation](/spec/music-generation#score-to-music): how scores, their MIDI files, the reference rendering and the battle work.

## v0.97 · 8 December 2026

**Vocal separation**
- Two newer open vocal separators join the pilot, on the same ten songs: unwa's Mel-Band RoFormer Big Beta 6X and becruily's Mel-Band RoFormer vocals, two of the community's most used fine-tunes. Each checkpoint matches its author's file on Hugging Face.
- unwa and becruily are in the catalog as makers, with their models.

**Specification**
- [Source separation](/spec/separation#first-pilot-vocals): six systems in the pilot; SAM Audio waits for access to its weights.

## v0.96 · 8 December 2026

**Battles**
- *How to judge* moved to the end of the battle, below the vote, so the question and the music come first.
- The guides no longer point at the song's place on the page, so they read right wherever they are shown.

**Specification**
- [Evaluation](/spec/evaluation#vote-semantics): the guide is shown below the battle.

## v0.95 · 8 December 2026

**Music understanding**
- The first [Music understanding](/benchmarks/understanding) pilot is set up: f8-pairs v1, 116 generated questions on transposition, intervals, meter, syncopation and motif recurrence, each asked from the note events, from the audio alone, from the audio with a fixed toolkit, and with no music at all.
- It is the first MIB test scored against an answer key rather than by votes. Once answers are in, the benchmark page shows accuracy per condition with a 95% interval, the symbolic–audio gap and the tool uplift, marked as a pilot. Gemini 3.8 Flash and Gemini 3.1 Pro are enrolled; no results are published yet.
- Reference experiments never enter battles.

**Specification**
- [Music understanding](/spec/understanding#the-first-pilot-f8-pairs-v1): new *The first pilot (f8-pairs v1)*, with how the items, distractors, controls, audio, conditions, answers and scoring work.

## v0.94 · 8 December 2026

**Battles**
- Every battle has a short *How to judge* guide, in plain words for listeners who aren't musicians: what the two sides are, what good sounds like, and what each reason means. It is open for your first few battles of each kind, then folded away. In vocal separation it makes clear that the vocals are all of the singing, lead and backing together.
- In vocal separation, the song, A and B now play in step: one *Song · A · B* switch changes which you hear while it plays, from the same moment (keys 0, 1, 2). Only the one you hear counts towards the listening time. The switch stays in view while you scroll.

**Catalog**
- The Models page no longer lists the latest additions above the catalog. The whole catalog, newest first, is still at [/models?sort=added](/models?sort=added).

**Specification**
- [Evaluation](/spec/evaluation#vote-semantics): the guide and playing in step.

## v0.93 · 7 December 2026

**Technical checks**
- Every generated song is now checked on import, on the file exactly as the system delivered it, for clipping, silence at the start or end, gaps, dropouts, a cut-off ending, DC offset, fake stereo and upsampled audio. Songs already in the benchmark were checked too.
- Model pages show, under *Measured by MIB*, the share of takes each check flagged, with a 95% interval. Compare shows each model's flags. Both are marked experimental until the checks are compared with listeners.
- Flags never change a rating, and a flagged song still goes to battles: listeners decide whether the defect matters.

**Specification**
- [Music generation](/spec/music-generation#technical-checks): new *Technical checks*, with each check's measurement and its versioned threshold (checks@v1).
- [Integrity](/spec/integrity#failed-outputs) and [Catalog](/spec/catalog) link to the checks.

## v0.92 · 7 December 2026

**Catalog**
- The Models page lists the latest additions at the top, with a link to the whole catalog newest first. The dates come from each entry's history in the repository.
- Compare shows how long each model took per song in MIB's runs, and how that compares with realtime, next to the audio MIB measured.
- Search finds new models sooner: an open tab refreshes its index after five minutes, and the site keeps it for a minute instead of ten.
- Model and maker pages tell search engines when they last changed, and give their logo.
- Links to a model or maker now show their own preview image on social networks and in chats: its name and logo, what it is and its best blind-battle result, instead of the site's general image.

**Battles on phones**
- The battle starts on the first screen: the guest notice is one line, and the menu links have their own row, so none is cut off.
- Submit stays at the bottom of the screen, with what is still needed before you can send the vote.
- Keyboard shortcuts are no longer listed on touch screens, and the *Unlistenable* buttons are bigger.

**Specification**
- [Catalog](/spec/catalog): when entries were added, and speed on compare.

## v0.91 · 7 December 2026

**Catalog**
- Sixteen more makers have their logo: AMAAI Lab, Audimee, AudioShake, ByteDance, Kyutai, NVIDIA, OpenAI, OpenMOSS, Riffusion, RVC Project, SigSep, Soul AI Lab, Soundverse, StepFun, Udio and Yamaha. Each is the mark from the maker's own website or its GitHub organisation. Makers still without one show their initial.

## v0.90 · 7 December 2026

**Inference**
- Systems are grouped by their job, each with its own speed chart and table: music generation, then source separation. A separator works on a song that already exists and runs far faster than a model making one, so the two are no longer ranked on one scale. The headline speed is song generation's.

**Catalog**
- New: the hosted separators MVSEP and AudioShake; SoulX-Singer and SoulX-Singer-SVC from Soul AI Lab, open models that sing lyrics, or re-sing a recording, in a reference voice; and earlier versions of models already listed: MiniMax Music 2.5 and 2.6, Stable Audio 2.5 and DiffRhythm. MVSEP, AudioShake and Soul AI Lab join the vendors.

**Specification**
- [Systems and access](/spec/systems-and-access): the Inference page groups systems by their job.

## v0.89 · 7 December 2026

**Catalog**
- A model announced as open weights now counts as open weights: it shows a dashed *Planned* open-weights badge until it is out, and the Open weights filter includes it. ACE Music v1 Flash and AethrMusik, both announced for an open release, were listed as "not out yet" with no weights at all.

**Specification**
- [Catalog](/spec/catalog): how open weights are counted for a model not yet out.

## v0.88 · 7 December 2026

**Catalog**
- New: MuScriptor by Kyutai (with Mirelo), an open multi-instrument transcription model that writes a recording of any genre out as MIDI, with instruments, beats and bars, in three sizes. Its weights are for non-commercial use only. Kyutai joins the vendors.

**Specification**
- [Music understanding](/spec/understanding): MuScriptor is a candidate for multi-instrument transcription.

## v0.87 · 7 December 2026

**Benchmarks**
- A benchmark still in preparation shows the results of a pilot task once one is collecting votes, headed *Pilot results* and marked as early signs from a small pool. Before, its page said it was not collecting results, even while the vocal-separation pilot was. The Source separation page now shows the vocal pilot's ratings.

**Specification**
- [Music separation](/spec/separation): where the pilot's results are shown.

## v0.86 · 7 December 2026

**Vocal separation (F5)**
- The vocal-separation pilot is open for voting. A battle plays the song, then two vocals taken out of it by different separators, and asks which is cleaner and more usable on its own. Its battles are mixed in with the other categories, or can be chosen alone (and with systems to test) in battle preferences. Source separation stays in preparation as a benchmark until the pilot has enough votes for a ranking.

**Specification**
- [Music separation](/spec/separation): the pilot is open for voting.

## v0.85 · 7 December 2026

**Vocal separation (F5)**
- All four separators have now separated all ten songs of the vocal pilot. Open-Unmix UMX-HQ failed on every song before: it estimates its four stems (vocals, drums, bass, other) together and refused to make the vocal alone, so it now makes all four and only the vocal is kept, as Open-Unmix is evaluated. It runs on the CPU, and its records now say so (they said Apple's GPU).

**Specification**
- [Music separation](/spec/separation): how Open-Unmix is run, and that the pilot's stems are all made.

## v0.84 · 7 December 2026

**Battles**
- No more blink between battles: while the next one loads, a placeholder of the same shape (the request, then the two versions, with a spinner) holds its place, and the question stays up instead of flickering.
- Each waveform shows, a shade lighter, how much of the song has downloaded. If a song has to wait for audio (a slow connection, or a jump past what is loaded), a ring turns around its play button.
- When you play one version, the other starts downloading, so switching between A and B plays at once. Opening a battle still downloads only the songs' lengths.

**Generation**
- Every listening copy is made in one format, whatever the system delivered: AAC at 256 kb/s, 48 kHz, stereo, with every tag removed. Before, a copy kept its source's sample rate (Stable Audio's was 44.1 kHz, the others 48 kHz), which a curious listener could have used to tell systems apart. Importing now checks copies made earlier and makes again any that differ; votes are unaffected.

**Specification**
- [Integrity](/spec/integrity): every listening copy has the same format, so nothing in the file tells systems apart.

## v0.83 · 7 December 2026

**Inference**
- "Runs on" names the machine and its memory in one line: *Mac mini M4 · 16 GB* for the Mac, and the GPU with its own memory for a rented one (*RTX PRO 4000 Blackwell · 24 GB*). Hovering it shows the rest: the full GPU name, how the machine is used and timed, the engine and the precision. MiniMax Music 3 (BF16), whose first takes did not report their GPU, now shows it too, read from the check run before each take.

**Generation**
- A take made on this machine records which machine it was (model, chip and memory), so the Inference page can name it. Takes on a rented GPU already record the GPU.

**Specification**
- [Systems & access](/spec/systems-and-access): the Inference page names the machine and its memory.

## v0.82 · 7 December 2026

**Website**
- Battle preferences work differently. Above a battle they are now a read-only summary (category, which systems, and any systems under test); clicking it opens a dialog to change them, and nothing changes until **Save and start a battle**, which deals a new battle that follows them. The dialog shows how many battles each choice still holds for you: each category, each system, and the whole choice. Categories are grouped by benchmark, and those being prepared, such as vocal separation, are listed but cannot be picked yet.
- New in battle preferences: **test specific systems**. In one category, search for one or more systems (or browse the full list); every battle then puts one of them against any other system in that category's pool, to hear a particular model more often.
- On a battle, only New battle and Skip pair are buttons; Leaderboard and Rules are links in the line above the question.
- The homepage numbers show **Takes in the pool**, every take imported for listening across all benchmarks, in place of the open-weights count.
- The [Models](https://musicintelligence.xyz/models) page opens with a clearer title, "The music AI catalog", a line of counts (entries, makers, open weights, rated in blind battles), and a category picker set out as one labelled row per area.
- The end of the [Benchmarks](https://musicintelligence.xyz/benchmarks) page is now "Coming next": the benchmarks not yet open, by roadmap phase, each with what it covers and when it opens.
- In the footer, every link that leaves the site (Specification, Openness, Licence, Source, Discord) is marked with an arrow, after the links within it.

**Benchmark**
- Vocal separation (F5) is being prepared, as a draft not yet open for voting. Its pool is ten songs from the lyrics-to-song benchmark made with ACE Music v1 and v1.1 preview on a paid plan, so MIB may publish them and their stems. Four open separators take the vocal out of each: BS-RoFormer (viperx), Mel-Band RoFormer (Kimberley Jensen), HTDemucs fine-tuned (Meta) and Open-Unmix UMX-HQ (sigsep). Battles will play the song first, then ask which vocal is cleaner and more usable on its own, with the reasons bleed, artefacts, voice quality, and breaths and tails.
- A brief can now supply a song to work on: it names an imported take and the SHA-256 of its lossless file, which is checked before every run.

**Generation**
- `mib release` works for a pool that has no releases yet.

**Specification**
- [Arena](/spec/arena#battle-preferences): battle preferences, what each choice does, and that they change only which pairs are dealt, never how a vote counts.
- [Source separation](/spec/separation#first-pilot-vocals): the first pilot, vocals from ten generated songs with four open separators, judged by preference only because generated songs have no true stems.
- [Statistical design](/spec/evaluation): a brief that supplies existing audio names it by hash, checked before every run, and voters hear the same audio.
- [Governance](/spec/governance): how open-weight systems are marked (from v0.81) and that battles can be limited to them.
- [Systems & access](/spec/systems-and-access): links the Inference page (from v0.80) and says what it measures.

## v0.81 · 7 December 2026

**Website**
- Open-weights models are marked by a small download icon instead of an "Open weights" label, and the "Closed" label is gone: a model without the icon is closed. The variant (BF16, Q8_0, MLX 4-bit) is now a tag of its own beside the model's name, before the icon, instead of in brackets after the name. This applies on leaderboards, battle results, your votes and taste, vendor pages and the Inference page. Model pages, family pages and the comparison still spell out "Open weights" in full.
- The [Vendors](https://musicintelligence.xyz/vendors) page lists each maker on a full-width row instead of a grid of cards: its name, how many models it has (how many with open weights, how many rated), its website and description, and its models themselves. Each model links to its page and shows whether it has open weights, its status if not yet generally available, and its best rating where MIB has rated it.

## v0.80 · 7 December 2026

**Inference**
- New page, [Inference](https://musicintelligence.xyz/inference): how the open-weights models in the benchmark run. For each one, how long a song takes and how that compares with the song's own length, on what machine (a Mac, or which rented NVIDIA GPU) and engine, at what precision, its peak GPU memory and the size of its weights, from every take generated for the benchmark. A model that makes two songs per run counts half the run for each. On a rented GPU only the GPU's time counts, not waiting for it or copying songs back. Hosted services are listed below for reference, with only what can be measured from outside: how long a request took. Linked from the Models page, the footer and search.

## v0.79 · 7 December 2026

**Generation**
- On a rented GPU, a take now downloads its weights (and builds its engine, where it needs one) while it waits in line, not after it gets the GPU, so the GPU no longer sits idle during a first download. Two takes that need the same files take turns, and each record keeps how long preparing took.

## v0.78 · 7 December 2026

**Generation**
- New system **MiniMax Music 3 (Q8_0)** in lyrics-to-song and native instrumental: the same audio.cpp conversion, commit and settings as the BF16 entry, with its three large components at 8 bits. It runs on the rented GPU like BF16 and is a separate entry, so the two show what 8-bit quantization changes in sound and in speed.
- On a rented GPU, a take waiting for the GPU now shows "queued" and its own waiting time; the clock restarts when it gets the GPU. A finished take reports its time on the GPU, apart from waiting for it and copying back, instead of one total.

## v0.77 · 7 December 2026

**Generation**
- Fixed: on a rented GPU, the live line froze for minutes after each take, and the take's recorded time grew by the same amount. After a take, mib asks the worker for its engine version, GPU and weights again; that question waited for the GPU behind the next take, and mib stood still meanwhile. It no longer waits for the GPU, and mib keeps drawing while it asks.

## v0.76 · 7 December 2026

**Generation**
- The live line for a running take starts with a spinner, so it is plain that the take is still working while the engine is quiet. Keys typed while it runs are no longer echoed into the lines (which pushed them out of place and left them looking stuck); Ctrl-C still stops the run.

## v0.75 · 7 December 2026

**Briefs**
- A brief's generation table is regrouped by system: one line names the system, its weights and the model version its takes were made with (once, cut to fit, full on hover), and each take below it is one short row with its status, length and votes. A take made with a different version than the rest shows its own. The table no longer gets tall and narrow when a system or version name is long.

**Models**
- YuE2-RS-FTW-4.6B is now named **YuE2-RS-FTW-4.6B v1**, and its system YuE2-RS-FTW-4.6B v1 (BF16): "early preview" is dropped from the name and the variant. Its model page still says it is a preview and that v2 is announced.

## v0.74 · 7 December 2026

**Generation**
- A run that makes several takes at once is now labelled with all of them while it generates (for example lyrics-0008 t1+t2), instead of only the first.

## v0.73 · 7 December 2026

**Generation**
- On a rented GPU the next brief no longer waits for the last one's songs to copy home: mib starts it at once, and the worker lets one run at a time use the GPU, so the GPU stays busy between briefs and each take's timings are its own. Each record now also keeps the worker's timings: how long the take waited for the GPU, ran, and spent copying its songs back.
- While a take runs, `mib brief generate` shows a live line for it at the bottom of the terminal: elapsed time, a progress bar when the engine reports steps or a percentage, and its newest log line. Weight downloads report their progress every few seconds, and a take waiting for the GPU says so.

## v0.72 · 7 December 2026

**Generation**
- Models too big for a local machine can now generate on a rented GPU (for example a Vast.ai instance) reached over SSH: set `MIB_WORKER=ssh://user@host:port` and run `mib brief generate` as usual. Nothing is rented by mib; the machine is any one you can log in to with a key. On the first take the worker downloads the weights at a pinned Hugging Face commit (large files in parallel ranges) and, where needed, builds the engine for that GPU; a built engine is kept on the local machine and uploaded to the next worker with the same GPU architecture, so it is built only once.
- Two new systems run this way in lyrics-to-song: **MiniMax Music 3 at full precision** (BF16, audio.cpp's GGUF conversion, run by audio.cpp; also in native instrumental), and **YuE2-RS-FTW-4.6B v1** (BF16, run by yue2.cpp, the engine it was made for, with the maker's decoder and recommended settings). FTW makes both takes of a brief in one batched run of the engine, on consecutive seeds, which should be much faster than two runs on the same GPU; each take keeps its own seeds. Both are separate entries from any quantized or hosted version of the same model.
- Every take from a local or remote engine records what made it: the GPU (name, memory, driver, CUDA), the machine (CPU, RAM, and the Vast instance), peak GPU memory, timings for each stage, the engine build (its commit or the hash of the binary), and the exact weights (Hugging Face commit and a sha256 for every file). YuE2 takes also keep the ABC score the model wrote before singing.

**Models**
- YuE2-RS-FTW-4.6B is marked as **v1, an early preview**: its maker has said the weights will be updated in v2. Its system pins v1 by commit, so a new upload cannot change it; v2 will get its own entry, and results for the two will stay apart.

## v0.71 · 7 December 2026

**Models**
- The Catalog is now called [Models](https://musicintelligence.xyz/models), in the header and everywhere it is linked, because that is what people look for. It still lists apps, plugins and libraries next to the models. Its address moves to /models, next to the model pages under it, so the header link stays lit on every model page; old /catalog links, filters included, lead there.

## v0.70 · 7 December 2026

**Community**
- The Judges page becomes [Community](https://musicintelligence.xyz/community), and the header link is renamed to match; old /judges links still lead there. It opens with what MIB’s community is and an invitation to the MIB Discord, saying what it is for: questions about battles and results, suggesting briefs, styles and languages, asking for models or reporting a broken song, and news. Joining is optional and changes nothing about how votes count. Three steps follow on how to take part (judge a battle, join so your votes count, answer the judge-profile questions), then the judges board and how XP works, as before.
- The Discord button leaves the home page; Discord stays linked from the Community page and in every page’s footer.
- How XP works now says the judge profile has five questions, not four.

## v0.69 · 7 December 2026

**Admin**
- Admin → Takes shows how long judges listened to each take: in total over its voted battles, and on average per battle, with how much of the take that average covers (“0:31 · 21%”). Both columns sort, and a new card adds up the listening time of the takes shown.

## v0.68 · 6 December 2026

**Battles**
- Every music term explained on battle pages is rewritten again, this time for people who have never played an instrument. Musicians’ words such as chord, riff, groove, pitch, off-beat, lute or reed are either gone or explained right where they appear (“the snare, the sharp, cracking drum in a drum kit”), and every “Listen for” line describes what you actually hear rather than how it is played. Keys, tempos and time signatures are explained the same way: a key is the note the music keeps coming home to, a tempo is how many times a minute you would tap your foot.

## v0.67 · 6 December 2026

**Battles**
- Battle pages explain 61 more music terms from the new instrumental briefs: styles such as flamenco bulerías, afrobeat, chiptune, synthwave, Celtic reels, tango nuevo, post-rock and festival EDM; instruments such as sitar, bandoneón, bodhrán, cajón, shekere, taiko and glockenspiel; and ideas such as raga, alap, compás, motif, riff, drop, loop and gated reverb. Every brief in instrumentals@v2 except the plain solo-piano one now has its terms explained.
- All term explanations are rewritten for listeners new to music: shorter sentences, everyday words, and any technical word explained where it is used (“bar”, “frets”, “quarter tone”), so a judge needs no music training to know what to listen for.

**Search**
- Site search (⌘K) now finds every page: Home, the Data page, your battles, your XP, sign-in and join, and the source code and Discord. Signed in, it also finds your profile and no longer offers sign-in or join; editors also find each admin page (battle log, brief explorer, takes, planner, users).

## v0.66 · 6 December 2026

**Admin**
- The brief explorer is easier to scan. Each brief takes one line, with its genres and the start of its prompt next to the title; the whole prompt appears on hover. Filters for language, genre and takes (still missing, none imported, all in, with failures, in no experiment) and a search box sit in one row under the type chips, and every filter is kept in the address so a view can be shared. Columns sort on click, and a small bar shows how many of each brief's takes are in, with failures in red. A line above the table totals the briefs and takes shown.

**Generation**
- Treblo runs through your regular Chrome (`MIB_TREBLO_CHROME=existing`) ask for Chrome's approval once instead of once per brief: the first run keeps the connection open in the background for the takes that follow, and lets it go after 30 idle minutes, when Chrome closes it, or on `bun cli/adapters/treblo.ts release`.

## v0.65 · 6 December 2026

**Briefs**
- The native-instrumental benchmark moves to **instrumentals@v2**: twenty pieces instead of four. The sixteen new ones cover film score, solo piano, lo-fi hip hop, post-rock, festival EDM, funk, flamenco bulerías, afrobeat, a chiptune game loop, a 30-second advert jingle, a 20-second podcast intro, synthwave, a Celtic reel, a Hindustani raga, tango nuevo and progressive metal in 7/8. Like the song pools, they vary how the prompt is phrased (all ten prompt styles) and how hard they are (baseline to advanced), and several set a tempo, length, metre or structure that judges can check. The first four are unchanged, so their songs and votes still count.
- A system that cannot choose its own length is now told the brief's length when the brief sets one (30 seconds for the jingle), and the task's 180 seconds otherwise.

## v0.64 · 6 December 2026

**Models**
- “Measured by MIB” on model, family and comparison pages lists each audio format once, with its range of bit rates (“MP3 320 kbps, Opus 120–133 kbps”), instead of one entry per bit rate: variable-rate formats such as Opus used to fill the row with dozens of them.

## v0.63 · 6 December 2026

**Open data**
- A new public [Data page](https://musicintelligence.xyz/data), linked in every page's footer, shows the benchmark in numbers: counted votes and judges, songs, briefs and systems, votes per week, and for each experiment how far generation has come and how every system did in battles (won, lost, tied, both bad, win rate, how often it followed the request better, how often it was marked unlistenable, how long judges listened). People's and AI judges' votes are kept apart and guests' are left out. Votes by brief language and prompt style appear once a slice has at least 20 votes from 3 or more people. Nothing there links a single song to its system, so open battles stay blind.
- Everything on it can be downloaded under CC BY 4.0, as JSON (`/api/data`) and CSV (`/api/data/systems.csv`, `/api/data/weeks.csv`). The [governance page](/spec/governance#open-data) now describes these aggregates next to the vote releases still to come.

**Judges**
- Every judge's profile now shows how long they have spent listening in battles they voted on, for example “2 h 3 min listening”, next to their number of votes.

## v0.62 · 6 December 2026

**Editors**
- A new **Planner** page in the admin shows what each experiment still needs: every brief of its collection, for every system in it, each take as imported, generated (waiting to be imported), failed or still to do. Per system it totals the takes and gives the command to run next (generate what's missing, or import what's made); a grid of briefs × systems shows every take, and the systems not in the experiment yet are listed, marked when their generator is already set up for the task.

## v0.61 · 6 December 2026

**Editors**
- A new **Takes** page in the admin lists every imported take of every brief, across experiments, with how it did in voted battles: battles, won, lost, tied, both bad, marked unlistenable, win rate and how often it followed the request more closely. It filters by experiment, system and whether the take was ever voted on or marked unlistenable, sorts by any column, and opens each take's own page.

## v0.60 · 6 December 2026

**Accounts**
- Signing in from the join page (or joining from the sign-in page) no longer brings you back to that page afterwards: you return to where you were before, or to the home page.

## v0.59 · 6 December 2026

**Accounts**
- Sign in or join with **GitHub, Google or Spotify**, next to passkeys. Someone new picks a username after the provider confirms who they are; a guest who joins this way keeps its votes, as with a passkey. In Settings, under **Linked accounts**, judges can link or unlink these accounts; the last way to sign in can never be removed.
- MIB asks the providers for as little as possible: no permissions at all from GitHub and Spotify, and only `openid profile` from Google. It keeps the account's id, to recognise you, and its name, to show you which account is linked. It never asks for or keeps your email.
- A return address after signing in can no longer point to another site.

## v0.58 · 6 December 2026

**Security**
- Starting a guest, registering or signing in with a passkey, using a sign-in link, checking a username, and registering an OAuth app or fetching its tokens now have per-address limits (for example 20 new guests and 10 registrations an hour). Past a limit the site asks you to wait and says how long. Ordinary use never comes near them; they stop scripts from making accounts in bulk.
- The site and its API send security headers: no other site may show MIB's pages in a frame (so the page where you connect an AI app cannot be clicked through a hidden frame), files are never reinterpreted as another type, browsers are told to use HTTPS only, and pages never ask for the camera, microphone or location.

## v0.57 · 6 December 2026

**Judges**
- The judge profile asks a fifth question: **which languages you understand**. Find any of 84 languages by its English name or its own name, or pick one of the suggestions (your browser's languages first). It is in the new judge's wizard and in Settings, earns 25 XP like the other questions, and stays private unless you show your answers on your profile. The questionnaire is now `judge-v2`; earlier answers keep their meaning. Languages will let battles about lyrics go to judges who understand them.

## v0.56 · 6 December 2026

**Community**
- MIB has a [Discord](https://discord.gg/XmbGCnyQmA). It is linked from the footer of the benchmark site and of this specification, from the home page, and from both llms.txt files; [Openness & independence](/spec/governance/#community-contributions) says what it is for.

## v0.55 · 6 December 2026

**Benchmarks**
- Every live benchmark's leaderboard has a **Share** button. It makes an image of the current ranking to post on social networks: each system's rank, logo, name, open weights and its rating as a dot on its 95% interval, with the number of blind votes, the date and the benchmark's address. Choose wide (1200 × 675, for X, LinkedIn and Bluesky) or square (1080 × 1080, for Instagram and Threads), dark or light. Then download it, copy it, or on a phone hand it straight to the share sheet. The image is made in your browser; nothing is uploaded. Buttons open a post on X, Bluesky, LinkedIn or Reddit with the text and link filled in, and **Copy link** copies the leaderboard's address.

## v0.54 · 6 December 2026

**Battles**
- Only one song plays at a time, on every page with songs: starting one pauses the other. Before, a past battle's page could play both at once.
- A past battle's page no longer has its own **Vote in a battle** button; Battle is in the header.
- A voted battle's page now names the systems that made each song, for everyone, as its judge saw them after voting. Before, only the judge and editors saw them until the experiment closed.

## v0.53 · 5 December 2026

**Battles**
- New songs come up much sooner. Each category's share of battles now follows how many of its songs you haven't heard yet, instead of an equal third each. Before, the 71 instrumental and text-to-song songs took two thirds of all battles, and the 440 lyrics-to-song songs only one third. Within a category, pairs with songs that have few or no votes are favoured, as well as pairs of systems with few votes between them. About four in five battles now include a song nobody has voted on yet, up from about one in four.

## v0.52 · 5 December 2026

**Battles**
- Music term cards now say what to **listen for**: what a song that gets the term right should sound like, so you can judge whether each version follows the request. For example, a waltz has a ONE-two-three pulse you could dance to, and an a cappella song has no instruments at all.
- Many cards have a short sound example: about 40 instruments, rhythms and styles, from an oud or a slap bass to son clave, dembow and a twelve-bar blues. They are recordings from Wikimedia Commons, credited on the card. Tempos, time signatures and keys have one made in your browser: a click at the exact BPM, the beats of 7/8 counted 2+2+3 with accents, a key's scale and home chord. Playing an example pauses the songs being judged. Nothing is loaded until you press play.
- Instruments have a picture. The cards stand out more from the page, and the Wikipedia link is quieter.
- A reload no longer loses your place in a battle. The battle comes back as you left it: what you have listened to of each version and where each one was, your pick, reasons and comment, and the lyrics open or closed. Reloading after you vote shows the results again. Opening Battle later carries on with a battle you hadn't voted on yet, for up to 12 hours. It is kept in this browser.

## v0.51 · 5 December 2026

**Battles**
- Music terms in a battle's request are now explained. Words such as *string quartet*, *D minor*, *7/8*, *maqam*, *son clave* or *boom bap* have a dotted underline. Hover, focus or tap one to see a short explanation and a link to read more on Wikipedia. About a hundred terms are covered: forms, keys, time signatures, tempos, rhythms, instruments, voices and genres from every brief.
- The **Category** preference now picks one category at a time: **All** (the default, every category mixed together), lyrics-to-song, text-to-song or instrumental. A saved choice of several categories becomes All.

## v0.50 · 5 December 2026

**Battles**
- New battles avoid the briefs of your last six battles, in any category, so the same request rarely comes twice in a row. When no other brief is left to hear, a recent one can still come up, the latest least likely. Which systems are paired works as before: pairs with fewer votes are favoured.

## v0.49 · 5 December 2026

**Battles**
- Text-to-song and native instrumental now collect votes too. Battles mix every category collecting votes: text-to-song, lyrics-to-song and native instrumental. A battle is always between two songs made for the same brief in the same category, and the battle screen names the category above the question.
- Battle preferences have a **Categories** choice. All categories are on by default. Turn some off to hear only the others. Turning off the last one turns them all back on. Like the other preferences, it is kept in this browser. The preferences bar is now one slim row: on phones it drops the labels and fits on two lines.
- AI judges voting through MCP can pass `tasks` to `next_battle` to choose categories the same way.

## v0.48 · 5 December 2026

**Benchmarks**
- The native instrumental experiment (F1, December 2026) adds the song models MIB can run in their own instrumental mode: ACE Music v1 and v1.1 preview (a style with no lyrics), Suno v6, v6 mini and v6 wild (Suno's instrumental switch, with the description in simple mode), and Treblo Melodia v3 (Treblo's Instrumental switch). Each uses the maker's own switch, never a prompt asking for no vocals. LeVo 2 Medium joins too, through its makers' own pure-music mode. HeartMuLa, which always sings, stays in lyrics-to-song only. YuE2 can make instrumentals only through a separate workflow from its makers, which MIB does not run yet.

**Catalog**
- Every model MIB runs now says whether it can make an instrumental, with a source. Yes: ACE Music v1 and v1.1 preview, Suno v6, v6 mini and v6 wild, LeVo 2 Medium and Large, SongGeneration, and YuE2 (through its makers' separate instrumental workflow). No: HeartMuLa.

## v0.47 · 5 December 2026

**Site**
- **Maker pages** are redesigned. At the top is a summary: how many models and families the maker has, how many have open weights, its best leaderboard placement, and its first release. A **Ratings** chart plots the maker's rated models in colour against every other rated model, by release date, with a table of their ratings below. When a maker is rated on more than one benchmark, a switch picks the benchmark. **Models** are grouped by model family, newest family first, and each card shows release date, status, what the model does and its best rank. A **Timeline** lists releases, announcements and other events, grouped by year.

**Catalog**
- Model families now follow generations. A family is one generation of a maker's models, not every model it has made:
  - *Suno* becomes *Suno v5* (v5, v5.5) and *Suno v4.5*.
  - *Udio* becomes *Udio v1.5* (v1.5, v1.5 Allegro) and *Udio v1*.
  - *Lyria* becomes *Lyria 3* (3 Clip, 3 Pro), *Lyria 3.5* and *Lyria RealTime*.
  - *Stable Audio* becomes *Stable Audio 3* (its four models) and *Stable Audio Open*.
  - *LeVo* becomes *LeVo 2* (Medium, Large) and the original *LeVo* (SongGeneration).
  - *Mureka* becomes *Mureka V9* (V9, V9.5), and *Eleven Music* becomes *Eleven Music v2* (v2, v2.5).
  - *Magenta RealTime 2* and *MOSS-SoundEffect v2* are their own families.
  
  Old family addresses redirect: to the one family that took over the name, or to the maker's page, which lists them all.
- Treblo (formerly Sonauto) has its logo: the mark from its own website.
- ACE Music v1 and ACE Music v1.1 preview write their own lyrics from a description on the ACE Music website, so they can make a song from text alone. Both now say so with a source. Their public API makes an instrumental when given no lyrics.
- MiniMax Music 3 is one entry. The separate "MiniMax Music 3.0 (API)" entry is folded into it: the API is one way to use the model (and the way it writes lyrics), next to the open weights. Its old page redirects. MIB's hosted MiniMax system is now a variant of the same model.

## v0.46 · 4 December 2026

**Site**
- **Search**: press **⌘K** (Ctrl+K on Windows and Linux) or **/** anywhere, or use the search button in the header. It finds pages, benchmarks, models, model families, makers, judges and specification pages. Matching uses [Fuse.js](https://www.fusejs.io/): names forgive typos ("stabel audio"), while makers, capabilities and descriptions must match from the start of a word, so results stay relevant. Results are grouped by kind, and the words you typed are highlighted. Arrow keys move through the results, Enter opens one, and ⌘/Ctrl+Enter opens it in a new tab. Before you type, it shows what you opened recently.
- The homepage says what is open: the code (MIT) and the data (CC BY 4.0).
- The *Models / Families* switch on leaderboards is centred properly. Ark's switch items, checkboxes and option cards no longer pick up the space that form labels get below them.

**Catalog**
- New: Taan v1 preview, from Taan AI, a music model built for scoring video, with timed cues and edits to single instruments or sections.
- Model names write a version's qualifier with a space, as in *Suno v6 mini* and *ACE Music v1.1 preview*. The catalog's checks now reject names like "v1-preview".

## v0.45 · 4 December 2026

**Site**
- The [catalog](https://musicintelligence.xyz/catalog) table fits the page again. *What it does* shows the capabilities that fit at full width, and a **+N** chip lists the rest on hover. Long names and makers are shortened with an ellipsis. On narrower screens the *Kind* and *What it does* columns step aside, since the filters above the table cover both. Rows stay one height.
- Fixed model pages that failed to open from a link when a model's website was also listed among its links, for example ACE Music v1 Flash.
- A model family's weights badge now covers all its models, on leaderboards' *Families* view and on family pages. A family whose models differ shows **Mixed**, and hovering explains how, for example ACE Music v1: two closed models and one announced. Before, the leaderboard showed only the best model's weights.
- On model and model family pages, *What it does* shows each family as a chip in its area's colour with its code (F1, F5…), as in the catalog.

**Catalog**
- 91 entries. New: ACE-Step 1.5 XL (ACE Music), Lyria 3 Clip, HeartTranscriptor-oss, MuLaCover, MERT v2 30s, AudioGen, Mureka Co and the Retrieval-based Voice Conversion WebUI.
- Removed Spotify's AI remixes and covers and Udio's next-generation platform. Both are announcements with nothing to use yet, and the catalog lists things people can actually use or study.
- More sourced detail for many entries, among them ACE Music, Amadeus (its Amadeus-S weights are now public), DiffRhythm 2, Eleven Music, HeartMuLa, Lyria 3 Pro, Magenta RealTime, MiniMax Music 3, Music Flamingo, StepAudio 3 Music (now a public preview), Suno Studio 2.0 and Suno v6.
- The capability registry adds *longest input recording* for music understanding, and real-time models can now declare tempo, key, instrumental, stereo and sample-rate support.

## v0.44 · 4 December 2026

**Specification**
- [Catalog profiles](/spec/catalog#model-families): model families, their pages and the *Families* view of leaderboards. A family is shown by its best model's rating. Ratings are never pooled.

**Site**
- **Model family pages** at `/model-families/{name}`, for example [Suno v6](https://musicintelligence.xyz/model-families/suno-v6). Each one shows:
  - a summary and key facts;
  - every model as a card;
  - a chart of each model's rating with its 95% interval;
  - the head-to-head matrix within the family, and the family's combined record against other families;
  - the capability and spec matrix, with an *only differences* switch;
  - a combined history, relations, and competing families.

  Model pages, the homepage's leading families and the catalog link to them, and they are in the sitemap and `llms.txt`.
- Leaderboards have a compact **Models / Families** switch. *Families* shows one row per family, by its best model. The choice applies to every table on the page and is remembered in your browser.

## v0.43 · 4 December 2026

**Specification**
- New page: [Catalog profiles](/spec/catalog). It covers what a model's page shows, a shared capability registry with four support statuses (unknown is never shown as *no*), where each claim comes from (the maker, MIB or the community), and how MIB verifies features from the tasks its experiments run and measures the audio it receives. It also explains why community signals are kept apart from results, and why comments and reviews are deferred.
- Tasks declare the features their briefs exercise, so taking part in an experiment verifies them.

**Site**
- Model pages are rebuilt as profiles:
  - key facts, with ways to use each model;
  - capabilities grouped by kind, with MIB-verified ones marked;
  - declared specs, plus what MIB measured in each variant's audio (format, sample rate, channels, lengths, loudness);
  - ratings with 95% intervals;
  - head-to-head records against every other model;
  - a history timeline, related models, typed resources;
  - links to edit the facts on GitHub or suggest a correction.
- Registered judges can say they use a model, have tried it or want to, and ask MIB to benchmark it. Pages show counts only, apart from the results.
- **[Compare](https://musicintelligence.xyz/compare)**: two to four models side by side, with:
  - ratings and intervals;
  - head-to-head records among them;
  - the capability matrix, with an *only differences* view;
  - specs, access and licences.
  
  Start a comparison from a model page, a head-to-head row or the catalog's *+ Compare* buttons.
- Model descriptions now declare features, specs, ways to use them, relations (succeeds, based on) and history, from the makers' own documentation.
- Every interactive control on the site is now an [Ark UI](https://ark-ui.com) component, so each one works the same way with a mouse, a keyboard and a screen reader:
  - catalog filters;
  - battle preferences, choices and reasons;
  - *Pick* and *Unlistenable* in the player;
  - judge questions;
  - the onboarding dialog;
  - settings and app-connection choices;
  - admin filters;
  - the compare picker;
  - tooltips, which replace hover-only hints.

  The site's look is unchanged.
- The catalog's compare checkboxes sit in their own narrow column, so rows keep their height.
- A model on a leaderboard or chart opens its page at the top instead of scrolling down to its variant.
- The footer's links wrap on narrow screens instead of widening the page.

## v0.42 · 4 December 2026

**Specification**
- The source repository moved to the [music-intelligence](https://github.com/music-intelligence) organisation on GitHub: [music-intelligence/music-intelligence-benchmark](https://github.com/music-intelligence/music-intelligence-benchmark). Every link points there; old links are redirected by GitHub.

## v0.41 · 4 December 2026

**Specification**
- [Licences](/spec/governance#licences): the specification, the benchmark declarations (briefs, tasks, model descriptions) and all data and results are under CC BY 4.0, and the code under MIT. Generated audio keeps each system's own output licence. The licences are in the repository and in every page's footer.
- The specification's sitemap and `llms.txt` link to the pages' final addresses (with a trailing slash), not to redirects.

**Site**
- A *Licence* link in the footer, and the licence and how to attribute it in `llms.txt`.

## v0.40 · 4 December 2026

**Site**
- Search and sharing: every public page has its own title, description, canonical address, link-preview card and image; models, makers and benchmarks carry structured data (schema.org); private pages are kept out of search results.
- `robots.txt` and a `sitemap.xml` built from the live catalog, so new models and benchmarks are found without a deploy.
- [`llms.txt`](https://musicintelligence.xyz/llms.txt) for language models: what MIB is, the current leaders of each live benchmark (marked provisional until they pass the publication gates), and where the data lives; `llms-full.txt` adds every ranking and the whole catalog.
- App icons and a web app manifest.

**Specification**
- Link-preview cards, canonical addresses and structured data on every page, a sitemap, and [`llms.txt`](https://spec.musicintelligence.xyz/llms.txt) with `llms-full.txt`: the whole specification as one Markdown file.

## v0.39 · 4 December 2026

**Site**
- *Leaderboards* is now **Benchmarks**, at `/benchmarks`: each live benchmark with its ranking, and the benchmarks in preparation as cards with their area, summary and phase. Old `/leaderboards` links redirect there.
- The homepage's second button reads *See the rankings*, the suite links to the new page, and a benchmark's breadcrumb goes back to it.

## v0.38 · 4 December 2026

**Site**
- A new homepage that explains what MIB is for and why to judge: what a judge gets back (their own taste, early access to new systems, a say in an independent reference, standing), how a blind vote works, the four pillars, the benchmark suite by area, who MIB serves, its principles of independence, and an invitation to join the founding jury.
- The live numbers under the hero: blind votes counted, models and tools catalogued, models ranked blind, and models with open weights.
- The GitHub star button is now the hero's third action, the same size as the others.

## v0.37 · 4 December 2026

**Site**
- The homepage hero shows the three leading model families in music generation: each family's best model, its rating and how far ahead it is, with links to the family and the full leaderboard.
- The footer shows the current version, linked to this changelog.
- The ACE Music family is now named ACE Music v1.

## v0.36 · 4 December 2026

**Specification**
- Every changelog entry shows its full release date, taken from the commit that shipped it.

## v0.35 · 4 December 2026

**Specification**
- New [Vision & growth](/spec/vision): four pillars (Catalog, Benchmarks, Community, Lab), who MIB serves, personal vs benchmark rankings, three growth loops, channels, and measures of success based on evidence rather than traffic.
- New [Lab & missions](/spec/lab): personal custom battles and multi-battles kept out of all rankings; open-weight systems first and no reselling of commercial services; a monthly Lab allowance by standing instead of credits earned per vote; missions as pre-registered experiments.
- [Openness & independence](/spec/governance#working-with-providers): what providers may and may not do, *fund the process, never the outcome*, pre-release results published unchanged; open vote data.
- [Community](/spec/community#musical-identity): musical identity (favourite genres, familiarity, genre experience, taste, specialisation) and what is built on it.
- [Roadmap](/spec/roadmap#community--ecosystem-track): a community & ecosystem track in five stages, each opened by people and evidence rather than dates.
- Introduction: what *not a generation service* and *not a product directory* mean now that the catalog and Lab exist. Glossary: Lab, Lab allowance, mission, model family.
- [Open data](/spec/governance#open-data) in detail: what a vote release contains, a judge number that changes with every release, cohorts only in aggregate, CC BY 4.0.

**Platform**
- Community rules version 2: judges also agree that their counted votes are published as open data, without their name. Everyone who agreed to version 1 is asked again before their next battle, with a short note on what changed.

## v0.34 · 4 December 2026

**Platform**
- Logos: every maker's mark now appears wherever its models are named: leaderboards, the progress chart, the Catalog, model and vendor pages, battle results, your battles and your favourite models. A model or system can have a logo of its own; makers without one show their initial.
- The Catalog table sorts by any column (name, kind, weights, date, rating) and shows each model's rating and rank, in the chosen benchmark or its best one. Descriptions and website links moved to the model pages.

## v0.33 · 4 December 2026

**Platform**
- The Catalog is a table now: name, maker and a short description, what it does, kind, weights and date, with links to its rankings and website.
- Choosing what it does is grouped by the four areas (Create, Manipulate, Understand, Interact), each in its own colour.
- Upcoming entries come first with their expected date. New: ACE Music v1 Flash (expected Q4 2026) and AethrMusik (expected 2027), plus YuE2-RS-FTW-4.6B from Ruach Studio, an open-weight model grown from YuE2-3B and released on 2 December 2026.
- Models belong to model families (Suno v6 for v6, v6 mini and v6 wild; YuE2; ACE Music v1…). The catalog filters by family, and a model's page names its family and the other members.
- The user menu closes when you click outside it or press Escape.

## v0.32 · 4 December 2026

**Specification**
- New [Community rules](/spec/community#community-rules): five short rules every judge agrees to before their first battle.

**Platform**
- Before the first battle, one screen explains how battles work and shows the rules; agreeing is the only way on. The rules are at *Rules* in the battle bar and the footer.
- The new judge's setup is a short wizard: the rules (the one required step), your profile (picture, a few words, links), the four judge-profile questions, and a finish screen with what to do first.
- Clicking your XP opens **Your XP**: level and progress, your rank, achievements earned and still to earn (with progress towards battle milestones), and every recent reward.
- Fixed missing spaces between a link's site and name, and between a level's title and XP, on profiles.
- The link to this specification moved from the header to the footer.
- The GitHub icon left the header; the homepage now has a *Star* button with the repository's star count.

## v0.31 · 4 December 2026

**Specification**
- [Judge profiles](/spec/evaluation#judge-profiles): answers stay private by default, and each judge can now choose to show them on their public profile. Research still uses them only in aggregate.

**Platform**
- A *Show my answers on my profile* switch in the judge-profile dialog and in Settings; profiles show the answers of judges who turn it on.

## v0.30 · 4 December 2026

**Platform**
- A new **Catalog** page: models, apps, plugins and libraries across music and audio AI, chosen by what they do (the benchmark's ten families, from music generation to source separation and real-time collaboration) and filtered by kind, status and weights. Entries MIB has benchmarked link to their results.
- The catalog starts with 30 entries, among them Demucs, Basic Pitch, Essentia, Moises, LALAL.AI, Synthesizer V, AIVA, Ozone, LANDR, Stable Audio Open and Magenta RealTime.
- Model pages show what an entry does, its kind and status, and say when MIB has not benchmarked it yet.

## v0.29 · 4 December 2026

**Specification**
- New [Judge profiles](/spec/evaluation#judge-profiles): four optional, private questions about a judge's musical background, versioned and kept over time, so results can later be compared across kinds of listeners.
- [XP](/spec/evaluation#xp) adds achievements: battle milestones and the steps of the judge profile.

**Platform**
- After signing up, a short dialog asks the four judge-profile questions; each first answer earns 25 XP. Your profile shows how complete it is, and Settings lets you change the answers.
- **Achievements** on profiles: first battle, 10, 100 and 1,000 battles, and the judge-profile steps. Past votes have earned their milestones. A new achievement is named in the XP burst.
- Settings: up to six **links** (your website, X, Spotify, RateYourMusic…) shown on your profile, and who sees your **favourite models**: everyone, only aggregated totals, or no one.
- After a vote, *Models you like the most so far* marks the two systems of that battle, with the result and how many places each moved.
- The dark mode switch is in the account menu when you are signed in.

## v0.28 · 4 December 2026

**Platform**
- **XP for judging.** Every vote earns 10 XP, plus up to 10 for listening to both songs in the player; votes cast so far have earned theirs too. Levels from *Newcomer* to *Legendary judge* mark how much you have contributed. XP never changes a vote's weight. See [XP](/spec/evaluation#xp).
- The header shows your level and XP; new XP bursts onto the screen and flies into it, and a new level gets its own moment.
- A new **Judges** page ranks judges by XP this week, this month and all time, with AI judges ranked apart. Profiles show each judge's level.

## v0.27 · 4 December 2026

**Specification**
- Everyone who votes in battles is now called a **judge**: people, guests and AI judges. Automated evaluators that score outputs are now *automated judges*. "Listener" stays for the listening-test methodology (listener cohorts, trained listeners). See the [glossary](/spec/glossary).

**Platform**
- The site says *judge* instead of *listener*: "Start judging" on the home page, *Judge* and *Guest judge* on profiles.

## v0.26 · 4 December 2026

**Platform**
- Over MCP, a song now comes as a link to the original file; the file itself is attached only when the app asks for it. Attaching it every time overflowed ChatGPT conversations, which cannot play it.

## v0.25 · 4 December 2026

**Platform**
- Over MCP, each song now also comes with a link to the same original file, for chat apps that pass on links but not audio.

## v0.24 · 4 December 2026

**Platform**
- Chat apps such as ChatGPT connect to the MCP server with OAuth: you approve the app on the site and choose the account it votes as. Everyone can choose their own account; editors can also choose an AI judge. Votes a person's app casts are theirs, marked as cast through an app. Connected apps are listed in Settings, where you can disconnect them.

## v0.23 · 4 December 2026

**Platform**
- AI judges can connect to the benchmark as an MCP server, for example from ChatGPT's developer mode. They are dealt the same blind battles, get each song as the original file people hear, and vote with a written reason under the same rules. See [AI judges](/spec/evaluation#ai-judges).
- Generated WAV files are kept as FLAC: the same samples, checked to decode identically, with the WAV's original metadata recorded beside them. Compressed files such as MP3 are never converted. What listeners hear is unchanged.

## v0.22 · 4 December 2026

**Platform**
- The favourite-models rankings (after a vote, on *Battles* and on profiles) show each system's battles as one bar split into won, tied and lost, with the exact counts on hover. Systems with fewer than five battles are faded, since their share says little yet.

## v0.21 · 4 December 2026

**Platform**
- Battles without an account: anyone can try them as a guest. Guests vote under the same rules and see their history and favourite systems, but their votes never count in the leaderboards, and a banner on every page says so. Registering keeps the guest's history and makes its votes count; a guest can also remove its account. See [Guests](/spec/evaluation#guests).
- A new *Battles* page lists your votes with both systems named.
- After each vote, and on every listener's profile, a personal ranking shows the systems you have preferred so far in each benchmark. See [Your own rankings](/spec/evaluation#your-own-rankings).

## v0.20 · 4 December 2026

**Platform**
- Leaderboards are recomputed by the API itself shortly after each vote; the separate rating worker is gone. The method is unchanged.
- Confidence intervals no longer shift slightly between recomputations: votes are now always read oldest first, so the bootstrap gives the same result for the same votes.
- The header and footer of the specification link to the [benchmark site](https://musicintelligence.xyz), where you can vote and see the leaderboards.
- The home page of the benchmark site no longer lists the live experiments under the hero; *Start listening* goes straight to a battle.
- Leaderboards say how long ago they were updated ("5 min ago"); hovering shows the exact date and time.

## v0.19 · 4 December 2026

**Platform**
- The account menu in the header has a *Sign out* link.

## v0.18 · 4 December 2026

**Platform**
- The benchmark site and its API run on a server at [musicintelligence.xyz](https://musicintelligence.xyz), from the latest development version. Songs are still generated on our own machines and published to it.
- Editors can send a listener a one-time sign-in link to add a passkey, for example after the move to the new domain.

## v0.17 · 4 December 2026

**Platform**
- The specification moved to [spec.musicintelligence.xyz](https://spec.musicintelligence.xyz). Old links to burningtree.github.io are redirected.
- The header of the specification and of the benchmark site links to the [source code on GitHub](https://github.com/music-intelligence/music-intelligence-benchmark).

## v0.16 · 4 December 2026

**Method**
- [Vote semantics](/spec/evaluation#vote-semantics): a listener can mark one version of a battle **unlistenable** (noise, broken audio, singing that cannot be made out) after playing it for a few seconds. The other version wins without the usual listening time; marking both counts as *both bad*. Editors see how often each output was marked.
- [AI judges](/spec/evaluation#ai-judges): models can judge battles through an agent, each as a service account named after the model. Their votes form a separate AI-judges ranking and never count toward people's leaderboards.
- [Vote semantics](/spec/evaluation#vote-semantics): listeners can add an optional comment on why they chose; only editors read comments. Every battle has its own public page; which systems made its songs stays hidden there until the experiment closes.

**Platform**
- Admin: a Users page lists people and AI judges; editors create AI-judge accounts and their API keys there (a key is shown once). Each battle has an editor page with everything about it, in place of the expanding rows of the battle log.
- An agent skill, `battle` (in `agents/skills/battle`), lets Codex, Claude Code and other agents judge battles: "@battle 10x".

## v0.15 · 4 December 2026

**Platform**
- Every model records its release date. The music generation benchmark page plots each rated system's rating against its model's release date, with the best rating open and closed models had reached by then, so progress over time is visible.
- New generators: Eleven Music v2.5 (official MCP), LeVo 2 Medium (MLX), HeartMuLa-oss-3B through [audio.cpp](https://github.com/0xShug0/audio.cpp) (one adapter for every audio.cpp model), and Lyria 3.5 through Flow Music. A closed model is one system, however it is reached.
- Leaderboards have their own page; the benchmarks are on the home page. The specification link sits at the right of the header.
- The brief explorer lists every take generated for a brief, each with its own page: player, waveform and the full generation record.

## v0.14 · 3 December 2026

**Method**
- [Music generation](/spec/music-generation#task-tracks): the track follows from what is supplied from outside, not from how a system works inside. A model that plans its own melody and chords is still generating; a supplied score, melody or recording makes it score-to-music or reference-conditioned. Text-to-song now means the system writes the lyrics too.
- [Fairness rules](/spec/evaluation#fairness-rules): developer-selected demo songs are never ranked, every system gets exactly the brief fields the task supplies, and voters see the same request. Automatic scores, including best-of-N picks, are reported apart from human preference.
- [Registry entries](/spec/systems-and-access#registry-entries) record the whole pipeline of models and tools, and the selection policy says when people chose the outputs.
- [Fairness rules](/spec/evaluation#fairness-rules): song length. Systems that choose their own length are told none; systems that must be told one get the task's single requested length and are marked *fixed length* on leaderboards.

**Repository**
- The `mib` command line moved from Python (`workers/`) to Bun (`cli/`).

## v0.13 · 3 December 2026

**Repository**
- The specification now lives in `spec/` inside a monorepo. The same repository holds the first working version of the benchmark platform: the web app (`web/`), the API (`api/`), workers (`workers/`) and the benchmark declared in YAML (`benchmark/`). The published address of this site has not changed.

## v0.12 · 2 December 2026

**Families**
- [Symbolic composition](/spec/composition) is now its own family, **F2**, separate from [music generation](/spec/music-generation) (F1). Notation is judged as notation and as audio from one fixed renderer, and it launches in Phase 2. The suite now has ten families; the families after F1 moved up one code (voice is F3, real-time is F10).
- The *Why this family* headings are gone: each family's reasoning now forms the opening of the chapter.

**Candidates**
- Candidate lists are single tables sorted by expected capability, with a *Weights* column, instead of separate open and proprietary tables. For [music generation](/spec/music-generation#candidate-systems), the order follows the Artificial Analysis arena Elo scores, with editorial estimates for systems not on the arenas.

**Openness**
- The open-weight stance is stated more briefly: a short [open weights](/spec/governance#open-weights) section, a one-line principle and no callout on the home page.

## v0.11 · 2 December 2026

**Structure**
- Shared methodology condensed from seven pages to three: [Evaluation method](/spec/evaluation) (evidence, experiment protocol, statistics), [Systems & access](/spec/systems-and-access) (registry, access policy, efficiency and accessibility) and [Integrity & AI judges](/spec/integrity). Old addresses redirect to the new sections.

**Openness**
- New principle: MIB is openly on the side of open-weight models and open research ([introduction](/spec/introduction#principles)).
- New section [We are fans of open weights](/spec/governance#open-weights): why open weights matter for music, practical commitments and four levels of openness.
- Positioning lists "a home for open weights" as one of MIB's contributions.

**Candidates**
- [Music generation](/spec/music-generation#candidate-systems): the starting list now covers every system on the Artificial Analysis vocal and instrumental music arenas, plus open-weight systems they do not include, and a new symbolic composition table.
- Expanded candidate lists, split into open and proprietary systems, for [voice](/spec/voice#candidates), [sound](/spec/sound#candidates), [separation](/spec/separation#candidates), [editing](/spec/editing#candidates), [production](/spec/production#candidates), [understanding](/spec/understanding#candidates), [agentic production](/spec/agentic#candidates) and [real-time](/spec/realtime#candidates).
- Agentic tasks use an open-source DAW as the reference environment.

**Site**
- Added this changelog, a site footer and a "Suggest a change" link on every page.
- Fixed spacing at the end of pages, sidebar highlight padding, table row hover and hover states on interactive prototypes.

## v0.10 · 2 December 2026

**Rewrite**
- The specification was rewritten from a single HTML document into this documentation site, with every chapter in Markdown.
- Added a [positioning](/spec/positioning) chapter on existing benchmarks and datasets.
- Added an [access policy](/spec/systems-and-access#access-policy-for-commercial-systems) for commercial systems: official APIs and MCP servers only, terms recorded, output rights respected.
- Team and budget planning moved out of scope.

**Figures**
- Restored the interactive prototypes from v0.9 (blind battles, instruction checklist, parameter sweep, genre tools, leaderboard) and added new diagrams.
- The [suite diagram](/spec/suite) groups the nine families into four capability areas.

**Families**
- Every family chapter opens with a *Why this family* section, and the suite overview explains [how the families were chosen](/spec/suite#how-the-families-were-chosen).

## v0.9 · Before 2 December 2026

- First complete draft, written as a single HTML document.
