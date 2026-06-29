# AcademyOS Financial ERP — Logical Data Model (LDM)

**Document ID:** LDM-FIN-ACADEMYOS-001  
**Version:** 1.0  
**Status:** Production-Ready  
**Derived From (Approved — Do Not Alter):**  
- BRD-FIN-ACADEMYOS-002  
- BRULES-FIN-ACADEMYOS-001  
- DM-FIN-ACADEMYOS-001  

**Audience:** Data Architecture, Engineering Leadership, Finance Domain Experts  
**Next Artifact (Out of Scope):** Physical Data Model (PDM), DDL, ORM mappings

---

## 0. Purpose and Conventions

### 0.1 Purpose

This Logical Data Model (LDM) defines **what business information exists**, **how logical entities relate**, **who owns authoritative truth**, and **where aggregate consistency boundaries lie**. It is the bridge between the approved Domain Model and any future physical implementation.

### 0.2 What This Document Defines

- Logical entities and their business attributes (described in business language, not data types)  
- Relationships and cardinalities  
- Aggregate boundaries and parent-child hierarchies  
- Ownership and authoritative context per entity  
- Lifecycle dependencies between entities  

### 0.3 What This Document Does Not Define

SQL, MySQL/PostgreSQL tables, Sequelize models, column data types, indexes, foreign key constraints, APIs, code, or UI.

### 0.4 Notation

