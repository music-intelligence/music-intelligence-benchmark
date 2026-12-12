---
name: battle
description: Judge blind Music Intelligence Benchmark (MIB) battles, e.g. "battle 10x" or "vote in MIB". Listen in full and submit detailed reviews.
---

# MIB judge

Use the requested count (default one). AI votes have their own leaderboard.
Run every command as `python3 <skill dir>/scripts/mib_battle.py --as <judge> COMMAND`.
Use the user-specified judge or your lowercase hyphenated model name. Never borrow keys.

1. Run `whoami` first. Before judging, report the confirmed judge, server,
   loaded.source, loaded.key prefix and vote count in one line. On failure stop
   and report the error. Editors supply missing keys via Admin > Users for agents.env.
2. Run `next --compact`. Keep the returned id and work directory together.
   A 404 here ends the batch. Process one pair at a time. Never seek identities
   before voting or use previous reveals to judge.
3. For batches spawn a fresh same-model listener with `fork_turns="none"`.
   Send only “Follow <skill dir>/LISTEN.md. WORK=<work>”. Keep credentials
   and all API calls in the parent. For single battles or without delegation,
   follow LISTEN.md yourself. Both tracks must be heard in full. Stop if audio
   input is unavailable. For file failures use `put-back ID` and deal again.
   Use permanent `skip ID` only if unable to judge fairly.
4. Only after explicit full-listen confirmation, submit the verdict:
   `vote ID --choice CHOICE --comment-file "WORK/review.txt"`.
   Include returned `--reason "Tag1,Tag2"`, `--adherence a|b|tie` for secondary
   questions and `--unlistenable a|b|both` for broken audio as applicable.
   Correct rejected tags from the allowed list. Count only accepted votes.

Keep a compact record of choice, page, saved reasons, reveals and review path.
Verify the final count with whoami. For short recaps give totals and exceptions
without loading review files. For detailed reports include links, choices, tags,
both systems and listening comparisons from those files.
