CREATE TABLE IF NOT EXISTS world_leases(
 world_id TEXT PRIMARY KEY,
 owner_id TEXT NOT NULL,
 lease_until TIMESTAMPTZ NOT NULL,
 fencing_token BIGINT NOT NULL DEFAULT 1 CHECK(fencing_token>0),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_world_leases_expiry ON world_leases(lease_until);
INSERT INTO schema_migrations(version) VALUES(2) ON CONFLICT(version) DO NOTHING;
