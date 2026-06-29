-- AcademyOS Financial ERP DDL
-- PDM v1.1.1 | MySQL 8.0+ | Phase M0 — AcademyOS integration prerequisites (§34.2)
--
-- AcademyOS core primary keys remain INT. This migration performs NO schema changes
-- to tenants, users, academic_sessions, or classes.
--
-- Run validation queries before M001. Finance go-live is blocked if any check fails.

SET NAMES utf8mb4;

-- Optional: enforce tenant_id NOT NULL on core tables (safe ALTER, does not change PK type)
-- Uncomment only if your deployment audit confirms no NULL tenant_id rows exist.

-- ALTER TABLE users MODIFY COLUMN tenant_id INT NOT NULL;
-- ALTER TABLE academic_sessions MODIFY COLUMN tenant_id INT NOT NULL;
-- ALTER TABLE classes MODIFY COLUMN tenant_id INT NOT NULL;

-- Validation (informational — run manually):
-- SELECT COUNT(*) FROM users WHERE tenant_id IS NULL;
-- SELECT COUNT(*) FROM academic_sessions WHERE tenant_id IS NULL;
-- SELECT COUNT(*) FROM classes WHERE tenant_id IS NULL;
