-- A conversation is rated once. Two submits of the rating form at the same moment
-- (a double click, a mail program and the customer) both passed the "already rated?"
-- check and recorded two ratings. This unique index makes the second insert a no-op
-- (domain/thread.ts → addRatingEvent inserts with ON CONFLICT DO NOTHING).
--
-- A ticket already rated twice keeps its newest rating, the one every report read.

DELETE FROM messages
 WHERE event = 'rated'
   AND id NOT IN (
     SELECT id FROM (
       SELECT id, ROW_NUMBER() OVER (PARTITION BY ticket_id ORDER BY created_at DESC, rowid DESC) AS newest_first
         FROM messages
        WHERE event = 'rated'
     )
      WHERE newest_first = 1
   );
CREATE UNIQUE INDEX messages_one_rating ON messages (ticket_id) WHERE event = 'rated';
