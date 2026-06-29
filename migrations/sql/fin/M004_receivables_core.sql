-- AcademyOS Financial ERP DDL
-- PDM v1.1.1 | MySQL 8.0+ | Phase M4 — Receivables core ledger (SA-04)

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE fin_financial_documents (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  campus_id BIGINT UNSIGNED NOT NULL,
  academic_session_id INT NOT NULL,
  financial_year_id BIGINT UNSIGNED NOT NULL,
  posting_bundle_id BIGINT UNSIGNED NOT NULL,
  document_family VARCHAR(32) NOT NULL,
  document_number VARCHAR(64) NOT NULL,
  document_series_id BIGINT UNSIGNED NULL,
  document_state VARCHAR(32) NOT NULL DEFAULT 'POSTED',
  payload_type VARCHAR(32) NOT NULL,
  payload_id BIGINT UNSIGNED NOT NULL,
  posted_at DATETIME(6) NOT NULL,
  posted_by INT NOT NULL,
  audit_record_id BIGINT UNSIGNED NOT NULL,
  source_module VARCHAR(32) NULL,
  source_reference VARCHAR(128) NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_docs_number (tenant_id, campus_id, document_family, document_number),
  UNIQUE KEY uq_fin_fin_docs_tenant (tenant_id, id),
  KEY idx_fin_docs_tenant_session (tenant_id, academic_session_id, posted_at),
  KEY idx_fin_docs_payload (tenant_id, payload_type, payload_id),
  KEY idx_fin_docs_audit (tenant_id, audit_record_id),
  KEY idx_fin_docs_bundle (tenant_id, posting_bundle_id),
  CONSTRAINT chk_fin_docs_state CHECK (
    document_state IN ('DRAFT','PENDING_APPROVAL','POSTED','REVERSED','VOIDED')
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_financial_document_approvals (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  financial_document_id BIGINT UNSIGNED NOT NULL,
  approval_step INT UNSIGNED NOT NULL,
  maker_user_id INT NOT NULL,
  checker_user_id INT NULL,
  approval_state VARCHAR(32) NOT NULL,
  approved_at DATETIME(6) NULL,
  mfa_verified_at DATETIME(6) NULL,
  reason_code VARCHAR(32) NULL,
  PRIMARY KEY (id),
  KEY idx_fin_doc_approvals (tenant_id, financial_document_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_document_reversal_links (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  original_document_id BIGINT UNSIGNED NOT NULL,
  reversal_document_id BIGINT UNSIGNED NOT NULL,
  reversal_reason_code VARCHAR(32) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_doc_reversal (tenant_id, original_document_id, reversal_document_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_demand_batches (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  campus_id BIGINT UNSIGNED NOT NULL,
  academic_session_id INT NOT NULL,
  fee_structure_id BIGINT UNSIGNED NULL,
  structure_version INT UNSIGNED NULL,
  batch_type VARCHAR(32) NOT NULL,
  batch_state VARCHAR(32) NOT NULL,
  batch_family VARCHAR(32) NOT NULL,
  idempotency_key VARCHAR(128) NOT NULL,
  generated_at DATETIME(6) NOT NULL,
  generated_by INT NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  deleted_at DATETIME(6) NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_demand_batches (tenant_id, batch_family, idempotency_key),
  UNIQUE KEY uq_fin_demand_batches_tenant (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_demand_lines (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_financial_account_id BIGINT UNSIGNED NOT NULL,
  campus_id BIGINT UNSIGNED NOT NULL,
  academic_session_id INT NOT NULL,
  financial_year_id BIGINT UNSIGNED NOT NULL,
  posting_bundle_id BIGINT UNSIGNED NOT NULL,
  fee_head_id BIGINT UNSIGNED NOT NULL,
  demand_batch_id BIGINT UNSIGNED NULL,
  gross_amount DECIMAL(19,4) NOT NULL,
  concession_amount DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  net_amount DECIMAL(19,4) NOT NULL,
  allocated_amount DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  outstanding_amount DECIMAL(19,4) NOT NULL,
  currency_code CHAR(3) NOT NULL DEFAULT 'INR',
  due_date DATE NOT NULL,
  demand_source VARCHAR(32) NOT NULL,
  integration_module VARCHAR(32) NULL,
  integration_reference VARCHAR(128) NULL,
  line_state VARCHAR(32) NOT NULL DEFAULT 'OPEN',
  fee_head_code_snapshot VARCHAR(50) NOT NULL,
  fee_head_classification_snapshot VARCHAR(32) NOT NULL,
  posted_at DATETIME(6) NOT NULL,
  posted_by INT NOT NULL,
  audit_record_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_demand_lines_tenant (tenant_id, id),
  KEY idx_fin_demand_account (tenant_id, student_financial_account_id, line_state, due_date),
  KEY idx_fin_demand_due (tenant_id, campus_id, due_date, line_state),
  KEY idx_fin_demand_session (tenant_id, academic_session_id, posted_at),
  KEY idx_fin_demand_head (tenant_id, fee_head_id, posted_at),
  KEY idx_fin_demand_audit (tenant_id, audit_record_id),
  KEY idx_fin_demand_bundle (tenant_id, posting_bundle_id),
  CONSTRAINT chk_fin_demand_net CHECK (net_amount = gross_amount - concession_amount),
  CONSTRAINT chk_fin_demand_nonneg CHECK (gross_amount >= 0 AND net_amount >= 0 AND outstanding_amount >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_demand_line_balance_counters (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  demand_line_id BIGINT UNSIGNED NOT NULL,
  allocated_amount DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  outstanding_amount DECIMAL(19,4) NOT NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  last_updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_demand_counters (tenant_id, demand_line_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_collection_postings (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_financial_account_id BIGINT UNSIGNED NOT NULL,
  campus_id BIGINT UNSIGNED NOT NULL,
  academic_session_id INT NOT NULL,
  financial_year_id BIGINT UNSIGNED NOT NULL,
  posting_bundle_id BIGINT UNSIGNED NOT NULL,
  total_amount DECIMAL(19,4) NOT NULL,
  allocated_amount DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  advance_amount DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  currency_code CHAR(3) NOT NULL DEFAULT 'INR',
  payment_mode VARCHAR(32) NOT NULL,
  payment_instrument_json JSON NOT NULL,
  payer_name VARCHAR(200) NULL,
  gateway_reference VARCHAR(128) NULL,
  merchant_identity_id BIGINT UNSIGNED NULL,
  cashier_shift_id BIGINT UNSIGNED NULL,
  collection_state VARCHAR(32) NOT NULL,
  posted_at DATETIME(6) NOT NULL,
  posted_by INT NOT NULL,
  audit_record_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_collection_postings_tenant (tenant_id, id),
  KEY idx_fin_collection_account (tenant_id, student_financial_account_id, posted_at),
  KEY idx_fin_collection_campus (tenant_id, campus_id, posted_at),
  KEY idx_fin_collection_audit (tenant_id, audit_record_id),
  KEY idx_fin_collection_bundle (tenant_id, posting_bundle_id),
  CONSTRAINT chk_fin_collection_split CHECK (total_amount = allocated_amount + advance_amount)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_collection_balance_counters (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  collection_posting_id BIGINT UNSIGNED NOT NULL,
  allocated_amount DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  advance_amount DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  last_updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_collection_counters (tenant_id, collection_posting_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_allocation_lines (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  posting_bundle_id BIGINT UNSIGNED NOT NULL,
  collection_posting_id BIGINT UNSIGNED NOT NULL,
  demand_line_id BIGINT UNSIGNED NULL,
  advance_balance_id BIGINT UNSIGNED NULL,
  allocated_amount DECIMAL(19,4) NOT NULL,
  allocation_type VARCHAR(32) NOT NULL,
  posted_at DATETIME(6) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  KEY idx_fin_allocation_demand (tenant_id, demand_line_id),
  KEY idx_fin_allocation_collection (tenant_id, collection_posting_id),
  KEY idx_fin_allocation_bundle (tenant_id, posting_bundle_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_advance_balances (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_financial_account_id BIGINT UNSIGNED NOT NULL,
  balance_amount DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  currency_code CHAR(3) NOT NULL DEFAULT 'INR',
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  last_updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_advance_balances (tenant_id, student_financial_account_id),
  UNIQUE KEY uq_fin_advance_balances_tenant (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_recovery_buckets (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_financial_account_id BIGINT UNSIGNED NOT NULL,
  prior_account_id BIGINT UNSIGNED NULL,
  outstanding_amount DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  write_off_amount DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  recovered_amount DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  bucket_state VARCHAR(32) NOT NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  last_updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_recovery_buckets (tenant_id, student_financial_account_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_adjustment_postings (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_financial_account_id BIGINT UNSIGNED NOT NULL,
  campus_id BIGINT UNSIGNED NOT NULL,
  academic_session_id INT NOT NULL,
  financial_year_id BIGINT UNSIGNED NOT NULL,
  posting_bundle_id BIGINT UNSIGNED NOT NULL,
  adjustment_type VARCHAR(32) NOT NULL,
  fee_head_id BIGINT UNSIGNED NULL,
  demand_line_id BIGINT UNSIGNED NULL,
  amount DECIMAL(19,4) NOT NULL,
  reason_code VARCHAR(32) NOT NULL,
  reason_narrative TEXT NULL,
  recovery_bucket_id BIGINT UNSIGNED NULL,
  posted_at DATETIME(6) NOT NULL,
  posted_by INT NOT NULL,
  audit_record_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_adjustment_postings_tenant (tenant_id, id),
  KEY idx_fin_adjustment_demand (tenant_id, demand_line_id),
  KEY idx_fin_adjustment_audit (tenant_id, audit_record_id),
  KEY idx_fin_adjustment_bundle (tenant_id, posting_bundle_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_concession_grants (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_financial_account_id BIGINT UNSIGNED NOT NULL,
  concession_type VARCHAR(32) NOT NULL,
  concession_terms_json JSON NOT NULL,
  valid_from DATE NOT NULL,
  valid_to DATE NULL,
  approval_document_id BIGINT UNSIGNED NULL,
  attachment_ref VARCHAR(255) NULL,
  grant_state VARCHAR(32) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  deleted_at DATETIME(6) NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  KEY idx_fin_concession_grants (tenant_id, student_financial_account_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_fine_assessments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_financial_account_id BIGINT UNSIGNED NOT NULL,
  demand_line_id BIGINT UNSIGNED NULL,
  fine_type VARCHAR(32) NOT NULL,
  assessed_amount DECIMAL(19,4) NOT NULL,
  assessment_state VARCHAR(32) NOT NULL,
  source_module VARCHAR(32) NULL,
  source_reference VARCHAR(128) NULL,
  posted_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_fin_fine_assessments (tenant_id, student_financial_account_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_deposit_balances (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_financial_account_id BIGINT UNSIGNED NOT NULL,
  fee_head_id BIGINT UNSIGNED NOT NULL,
  deposit_amount DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  refunded_amount DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  forfeited_amount DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  balance_amount DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  deposit_state VARCHAR(32) NOT NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  last_updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_deposit_balances (tenant_id, student_financial_account_id, fee_head_id),
  CONSTRAINT chk_fin_deposit_balance CHECK (balance_amount = deposit_amount - refunded_amount - forfeited_amount)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_payer_profiles (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_financial_account_id BIGINT UNSIGNED NOT NULL,
  payer_type VARCHAR(32) NOT NULL,
  payer_name VARCHAR(200) NOT NULL,
  relation VARCHAR(50) NULL,
  phone VARCHAR(30) NULL,
  email VARCHAR(255) NULL,
  pan_masked VARCHAR(20) NULL,
  bank_account_masked VARCHAR(40) NULL,
  is_primary TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  deleted_at DATETIME(6) NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  KEY idx_fin_payer_profiles (tenant_id, student_financial_account_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_commitment_locks (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_financial_account_id BIGINT UNSIGNED NOT NULL,
  admission_commitment_id BIGINT UNSIGNED NOT NULL,
  commitment_json JSON NOT NULL,
  variance_flag TINYINT(1) NOT NULL DEFAULT 0,
  locked_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_commitment_locks (tenant_id, student_financial_account_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_dispute_cases (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_financial_account_id BIGINT UNSIGNED NOT NULL,
  demand_line_id BIGINT UNSIGNED NOT NULL,
  disputed_amount DECIMAL(19,4) NOT NULL,
  dispute_state VARCHAR(32) NOT NULL,
  ticket_reference VARCHAR(64) NULL,
  opened_at DATETIME(6) NOT NULL,
  resolved_at DATETIME(6) NULL,
  PRIMARY KEY (id),
  KEY idx_fin_dispute_cases (tenant_id, student_financial_account_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_payment_plan_schedules (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_financial_account_id BIGINT UNSIGNED NOT NULL,
  original_due_date DATE NOT NULL,
  revised_due_date DATE NOT NULL,
  demand_line_id BIGINT UNSIGNED NULL,
  approval_document_id BIGINT UNSIGNED NULL,
  schedule_state VARCHAR(32) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_fin_payment_plans (tenant_id, student_financial_account_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_account_status_history (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_financial_account_id BIGINT UNSIGNED NOT NULL,
  from_status VARCHAR(32) NOT NULL,
  to_status VARCHAR(32) NOT NULL,
  reason_code VARCHAR(32) NOT NULL,
  changed_by INT NOT NULL,
  changed_at DATETIME(6) NOT NULL,
  audit_record_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  KEY idx_fin_account_status_history (tenant_id, student_financial_account_id, changed_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_receipts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  campus_id BIGINT UNSIGNED NOT NULL,
  academic_session_id INT NOT NULL,
  collection_posting_id BIGINT UNSIGNED NOT NULL,
  financial_document_id BIGINT UNSIGNED NOT NULL,
  receipt_number VARCHAR(64) NOT NULL,
  document_series_id BIGINT UNSIGNED NOT NULL,
  verification_code VARCHAR(64) NOT NULL,
  receipt_state VARCHAR(32) NOT NULL DEFAULT 'ISSUED',
  issued_at DATETIME(6) NOT NULL,
  voided_at DATETIME(6) NULL,
  reprint_count INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_receipts_collection (tenant_id, collection_posting_id),
  UNIQUE KEY uq_fin_receipts_number (tenant_id, campus_id, document_series_id, receipt_number),
  UNIQUE KEY uq_fin_receipts_tenant (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_receipt_reprint_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  receipt_id BIGINT UNSIGNED NOT NULL,
  reprinted_by INT NOT NULL,
  reprinted_at DATETIME(6) NOT NULL,
  reason VARCHAR(255) NOT NULL,
  audit_record_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  KEY idx_fin_receipt_reprints (tenant_id, receipt_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_refund_cases (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_financial_account_id BIGINT UNSIGNED NOT NULL,
  campus_id BIGINT UNSIGNED NOT NULL,
  refund_type VARCHAR(32) NOT NULL,
  requested_amount DECIMAL(19,4) NOT NULL,
  approved_amount DECIMAL(19,4) NULL,
  paid_amount DECIMAL(19,4) NULL,
  workflow_state VARCHAR(32) NOT NULL,
  bank_reference VARCHAR(128) NULL,
  financial_document_id BIGINT UNSIGNED NULL,
  requested_at DATETIME(6) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_refund_cases_tenant (tenant_id, id),
  KEY idx_fin_refund_cases (tenant_id, student_financial_account_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_refund_case_approvals (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  refund_case_id BIGINT UNSIGNED NOT NULL,
  approval_step INT UNSIGNED NOT NULL,
  maker_user_id INT NOT NULL,
  checker_user_id INT NULL,
  approval_state VARCHAR(32) NOT NULL,
  approved_at DATETIME(6) NULL,
  mfa_verified_at DATETIME(6) NULL,
  reason_code VARCHAR(32) NULL,
  PRIMARY KEY (id),
  KEY idx_fin_refund_approvals (tenant_id, refund_case_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_exit_settlement_records (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_financial_account_id BIGINT UNSIGNED NOT NULL,
  settlement_json JSON NOT NULL,
  net_payable DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  net_receivable DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  completed_at DATETIME(6) NOT NULL,
  completed_by INT NOT NULL,
  audit_record_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_exit_settlement (tenant_id, student_financial_account_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_opening_balance_import_batches (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  batch_family VARCHAR(32) NOT NULL DEFAULT 'OPENING_BAL',
  batch_state VARCHAR(32) NOT NULL,
  total_debit DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  total_credit DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  dual_control_approved_by INT NULL,
  dual_control_approved_at DATETIME(6) NULL,
  idempotency_key VARCHAR(128) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  deleted_at DATETIME(6) NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_opening_batches (tenant_id, batch_family, idempotency_key),
  UNIQUE KEY uq_fin_opening_batches_tenant (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_opening_balance_import_lines (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  opening_balance_import_batch_id BIGINT UNSIGNED NOT NULL,
  student_financial_account_id BIGINT UNSIGNED NOT NULL,
  legacy_reference VARCHAR(128) NOT NULL,
  fee_head_id BIGINT UNSIGNED NULL,
  debit_amount DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  credit_amount DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  line_state VARCHAR(32) NOT NULL,
  posted_demand_line_id BIGINT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_opening_lines (tenant_id, opening_balance_import_batch_id, legacy_reference)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_pass_through_remittance_obligations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_financial_account_id BIGINT UNSIGNED NULL,
  campus_id BIGINT UNSIGNED NOT NULL,
  fee_head_id BIGINT UNSIGNED NOT NULL,
  collected_amount DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  remitted_amount DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  obligation_balance DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  agency_reference VARCHAR(128) NULL,
  PRIMARY KEY (id),
  KEY idx_fin_pass_through (tenant_id, campus_id, fee_head_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_simulation_projection_runs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  academic_session_id INT NOT NULL,
  fee_structure_id BIGINT UNSIGNED NULL,
  run_state VARCHAR(32) NOT NULL,
  operational_mode VARCHAR(16) NOT NULL DEFAULT 'SIMULATION',
  run_at DATETIME(6) NOT NULL,
  run_by INT NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_simulation_runs_tenant (tenant_id, id),
  KEY idx_fin_simulation_runs (tenant_id, academic_session_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_simulation_projection_lines (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  simulation_projection_run_id BIGINT UNSIGNED NOT NULL,
  student_id INT NOT NULL,
  fee_head_id BIGINT UNSIGNED NULL,
  projected_amount DECIMAL(19,4) NOT NULL,
  projected_due_date DATE NULL,
  PRIMARY KEY (id),
  KEY idx_fin_simulation_lines (tenant_id, simulation_projection_run_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_financial_document_payload_bindings (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  financial_document_id BIGINT UNSIGNED NOT NULL,
  payload_type VARCHAR(32) NOT NULL,
  demand_line_id BIGINT UNSIGNED NULL,
  collection_posting_id BIGINT UNSIGNED NULL,
  adjustment_posting_id BIGINT UNSIGNED NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_payload_bindings_doc (tenant_id, financial_document_id),
  KEY idx_fin_payload_demand (tenant_id, demand_line_id),
  KEY idx_fin_payload_collection (tenant_id, collection_posting_id),
  KEY idx_fin_payload_adjustment (tenant_id, adjustment_posting_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Foreign keys
-- ---------------------------------------------------------------------------

ALTER TABLE fin_financial_documents ADD CONSTRAINT fk_fin_docs_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_financial_documents ADD CONSTRAINT fk_fin_docs_campus FOREIGN KEY (tenant_id, campus_id) REFERENCES fin_campuses (tenant_id, id);
ALTER TABLE fin_financial_documents ADD CONSTRAINT fk_fin_docs_session FOREIGN KEY (academic_session_id) REFERENCES academic_sessions (id);
ALTER TABLE fin_financial_documents ADD CONSTRAINT fk_fin_docs_fy FOREIGN KEY (tenant_id, financial_year_id) REFERENCES fin_financial_years (tenant_id, id);
ALTER TABLE fin_financial_documents ADD CONSTRAINT fk_fin_docs_bundle FOREIGN KEY (tenant_id, posting_bundle_id) REFERENCES fin_posting_bundles (tenant_id, id);
ALTER TABLE fin_financial_documents ADD CONSTRAINT fk_fin_docs_audit FOREIGN KEY (tenant_id, audit_record_id) REFERENCES fin_audit_records (tenant_id, id);
ALTER TABLE fin_financial_document_approvals ADD CONSTRAINT fk_fin_doc_approvals_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_financial_document_approvals ADD CONSTRAINT fk_fin_doc_approvals_doc FOREIGN KEY (tenant_id, financial_document_id) REFERENCES fin_financial_documents (tenant_id, id);
ALTER TABLE fin_document_reversal_links ADD CONSTRAINT fk_fin_reversal_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_document_reversal_links ADD CONSTRAINT fk_fin_reversal_original FOREIGN KEY (tenant_id, original_document_id) REFERENCES fin_financial_documents (tenant_id, id);
ALTER TABLE fin_document_reversal_links ADD CONSTRAINT fk_fin_reversal_reversal FOREIGN KEY (tenant_id, reversal_document_id) REFERENCES fin_financial_documents (tenant_id, id);
ALTER TABLE fin_demand_batches ADD CONSTRAINT fk_fin_demand_batches_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_demand_batches ADD CONSTRAINT fk_fin_demand_batches_campus FOREIGN KEY (tenant_id, campus_id) REFERENCES fin_campuses (tenant_id, id);
ALTER TABLE fin_demand_batches ADD CONSTRAINT fk_fin_demand_batches_session FOREIGN KEY (academic_session_id) REFERENCES academic_sessions (id);
ALTER TABLE fin_demand_batches ADD CONSTRAINT fk_fin_demand_batches_structure FOREIGN KEY (tenant_id, fee_structure_id) REFERENCES fin_fee_structures (tenant_id, id);
ALTER TABLE fin_demand_lines ADD CONSTRAINT fk_fin_demand_lines_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_demand_lines ADD CONSTRAINT fk_fin_demand_lines_sfa FOREIGN KEY (tenant_id, student_financial_account_id) REFERENCES fin_student_financial_accounts (tenant_id, id);
ALTER TABLE fin_demand_lines ADD CONSTRAINT fk_fin_demand_lines_campus FOREIGN KEY (tenant_id, campus_id) REFERENCES fin_campuses (tenant_id, id);
ALTER TABLE fin_demand_lines ADD CONSTRAINT fk_fin_demand_lines_session FOREIGN KEY (academic_session_id) REFERENCES academic_sessions (id);
ALTER TABLE fin_demand_lines ADD CONSTRAINT fk_fin_demand_lines_fy FOREIGN KEY (tenant_id, financial_year_id) REFERENCES fin_financial_years (tenant_id, id);
ALTER TABLE fin_demand_lines ADD CONSTRAINT fk_fin_demand_lines_bundle FOREIGN KEY (tenant_id, posting_bundle_id) REFERENCES fin_posting_bundles (tenant_id, id);
ALTER TABLE fin_demand_lines ADD CONSTRAINT fk_fin_demand_lines_head FOREIGN KEY (tenant_id, fee_head_id) REFERENCES fin_fee_heads (tenant_id, id);
ALTER TABLE fin_demand_lines ADD CONSTRAINT fk_fin_demand_lines_batch FOREIGN KEY (tenant_id, demand_batch_id) REFERENCES fin_demand_batches (tenant_id, id);
ALTER TABLE fin_demand_lines ADD CONSTRAINT fk_fin_demand_lines_audit FOREIGN KEY (tenant_id, audit_record_id) REFERENCES fin_audit_records (tenant_id, id);
ALTER TABLE fin_demand_line_balance_counters ADD CONSTRAINT fk_fin_demand_counters_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_demand_line_balance_counters ADD CONSTRAINT fk_fin_demand_counters_line FOREIGN KEY (tenant_id, demand_line_id) REFERENCES fin_demand_lines (tenant_id, id);
ALTER TABLE fin_collection_postings ADD CONSTRAINT fk_fin_collection_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_collection_postings ADD CONSTRAINT fk_fin_collection_sfa FOREIGN KEY (tenant_id, student_financial_account_id) REFERENCES fin_student_financial_accounts (tenant_id, id);
ALTER TABLE fin_collection_postings ADD CONSTRAINT fk_fin_collection_campus FOREIGN KEY (tenant_id, campus_id) REFERENCES fin_campuses (tenant_id, id);
ALTER TABLE fin_collection_postings ADD CONSTRAINT fk_fin_collection_session FOREIGN KEY (academic_session_id) REFERENCES academic_sessions (id);
ALTER TABLE fin_collection_postings ADD CONSTRAINT fk_fin_collection_fy FOREIGN KEY (tenant_id, financial_year_id) REFERENCES fin_financial_years (tenant_id, id);
ALTER TABLE fin_collection_postings ADD CONSTRAINT fk_fin_collection_bundle FOREIGN KEY (tenant_id, posting_bundle_id) REFERENCES fin_posting_bundles (tenant_id, id);
ALTER TABLE fin_collection_postings ADD CONSTRAINT fk_fin_collection_audit FOREIGN KEY (tenant_id, audit_record_id) REFERENCES fin_audit_records (tenant_id, id);
ALTER TABLE fin_collection_balance_counters ADD CONSTRAINT fk_fin_coll_counters_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_collection_balance_counters ADD CONSTRAINT fk_fin_coll_counters_posting FOREIGN KEY (tenant_id, collection_posting_id) REFERENCES fin_collection_postings (tenant_id, id);
ALTER TABLE fin_allocation_lines ADD CONSTRAINT fk_fin_allocation_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_allocation_lines ADD CONSTRAINT fk_fin_allocation_bundle FOREIGN KEY (tenant_id, posting_bundle_id) REFERENCES fin_posting_bundles (tenant_id, id);
ALTER TABLE fin_allocation_lines ADD CONSTRAINT fk_fin_allocation_collection FOREIGN KEY (tenant_id, collection_posting_id) REFERENCES fin_collection_postings (tenant_id, id);
ALTER TABLE fin_allocation_lines ADD CONSTRAINT fk_fin_allocation_demand FOREIGN KEY (tenant_id, demand_line_id) REFERENCES fin_demand_lines (tenant_id, id);
ALTER TABLE fin_allocation_lines ADD CONSTRAINT fk_fin_allocation_advance FOREIGN KEY (tenant_id, advance_balance_id) REFERENCES fin_advance_balances (tenant_id, id);
ALTER TABLE fin_advance_balances ADD CONSTRAINT fk_fin_advance_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_advance_balances ADD CONSTRAINT fk_fin_advance_sfa FOREIGN KEY (tenant_id, student_financial_account_id) REFERENCES fin_student_financial_accounts (tenant_id, id);
ALTER TABLE fin_recovery_buckets ADD CONSTRAINT fk_fin_recovery_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_recovery_buckets ADD CONSTRAINT fk_fin_recovery_sfa FOREIGN KEY (tenant_id, student_financial_account_id) REFERENCES fin_student_financial_accounts (tenant_id, id);
ALTER TABLE fin_adjustment_postings ADD CONSTRAINT fk_fin_adjustment_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_adjustment_postings ADD CONSTRAINT fk_fin_adjustment_sfa FOREIGN KEY (tenant_id, student_financial_account_id) REFERENCES fin_student_financial_accounts (tenant_id, id);
ALTER TABLE fin_adjustment_postings ADD CONSTRAINT fk_fin_adjustment_campus FOREIGN KEY (tenant_id, campus_id) REFERENCES fin_campuses (tenant_id, id);
ALTER TABLE fin_adjustment_postings ADD CONSTRAINT fk_fin_adjustment_session FOREIGN KEY (academic_session_id) REFERENCES academic_sessions (id);
ALTER TABLE fin_adjustment_postings ADD CONSTRAINT fk_fin_adjustment_fy FOREIGN KEY (tenant_id, financial_year_id) REFERENCES fin_financial_years (tenant_id, id);
ALTER TABLE fin_adjustment_postings ADD CONSTRAINT fk_fin_adjustment_bundle FOREIGN KEY (tenant_id, posting_bundle_id) REFERENCES fin_posting_bundles (tenant_id, id);
ALTER TABLE fin_adjustment_postings ADD CONSTRAINT fk_fin_adjustment_audit FOREIGN KEY (tenant_id, audit_record_id) REFERENCES fin_audit_records (tenant_id, id);
ALTER TABLE fin_concession_grants ADD CONSTRAINT fk_fin_concession_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_concession_grants ADD CONSTRAINT fk_fin_concession_sfa FOREIGN KEY (tenant_id, student_financial_account_id) REFERENCES fin_student_financial_accounts (tenant_id, id);
ALTER TABLE fin_fine_assessments ADD CONSTRAINT fk_fin_fine_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_fine_assessments ADD CONSTRAINT fk_fin_fine_sfa FOREIGN KEY (tenant_id, student_financial_account_id) REFERENCES fin_student_financial_accounts (tenant_id, id);
ALTER TABLE fin_deposit_balances ADD CONSTRAINT fk_fin_deposit_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_deposit_balances ADD CONSTRAINT fk_fin_deposit_sfa FOREIGN KEY (tenant_id, student_financial_account_id) REFERENCES fin_student_financial_accounts (tenant_id, id);
ALTER TABLE fin_deposit_balances ADD CONSTRAINT fk_fin_deposit_head FOREIGN KEY (tenant_id, fee_head_id) REFERENCES fin_fee_heads (tenant_id, id);
ALTER TABLE fin_payer_profiles ADD CONSTRAINT fk_fin_payer_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_payer_profiles ADD CONSTRAINT fk_fin_payer_sfa FOREIGN KEY (tenant_id, student_financial_account_id) REFERENCES fin_student_financial_accounts (tenant_id, id);
ALTER TABLE fin_commitment_locks ADD CONSTRAINT fk_fin_commitment_lock_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_commitment_locks ADD CONSTRAINT fk_fin_commitment_lock_sfa FOREIGN KEY (tenant_id, student_financial_account_id) REFERENCES fin_student_financial_accounts (tenant_id, id);
ALTER TABLE fin_dispute_cases ADD CONSTRAINT fk_fin_dispute_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_dispute_cases ADD CONSTRAINT fk_fin_dispute_sfa FOREIGN KEY (tenant_id, student_financial_account_id) REFERENCES fin_student_financial_accounts (tenant_id, id);
ALTER TABLE fin_dispute_cases ADD CONSTRAINT fk_fin_dispute_demand FOREIGN KEY (tenant_id, demand_line_id) REFERENCES fin_demand_lines (tenant_id, id);
ALTER TABLE fin_payment_plan_schedules ADD CONSTRAINT fk_fin_payment_plan_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_payment_plan_schedules ADD CONSTRAINT fk_fin_payment_plan_sfa FOREIGN KEY (tenant_id, student_financial_account_id) REFERENCES fin_student_financial_accounts (tenant_id, id);
ALTER TABLE fin_account_status_history ADD CONSTRAINT fk_fin_status_hist_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_account_status_history ADD CONSTRAINT fk_fin_status_hist_sfa FOREIGN KEY (tenant_id, student_financial_account_id) REFERENCES fin_student_financial_accounts (tenant_id, id);
ALTER TABLE fin_account_status_history ADD CONSTRAINT fk_fin_status_hist_audit FOREIGN KEY (tenant_id, audit_record_id) REFERENCES fin_audit_records (tenant_id, id);
ALTER TABLE fin_receipts ADD CONSTRAINT fk_fin_receipts_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_receipts ADD CONSTRAINT fk_fin_receipts_campus FOREIGN KEY (tenant_id, campus_id) REFERENCES fin_campuses (tenant_id, id);
ALTER TABLE fin_receipts ADD CONSTRAINT fk_fin_receipts_session FOREIGN KEY (academic_session_id) REFERENCES academic_sessions (id);
ALTER TABLE fin_receipts ADD CONSTRAINT fk_fin_receipts_collection FOREIGN KEY (tenant_id, collection_posting_id) REFERENCES fin_collection_postings (tenant_id, id);
ALTER TABLE fin_receipts ADD CONSTRAINT fk_fin_receipts_doc FOREIGN KEY (tenant_id, financial_document_id) REFERENCES fin_financial_documents (tenant_id, id);
ALTER TABLE fin_receipt_reprint_logs ADD CONSTRAINT fk_fin_reprint_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_receipt_reprint_logs ADD CONSTRAINT fk_fin_reprint_receipt FOREIGN KEY (tenant_id, receipt_id) REFERENCES fin_receipts (tenant_id, id);
ALTER TABLE fin_receipt_reprint_logs ADD CONSTRAINT fk_fin_reprint_audit FOREIGN KEY (tenant_id, audit_record_id) REFERENCES fin_audit_records (tenant_id, id);
ALTER TABLE fin_refund_cases ADD CONSTRAINT fk_fin_refund_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_refund_cases ADD CONSTRAINT fk_fin_refund_sfa FOREIGN KEY (tenant_id, student_financial_account_id) REFERENCES fin_student_financial_accounts (tenant_id, id);
ALTER TABLE fin_refund_cases ADD CONSTRAINT fk_fin_refund_campus FOREIGN KEY (tenant_id, campus_id) REFERENCES fin_campuses (tenant_id, id);
ALTER TABLE fin_refund_case_approvals ADD CONSTRAINT fk_fin_refund_approval_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_refund_case_approvals ADD CONSTRAINT fk_fin_refund_approval_case FOREIGN KEY (tenant_id, refund_case_id) REFERENCES fin_refund_cases (tenant_id, id);
ALTER TABLE fin_exit_settlement_records ADD CONSTRAINT fk_fin_exit_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_exit_settlement_records ADD CONSTRAINT fk_fin_exit_sfa FOREIGN KEY (tenant_id, student_financial_account_id) REFERENCES fin_student_financial_accounts (tenant_id, id);
ALTER TABLE fin_exit_settlement_records ADD CONSTRAINT fk_fin_exit_audit FOREIGN KEY (tenant_id, audit_record_id) REFERENCES fin_audit_records (tenant_id, id);
ALTER TABLE fin_opening_balance_import_batches ADD CONSTRAINT fk_fin_opening_batch_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_opening_balance_import_lines ADD CONSTRAINT fk_fin_opening_lines_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_opening_balance_import_lines ADD CONSTRAINT fk_fin_opening_lines_batch FOREIGN KEY (tenant_id, opening_balance_import_batch_id) REFERENCES fin_opening_balance_import_batches (tenant_id, id);
ALTER TABLE fin_opening_balance_import_lines ADD CONSTRAINT fk_fin_opening_lines_sfa FOREIGN KEY (tenant_id, student_financial_account_id) REFERENCES fin_student_financial_accounts (tenant_id, id);
ALTER TABLE fin_opening_balance_import_lines ADD CONSTRAINT fk_fin_opening_lines_head FOREIGN KEY (tenant_id, fee_head_id) REFERENCES fin_fee_heads (tenant_id, id);
ALTER TABLE fin_pass_through_remittance_obligations ADD CONSTRAINT fk_fin_pass_through_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_pass_through_remittance_obligations ADD CONSTRAINT fk_fin_pass_through_campus FOREIGN KEY (tenant_id, campus_id) REFERENCES fin_campuses (tenant_id, id);
ALTER TABLE fin_pass_through_remittance_obligations ADD CONSTRAINT fk_fin_pass_through_head FOREIGN KEY (tenant_id, fee_head_id) REFERENCES fin_fee_heads (tenant_id, id);
ALTER TABLE fin_simulation_projection_runs ADD CONSTRAINT fk_fin_sim_runs_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_simulation_projection_runs ADD CONSTRAINT fk_fin_sim_runs_session FOREIGN KEY (academic_session_id) REFERENCES academic_sessions (id);
ALTER TABLE fin_simulation_projection_lines ADD CONSTRAINT fk_fin_sim_lines_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_simulation_projection_lines ADD CONSTRAINT fk_fin_sim_lines_run FOREIGN KEY (tenant_id, simulation_projection_run_id) REFERENCES fin_simulation_projection_runs (tenant_id, id);
ALTER TABLE fin_simulation_projection_lines ADD CONSTRAINT fk_fin_sim_lines_student FOREIGN KEY (student_id) REFERENCES users (id);
ALTER TABLE fin_financial_document_payload_bindings ADD CONSTRAINT fk_fin_payload_bindings_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_financial_document_payload_bindings ADD CONSTRAINT fk_fin_payload_bindings_doc FOREIGN KEY (tenant_id, financial_document_id) REFERENCES fin_financial_documents (tenant_id, id);
ALTER TABLE fin_financial_document_payload_bindings ADD CONSTRAINT fk_fin_payload_bindings_demand FOREIGN KEY (tenant_id, demand_line_id) REFERENCES fin_demand_lines (tenant_id, id);
ALTER TABLE fin_financial_document_payload_bindings ADD CONSTRAINT fk_fin_payload_bindings_collection FOREIGN KEY (tenant_id, collection_posting_id) REFERENCES fin_collection_postings (tenant_id, id);
ALTER TABLE fin_financial_document_payload_bindings ADD CONSTRAINT fk_fin_payload_bindings_adjustment FOREIGN KEY (tenant_id, adjustment_posting_id) REFERENCES fin_adjustment_postings (tenant_id, id);
SET FOREIGN_KEY_CHECKS = 1;
