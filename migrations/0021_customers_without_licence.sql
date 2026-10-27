-- A customer's licences now come from the connected stores, looked up live
-- (store_lookups, 0020), so the placeholder column nothing filled goes.
ALTER TABLE customers DROP COLUMN licence;
