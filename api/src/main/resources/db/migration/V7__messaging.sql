-- Messaging for PRD-6. See docs/erd.md and the conversation routes in docs/openapi.yaml.
--
-- A conversation is always between the person asking (requester_id) and the listing's owner, so those two
-- columns name both people and no participants table is needed. One person has at most one conversation per
-- listing. Deleting the listing, or either person's account, deletes the conversation and its messages.
CREATE TABLE conversations (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    item_listing_id BIGINT NOT NULL REFERENCES item_listings (id) ON DELETE CASCADE,
    requester_id    BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at      TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT uq_conversations_item_requester UNIQUE (item_listing_id, requester_id)
);

CREATE INDEX idx_conversations_requester ON conversations (requester_id);

-- The API trims a message before checking it, so the check below only backs it up.
CREATE TABLE messages (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    conversation_id BIGINT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
    sender_id       BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    text            VARCHAR(1000) NOT NULL CHECK (CHAR_LENGTH(text) BETWEEN 1 AND 1000),
    sent_at         TIMESTAMP WITH TIME ZONE NOT NULL
);

-- Loads a conversation's messages in order, and finds its newest one for the inbox.
CREATE INDEX idx_messages_conversation_sent ON messages (conversation_id, sent_at, id);
