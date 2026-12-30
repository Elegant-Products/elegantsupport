-- A website form emails from the site's own address with the visitor in Reply-To. Its ticket
-- now belongs to the visitor, whose address was only typed, so it isn't confirmed.
ALTER TABLE tickets ADD COLUMN customer_from_reply_to INTEGER NOT NULL DEFAULT 0;
