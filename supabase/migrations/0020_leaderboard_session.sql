-- One row per game session: a later save from the same page visit updates it instead of adding a row.
alter table public.leaderboard add column session uuid unique;
