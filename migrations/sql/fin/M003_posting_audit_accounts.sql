-- AcademyOS Financial ERP DDL
-- PDM v1.1.1 | MySQL 8.0+ | Phase M3 — Posting bundles, audit & accounts (SA-16 core)

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE fin_posting_bundles (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  bundle_uuid CHAR(36) NOT NULL,
  bundle_type VARCHAR(32) NOT NULL,
  bundle_state VARCHAR(32) NOT NULL DEFAULT 'COMMITTED',
  correlation_source VARCHAR(64) NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  created_by INT NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_posting_bundles_uuid (tenant_id, bundle_uuid),
  UNIQUE KEY uq_fin_posting_bundles_tenant (tenant_id, id),
  KEY idx_fin_posting_bundles_created (tenant_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_audit_records (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  campus_id BIGINT UNSIGNED NULL,
  academic_session_id INT NULL,
  financial_year_id BIGINT UNSIGNED NULL,
  entity_type VARCHAR(64) NOT NULL,
  entity_id BIGINT UNSIGNED NOT NULL,
  action VARCHAR(64) NOT NULL,
  actor_user_id INT NULL,
  actor_role VARCHAR(32) NULL,
  before_json JSON NULL,
  after_json JSON NULL,
  reason_code VARCHAR(32) NULL,
  approval_chain_json JSON NULL,
  ip_address VARCHAR(45) NULL,
  device_fingerprint VARCHAR(128) NULL,
  previous_audit_record_id BIGINT UNSIGNED NULL,
  integrity_hash CHAR(64) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_audit_tenant (tenant_id, id),
  KEY idx_fin_audit_entity (tenant_id, entity_type, entity_id, created_at),
  KEY idx_fin_audit_entity_lookup (tenant_id, entity_type, entity_id),
  KEY idx_fin_audit_created (tenant_id, created_at),
  KEY idx_fin_audit_actor (tenant_id, actor_user_id, created_at),
  KEY idx_fin_audit_chain (tenant_id, previous_audit_record_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_platform_audit_records (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  campus_id BIGINT UNSIGNED NULL,
  academic_session_id INT NULL,
  financial_year_id BIGINT UNSIGNED NULL,
  entity_type VARCHAR(64) NOT NULL,
  entity_id BIGINT UNSIGNED NOT NULL,
  action VARCHAR(64) NOT NULL,
  actor_user_id INT NULL,
  actor_role VARCHAR(32) NULL,
  before_json JSON NULL,
  after_json JSON NULL,
  reason_code VARCHAR(32) NULL,
  approval_chain_json JSON NULL,
  ip_address VARCHAR(45) NULL,
  device_fingerprint VARCHAR(128) NULL,
  previous_audit_record_id BIGINT UNSIGNED NULL,
  integrity_hash CHAR(64) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_platform_audit_tenant (tenant_id, id),
  KEY idx_fin_platform_audit_entity (tenant_id, entity_type, entity_id, created_at),
  KEY idx_fin_platform_audit_created (tenant_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_integration_idempotency_registry (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  integration_domain VARCHAR(32) NOT NULL,
  integration_reference VARCHAR(128) NOT NULL,
  integration_key VARCHAR(200) AS (CONCAT(integration_domain, '|', integration_reference)) STORED,
  target_entity_type VARCHAR(64) NOT NULL,
  target_entity_id BIGINT UNSIGNED NOT NULL,
  registered_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_integration_key (tenant_id, integration_key),
  KEY idx_fin_integration_target (tenant_id, target_entity_type, target_entity_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_payment_reference_registry (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  reference_type VARCHAR(32) NOT NULL,
  reference_value VARCHAR(128) NOT NULL,
  reference_key VARCHAR(200) AS (CONCAT(reference_type, '|', reference_value)) STORED,
  owner_entity_type VARCHAR(64) NOT NULL,
  owner_entity_id BIGINT UNSIGNED NOT NULL,
  registered_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_payment_ref_key (tenant_id, reference_key),
  KEY idx_fin_payment_ref_owner (tenant_id, owner_entity_type, owner_entity_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_student_financial_accounts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_id INT NOT NULL,
  academic_session_id INT NOT NULL,
  enrollment_campus_id BIGINT UNSIGNED NOT NULL,
  account_status VARCHAR(32) NOT NULL,
  legal_hold_flag TINYINT(1) NOT NULL DEFAULT 0,
  operational_mode VARCHAR(16) NOT NULL DEFAULT 'PRODUCTION',
  prior_account_id BIGINT UNSIGNED NULL,
  opened_at DATETIME(6) NOT NULL,
  closed_at DATETIME(6) NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_sfa_scope (tenant_id, student_id, academic_session_id, enrollment_campus_id),
  UNIQUE KEY uq_fin_sfa_tenant (tenant_id, id),
  KEY idx_fin_sfa_student (tenant_id, student_id),
  KEY idx_fin_sfa_session (tenant_id, academic_session_id, account_status),
  KEY idx_fin_sfa_campus (tenant_id, enrollment_campus_id),
  CONSTRAINT chk_fin_sfa_operational_mode CHECK (operational_mode IN ('PRODUCTION','SIMULATION'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_platform_break_glass_authorizations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  authorized_by_user_id INT NOT NULL,
  second_approver_user_id INT NOT NULL,
  scope_json JSON NOT NULL,
  authorization_state VARCHAR(32) NOT NULL,
  authorized_at DATETIME(6) NOT NULL,
  expires_at DATETIME(6) NOT NULL,
  revoked_at DATETIME(6) NULL,
  audit_record_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  KEY idx_fin_break_glass_state (tenant_id, authorization_state, expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_whistleblower_reports (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  report_reference VARCHAR(64) NOT NULL,
  report_state VARCHAR(32) NOT NULL,
  entity_type VARCHAR(64) NULL,
  entity_id BIGINT UNSIGNED NULL,
  report_json JSON NOT NULL,
  submitted_at DATETIME(6) NOT NULL,
  resolved_at DATETIME(6) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_whistleblower_ref (tenant_id, report_reference)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_compliance_anomaly_flags (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  anomaly_type VARCHAR(64) NOT NULL,
  entity_type VARCHAR(64) NOT NULL,
  entity_id BIGINT UNSIGNED NOT NULL,
  detected_at DATETIME(6) NOT NULL,
  resolution_state VARCHAR(32) NOT NULL,
  resolution_notes TEXT NULL,
  resolved_at DATETIME(6) NULL,
  PRIMARY KEY (id),
  KEY idx_fin_compliance_anomaly (tenant_id, resolution_state, detected_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Foreign keys
-- ---------------------------------------------------------------------------

ALTER TABLE fin_posting_bundles ADD CONSTRAINT fk_fin_posting_bundles_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_audit_records ADD CONSTRAINT fk_fin_audit_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_platform_audit_records ADD CONSTRAINT fk_fin_platform_audit_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_integration_idempotency_registry ADD CONSTRAINT fk_fin_integration_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_payment_reference_registry ADD CONSTRAINT fk_fin_payment_ref_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_student_financial_accounts ADD CONSTRAINT fk_fin_sfa_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_student_financial_accounts ADD CONSTRAINT fk_fin_sfa_student FOREIGN KEY (student_id) REFERENCES users (id);
ALTER TABLE fin_student_financial_accounts ADD CONSTRAINT fk_fin_sfa_session FOREIGN KEY (academic_session_id) REFERENCES academic_sessions (id);
ALTER TABLE fin_student_financial_accounts ADD CONSTRAINT fk_fin_sfa_campus FOREIGN KEY (tenant_id, enrollment_campus_id) REFERENCES fin_campuses (tenant_id, id);
ALTER TABLE fin_platform_break_glass_authorizations ADD CONSTRAINT fk_fin_break_glass_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_platform_break_glass_authorizations ADD CONSTRAINT fk_fin_break_glass_audit FOREIGN KEY (tenant_id, audit_record_id) REFERENCES fin_audit_records (tenant_id, id);
ALTER TABLE fin_whistleblower_reports ADD CONSTRAINT fk_fin_whistleblower_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_compliance_anomaly_flags ADD CONSTRAINT fk_fin_compliance_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
SET FOREIGN_KEY_CHECKS = 1;
