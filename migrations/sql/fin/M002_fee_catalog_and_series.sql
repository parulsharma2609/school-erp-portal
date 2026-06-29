-- AcademyOS Financial ERP DDL
-- PDM v1.1.1 | MySQL 8.0+ | Phase M2 — Fee catalog & document series (SA-03)

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE fin_merchant_identities (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  campus_id BIGINT UNSIGNED NOT NULL,
  merchant_code VARCHAR(50) NOT NULL,
  legal_collector_name VARCHAR(200) NOT NULL,
  gateway_provider VARCHAR(50) NULL,
  gateway_merchant_id VARCHAR(100) NULL,
  settlement_account_ref VARCHAR(100) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  deleted_at DATETIME(6) NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_merchant (tenant_id, campus_id, merchant_code),
  UNIQUE KEY uq_fin_merchant_tenant (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_document_series (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  campus_id BIGINT UNSIGNED NOT NULL,
  document_family VARCHAR(32) NOT NULL,
  series_prefix VARCHAR(20) NOT NULL,
  series_scope VARCHAR(32) NOT NULL,
  academic_session_id INT NOT NULL DEFAULT 0,
  next_sequence BIGINT UNSIGNED NOT NULL DEFAULT 1,
  block_size INT UNSIGNED NOT NULL DEFAULT 100,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  deleted_at DATETIME(6) NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_doc_series (tenant_id, campus_id, document_family, series_prefix, series_scope, academic_session_id),
  UNIQUE KEY uq_fin_doc_series_tenant (tenant_id, id),
  CONSTRAINT chk_fin_doc_series_scope CHECK (
    (series_scope = 'TENANT_WIDE' AND academic_session_id = 0)
    OR (series_scope = 'SESSION_SCOPED' AND academic_session_id > 0)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_document_sequence_blocks (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  document_series_id BIGINT UNSIGNED NOT NULL,
  block_start BIGINT UNSIGNED NOT NULL,
  block_end BIGINT UNSIGNED NOT NULL,
  next_in_block BIGINT UNSIGNED NOT NULL,
  allocated_by INT NULL,
  allocated_at DATETIME(6) NOT NULL,
  exhausted_at DATETIME(6) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_seq_blocks (tenant_id, document_series_id, block_start),
  KEY idx_fin_seq_blocks_active (tenant_id, document_series_id, exhausted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_fee_heads (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  fee_head_code VARCHAR(50) NOT NULL,
  fee_head_name VARCHAR(150) NOT NULL,
  income_classification VARCHAR(32) NOT NULL,
  is_refundable TINYINT(1) NOT NULL DEFAULT 0,
  is_taxable TINYINT(1) NOT NULL DEFAULT 0,
  hsn_sac_code VARCHAR(20) NULL,
  allocation_priority INT UNSIGNED NOT NULL DEFAULT 100,
  is_mandatory_enrollment TINYINT(1) NOT NULL DEFAULT 0,
  include_in_fee_paid_cert TINYINT(1) NOT NULL DEFAULT 1,
  include_in_tc_clearance TINYINT(1) NOT NULL DEFAULT 1,
  include_in_report_card_hold TINYINT(1) NOT NULL DEFAULT 0,
  head_state VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  deleted_at DATETIME(6) NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_fee_heads_code (tenant_id, fee_head_code),
  UNIQUE KEY uq_fin_fee_heads_tenant (tenant_id, id),
  CONSTRAINT chk_fin_fee_heads_classification CHECK (
    income_classification IN ('OPERATING','DEFERRED','LIABILITY','FINE','PASS_THROUGH','RESTRICTED','STORE_SALE')
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_fee_head_applicability_rules (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  fee_head_id BIGINT UNSIGNED NOT NULL,
  campus_id BIGINT UNSIGNED NULL,
  class_id INT NULL,
  stream_code VARCHAR(50) NULL,
  student_category VARCHAR(32) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  KEY idx_fin_fee_head_applicability (tenant_id, fee_head_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_fee_head_gate_participation (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  fee_head_id BIGINT UNSIGNED NOT NULL,
  gate_type VARCHAR(32) NOT NULL,
  participation_mode VARCHAR(32) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_fee_head_gate (tenant_id, fee_head_id, gate_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_fee_structures (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  campus_id BIGINT UNSIGNED NOT NULL,
  academic_session_id INT NOT NULL,
  structure_code VARCHAR(50) NOT NULL,
  structure_version INT UNSIGNED NOT NULL,
  structure_state VARCHAR(32) NOT NULL,
  published_at DATETIME(6) NULL,
  published_by INT NULL,
  effective_from DATE NOT NULL,
  effective_to DATE NULL,
  cohort_filter_json JSON NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  deleted_at DATETIME(6) NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_fee_structures (tenant_id, campus_id, academic_session_id, structure_code, structure_version),
  UNIQUE KEY uq_fin_fee_structures_tenant (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_fee_structure_lines (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  fee_structure_id BIGINT UNSIGNED NOT NULL,
  fee_head_id BIGINT UNSIGNED NOT NULL,
  amount DECIMAL(19,4) NOT NULL,
  currency_code CHAR(3) NOT NULL DEFAULT 'INR',
  frequency VARCHAR(32) NOT NULL,
  installment_count INT UNSIGNED NULL,
  pro_rata_rule_json JSON NULL,
  PRIMARY KEY (id),
  KEY idx_fin_fee_structure_lines (tenant_id, fee_structure_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_installment_templates (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  fee_structure_id BIGINT UNSIGNED NOT NULL,
  installment_no INT UNSIGNED NOT NULL,
  due_date_rule VARCHAR(32) NOT NULL,
  due_date_offset_days INT NULL,
  fixed_due_date DATE NULL,
  grace_days INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY idx_fin_installment_templates (tenant_id, fee_structure_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_structure_approval_records (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  fee_structure_id BIGINT UNSIGNED NOT NULL,
  approval_type VARCHAR(32) NOT NULL,
  approved_by INT NOT NULL,
  approved_at DATETIME(6) NOT NULL,
  attachment_ref VARCHAR(255) NULL,
  remarks TEXT NULL,
  PRIMARY KEY (id),
  KEY idx_fin_structure_approvals (tenant_id, fee_structure_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_concession_template_attachments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  fee_structure_id BIGINT UNSIGNED NOT NULL,
  concession_type VARCHAR(32) NOT NULL,
  template_json JSON NOT NULL,
  PRIMARY KEY (id),
  KEY idx_fin_concession_templates (tenant_id, fee_structure_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Foreign keys
-- ---------------------------------------------------------------------------

ALTER TABLE fin_merchant_identities ADD CONSTRAINT fk_fin_merchant_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_merchant_identities ADD CONSTRAINT fk_fin_merchant_campus FOREIGN KEY (tenant_id, campus_id) REFERENCES fin_campuses (tenant_id, id);
ALTER TABLE fin_document_series ADD CONSTRAINT fk_fin_doc_series_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_document_series ADD CONSTRAINT fk_fin_doc_series_campus FOREIGN KEY (tenant_id, campus_id) REFERENCES fin_campuses (tenant_id, id);
ALTER TABLE fin_document_sequence_blocks ADD CONSTRAINT fk_fin_seq_blocks_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_document_sequence_blocks ADD CONSTRAINT fk_fin_seq_blocks_series FOREIGN KEY (tenant_id, document_series_id) REFERENCES fin_document_series (tenant_id, id);
ALTER TABLE fin_fee_heads ADD CONSTRAINT fk_fin_fee_heads_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_fee_head_applicability_rules ADD CONSTRAINT fk_fin_fee_applicability_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_fee_head_applicability_rules ADD CONSTRAINT fk_fin_fee_applicability_head FOREIGN KEY (tenant_id, fee_head_id) REFERENCES fin_fee_heads (tenant_id, id);
ALTER TABLE fin_fee_head_applicability_rules ADD CONSTRAINT fk_fin_fee_applicability_campus FOREIGN KEY (tenant_id, campus_id) REFERENCES fin_campuses (tenant_id, id);
ALTER TABLE fin_fee_head_applicability_rules ADD CONSTRAINT fk_fin_fee_applicability_class FOREIGN KEY (class_id) REFERENCES classes (id);
ALTER TABLE fin_fee_head_gate_participation ADD CONSTRAINT fk_fin_fee_gate_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_fee_head_gate_participation ADD CONSTRAINT fk_fin_fee_gate_head FOREIGN KEY (tenant_id, fee_head_id) REFERENCES fin_fee_heads (tenant_id, id);
ALTER TABLE fin_fee_structures ADD CONSTRAINT fk_fin_fee_structures_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_fee_structures ADD CONSTRAINT fk_fin_fee_structures_campus FOREIGN KEY (tenant_id, campus_id) REFERENCES fin_campuses (tenant_id, id);
ALTER TABLE fin_fee_structures ADD CONSTRAINT fk_fin_fee_structures_session FOREIGN KEY (academic_session_id) REFERENCES academic_sessions (id);
ALTER TABLE fin_fee_structure_lines ADD CONSTRAINT fk_fin_fee_lines_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_fee_structure_lines ADD CONSTRAINT fk_fin_fee_lines_structure FOREIGN KEY (tenant_id, fee_structure_id) REFERENCES fin_fee_structures (tenant_id, id);
ALTER TABLE fin_fee_structure_lines ADD CONSTRAINT fk_fin_fee_lines_head FOREIGN KEY (tenant_id, fee_head_id) REFERENCES fin_fee_heads (tenant_id, id);
ALTER TABLE fin_installment_templates ADD CONSTRAINT fk_fin_installment_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_installment_templates ADD CONSTRAINT fk_fin_installment_structure FOREIGN KEY (tenant_id, fee_structure_id) REFERENCES fin_fee_structures (tenant_id, id);
ALTER TABLE fin_structure_approval_records ADD CONSTRAINT fk_fin_structure_approval_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_structure_approval_records ADD CONSTRAINT fk_fin_structure_approval_structure FOREIGN KEY (tenant_id, fee_structure_id) REFERENCES fin_fee_structures (tenant_id, id);
ALTER TABLE fin_concession_template_attachments ADD CONSTRAINT fk_fin_concession_template_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_concession_template_attachments ADD CONSTRAINT fk_fin_concession_template_structure FOREIGN KEY (tenant_id, fee_structure_id) REFERENCES fin_fee_structures (tenant_id, id);
SET FOREIGN_KEY_CHECKS = 1;
