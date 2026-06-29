-- AcademyOS Financial ERP DDL
-- PDM v1.1.1 | MySQL 8.0+ | Phase M7 — Operations, AP & GL export (SA-10–15)

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE fin_transport_routes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  campus_id BIGINT UNSIGNED NOT NULL,
  route_code VARCHAR(50) NOT NULL,
  route_name VARCHAR(150) NOT NULL,
  operator_vendor_id BIGINT UNSIGNED NULL,
  is_pass_through TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  deleted_at DATETIME(6) NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_transport_routes (tenant_id, campus_id, route_code),
  UNIQUE KEY uq_fin_transport_routes_tenant (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_transport_zones (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  transport_route_id BIGINT UNSIGNED NOT NULL,
  zone_code VARCHAR(50) NOT NULL,
  zone_name VARCHAR(100) NOT NULL,
  distance_km DECIMAL(8,2) NULL,
  monthly_fee_amount DECIMAL(19,4) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_transport_zones (tenant_id, transport_route_id, zone_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_student_transport_assignments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_id INT NOT NULL,
  campus_id BIGINT UNSIGNED NOT NULL,
  academic_session_id INT NOT NULL,
  transport_route_id BIGINT UNSIGNED NOT NULL,
  transport_zone_id BIGINT UNSIGNED NULL,
  assignment_state VARCHAR(32) NOT NULL,
  effective_from DATE NOT NULL,
  effective_to DATE NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  deleted_at DATETIME(6) NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_transport_assignments_tenant (tenant_id, id),
  KEY idx_fin_transport_assignments (tenant_id, student_id, academic_session_id, assignment_state)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_transport_passes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_transport_assignment_id BIGINT UNSIGNED NOT NULL,
  pass_number VARCHAR(64) NOT NULL,
  pass_state VARCHAR(32) NOT NULL,
  issued_at DATETIME(6) NULL,
  clearance_evaluation_id BIGINT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_transport_passes (tenant_id, pass_number)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_transport_charge_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_transport_assignment_id BIGINT UNSIGNED NOT NULL,
  student_financial_account_id BIGINT UNSIGNED NOT NULL,
  campus_id BIGINT UNSIGNED NOT NULL,
  academic_session_id INT NOT NULL,
  request_type VARCHAR(32) NOT NULL,
  request_state VARCHAR(32) NOT NULL,
  integration_reference VARCHAR(128) NOT NULL,
  integration_domain VARCHAR(32) NOT NULL DEFAULT 'TRANSPORT',
  amount DECIMAL(19,4) NOT NULL,
  pro_rata_json JSON NULL,
  effective_from DATE NOT NULL,
  effective_to DATE NULL,
  posted_demand_line_id BIGINT UNSIGNED NULL,
  posted_adjustment_id BIGINT UNSIGNED NULL,
  requested_at DATETIME(6) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_transport_charge_tenant (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_hostel_allocations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_id INT NOT NULL,
  campus_id BIGINT UNSIGNED NOT NULL,
  academic_session_id INT NOT NULL,
  hostel_block_code VARCHAR(50) NOT NULL,
  room_number VARCHAR(20) NOT NULL,
  allocation_state VARCHAR(32) NOT NULL,
  check_in_date DATE NOT NULL,
  check_out_date DATE NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  deleted_at DATETIME(6) NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_hostel_allocations_tenant (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_mess_plans (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  hostel_allocation_id BIGINT UNSIGNED NOT NULL,
  plan_code VARCHAR(50) NOT NULL,
  monthly_amount DECIMAL(19,4) NOT NULL,
  meal_count INT UNSIGNED NULL,
  plan_state VARCHAR(32) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_mess_plans (tenant_id, hostel_allocation_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_hostel_charge_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  hostel_allocation_id BIGINT UNSIGNED NOT NULL,
  student_financial_account_id BIGINT UNSIGNED NOT NULL,
  campus_id BIGINT UNSIGNED NOT NULL,
  academic_session_id INT NOT NULL,
  request_type VARCHAR(32) NOT NULL,
  request_state VARCHAR(32) NOT NULL,
  integration_reference VARCHAR(128) NOT NULL,
  integration_domain VARCHAR(32) NOT NULL DEFAULT 'HOSTEL',
  amount DECIMAL(19,4) NOT NULL,
  pro_rata_json JSON NULL,
  effective_from DATE NOT NULL,
  effective_to DATE NULL,
  posted_demand_line_id BIGINT UNSIGNED NULL,
  posted_adjustment_id BIGINT UNSIGNED NULL,
  requested_at DATETIME(6) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_hostel_charge_tenant (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_hostel_clearance_checklists (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  hostel_allocation_id BIGINT UNSIGNED NOT NULL,
  exit_settlement_record_id BIGINT UNSIGNED NULL,
  checklist_json JSON NOT NULL,
  checklist_state VARCHAR(32) NOT NULL,
  completed_at DATETIME(6) NULL,
  PRIMARY KEY (id),
  KEY idx_fin_hostel_clearance (tenant_id, hostel_allocation_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_hostel_damage_incidents (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  hostel_allocation_id BIGINT UNSIGNED NOT NULL,
  incident_reference VARCHAR(64) NOT NULL,
  damage_amount DECIMAL(19,4) NOT NULL,
  debit_adjustment_id BIGINT UNSIGNED NULL,
  inventory_incident_ref VARCHAR(128) NULL,
  incident_state VARCHAR(32) NOT NULL,
  reported_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_hostel_damage (tenant_id, incident_reference)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_stock_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  campus_id BIGINT UNSIGNED NOT NULL,
  item_code VARCHAR(50) NOT NULL,
  item_name VARCHAR(150) NOT NULL,
  unit_of_measure VARCHAR(20) NOT NULL,
  hsn_sac_code VARCHAR(20) NULL,
  on_hand_qty DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  reorder_level DECIMAL(19,4) NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  deleted_at DATETIME(6) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_stock_items (tenant_id, campus_id, item_code),
  UNIQUE KEY uq_fin_stock_items_tenant (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_stock_movements (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  stock_item_id BIGINT UNSIGNED NOT NULL,
  movement_type VARCHAR(32) NOT NULL,
  quantity_delta DECIMAL(19,4) NOT NULL,
  reference_type VARCHAR(32) NULL,
  reference_id BIGINT UNSIGNED NULL,
  moved_at DATETIME(6) NOT NULL,
  audit_record_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  KEY idx_fin_stock_movements (tenant_id, stock_item_id, moved_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_store_issues (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  campus_id BIGINT UNSIGNED NOT NULL,
  student_id INT NOT NULL,
  stock_item_id BIGINT UNSIGNED NOT NULL,
  quantity DECIMAL(19,4) NOT NULL,
  issue_state VARCHAR(32) NOT NULL,
  store_sale_charge_request_id BIGINT UNSIGNED NULL,
  concession_grant_id BIGINT UNSIGNED NULL,
  issued_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_fin_store_issues (tenant_id, student_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_store_returns (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  store_issue_id BIGINT UNSIGNED NOT NULL,
  quantity DECIMAL(19,4) NOT NULL,
  return_state VARCHAR(32) NOT NULL,
  returned_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_fin_store_returns (tenant_id, store_issue_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_store_sale_charge_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  student_id INT NOT NULL,
  student_financial_account_id BIGINT UNSIGNED NOT NULL,
  campus_id BIGINT UNSIGNED NOT NULL,
  integration_reference VARCHAR(128) NOT NULL,
  integration_domain VARCHAR(32) NOT NULL DEFAULT 'STORE',
  sale_type VARCHAR(32) NOT NULL,
  amount DECIMAL(19,4) NOT NULL,
  request_state VARCHAR(32) NOT NULL,
  posted_demand_line_id BIGINT UNSIGNED NULL,
  posted_collection_id BIGINT UNSIGNED NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_store_sale_tenant (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_store_fulfillment_obligations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  store_sale_charge_request_id BIGINT UNSIGNED NOT NULL,
  stock_item_id BIGINT UNSIGNED NOT NULL,
  backlog_qty DECIMAL(19,4) NOT NULL,
  obligation_state VARCHAR(32) NOT NULL,
  sla_due_at DATETIME(6) NULL,
  PRIMARY KEY (id),
  KEY idx_fin_store_fulfillment (tenant_id, obligation_state, sla_due_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_inventory_return_credit_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  store_return_id BIGINT UNSIGNED NOT NULL,
  credit_amount DECIMAL(19,4) NOT NULL,
  request_state VARCHAR(32) NOT NULL,
  posted_adjustment_id BIGINT UNSIGNED NULL,
  PRIMARY KEY (id),
  KEY idx_fin_inv_return_credit (tenant_id, store_return_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_staff_ward_concession_directives (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  employee_user_id INT NOT NULL,
  student_id INT NOT NULL,
  student_financial_account_id BIGINT UNSIGNED NULL,
  concession_template_json JSON NOT NULL,
  effective_from DATE NOT NULL,
  effective_to DATE NULL,
  directive_state VARCHAR(32) NOT NULL,
  concession_grant_id BIGINT UNSIGNED NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  deleted_at DATETIME(6) NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  KEY idx_fin_staff_ward (tenant_id, employee_user_id, directive_state)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_payroll_deduction_netting_directives (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  employee_user_id INT NOT NULL,
  student_financial_account_id BIGINT UNSIGNED NOT NULL,
  monthly_amount DECIMAL(19,4) NOT NULL,
  effective_from DATE NOT NULL,
  effective_to DATE NULL,
  directive_state VARCHAR(32) NOT NULL,
  last_netting_adjustment_id BIGINT UNSIGNED NULL,
  PRIMARY KEY (id),
  KEY idx_fin_payroll_netting (tenant_id, employee_user_id, directive_state)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_nbfc_disbursement_notices (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  sponsor_reference VARCHAR(128) NOT NULL,
  student_financial_account_id BIGINT UNSIGNED NOT NULL,
  disbursed_amount DECIMAL(19,4) NOT NULL,
  notice_state VARCHAR(32) NOT NULL,
  posted_collection_id BIGINT UNSIGNED NULL,
  received_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_nbfc_notices (tenant_id, sponsor_reference)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_vendors (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  vendor_code VARCHAR(50) NOT NULL,
  vendor_name VARCHAR(200) NOT NULL,
  gstin VARCHAR(15) NULL,
  pan VARCHAR(10) NULL,
  vendor_state VARCHAR(32) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  deleted_at DATETIME(6) NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_vendors (tenant_id, vendor_code),
  UNIQUE KEY uq_fin_vendors_tenant (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_purchase_orders (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  campus_id BIGINT UNSIGNED NOT NULL,
  vendor_id BIGINT UNSIGNED NOT NULL,
  po_number VARCHAR(64) NOT NULL,
  po_state VARCHAR(32) NOT NULL,
  total_amount DECIMAL(19,4) NOT NULL,
  ordered_at DATETIME(6) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  deleted_at DATETIME(6) NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_purchase_orders (tenant_id, campus_id, po_number),
  UNIQUE KEY uq_fin_purchase_orders_tenant (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_purchase_order_lines (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  purchase_order_id BIGINT UNSIGNED NOT NULL,
  line_no INT UNSIGNED NOT NULL,
  description VARCHAR(255) NOT NULL,
  quantity DECIMAL(19,4) NOT NULL,
  unit_price DECIMAL(19,4) NOT NULL,
  line_amount DECIMAL(19,4) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_po_lines (tenant_id, purchase_order_id, line_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_goods_receipts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  campus_id BIGINT UNSIGNED NOT NULL,
  purchase_order_id BIGINT UNSIGNED NOT NULL,
  grn_number VARCHAR(64) NOT NULL,
  receipt_state VARCHAR(32) NOT NULL,
  received_at DATETIME(6) NOT NULL,
  stock_movement_id BIGINT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_goods_receipts (tenant_id, campus_id, grn_number)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_vendor_invoices (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  campus_id BIGINT UNSIGNED NOT NULL,
  financial_year_id BIGINT UNSIGNED NOT NULL,
  vendor_id BIGINT UNSIGNED NOT NULL,
  goods_receipt_id BIGINT UNSIGNED NULL,
  invoice_number VARCHAR(64) NOT NULL,
  invoice_date DATE NOT NULL,
  total_amount DECIMAL(19,4) NOT NULL,
  tds_amount DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  invoice_state VARCHAR(32) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  deleted_at DATETIME(6) NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_vendor_invoices (tenant_id, vendor_id, invoice_number),
  UNIQUE KEY uq_fin_vendor_invoices_tenant (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_vendor_invoice_lines (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  vendor_invoice_id BIGINT UNSIGNED NOT NULL,
  line_no INT UNSIGNED NOT NULL,
  description VARCHAR(255) NOT NULL,
  amount DECIMAL(19,4) NOT NULL,
  hsn_sac_code VARCHAR(20) NULL,
  gst_amount DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_vendor_inv_lines (tenant_id, vendor_invoice_id, line_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_vendor_payments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  campus_id BIGINT UNSIGNED NOT NULL,
  financial_year_id BIGINT UNSIGNED NOT NULL,
  vendor_invoice_id BIGINT UNSIGNED NOT NULL,
  payment_reference VARCHAR(128) NOT NULL,
  payment_mode VARCHAR(32) NOT NULL,
  paid_amount DECIMAL(19,4) NOT NULL,
  paid_at DATETIME(6) NOT NULL,
  audit_record_id BIGINT UNSIGNED NOT NULL,
  payment_state VARCHAR(32) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_vendor_payments (tenant_id, payment_reference)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_gl_account_roles (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  role_code VARCHAR(64) NOT NULL,
  role_name VARCHAR(150) NOT NULL,
  role_category VARCHAR(32) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  deleted_at DATETIME(6) NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_gl_roles (tenant_id, role_code),
  UNIQUE KEY uq_fin_gl_roles_tenant (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_chart_of_accounts_mappings (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  fee_head_id BIGINT UNSIGNED NOT NULL,
  gl_account_role_id BIGINT UNSIGNED NOT NULL,
  external_account_code VARCHAR(64) NULL,
  effective_from DATE NOT NULL,
  effective_to DATE NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  deleted_at DATETIME(6) NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_coa_mappings (tenant_id, fee_head_id, effective_from),
  KEY idx_fin_coa_mappings (tenant_id, fee_head_id, effective_to)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_accounting_policy_packs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  pack_code VARCHAR(50) NOT NULL,
  pack_version INT UNSIGNED NOT NULL,
  recognition_policy_json JSON NOT NULL,
  effective_from DATE NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  deleted_at DATETIME(6) NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_acct_policy_packs (tenant_id, pack_code, pack_version),
  UNIQUE KEY uq_fin_acct_policy_packs_tenant (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_development_fee_capitalization_policies (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  accounting_policy_pack_id BIGINT UNSIGNED NOT NULL,
  capitalization_rule_json JSON NOT NULL,
  effective_from DATE NOT NULL,
  PRIMARY KEY (id),
  KEY idx_fin_dev_fee_cap (tenant_id, accounting_policy_pack_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_gl_export_batches (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  financial_year_id BIGINT UNSIGNED NOT NULL,
  campus_id BIGINT UNSIGNED NULL,
  batch_number VARCHAR(64) NOT NULL,
  export_state VARCHAR(32) NOT NULL,
  period_from DATE NOT NULL,
  period_to DATE NOT NULL,
  exported_at DATETIME(6) NULL,
  exported_by INT NULL,
  batch_family VARCHAR(32) NOT NULL DEFAULT 'GL_EXPORT',
  idempotency_key VARCHAR(128) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_gl_export_batches (tenant_id, batch_family, idempotency_key),
  UNIQUE KEY uq_fin_gl_export_batches_tenant (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_journal_entry_lines (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  gl_export_batch_id BIGINT UNSIGNED NOT NULL,
  financial_document_id BIGINT UNSIGNED NULL,
  gl_account_role VARCHAR(64) NOT NULL,
  external_account_code VARCHAR(64) NULL,
  debit_amount DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  credit_amount DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  campus_id BIGINT UNSIGNED NULL,
  financial_year_id BIGINT UNSIGNED NOT NULL,
  posted_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_fin_journal_lines (tenant_id, gl_export_batch_id),
  KEY idx_fin_journal_doc (tenant_id, financial_document_id),
  CONSTRAINT chk_fin_journal_debit_credit CHECK (
    (debit_amount = 0 AND credit_amount >= 0) OR (credit_amount = 0 AND debit_amount >= 0)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_gl_export_reversal_syncs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  original_export_batch_id BIGINT UNSIGNED NOT NULL,
  reversal_export_batch_id BIGINT UNSIGNED NOT NULL,
  document_reversal_link_id BIGINT UNSIGNED NOT NULL,
  synced_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_gl_reversal_sync (tenant_id, document_reversal_link_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_pass_through_remittance_registers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  gl_export_batch_id BIGINT UNSIGNED NOT NULL,
  fee_head_id BIGINT UNSIGNED NOT NULL,
  total_collected DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  total_remitted DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  obligation_balance DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  PRIMARY KEY (id),
  KEY idx_fin_pass_through_registers (tenant_id, gl_export_batch_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Foreign keys
-- ---------------------------------------------------------------------------

ALTER TABLE fin_transport_routes ADD CONSTRAINT fk_fin_transport_routes_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_transport_routes ADD CONSTRAINT fk_fin_transport_routes_campus FOREIGN KEY (tenant_id, campus_id) REFERENCES fin_campuses (tenant_id, id);
ALTER TABLE fin_transport_zones ADD CONSTRAINT fk_fin_transport_zones_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_transport_zones ADD CONSTRAINT fk_fin_transport_zones_route FOREIGN KEY (tenant_id, transport_route_id) REFERENCES fin_transport_routes (tenant_id, id);
ALTER TABLE fin_student_transport_assignments ADD CONSTRAINT fk_fin_transport_assign_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_student_transport_assignments ADD CONSTRAINT fk_fin_transport_assign_student FOREIGN KEY (student_id) REFERENCES users (id);
ALTER TABLE fin_student_transport_assignments ADD CONSTRAINT fk_fin_transport_assign_campus FOREIGN KEY (tenant_id, campus_id) REFERENCES fin_campuses (tenant_id, id);
ALTER TABLE fin_student_transport_assignments ADD CONSTRAINT fk_fin_transport_assign_session FOREIGN KEY (academic_session_id) REFERENCES academic_sessions (id);
ALTER TABLE fin_student_transport_assignments ADD CONSTRAINT fk_fin_transport_assign_route FOREIGN KEY (tenant_id, transport_route_id) REFERENCES fin_transport_routes (tenant_id, id);
ALTER TABLE fin_transport_passes ADD CONSTRAINT fk_fin_transport_passes_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_transport_passes ADD CONSTRAINT fk_fin_transport_passes_assign FOREIGN KEY (tenant_id, student_transport_assignment_id) REFERENCES fin_student_transport_assignments (tenant_id, id);
ALTER TABLE fin_transport_charge_requests ADD CONSTRAINT fk_fin_transport_cr_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_transport_charge_requests ADD CONSTRAINT fk_fin_transport_cr_assign FOREIGN KEY (tenant_id, student_transport_assignment_id) REFERENCES fin_student_transport_assignments (tenant_id, id);
ALTER TABLE fin_transport_charge_requests ADD CONSTRAINT fk_fin_transport_cr_sfa FOREIGN KEY (tenant_id, student_financial_account_id) REFERENCES fin_student_financial_accounts (tenant_id, id);
ALTER TABLE fin_hostel_allocations ADD CONSTRAINT fk_fin_hostel_alloc_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_hostel_allocations ADD CONSTRAINT fk_fin_hostel_alloc_student FOREIGN KEY (student_id) REFERENCES users (id);
ALTER TABLE fin_hostel_allocations ADD CONSTRAINT fk_fin_hostel_alloc_campus FOREIGN KEY (tenant_id, campus_id) REFERENCES fin_campuses (tenant_id, id);
ALTER TABLE fin_mess_plans ADD CONSTRAINT fk_fin_mess_plans_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_mess_plans ADD CONSTRAINT fk_fin_mess_plans_alloc FOREIGN KEY (tenant_id, hostel_allocation_id) REFERENCES fin_hostel_allocations (tenant_id, id);
ALTER TABLE fin_hostel_charge_requests ADD CONSTRAINT fk_fin_hostel_cr_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_hostel_charge_requests ADD CONSTRAINT fk_fin_hostel_cr_alloc FOREIGN KEY (tenant_id, hostel_allocation_id) REFERENCES fin_hostel_allocations (tenant_id, id);
ALTER TABLE fin_hostel_charge_requests ADD CONSTRAINT fk_fin_hostel_cr_sfa FOREIGN KEY (tenant_id, student_financial_account_id) REFERENCES fin_student_financial_accounts (tenant_id, id);
ALTER TABLE fin_hostel_clearance_checklists ADD CONSTRAINT fk_fin_hostel_clear_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_hostel_damage_incidents ADD CONSTRAINT fk_fin_hostel_damage_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_stock_items ADD CONSTRAINT fk_fin_stock_items_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_stock_items ADD CONSTRAINT fk_fin_stock_items_campus FOREIGN KEY (tenant_id, campus_id) REFERENCES fin_campuses (tenant_id, id);
ALTER TABLE fin_stock_movements ADD CONSTRAINT fk_fin_stock_movements_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_stock_movements ADD CONSTRAINT fk_fin_stock_movements_item FOREIGN KEY (tenant_id, stock_item_id) REFERENCES fin_stock_items (tenant_id, id);
ALTER TABLE fin_store_issues ADD CONSTRAINT fk_fin_store_issues_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_store_returns ADD CONSTRAINT fk_fin_store_returns_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_store_sale_charge_requests ADD CONSTRAINT fk_fin_store_sale_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_store_sale_charge_requests ADD CONSTRAINT fk_fin_store_sale_sfa FOREIGN KEY (tenant_id, student_financial_account_id) REFERENCES fin_student_financial_accounts (tenant_id, id);
ALTER TABLE fin_store_fulfillment_obligations ADD CONSTRAINT fk_fin_store_fulfill_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_inventory_return_credit_requests ADD CONSTRAINT fk_fin_inv_return_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_staff_ward_concession_directives ADD CONSTRAINT fk_fin_staff_ward_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_payroll_deduction_netting_directives ADD CONSTRAINT fk_fin_payroll_net_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_nbfc_disbursement_notices ADD CONSTRAINT fk_fin_nbfc_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_nbfc_disbursement_notices ADD CONSTRAINT fk_fin_nbfc_sfa FOREIGN KEY (tenant_id, student_financial_account_id) REFERENCES fin_student_financial_accounts (tenant_id, id);
ALTER TABLE fin_vendors ADD CONSTRAINT fk_fin_vendors_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_purchase_orders ADD CONSTRAINT fk_fin_po_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_purchase_orders ADD CONSTRAINT fk_fin_po_vendor FOREIGN KEY (tenant_id, vendor_id) REFERENCES fin_vendors (tenant_id, id);
ALTER TABLE fin_purchase_order_lines ADD CONSTRAINT fk_fin_po_lines_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_goods_receipts ADD CONSTRAINT fk_fin_grn_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_vendor_invoices ADD CONSTRAINT fk_fin_vendor_inv_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_vendor_invoices ADD CONSTRAINT fk_fin_vendor_inv_vendor FOREIGN KEY (tenant_id, vendor_id) REFERENCES fin_vendors (tenant_id, id);
ALTER TABLE fin_vendor_invoice_lines ADD CONSTRAINT fk_fin_vendor_inv_lines_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_vendor_payments ADD CONSTRAINT fk_fin_vendor_pay_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_gl_account_roles ADD CONSTRAINT fk_fin_gl_roles_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_chart_of_accounts_mappings ADD CONSTRAINT fk_fin_coa_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_chart_of_accounts_mappings ADD CONSTRAINT fk_fin_coa_head FOREIGN KEY (tenant_id, fee_head_id) REFERENCES fin_fee_heads (tenant_id, id);
ALTER TABLE fin_chart_of_accounts_mappings ADD CONSTRAINT fk_fin_coa_role FOREIGN KEY (tenant_id, gl_account_role_id) REFERENCES fin_gl_account_roles (tenant_id, id);
ALTER TABLE fin_accounting_policy_packs ADD CONSTRAINT fk_fin_acct_policy_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_development_fee_capitalization_policies ADD CONSTRAINT fk_fin_dev_fee_cap_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_gl_export_batches ADD CONSTRAINT fk_fin_gl_export_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_gl_export_batches ADD CONSTRAINT fk_fin_gl_export_fy FOREIGN KEY (tenant_id, financial_year_id) REFERENCES fin_financial_years (tenant_id, id);
ALTER TABLE fin_journal_entry_lines ADD CONSTRAINT fk_fin_journal_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_journal_entry_lines ADD CONSTRAINT fk_fin_journal_batch FOREIGN KEY (tenant_id, gl_export_batch_id) REFERENCES fin_gl_export_batches (tenant_id, id);
ALTER TABLE fin_gl_export_reversal_syncs ADD CONSTRAINT fk_fin_gl_rev_sync_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_pass_through_remittance_registers ADD CONSTRAINT fk_fin_ptr_reg_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
SET FOREIGN_KEY_CHECKS = 1;
