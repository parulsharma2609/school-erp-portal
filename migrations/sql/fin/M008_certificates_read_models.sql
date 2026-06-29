-- AcademyOS Financial ERP DDL
-- PDM v1.1.1 | MySQL 8.0+ | Phase M8 — Certificates & read models (SA-17)

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE fin_certificate_issuance_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_id INT NOT NULL,
  certificate_type VARCHAR(32) NOT NULL,
  request_state VARCHAR(32) NOT NULL,
  clearance_evaluation_id BIGINT UNSIGNED NULL,
  override_id BIGINT UNSIGNED NULL,
  requested_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_cert_requests_tenant (tenant_id, id),
  KEY idx_fin_cert_requests (tenant_id, student_id, certificate_type, request_state)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_certificate_attestations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  issuance_request_id BIGINT UNSIGNED NOT NULL,
  verification_code VARCHAR(64) NOT NULL,
  attestation_state VARCHAR(32) NOT NULL DEFAULT 'VALID',
  issued_at DATETIME(6) NOT NULL,
  revoked_at DATETIME(6) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_cert_attestations_code (tenant_id, verification_code),
  UNIQUE KEY uq_fin_cert_attestations_request (tenant_id, issuance_request_id),
  UNIQUE KEY uq_fin_cert_attestations_tenant (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_certificate_financial_attestations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  certificate_attestation_id BIGINT UNSIGNED NOT NULL,
  derived_amount DECIMAL(19,4) NOT NULL,
  session_scope VARCHAR(32) NOT NULL,
  attestation_json JSON NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_cert_fin_attest (tenant_id, certificate_attestation_id),
  UNIQUE KEY uq_fin_cert_fin_attest_tenant (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_certificate_attestation_document_links (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  certificate_financial_attestation_id BIGINT UNSIGNED NOT NULL,
  financial_document_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_cert_doc_links (tenant_id, certificate_financial_attestation_id, financial_document_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_certificate_revocations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  certificate_attestation_id BIGINT UNSIGNED NOT NULL,
  revoked_by INT NOT NULL,
  reason VARCHAR(255) NOT NULL,
  audit_record_id BIGINT UNSIGNED NOT NULL,
  revoked_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_fin_cert_revocations (tenant_id, certificate_attestation_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_archive_reference_pins (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  pin_type VARCHAR(32) NOT NULL,
  hot_entity_type VARCHAR(64) NOT NULL,
  hot_entity_id BIGINT UNSIGNED NOT NULL,
  archive_entity_type VARCHAR(64) NOT NULL,
  archive_entity_id BIGINT UNSIGNED NOT NULL,
  archive_posted_at DATETIME(6) NOT NULL,
  pinned_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_archive_pins (tenant_id, hot_entity_type, hot_entity_id, pin_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_account_session_summaries (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_financial_account_id BIGINT UNSIGNED NOT NULL,
  total_demanded DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  total_collected DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  total_outstanding DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  total_advance DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  total_deposit DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  last_posted_at DATETIME(6) NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  last_updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_account_summaries (tenant_id, student_financial_account_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_outstanding_snapshots (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_id INT NOT NULL,
  academic_session_id INT NOT NULL,
  snapshot_at DATETIME(6) NOT NULL,
  snapshot_json JSON NOT NULL,
  PRIMARY KEY (id),
  KEY idx_fin_outstanding_snapshots (tenant_id, student_id, academic_session_id, snapshot_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Foreign keys
-- ---------------------------------------------------------------------------

ALTER TABLE fin_certificate_issuance_requests ADD CONSTRAINT fk_fin_cert_req_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_certificate_issuance_requests ADD CONSTRAINT fk_fin_cert_req_student FOREIGN KEY (student_id) REFERENCES users (id);
ALTER TABLE fin_certificate_attestations ADD CONSTRAINT fk_fin_cert_attest_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_certificate_attestations ADD CONSTRAINT fk_fin_cert_attest_request FOREIGN KEY (tenant_id, issuance_request_id) REFERENCES fin_certificate_issuance_requests (tenant_id, id);
ALTER TABLE fin_certificate_financial_attestations ADD CONSTRAINT fk_fin_cert_fin_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_certificate_financial_attestations ADD CONSTRAINT fk_fin_cert_fin_attest FOREIGN KEY (tenant_id, certificate_attestation_id) REFERENCES fin_certificate_attestations (tenant_id, id);
ALTER TABLE fin_certificate_attestation_document_links ADD CONSTRAINT fk_fin_cert_doc_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_certificate_attestation_document_links ADD CONSTRAINT fk_fin_cert_doc_fin FOREIGN KEY (tenant_id, certificate_financial_attestation_id) REFERENCES fin_certificate_financial_attestations (tenant_id, id);
ALTER TABLE fin_certificate_attestation_document_links ADD CONSTRAINT fk_fin_cert_doc_doc FOREIGN KEY (tenant_id, financial_document_id) REFERENCES fin_financial_documents (tenant_id, id);
ALTER TABLE fin_certificate_revocations ADD CONSTRAINT fk_fin_cert_rev_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_certificate_revocations ADD CONSTRAINT fk_fin_cert_rev_attest FOREIGN KEY (tenant_id, certificate_attestation_id) REFERENCES fin_certificate_attestations (tenant_id, id);
ALTER TABLE fin_certificate_revocations ADD CONSTRAINT fk_fin_cert_rev_audit FOREIGN KEY (tenant_id, audit_record_id) REFERENCES fin_audit_records (tenant_id, id);
ALTER TABLE fin_archive_reference_pins ADD CONSTRAINT fk_fin_archive_pins_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_account_session_summaries ADD CONSTRAINT fk_fin_acct_summary_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_account_session_summaries ADD CONSTRAINT fk_fin_acct_summary_sfa FOREIGN KEY (tenant_id, student_financial_account_id) REFERENCES fin_student_financial_accounts (tenant_id, id);
ALTER TABLE fin_outstanding_snapshots ADD CONSTRAINT fk_fin_out_snap_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_outstanding_snapshots ADD CONSTRAINT fk_fin_out_snap_student FOREIGN KEY (student_id) REFERENCES users (id);
ALTER TABLE fin_outstanding_snapshots ADD CONSTRAINT fk_fin_out_snap_session FOREIGN KEY (academic_session_id) REFERENCES academic_sessions (id);
SET FOREIGN_KEY_CHECKS = 1;
