-- The address a self-hosted install was set up on, saved by first-run setup (domain/install.ts).
-- While wrangler.jsonc leaves APP_URL empty, every link that leaves the install starts here
-- (lib/app-url.ts). Saved once and never from a later request. One row at most.
CREATE TABLE install_address (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  origin TEXT NOT NULL,
  saved_at TEXT NOT NULL
);
