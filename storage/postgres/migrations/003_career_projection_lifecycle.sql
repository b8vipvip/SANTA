ALTER TABLE course_enrollments
 DROP CONSTRAINT IF EXISTS course_enrollments_account_id_character_id_course_id_key;

CREATE INDEX IF NOT EXISTS idx_course_enrollments_character_course
 ON course_enrollments(account_id,character_id,course_id,created_at);

INSERT INTO schema_migrations(version) VALUES(3) ON CONFLICT(version) DO NOTHING;
