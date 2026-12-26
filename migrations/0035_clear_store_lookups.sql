-- Cached store answers now also hold the customer's id and the store's admin address. They last a day at most, so they are read again.
DELETE FROM store_lookups;
