-- Test accounts and listings. Flyway only reads this folder under the e2e profile (application-e2e.yaml),
-- so none of this reaches Supabase. It reruns whenever this file changes, and deleting the users first
-- clears their listings too, so a rerun doesn't duplicate anything.
DELETE FROM users WHERE email IN ('e2e-user@example.test', 'e2e-other@example.test');

-- Real GitHub user IDs are numbers, so these provider IDs can't match a real account.
INSERT INTO users (email, display_name, oauth_provider, oauth_provider_user_id) VALUES
    ('e2e-user@example.test', 'Test Otter', 'GITHUB', 'e2e-user'),
    ('e2e-other@example.test', 'Other Otter', 'GITHUB', 'e2e-other');

INSERT INTO item_listings
    (owner_id, building_id, listing_type, category, item_name, description, floor, latitude, longitude, last_seen_at, created_at)
SELECT u.id, b.id, v.listing_type, v.category, v.item_name, v.description, v.floor, v.latitude, v.longitude, now() - v.age, now() - v.age
FROM (VALUES
    ('e2e-user@example.test',  'Library',                         'LOST',  'PET',         'Grey tabby cat',    'Friendly, with a red collar.', 2,    36.65231, -121.79614, INTERVAL '20 minutes'),
    ('e2e-other@example.test', 'Dining Commons',                  'FOUND', 'KEYS',        'Car keys on lanyard', 'Handed in at the front desk.', 1,  36.65421, -121.79886, INTERVAL '3 hours'),
    ('e2e-other@example.test', 'Chapman Science Academic Center', 'LOST',  'ELECTRONICS', 'Silver laptop',     NULL,                           3,    36.65331, -121.79445, INTERVAL '2 days'),
    ('e2e-user@example.test',  'Aquatic Center',                  'FOUND', 'CLOTHING',    'Blue swim jacket',  NULL,                           NULL, 36.65151, -121.80742, INTERVAL '5 days'),
    ('e2e-other@example.test', 'Business Information and Technology', 'LOST', 'BOOKS',    'Statistics notebook', 'Green cover.',               NULL, 36.65240, -121.79726, INTERVAL '12 days'),
    ('e2e-other@example.test', 'Schoonover Dog Park',             'FOUND', 'PET',         'Green dog leash',   'Hanging on the gate.',         NULL, 36.66128, -121.76473, INTERVAL '20 days'),
    ('e2e-other@example.test', 'Student Center',                  'LOST',  'OTHER',       'Water bottle, no pin', 'Not sure exactly where.',   NULL, NULL,     NULL,       INTERVAL '40 days')
) AS v(email, building, listing_type, category, item_name, description, floor, latitude, longitude, age)
JOIN users u ON u.email = v.email
JOIN buildings b ON b.name = v.building;

-- A conversation (PRD-6), so the test account's inbox isn't empty: Test Otter asks Other Otter about the car keys.
-- Deleting the users above deletes it too, so a rerun doesn't duplicate it.
INSERT INTO conversations (item_listing_id, requester_id, created_at)
SELECT l.id, asker.id, now() - INTERVAL '2 hours'
FROM item_listings l
JOIN users poster ON poster.id = l.owner_id AND poster.email = 'e2e-other@example.test'
JOIN users asker ON asker.email = 'e2e-user@example.test'
WHERE l.item_name = 'Car keys on lanyard';

INSERT INTO messages (conversation_id, sender_id, text, sent_at)
SELECT c.id, sender.id, v.text, now() - v.age
FROM (VALUES
    ('e2e-user@example.test',  'Hi! I think those are my keys. Is there a blue tag on the lanyard?', INTERVAL '2 hours'),
    ('e2e-other@example.test', 'Yes, a blue tag. They''re at the Dining Commons front desk.',        INTERVAL '90 minutes')
) AS v(email, text, age)
JOIN users sender ON sender.email = v.email
JOIN conversations c ON c.requester_id = (SELECT id FROM users WHERE email = 'e2e-user@example.test');
