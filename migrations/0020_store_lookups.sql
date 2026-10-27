-- A customer's purchases, as a connected store (FluentCart…) answered for their email
-- (domain/stores.ts). A short cache, not a copy of the store: a row is used for ten
-- minutes, kept a day longer to show while the store can't be reached, then pruned.
CREATE TABLE store_lookups (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  -- Which connector answered, like "fluentcart".
  connector TEXT NOT NULL,
  -- The email looked up, lower-case.
  email TEXT NOT NULL,
  -- The StoreCustomerSnapshot (JSON). Licence keys are cut to their last four characters before it is stored.
  snapshot TEXT NOT NULL,
  fetched_at TEXT NOT NULL
);
CREATE UNIQUE INDEX store_lookups_email ON store_lookups (workspace_id, connector, email);
CREATE INDEX store_lookups_fetched ON store_lookups (fetched_at);
