# Parked systems

Systems taken out of the benchmark for now. Nothing here is loaded: `mib validate`
and `mib sync` read only `benchmark/systems/`, so these are in no experiment, on no
page and dealt in no battle. Their generated audio stays on disk under
`generation/<experiment>/<system>/`.

To bring one back, move its file back under `benchmark/systems/` and uncomment its
line in each experiment (the lines marked `parked`), then `mib validate` and `mib sync`.

A run's `plan` drops manifest entries of systems that are no longer in an experiment.
So the finished takes of a parked system are also listed in
`generation/<experiment>/<system>/parked-manifest.yaml`. When restoring, run `mib plan
<experiment>`, then copy those entries over the new `todo` ones in the experiment's
`manifest.yaml`, before generating anything. Otherwise those takes count as not done
and are made again over the files on disk.

| System | Parked | Why |
| --- | --- | --- |
| `ace-music/v1-flash-mlx-4bit` | 11 Dec 2026 | ACE Music v1 Flash runs at 8 bits (`ace-music/v1-flash-mlx-8bit`) for now |
| `minimax/music3-mlx-4bit` | 11 Dec 2026 | MiniMax Music 3 runs as Q8_0 and BF16 for now |
