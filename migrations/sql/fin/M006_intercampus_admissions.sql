-- AcademyOS Financial ERP DDL
-- PDM v1.1.1 | MySQL 8.0+ | Phase M6 — Inter-campus transfers & admissions (SA-08/09)

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE fin_inter_campus_transfers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_id INT NOT NULL,
  source_account_id BIGINT UNSIGNED NOT NULL,
  destination_account_id BIGINT UNSIGNED NULL,
  source_campus_id BIGINT UNSIGNED NOT NULL,
  destination_campus_id BIGINT UNSIGNED NOT NULL,
  transfer_state VARCHAR(32) NOT NULL,
  active_transfer_token CHAR(36) NULL,
  initiated_at DATETIME(6) NOT NULL,
  completed_at DATETIME(6) NULL,
  timeout_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_inter_campus_token (tenant_id, active_transfer_token),
  UNIQUE KEY uq_fin_inter_campus_tenant (tenant_id, id),
  KEY idx_fin_inter_campus (tenant_id, student_id, transfer_state)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_in_transit_balances (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  inter_campus_transfer_id BIGINT UNSIGNED NOT NULL,
  amount DECIMAL(19,4) NOT NULL,
  in_transit_state VARCHAR(32) NOT NULL,
  last_updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_in_transit (tenant_id, inter_campus_transfer_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_transfer_acceptance_decisions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  inter_campus_transfer_id BIGINT UNSIGNED NOT NULL,
  decision VARCHAR(32) NOT NULL,
  decided_by INT NOT NULL,
  decided_at DATETIME(6) NOT NULL,
  partial_amount DECIMAL(19,4) NULL,
  reason TEXT NULL,
  PRIMARY KEY (id),
  KEY idx_fin_transfer_decisions (tenant_id, inter_campus_transfer_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_due_to_due_from_entries (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  inter_campus_transfer_id BIGINT UNSIGNED NOT NULL,
  from_campus_id BIGINT UNSIGNED NOT NULL,
  to_campus_id BIGINT UNSIGNED NOT NULL,
  amount DECIMAL(19,4) NOT NULL,
  academic_session_id INT NOT NULL,
  entry_state VARCHAR(32) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_fin_due_entries (tenant_id, inter_campus_transfer_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_enquiry_financial_profiles (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_id INT NULL,
  enquiry_reference VARCHAR(64) NOT NULL,
  registration_fee_assessed DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  profile_json JSON NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_enquiry_profiles (tenant_id, enquiry_reference)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_admission_financial_commitments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_id INT NULL,
  enquiry_reference VARCHAR(64) NULL,
  commitment_json JSON NOT NULL,
  commitment_state VARCHAR(32) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  deleted_at DATETIME(6) NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_admission_commitments_tenant (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_commitment_lines (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  admission_financial_commitment_id BIGINT UNSIGNED NOT NULL,
  line_type VARCHAR(32) NOT NULL,
  fee_head_id BIGINT UNSIGNED NULL,
  amount DECIMAL(19,4) NOT NULL,
  concession_pct DECIMAL(7,4) NULL,
  PRIMARY KEY (id),
  KEY idx_fin_commitment_lines (tenant_id, admission_financial_commitment_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_commitment_variance_cases (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  admission_financial_commitment_id BIGINT UNSIGNED NOT NULL,
  student_financial_account_id BIGINT UNSIGNED NULL,
  variance_json JSON NOT NULL,
  variance_state VARCHAR(32) NOT NULL,
  detected_at DATETIME(6) NOT NULL,
  resolved_at DATETIME(6) NULL,
  PRIMARY KEY (id),
  KEY idx_fin_commitment_variance (tenant_id, admission_financial_commitment_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Foreign keys
-- ---------------------------------------------------------------------------

ALTER TABLE fin_inter_campus_transfers ADD CONSTRAINT fk_fin_ict_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_inter_campus_transfers ADD CONSTRAINT fk_fin_ict_student FOREIGN KEY (student_id) REFERENCES users (id);
ALTER TABLE fin_inter_campus_transfers ADD CONSTRAINT fk_fin_ict_source_acct FOREIGN KEY (tenant_id, source_account_id) REFERENCES fin_student_financial_accounts (tenant_id, id);
ALTER TABLE fin_inter_campus_transfers ADD CONSTRAINT fk_fin_ict_dest_acct FOREIGN KEY (tenant_id, destination_account_id) REFERENCES fin_student_financial_accounts (tenant_id, id);
ALTER TABLE fin_inter_campus_transfers ADD CONSTRAINT fk_fin_ict_source_campus FOREIGN KEY (tenant_id, source_campus_id) REFERENCES fin_campuses (tenant_id, id);
ALTER TABLE fin_inter_campus_transfers ADD CONSTRAINT fk_fin_ict_dest_campus FOREIGN KEY (tenant_id, destination_campus_id) REFERENCES fin_campuses (tenant_id, id);
ALTER TABLE fin_in_transit_balances ADD CONSTRAINT fk_fin_in_transit_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_in_transit_balances ADD CONSTRAINT fk_fin_in_transit_transfer FOREIGN KEY (tenant_id, inter_campus_transfer_id) REFERENCES fin_inter_campus_transfers (tenant_id, id);
ALTER TABLE fin_transfer_acceptance_decisions ADD CONSTRAINT fk_fin_transfer_dec_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_transfer_acceptance_decisions ADD CONSTRAINT fk_fin_transfer_dec_transfer FOREIGN KEY (tenant_id, inter_campus_transfer_id) REFERENCES fin_inter_campus_transfers (tenant_id, id);
ALTER TABLE fin_due_to_due_from_entries ADD CONSTRAINT fk_fin_due_entries_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_due_to_due_from_entries ADD CONSTRAINT fk_fin_due_entries_transfer FOREIGN KEY (tenant_id, inter_campus_transfer_id) REFERENCES fin_inter_campus_transfers (tenant_id, id);
ALTER TABLE fin_due_to_due_from_entries ADD CONSTRAINT fk_fin_due_entries_from FOREIGN KEY (tenant_id, from_campus_id) REFERENCES fin_campuses (tenant_id, id);
ALTER TABLE fin_due_to_due_from_entries ADD CONSTRAINT fk_fin_due_entries_to FOREIGN KEY (tenant_id, to_campus_id) REFERENCES fin_campuses (tenant_id, id);
ALTER TABLE fin_due_to_due_from_entries ADD CONSTRAINT fk_fin_due_entries_session FOREIGN KEY (academic_session_id) REFERENCES academic_sessions (id);
ALTER TABLE fin_enquiry_financial_profiles ADD CONSTRAINT fk_fin_enquiry_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_admission_financial_commitments ADD CONSTRAINT fk_fin_admission_commit_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_commitment_lines ADD CONSTRAINT fk_fin_commitment_lines_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_commitment_lines ADD CONSTRAINT fk_fin_commitment_lines_commit FOREIGN KEY (tenant_id, admission_financial_commitment_id) REFERENCES fin_admission_financial_commitments (tenant_id, id);
ALTER TABLE fin_commitment_lines ADD CONSTRAINT fk_fin_commitment_lines_head FOREIGN KEY (tenant_id, fee_head_id) REFERENCES fin_fee_heads (tenant_id, id);
ALTER TABLE fin_commitment_variance_cases ADD CONSTRAINT fk_fin_variance_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_commitment_variance_cases ADD CONSTRAINT fk_fin_variance_commit FOREIGN KEY (tenant_id, admission_financial_commitment_id) REFERENCES fin_admission_financial_commitments (tenant_id, id);
ALTER TABLE fin_commitment_variance_cases ADD CONSTRAINT fk_fin_variance_sfa FOREIGN KEY (tenant_id, student_financial_account_id) REFERENCES fin_student_financial_accounts (tenant_id, id);
SET FOREIGN_KEY_CHECKS = 1;
