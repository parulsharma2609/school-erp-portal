-- AcademyOS Financial ERP DDL
-- PDM v1.1.1 | MySQL 8.0+ | Phase M1 — Organization (SA-02 core)

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE fin_campuses (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  campus_code VARCHAR(32) NOT NULL,
  campus_name VARCHAR(150) NOT NULL,
  legal_name VARCHAR(200) NULL,
  gstin VARCHAR(15) NULL,
  udise_code VARCHAR(20) NULL,
  affiliation_no VARCHAR(100) NULL,
  place_of_supply_state_code VARCHAR(4) NULL,
  address_line TEXT NULL,
  city VARCHAR(100) NULL,
  state VARCHAR(100) NULL,
  pincode VARCHAR(20) NULL,
  operating_status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
  franchise_attribution_pct DECIMAL(7,4) NULL,
  receipt_template_code VARCHAR(50) NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  deleted_at DATETIME(6) NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_campuses_tenant_code (tenant_id, campus_code),
  UNIQUE KEY uq_fin_campuses_tenant (tenant_id, id),
  KEY idx_fin_campuses_tenant (tenant_id),
  KEY idx_fin_campuses_status (tenant_id, operating_status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_financial_years (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  fy_code VARCHAR(20) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  close_state VARCHAR(32) NOT NULL DEFAULT 'OPEN',
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  deleted_at DATETIME(6) NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_fy_tenant_code (tenant_id, fy_code),
  UNIQUE KEY uq_fin_fy_tenant (tenant_id, id),
  CONSTRAINT chk_fin_fy_dates CHECK (end_date > start_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_gst_return_periods (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  financial_year_id BIGINT UNSIGNED NOT NULL,
  period_code VARCHAR(20) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  close_state VARCHAR(32) NOT NULL DEFAULT 'OPEN',
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  deleted_at DATETIME(6) NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_gst_period (tenant_id, financial_year_id, period_code),
  UNIQUE KEY uq_fin_gst_periods_tenant (tenant_id, id),
  CONSTRAINT chk_fin_gst_period_dates CHECK (end_date > start_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_policy_packs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  pack_code VARCHAR(50) NOT NULL,
  pack_name VARCHAR(150) NOT NULL,
  pack_version INT UNSIGNED NOT NULL,
  effective_from DATE NOT NULL,
  effective_to DATE NULL,
  pack_state VARCHAR(32) NOT NULL,
  config_json JSON NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  deleted_at DATETIME(6) NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_policy_packs (tenant_id, pack_code, pack_version),
  UNIQUE KEY uq_fin_policy_packs_tenant (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_tenant_finance_setup (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  setup_state VARCHAR(32) NOT NULL DEFAULT 'INCOMPLETE',
  completed_at DATETIME(6) NULL,
  completed_by INT NULL,
  checklist_json JSON NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  created_by INT NULL,
  updated_by INT NULL,
  deleted_at DATETIME(6) NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_tenant_finance_setup (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fin_session_academic_fy_map (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT NOT NULL,
  academic_session_id INT NOT NULL,
  financial_year_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fin_session_fy_map (tenant_id, academic_session_id, financial_year_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Foreign keys
-- ---------------------------------------------------------------------------

ALTER TABLE fin_campuses ADD CONSTRAINT fk_fin_campuses_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_financial_years ADD CONSTRAINT fk_fin_financial_years_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_gst_return_periods ADD CONSTRAINT fk_fin_gst_periods_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_gst_return_periods ADD CONSTRAINT fk_fin_gst_periods_fy FOREIGN KEY (tenant_id, financial_year_id) REFERENCES fin_financial_years (tenant_id, id);
ALTER TABLE fin_policy_packs ADD CONSTRAINT fk_fin_policy_packs_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_tenant_finance_setup ADD CONSTRAINT fk_fin_tenant_finance_setup_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_session_academic_fy_map ADD CONSTRAINT fk_fin_session_fy_map_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id);
ALTER TABLE fin_session_academic_fy_map ADD CONSTRAINT fk_fin_session_fy_map_session FOREIGN KEY (academic_session_id) REFERENCES academic_sessions (id);
ALTER TABLE fin_session_academic_fy_map ADD CONSTRAINT fk_fin_session_fy_map_fy FOREIGN KEY (tenant_id, financial_year_id) REFERENCES fin_financial_years (tenant_id, id);
SET FOREIGN_KEY_CHECKS = 1;
