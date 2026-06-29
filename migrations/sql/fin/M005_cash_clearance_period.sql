-- AcademyOS Financial ERP DDL
-- PDM v1.1.1 | MySQL 8.0+ | Phase M5 — Cash, clearance, period close & legal holds

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE fin_cashier_shifts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  campus_id BIGINT UNSIGNED NOT NULL,
  shift_number VARCHAR(32) NOT NULL,
  opened_by INT NOT NULL,
  opened_at DATETIME(6) NOT NULL,
  closed_by INT NULL,
  closed_at DATETIME(6) NULL,
  opening_float_amount DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  closing_total_amount DECIMAL(19,4) NULL,
  variance_amount DECIMAL(19,4) NULL,
  shift_state VARCHAR(32) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_cashier_shifts_tenant (tenant_id, id),
  KEY idx_fin_cashier_shifts (tenant_id, campus_id, shift_state)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_shift_collection_summaries (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  cashier_shift_id BIGINT UNSIGNED NOT NULL,
  payment_mode VARCHAR(32) NOT NULL,
  total_amount DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  transaction_count INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_shift_summaries (tenant_id, cashier_shift_id, payment_mode)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_cashier_attributions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  collection_posting_id BIGINT UNSIGNED NOT NULL,
  cashier_shift_id BIGINT UNSIGNED NOT NULL,
  cashier_user_id INT NOT NULL,
  attributed_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_cashier_attributions (tenant_id, collection_posting_id),
  KEY idx_fin_cashier_attr_shift (tenant_id, cashier_shift_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_bank_deposit_batches (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  campus_id BIGINT UNSIGNED NOT NULL,
  deposit_date DATE NOT NULL,
  bank_reference VARCHAR(128) NULL,
  deposit_state VARCHAR(32) NOT NULL,
  total_amount DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  deposited_by INT NULL,
  deposited_at DATETIME(6) NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_bank_deposit_batches_tenant (tenant_id, id),
  KEY idx_fin_bank_deposits (tenant_id, campus_id, deposit_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_bank_deposit_lines (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  bank_deposit_batch_id BIGINT UNSIGNED NOT NULL,
  collection_posting_id BIGINT UNSIGNED NULL,
  payment_mode VARCHAR(32) NULL,
  line_amount DECIMAL(19,4) NOT NULL,
  line_state VARCHAR(32) NOT NULL DEFAULT 'PENDING',
  PRIMARY KEY (id),
  KEY idx_fin_bank_deposit_lines (tenant_id, bank_deposit_batch_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_gateway_settlements (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  campus_id BIGINT UNSIGNED NOT NULL,
  merchant_identity_id BIGINT UNSIGNED NOT NULL,
  payout_reference VARCHAR(128) NOT NULL,
  settlement_amount DECIMAL(19,4) NOT NULL,
  settlement_date DATE NOT NULL,
  settlement_state VARCHAR(32) NOT NULL,
  utr_reference VARCHAR(64) NULL,
  settled_at DATETIME(6) NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_gateway_settlements_tenant (tenant_id, id),
  KEY idx_fin_gateway_settlements (tenant_id, merchant_identity_id, settlement_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_gateway_settlement_matches (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  gateway_settlement_id BIGINT UNSIGNED NOT NULL,
  collection_posting_id BIGINT UNSIGNED NOT NULL,
  gateway_reference VARCHAR(128) NOT NULL,
  matched_amount DECIMAL(19,4) NOT NULL,
  matched_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_fin_gateway_matches (tenant_id, gateway_settlement_id),
  KEY idx_fin_gateway_matches_collection (tenant_id, collection_posting_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_suspense_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  campus_id BIGINT UNSIGNED NOT NULL,
  amount DECIMAL(19,4) NOT NULL,
  currency_code CHAR(3) NOT NULL DEFAULT 'INR',
  suspense_reason VARCHAR(32) NOT NULL,
  gateway_reference VARCHAR(128) NULL,
  utr_reference VARCHAR(64) NULL,
  suspense_state VARCHAR(32) NOT NULL DEFAULT 'OPEN',
  resolved_collection_posting_id BIGINT UNSIGNED NULL,
  resolved_refund_case_id BIGINT UNSIGNED NULL,
  sla_due_at DATETIME(6) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  KEY idx_fin_suspense_sla (tenant_id, suspense_state, sla_due_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_cheque_clearance_records (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  collection_posting_id BIGINT UNSIGNED NOT NULL,
  cheque_number VARCHAR(32) NOT NULL,
  cheque_date DATE NOT NULL,
  bank_name VARCHAR(100) NULL,
  clearance_state VARCHAR(32) NOT NULL DEFAULT 'PENDING',
  cleared_at DATETIME(6) NULL,
  bounce_charge_demand_line_id BIGINT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_cheque_clearance (tenant_id, collection_posting_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_cash_in_transit_records (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  cashier_shift_id BIGINT UNSIGNED NOT NULL,
  amount DECIMAL(19,4) NOT NULL,
  in_transit_state VARCHAR(32) NOT NULL DEFAULT 'IN_TRANSIT',
  bank_deposit_batch_id BIGINT UNSIGNED NULL,
  initiated_at DATETIME(6) NOT NULL,
  deposited_at DATETIME(6) NULL,
  PRIMARY KEY (id),
  KEY idx_fin_cash_in_transit (tenant_id, cashier_shift_id, in_transit_state)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_clearance_profiles (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  campus_id BIGINT UNSIGNED NULL,
  profile_name VARCHAR(100) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  deleted_at DATETIME(6) NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_clearance_profiles_tenant (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_gate_definitions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  clearance_profile_id BIGINT UNSIGNED NOT NULL,
  gate_type VARCHAR(32) NOT NULL,
  mandatory_head_filter_json JSON NOT NULL,
  threshold_json JSON NOT NULL,
  independent_of_tuition TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_gate_definitions (tenant_id, clearance_profile_id, gate_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_student_clearance_evaluations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_id INT NOT NULL,
  academic_session_id INT NOT NULL,
  gate_type VARCHAR(32) NOT NULL,
  evaluation_result VARCHAR(32) NOT NULL,
  blocked_amount DECIMAL(19,4) NULL,
  snapshot_json JSON NOT NULL,
  evaluated_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_clearance_eval_tenant (tenant_id, id),
  KEY idx_fin_clearance_eval (tenant_id, student_id, academic_session_id, gate_type, evaluated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_gate_override_authorizations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  clearance_evaluation_id BIGINT UNSIGNED NOT NULL,
  override_state VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
  expires_at DATETIME(6) NOT NULL,
  approved_by INT NOT NULL,
  attachment_ref VARCHAR(255) NULL,
  audit_record_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  KEY idx_fin_gate_overrides (tenant_id, override_state, expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_defaulter_escalation_records (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_financial_account_id BIGINT UNSIGNED NOT NULL,
  escalation_stage VARCHAR(32) NOT NULL,
  escalated_at DATETIME(6) NOT NULL,
  notes TEXT NULL,
  PRIMARY KEY (id),
  KEY idx_fin_defaulter_escalation (tenant_id, student_financial_account_id, escalated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_session_close_checkpoints (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  campus_id BIGINT UNSIGNED NOT NULL,
  academic_session_id INT NOT NULL,
  close_state VARCHAR(32) NOT NULL DEFAULT 'IN_PROGRESS',
  closed_at DATETIME(6) NULL,
  closed_by INT NULL,
  trial_balance_snapshot_id BIGINT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_session_close (tenant_id, campus_id, academic_session_id),
  UNIQUE KEY uq_fin_session_close_tenant (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_close_checklist_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  session_close_checkpoint_id BIGINT UNSIGNED NOT NULL,
  checklist_code VARCHAR(64) NOT NULL,
  item_state VARCHAR(32) NOT NULL,
  resolved_at DATETIME(6) NULL,
  resolved_by INT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_close_checklist (tenant_id, session_close_checkpoint_id, checklist_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_financial_year_close_checkpoints (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  financial_year_id BIGINT UNSIGNED NOT NULL,
  close_state VARCHAR(32) NOT NULL DEFAULT 'OPEN',
  closed_at DATETIME(6) NULL,
  closed_by INT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_fy_close (tenant_id, financial_year_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_gst_period_close_checkpoints (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  gst_return_period_id BIGINT UNSIGNED NOT NULL,
  close_state VARCHAR(32) NOT NULL DEFAULT 'OPEN',
  closed_at DATETIME(6) NULL,
  closed_by INT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_gst_close (tenant_id, gst_return_period_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_period_reopen_authorizations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  scope_type VARCHAR(32) NOT NULL,
  scope_id BIGINT UNSIGNED NOT NULL,
  authorized_by INT NOT NULL,
  authorized_at DATETIME(6) NOT NULL,
  expires_at DATETIME(6) NOT NULL,
  restatement_required TINYINT(1) NOT NULL DEFAULT 0,
  audit_record_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  KEY idx_fin_period_reopen (tenant_id, scope_type, scope_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_statutory_register_snapshots (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  register_type VARCHAR(32) NOT NULL,
  session_close_checkpoint_id BIGINT UNSIGNED NOT NULL,
  compiled_at DATETIME(6) NOT NULL,
  file_ref VARCHAR(255) NULL,
  snapshot_json JSON NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_register_snapshots_tenant (tenant_id, id),
  KEY idx_fin_register_snapshots (tenant_id, session_close_checkpoint_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_register_lines (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  statutory_register_snapshot_id BIGINT UNSIGNED NOT NULL,
  line_no INT UNSIGNED NOT NULL,
  head_code VARCHAR(50) NULL,
  aggregate_amount DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  detail_json JSON NULL,
  PRIMARY KEY (id),
  KEY idx_fin_register_lines (tenant_id, statutory_register_snapshot_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_trial_balance_snapshots (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  session_close_checkpoint_id BIGINT UNSIGNED NOT NULL,
  total_demand DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  total_collection DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  total_waiver DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  total_write_off DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  total_recovery DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  total_outstanding DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  captured_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_trial_balance (tenant_id, session_close_checkpoint_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_legal_holds (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  hold_scope_type VARCHAR(32) NOT NULL,
  hold_scope_id BIGINT UNSIGNED NOT NULL,
  hold_reason VARCHAR(255) NOT NULL,
  hold_state VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
  placed_by INT NOT NULL,
  placed_at DATETIME(6) NOT NULL,
  released_at DATETIME(6) NULL,
  audit_record_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  KEY idx_fin_legal_holds (tenant_id, hold_scope_type, hold_scope_id, hold_state)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Foreign keys
-- ---------------------------------------------------------------------------

ALTER TABLE fin_cashier_shifts ADD CONSTRAINT fk_fin_cashier_shifts_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_cashier_shifts ADD CONSTRAINT fk_fin_cashier_shifts_campus FOREIGN KEY (tenant_id, campus_id) REFERENCES fin_campuses (tenant_id, id);
ALTER TABLE fin_shift_collection_summaries ADD CONSTRAINT fk_fin_shift_summaries_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_shift_collection_summaries ADD CONSTRAINT fk_fin_shift_summaries_shift FOREIGN KEY (tenant_id, cashier_shift_id) REFERENCES fin_cashier_shifts (tenant_id, id);
ALTER TABLE fin_cashier_attributions ADD CONSTRAINT fk_fin_cashier_attr_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_cashier_attributions ADD CONSTRAINT fk_fin_cashier_attr_collection FOREIGN KEY (tenant_id, collection_posting_id) REFERENCES fin_collection_postings (tenant_id, id);
ALTER TABLE fin_cashier_attributions ADD CONSTRAINT fk_fin_cashier_attr_shift FOREIGN KEY (tenant_id, cashier_shift_id) REFERENCES fin_cashier_shifts (tenant_id, id);
ALTER TABLE fin_bank_deposit_batches ADD CONSTRAINT fk_fin_bank_batch_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_bank_deposit_batches ADD CONSTRAINT fk_fin_bank_batch_campus FOREIGN KEY (tenant_id, campus_id) REFERENCES fin_campuses (tenant_id, id);
ALTER TABLE fin_bank_deposit_lines ADD CONSTRAINT fk_fin_bank_lines_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_bank_deposit_lines ADD CONSTRAINT fk_fin_bank_lines_batch FOREIGN KEY (tenant_id, bank_deposit_batch_id) REFERENCES fin_bank_deposit_batches (tenant_id, id);
ALTER TABLE fin_bank_deposit_lines ADD CONSTRAINT fk_fin_bank_lines_collection FOREIGN KEY (tenant_id, collection_posting_id) REFERENCES fin_collection_postings (tenant_id, id);
ALTER TABLE fin_gateway_settlements ADD CONSTRAINT fk_fin_gateway_settle_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_gateway_settlements ADD CONSTRAINT fk_fin_gateway_settle_campus FOREIGN KEY (tenant_id, campus_id) REFERENCES fin_campuses (tenant_id, id);
ALTER TABLE fin_gateway_settlements ADD CONSTRAINT fk_fin_gateway_settle_merchant FOREIGN KEY (tenant_id, merchant_identity_id) REFERENCES fin_merchant_identities (tenant_id, id);
ALTER TABLE fin_gateway_settlement_matches ADD CONSTRAINT fk_fin_gateway_match_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_gateway_settlement_matches ADD CONSTRAINT fk_fin_gateway_match_settle FOREIGN KEY (tenant_id, gateway_settlement_id) REFERENCES fin_gateway_settlements (tenant_id, id);
ALTER TABLE fin_gateway_settlement_matches ADD CONSTRAINT fk_fin_gateway_match_collection FOREIGN KEY (tenant_id, collection_posting_id) REFERENCES fin_collection_postings (tenant_id, id);
ALTER TABLE fin_suspense_items ADD CONSTRAINT fk_fin_suspense_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_suspense_items ADD CONSTRAINT fk_fin_suspense_campus FOREIGN KEY (tenant_id, campus_id) REFERENCES fin_campuses (tenant_id, id);
ALTER TABLE fin_cheque_clearance_records ADD CONSTRAINT fk_fin_cheque_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_cheque_clearance_records ADD CONSTRAINT fk_fin_cheque_collection FOREIGN KEY (tenant_id, collection_posting_id) REFERENCES fin_collection_postings (tenant_id, id);
ALTER TABLE fin_cash_in_transit_records ADD CONSTRAINT fk_fin_cit_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_cash_in_transit_records ADD CONSTRAINT fk_fin_cit_shift FOREIGN KEY (tenant_id, cashier_shift_id) REFERENCES fin_cashier_shifts (tenant_id, id);
ALTER TABLE fin_cash_in_transit_records ADD CONSTRAINT fk_fin_cit_deposit FOREIGN KEY (tenant_id, bank_deposit_batch_id) REFERENCES fin_bank_deposit_batches (tenant_id, id);
ALTER TABLE fin_clearance_profiles ADD CONSTRAINT fk_fin_clearance_profiles_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_gate_definitions ADD CONSTRAINT fk_fin_gate_def_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_gate_definitions ADD CONSTRAINT fk_fin_gate_def_profile FOREIGN KEY (tenant_id, clearance_profile_id) REFERENCES fin_clearance_profiles (tenant_id, id);
ALTER TABLE fin_student_clearance_evaluations ADD CONSTRAINT fk_fin_clearance_eval_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_student_clearance_evaluations ADD CONSTRAINT fk_fin_clearance_eval_student FOREIGN KEY (student_id) REFERENCES users (id);
ALTER TABLE fin_student_clearance_evaluations ADD CONSTRAINT fk_fin_clearance_eval_session FOREIGN KEY (academic_session_id) REFERENCES academic_sessions (id);
ALTER TABLE fin_gate_override_authorizations ADD CONSTRAINT fk_fin_gate_override_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_gate_override_authorizations ADD CONSTRAINT fk_fin_gate_override_eval FOREIGN KEY (tenant_id, clearance_evaluation_id) REFERENCES fin_student_clearance_evaluations (tenant_id, id);
ALTER TABLE fin_gate_override_authorizations ADD CONSTRAINT fk_fin_gate_override_audit FOREIGN KEY (tenant_id, audit_record_id) REFERENCES fin_audit_records (tenant_id, id);
ALTER TABLE fin_defaulter_escalation_records ADD CONSTRAINT fk_fin_defaulter_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_defaulter_escalation_records ADD CONSTRAINT fk_fin_defaulter_sfa FOREIGN KEY (tenant_id, student_financial_account_id) REFERENCES fin_student_financial_accounts (tenant_id, id);
ALTER TABLE fin_session_close_checkpoints ADD CONSTRAINT fk_fin_session_close_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_session_close_checkpoints ADD CONSTRAINT fk_fin_session_close_campus FOREIGN KEY (tenant_id, campus_id) REFERENCES fin_campuses (tenant_id, id);
ALTER TABLE fin_session_close_checkpoints ADD CONSTRAINT fk_fin_session_close_session FOREIGN KEY (academic_session_id) REFERENCES academic_sessions (id);
ALTER TABLE fin_close_checklist_items ADD CONSTRAINT fk_fin_close_checklist_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_close_checklist_items ADD CONSTRAINT fk_fin_close_checklist_cp FOREIGN KEY (tenant_id, session_close_checkpoint_id) REFERENCES fin_session_close_checkpoints (tenant_id, id);
ALTER TABLE fin_financial_year_close_checkpoints ADD CONSTRAINT fk_fin_fy_close_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_financial_year_close_checkpoints ADD CONSTRAINT fk_fin_fy_close_fy FOREIGN KEY (tenant_id, financial_year_id) REFERENCES fin_financial_years (tenant_id, id);
ALTER TABLE fin_gst_period_close_checkpoints ADD CONSTRAINT fk_fin_gst_close_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_gst_period_close_checkpoints ADD CONSTRAINT fk_fin_gst_close_period FOREIGN KEY (tenant_id, gst_return_period_id) REFERENCES fin_gst_return_periods (tenant_id, id);
ALTER TABLE fin_period_reopen_authorizations ADD CONSTRAINT fk_fin_reopen_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_period_reopen_authorizations ADD CONSTRAINT fk_fin_reopen_audit FOREIGN KEY (tenant_id, audit_record_id) REFERENCES fin_audit_records (tenant_id, id);
ALTER TABLE fin_statutory_register_snapshots ADD CONSTRAINT fk_fin_reg_snap_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_statutory_register_snapshots ADD CONSTRAINT fk_fin_reg_snap_close FOREIGN KEY (tenant_id, session_close_checkpoint_id) REFERENCES fin_session_close_checkpoints (tenant_id, id);
ALTER TABLE fin_register_lines ADD CONSTRAINT fk_fin_reg_lines_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_register_lines ADD CONSTRAINT fk_fin_reg_lines_snap FOREIGN KEY (tenant_id, statutory_register_snapshot_id) REFERENCES fin_statutory_register_snapshots (tenant_id, id);
ALTER TABLE fin_trial_balance_snapshots ADD CONSTRAINT fk_fin_trial_bal_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_trial_balance_snapshots ADD CONSTRAINT fk_fin_trial_bal_close FOREIGN KEY (tenant_id, session_close_checkpoint_id) REFERENCES fin_session_close_checkpoints (tenant_id, id);
ALTER TABLE fin_legal_holds ADD CONSTRAINT fk_fin_legal_holds_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_legal_holds ADD CONSTRAINT fk_fin_legal_holds_audit FOREIGN KEY (tenant_id, audit_record_id) REFERENCES fin_audit_records (tenant_id, id);
SET FOREIGN_KEY_CHECKS = 1;
