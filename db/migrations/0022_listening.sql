-- What a person actually played of each song in a battle, sent with the vote by
-- the web player: per track ("a", "b", and "mix" for the song or score played
-- beside them), the merged stretches heard ("heard": [[from, to], …] in seconds)
-- and every stretch in the order it was played ("trail": [[from, to, at], …],
-- at = when it started, Unix ms), which shows seeks, replays and side switches.
-- Editors only. Null for older votes and for AI judges (they listen outside any player).
ALTER TABLE battles ADD COLUMN listening jsonb;
