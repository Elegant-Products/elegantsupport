-- The address a customer's email came from, when it isn't the ticket customer's own:
-- someone else on the thread answering, or a forged sender. The message stays in the
-- ticket, and the thread says who really sent it (domain/customer-messages.ts). Null
-- for every other message.

ALTER TABLE messages ADD COLUMN sender_email TEXT;
