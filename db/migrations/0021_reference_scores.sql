-- Reference-scored results (F8 and later): accuracy against an answer key, not ratings.
-- One row per experiment and system, written by `mib score`. The answers themselves stay
-- with the generated items (generation/<experiment>/answers); results holds the summary:
-- accuracy with a 95% interval per condition, the symbolic-audio gap and the tool uplift.
CREATE TABLE reference_scores (
  experiment_id text NOT NULL REFERENCES experiments(id) ON DELETE CASCADE,
  system_id     text NOT NULL REFERENCES systems(id) ON DELETE CASCADE,
  results       jsonb NOT NULL,
  computed_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (experiment_id, system_id)
);
