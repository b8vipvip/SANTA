CREATE TABLE IF NOT EXISTS business_licenses(
 account_id UUID NOT NULL,
 character_id TEXT NOT NULL,
 license_id TEXT NOT NULL,
 country_id TEXT NOT NULL,
 business_type_id TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('valid','expired','revoked')),
 issued_at_world_tick BIGINT NOT NULL CHECK(issued_at_world_tick>=0),
 fee_paid_minor BIGINT NOT NULL CHECK(fee_paid_minor>=0),
 currency_id TEXT NOT NULL,
 state JSONB NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY(account_id,character_id,license_id,country_id),
 FOREIGN KEY(account_id,character_id) REFERENCES characters(account_id,character_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_business_licenses_character ON business_licenses(account_id,character_id,status);
INSERT INTO business_licenses(account_id,character_id,license_id,country_id,business_type_id,status,issued_at_world_tick,fee_paid_minor,currency_id,state)
SELECT c.account_id,c.character_id,l->>'licenseId',l->>'countryId',l->>'businessTypeId',l->>'status',COALESCE((l->>'issuedAtWorldTick')::bigint,0),COALESCE((l->>'feePaidMinor')::bigint,0),l->>'currencyId',l
FROM characters c CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(c.state->'businessLicenses')='array' THEN c.state->'businessLicenses' ELSE '[]'::jsonb END) l
WHERE l ? 'licenseId' AND l ? 'countryId' AND l ? 'businessTypeId' AND l ? 'status' AND l ? 'currencyId'
ON CONFLICT(account_id,character_id,license_id,country_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS employer_payroll_accounts(
 world_id TEXT NOT NULL REFERENCES world_snapshots(world_id) ON DELETE CASCADE,
 employer_id TEXT NOT NULL,
 opening_reserve_gcu_minor BIGINT NOT NULL CHECK(opening_reserve_gcu_minor>=0),
 reserve_gcu_minor BIGINT NOT NULL CHECK(reserve_gcu_minor>=0),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY(world_id,employer_id)
);
INSERT INTO employer_payroll_accounts(world_id,employer_id,opening_reserve_gcu_minor,reserve_gcu_minor)
SELECT w.world_id,e->>'id',(e->>'payrollReserveGcuMinor')::bigint,(e->>'payrollReserveGcuMinor')::bigint
FROM world_snapshots w CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(w.snapshot->'employers')='array' THEN w.snapshot->'employers' ELSE '[]'::jsonb END) e
WHERE e ? 'id' AND e ? 'payrollReserveGcuMinor'
ON CONFLICT(world_id,employer_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS employer_payroll_ledger(
 world_id TEXT NOT NULL,
 event_id TEXT NOT NULL,
 employer_id TEXT NOT NULL,
 account_id UUID NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
 character_id TEXT NOT NULL,
 contract_id TEXT NOT NULL REFERENCES employment_contracts(contract_id),
 world_tick BIGINT NOT NULL CHECK(world_tick>=0),
 direction TEXT NOT NULL CHECK(direction IN ('debit','credit')),
 amount_gcu_minor BIGINT NOT NULL CHECK(amount_gcu_minor>0),
 paid_local_minor BIGINT NOT NULL CHECK(paid_local_minor>0),
 currency_id TEXT NOT NULL,
 fx_rate_to_gcu NUMERIC(24,12) NOT NULL CHECK(fx_rate_to_gcu>0),
 idempotency_key TEXT NOT NULL,
 payload JSONB NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY(world_id,event_id),
 UNIQUE(world_id,account_id,idempotency_key),
 FOREIGN KEY(world_id,employer_id) REFERENCES employer_payroll_accounts(world_id,employer_id),
 FOREIGN KEY(account_id,character_id) REFERENCES characters(account_id,character_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_employer_payroll_ledger_account ON employer_payroll_ledger(world_id,employer_id,world_tick);
DROP TRIGGER IF EXISTS employer_payroll_ledger_immutable ON employer_payroll_ledger;
CREATE TRIGGER employer_payroll_ledger_immutable BEFORE UPDATE OR DELETE ON employer_payroll_ledger FOR EACH ROW EXECUTE FUNCTION reject_ledger_mutation();

INSERT INTO schema_migrations(version) VALUES(4) ON CONFLICT(version) DO NOTHING;
