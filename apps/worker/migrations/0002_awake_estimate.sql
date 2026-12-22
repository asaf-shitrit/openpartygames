-- How long a finished game kept its room's Durable Object busy (an estimate, see src/awake-meter.ts).
-- Both columns are nullable with no default, so the Worker still live when this runs keeps inserting.
--   both NULL                                  the game was recorded before this was measured
--   awake_partial = 1, awake_estimate_ms NULL  a restart lost part of the count, so there is no number
--   awake_partial = 0                          awake_estimate_ms covers the whole game

ALTER TABLE match_stats ADD COLUMN awake_estimate_ms INTEGER;
ALTER TABLE match_stats ADD COLUMN awake_partial INTEGER;
