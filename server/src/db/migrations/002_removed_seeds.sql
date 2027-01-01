-- Starter campuses and missions an admin has deleted, so the seed does not bring them back at the next start.
CREATE TABLE removed_seeds (
  id text PRIMARY KEY,
  removed_at timestamptz NOT NULL DEFAULT now()
);
