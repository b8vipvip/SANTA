CREATE TABLE IF NOT EXISTS character_presence (
    world_id TEXT NOT NULL,
    character_id TEXT NOT NULL,
    account_id UUID NOT NULL,
    session_id UUID NOT NULL REFERENCES account_sessions(session_id),
    city_id TEXT NOT NULL,
    x DOUBLE PRECISION NOT NULL CHECK (x >= 0),
    z DOUBLE PRECISION NOT NULL CHECK (z >= 0),
    heading DOUBLE PRECISION NOT NULL CHECK (heading >= 0 AND heading < 360),
    movement_sequence BIGINT NOT NULL CHECK (movement_sequence > 0),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (world_id, character_id),
    FOREIGN KEY (account_id, character_id)
        REFERENCES characters(account_id, character_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS character_presence_city_active_idx
    ON character_presence(world_id, city_id, expires_at);
CREATE INDEX IF NOT EXISTS character_presence_session_idx
    ON character_presence(session_id);

CREATE TABLE IF NOT EXISTS character_presence_events (
    event_id UUID PRIMARY KEY,
    world_id TEXT NOT NULL,
    account_id UUID NOT NULL,
    session_id UUID NOT NULL REFERENCES account_sessions(session_id),
    character_id TEXT NOT NULL,
    city_id TEXT NOT NULL,
    x DOUBLE PRECISION NOT NULL,
    z DOUBLE PRECISION NOT NULL,
    heading DOUBLE PRECISION NOT NULL,
    movement_sequence BIGINT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (world_id, character_id, session_id, movement_sequence),
    FOREIGN KEY (account_id, character_id)
        REFERENCES characters(account_id, character_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS character_presence_events_character_idx
    ON character_presence_events(world_id, character_id, created_at DESC);

CREATE OR REPLACE FUNCTION reject_character_presence_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'character_presence_events is append-only';
END;
$$;

DROP TRIGGER IF EXISTS character_presence_events_immutable ON character_presence_events;
CREATE TRIGGER character_presence_events_immutable
    BEFORE UPDATE OR DELETE ON character_presence_events
    FOR EACH ROW EXECUTE FUNCTION reject_character_presence_event_mutation();