| Symbol | Meaning |
|--------|---------|
| **1** | Exactly one |
| **0..1** | Zero or one |
| **0..N** | Zero or many |
| **1..N** | One or many |
| **\|\|--o{** | One-to-many (parent to child) |
| **\|\|--\|\|** | One-to-one |
| **}o--o{** | Many-to-many (resolved via associative entity) |
| **(AR)** | Aggregate root |
| **(E)** | Entity within aggregate |
| **(LE)** | Logical entity — may be read model or external reference |
| **(VO)** | Value-bearing attribute group embedded in parent entity |

Cardinality is expressed from **left entity : right entity** unless stated otherwise.

### 0.5 Tenancy and Dimension Rule

Every financially significant logical entity **must logically include** tenant scope. Most also include campus, academic session, and/or financial year as business dimensions. Cross-tenant associations are forbidden.

---

## 1. LDM Subject Areas

The LDM is partitioned into **subject areas** aligned with bounded contexts from the Domain Model.

| ID | Subject Area | Primary Ownership |
|----|--------------|-----------------|
| SA-01 | Platform & SaaS Billing | Platform |
| SA-02 | School Organization | Tenant |
| SA-03 | Fee Catalog & Pricing | Tenant |
| SA-04 | Student Receivables | Tenant (Financial System of Record) |
| SA-05 | Cash & Bank Operations | Tenant / Campus |
| SA-06 | Clearance & Service Gates | Tenant / Campus |
| SA-07 | Period Close & Compliance | Tenant / Campus |
| SA-08 | Inter-Campus Settlement | Tenant |
| SA-09 | Admissions & CRM Commitments | Tenant |
| SA-10 | Transport Operations | Tenant / Campus |
| SA-11 | Hostel Operations | Tenant / Campus |
| SA-12 | Inventory & Store | Tenant / Campus |
| SA-13 | Payroll & HR (Financial Contract) | Tenant |
| SA-14 | Procurement & Vendor AP | Tenant / Campus |
| SA-15 | External Accounting | Tenant |
| SA-16 | Audit & Compliance Evidence | Platform + Tenant |
| SA-17 | Certificates & Academic Outputs | Tenant |
| SA-18 | Academic Master (External to Finance) | Tenant (AcademyOS Core) |

**SA-18** references existing AcademyOS entities (Student, Class, etc.) that Finance reads but does not own.

---

## 2. Global Logical Entities (Cross-Subject)

These appear as **embedded dimension groups** on many entities, not as standalone mutable masters outside SA-02.

### 2.1 PostingDimensions (VO)

Logical attribute group: Tenant reference, Campus reference, Academic Session reference, Financial Year reference.

**Ownership:** Derived from parent entity context.  
**Used by:** All posted financial entities in SA-04, SA-05, SA-07, SA-15.

### 2.2 DocumentReference (VO)

Logical attribute group: document family, series, sequence, campus scope, uniqueness key within tenant.

**Ownership:** SA-04 Financial Document envelope.  
**Used by:** All financial document types.

### 2.3 IntegrationSourceReference (VO)

Logical attribute group: source module, external business key, originating actor, originating timestamp.

**Ownership:** Charge requests and integration-sourced demand lines.  
**Used by:** SA-10, SA-11, SA-12, SA-13, SA-09 → SA-04.

### 2.4 MoneyAmount (VO)

Logical attribute group: amount, currency code.

**Ownership:** Embedded on monetary entities; no standalone balance table outside aggregates.

### 2.5 OperationalMode (VO)

Values: Production, Simulation.

**Ownership:** Tenant finance configuration; Simulation projections isolated from Production balances.

---

## 3. Subject Area SA-01 — Platform & SaaS Billing

**Isolation rule:** No logical entity in SA-01 may associate to SA-04 Student Receivables monetary entities.

### 3.1 Entity Catalog

| Entity | Type | Description |
|--------|------|-------------|
| **PlatformTenantRegistry** | (LE) | Platform-side registry of tenant existence and SaaS status |
| **TenantSubscription** | (AR) | Active SaaS plan binding for a tenant |
| **SubscriptionPayment** | (E) | Immutable platform payment ledger entry |
| **PlatformBreakGlassAuthorization** | (E) | Time-bound dual-approved platform access grant |

### 3.2 Relationships

```
PlatformTenantRegistry ||--o{ TenantSubscription : has
TenantSubscription ||--o{ SubscriptionPayment : records
PlatformTenantRegistry ||--o{ PlatformBreakGlassAuthorization : may_grant
```

| Relationship | Cardinality | Ownership |
|--------------|-------------|-----------|
| PlatformTenantRegistry → TenantSubscription | 1 : 0..N | Platform |
| TenantSubscription → SubscriptionPayment | 1 : 0..N | Platform |
| PlatformTenantRegistry → PlatformBreakGlassAuthorization | 1 : 0..N | Platform |

### 3.3 Lifecycle Dependencies

- TenantSubscription becomes **Active** only after PlatformTenantRegistry entry exists.  
- SubscriptionPayment append-only; never updated or deleted.  
- PlatformBreakGlassAuthorization **expires** independently; does not alter SA-04 data.

---

## 4. Subject Area SA-02 — School Organization

### 4.1 Entity Catalog

| Entity | Type | Description |
|--------|------|-------------|
| **Tenant** | (AR) | School organization root; operating model; default policy |
| **Campus** | (AR) | Branch unit; statutory profile; franchise attribution |
| **AcademicSession** | (AR) | Teaching period; current flag; close state |
| **FinancialYear** | (AR) | Statutory accounting period |
| **GSTReturnPeriod** | (AR) | Tax filing period slice within financial year |
| **PolicyPack** | (AR) | Versioned regulatory/policy rule bundle |
| **CampusStatutoryProfile** | (VO) | Registrations, GSTIN, receipt branding — embedded in Campus |
| **MerchantIdentity** | (E) | Legal collector and payment gateway merchant binding per campus |
| **DocumentSeriesDefinition** | (E) | Receipt/credit note numbering series per campus and document family |
| **TenantFinanceSetupCheckpoint** | (E) | Minimum finance readiness marker before demands allowed |

### 4.2 Parent-Child Hierarchy

```
Tenant (AR)
├── Campus (AR)
│   ├── MerchantIdentity (E)
│   └── DocumentSeriesDefinition (E)
├── AcademicSession (AR)
├── FinancialYear (AR)
│   └── GSTReturnPeriod (AR)
├── PolicyPack (AR)
└── TenantFinanceSetupCheckpoint (E)
```

### 4.3 Relationships

```
Tenant ||--o{ Campus : operates
Tenant ||--o{ AcademicSession : defines
Tenant ||--o{ FinancialYear : defines
FinancialYear ||--o{ GSTReturnPeriod : contains
Tenant ||--o{ PolicyPack : applies
Campus ||--o{ MerchantIdentity : configures
Campus ||--o{ DocumentSeriesDefinition : owns
Tenant ||--|| TenantFinanceSetupCheckpoint : validates
```

| Relationship | Cardinality | Notes |
|--------------|-------------|-------|
| Tenant → Campus | 1 : 1..N | At least one campus required for finance go-live |
| Tenant → AcademicSession | 1 : 1..N | One may be marked current operational |
| FinancialYear → GSTReturnPeriod | 1 : 1..N | Monthly or quarterly per policy |
| Campus → MerchantIdentity | 1 : 0..N | Multiple MIDs possible per routing rules |
| AcademicSession → FinancialYear | N : M | Sessions may span or map across FY boundaries |

### 4.4 Ownership

| Entity | Authoritative Owner |
|--------|---------------------|
| Tenant, Campus, Session, FY, GST period, PolicyPack | Tenant Admin / Trust |
| MerchantIdentity, DocumentSeriesDefinition | Campus Finance |
| TenantFinanceSetupCheckpoint | Tenant Finance (validated at onboarding) |

### 4.5 Lifecycle Dependencies

- **TenantFinanceSetupCheckpoint** must reach **Complete** before SA-03 FeeStructure may publish and SA-04 demands may post.  
- **Campus** in **Closed** state blocks new SA-04 posting to that campus except audited reopen.  
- **AcademicSession** in **Closed** state blocks new session-scoped posting except period reopen path.  
- **PolicyPack** supersession applies **forward only** to new transactions.

---

## 5. Subject Area SA-03 — Fee Catalog & Pricing

### 5.1 Entity Catalog

| Entity | Type | Description |
|--------|------|-------------|
| **FeeHead** | (AR) | Charge type master with income classification and gate flags |
| **FeeHeadApplicabilityRule** | (E) | Class/stream/category/campus applicability |
| **FeeHeadGateParticipation** | (E) | TC, Fee Paid cert, report card hold participation |
| **FeeStructure** | (AR) | Versioned pricing for session/campus/cohort |
| **StructureLine** | (E) | Fee head line with amount and frequency |
| **InstallmentTemplate** | (E) | Due date generation rules for structure |
| **StructureApprovalRecord** | (E) | Fee fixation / board approval evidence |
| **ConcessionTemplateAttachment** | (E) | Sibling/staff ward/early pay templates on structure |
| **StructureVersion** | (VO) | Immutable published version identifier |

### 5.2 Aggregate Boundaries

**Aggregate A — FeeHead**

```
FeeHead (AR)
├── FeeHeadApplicabilityRule (E)
└── FeeHeadGateParticipation (E)
```

**Aggregate B — FeeStructure**

```
FeeStructure (AR)
├── StructureLine (E) → references FeeHead (logical association)
├── InstallmentTemplate (E)
├── StructureApprovalRecord (E)
└── ConcessionTemplateAttachment (E)
```

### 5.3 Relationships

```
Tenant ||--o{ FeeHead : catalogs
FeeHead ||--o{ FeeHeadApplicabilityRule : scopes
FeeHead ||--o{ FeeHeadGateParticipation : configures

Campus ||--o{ FeeStructure : prices_for
AcademicSession ||--o{ FeeStructure : prices_for
FeeStructure ||--o{ StructureLine : contains
FeeHead ||--o{ StructureLine : referenced_by
FeeStructure ||--o{ InstallmentTemplate : schedules
FeeStructure ||--o{ StructureApprovalRecord : approved_by
FeeStructure ||--o{ ConcessionTemplateAttachment : may_include
```

| Relationship | Cardinality |
|--------------|-------------|
| FeeStructure → Campus | N : 1 |
| FeeStructure → AcademicSession | N : 1 |
| StructureLine → FeeHead | N : 1 |
| FeeStructure (Published) → DemandBatch (SA-04) | 1 : 0..N | via generation runs |

### 5.4 Lifecycle Dependencies

- FeeStructure must be **Published** before SA-04 DemandBatch may reference its StructureVersion.  
- FeeHead **Inactive** blocks new StructureLines but preserves historical DemandLine references.  
- StructureApprovalRecord required before publish when PolicyPack mandates fee fixation.

---

## 6. Subject Area SA-04 — Student Receivables (Core)

**System of record** for student monetary truth.

### 6.1 Entity Catalog

| Entity | Type | Description |
|--------|------|-------------|
| **StudentFinancialAccount** | (AR) | Session-scoped receivable container for one student |
| **DemandLine** | (E) | Assessed obligation line |
| **DemandBatch** | (E) | Batch metadata for demand generation run |
| **CollectionPosting** | (E) | Posted inbound payment |
| **AllocationLine** | (E) | Maps collection to demand or advance |
| **AdvanceBalance** | (E) | Session credit from overpayment |
| **RecoveryBucket** | (E) | Prior-session outstanding sub-ledger |
| **AdjustmentPosting** | (E) | Typed adjustment (waiver, write-off, recovery, CN, DN) |
| **ConcessionGrant** | (E) | Approved reduction grant on account |
| **FineAssessment** | (E) | Penalty assessment record |
| **DepositBalance** | (E) | Refundable deposit liability on account |
| **PayerProfile** | (E) | Parent/sponsor/split custody payer |
| **CommitmentLock** | (E) | CRM/admissions locked promise on account |
| **DisputeCase** | (E) | Disputed demand portion and hold scope |
| **PaymentPlanSchedule** | (E) | Approved installment reschedule |
| **AccountStatusHistory** | (E) | Status transition audit on account |
| **FinancialDocument** | (AR) | Universal posted document envelope |
| **FinancialDocumentApproval** | (E) | Maker-checker approval chain on document |
| **DocumentReversalLink** | (E) | Links posted document to reversing document |
| **Receipt** | (AR) | Official collection acknowledgment |
| **ReceiptReprintLog** | (E) | Reprint audit entries |
| **RefundCase** | (AR) | Refund workflow container |
| **RefundCaseApproval** | (E) | Approval steps on refund |
| **ExitSettlementRecord** | (E) | Composed exit statement snapshot |
| **OpeningBalanceImportBatch** | (AR) | Legacy migration batch |
| **OpeningBalanceImportLine** | (E) | Per-student opening balance line |
| **PassThroughRemittanceObligation** | (E) | Agency/collected-on-behalf balance tracker |
| **SimulationProjectionRun** | (AR) | Dry-run demand/rollover projection (non-production) |

### 6.2 Aggregate Boundaries

**Aggregate R1 — StudentFinancialAccount** (primary consistency boundary)

```
StudentFinancialAccount (AR)
├── DemandLine (E)
├── DemandBatch (E) [optional grouping]
├── CollectionPosting (E)
│   └── AllocationLine (E)
├── AdvanceBalance (E)
├── RecoveryBucket (E)
├── AdjustmentPosting (E)
├── ConcessionGrant (E)
├── FineAssessment (E)
├── DepositBalance (E)
├── PayerProfile (E)
├── CommitmentLock (E)
├── DisputeCase (E)
├── PaymentPlanSchedule (E)
├── AccountStatusHistory (E)
├── PassThroughRemittanceObligation (E)
└── ExitSettlementRecord (E)
```

**Aggregate R2 — FinancialDocument**

```
FinancialDocument (AR)
├── FinancialDocumentApproval (E)
└── DocumentReversalLink (E)
```

**Aggregate R3 — Receipt**

```
Receipt (AR)
└── ReceiptReprintLog (E)
```

**Aggregate R4 — RefundCase**

```
RefundCase (AR)
└── RefundCaseApproval (E)
```

**Aggregate R5 — OpeningBalanceImportBatch**

```
OpeningBalanceImportBatch (AR)
└── OpeningBalanceImportLine (E)
```

**Aggregate R6 — SimulationProjectionRun** (isolated from Production balances)

```
SimulationProjectionRun (AR)
└── [projected lines — not Production DemandLines]
```

### 6.3 Parent-Child Hierarchy (Core Receivables)

```
Student (LE, SA-18)
└── StudentFinancialAccount (AR) [per AcademicSession + enrollment Campus]
    ├── DemandLine (E)
    ├── CollectionPosting (E)
    │   └── AllocationLine (E) → DemandLine
    ├── AdjustmentPosting (E)
    ├── ConcessionGrant (E)
    ├── FineAssessment (E)
    ├── DepositBalance (E)
    ├── AdvanceBalance (E)
    ├── RecoveryBucket (E)
    ├── PayerProfile (E)
    ├── CommitmentLock (E)
    ├── DisputeCase (E)
    └── PaymentPlanSchedule (E)

CollectionPosting (E) ||--|| Receipt (AR) [when receipt issued]
FinancialDocument (AR) ||--|| [typed payload: DemandLine | CollectionPosting | AdjustmentPosting | ...]
RefundCase (AR) → may reference CollectionPosting, AdvanceBalance, DepositBalance
```

### 6.4 Relationships (Cross-Entity)

```
Student ||--o{ StudentFinancialAccount : owns
AcademicSession ||--o{ StudentFinancialAccount : scopes
Campus ||--o{ StudentFinancialAccount : enrollment_campus

StudentFinancialAccount ||--o{ DemandLine : assesses
StudentFinancialAccount ||--o{ CollectionPosting : receives
CollectionPosting ||--o{ AllocationLine : allocates
DemandLine ||--o{ AllocationLine : satisfied_by
StudentFinancialAccount ||--|| AdvanceBalance : may_have
StudentFinancialAccount ||--o| RecoveryBucket : may_have
StudentFinancialAccount ||--o| DepositBalance : may_have
StudentFinancialAccount ||--o{ ConcessionGrant : grants
StudentFinancialAccount ||--o{ AdjustmentPosting : adjusts
StudentFinancialAccount ||--o{ FineAssessment : penalizes
StudentFinancialAccount ||--o{ PayerProfile : billed_parties
StudentFinancialAccount ||--o| CommitmentLock : promised_by
StudentFinancialAccount ||--o{ DisputeCase : disputes
StudentFinancialAccount ||--o{ PaymentPlanSchedule : reschedules

FeeHead ||--o{ DemandLine : classifies
FeeStructure ||--o{ DemandBatch : sources
DemandBatch ||--o{ DemandLine : groups

FinancialDocument ||--|| DemandLine : may_wrap
FinancialDocument ||--|| CollectionPosting : may_wrap
FinancialDocument ||--|| AdjustmentPosting : may_wrap
FinancialDocument ||--o{ FinancialDocumentApproval : requires
FinancialDocument ||--o| DocumentReversalLink : reversed_by

CollectionPosting ||--|| Receipt : evidences
Receipt ||--o{ ReceiptReprintLog : reprints

StudentFinancialAccount ||--o{ RefundCase : refunds_from
RefundCase ||--o{ RefundCaseApproval : approves

OpeningBalanceImportBatch ||--o{ OpeningBalanceImportLine : contains
OpeningBalanceImportLine ||--|| StudentFinancialAccount : opens
```

### 6.5 Cardinality Summary (SA-04)

| From | To | Cardinality | Ownership |
|------|-----|-------------|-----------|
| Student | StudentFinancialAccount | 1 : 0..N | One per session (typically) |
| StudentFinancialAccount | DemandLine | 1 : 0..N | Account owns lines |
| StudentFinancialAccount | CollectionPosting | 1 : 0..N | Account owns collections |
| CollectionPosting | AllocationLine | 1 : 1..N | Full allocation required on post |
| AllocationLine | DemandLine | N : 1 | Many allocations may pay one demand over time |
| CollectionPosting | Receipt | 1 : 0..1 | Receipt mandatory for production collection |
| FinancialDocument | underlying payload | 1 : 1 | Envelope pattern |
| DemandLine | FeeHead | N : 1 | Reference to catalog |
| StudentFinancialAccount | RecoveryBucket | 1 : 0..1 | Detained/alumni carry-forward |

### 6.6 Ownership

| Entity | Authoritative Context |
|--------|----------------------|
| All SA-04 aggregates | Tenant Financial ERP (Receivables) |
| Student reference | SA-18 Academic Master (read association) |
| FeeHead reference | SA-03 (read association at demand time; snapshot on line) |
| StructureVersion reference | SA-03 (stored on DemandBatch/DemandLine for audit) |

### 6.7 Lifecycle Dependencies (SA-04)

| Dependent Entity | Depends On | Rule |
|------------------|------------|------|
| DemandLine | Published FeeStructure OR approved ad-hoc OR OpeningBalanceImportLine OR ChargeRequest acceptance | Cannot post without source |
| CollectionPosting | Open DemandLine or Advance bucket; Period not locked | Unallocated post forbidden |
| AllocationLine | CollectionPosting in same atomic post | Strong consistency |
| Receipt | CollectionPosting Posted | Production receipt requires collection |
| AdjustmentPosting | DemandLine exists (for CN/DN/waiver) | Credit note cancels demand, not delete |
| RefundCase | Eligible credit/deposit minus outstanding | Approval before pay |
| ExitSettlementRecord | All module clearances checked | Before alumni transition |
| StudentFinancialAccount (Alumni) | ExitSettlementRecord Complete | Limits charge types |
| SimulationProjectionRun | Published FeeStructure | Must not write Production DemandLines |
| FinancialDocument (Posted) | AuditRecord appended (SA-16) | Fail-closed |
| DemandLine (RTE) | RTEValidation passed | Block at generation |
| CommitmentLock | AdmissionFinancialCommitment (SA-09) | Variance requires approval |

---

## 7. Subject Area SA-05 — Cash & Bank Operations

### 7.1 Entity Catalog

| Entity | Type | Description |
|--------|------|-------------|
| **CashierShift** | (AR) | Counter session with float and variance |
| **ShiftCollectionSummary** | (E) | Mode-wise totals within shift |
| **CashierAttribution** | (E) | Per-line cashier identity on shift |
| **BankDepositBatch** | (AR) | Deposit grouping for bank credit |
| **BankDepositLine** | (E) | Collection or mode bundle in deposit |
| **GatewaySettlement** | (AR) | Gateway payout reconciliation record |
| **GatewaySettlementMatch** | (E) | Match to collection gateway reference |
| **SuspenseItem** | (AR) | Unallocated or unidentified credit |
| **ChequeClearanceRecord** | (E) | Cheque lifecycle: pending, cleared, bounced |
| **CashInTransitRecord** | (E) | Undeposited cash between shift close and bank |

### 7.2 Aggregate Boundaries

```
CashierShift (AR)
├── ShiftCollectionSummary (E)
└── CashierAttribution (E)

BankDepositBatch (AR)
└── BankDepositLine (E)

GatewaySettlement (AR)
└── GatewaySettlementMatch (E)

SuspenseItem (AR)
└── [resolution links to CollectionPosting or RefundCase]
```

### 7.3 Relationships

```
Campus ||--o{ CashierShift : operates
CashierShift ||--o{ ShiftCollectionSummary : summarizes
CashierShift ||--o{ CashierAttribution : attributes
CollectionPosting ||--o| CashierAttribution : recorded_on

Campus ||--o{ BankDepositBatch : deposits
BankDepositBatch ||--o{ BankDepositLine : contains
BankDepositLine ||--o| CollectionPosting : sources

MerchantIdentity ||--o{ GatewaySettlement : settles
GatewaySettlement ||--o{ GatewaySettlementMatch : matches
GatewaySettlementMatch ||--o| CollectionPosting : reconciles

Campus ||--o{ SuspenseItem : holds
SuspenseItem ||--o| CollectionPosting : resolves_to
SuspenseItem ||--o| RefundCase : resolves_via

CollectionPosting ||--o| ChequeClearanceRecord : tracks
CashierShift ||--o{ CashInTransitRecord : undeposited
```

### 7.4 Lifecycle Dependencies

- CollectionPosting with cheque mode creates **ChequeClearanceRecord** in Pending until cleared or bounced.  
- Bounce triggers SA-04 AdjustmentPosting reversal chain and reinstatement of DemandLine balance.  
- **SuspenseItem** must resolve or **CarriedForwardAtClose** before SessionCloseCheckpoint completes.  
- **GatewaySettlement** idempotent on gateway payout reference.

---

## 8. Subject Area SA-06 — Clearance & Service Gates

### 8.1 Entity Catalog

| Entity | Type | Description |
|--------|------|-------------|
| **ClearanceProfile** | (AR) | Gate definitions and thresholds per tenant/campus |
| **GateDefinition** | (E) | Single gate type and mandatory head set |
| **StudentClearanceEvaluation** | (AR) | Evaluation result for student + gate + session |
| **GateOverrideAuthorization** | (E) | Temporary clearance with expiry |
| **DefaulterEscalationRecord** | (E) | Escalation stage history |
| **ClearanceSnapshotReference** | (VO) | Pointer to receivables snapshot used for evaluation |

### 8.2 Aggregate Boundaries

```
ClearanceProfile (AR)
└── GateDefinition (E)

StudentClearanceEvaluation (AR)
├── GateOverrideAuthorization (E)
├── DefaulterEscalationRecord (E)
└── ClearanceSnapshotReference (VO)
```

### 8.3 Relationships

```
Tenant ||--o{ ClearanceProfile : configures
Campus ||--o{ ClearanceProfile : may_override
ClearanceProfile ||--o{ GateDefinition : defines

Student ||--o{ StudentClearanceEvaluation : evaluated_for
AcademicSession ||--o{ StudentClearanceEvaluation : scopes
GateDefinition ||--o{ StudentClearanceEvaluation : evaluates
StudentClearanceEvaluation ||--o{ GateOverrideAuthorization : may_override
StudentFinancialAccount ||--o{ ClearanceSnapshotReference : read_from [logical read, not ownership]
```

### 8.4 Cardinality & Ownership

| From | To | Cardinality | Ownership |
|------|-----|-------------|-----------|
| Student | StudentClearanceEvaluation | 1 : 0..N | One per gate type per evaluation cycle |
| StudentClearanceEvaluation | GateOverrideAuthorization | 1 : 0..N | Overrides are children; only one Active per gate typical |
| Clearance data | DemandLine | read-only association | SA-04 owns balances; SA-06 never writes |

### 8.5 Lifecycle Dependencies

- **StudentClearanceEvaluation** recomputed on SA-04 balance events (eventual consistency).  
- **GateOverrideAuthorization** expiry triggers re-evaluation; gate reinstated automatically.  
- **CertificateIssuanceRequest** (SA-17) reads **StudentClearanceEvaluation**; does not store balance truth.

---

## 9. Subject Area SA-07 — Period Close & Compliance

### 9.1 Entity Catalog

| Entity | Type | Description |
|--------|------|-------------|
| **SessionCloseCheckpoint** | (AR) | Campus + session close state and checklist |
| **CloseChecklistItem** | (E) | Individual readiness criterion result |
| **FinancialYearCloseCheckpoint** | (AR) | FY close for tenant |
| **GSTPeriodCloseCheckpoint** | (AR) | GST period close |
| **PeriodReopenAuthorization** | (AR) | Audited reopen with restatement flag |
| **PeriodLockToken** | (VO) | Embedded lock marker on closed periods |
| **StatutoryRegisterSnapshot** | (AR) | Point-in-time compiled register |
| **RegisterLine** | (E) | Line within statutory snapshot |
| **TrialBalanceSnapshot** | (E) | Session/campus trial equation capture at close |

### 9.2 Relationships

```
Campus ||--o{ SessionCloseCheckpoint : closes
AcademicSession ||--|| SessionCloseCheckpoint : scoped_by
SessionCloseCheckpoint ||--o{ CloseChecklistItem : validates
SessionCloseCheckpoint ||--|| TrialBalanceSnapshot : captures

Tenant ||--o{ FinancialYearCloseCheckpoint : closes
FinancialYear ||--|| FinancialYearCloseCheckpoint : scoped_by

GSTReturnPeriod ||--|| GSTPeriodCloseCheckpoint : scoped_by

SessionCloseCheckpoint ||--o{ PeriodReopenAuthorization : may_reopen
FinancialYearCloseCheckpoint ||--o{ PeriodReopenAuthorization : may_reopen

SessionCloseCheckpoint ||--o{ StatutoryRegisterSnapshot : produces
StatutoryRegisterSnapshot ||--o{ RegisterLine : contains
```

### 9.3 Lifecycle Dependencies (Close Cascade)

```
1. CloseChecklistItem (all pass) → SessionCloseCheckpoint Complete
2. All campus SessionCloseCheckpoint for FY scope → FinancialYearCloseCheckpoint eligible
3. GST taxable reconciliations → GSTPeriodCloseCheckpoint eligible
4. Period locks applied → SA-04 backdated posting blocked
5. GLExportBatch (SA-15) may run on locked period
6. PeriodReopenAuthorization reverses lock order (FY → Session) with audit
```

---

## 10. Subject Area SA-08 — Inter-Campus Settlement

### 10.1 Entity Catalog

| Entity | Type | Description |
|--------|------|-------------|
| **InterCampusTransfer** | (AR) | Transfer workflow root |
| **TransferSettlementSnapshot** | (E) | Source account balance at initiation |
| **InTransitBalance** | (E) | Amount pending destination acceptance |
| **TransferAcceptanceDecision** | (E) | Accept/reject/partial with reason |
| **DueToDueFromEntry** | (E) | Consolidation entry for trust reporting |

### 10.2 Relationships

```
StudentFinancialAccount ||--o{ InterCampusTransfer : source_account
Campus ||--o{ InterCampusTransfer : source_campus
Campus ||--o{ InterCampusTransfer : destination_campus
InterCampusTransfer ||--|| TransferSettlementSnapshot : freezes
InterCampusTransfer ||--|| InTransitBalance : tracks
InterCampusTransfer ||--o{ TransferAcceptanceDecision : decides
InterCampusTransfer ||--o{ DueToDueFromEntry : consolidates
StudentFinancialAccount ||--o{ InterCampusTransfer : destination_account [on accept]
```

### 10.3 Lifecycle

Initiated → InTransit → (Accepted | PartiallyAccepted | Rejected | TimedOut) → Completed

**Dependency:** Source StudentFinancialAccount frozen for new demands during InTransit. Timeout escalates to trust finance; InTransitBalance must not be zero on both campuses simultaneously at close without carry audit.

---

## 11. Subject Area SA-09 — Admissions & CRM Commitments

### 11.1 Entity Catalog

| Entity | Type | Description |
|--------|------|-------------|
| **EnquiryFinancialProfile** | (AR) | Registration-stage financial profile |
| **AdmissionFinancialCommitment** | (AR) | Locked commercial promise |
| **CommitmentLine** | (E) | Concession, bundle, sponsor amount line |
| **EnrollmentConfirmationEvent** | (LE) | Confirmation trigger (associates to Admissions module) |
| **CommitmentVarianceCase** | (E) | Detected mismatch vs actual demands |

### 11.2 Relationships

```
Student ||--o| EnquiryFinancialProfile : enquiry_stage
Student ||--o{ AdmissionFinancialCommitment : promised
AdmissionFinancialCommitment ||--o{ CommitmentLine : contains
AdmissionFinancialCommitment ||--|| CommitmentLock : enforced_on [SA-04]
EnrollmentConfirmationEvent ||--|| StudentFinancialAccount : opens
CommitmentVarianceCase ||--|| AdmissionFinancialCommitment : audits
```

### 11.3 Lifecycle Dependencies

- **AdmissionFinancialCommitment** recorded before **CommitmentLock** on SA-04 account.  
- **EnrollmentConfirmationEvent** triggers StudentFinancialAccount open and demand generation.  
- **CommitmentVarianceCase** blocks silent mismatch between CRM promise and posted demands.

---

## 12. Subject Area SA-10 — Transport Operations

### 12.1 Entity Catalog

| Entity | Type | Description |
|--------|------|-------------|
| **TransportRoute** | (AR) | Route master |
| **TransportZone** | (E) | Zone pricing reference |
| **StudentTransportAssignment** | (AR) | Student route binding |
| **TransportPass** | (E) | Operational pass entitlement |
| **TransportChargeRequest** | (AR) | Financial charge intent to SA-04 |
| **OperatorPayableReference** | (VO) | Pass-through operator link |

### 12.2 Relationships

```
Campus ||--o{ TransportRoute : defines
TransportRoute ||--o{ TransportZone : maps
Student ||--o{ StudentTransportAssignment : assigned
StudentTransportAssignment ||--o{ TransportChargeRequest : triggers
TransportChargeRequest ||--o| DemandLine : posts_as [on acceptance]
TransportChargeRequest ||--o| AdjustmentPosting : credits_as
TransportRoute ||--o{ OperatorPayableReference : pass_through
StudentTransportAssignment ||--o| TransportPass : entitles
StudentClearanceEvaluation ||--o| TransportPass : gate_for
```

### 12.3 Lifecycle Dependencies

- **StudentTransportAssignment** change auto-creates new **TransportChargeRequest**.  
- **TransportChargeRequest** Accepted → SA-04 DemandLine or CreditNote; Rejected → no balance change.  
- **TransportPass** issuance consumes SA-06 clearance when configured.

---

## 13. Subject Area SA-11 — Hostel Operations

### 13.1 Entity Catalog

| Entity | Type | Description |
|--------|------|-------------|
| **HostelAllocation** | (AR) | Student boarding assignment |
| **MessPlan** | (E) | Mess subscription on allocation |
| **HostelChargeRequest** | (AR) | Financial charge/credit intent |
| **HostelClearanceChecklist** | (E) | Exit clearance items |
| **HostelDamageIncident** | (E) | Damage linked to debit note |

### 13.2 Relationships

```
Student ||--o{ HostelAllocation : boards
HostelAllocation ||--|| MessPlan : includes
HostelAllocation ||--o{ HostelChargeRequest : triggers
HostelChargeRequest ||--o| DemandLine : posts_as
HostelChargeRequest ||--o| AdjustmentPosting : credits_as
HostelDamageIncident ||--o| AdjustmentPosting : debit_note
HostelClearanceChecklist ||--|| ExitSettlementRecord : part_of
```

### 13.3 Lifecycle Dependencies

- Mess opt-out credit requires warden approval on **HostelChargeRequest** before SA-04 credit posts.  
- **HostelDamageIncident** must not duplicate SA-12 inventory write-off for same incident.

---

## 14. Subject Area SA-12 — Inventory & Store

### 14.1 Entity Catalog

| Entity | Type | Description |
|--------|------|-------------|
| **StockItem** | (AR) | Item master |
| **StockMovement** | (E) | Quantity change |
| **StoreIssue** | (AR) | Issue to student |
| **StoreReturn** | (AR) | Return from student |
| **StoreSaleChargeRequest** | (AR) | Receivable/cash sale intent |
| **StoreFulfillmentObligation** | (AR) | Paid-not-issued backlog |
| **InventoryReturnCreditRequest** | (AR) | Credit note trigger |

### 14.2 Relationships

```
StockItem ||--o{ StockMovement : tracks
Student ||--o{ StoreIssue : receives
StoreIssue ||--o| StoreSaleChargeRequest : fulfills
StoreSaleChargeRequest ||--o| DemandLine : assesses
StoreSaleChargeRequest ||--o| CollectionPosting : immediate_cash
StoreSaleChargeRequest ||--o| StoreFulfillmentObligation : backlog_if_stockout
StoreReturn ||--o| InventoryReturnCreditRequest : triggers
InventoryReturnCreditRequest ||--o| AdjustmentPosting : credit_note
ConcessionGrant ||--o| StoreIssue : free_issue_requires
```

### 14.3 Lifecycle Dependencies

- Revenue recognition in SA-04 follows tenant accrual policy on **StoreIssue** or immediate collection.  
- **StoreFulfillmentObligation** open blocks silent revenue closure at period close when accrual mode enabled.

---

## 15. Subject Area SA-13 — Payroll & HR (Financial Contract)

### 15.1 Entity Catalog

| Entity | Type | Description |
|--------|------|-------------|
| **Employee** | (LE) | HR master — owned by HR context |
| **EmploymentPeriod** | (LE) | Active employment span |
| **StaffWardRelationship** | (LE) | Employee-to-student ward link |
| **StaffWardConcessionDirective** | (AR) | Finance-facing concession eligibility |
| **PayrollDeductionNettingDirective** | (AR) | Salary deduction netting instruction |
| **NBFCDisbursementNotice** | (AR) | External financier payment notice |

### 15.2 Relationships

```
Employee ||--o{ EmploymentPeriod : employs
Employee ||--o{ StaffWardRelationship : ward_of
StaffWardRelationship ||--|| StaffWardConcessionDirective : directs
StaffWardConcessionDirective ||--o| ConcessionGrant : creates
PayrollDeductionNettingDirective ||--o| AdjustmentPosting : nets
NBFCDisbursementNotice ||--o| CollectionPosting : sponsor_payment
StudentFinancialAccount ||--o{ PayrollDeductionNettingDirective : applies_to
```

### 15.3 Lifecycle Dependencies

- **StaffWardConcessionDirective** revokes on **EmploymentPeriod** end effective date.  
- **PayrollDeductionNettingDirective** posts netting **AdjustmentPosting**, not gross **CollectionPosting**.

---

## 16. Subject Area SA-14 — Procurement & Vendor AP

**Separate ledger from SA-04.** No direct balance link except explicit sponsor workflows.

### 16.1 Entity Catalog

| Entity | Type | Description |
|--------|------|-------------|
| **Vendor** | (AR) | Supplier master |
| **PurchaseOrder** | (AR) | PO header |
| **PurchaseOrderLine** | (E) | PO line |
| **GoodsReceipt** | (AR) | GRN against PO |
| **VendorInvoice** | (AR) | AP invoice |
| **VendorInvoiceLine** | (E) | Invoice line |
| **VendorPayment** | (AR) | Payment to vendor |

### 16.2 Relationships

```
Vendor ||--o{ PurchaseOrder : receives
PurchaseOrder ||--o{ PurchaseOrderLine : contains
PurchaseOrder ||--o{ GoodsReceipt : fulfilled_by
GoodsReceipt ||--o{ VendorInvoice : invoiced_by
VendorInvoice ||--o{ VendorInvoiceLine : contains
VendorInvoice ||--o{ VendorPayment : paid_by
GoodsReceipt ||--o| StockMovement : feeds [SA-12]
Vendor ||--o{ OperatorPayableReference : transport_operator [SA-10]
```

### 16.3 Ownership & Isolation

| Rule | Description |
|------|-------------|
| AP isolation | VendorInvoice MUST NOT allocate to StudentFinancialAccount |
| Shared dimensions | Campus, FinancialYear on AP entities for consolidation |
| Revenue timing | GoodsReceipt does not create SA-04 revenue until store sale/issue |

---

## 17. Subject Area SA-15 — External Accounting

### 17.1 Entity Catalog

| Entity | Type | Description |
|--------|------|-------------|
| **ChartOfAccountsMapping** | (AR) | Fee head to GL role mapping |
| **GLAccountRole** | (E) | Logical account role (not external system code) |
| **AccountingPolicyPack** | (AR) | Recognition rules |
| **DevelopmentFeeCapitalizationPolicy** | (E) | Master ownership rule for development fee |
| **GLExportBatch** | (AR) | Period export container |
| **JournalEntryLine** | (E) | Debit/credit line in export batch |
| **GLExportReversalSync** | (E) | Links domain reversal to export reversal |
| **PassThroughRemittanceRegister** | (E) | Agency obligation export slice |

### 17.2 Relationships

```
Tenant ||--o{ ChartOfAccountsMapping : maps
FeeHead ||--|| ChartOfAccountsMapping : mapped_from
ChartOfAccountsMapping ||--|| GLAccountRole : targets

Tenant ||--o{ AccountingPolicyPack : applies
FinancialYear ||--o{ GLExportBatch : exports
Campus ||--o{ GLExportBatch : may_scope
GLExportBatch ||--o{ JournalEntryLine : contains
FinancialDocument ||--o{ JournalEntryLine : sourced_from
GLExportBatch ||--o{ GLExportReversalSync : reverses
PassThroughRemittanceObligation ||--o{ PassThroughRemittanceRegister : summarizes
SessionCloseCheckpoint ||--o| GLExportBatch : locked_after
```

### 17.3 Lifecycle Dependencies

- **GLExportBatch** runs only on **PeriodLockToken** active period (or reopen exception).  
- **JournalEntryLine** must balance within batch (debits = credits logically).  
- **GLExportReversalSync** required when SA-04 **DocumentReversalLink** posted in later period.

---

## 18. Subject Area SA-16 — Audit & Compliance Evidence

### 18.1 Entity Catalog

| Entity | Type | Description |
|--------|------|-------------|
| **AuditRecord** | (AR) | Tenant financial audit entry |
| **PlatformAuditRecord** | (AR) | Platform break-glass audit entry |
| **AuditActor** | (VO) | User, role, campus on audit |
| **BeforeAfterSnapshot** | (VO) | State capture on audit |
| **ApprovalChainReference** | (VO) | Maker-checker chain ids |
| **WhistleblowerReport** | (AR) | Protected reporter case |
| **ComplianceAnomalyFlag** | (AR) | System-detected anomaly |
| **IntegritySeal** | (VO) | Tamper-evidence marker on audit |

### 18.2 Relationships

```
Tenant ||--o{ AuditRecord : auditable_events
FinancialDocument ||--|| AuditRecord : must_precede_post
PlatformBreakGlassAuthorization ||--|| PlatformAuditRecord : logs
StudentFinancialAccount ||--o{ ComplianceAnomalyFlag : flags
AdmissionFinancialCommitment ||--o{ ComplianceAnomalyFlag : zero_net_admission
WhistleblowerReport ||--o| ComplianceAnomalyFlag : may_raise
```

### 18.3 Lifecycle Dependencies

- **AuditRecord** creation is **synchronous prerequisite** to any SA-04 Posted state transition.  
- **AuditRecord** append-only; no update or delete.  
- **PlatformAuditRecord** separate stream; never mixed with tenant audit queries for school users.

---

## 19. Subject Area SA-17 — Certificates & Academic Outputs

### 19.1 Entity Catalog

| Entity | Type | Description |
|--------|------|-------------|
| **CertificateIssuanceRequest** | (AR) | Request to issue certificate |
| **CertificateAttestation** | (AR) | Issued certificate with verification code |
| **CertificateFinancialAttestation** | (E) | Derived amounts and transaction references |
| **CertificateRevocation** | (AR) | Revocation record |
| **ReportCardReleaseHold** | (LE) | Consumes clearance evaluation |

### 19.2 Relationships

```
Student ||--o{ CertificateIssuanceRequest : requests
CertificateIssuanceRequest ||--|| CertificateAttestation : issues
CertificateAttestation ||--|| CertificateFinancialAttestation : asserts
CertificateFinancialAttestation ||--o{ FinancialDocument : derived_from
StudentClearanceEvaluation ||--o| CertificateIssuanceRequest : gate_for
CertificateAttestation ||--o| CertificateRevocation : revoked_by
StudentClearanceEvaluation ||--o| ReportCardReleaseHold : gate_for
GateOverrideAuthorization ||--o| CertificateIssuanceRequest : temporary_allow
```

### 19.3 Lifecycle Dependencies

- **CertificateFinancialAttestation** amounts MUST reference SA-04 posted transactions; manual amount forbidden in Production.  
- **CertificateRevocation** mandatory when underlying SA-04 reversal invalidates attestation.  
- **GateOverrideAuthorization** expiry invalidates verification if certificate depended on override.

---

## 20. Subject Area SA-18 — Academic Master (External Reference)

Finance **reads** these logical entities; does not own lifecycle.

| Entity | Type | Used By |
|--------|------|---------|
| **Student** | (LE) | All SA-04, SA-06, SA-09, SA-17 |
| **StudentEnrollment** | (LE) | Campus, class, stream, category per session |
| **Class** | (LE) | Fee applicability, demand batches |
| **PromotionEvent** | (LE) | Session rollover trigger |

```
Student ||--o{ StudentEnrollment : enrolled
StudentEnrollment ||--|| AcademicSession : during
StudentEnrollment ||--|| Campus : at
PromotionEvent ||--o{ StudentFinancialAccount : rolls
```

**Dependency:** Student deactivation in academic module does not delete SA-04 history. Hard delete forbidden when SA-04 posted activity exists.

---

## 21. Enterprise Relationship Overview

### 21.1 Core Hub Pattern

**StudentFinancialAccount** is the enterprise hub for student monetary truth. Upstream subject areas publish **charge requests** and **directives** inward; downstream subject areas consume **events** and **snapshots** outward.

```
                    ┌─────────────────┐
                    │  SA-03 Fee      │
                    │  Catalog        │
                    └────────┬────────┘
                             │ FeeHead, StructureVersion
                             ▼
┌──────────────┐    ┌─────────────────┐    ┌──────────────┐
│ SA-09 CRM    │───▶│ SA-04 Student   │───▶│ SA-06        │
│ SA-10 Transport   │ Receivables     │    │ Clearance    │
│ SA-11 Hostel │───▶│ (Hub)           │───▶│ SA-17 Certs  │
│ SA-12 Store  │    └────────┬────────┘    └──────────────┘
│ SA-13 Payroll│             │
└──────────────┘             ├──▶ SA-05 Cash & Bank
                             ├──▶ SA-07 Period Close
                             ├──▶ SA-08 Inter-Campus
                             └──▶ SA-15 GL Export

SA-14 Vendor AP ──separate──▶ SA-15 GL Export
SA-01 SaaS Billing ──isolated── (no link to SA-04)
SA-16 Audit ──wraps──▶ all posting paths
```

### 21.2 Many-to-Many Resolutions

| Logical M:N | Resolved Via Associative Entity |
|-------------|--------------------------------|
| FeeStructure ↔ FeeHead | StructureLine |
| CollectionPosting ↔ DemandLine | AllocationLine |
| GLExportBatch ↔ FinancialDocument | JournalEntryLine |
| PurchaseOrder ↔ StockItem | PurchaseOrderLine + GoodsReceipt |
| AdmissionCommitment ↔ Concession type | CommitmentLine |

---

## 22. Aggregate Boundary Master Table

| Aggregate Root | Subject Area | Child Entities | External References (by ID only) |
|----------------|--------------|----------------|----------------------------------|
| Tenant | SA-02 | Campus, Session, FY, PolicyPack | PlatformTenantRegistry |
| FeeHead | SA-03 | ApplicabilityRule, GateParticipation | — |
| FeeStructure | SA-03 | StructureLine, InstallmentTemplate, ApprovalRecord | FeeHead |
| StudentFinancialAccount | SA-04 | DemandLine, CollectionPosting, AllocationLine, Adjustments, Concessions, Deposits, etc. | Student, FeeHead, StructureVersion |
| FinancialDocument | SA-04 | Approval, ReversalLink | Payload entity |
| Receipt | SA-04 | ReprintLog | CollectionPosting |
| RefundCase | SA-04 | RefundApproval | StudentFinancialAccount |
| CashierShift | SA-05 | ShiftSummary, CashierAttribution | CollectionPosting |
| SuspenseItem | SA-05 | — | CollectionPosting, RefundCase |
| ClearanceProfile | SA-06 | GateDefinition | — |
| StudentClearanceEvaluation | SA-06 | Override, EscalationRecord | Receivables snapshot |
| SessionCloseCheckpoint | SA-07 | ChecklistItem, TrialBalanceSnapshot | — |
| InterCampusTransfer | SA-08 | InTransit, AcceptanceDecision, DueToDueFrom | Source/dest accounts |
| AdmissionFinancialCommitment | SA-09 | CommitmentLine | Student |
| TransportChargeRequest | SA-10 | — | Assignment, DemandLine |
| HostelChargeRequest | SA-11 | — | Allocation, DemandLine |
| StoreSaleChargeRequest | SA-12 | — | StoreIssue, DemandLine |
| VendorInvoice | SA-14 | InvoiceLine | Vendor, PO |
| GLExportBatch | SA-15 | JournalEntryLine | FinancialDocument |
| AuditRecord | SA-16 | — | Any posted entity |
| CertificateAttestation | SA-17 | FinancialAttestation | ClearanceEvaluation, FinancialDocument |

**Cross-aggregate rule:** References across aggregates use **logical identifiers and event correlation** only; no cross-aggregate mutable embedded objects.

---

## 23. Lifecycle Dependency Graph (Cross-Subject)

### 23.1 Onboarding Chain

```
Tenant created
  → Campus + AcademicSession + PolicyPack
  → TenantFinanceSetupCheckpoint Complete
  → FeeHead catalog + FeeStructure Published
  → StudentFinancialAccount may open
  → DemandLine may post
  → CollectionPosting may post
```

### 23.2 Daily Operations Chain

```
DemandLine (open)
  → CollectionPosting + AllocationLine (atomic)
  → AuditRecord
  → Receipt
  → CashierShift updated
  → StudentClearanceEvaluation refreshed
  → [Gate blocked or cleared]
```

### 23.3 Adjustment Chain

```
DisputeCase OR Approval workflow
  → FinancialDocument PendingApproval
  → AuditRecord
  → AdjustmentPosting Posted
  → DocumentReversalLink (if reversing prior)
  → Clearance reevaluation
  → CertificateRevocation (if attestation invalidated)
```

### 23.4 Period Close Chain

```
All SuspenseItem resolved or carried
  → All InterCampusTransfer InTransit cleared
  → BankDepositBatch reconciled
  → SessionCloseCheckpoint Complete
  → FinancialYearCloseCheckpoint Complete
  → GSTPeriodCloseCheckpoint Complete
  → GLExportBatch Posted
```

### 23.5 Session Rollover Chain

```
SessionCloseCheckpoint Complete (prior session)
  → PromotionEvent
  → StudentFinancialAccount closed (prior)
  → RecoveryBucket / Advance / Deposit carry
  → New StudentFinancialAccount opened
  → DemandBatch from new FeeStructure
```

### 23.6 Exit Chain

```
ExitSettlementRecord composed
  → Module clearances (Library, Hostel, Transport, Inventory)
  → RefundCase / DepositBalance settlement
  → StudentFinancialAccount → Alumni
  → CertificateIssuance (TC) allowed if clearance satisfied
```

---

## 24. Ownership & Authority Matrix (Complete)

| Logical Entity Group | Authoritative Subject Area | Read-Only Consumers |
|---------------------|---------------------------|---------------------|
| Tenant, Campus, Session, FY | SA-02 | All |
| FeeHead, FeeStructure | SA-03 | SA-04, SA-15 |
| Student balance truth | SA-04 | SA-06, SA-17, Portal |
| Cash, bank, suspense | SA-05 | SA-07, SA-15 |
| Gate results | SA-06 | SA-17, Exams, Report Cards, Transport, Hostel |
| Period locks | SA-07 | SA-04, SA-15 |
| In-transit campus balances | SA-08 | SA-07, SA-15 |
| CRM commitments | SA-09 | SA-04 |
| Transport routes/assignments | SA-10 | SA-04 via ChargeRequest |
| Hostel allocations | SA-11 | SA-04 via ChargeRequest |
| Stock quantity | SA-12 | SA-04 via sale/fulfillment |
| Employee, ward | SA-13 HR | SA-04 via directives |
| Vendor payables | SA-14 | SA-15 |
| GL journals | SA-15 | External ERP |
| Audit evidence | SA-16 | Compliance, Auditors |
| Certificate attestations | SA-17 | Public verification |
| Student master | SA-18 | All finance areas |
| SaaS subscription | SA-01 | Platform only |

---

## 25. Evolution & Extensibility (10+ Year LDM Rules)

### 25.1 Extension Without Hub Redesign

| Change | LDM Impact |
|--------|------------|
| New fee head | Add FeeHead + ChartOfAccountsMapping; no change to StudentFinancialAccount structure |
| New module (e.g., Canteen) | New ChargeRequest aggregate in new subject area; associate to DemandLine |
| New payment mode | Extend CashierShift / CollectionPosting mode enumeration logically |
| New gate type | Add GateDefinition under ClearanceProfile |
| New statutory register | Add StatutoryRegisterSnapshot type |
| Multi-currency | Extend MoneyAmount VO on all monetary entities |
| New campus | Add Campus under Tenant; all aggregates campus-scoped |

### 25.2 Forbidden LDM Patterns

- Single global **StudentBalance** entity outside StudentFinancialAccount.  
- Mutable shared table between SA-04 and SA-14 without workflow entity.  
- CertificateAttestation storing authoritative amount without FinancialDocument reference.  
- Clearance entity with writable DemandLine children.  
- Cross-tenant logical association on any entity.

### 25.3 Versioning Strategy

- **FeeStructure** and **PolicyPack** versioned; historical DemandLines retain StructureVersion reference.  
- **ChartOfAccountsMapping** effective-dated; GL export uses mapping valid at posting date.  
- **AuditRecord** and posted **FinancialDocument** never versioned in place — reversal chain only.

---

## 26. Logical Entity Index (Alphabetical)

AcademicSession, AccountingPolicyPack, AccountStatusHistory, AdjustmentPosting, AdvanceBalance, AdmissionFinancialCommitment, AllocationLine, AuditRecord, BankDepositBatch, BankDepositLine, Campus, CashierShift, CertificateAttestation, CertificateFinancialAttestation, CertificateIssuanceRequest, CertificateRevocation, ChartOfAccountsMapping, ChequeClearanceRecord, ClearanceProfile, CloseChecklistItem, CollectionPosting, CommitmentLine, CommitmentLock, ComplianceAnomalyFlag, ConcessionGrant, ConcessionTemplateAttachment, DemandBatch, DemandLine, DepositBalance, DisputeCase, DocumentReversalLink, DocumentSeriesDefinition, DueToDueFromEntry, Employee, EmploymentPeriod, EnquiryFinancialProfile, ExitSettlementRecord, FeeHead, FeeHeadApplicabilityRule, FeeHeadGateParticipation, FinancialDocument, FinancialDocumentApproval, FinancialYear, FinancialYearCloseCheckpoint, FineAssessment, GateDefinition, GateOverrideAuthorization, GLExportBatch, GLExportReversalSync, GoodsReceipt, GSTPeriodCloseCheckpoint, HostelAllocation, HostelChargeRequest, HostelClearanceChecklist, HostelDamageIncident, InTransitBalance, InstallmentTemplate, InterCampusTransfer, InventoryReturnCreditRequest, JournalEntryLine, MerchantIdentity, MessPlan, NBFCDisbursementNotice, OpeningBalanceImportBatch, OpeningBalanceImportLine, PassThroughRemittanceObligation, PayerProfile, PayrollDeductionNettingDirective, PeriodReopenAuthorization, PlatformAuditRecord, PlatformBreakGlassAuthorization, PlatformTenantRegistry, PolicyPack, PurchaseOrder, PurchaseOrderLine, Receipt, ReceiptReprintLog, RecoveryBucket, RefundCase, RefundCaseApproval, RegisterLine, SessionCloseCheckpoint, SimulationProjectionRun, StaffWardConcessionDirective, StaffWardRelationship, StatutoryRegisterSnapshot, StockItem, StockMovement, StoreFulfillmentObligation, StoreIssue, StoreReturn, StoreSaleChargeRequest, StructureApprovalRecord, StructureLine, Student, StudentClearanceEvaluation, StudentEnrollment, StudentFinancialAccount, StudentTransportAssignment, SubscriptionPayment, SuspenseItem, Tenant, TenantFinanceSetupCheckpoint, TenantSubscription, TransferAcceptanceDecision, TransferSettlementSnapshot, TransportChargeRequest, TransportPass, TransportRoute, TrialBalanceSnapshot, Vendor, VendorInvoice, VendorInvoiceLine, VendorPayment, WhistleblowerReport

---

## 27. Document Control

**Version:** 1.0  
**Date:** 2026-06-27  
**Status:** Production-Ready  
**Derived From:** BRD-FIN-ACADEMYOS-002 | BRULES-FIN-ACADEMYOS-001 | DM-FIN-ACADEMYOS-001  
**Next Artifact:** Physical Data Model (PDM) — out of scope here  

**Approval Signatures (Pending):** Chief Database Architect | Chief Domain Architect | Trust CFO | Engineering Lead

---

*End of Logical Data Model Document*
