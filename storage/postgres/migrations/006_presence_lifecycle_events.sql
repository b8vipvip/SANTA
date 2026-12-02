ALTER TABLE character_presence_events
    ADD COLUMN IF NOT EXISTS event_type TEXT NOT NULL DEFAULT 'entered_city'
    CHECK (event_type IN ('entered_city', 'session_ended'));

ALTER TABLE character_presence_events
    DROP CONSTRAINT IF EXISTS character_presence_events_world_id_character_id_session_id_movement_sequence_key;

CREATE UNIQUE INDEX IF NOT EXISTS character_presence_events_lifecycle_dedupe_idx
    ON character_presence_events(world_id, character_id, session_id, movement_sequence, event_type);
