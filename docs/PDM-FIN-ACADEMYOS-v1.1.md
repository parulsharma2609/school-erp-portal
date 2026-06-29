# AcademyOS Financial ERP — Physical Data Model (PDM)

**Document ID:** PDM-FIN-ACADEMYOS-001  
**Version:** 1.1.1  
**Status:** Production-Ready (Revised per PDM Review + AcademyOS INT integration)  
**Supersedes:** PDM-FIN-ACADEMYOS-001 v1.0  
**DBMS:** MySQL 8.0+ (InnoDB, `utf8mb4`, `utf8mb4_unicode_ci`)  
**Derived From (Approved — Do Not Alter):**  
- BRD-FIN-ACADEMYOS-002  
- BRULES-FIN-ACADEMYOS-001  
- DM-FIN-ACADEMYOS-001  
- LDM-FIN-ACADEMYOS-001  

**Out of Scope:** Sequelize models, APIs, services, controllers, business logic, UI.

---

## 0A. Change Log (v1.0 → v1.1)

| ID | Area | Change | Rationale |
|----|------|--------|-----------|
| CL-00 | v1.1.1 AcademyOS INT | All AcademyOS boundary FK columns use `INT`; M0 no longer alters core PKs; §34 rewritten | Platform integration without core schema changes |
| CL-01 | Posting integrity | Added `fin_posting_bundles`; mandatory single-transaction posting bundle; unidirectional envelope→payload FK | Resolves circular FK insert order (Critical #1, #15) |
| CL-02 | Partitioning | Hot ledger tables remain **unpartitioned**; archive tables partitioned; optional Phase-2 rules documented | Resolves MySQL PK/FK partition incompatibilities (Critical #2, #3) |
| CL-03 | Document numbering | `uq_fin_docs_number` drops `posted_at`; voided docs use `document_state` + reversal link | Statutory number uniqueness (Critical #4) |
| CL-04 | Idempotency | Added `fin_integration_idempotency_registry`, `fin_payment_reference_registry`; generated-key pattern for MySQL | Replaces unsupported partial UNIQUE indexes (Critical #5, #6, Medium #18) |
| CL-05 | Tenant FKs | Composite `(tenant_id, id)` FK **mandatory** on all ledger children; parent `uq_{table}_tenant` on all AR tables | Cross-tenant wire prevention (Critical #7) |
| CL-06 | AcademyOS bridge | §34 — AcademyOS core PKs remain `INT`; finance boundary columns use `INT`; finance-internal PKs use `BIGINT UNSIGNED` | Platform integration without core PK migration |
| CL-07 | Sequence contention | Added `fin_document_sequence_blocks` block pre-allocation | Hot-row lock on `fin_document_series` (High #3) |
| CL-08 | Deadlock protocol | §1.3 mandatory lock-ordering for posting transactions | Collection deadlock risk (High #4) |
| CL-09 | Balance counters | Added `fin_demand_line_balance_counters`, `fin_collection_balance_counters`; `row_version` on mutable balances | Denormalized balance drift (High #5, #6) |
| CL-10 | Payload integrity | Added `fin_financial_document_payload_bindings` with typed FK columns | Polymorphic payload weakness (High #7) |
| CL-11 | Reversal links | Removed self-referential FK columns from `fin_financial_documents`; `fin_document_reversal_links` authoritative | Partition + circular reversal FK (High #8) |
| CL-12 | Cardinality | UNIQUE on recovery bucket, deposit balance, in-flight inter-campus transfer | Missing 1:1/1:N enforcement (High #9–10, Medium #9) |
| CL-13 | Certificate codes | `verification_code` unique per `(tenant_id, verification_code)` | Global namespace collision (High #11) |
| CL-14 | Document series | `series_scope` ENUM replaces nullable session; UNIQUE includes scope | NULL session duplicate series (High #12) |
| CL-15 | Indexes | Reverse-lookup indexes on `audit_record_id`, payload bindings, document envelope | Missing indexes (High #13) |
| CL-16 | Legal hold | Added `fin_legal_holds` table | Archival reference undefined (High #14) |
| CL-17 | Underspecified tables | Full column definitions for import lines, checklist items, whistleblower, variance cases, simulation lines, clearance profiles | Migration ambiguity (Medium #11) |
| CL-18 | COA mappings | Versioned unique `(tenant_id, fee_head_id, effective_from)` | Time-versioned GL mapping (Medium #2) |
| CL-19 | Audit chain | `previous_audit_record_id`, NOT NULL `integrity_hash` on finance audit rows | Tamper evidence (Medium #5–6) |
| CL-20 | Archival pins | Added `fin_archive_reference_pins` | Post-archive referential drift (Medium #8) |
| CL-21 | Fee-head gates | Documented denormalized gate flags on `fin_fee_heads` as read-only cache | Duplication governance (Medium #1) |
| CL-22 | Stock master | `row_version` on `fin_stock_items` | Concurrent stock updates (Medium #3) |
| CL-23 | Campus delete | Soft-delete blocked when posted rows or legal hold exist | Campus delete risk (Medium #4) |
| CL-24 | Batch idempotency | `batch_family` column on all batch tables | Key collision across batch types (Medium #10) |
| CL-25 | Sequelize notes | §41 ORM compatibility constraints | Medium #12–15 documentation |

---

## 0B. Fixed Issues (Review Traceability)

| Severity | Review Issue | Resolution in v1.1 |
|----------|--------------|-------------------|
| Critical | Circular audit↔document↔payload FK | `fin_posting_bundles` + unidirectional envelope; bundle commit semantics §1.2 |
| Critical | Partition PK/FK breakage | Archive-only partitioning default; §9.1 revised |
| Critical | Cross-partition child FKs | No hot-table partitioning; archive isolation |
| Critical | Document number unique includes `posted_at` | Removed `posted_at` from unique key |
| Critical | Partial UNIQUE not MySQL-native | Registry tables + `integration_key` generated column pattern |
| Critical | Split integration idempotency | `fin_integration_idempotency_registry` central registry |
| Critical | Composite tenant FK rarely applied | Mandatory on all ledger children §3 |
| Critical | BIGINT vs INTEGER parent PKs | §34 INT boundary columns; no AcademyOS PK promotion |
| High | No tenant match on `users` FK | Composite FK + prerequisite `users.tenant_id NOT NULL` |
| High | `academic_sessions.tenant_id` nullable | Application validation at go-live; optional safe ALTER §34.2 |
| High | `fin_document_series` hot row | `fin_document_sequence_blocks` |
| High | Deadlock on collection | §1.3 lock ordering |
| High | Triple balance denormalization | Separate counter tables with `row_version` |
| High | `fin_advance_balances` no version | Added `row_version` |
| High | Polymorphic payload no FK | `fin_financial_document_payload_bindings` |
| High | Self-reversal FK on partitioned table | Removed; reversal links only |
| High | Recovery bucket 1:1 missing | UNIQUE added |
| High | Deposit balance composite unique missing | UNIQUE added |
| High | Global `verification_code` | Tenant-scoped unique |
| High | Nullable session in series unique | `series_scope` pattern |
| High | Missing reverse-lookup indexes | Added §31.4 |
| High | `fin_legal_holds` undefined | Table added §25.4 |
| High | Migration ordering deadlock | §40 phased migration |
| High | Charge-request bare FK | Composite tenant FK |
| Medium | Fee-head gate duplication | Read-only cache rule §12.1 |
| Medium | COA one row per head | Versioned effective dating |
| Medium | Stock `on_hand_qty` races | `row_version` |
| Medium | Campus soft-delete with ledger | Block rule §11.1 |
| Medium | Audit hash incomplete | Hash chain columns |
| Medium | Audit `tenant_id` nullable | NOT NULL for finance audits |
| Medium | Underspecified tables | Full definitions |
| Medium | Suspense UTR unique | Registry + unique |
| Medium | Gateway cross-table dup | `fin_payment_reference_registry` |

---

## 0C. Remaining Accepted Risks

| Risk | Why Accepted | Mitigation |
|------|--------------|------------|
| Hot ledger tables unpartitioned at scale | MySQL FK+partition constraints; archive-first strategy | Composite indexes, summaries, archive DB; Phase-2 only after FK redesign |
| `fin_financial_documents.payload_type`/`payload_id` retained | LDM envelope pattern; typed bindings are authoritative for FK | Application reads bindings; payload columns are denormalized cache |
| `outstanding_amount` on `fin_demand_lines` retained | LDM DemandLine attributes; counters table is write path | Counter table is authoritative for concurrent updates; line column synced in same txn |
| No DB trigger for journal batch balance | Complex aggregate CHECK | Application enforcer + export reconciliation job |
| `academic_sessions` lacks date bounds in AcademyOS core | Out of scope for PDM; not owned by finance schema | `fin_session_academic_fy_map` provides finance-side mapping |
| Dual audit (`audit_logs` + `fin_audit_records`) | Legacy AcademyOS coexistence | Finance fail-closed on `fin_audit_records` only |
| Sequelize composite FK ergonomics | ORM limitation | Documented patterns §41; raw SQL migrations for composite FKs |
| Simulation/projection isolation | Operational mode column | Separate tables + CHECK on `operational_mode` |
| Global AUTO_INCREMENT ID gaps | InnoDB standard behavior | Document numbering uses series blocks, not row IDs |
| Full tenant composite FK to `users`/`classes` | AcademyOS tables not finance-owned | Application tenant-match validation at finance go-live (§34.2) |

---

## 0. Purpose

This document defines the **production MySQL 8 physical schema** for AcademyOS Financial ERP: tables, columns, types, keys, constraints, indexes, tenancy dimensions, and long-term operational strategies (partitioning, archival).

---

## 1. Physical Design Principles

| Principle | Implementation |
|-----------|----------------|
| Immutable ledger | Posted financial rows: **no** `updated_at`, **no** `deleted_at`; corrections via reversal rows |
| Atomic posting bundle | Every post is one InnoDB transaction tied to `fin_posting_bundles`; FK checks deferred to COMMIT |
| Fail-closed audit | Every posted document links to `fin_audit_records` via `audit_record_id` |
| Tenant isolation | `tenant_id` on all tenant-scoped tables; **mandatory** composite FK `(tenant_id, parent_id)` on ledger children |
| Campus dimension | `campus_id` on all operational/posted financial rows |
| Session dimension | `academic_session_id` on all session-scoped receivables |
| FY dimension | `financial_year_id` on all posted monetary rows |
| Money precision | `DECIMAL(19,4)` — paise-safe with 10+ year headroom |
| Optimistic locking | `row_version` on mutable masters **and** balance counter tables |
| Soft delete | Configuration masters only; **never** on posted ledger |
| Idempotency | Central registries: `fin_integration_idempotency_registry`, `fin_payment_reference_registry` |
| SaaS isolation | Platform tables (`subscription_payments`) **no FK** to `fin_*` receivables |

### 1.1 Posting Bundle (Atomic Financial Post)

Every production financial post **MUST** create exactly one `fin_posting_bundles` row and attach all ledger rows to it via `posting_bundle_id NOT NULL`.

**InnoDB semantics:** All rows in a posting bundle are inserted within a **single transaction**. InnoDB validates foreign keys at **COMMIT**, not per statement. This resolves the apparent circular dependency between `fin_audit_records`, `fin_financial_documents`, and payload tables without post-commit updates.

**Mandatory insert set (minimum):**

1. `fin_posting_bundles`  
2. Payload row (`fin_demand_lines`, `fin_collection_postings`, or `fin_adjustment_postings`)  
3. `fin_financial_document_payload_bindings` (typed FK to payload)  
4. `fin_financial_documents` (envelope → binding; no reverse FK from payload)  
5. `fin_audit_records` (with `entity_type` + `entity_id` pointing to payload)  
6. Update envelope `audit_record_id` — **allowed only within same transaction before COMMIT** if envelope inserted with placeholder; preferred order: audit before envelope  

**Preferred commit order (no placeholder updates):**

1. `fin_posting_bundles`  
2. Payload table row (`audit_record_id` populated in step 4)  
3. `fin_audit_records` (`entity_id` = payload.id)  
4. `fin_financial_documents` (`audit_record_id`, `payload` via binding)  
5. `fin_financial_document_payload_bindings`  
6. Child rows (`fin_allocation_lines`, `fin_receipts`, counter updates)  

**Rule:** After COMMIT, **no UPDATE** on posted ledger rows except balance counter tables (`fin_demand_line_balance_counters`, `fin_advance_balances`, `fin_account_session_summaries`).

### 1.2 Envelope → Payload Direction (Unidirectional)

`fin_financial_documents` is the **only** table that references payload via `fin_financial_document_payload_bindings`. Payload tables **do not** carry `financial_document_id` FK. This preserves LDM `FinancialDocument ||--|| payload` without circular FK.

### 1.3 Mandatory Lock Ordering (Deadlock Prevention)

All posting transactions acquiring row locks **MUST** follow this order:

1. `fin_posting_bundles` (insert, no lock contention)  
2. `fin_document_sequence_blocks` or `fin_document_series` (ascending `id`)  
3. `fin_student_financial_accounts` (ascending `id`)  
4. `fin_demand_line_balance_counters` / `fin_demand_lines` (ascending `demand_line_id`)  
5. `fin_advance_balances` (ascending `id`)  
6. `fin_collection_postings` (insert)  
7. `fin_allocation_lines` (insert)  
8. `fin_financial_documents` + bindings + audit  
9. `fin_receipts`  
10. `fin_account_session_summaries` (ascending `student_financial_account_id`)  
11. `fin_cashier_shifts` (if applicable, ascending `id`)  

Concurrent transactions on the same account **MUST** use identical demand-line lock order (ascending `due_date`, then `allocation_priority`, then `id`).

---

## 2. Naming Conventions

| Element | Rule | Example |
|---------|------|---------|
| Table | `fin_{snake_case_plural}` | `fin_demand_lines` |
| Primary key | `id` `BIGINT UNSIGNED AUTO_INCREMENT` on all `fin_*` tables | |
| AcademyOS boundary FK | `INT` (signed, matches `tenants`, `users`, `academic_sessions`, `classes`) | `tenant_id`, `student_id`, `academic_session_id`, `class_id`, `*_by`, `*_user_id` |
| Foreign key column | `{singular_entity}_id` | `tenant_id`, `campus_id` |
| Boolean | `TINYINT(1) NOT NULL DEFAULT 0` | `is_current` |
| Status/enum | `VARCHAR(32)` or `VARCHAR(64)` + CHECK | `document_state` |
| Code/slug | `VARCHAR(50)` UNIQUE per tenant scope | `fee_head_code` |
| Timestamp | `DATETIME(6)` UTC storage | `posted_at` |
| Audit (mutable) | `created_at`, `updated_at`, `created_by`, `updated_by`, `deleted_at`, `row_version` | |
| Audit (immutable) | `created_at`, `created_by`, `posted_at` | |
| Index name | `idx_{table}_{columns}` | `idx_demand_lines_tenant_session` |
| Unique name | `uq_{table}_{columns}` | `uq_receipts_campus_series_no` |
| FK name | `fk_{child}_{parent}` | `fk_demand_lines_account` |

**Existing AcademyOS tables referenced (not owned by this PDM):**

- `tenants` — tenant root  
- `users` — students (`role='student'`), staff, admins  
- `academic_sessions` — academic session master  
- `classes` — class master  
- `subscription_payments`, `tenant_subscriptions`, `plans` — SaaS billing (SA-01, isolated)  
- `audit_logs` — legacy app audit; Financial ERP uses `fin_audit_records` as system of record for finance  

---

## 3. Multi-Tenant Strategy

**Model:** Shared database, shared schema, **discriminator column** `tenant_id`.

**Rules:**

1. Every query against `fin_*` tables MUST filter by `tenant_id` (application + DB user scoping).  
2. Composite unique keys MUST lead with `tenant_id` (or `tenant_id` + `campus_id`).  
3. **Mandatory** composite FK `(tenant_id, {parent}_id) → parent(tenant_id, id)` on **all** ledger and charge-request child tables. Not optional.  
4. Every finance aggregate root table MUST define `UNIQUE uq_{table}_tenant (tenant_id, id)` to enable composite FK from children.  
5. Cross-tenant joins are forbidden.  
6. Platform operators use separate DB role without write on `fin_*` except break-glass procedures logged in `fin_platform_audit_records`.  
7. References to AcademyOS core tables (`users`, `academic_sessions`, `classes`) require matching `tenant_id` validated at finance go-live (see §34).

**Mandatory composite FK pattern (all ledger children):**

Child table carries `tenant_id` + `{parent}_id` with UNIQUE on parent side including `tenant_id`:

```sql
-- Illustrative pattern (documented as standard, not deployment script)
UNIQUE KEY uq_accounts_tenant (tenant_id, id)
FOREIGN KEY fk_demand_lines_account (tenant_id, student_financial_account_id)
  REFERENCES fin_student_financial_accounts (tenant_id, id)
```

**Tables requiring composite tenant FK (non-exhaustive):**  
`fin_demand_lines`, `fin_collection_postings`, `fin_allocation_lines`, `fin_adjustment_postings`, `fin_receipts`, `fin_financial_documents`, `fin_financial_document_payload_bindings`, all charge-request tables, `fin_transport_charge_requests`, `fin_hostel_charge_requests`, `fin_store_sale_charge_requests`, `fin_refund_cases`, `fin_recovery_buckets`, `fin_deposit_balances`, `fin_concession_grants`, `fin_payer_profiles`, `fin_gate_override_authorizations`, `fin_cashier_attributions`, `fin_bank_deposit_lines`, `fin_gateway_settlement_matches`, `fin_cheque_clearance_records`.

---

## 4. Multi-Campus Strategy

**Entity:** `fin_campuses` (new; one tenant, many campuses).

**Rules:**

1. `campus_id NOT NULL` on: posted documents, collections, demands, shifts, clearance evaluations, charge requests.  
2. `campus_id NULL` allowed only on tenant-wide configuration (e.g., `fin_policy_packs`) where explicitly noted.  
3. Receipt numbering unique per `(tenant_id, campus_id, document_series_id, receipt_number)`.  
4. Inter-campus transfers use `source_campus_id`, `destination_campus_id` on `fin_inter_campus_transfers`.  
5. Consolidated reporting joins on `tenant_id`; drill-down on `campus_id`.

---

## 5. Academic Session Strategy

**Entity:** `academic_sessions` (existing) + optional `fin_session_close_checkpoints`.

**Rules:**

1. `fin_student_financial_accounts`: UNIQUE `(tenant_id, student_id, academic_session_id, enrollment_campus_id)`.  
2. All demand/collection/adjustment lines denormalize `academic_session_id` from account for partition pruning.  
3. `academic_sessions.is_current` — at most one current per tenant/campus policy (enforced in application; partial unique index where supported).  
4. Closed sessions: `fin_session_close_checkpoints.close_state = 'CLOSED'` blocks backdated posting (application + period lock token).  
5. Recovery bucket links prior session account to new session account via `prior_account_id`.

---

## 6. Financial Year Strategy

**Entity:** `fin_financial_years` + `fin_gst_return_periods`.

**Rules:**

1. Every **posted** monetary row stores `financial_year_id` computed from `posted_at` and tenant FY calendar.  
2. `fin_financial_years`: `start_date`, `end_date`, `close_state`.  
3. `fin_gst_return_periods`: child of FY; used for GST close checkpoints.  
4. GL export batches scoped to `(tenant_id, financial_year_id, campus_id NULL|value)`.  
5. Session may span FY boundaries — both dimensions retained.

---

## 7. Soft Delete Strategy

| Category | Tables | Strategy |
|----------|--------|----------|
| **Configuration masters** | `fin_fee_heads`, `fin_fee_structures`, `fin_campuses`, `fin_vendors`, `fin_clearance_profiles`, etc. | `deleted_at DATETIME(6) NULL`; partial indexes `WHERE deleted_at IS NULL` via application filter |
| **Workflow in-flight** | `fin_refund_cases`, charge requests | `deleted_at` prohibited; use `workflow_state = 'CANCELLED'` |
| **Posted ledger** | demands, collections, allocations, adjustments, documents, receipts, audit | **No soft delete**; `document_state` / `is_reversed` |
| **Immutable audit** | `fin_audit_records`, `fin_platform_audit_records` | Append-only; no delete |
| **Archive tables** | `fin_*_archive` | Move-only; no updates after insert |

---

## 8. Audit & Version Columns

### 8.1 Mutable Master Template

| Column | Type | Nullable | Default |
|--------|------|----------|---------|
| `created_at` | DATETIME(6) | NOT NULL | CURRENT_TIMESTAMP(6) |
| `updated_at` | DATETIME(6) | NOT NULL | ON UPDATE CURRENT_TIMESTAMP(6) |
| `created_by` | BIGINT UNSIGNED | NULL | |
| `updated_by` | BIGINT UNSIGNED | NULL | |
| `deleted_at` | DATETIME(6) | NULL | |
| `row_version` | INT UNSIGNED | NOT NULL | 1 |

### 8.2 Posted Ledger Template (additional)

| Column | Type | Nullable | Default |
|--------|------|----------|---------|
| `posting_bundle_id` | BIGINT UNSIGNED | NOT NULL | FK → `fin_posting_bundles` |
| `posted_at` | DATETIME(6) | NOT NULL | |
| `posted_by` | BIGINT UNSIGNED | NOT NULL | |
| `audit_record_id` | BIGINT UNSIGNED | NOT NULL | FK → `fin_audit_records` |
| `document_state` | VARCHAR(32) | NOT NULL | `POSTED` |

**Note:** Reversal linkage is **only** via `fin_document_reversal_links`. Self-referential `reverses_document_id` columns removed from `fin_financial_documents` (v1.1).

### 8.3 Balance Counter Template (mutable within posted aggregate)

| Column | Type | Nullable | Default |
|--------|------|----------|---------|
| `row_version` | INT UNSIGNED | NOT NULL | 1 |
| `last_updated_at` | DATETIME(6) | NOT NULL | |

Used by: `fin_demand_line_balance_counters`, `fin_advance_balances`, `fin_account_session_summaries`, `fin_deposit_balances` (amount columns), `fin_recovery_buckets`.

---

## 9. Partition & Archival Recommendations

### 9.1 Partitioning Strategy (v1.1 — Archive-First)

**Default (Phase 1 — Production):** Hot ledger tables are **NOT partitioned**. MySQL 8 requires all unique keys on partitioned tables to include the partition key, which breaks the LDM envelope/payload FK model if `posted_at` is the partition column. Hot tables rely on composite indexes (§31) and `fin_account_session_summaries`.

| Table | Phase 1 | Phase 2 (Optional, >10M rows/tenant) |
|-------|---------|--------------------------------------|
| `fin_demand_lines` | Indexed, unpartitioned | Move closed sessions to `fin_demand_lines_archive` (partitioned by `posted_at` YEAR) |
| `fin_collection_postings` | Indexed, unpartitioned | Archive table partitioned |
| `fin_allocation_lines` | Indexed, unpartitioned | Archive only |
| `fin_financial_documents` | Indexed, unpartitioned | Archive only |
| `fin_adjustment_postings` | Indexed, unpartitioned | Archive only |
| `fin_audit_records` | Indexed, unpartitioned | Archive partitioned by `created_at` MONTH |
| `fin_journal_entry_lines` | Indexed, unpartitioned | Archive only |

**Phase 2 rules (archive tables only):**

- PK on archive tables: `(id, posted_at)` or `(id, created_at)` matching partition key  
- **No foreign keys** from hot tables to archive tables  
- `fin_archive_reference_pins` retains hot-side pointers for legal hold and certificate traceability  

**Pre-archive indexes on hot tables:** `(tenant_id, academic_session_id, student_financial_account_id)` on line tables.

### 9.2 Archival Strategy

1. **Trigger:** `fin_session_close_checkpoints.close_state = 'CLOSED'` + retention grace (e.g., 90 days).  
2. **Pre-check:** No active `fin_legal_holds` for scope.  
3. **Action:** Copy session-scoped rows to `fin_*_archive` tables (partitioned where volume warrants; no FK to hot tables).  
4. **Pins:** Insert `fin_archive_reference_pins` for any hot-table row that must retain a stable reference (certificates, clearance snapshots).  
5. **Hot DB:** Retain `fin_account_session_summaries`; optional slim history via pins.  
6. **Cold storage:** Archive DB or S3 Parquet export of `fin_statutory_register_snapshots`.  
7. **Legal hold:** `fin_legal_holds` blocks archive purge and campus soft-delete.  
8. **Minimum retention:** 10 years online or restorable (BR-AUD-004).

---

## 10. Schema Overview — Table Groups

| Group | Prefix | Table Count |
|-------|--------|-------------|
| SA-02 Organization | `fin_campuses`, `fin_financial_years`, … | 8 |
| SA-03 Fee Catalog | `fin_fee_*` | 8 |
| SA-04 Receivables | `fin_student_financial_*`, `fin_demand_*`, … | 28 |
| SA-05 Cash & Bank | `fin_cashier_*`, `fin_suspense_*`, … | 10 |
| SA-06 Clearance | `fin_clearance_*`, `fin_gate_*` | 5 |
| SA-07 Period Close | `fin_session_close_*`, `fin_statutory_*` | 8 |
| SA-08 Inter-Campus | `fin_inter_campus_*`, `fin_due_to_*` | 5 |
| SA-09 Admissions/CRM | `fin_admission_*`, `fin_commitment_*` | 4 |
| SA-10 Transport | `fin_transport_*` | 5 |
| SA-11 Hostel | `fin_hostel_*`, `fin_mess_*` | 5 |
| SA-12 Inventory | `fin_stock_*`, `fin_store_*` | 7 |
| SA-13 Payroll/HR | `fin_staff_ward_*`, `fin_payroll_*`, `fin_nbfc_*` | 3 |
| SA-14 Vendor AP | `fin_vendor_*`, `fin_purchase_*`, `fin_goods_*` | 7 |
| SA-15 GL Export | `fin_chart_*`, `fin_gl_*`, `fin_journal_*` | 7 |
| SA-16 Audit | `fin_audit_records`, `fin_platform_*`, `fin_legal_holds`, … | 6 |
| SA-17 Certificates | `fin_certificate_*` | 5 |
| Posting & Idempotency | `fin_posting_bundles`, `fin_integration_idempotency_registry`, `fin_payment_reference_registry` | 3 |
| Sequence | `fin_document_sequence_blocks` | 1 |
| Balance counters | `fin_demand_line_balance_counters`, `fin_collection_balance_counters` | 2 |
| Payload bindings | `fin_financial_document_payload_bindings` | 1 |
| Archival | `fin_archive_reference_pins` | 1 |
| Summary/Read | `fin_account_session_summaries`, `fin_outstanding_snapshots` | 2 |

**Total new finance tables:** ~112 (excluding archive mirrors).

---

## 10A. SA-01 — Platform & SaaS Billing (Reference Only)

**Isolation:** No FK from SA-01 to `fin_*` receivables tables.

Existing AcademyOS tables (unchanged by this PDM):

| Table | Purpose |
|-------|---------|
| `tenants` | Tenant registry |
| `plans` | SaaS plan catalog |
| `tenant_subscriptions` | Active subscription binding |
| `subscription_payments` | Immutable platform payment ledger |

### 10A.1 `fin_platform_break_glass_authorizations` (new)

| Column | Type |
|--------|------|
| `id` | BIGINT UNSIGNED PK |
| `tenant_id` | BIGINT UNSIGNED NOT NULL |
| `authorized_by_user_id` | BIGINT UNSIGNED NOT NULL |
| `second_approver_user_id` | BIGINT UNSIGNED NOT NULL |
| `scope_json` | JSON NOT NULL |
| `authorization_state` | VARCHAR(32) NOT NULL |
| `authorized_at` | DATETIME(6) NOT NULL |
| `expires_at` | DATETIME(6) NOT NULL |
| `revoked_at` | DATETIME(6) NULL |
| `audit_record_id` | BIGINT UNSIGNED NOT NULL |

**Index:** `(tenant_id, authorization_state, expires_at)`

---

## 11. SA-02 — School Organization Tables

### 11.1 `fin_campuses`

| Column | Type | Null | Default | Notes |
|--------|------|------|---------|-------|
| `id` | BIGINT UNSIGNED | NO | AI | PK |
| `tenant_id` | BIGINT UNSIGNED | NO | | FK → `tenants.id` |
| `campus_code` | VARCHAR(32) | NO | | |
| `campus_name` | VARCHAR(150) | NO | | |
| `legal_name` | VARCHAR(200) | YES | | |
| `gstin` | VARCHAR(15) | YES | | |
| `udise_code` | VARCHAR(20) | YES | | |
| `affiliation_no` | VARCHAR(100) | YES | | |
| `place_of_supply_state_code` | VARCHAR(4) | YES | | |
| `address_line` | TEXT | YES | | |
| `city` | VARCHAR(100) | YES | | |
| `state` | VARCHAR(100) | YES | | |
| `pincode` | VARCHAR(20) | YES | | |
| `operating_status` | VARCHAR(32) | NO | `ACTIVE` | ACTIVE, CLOSING, CLOSED |
| `franchise_attribution_pct` | DECIMAL(7,4) | YES | | |
| `receipt_template_code` | VARCHAR(50) | YES | | |
| + mutable audit columns | | | | |

**PK:** `id`  
**Unique:** `uq_fin_campuses_tenant_code (tenant_id, campus_code)`  
**Unique:** `uq_fin_campuses_tenant (tenant_id, id)` — for composite FKs  
**Indexes:** `idx_fin_campuses_tenant (tenant_id)`, `idx_fin_campuses_status (tenant_id, operating_status)`  
**FK:** `fk_fin_campuses_tenant (tenant_id) → tenants(id)`  
**Soft-delete rule (v1.1):** `deleted_at` may be set only when no posted ledger rows reference `campus_id` and no active `fin_legal_holds` exist for the campus. Enforced at application; pre-delete validation query required.

---

### 11.2 `fin_financial_years`

| Column | Type | Null | Default |
|--------|------|------|---------|
| `id` | BIGINT UNSIGNED | NO | AI |
| `tenant_id` | BIGINT UNSIGNED | NO | |
| `fy_code` | VARCHAR(20) | NO | e.g. `2026-27` |
| `start_date` | DATE | NO | |
| `end_date` | DATE | NO | |
| `close_state` | VARCHAR(32) | NO | `OPEN` |
| + mutable audit | | | |

**Unique:** `uq_fin_fy_tenant_code (tenant_id, fy_code)`  
**Unique:** `uq_fin_fy_tenant (tenant_id, id)` — for composite FKs  
**CHECK (logical):** `end_date > start_date`

---

### 11.3 `fin_gst_return_periods`

| Column | Type | Null |
|--------|------|------|
| `id` | BIGINT UNSIGNED | NO |
| `tenant_id` | BIGINT UNSIGNED | NO |
| `financial_year_id` | BIGINT UNSIGNED | NO |
| `period_code` | VARCHAR(20) | NO |
| `start_date` | DATE | NO |
| `end_date` | DATE | NO |
| `close_state` | VARCHAR(32) | NO |
| + mutable audit | | |

**FK:** `financial_year_id → fin_financial_years.id`  
**Unique:** `(tenant_id, financial_year_id, period_code)`

---

### 11.4 `fin_policy_packs`

| Column | Type | Null |
|--------|------|------|
| `id` | BIGINT UNSIGNED | NO |
| `tenant_id` | BIGINT UNSIGNED | NO |
| `pack_code` | VARCHAR(50) | NO |
| `pack_name` | VARCHAR(150) | NO |
| `pack_version` | INT UNSIGNED | NO |
| `effective_from` | DATE | NO |
| `effective_to` | DATE | YES |
| `pack_state` | VARCHAR(32) | NO |
| `config_json` | JSON | NO |
| + mutable audit | | |

**Unique:** `(tenant_id, pack_code, pack_version)`

---

### 11.5 `fin_merchant_identities`

| Column | Type | Null |
|--------|------|------|
| `id` | BIGINT UNSIGNED | NO |
| `tenant_id` | BIGINT UNSIGNED | NO |
| `campus_id` | BIGINT UNSIGNED | NO |
| `merchant_code` | VARCHAR(50) | NO |
| `legal_collector_name` | VARCHAR(200) | NO |
| `gateway_provider` | VARCHAR(50) | YES |
| `gateway_merchant_id` | VARCHAR(100) | YES |
| `settlement_account_ref` | VARCHAR(100) | YES |
| `is_active` | TINYINT(1) | NO | 1 |
| + mutable audit | | |

**Unique:** `(tenant_id, campus_id, merchant_code)`

---

### 11.6 `fin_document_series`

| Column | Type | Null |
|--------|------|------|
| `id` | BIGINT UNSIGNED | NO |
| `tenant_id` | BIGINT UNSIGNED | NO |
| `campus_id` | BIGINT UNSIGNED | NO |
| `document_family` | VARCHAR(32) | NO |
| `series_prefix` | VARCHAR(20) | NO |
| `series_scope` | VARCHAR(32) | NO | `TENANT_WIDE`, `SESSION_SCOPED` |
| `academic_session_id` | BIGINT UNSIGNED | NO | `0` = sentinel when `series_scope = TENANT_WIDE` |
| `next_sequence` | BIGINT UNSIGNED | NO | 1 |
| `block_size` | INT UNSIGNED | NO | 100 |
| `is_active` | TINYINT(1) | NO | 1 |
| + mutable audit | | |

**Unique:** `(tenant_id, campus_id, document_family, series_prefix, series_scope, academic_session_id)`  
**CHECK (logical):** `series_scope = 'SESSION_SCOPED'` implies `academic_session_id > 0`; `TENANT_WIDE` implies `academic_session_id = 0`  
**Note:** Sequence increment uses **block pre-allocation** via `fin_document_sequence_blocks` (§11.6A), not per-receipt `FOR UPDATE` on this row.

---

### 11.6A `fin_document_sequence_blocks`

| Column | Type | Null |
|--------|------|------|
| `id` | BIGINT UNSIGNED | NO |
| `tenant_id` | BIGINT UNSIGNED | NO |
| `document_series_id` | BIGINT UNSIGNED | NO |
| `block_start` | BIGINT UNSIGNED | NO |
| `block_end` | BIGINT UNSIGNED | NO |
| `next_in_block` | BIGINT UNSIGNED | NO |
| `allocated_by` | BIGINT UNSIGNED | NULL |
| `allocated_at` | DATETIME(6) | NO |
| `exhausted_at` | DATETIME(6) | NULL |

**Unique:** `(tenant_id, document_series_id, block_start)`  
**FK:** `(tenant_id, document_series_id) → fin_document_series(tenant_id, id)`  
**Indexes:** `idx_fin_seq_blocks_active (tenant_id, document_series_id, exhausted_at)`  

**Usage:** Cashier pre-allocates a block of 100 numbers; receipts consume from `next_in_block` without locking the series master row.

---

### 11.7 `fin_tenant_finance_setup`

| Column | Type | Null |
|--------|------|------|
| `id` | BIGINT UNSIGNED | NO |
| `tenant_id` | BIGINT UNSIGNED | NO |
| `setup_state` | VARCHAR(32) | NO | INCOMPLETE, COMPLETE |
| `completed_at` | DATETIME(6) | YES |
| `completed_by` | BIGINT UNSIGNED | YES |
| `checklist_json` | JSON | NO |
| + mutable audit | | |

**Unique:** `(tenant_id)` — one row per tenant

---

### 11.8 `fin_session_academic_fy_map`

Maps sessions to overlapping FYs (N:M).

| Column | Type |
|--------|------|
| `id` | BIGINT UNSIGNED PK |
| `tenant_id` | BIGINT UNSIGNED |
| `academic_session_id` | BIGINT UNSIGNED FK → `academic_sessions.id` |
| `financial_year_id` | BIGINT UNSIGNED FK → `fin_financial_years.id` |

**Unique:** `(tenant_id, academic_session_id, financial_year_id)`

---

## 12. SA-03 — Fee Catalog Tables

### 12.1 `fin_fee_heads`

| Column | Type | Null |
|--------|------|------|
| `id` | BIGINT UNSIGNED | NO |
| `tenant_id` | BIGINT UNSIGNED | NO |
| `fee_head_code` | VARCHAR(50) | NO |
| `fee_head_name` | VARCHAR(150) | NO |
| `income_classification` | VARCHAR(32) | NO |
| `is_refundable` | TINYINT(1) | NO | 0 |
| `is_taxable` | TINYINT(1) | NO | 0 |
| `hsn_sac_code` | VARCHAR(20) | YES |
| `allocation_priority` | INT UNSIGNED | NO | 100 |
| `is_mandatory_enrollment` | TINYINT(1) | NO | 0 |
| `include_in_fee_paid_cert` | TINYINT(1) | NO | 1 |
| `include_in_tc_clearance` | TINYINT(1) | NO | 1 |
| `include_in_report_card_hold` | TINYINT(1) | NO | 0 |
| `head_state` | VARCHAR(32) | NO | ACTIVE |
| + mutable audit | | |

**Unique:** `(tenant_id, fee_head_code)`  
**Unique:** `uq_fin_fee_heads_tenant (tenant_id, id)` — for composite FKs  
**CHECK:** `income_classification IN ('OPERATING','DEFERRED','LIABILITY','FINE','PASS_THROUGH','RESTRICTED','STORE_SALE')`  

**Gate flag columns (v1.1):** `include_in_fee_paid_cert`, `include_in_tc_clearance`, `include_in_report_card_hold` are **read-only denormalized caches** of `fin_fee_head_gate_participation`. Authoritative source is gate participation table; sync on publish/update of gate rules. Prevents drift via application write-guard (no direct UPDATE of cache columns).

---

### 12.2 `fin_fee_head_applicability_rules`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `fee_head_id` | FK |
| `campus_id` | NULL = all |
| `class_id` | FK → `classes.id` NULL |
| `stream_code` | VARCHAR(50) NULL |
| `student_category` | VARCHAR(32) NULL |
| `is_active` | TINYINT(1) |

**Index:** `(tenant_id, fee_head_id)`

---

### 12.3 `fin_fee_head_gate_participation`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `fee_head_id` | FK |
| `gate_type` | VARCHAR(32) |
| `participation_mode` | VARCHAR(32) |

**Unique:** `(tenant_id, fee_head_id, gate_type)`

---

### 12.4 `fin_fee_structures`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `campus_id` | |
| `academic_session_id` | FK → `academic_sessions.id` |
| `structure_code` | VARCHAR(50) |
| `structure_version` | INT UNSIGNED |
| `structure_state` | VARCHAR(32) | DRAFT…PUBLISHED |
| `published_at` | DATETIME(6) NULL |
| `published_by` | BIGINT UNSIGNED NULL |
| `effective_from` | DATE |
| `effective_to` | DATE NULL |
| `cohort_filter_json` | JSON |
| + mutable audit | |

**Unique:** `(tenant_id, campus_id, academic_session_id, structure_code, structure_version)`

---

### 12.5 `fin_fee_structure_lines`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `fee_structure_id` | FK |
| `fee_head_id` | FK |
| `amount` | DECIMAL(19,4) |
| `currency_code` | CHAR(3) DEFAULT 'INR' |
| `frequency` | VARCHAR(32) |
| `installment_count` | INT UNSIGNED NULL |
| `pro_rata_rule_json` | JSON NULL |

---

### 12.6 `fin_installment_templates`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `fee_structure_id` | FK |
| `installment_no` | INT UNSIGNED |
| `due_date_rule` | VARCHAR(32) |
| `due_date_offset_days` | INT NULL |
| `fixed_due_date` | DATE NULL |
| `grace_days` | INT UNSIGNED DEFAULT 0 |

---

### 12.7 `fin_structure_approval_records`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `fee_structure_id` | FK |
| `approval_type` | VARCHAR(32) |
| `approved_by` | BIGINT UNSIGNED |
| `approved_at` | DATETIME(6) |
| `attachment_ref` | VARCHAR(255) NULL |
| `remarks` | TEXT NULL |

---

### 12.8 `fin_concession_template_attachments`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `fee_structure_id` | FK |
| `concession_type` | VARCHAR(32) |
| `template_json` | JSON |

---

---

## 12A. Cross-Cutting Tables (Posting, Idempotency, Payload)

### 12A.1 `fin_posting_bundles`

| Column | Type | Null |
|--------|------|------|
| `id` | BIGINT UNSIGNED | NO |
| `tenant_id` | BIGINT UNSIGNED | NO |
| `bundle_uuid` | CHAR(36) | NO |
| `bundle_type` | VARCHAR(32) | NO |
| `bundle_state` | VARCHAR(32) | NO | `COMMITTED` |
| `correlation_source` | VARCHAR(64) | YES |
| `created_at` | DATETIME(6) | NO |
| `created_by` | BIGINT UNSIGNED | NO |

**PK:** `id`  
**Unique:** `(tenant_id, bundle_uuid)`  
**Unique:** `uq_fin_posting_bundles_tenant (tenant_id, id)`  
**Index:** `(tenant_id, created_at)`

---

### 12A.2 `fin_integration_idempotency_registry`

Central idempotency for all integration-sourced financial intents (demand generation, transport/hostel/store charge requests, opening balance).

| Column | Type | Null |
|--------|------|------|
| `id` | BIGINT UNSIGNED | NO |
| `tenant_id` | BIGINT UNSIGNED | NO |
| `integration_domain` | VARCHAR(32) | NO |
| `integration_reference` | VARCHAR(128) | NO |
| `integration_key` | VARCHAR(200) | NO | generated: `integration_domain + '|' + integration_reference` |
| `target_entity_type` | VARCHAR(64) | NO |
| `target_entity_id` | BIGINT UNSIGNED | NO |
| `registered_at` | DATETIME(6) | NO |

**Unique:** `(tenant_id, integration_key)`  
**Index:** `(tenant_id, target_entity_type, target_entity_id)`

**Rule:** Charge-request tables and `fin_demand_lines` MUST register here on acceptance; duplicate `integration_key` insert fails.

---

### 12A.3 `fin_payment_reference_registry`

Cross-table uniqueness for gateway references and bank UTRs (collections, suspense, settlements).

| Column | Type | Null |
|--------|------|------|
| `id` | BIGINT UNSIGNED | NO |
| `tenant_id` | BIGINT UNSIGNED | NO |
| `reference_type` | VARCHAR(32) | NO | `GATEWAY`, `UTR`, `PAYOUT` |
| `reference_value` | VARCHAR(128) | NO |
| `reference_key` | VARCHAR(200) | NO | generated: `reference_type + '|' + reference_value` |
| `owner_entity_type` | VARCHAR(64) | NO |
| `owner_entity_id` | BIGINT UNSIGNED | NO |
| `registered_at` | DATETIME(6) | NO |

**Unique:** `(tenant_id, reference_key)`  
**Index:** `(tenant_id, owner_entity_type, owner_entity_id)`

**Rule:** `fin_collection_postings`, `fin_suspense_items`, `fin_gateway_settlements` MUST register gateway/UTR/payout references here before COMMIT.

---

### 12A.4 `fin_financial_document_payload_bindings`

Typed FK enforcement for document envelope payload (replaces bare polymorphic FK).

| Column | Type | Null |
|--------|------|------|
| `id` | BIGINT UNSIGNED | NO |
| `tenant_id` | BIGINT UNSIGNED | NO |
| `financial_document_id` | BIGINT UNSIGNED | NO |
| `payload_type` | VARCHAR(32) | NO |
| `demand_line_id` | BIGINT UNSIGNED | YES |
| `collection_posting_id` | BIGINT UNSIGNED | YES |
| `adjustment_posting_id` | BIGINT UNSIGNED | YES |
| `created_at` | DATETIME(6) | NO |

**Unique:** `(tenant_id, financial_document_id)` — 1:1 envelope to binding  
**FK (composite):** `(tenant_id, demand_line_id) → fin_demand_lines(tenant_id, id)` when set  
**FK (composite):** `(tenant_id, collection_posting_id) → fin_collection_postings(tenant_id, id)` when set  
**FK (composite):** `(tenant_id, adjustment_posting_id) → fin_adjustment_postings(tenant_id, id)` when set  
**CHECK (logical):** Exactly one of `demand_line_id`, `collection_posting_id`, `adjustment_posting_id` is NOT NULL and matches `payload_type`

---

## 13. SA-04 — Student Receivables (Core Ledger)

### 13.1 `fin_student_financial_accounts`

| Column | Type | Null |
|--------|------|------|
| `id` | BIGINT UNSIGNED | NO |
| `tenant_id` | BIGINT UNSIGNED | NO |
| `student_id` | BIGINT UNSIGNED | NO | FK → `users.id` |
| `academic_session_id` | BIGINT UNSIGNED | NO |
| `enrollment_campus_id` | BIGINT UNSIGNED | NO |
| `account_status` | VARCHAR(32) | NO | PROVISIONAL, ACTIVE, … |
| `legal_hold_flag` | TINYINT(1) | NO | 0 |
| `operational_mode` | VARCHAR(16) | NO | PRODUCTION |
| `prior_account_id` | BIGINT UNSIGNED | YES | rollover link |
| `opened_at` | DATETIME(6) | NO |
| `closed_at` | DATETIME(6) | YES |
| + mutable audit (no delete on posted activity) | | |

**PK:** `id`  
**Unique:** `uq_fin_sfa_scope (tenant_id, student_id, academic_session_id, enrollment_campus_id)`  
**Unique:** `uq_fin_sfa_tenant (tenant_id, id)` — for composite FKs  
**FK:** `(tenant_id, student_id)` validated against `users` where `users.tenant_id = fin_student_financial_accounts.tenant_id` (prerequisite §34)  
**FK:** `(tenant_id, enrollment_campus_id) → fin_campuses(tenant_id, id)`  
**FK:** `(tenant_id, academic_session_id)` — session must belong to same tenant (prerequisite §34)  
**Indexes:**
- `idx_fin_sfa_student (tenant_id, student_id)`  
- `idx_fin_sfa_session (tenant_id, academic_session_id, account_status)`  
- `idx_fin_sfa_campus (tenant_id, enrollment_campus_id)`  

---

### 13.2 `fin_financial_documents` (Envelope)

| Column | Type | Null |
|--------|------|------|
| `id` | BIGINT UNSIGNED | NO |
| `tenant_id` | BIGINT UNSIGNED | NO |
| `campus_id` | BIGINT UNSIGNED | NO |
| `academic_session_id` | BIGINT UNSIGNED | NO |
| `financial_year_id` | BIGINT UNSIGNED | NO |
| `posting_bundle_id` | BIGINT UNSIGNED | NO |
| `document_family` | VARCHAR(32) | NO |
| `document_number` | VARCHAR(64) | NO |
| `document_series_id` | BIGINT UNSIGNED | YES |
| `document_state` | VARCHAR(32) | NO |
| `payload_type` | VARCHAR(32) | NO |
| `payload_id` | BIGINT UNSIGNED | NO |
| `posted_at` | DATETIME(6) | NO |
| `posted_by` | BIGINT UNSIGNED | NO |
| `audit_record_id` | BIGINT UNSIGNED | NO |
| `source_module` | VARCHAR(32) | YES |
| `source_reference` | VARCHAR(128) | YES |
| `created_at` | DATETIME(6) | NO |

**Unique:** `uq_fin_docs_number (tenant_id, campus_id, document_family, document_number)` — **excludes** `posted_at`; voided documents retain number; reversal via `fin_document_reversal_links`  
**Unique:** `uq_fin_fin_docs_tenant (tenant_id, id)`  
**Indexes:**  
- `idx_fin_docs_tenant_session (tenant_id, academic_session_id, posted_at)`  
- `idx_fin_docs_payload (tenant_id, payload_type, payload_id)`  
- `idx_fin_docs_audit (tenant_id, audit_record_id)`  
- `idx_fin_docs_bundle (tenant_id, posting_bundle_id)`  
**FK:** `(tenant_id, posting_bundle_id) → fin_posting_bundles(tenant_id, id)`  
**FK:** `(tenant_id, audit_record_id) → fin_audit_records(tenant_id, id)`  
**FK:** `(tenant_id, campus_id) → fin_campuses(tenant_id, id)`  

**v1.1 changes:** Removed `reverses_document_id`, `reversed_by_document_id` (use `fin_document_reversal_links`). `payload_id` is denormalized cache; authoritative link is `fin_financial_document_payload_bindings`.

---

### 13.3 `fin_financial_document_approvals`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `financial_document_id` | FK |
| `approval_step` | INT UNSIGNED |
| `maker_user_id` | BIGINT UNSIGNED |
| `checker_user_id` | BIGINT UNSIGNED NULL |
| `approval_state` | VARCHAR(32) |
| `approved_at` | DATETIME(6) NULL |
| `mfa_verified_at` | DATETIME(6) NULL |
| `reason_code` | VARCHAR(32) NULL |

---

### 13.4 `fin_document_reversal_links`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `original_document_id` | FK → `fin_financial_documents` |
| `reversal_document_id` | FK → `fin_financial_documents` |
| `reversal_reason_code` | VARCHAR(32) |
| `created_at` | DATETIME(6) |

**Unique:** `(tenant_id, original_document_id, reversal_document_id)`

---

### 13.5 `fin_demand_batches`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `campus_id` | |
| `academic_session_id` | |
| `fee_structure_id` | FK NULL |
| `structure_version` | INT UNSIGNED NULL |
| `batch_type` | VARCHAR(32) |
| `batch_state` | VARCHAR(32) |
| `batch_family` | VARCHAR(32) | NOT NULL | e.g. `DEMAND_GEN`, `GL_EXPORT`, `OPENING_BAL` |
| `idempotency_key` | VARCHAR(128) |
| `generated_at` | DATETIME(6) |
| `generated_by` | BIGINT UNSIGNED |
| + mutable audit | |

**Unique:** `(tenant_id, batch_family, idempotency_key)`

---

### 13.6 `fin_demand_lines`

| Column | Type | Null |
|--------|------|------|
| `id` | BIGINT UNSIGNED | NO |
| `tenant_id` | BIGINT UNSIGNED | NO |
| `student_financial_account_id` | BIGINT UNSIGNED | NO |
| `campus_id` | BIGINT UNSIGNED | NO |
| `academic_session_id` | BIGINT UNSIGNED | NO |
| `financial_year_id` | BIGINT UNSIGNED | NO |
| `posting_bundle_id` | BIGINT UNSIGNED | NO |
| `fee_head_id` | BIGINT UNSIGNED | NO |
| `demand_batch_id` | BIGINT UNSIGNED | YES |
| `gross_amount` | DECIMAL(19,4) | NO |
| `concession_amount` | DECIMAL(19,4) | NO | 0 |
| `net_amount` | DECIMAL(19,4) | NO |
| `allocated_amount` | DECIMAL(19,4) | NO | 0 |
| `outstanding_amount` | DECIMAL(19,4) | NO |
| `currency_code` | CHAR(3) | NO | INR |
| `due_date` | DATE | NO |
| `demand_source` | VARCHAR(32) | NO |
| `integration_module` | VARCHAR(32) | YES |
| `integration_reference` | VARCHAR(128) | YES |
| `line_state` | VARCHAR(32) | NO | OPEN, CLOSED, DISPUTED |
| `fee_head_code_snapshot` | VARCHAR(50) | NO |
| `fee_head_classification_snapshot` | VARCHAR(32) | NO |
| `posted_at` | DATETIME(6) | NO |
| `posted_by` | BIGINT UNSIGNED | NO |
| `audit_record_id` | BIGINT UNSIGNED | NO |
| `created_at` | DATETIME(6) | NO |

**v1.1 changes:** Removed `financial_document_id` FK (unidirectional envelope). Integration idempotency via `fin_integration_idempotency_registry`. Mutable balances also tracked in `fin_demand_line_balance_counters`.

**CHECK (logical):** `net_amount = gross_amount - concession_amount`; `outstanding_amount >= 0`  
**Indexes:**  
- `idx_fin_demand_account (tenant_id, student_financial_account_id, line_state, due_date)`  
- `idx_fin_demand_due (tenant_id, campus_id, due_date, line_state)`  
- `idx_fin_demand_session (tenant_id, academic_session_id, posted_at)`  
- `idx_fin_demand_head (tenant_id, fee_head_id, posted_at)`  
- `idx_fin_demand_audit (tenant_id, audit_record_id)`  
- `idx_fin_demand_bundle (tenant_id, posting_bundle_id)`  

**FK:** `(tenant_id, student_financial_account_id) → fin_student_financial_accounts(tenant_id, id)`  
**FK:** `(tenant_id, fee_head_id) → fin_fee_heads(tenant_id, id)`  
**FK:** `(tenant_id, posting_bundle_id) → fin_posting_bundles(tenant_id, id)`  
**FK:** `(tenant_id, audit_record_id) → fin_audit_records(tenant_id, id)`

---

### 13.6A `fin_demand_line_balance_counters`

Mutable balance state for posted demand lines (concurrent allocation target).

| Column | Type | Null |
|--------|------|------|
| `id` | BIGINT UNSIGNED | NO |
| `tenant_id` | BIGINT UNSIGNED | NO |
| `demand_line_id` | BIGINT UNSIGNED | NO |
| `allocated_amount` | DECIMAL(19,4) | NO | 0 |
| `outstanding_amount` | DECIMAL(19,4) | NO |
| `row_version` | INT UNSIGNED | NO | 1 |
| `last_updated_at` | DATETIME(6) | NO |

**Unique:** `(tenant_id, demand_line_id)`  
**FK:** `(tenant_id, demand_line_id) → fin_demand_lines(tenant_id, id)`  

**Rule:** Allocation transactions update this table with optimistic `row_version` check; `fin_demand_lines.allocated_amount` / `outstanding_amount` synced in same transaction (read cache).

---

### 13.7 `fin_collection_postings`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `student_financial_account_id` | FK composite |
| `campus_id` | |
| `academic_session_id` | |
| `financial_year_id` | |
| `posting_bundle_id` | FK composite |
| `total_amount` | DECIMAL(19,4) |
| `allocated_amount` | DECIMAL(19,4) |
| `advance_amount` | DECIMAL(19,4) DEFAULT 0 |
| `currency_code` | CHAR(3) |
| `payment_mode` | VARCHAR(32) |
| `payment_instrument_json` | JSON |
| `payer_name` | VARCHAR(200) NULL |
| `gateway_reference` | VARCHAR(128) NULL |
| `merchant_identity_id` | BIGINT UNSIGNED NULL |
| `cashier_shift_id` | BIGINT UNSIGNED NULL |
| `collection_state` | VARCHAR(32) |
| `posted_at` | DATETIME(6) |
| `posted_by` | BIGINT UNSIGNED |
| `audit_record_id` | BIGINT UNSIGNED |
| `created_at` | DATETIME(6) |

**v1.1 changes:** Removed `financial_document_id` FK. Gateway idempotency via `fin_payment_reference_registry` (not partial UNIQUE on this table).  

**Indexes:** `(tenant_id, student_financial_account_id, posted_at)`, `(tenant_id, campus_id, posted_at)`, `(tenant_id, audit_record_id)`, `(tenant_id, posting_bundle_id)`  
**FK:** All parent refs use composite `(tenant_id, …)` pattern.

---

### 13.7A `fin_collection_balance_counters`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `collection_posting_id` | FK UNIQUE composite |
| `allocated_amount` | DECIMAL(19,4) |
| `advance_amount` | DECIMAL(19,4) |
| `row_version` | INT UNSIGNED |
| `last_updated_at` | DATETIME(6) |

---

### 13.8 `fin_allocation_lines`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `posting_bundle_id` | FK composite |
| `collection_posting_id` | FK composite |
| `demand_line_id` | FK composite NULL |
| `advance_balance_id` | FK composite NULL |
| `allocated_amount` | DECIMAL(19,4) |
| `allocation_type` | VARCHAR(32) |
| `posted_at` | DATETIME(6) |
| `created_at` | DATETIME(6) |

**CHECK:** exactly one of `demand_line_id`, `advance_balance_id` non-null per allocation_type  
**Indexes:** `(tenant_id, demand_line_id)`, `(tenant_id, collection_posting_id)`, `(tenant_id, posting_bundle_id)`  
**FK:** All refs composite `(tenant_id, parent_id)`

---

### 13.9 `fin_advance_balances`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `student_financial_account_id` | FK composite UNIQUE per account |
| `balance_amount` | DECIMAL(19,4) |
| `currency_code` | CHAR(3) |
| `row_version` | INT UNSIGNED NOT NULL DEFAULT 1 |
| `last_updated_at` | DATETIME(6) |

**Unique:** `(tenant_id, student_financial_account_id)`  
**FK:** `(tenant_id, student_financial_account_id) → fin_student_financial_accounts(tenant_id, id)`

---

### 13.10 `fin_recovery_buckets`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `student_financial_account_id` | FK composite |
| `prior_account_id` | BIGINT UNSIGNED |
| `outstanding_amount` | DECIMAL(19,4) |
| `write_off_amount` | DECIMAL(19,4) DEFAULT 0 |
| `recovered_amount` | DECIMAL(19,4) DEFAULT 0 |
| `bucket_state` | VARCHAR(32) |
| `row_version` | INT UNSIGNED NOT NULL DEFAULT 1 |
| `last_updated_at` | DATETIME(6) |

**Unique:** `(tenant_id, student_financial_account_id)` — one recovery bucket per account (LDM 0..1)  
**FK:** `(tenant_id, student_financial_account_id) → fin_student_financial_accounts(tenant_id, id)`

---

### 13.11 `fin_adjustment_postings`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `student_financial_account_id` | FK composite |
| `campus_id` | |
| `academic_session_id` | |
| `financial_year_id` | |
| `posting_bundle_id` | FK composite |
| `adjustment_type` | VARCHAR(32) | WAIVER, WRITE_OFF, RECOVERY, CREDIT_NOTE, DEBIT_NOTE |
| `fee_head_id` | BIGINT UNSIGNED NULL |
| `demand_line_id` | BIGINT UNSIGNED NULL |
| `amount` | DECIMAL(19,4) |
| `reason_code` | VARCHAR(32) |
| `reason_narrative` | TEXT NULL |
| `recovery_bucket_id` | BIGINT UNSIGNED NULL |
| `posted_at` | DATETIME(6) |
| `posted_by` | BIGINT UNSIGNED |
| `audit_record_id` | BIGINT UNSIGNED |

**v1.1:** No `financial_document_id` FK; envelope via payload bindings.  
**Indexes:** `(tenant_id, demand_line_id)`, `(tenant_id, audit_record_id)`, `(tenant_id, posting_bundle_id)`

---

### 13.12 `fin_concession_grants`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `student_financial_account_id` | FK |
| `concession_type` | VARCHAR(32) |
| `concession_terms_json` | JSON |
| `valid_from` | DATE |
| `valid_to` | DATE NULL |
| `approval_document_id` | BIGINT UNSIGNED NULL |
| `attachment_ref` | VARCHAR(255) NULL |
| `grant_state` | VARCHAR(32) |
| + mutable audit | |

---

### 13.13 `fin_fine_assessments`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `student_financial_account_id` | FK |
| `demand_line_id` | FK NULL |
| `fine_type` | VARCHAR(32) |
| `assessed_amount` | DECIMAL(19,4) |
| `assessment_state` | VARCHAR(32) |
| `source_module` | VARCHAR(32) NULL |
| `source_reference` | VARCHAR(128) NULL |
| `posted_at` | DATETIME(6) |

---

### 13.14 `fin_deposit_balances`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `student_financial_account_id` | FK composite |
| `fee_head_id` | FK composite |
| `deposit_amount` | DECIMAL(19,4) |
| `refunded_amount` | DECIMAL(19,4) DEFAULT 0 |
| `forfeited_amount` | DECIMAL(19,4) DEFAULT 0 |
| `balance_amount` | DECIMAL(19,4) |
| `deposit_state` | VARCHAR(32) |
| `row_version` | INT UNSIGNED NOT NULL DEFAULT 1 |
| `last_updated_at` | DATETIME(6) |

**Unique:** `(tenant_id, student_financial_account_id, fee_head_id)`

---

### 13.15 `fin_payer_profiles`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `student_financial_account_id` | FK |
| `payer_type` | VARCHAR(32) |
| `payer_name` | VARCHAR(200) |
| `relation` | VARCHAR(50) NULL |
| `phone` | VARCHAR(30) NULL |
| `email` | VARCHAR(255) NULL |
| `pan_masked` | VARCHAR(20) NULL |
| `bank_account_masked` | VARCHAR(40) NULL |
| `is_primary` | TINYINT(1) |
| + mutable audit | |

---

### 13.16 `fin_commitment_locks`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `student_financial_account_id` | FK UNIQUE |
| `admission_commitment_id` | BIGINT UNSIGNED |
| `commitment_json` | JSON |
| `variance_flag` | TINYINT(1) DEFAULT 0 |
| `locked_at` | DATETIME(6) |

---

### 13.17 `fin_dispute_cases`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `student_financial_account_id` | FK |
| `demand_line_id` | FK |
| `disputed_amount` | DECIMAL(19,4) |
| `dispute_state` | VARCHAR(32) |
| `ticket_reference` | VARCHAR(64) NULL |
| `opened_at` | DATETIME(6) |
| `resolved_at` | DATETIME(6) NULL |

---

### 13.18 `fin_payment_plan_schedules`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `student_financial_account_id` | FK |
| `original_due_date` | DATE |
| `revised_due_date` | DATE |
| `demand_line_id` | FK NULL |
| `approval_document_id` | BIGINT UNSIGNED |
| `schedule_state` | VARCHAR(32) |

---

### 13.19 `fin_account_status_history`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `student_financial_account_id` | FK |
| `from_status` | VARCHAR(32) |
| `to_status` | VARCHAR(32) |
| `reason_code` | VARCHAR(32) |
| `changed_by` | BIGINT UNSIGNED |
| `changed_at` | DATETIME(6) |
| `audit_record_id` | BIGINT UNSIGNED |

**Index:** `(tenant_id, student_financial_account_id, changed_at)`

---

### 13.20 `fin_receipts`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `campus_id` | |
| `academic_session_id` | |
| `collection_posting_id` | FK UNIQUE |
| `financial_document_id` | FK |
| `receipt_number` | VARCHAR(64) |
| `document_series_id` | BIGINT UNSIGNED |
| `verification_code` | VARCHAR(64) |
| `receipt_state` | VARCHAR(32) | ISSUED, VOIDED |
| `issued_at` | DATETIME(6) |
| `voided_at` | DATETIME(6) NULL |
| `reprint_count` | INT UNSIGNED DEFAULT 0 |

**Unique:** `uq_fin_receipts_number (tenant_id, campus_id, document_series_id, receipt_number)`

---

### 13.21 `fin_receipt_reprint_logs`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `receipt_id` | FK |
| `reprinted_by` | BIGINT UNSIGNED |
| `reprinted_at` | DATETIME(6) |
| `reason` | VARCHAR(255) |
| `audit_record_id` | BIGINT UNSIGNED |

---

### 13.22 `fin_refund_cases`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `student_financial_account_id` | FK |
| `campus_id` | |
| `refund_type` | VARCHAR(32) |
| `requested_amount` | DECIMAL(19,4) |
| `approved_amount` | DECIMAL(19,4) NULL |
| `paid_amount` | DECIMAL(19,4) NULL |
| `workflow_state` | VARCHAR(32) |
| `bank_reference` | VARCHAR(128) NULL |
| `financial_document_id` | BIGINT UNSIGNED NULL |
| `requested_at` | DATETIME(6) |
| + mutable audit on workflow only | |

---

### 13.23 `fin_refund_case_approvals`

Same structure as `fin_financial_document_approvals` scoped to `refund_case_id`.

---

### 13.24 `fin_exit_settlement_records`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `student_financial_account_id` | FK UNIQUE |
| `settlement_json` | JSON |
| `net_payable` | DECIMAL(19,4) |
| `net_receivable` | DECIMAL(19,4) |
| `completed_at` | DATETIME(6) |
| `completed_by` | BIGINT UNSIGNED |
| `audit_record_id` | BIGINT UNSIGNED |

---

### 13.25 `fin_opening_balance_import_batches`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `batch_family` | VARCHAR(32) NOT NULL | `OPENING_BAL` |
| `batch_state` | VARCHAR(32) |
| `total_debit` | DECIMAL(19,4) |
| `total_credit` | DECIMAL(19,4) |
| `dual_control_approved_by` | BIGINT UNSIGNED NULL |
| `dual_control_approved_at` | DATETIME(6) NULL |
| `idempotency_key` | VARCHAR(128) |
| + mutable audit | |

**Unique:** `(tenant_id, batch_family, idempotency_key)`

### 13.25A `fin_opening_balance_import_lines`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `opening_balance_import_batch_id` | FK composite |
| `student_financial_account_id` | FK composite |
| `legacy_reference` | VARCHAR(128) |
| `fee_head_id` | FK composite NULL |
| `debit_amount` | DECIMAL(19,4) DEFAULT 0 |
| `credit_amount` | DECIMAL(19,4) DEFAULT 0 |
| `line_state` | VARCHAR(32) |
| `posted_demand_line_id` | BIGINT UNSIGNED NULL |

**Unique:** `(tenant_id, opening_balance_import_batch_id, legacy_reference)`  
**FK:** `(tenant_id, student_financial_account_id) → fin_student_financial_accounts(tenant_id, id)`

---

### 13.26 `fin_pass_through_remittance_obligations`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `student_financial_account_id` | FK NULL |
| `campus_id` | |
| `fee_head_id` | FK |
| `collected_amount` | DECIMAL(19,4) |
| `remitted_amount` | DECIMAL(19,4) |
| `obligation_balance` | DECIMAL(19,4) |
| `agency_reference` | VARCHAR(128) NULL |

---

### 13.27 `fin_simulation_projection_runs`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `academic_session_id` | |
| `fee_structure_id` | FK NULL |
| `run_state` | VARCHAR(32) |
| `operational_mode` | VARCHAR(16) | `SIMULATION` |
| `run_at` | DATETIME(6) |
| `run_by` | BIGINT UNSIGNED |

### 13.27A `fin_simulation_projection_lines`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `simulation_projection_run_id` | FK composite |
| `student_id` | FK |
| `fee_head_id` | FK NULL |
| `projected_amount` | DECIMAL(19,4) |
| `projected_due_date` | DATE NULL |

**Rule:** No FK to production `fin_demand_lines`.

---

## 14. SA-05 — Cash & Bank Tables

### 14.1 `fin_cashier_shifts`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `campus_id` | |
| `shift_number` | VARCHAR(32) |
| `opened_by` | BIGINT UNSIGNED |
| `opened_at` | DATETIME(6) |
| `closed_by` | BIGINT UNSIGNED NULL |
| `closed_at` | DATETIME(6) NULL |
| `opening_float_amount` | DECIMAL(19,4) |
| `closing_total_amount` | DECIMAL(19,4) NULL |
| `variance_amount` | DECIMAL(19,4) NULL |
| `shift_state` | VARCHAR(32) |

---

### 14.2 `fin_shift_collection_summaries`

`(cashier_shift_id, payment_mode, total_amount)` — composite PK or surrogate `id`.

---

### 14.3 `fin_cashier_attributions`

Links `collection_posting_id` → `cashier_shift_id`, `cashier_user_id`.

---

### 14.4 `fin_bank_deposit_batches` / `fin_bank_deposit_lines`

Batch: campus, deposit_date, bank_reference, deposit_state.  
Line: links to `collection_posting_id` or mode aggregate.

---

### 14.5 `fin_gateway_settlements` / `fin_gateway_settlement_matches`

Settlement: `payout_reference` UNIQUE per tenant, `merchant_identity_id`, `settlement_amount`.  
Match: links payout line to `collection_posting_id` via `gateway_reference`.

---

### 14.6 `fin_suspense_items`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `campus_id` | |
| `amount` | DECIMAL(19,4) |
| `currency_code` | CHAR(3) |
| `suspense_reason` | VARCHAR(32) |
| `gateway_reference` | VARCHAR(128) NULL |
| `utr_reference` | VARCHAR(64) NULL |
| `suspense_state` | VARCHAR(32) | OPEN, MATCHED, REFUNDED, CARRIED_FORWARD |
| `resolved_collection_posting_id` | BIGINT UNSIGNED NULL |
| `resolved_refund_case_id` | BIGINT UNSIGNED NULL |
| `sla_due_at` | DATETIME(6) |
| `created_at` | DATETIME(6) |

**Index:** `(tenant_id, suspense_state, sla_due_at)`  
**Payment reference:** `utr_reference` and `gateway_reference` MUST register in `fin_payment_reference_registry` before COMMIT (cross-table uniqueness with collections and settlements).

---

### 14.7 `fin_cheque_clearance_records`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `collection_posting_id` | FK UNIQUE |
| `cheque_number` | VARCHAR(32) |
| `cheque_date` | DATE |
| `bank_name` | VARCHAR(100) NULL |
| `clearance_state` | VARCHAR(32) | PENDING, CLEARED, BOUNCED |
| `cleared_at` | DATETIME(6) NULL |
| `bounce_charge_demand_line_id` | BIGINT UNSIGNED NULL |

---

### 14.8 `fin_cash_in_transit_records`

Links `cashier_shift_id`, `amount`, `deposit_batch_id` NULL until deposited.

---

## 15. SA-06 — Clearance Tables

### 15.1 `fin_clearance_profiles`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `campus_id` | BIGINT UNSIGNED NULL |
| `profile_name` | VARCHAR(100) |
| `is_active` | TINYINT(1) |
| + mutable audit | |

**Unique:** `uq_fin_clearance_profiles_tenant (tenant_id, id)`

### 15.1A `fin_gate_definitions`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `clearance_profile_id` | FK composite |
| `gate_type` | VARCHAR(32) |
| `mandatory_head_filter_json` | JSON |
| `threshold_json` | JSON |
| `independent_of_tuition` | TINYINT(1) DEFAULT 0 |

**Unique:** `(tenant_id, clearance_profile_id, gate_type)`

---

### 15.2 `fin_student_clearance_evaluations`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `student_id` | FK → users |
| `academic_session_id` | |
| `gate_type` | VARCHAR(32) |
| `evaluation_result` | VARCHAR(32) | CLEARED, BLOCKED, PARTIAL |
| `blocked_amount` | DECIMAL(19,4) NULL |
| `snapshot_json` | JSON |
| `evaluated_at` | DATETIME(6) |

**Index:** `(tenant_id, student_id, academic_session_id, gate_type, evaluated_at DESC)`

---

### 15.3 `fin_gate_override_authorizations`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `clearance_evaluation_id` | FK |
| `override_state` | VARCHAR(32) | ACTIVE, EXPIRED, REVOKED |
| `expires_at` | DATETIME(6) |
| `approved_by` | BIGINT UNSIGNED |
| `attachment_ref` | VARCHAR(255) NULL |
| `audit_record_id` | BIGINT UNSIGNED |

**Index:** `(tenant_id, override_state, expires_at)`

---

### 15.4 `fin_defaulter_escalation_records`

`(student_financial_account_id, escalation_stage, escalated_at, notes)`

---

## 16. SA-07 — Period Close Tables

### 16.1 `fin_session_close_checkpoints`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `campus_id` | |
| `academic_session_id` | |
| `close_state` | VARCHAR(32) | IN_PROGRESS, BLOCKED, CLOSED |
| `closed_at` | DATETIME(6) NULL |
| `closed_by` | BIGINT UNSIGNED NULL |
| `trial_balance_snapshot_id` | BIGINT UNSIGNED NULL |

**Unique:** `(tenant_id, campus_id, academic_session_id)`

---

### 16.2 `fin_close_checklist_items`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `session_close_checkpoint_id` | FK composite |
| `checklist_code` | VARCHAR(64) |
| `item_state` | VARCHAR(32) |
| `resolved_at` | DATETIME(6) NULL |
| `resolved_by` | BIGINT UNSIGNED NULL |

**Unique:** `(tenant_id, session_close_checkpoint_id, checklist_code)`

---

### 16.3 `fin_financial_year_close_checkpoints`

`(tenant_id, financial_year_id, close_state, closed_at)` UNIQUE.

---

### 16.4 `fin_gst_period_close_checkpoints`

`(tenant_id, gst_return_period_id, close_state)` UNIQUE.

---

### 16.5 `fin_period_reopen_authorizations`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `scope_type` | VARCHAR(32) | SESSION, FY, GST |
| `scope_id` | BIGINT UNSIGNED |
| `authorized_by` | BIGINT UNSIGNED |
| `authorized_at` | DATETIME(6) |
| `expires_at` | DATETIME(6) |
| `restatement_required` | TINYINT(1) |
| `audit_record_id` | BIGINT UNSIGNED |

---

### 16.6 `fin_statutory_register_snapshots` / `fin_register_lines`

Snapshot: register_type, session_close_checkpoint_id, compiled_at, file_ref.  
Line: head aggregates, JSON detail.

---

### 16.7 `fin_trial_balance_snapshots`

Stores trial equation components at close: total_demand, total_collection, total_waiver, total_write_off, total_recovery, total_outstanding.

---

## 17. SA-08 — Inter-Campus Tables

### 17.1 `fin_inter_campus_transfers`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `student_id` | |
| `source_account_id` | FK |
| `destination_account_id` | FK NULL |
| `source_campus_id` | |
| `destination_campus_id` | |
| `transfer_state` | VARCHAR(32) |
| `initiated_at` | DATETIME(6) |
| `completed_at` | DATETIME(6) NULL |
| `timeout_at` | DATETIME(6) |

**Unique (in-flight):** `(tenant_id, student_id, transfer_state)` where `transfer_state IN ('INITIATED','IN_TRANSIT','PENDING_ACCEPTANCE')` — enforced via application + filtered unique on `(tenant_id, student_id, active_transfer_token)`  

| `active_transfer_token` | CHAR(36) NULL | Set while in-flight; NULL when completed/cancelled |

**Unique:** `(tenant_id, active_transfer_token)` when NOT NULL

---

### 17.2 `fin_in_transit_balances`

`(inter_campus_transfer_id, amount, in_transit_state)` — 1:1 with transfer while in transit.

---

### 17.3 `fin_transfer_acceptance_decisions`

`(inter_campus_transfer_id, decision, decided_by, decided_at, partial_amount NULL, reason)`

---

### 17.4 `fin_due_to_due_from_entries`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `inter_campus_transfer_id` | FK |
| `from_campus_id` | |
| `to_campus_id` | |
| `amount` | DECIMAL(19,4) |
| `academic_session_id` | |
| `entry_state` | VARCHAR(32) |

---

## 18. SA-09 — Admissions & CRM Tables

### 18.1 `fin_enquiry_financial_profiles`

`(tenant_id, student_id NULL, enquiry_reference, registration_fee_assessed)`

---

### 18.2 `fin_admission_financial_commitments`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `student_id` | FK NULL |
| `enquiry_reference` | VARCHAR(64) NULL |
| `commitment_state` | VARCHAR(32) |
| `commitment_json` | JSON |
| + mutable audit | |

---

### 18.3 `fin_commitment_lines`

`(admission_commitment_id, line_type, fee_head_id NULL, amount, concession_pct)`

---

### 18.4 `fin_commitment_variance_cases`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `admission_financial_commitment_id` | FK composite |
| `student_financial_account_id` | FK composite NULL |
| `variance_json` | JSON |
| `variance_state` | VARCHAR(32) |
| `detected_at` | DATETIME(6) |
| `resolved_at` | DATETIME(6) NULL |

---

## 19. SA-10 — Transport Tables

### 19.1 `fin_transport_routes`

| Column | Type | Null |
|--------|------|------|
| `id` | BIGINT UNSIGNED | NO |
| `tenant_id` | BIGINT UNSIGNED | NO |
| `campus_id` | BIGINT UNSIGNED | NO |
| `route_code` | VARCHAR(50) | NO |
| `route_name` | VARCHAR(150) | NO |
| `operator_vendor_id` | BIGINT UNSIGNED | YES |
| `is_pass_through` | TINYINT(1) | NO | 0 |
| + mutable audit | | |

**Unique:** `(tenant_id, campus_id, route_code)`

---

### 19.2 `fin_transport_zones`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `transport_route_id` | FK |
| `zone_code` | VARCHAR(50) |
| `zone_name` | VARCHAR(100) |
| `distance_km` | DECIMAL(8,2) NULL |
| `monthly_fee_amount` | DECIMAL(19,4) NULL |

---

### 19.3 `fin_student_transport_assignments`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `student_id` | FK → users |
| `campus_id` | |
| `academic_session_id` | |
| `transport_route_id` | FK |
| `transport_zone_id` | FK NULL |
| `assignment_state` | VARCHAR(32) |
| `effective_from` | DATE |
| `effective_to` | DATE NULL |
| + mutable audit | |

**Index:** `(tenant_id, student_id, academic_session_id, assignment_state)`

---

### 19.4 `fin_transport_passes`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `student_transport_assignment_id` | FK |
| `pass_number` | VARCHAR(64) |
| `pass_state` | VARCHAR(32) |
| `issued_at` | DATETIME(6) NULL |
| `clearance_evaluation_id` | BIGINT UNSIGNED NULL |

**Unique:** `(tenant_id, pass_number)`

---

### 19.5 `fin_transport_charge_requests`

| Column | Type | Null |
|--------|------|------|
| `id` | BIGINT UNSIGNED | NO |
| `tenant_id` | BIGINT UNSIGNED | NO |
| `student_transport_assignment_id` | BIGINT UNSIGNED | NO |
| `student_financial_account_id` | BIGINT UNSIGNED | NO |
| `campus_id` | BIGINT UNSIGNED | NO |
| `academic_session_id` | BIGINT UNSIGNED | NO |
| `request_type` | VARCHAR(32) | NO |
| `request_state` | VARCHAR(32) | NO |
| `integration_reference` | VARCHAR(128) | NO |
| `integration_domain` | VARCHAR(32) | NO | e.g. `TRANSPORT` |
| `amount` | DECIMAL(19,4) | NO |
| `pro_rata_json` | JSON | YES |
| `effective_from` | DATE | NO |
| `effective_to` | DATE | YES |
| `posted_demand_line_id` | BIGINT UNSIGNED | YES |
| `posted_adjustment_id` | BIGINT UNSIGNED | YES |
| `requested_at` | DATETIME(6) | NO |
| + mutable audit | | |

**Idempotency:** Register in `fin_integration_idempotency_registry` on acceptance; no table-local UNIQUE on `integration_reference` alone.  
**FK:** `(tenant_id, posted_demand_line_id) → fin_demand_lines(tenant_id, id)` (nullable until accepted)  
**FK:** `(tenant_id, student_financial_account_id) → fin_student_financial_accounts(tenant_id, id)`

---

## 20. SA-11 — Hostel Tables

### 20.1 `fin_hostel_allocations`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `student_id` | FK |
| `campus_id` | |
| `academic_session_id` | |
| `hostel_block_code` | VARCHAR(50) |
| `room_number` | VARCHAR(20) |
| `allocation_state` | VARCHAR(32) |
| `check_in_date` | DATE |
| `check_out_date` | DATE NULL |
| + mutable audit | |

---

### 20.2 `fin_mess_plans`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `hostel_allocation_id` | FK UNIQUE |
| `plan_code` | VARCHAR(50) |
| `monthly_amount` | DECIMAL(19,4) |
| `meal_count` | INT UNSIGNED NULL |
| `plan_state` | VARCHAR(32) |

---

### 20.3 `fin_hostel_charge_requests`

Same pattern as `fin_transport_charge_requests` with `hostel_allocation_id` FK instead of transport assignment. Includes `integration_domain = 'HOSTEL'` registered in `fin_integration_idempotency_registry`.

---

### 20.4 `fin_hostel_clearance_checklists`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `hostel_allocation_id` | FK |
| `exit_settlement_record_id` | BIGINT UNSIGNED NULL |
| `checklist_json` | JSON |
| `checklist_state` | VARCHAR(32) |
| `completed_at` | DATETIME(6) NULL |

---

### 20.5 `fin_hostel_damage_incidents`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `hostel_allocation_id` | FK |
| `incident_reference` | VARCHAR(64) |
| `damage_amount` | DECIMAL(19,4) |
| `debit_adjustment_id` | BIGINT UNSIGNED NULL |
| `inventory_incident_ref` | VARCHAR(128) NULL |
| `incident_state` | VARCHAR(32) |
| `reported_at` | DATETIME(6) |

**Unique:** `(tenant_id, incident_reference)`

---

## 21. SA-12 — Inventory Tables

### 21.1 `fin_stock_items`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `campus_id` | |
| `item_code` | VARCHAR(50) |
| `item_name` | VARCHAR(150) |
| `unit_of_measure` | VARCHAR(20) |
| `hsn_sac_code` | VARCHAR(20) NULL |
| `on_hand_qty` | DECIMAL(19,4) |
| `reorder_level` | DECIMAL(19,4) NULL |
| `row_version` | INT UNSIGNED NOT NULL DEFAULT 1 |
| + mutable audit | |

**Unique:** `(tenant_id, campus_id, item_code)`

---

### 21.2 `fin_stock_movements`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `stock_item_id` | FK |
| `movement_type` | VARCHAR(32) |
| `quantity_delta` | DECIMAL(19,4) |
| `reference_type` | VARCHAR(32) NULL |
| `reference_id` | BIGINT UNSIGNED NULL |
| `moved_at` | DATETIME(6) |
| `audit_record_id` | BIGINT UNSIGNED |

---

### 21.3 `fin_store_issues`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `campus_id` | |
| `student_id` | FK |
| `stock_item_id` | FK |
| `quantity` | DECIMAL(19,4) |
| `issue_state` | VARCHAR(32) |
| `store_sale_charge_request_id` | BIGINT UNSIGNED NULL |
| `concession_grant_id` | BIGINT UNSIGNED NULL |
| `issued_at` | DATETIME(6) |

---

### 21.4 `fin_store_returns`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `store_issue_id` | FK |
| `quantity` | DECIMAL(19,4) |
| `return_state` | VARCHAR(32) |
| `returned_at` | DATETIME(6) |

---

### 21.5 `fin_store_sale_charge_requests`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `student_id` | FK |
| `student_financial_account_id` | FK |
| `campus_id` | |
| `integration_reference` | VARCHAR(128) |
| `integration_domain` | VARCHAR(32) NOT NULL | `STORE` |
| `sale_type` | VARCHAR(32) |
| `amount` | DECIMAL(19,4) |
| `request_state` | VARCHAR(32) |
| `posted_demand_line_id` | BIGINT UNSIGNED NULL |
| `posted_collection_id` | BIGINT UNSIGNED NULL |
| + mutable audit | |

**Idempotency:** `fin_integration_idempotency_registry` on acceptance.

---

### 21.6 `fin_store_fulfillment_obligations`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `store_sale_charge_request_id` | FK |
| `stock_item_id` | FK |
| `backlog_qty` | DECIMAL(19,4) |
| `obligation_state` | VARCHAR(32) |
| `sla_due_at` | DATETIME(6) NULL |

**Index:** `(tenant_id, obligation_state, sla_due_at)`

---

### 21.7 `fin_inventory_return_credit_requests`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `store_return_id` | FK |
| `credit_amount` | DECIMAL(19,4) |
| `request_state` | VARCHAR(32) |
| `posted_adjustment_id` | BIGINT UNSIGNED NULL |

---

## 22. SA-13 — Payroll/HR Financial Tables

### 22.1 `fin_staff_ward_concession_directives`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `employee_user_id` | FK → users |
| `student_id` | FK → users |
| `student_financial_account_id` | FK NULL |
| `concession_template_json` | JSON |
| `effective_from` | DATE |
| `effective_to` | DATE NULL |
| `directive_state` | VARCHAR(32) |
| `concession_grant_id` | BIGINT UNSIGNED NULL |
| + mutable audit | |

**Index:** `(tenant_id, employee_user_id, directive_state)`

---

### 22.2 `fin_payroll_deduction_netting_directives`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `employee_user_id` | FK |
| `student_financial_account_id` | FK |
| `monthly_amount` | DECIMAL(19,4) |
| `effective_from` | DATE |
| `effective_to` | DATE NULL |
| `directive_state` | VARCHAR(32) |
| `last_netting_adjustment_id` | BIGINT UNSIGNED NULL |

---

### 22.3 `fin_nbfc_disbursement_notices`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `sponsor_reference` | VARCHAR(128) |
| `student_financial_account_id` | FK |
| `disbursed_amount` | DECIMAL(19,4) |
| `notice_state` | VARCHAR(32) |
| `posted_collection_id` | BIGINT UNSIGNED NULL |
| `received_at` | DATETIME(6) |

**Unique:** `(tenant_id, sponsor_reference)`

---

## 23. SA-14 — Vendor AP Tables

**Isolation:** No FK from `fin_vendor_*` to `fin_student_financial_accounts`.

### 23.1 `fin_vendors`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `vendor_code` | VARCHAR(50) |
| `vendor_name` | VARCHAR(200) |
| `gstin` | VARCHAR(15) NULL |
| `pan` | VARCHAR(10) NULL |
| `vendor_state` | VARCHAR(32) |
| + mutable audit | |

**Unique:** `(tenant_id, vendor_code)`

---

### 23.2 `fin_purchase_orders`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `campus_id` | |
| `vendor_id` | FK |
| `po_number` | VARCHAR(64) |
| `po_state` | VARCHAR(32) |
| `total_amount` | DECIMAL(19,4) |
| `ordered_at` | DATETIME(6) |
| + mutable audit | |

**Unique:** `(tenant_id, campus_id, po_number)`

---

### 23.3 `fin_purchase_order_lines`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `purchase_order_id` | FK |
| `line_no` | INT UNSIGNED |
| `description` | VARCHAR(255) |
| `quantity` | DECIMAL(19,4) |
| `unit_price` | DECIMAL(19,4) |
| `line_amount` | DECIMAL(19,4) |

**Unique:** `(tenant_id, purchase_order_id, line_no)`

---

### 23.4 `fin_goods_receipts`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `campus_id` | |
| `purchase_order_id` | FK |
| `grn_number` | VARCHAR(64) |
| `receipt_state` | VARCHAR(32) |
| `received_at` | DATETIME(6) |
| `stock_movement_id` | BIGINT UNSIGNED NULL |

**Unique:** `(tenant_id, campus_id, grn_number)`

---

### 23.5 `fin_vendor_invoices`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `campus_id` | |
| `financial_year_id` | |
| `vendor_id` | FK |
| `goods_receipt_id` | BIGINT UNSIGNED NULL |
| `invoice_number` | VARCHAR(64) |
| `invoice_date` | DATE |
| `total_amount` | DECIMAL(19,4) |
| `tds_amount` | DECIMAL(19,4) DEFAULT 0 |
| `invoice_state` | VARCHAR(32) |
| + mutable audit | |

**Unique:** `(tenant_id, vendor_id, invoice_number)`

---

### 23.6 `fin_vendor_invoice_lines`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `vendor_invoice_id` | FK |
| `line_no` | INT UNSIGNED |
| `description` | VARCHAR(255) |
| `amount` | DECIMAL(19,4) |
| `hsn_sac_code` | VARCHAR(20) NULL |
| `gst_amount` | DECIMAL(19,4) DEFAULT 0 |

---

### 23.7 `fin_vendor_payments`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `campus_id` | |
| `financial_year_id` | |
| `vendor_invoice_id` | FK |
| `payment_reference` | VARCHAR(128) |
| `payment_mode` | VARCHAR(32) |
| `paid_amount` | DECIMAL(19,4) |
| `paid_at` | DATETIME(6) |
| `audit_record_id` | BIGINT UNSIGNED |
| `payment_state` | VARCHAR(32) |

**Unique:** `(tenant_id, payment_reference)`

---

## 24. SA-15 — GL Export Tables

### 24.1 `fin_gl_account_roles`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `role_code` | VARCHAR(64) |
| `role_name` | VARCHAR(150) |
| `role_category` | VARCHAR(32) |
| + mutable audit | |

**Unique:** `(tenant_id, role_code)`

---

### 24.2 `fin_chart_of_accounts_mappings`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `fee_head_id` | FK composite |
| `gl_account_role_id` | FK composite |
| `external_account_code` | VARCHAR(64) NULL |
| `effective_from` | DATE NOT NULL |
| `effective_to` | DATE NULL |
| + mutable audit | |

**Unique (v1.1):** `(tenant_id, fee_head_id, effective_from)` — allows time-versioned GL mappings per fee head  
**Index:** `(tenant_id, fee_head_id, effective_to)`

---

### 24.3 `fin_accounting_policy_packs`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `pack_code` | VARCHAR(50) |
| `pack_version` | INT UNSIGNED |
| `recognition_policy_json` | JSON |
| `effective_from` | DATE |
| + mutable audit | |

---

### 24.4 `fin_development_fee_capitalization_policies`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `accounting_policy_pack_id` | FK |
| `capitalization_rule_json` | JSON |
| `effective_from` | DATE |

---

### 24.5 `fin_gl_export_batches`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `financial_year_id` | FK |
| `campus_id` | NULL |
| `batch_number` | VARCHAR(64) |
| `export_state` | VARCHAR(32) |
| `period_from` | DATE |
| `period_to` | DATE |
| `exported_at` | DATETIME(6) NULL |
| `exported_by` | BIGINT UNSIGNED NULL |
| `batch_family` | VARCHAR(32) NOT NULL | `GL_EXPORT` |
| `idempotency_key` | VARCHAR(128) |

**Unique:** `(tenant_id, batch_family, idempotency_key)`

---

### 24.6 `fin_journal_entry_lines`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `gl_export_batch_id` | FK |
| `financial_document_id` | FK NULL |
| `gl_account_role` | VARCHAR(64) |
| `external_account_code` | VARCHAR(64) NULL |
| `debit_amount` | DECIMAL(19,4) |
| `credit_amount` | DECIMAL(19,4) |
| `campus_id` | NULL |
| `financial_year_id` | |
| `posted_at` | DATETIME(6) |

**CHECK:** per batch SUM(debits) = SUM(credits) — enforced at application; optional DB trigger in deployment phase.

---

### 24.7 `fin_gl_export_reversal_syncs`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `original_export_batch_id` | FK |
| `reversal_export_batch_id` | FK |
| `document_reversal_link_id` | BIGINT UNSIGNED |
| `synced_at` | DATETIME(6) |

**Unique:** `(tenant_id, document_reversal_link_id)`

---

### 24.8 `fin_pass_through_remittance_registers`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `gl_export_batch_id` | FK |
| `fee_head_id` | FK |
| `total_collected` | DECIMAL(19,4) |
| `total_remitted` | DECIMAL(19,4) |
| `obligation_balance` | DECIMAL(19,4) |

---

## 25. SA-16 — Audit Tables

### 25.1 `fin_audit_records` (append-only; archive-partitioned in Phase 2)

| Column | Type |
|--------|------|
| `id` | BIGINT UNSIGNED | PK |
| `tenant_id` | BIGINT UNSIGNED | NOT NULL |
| `campus_id` | BIGINT UNSIGNED NULL |
| `academic_session_id` | BIGINT UNSIGNED NULL |
| `financial_year_id` | BIGINT UNSIGNED NULL |
| `entity_type` | VARCHAR(64) | NOT NULL |
| `entity_id` | BIGINT UNSIGNED | NOT NULL |
| `action` | VARCHAR(64) | NOT NULL |
| `actor_user_id` | BIGINT UNSIGNED NULL |
| `actor_role` | VARCHAR(32) NULL |
| `before_json` | JSON NULL |
| `after_json` | JSON NULL |
| `reason_code` | VARCHAR(32) NULL |
| `approval_chain_json` | JSON NULL |
| `ip_address` | VARCHAR(45) NULL |
| `device_fingerprint` | VARCHAR(128) NULL |
| `previous_audit_record_id` | BIGINT UNSIGNED NULL |
| `integrity_hash` | CHAR(64) | NOT NULL |
| `created_at` | DATETIME(6) | NOT NULL |

**Unique:** `uq_fin_audit_tenant (tenant_id, id)` — for composite FK from ledger  
**Indexes:**  
- `idx_fin_audit_entity (tenant_id, entity_type, entity_id, created_at)`  
- `idx_fin_audit_entity_lookup (tenant_id, entity_type, entity_id)` — entity replay without time scan  
- `idx_fin_audit_created (tenant_id, created_at)`  
- `idx_fin_audit_actor (tenant_id, actor_user_id, created_at)`  
- `idx_fin_audit_chain (tenant_id, previous_audit_record_id)`  

**Hash chain (v1.1):** `integrity_hash = SHA-256(tenant_id + entity_type + entity_id + action + canonical_json(before/after) + previous_audit_record_id)` — NOT NULL on all finance audit rows.

**No** `updated_at`, **no** `deleted_at`.

---

### 25.2 `fin_platform_audit_records`

Same structure; `tenant_id` required; separate table for platform break-glass — no FK to finance ledger.

---

### 25.3 `fin_whistleblower_reports`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `report_reference` | VARCHAR(64) |
| `report_state` | VARCHAR(32) |
| `entity_type` | VARCHAR(64) NULL |
| `entity_id` | BIGINT UNSIGNED NULL |
| `report_json` | JSON |
| `submitted_at` | DATETIME(6) |
| `resolved_at` | DATETIME(6) NULL |

**Unique:** `(tenant_id, report_reference)`

### 25.4 `fin_legal_holds`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | NOT NULL |
| `hold_scope_type` | VARCHAR(32) | `TENANT`, `CAMPUS`, `STUDENT`, `SESSION` |
| `hold_scope_id` | BIGINT UNSIGNED |
| `hold_reason` | VARCHAR(255) |
| `hold_state` | VARCHAR(32) | `ACTIVE`, `RELEASED` |
| `placed_by` | BIGINT UNSIGNED |
| `placed_at` | DATETIME(6) |
| `released_at` | DATETIME(6) NULL |
| `audit_record_id` | BIGINT UNSIGNED |

**Index:** `(tenant_id, hold_scope_type, hold_scope_id, hold_state)`

### 25.5 `fin_compliance_anomaly_flags`

Anomaly: `(tenant_id, anomaly_type, entity_type, entity_id, detected_at, resolution_state)`

**Index:** `(tenant_id, resolution_state, detected_at)`

### 25.6 `fin_archive_reference_pins`

Stable hot-side pointer after archival.

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `pin_type` | VARCHAR(32) |
| `hot_entity_type` | VARCHAR(64) |
| `hot_entity_id` | BIGINT UNSIGNED |
| `archive_entity_type` | VARCHAR(64) |
| `archive_entity_id` | BIGINT UNSIGNED |
| `archive_posted_at` | DATETIME(6) |
| `pinned_at` | DATETIME(6) |

**Unique:** `(tenant_id, hot_entity_type, hot_entity_id, pin_type)`

---

## 26. SA-17 — Certificate Tables

### 26.1 `fin_certificate_issuance_requests`

`(tenant_id, student_id, certificate_type, request_state, clearance_evaluation_id NULL, override_id NULL)`

---

### 26.2 `fin_certificate_attestations`

| Column | Type |
|--------|------|
| `id` | PK |
| `tenant_id` | |
| `issuance_request_id` | FK |
| `verification_code` | VARCHAR(64) |
| `attestation_state` | VARCHAR(32) | VALID, REVOKED |
| `issued_at` | DATETIME(6) |
| `revoked_at` | DATETIME(6) NULL |

**Unique (v1.1):** `(tenant_id, verification_code)`

---

### 26.3 `fin_certificate_financial_attestations`

| Column | Type |
|--------|------|
| `id` | PK |
| `certificate_attestation_id` | FK UNIQUE |
| `derived_amount` | DECIMAL(19,4) |
| `session_scope` | VARCHAR(32) |
| `attestation_json` | JSON |

---

### 26.4 `fin_certificate_attestation_document_links`

N:M bridge: `(certificate_financial_attestation_id, financial_document_id)` — traceability to ledger.

---

### 26.5 `fin_certificate_revocations`

`(certificate_attestation_id, revoked_by, reason, audit_record_id, revoked_at)`

---

## 27. Read Models & Summaries (Reporting Performance)

### 27.1 `fin_account_session_summaries`

Denormalized per `(tenant_id, student_financial_account_id)`:

- `total_demanded`, `total_collected`, `total_outstanding`, `total_advance`, `total_deposit`, `last_posted_at`  
- `row_version` INT UNSIGNED NOT NULL DEFAULT 1  
- Updated synchronously on post in same transaction as counter tables (authoritative for portal reads).

**Unique:** `(tenant_id, student_financial_account_id)`

---

### 27.2 `fin_outstanding_snapshots`

Point-in-time captures for clearance: `(tenant_id, student_id, academic_session_id, snapshot_at, snapshot_json)`

**Index:** `(tenant_id, student_id, academic_session_id, snapshot_at DESC)`

---

## 28. Foreign Key Catalog (Summary)

| Child Table | Parent Table | Relationship |
|-------------|--------------|--------------|
| All `fin_*` | `tenants` | N:1 mandatory composite `(tenant_id)` |
| Campus-scoped | `fin_campuses` | N:1 composite `(tenant_id, campus_id)` |
| Session-scoped | `academic_sessions` | N:1; tenant match validated §34 |
| FY-scoped | `fin_financial_years` | N:1 composite |
| All ledger children | respective parents | **Mandatory** composite `(tenant_id, parent_id)` |
| `fin_financial_document_payload_bindings` | payload tables | Typed composite FK (one non-null) |
| `fin_financial_documents` | `fin_financial_document_payload_bindings` | 1:1 via binding (unidirectional) |
| `fin_demand_lines` | `fin_student_financial_accounts` | N:1 composite |
| `fin_demand_line_balance_counters` | `fin_demand_lines` | 1:1 composite |
| `fin_collection_postings` | `fin_student_financial_accounts` | N:1 composite |
| `fin_allocation_lines` | `fin_collection_postings`, `fin_demand_lines` | N:1 composite |
| `fin_receipts` | `fin_collection_postings` | 1:1 composite |
| `fin_financial_documents` | `fin_audit_records`, `fin_posting_bundles` | N:1 composite |
| Charge request tables | `fin_demand_lines` / adjustments | N:0..1 composite post acceptance |
| `fin_certificate_*` | `fin_student_clearance_evaluations` | N:0..1 |
| `fin_vendor_*` | **No link** to student receivables | AP isolation |

**Removed in v1.1:** `fin_demand_lines → fin_financial_documents` reverse FK; `fin_collection_postings → fin_financial_documents` reverse FK; self-reversal FKs on `fin_financial_documents`.

**ON DELETE rules (logical):**

- Posted ledger child → **RESTRICT** (never cascade delete)  
- Configuration master → **RESTRICT** if referenced by posted rows; **SET NULL** only on soft-deleted optional refs  
- Audit → **RESTRICT**

---

## 29. Unique Constraint Catalog (Critical)

| Constraint | Business Rule |
|------------|---------------|
| `uq_fin_sfa_scope` | One account per student per session per campus |
| `uq_fin_docs_number` | Document number uniqueness (no `posted_at`) |
| `uq_fin_receipts_number` | Receipt series gap detection |
| `fin_integration_idempotency_registry.(tenant_id, integration_key)` | Unified integration idempotency |
| `fin_payment_reference_registry.(tenant_id, reference_key)` | Gateway/UTR/payout cross-table uniqueness |
| `fin_gateway_settlements` via registry | Idempotent settlement payout |
| `(tenant_id, batch_family, idempotency_key)` | Batch idempotency per family |
| `fin_fee_structures` version unique | Published structure identity |
| `(tenant_id, verification_code)` on attestations | Public verification per tenant |
| `(tenant_id, student_financial_account_id)` on recovery bucket | One bucket per account |
| `(tenant_id, student_financial_account_id, fee_head_id)` on deposits | One deposit row per head |
| `(tenant_id, fee_head_id, effective_from)` on COA mappings | Versioned GL mapping |

---

## 30. Check Constraints (Logical — Application + Optional DB)

| Table | Constraint |
|-------|------------|
| `fin_demand_lines` | `net_amount = gross_amount - concession_amount` |
| `fin_demand_lines` | `outstanding_amount = net_amount - allocated_amount` (maintained) |
| `fin_demand_lines` | `gross_amount >= 0`, `net_amount >= 0` |
| `fin_collection_postings` | `total_amount = allocated_amount + advance_amount` |
| `fin_allocation_lines` | XOR demand vs advance target |
| `fin_deposit_balances` | `balance = deposit - refunded - forfeited` |
| `fin_financial_documents` | `document_state IN ('DRAFT','PENDING_APPROVAL','POSTED','REVERSED','VOIDED')` |
| `fin_financial_document_payload_bindings` | Exactly one typed payload FK matches `payload_type` |
| `fin_posting_bundles` | All ledger rows in post share same `posting_bundle_id` |
| `fin_student_financial_accounts` | `operational_mode IN ('PRODUCTION','SIMULATION')` |
| `fin_fee_heads` | Valid `income_classification` enum |
| `fin_financial_years` | `end_date > start_date` |
| `fin_journal_entry_lines` | `(debit_amount = 0 OR credit_amount = 0)` not both non-zero |

MySQL 8 CHECK constraints supported — deploy with application as primary enforcer for complex rules.

---

## 31. Index Strategy (High Concurrency)

### 31.1 Mandatory Composite Indexes (Hot Paths)

| Table | Index Columns | Purpose |
|-------|---------------|---------|
| `fin_demand_lines` | `(tenant_id, student_financial_account_id, line_state, due_date)` | Portal dues, allocation |
| `fin_demand_lines` | `(tenant_id, campus_id, due_date, line_state)` | Defaulter batch jobs |
| `fin_collection_postings` | `(tenant_id, campus_id, posted_at)` | Daily register |
| `fin_allocation_lines` | `(tenant_id, demand_line_id)` | Outstanding recompute |
| `fin_student_financial_accounts` | `(tenant_id, academic_session_id, account_status)` | Session reports |
| `fin_financial_documents` | `(tenant_id, academic_session_id, document_family, posted_at)` | Audit pack |
| `fin_gate_override_authorizations` | `(tenant_id, override_state, expires_at)` | Expiry scheduler |
| `fin_suspense_items` | `(tenant_id, suspense_state, sla_due_at)` | SLA escalation |
| `fin_student_clearance_evaluations` | `(tenant_id, student_id, gate_type, evaluated_at DESC)` | Gate lookup |

### 31.2 Covering Indexes (Reporting)

Add INCLUDE-like covering via composite column order for:

- `(tenant_id, academic_session_id, fee_head_id, posted_at, net_amount, allocated_amount)` on `fin_demand_lines`  
- `(tenant_id, financial_year_id, campus_id, posted_at, total_amount)` on `fin_collection_postings`

### 31.3 Write Optimization

- Keep secondary indexes minimal on high-insert tables (`fin_allocation_lines`, `fin_audit_records`).  
- Batch insert allocation lines in same transaction as collection.  
- Use `fin_account_session_summaries` to avoid full table scans for portal balance.

### 31.4 Reverse-Lookup Indexes (v1.1)

| Table | Index Columns | Purpose |
|-------|---------------|---------|
| `fin_financial_documents` | `(tenant_id, audit_record_id)` | Audit pack drill-down |
| `fin_demand_lines` | `(tenant_id, audit_record_id)` | Entity audit trace |
| `fin_collection_postings` | `(tenant_id, audit_record_id)` | Collection audit trace |
| `fin_adjustment_postings` | `(tenant_id, audit_record_id)`, `(tenant_id, demand_line_id)` | Adjustment trace |
| `fin_financial_document_payload_bindings` | `(tenant_id, demand_line_id)`, `(tenant_id, collection_posting_id)`, `(tenant_id, adjustment_posting_id)` | Envelope resolution |
| `fin_payment_reference_registry` | `(tenant_id, reference_key)` | Payment recon |
| `fin_integration_idempotency_registry` | `(tenant_id, integration_key)` | Integration dedup |
| `fin_journal_entry_lines` | `(tenant_id, financial_document_id)` | GL export trace |

---

## 32. Default Values (Global)

| Column | Default |
|--------|---------|
| `currency_code` | `'INR'` |
| `operational_mode` | `'PRODUCTION'` |
| `row_version` | `1` |
| `document_state` (draft) | `'DRAFT'` |
| `line_state` (demand) | `'OPEN'` |
| `is_active` / flags | `0` or `1` per column definition |
| Monetary amounts | `0.0000` where NOT NULL counter |

---

## 33. Nullable Rules Summary

| Pattern | Nullable |
|---------|----------|
| `tenant_id` on tenant tables | NOT NULL |
| `campus_id` on posted financial rows | NOT NULL |
| `academic_session_id` on receivables | NOT NULL |
| `financial_year_id` on posted rows | NOT NULL |
| `posted_by`, `audit_record_id` on posted rows | NOT NULL |
| `deleted_at` on masters | NULL = active |
| `integration_reference` | NULL for manual entries |
| `reverses_document_id` | NULL unless reversal |
| `closed_at` on open accounts | NULL until closed |

---

## 34. Integration with Existing AcademyOS Tables

### 34.1 Reference Mapping

| Finance Column | References Existing Table | SQL Type |
|----------------|----------------------------|----------|
| `tenant_id` | `tenants.id` | `INT NOT NULL` |
| `student_id` | `users.id` WHERE role=student | `INT NOT NULL` (nullable where PDM allows) |
| `created_by`, `updated_by`, `posted_by`, `actor_user_id`, etc. | `users.id` | `INT` |
| `academic_session_id` | `academic_sessions.id` | `INT NOT NULL` (nullable only where PDM allows) |
| `class_id` (applicability) | `classes.id` | `INT NULL` |
| `employee_user_id` | `users.id` WHERE role=teacher/admin | `INT` |
| SaaS billing | `subscription_payments` | **No FK** to `fin_*` |

**Type rule (v1.1.1):** AcademyOS core primary keys **remain `INT`** and MUST NOT be promoted. All finance columns that foreign-key to AcademyOS tables use **`INT`** with matching signedness. Finance-internal identifiers (`fin_campuses.id`, `fin_demand_lines.id`, etc.) remain **`BIGINT UNSIGNED`**.

**Composite FK pattern with mixed types:**  
`FOREIGN KEY (tenant_id, student_financial_account_id) REFERENCES fin_student_financial_accounts (tenant_id, id)` — `tenant_id` is `INT` on both sides; `id` is `BIGINT UNSIGNED` on both sides.

**New finance-specific masters** (`fin_campuses`, `fin_financial_years`) extend organization model per LDM; they do not replace `tenants` or `academic_sessions`.

### 34.2 Finance Go-Live Validation (No Core PK Changes)

M0 migration performs **no** `ALTER` on AcademyOS core primary keys.

| Check | Requirement |
|-------|-------------|
| `users.tenant_id` | Should be NOT NULL for finance tenants (optional safe ALTER in M0) |
| `academic_sessions.tenant_id` | Should be NOT NULL (optional safe ALTER in M0) |
| `classes.tenant_id` | Should be NOT NULL (optional safe ALTER in M0) |
| Tenant match | `users.tenant_id = fin_student_financial_accounts.tenant_id` for all linked students |
| Session match | `academic_sessions.tenant_id = fin_*.tenant_id` for all session FKs |

**Validation query (pre-go-live):**

```sql
SELECT COUNT(*) FROM fin_student_financial_accounts sfa
JOIN users u ON u.id = sfa.student_id
WHERE u.tenant_id <> sfa.tenant_id;
-- Must return 0
```

### 34.3 AcademyOS Boundary Column Catalog

All columns below MUST be `INT` in DDL:

`tenant_id`, `student_id`, `academic_session_id`, `class_id`, `created_by`, `updated_by`, `posted_by`, `generated_by`, `opened_by`, `closed_by`, `maker_user_id`, `checker_user_id`, `changed_by`, `completed_by`, `approved_by`, `reprinted_by`, `dual_control_approved_by`, `run_by`, `authorized_by`, `decided_by`, `placed_by`, `resolved_by`, `exported_by`, `revoked_by`, `actor_user_id`, `employee_user_id`, `allocated_by`, `cashier_user_id`, `deposited_by`, `authorized_by_user_id`, `second_approver_user_id`, `published_by`.

---

## 35. Entity-Relationship Diagram (Logical Physical)

```
tenants ──┬── fin_campuses ──┬── fin_document_series ── fin_document_sequence_blocks
          │                  └── fin_merchant_identities
          ├── fin_financial_years ── fin_gst_return_periods
          ├── fin_policy_packs
          ├── fin_posting_bundles
          ├── fin_integration_idempotency_registry / fin_payment_reference_registry
          ├── fin_fee_heads ── fin_fee_structures ── fin_fee_structure_lines
          │
          ├── users (students)
          │      └── fin_student_financial_accounts
          │             ├── fin_demand_lines ── fin_demand_line_balance_counters
          │             │        └── fin_allocation_lines
          │             ├── fin_collection_postings ── fin_collection_balance_counters
          │             │        └── fin_receipts
          │             ├── fin_adjustment_postings
          │             └── fin_advance_balances / fin_deposit_balances
          │
          ├── fin_financial_documents ── fin_financial_document_payload_bindings
          ├── fin_audit_records
          ├── fin_legal_holds / fin_archive_reference_pins
          ├── fin_cashier_shifts / fin_suspense_items
          ├── fin_student_clearance_evaluations
          ├── fin_session_close_checkpoints
          ├── fin_inter_campus_transfers
          └── fin_gl_export_batches ── fin_journal_entry_lines

subscription_payments (isolated — no link to fin_*)
```

---

## 36. High-Volume Projections (10+ Year)

| Metric | Planning Assumption | Physical Mitigation |
|--------|--------------------|---------------------|
| Tenants | 10,000 | `tenant_id` leading indexes |
| Students/tenant | 5,000 | Account per session → 5K × sessions |
| Demand lines/student/session | ~40 | ~200M rows at scale → archive-first; hot tables indexed |
| Collections/student/session | ~25 | Archive + summary table |
| Audit rows | 3× financial rows | Archive partitioned by month in Phase 2 |
| Concurrent cashiers/campus | 20 | Sequence **block** allocation; lock ordering §1.3 |
| Gateway callbacks/sec | 50 peak | `fin_payment_reference_registry` idempotent insert |

---

## 37. Security & Leakage Controls (Physical)

| Control | Physical Enforcement |
|---------|---------------------|
| No unallocated collection | Allocation lines required in same `posting_bundle`; counter table sync |
| No delete on ledger | RESTRICT FKs; no `deleted_at` on ledger tables |
| Audit fail-closed | NOT NULL `audit_record_id` + NOT NULL `integrity_hash` on posted rows |
| Idempotent payments | `fin_payment_reference_registry.(tenant_id, reference_key)` |
| Idempotent integration | `fin_integration_idempotency_registry.(tenant_id, integration_key)` |
| Simulation isolation | `operational_mode` column + separate projection tables |
| SaaS isolation | No FK between `subscription_payments` and `fin_*` |
| Receipt verification | NOT NULL `verification_code` on `fin_receipts` |
| Atomic post | Single transaction per `fin_posting_bundles` row §1.1 |

---

## 38. Archive Table Mirror List

For each partition-eligible hot table, create `{table}_archive` with identical columns plus:

- `archived_at DATETIME(6) NOT NULL`  
- `archive_batch_id BIGINT UNSIGNED NOT NULL`  
- No foreign keys to hot tables (logical references only)

Tables: `fin_demand_lines`, `fin_collection_postings`, `fin_allocation_lines`, `fin_adjustment_postings`, `fin_financial_documents`, `fin_audit_records`, `fin_journal_entry_lines`.

---

## 39. Document Control

**Version:** 1.1.1  
**Date:** 2026-06-27  
**Status:** Production-Ready (Revised per PDM Review + AcademyOS INT integration)  
**Supersedes:** v1.0, v1.1  
**Derived From:** BRD v2 | Business Rules v1 | Domain Model v1 | LDM v1  
**Next Artifact:** DDL migration scripts (separate deliverable)

**Approval Signatures (Pending):** Chief Database Architect | Chief Domain Architect | Trust CFO | Engineering Lead

---

## 40. Phased Migration Order (v1.1)

| Phase | Objects | Dependencies |
|-------|---------|--------------|
| **M0** | Validation only (§34.2); optional `tenant_id NOT NULL` on core tables | None — **no PK type changes** |
| **M1** | `fin_campuses`, `fin_financial_years`, `fin_gst_return_periods`, `fin_policy_packs`, `fin_tenant_finance_setup`, `fin_session_academic_fy_map` | `tenants` (INT FK) |
| **M2** | Fee catalog SA-03, document series + sequence blocks, merchant identities | M1 |
| **M3** | `fin_posting_bundles`, `fin_audit_records`, idempotency registries, `fin_student_financial_accounts` | M0, M1 |
| **M4** | Ledger payload tables, balance counters, payload bindings, envelope, receipts | M3 |
| **M5** | Cash & bank, clearance, period close, legal holds | M4 |
| **M6** | Operational charge requests (transport, hostel, store), AP, GL export | M4 |
| **M7** | Certificates, archive pins, archive mirror tables | M5, M6 |
| **M8** | Read models (`fin_account_session_summaries`, snapshots) | M4 |

**Rule:** No Phase M4+ DDL until M0 validations pass. All circular FK groups deploy within same phase in one migration file per phase.

---

## 41. Sequelize / ORM Compatibility Notes

| Topic | Constraint |
|-------|------------|
| Composite FK `(tenant_id, id)` | Define in raw migrations; Sequelize `belongsTo` uses `scope: { tenant_id }` pattern manually |
| Immutable models | Ledger tables: `timestamps: false`, `paranoid: false`; no default `save()` on posted rows |
| BIGINT / DECIMAL | AcademyOS boundary columns are `INT`; finance PKs are `BIGINT UNSIGNED`; use `dialectOptions.decimalNumbers` or string parsing for money |
| Polymorphic payload | Use `fin_financial_document_payload_bindings` association; do not rely on `payload_type` alone |
| `row_version` | Optimistic lock on counter/summary models via `version: true` or manual WHERE `row_version` |
| Migration-only | **Do not** use `sequelize.sync()` for finance schema; phased migrations §40 |

---

*End of Physical Data Model Document — Version 1.1*
