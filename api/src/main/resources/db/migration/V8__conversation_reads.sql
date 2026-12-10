-- How far each person has read in each conversation, for unread badges (PRD-6). See docs/erd.md.
-- A message ID rather than a time, because two messages can share a timestamp. A message is unread for
-- someone when the other person sent it and its ID is above their last_read_message_id (or they have no row).
CREATE TABLE conversation_reads (
    conversation_id      BIGINT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
    user_id              BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    last_read_message_id BIGINT NOT NULL,
    PRIMARY KEY (conversation_id, user_id)
);

-- Messages sent before unread badges existed count as read, so nobody opens the app to a pile of old
-- "new" messages. Both people in each conversation are marked read up to its newest message.
INSERT INTO conversation_reads (conversation_id, user_id, last_read_message_id)
SELECT c.id, c.requester_id, MAX(m.id)
FROM conversations c
JOIN messages m ON m.conversation_id = c.id
GROUP BY c.id, c.requester_id;

INSERT INTO conversation_reads (conversation_id, user_id, last_read_message_id)
SELECT c.id, l.owner_id, MAX(m.id)
FROM conversations c
JOIN item_listings l ON l.id = c.item_listing_id
JOIN messages m ON m.conversation_id = c.id
GROUP BY c.id, l.owner_id;
