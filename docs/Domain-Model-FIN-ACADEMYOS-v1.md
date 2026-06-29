# AcademyOS Financial ERP — Domain Model

**Document ID:** DM-FIN-ACADEMYOS-001  
**Version:** 1.0  
**Status:** Production-Ready  
**Derived From:** BRD-FIN-ACADEMYOS-002 | BRULES-FIN-ACADEMYOS-001  
**Paradigm:** Domain-Driven Design (DDD)  
**Audience:** Product Architecture, Engineering Leadership, Finance Domain Experts

---

## 0. Purpose and Scope

This document defines the **business domain model** for AcademyOS Financial ERP. It expresses entities, aggregates, value objects, domain services, events, and bounded contexts as understood by the business—not as persistence or transport shapes.

**In scope:** Student billing (core), clearance gates, period close, multi-tenant/campus/session dimensions, and financial integration contracts with Transport, Hostel, Inventory, Payroll, HR, Procurement, Vendor Management, CRM/Admissions, Certificates, and external Accounting.

**Out of scope:** Database schemas, SQL, APIs, code, UI wireframes, UML class diagrams.

**Design horizon:** 10+ years. The model separates **financial truth** (Student Receivables) from **operational modules** (Transport routes, Hostel beds, Inventory stock) via explicit bounded contexts and integration events.

---

## 1. Strategic Design — Bounded Context Map

### 1.1 Context Overview

AcademyOS Financial ERP is not one monolith domain. It is a **federated domain** centered on **Student Receivables & Collections**, surrounded by operational contexts and platform contexts.

| Bounded Context | Role | Financial Ownership |
|-----------------|------|---------------------|
| **Platform Tenancy & SaaS Billing** | Tenant lifecycle, platform subscription | Platform revenue only; MUST NOT own student receivables |
| **School Organization** | Tenant, campus, session, policy pack | Organizational master; no monetary posting |
| **Fee Catalog & Pricing** | Fee heads, structures, concessions templates | Pricing definitions; no cash |
| **Student Receivables** | Demands, collections, adjustments, balances | **System of record for student money** |
| **Cash & Bank Operations** | Shifts, deposits, reconciliation, suspense | Cash/gateway truth; subordinate to receivables allocation |
| **Clearance & Service Gates** | Defaulter evaluation, overrides | Authorization to consume services; no balance mutation |
| **Period Close & Compliance** | Session/FY/GST close, statutory registers | Close state; blocks posting |
| **Inter-Campus Settlement** | Transfers, due-to/due-from | Cross-campus balance movement |
| **Admissions & CRM Commitments** | Enquiry, commitment, enrollment triggers | Commitment promises; receivables enforces |
| **Transport Operations** | Routes, assignments | Operational; publishes charge requests |
| **Hostel Operations** | Allocation, mess opt-out | Operational; publishes charge requests |
| **Inventory & Store** | Stock, issue, return | Operational; publishes fulfillment/charge events |
| **Payroll & HR** | Employee, staff ward, salary deduction | HR truth; publishes concession/deduction events |
| **Procurement & Vendor (AP)** | PO, GRN, vendor invoice | Payables; separate from receivables |
| **External Accounting (GL)** | Journal export, COA mapping | Downstream consumer; anti-corruption layer |
| **Audit & Compliance Evidence** | Immutable audit, whistleblower | Cross-cutting evidence store |
| **Certificates & Academic Outputs** | TC, Fee Paid, report cards | Consumers of clearance; publish attestation events |

### 1.2 Context Relationships

```
[Platform Tenancy] ──OHS──> [School Organization]
[School Organization] ──SK──> [Fee Catalog] ──CF──> [Student Receivables]
[Admissions/CRM] ──ACL──> [Student Receivables]
[Transport Ops] ──CF──> [Student Receivables]
[Hostel Ops] ──CF──> [Student Receivables]
[Inventory/Store] ──CF──> [Student Receivables]
[Payroll/HR] ──CF──> [Student Receivables]
[Student Receivables] ──OHS──> [Clearance & Gates]
[Student Receivables] ──OHS──> [Cash & Bank Ops]
[Student Receivables] ──OHS──> [Inter-Campus Settlement]
[Student Receivables] ──OHS──> [Period Close]
[Student Receivables] ──ACL──> [External Accounting]
[Procurement/Vendor AP] ──Separate──> [External Accounting]
[Audit & Compliance] ──SK (events only)──> ALL posting contexts
[Certificates/Academic] ──CF──> [Clearance & Gates]
```

**Legend:** SK = Shared Kernel | OHS = Open Host Service | CF = Conformist (upstream defines contract) | ACL = Anti-Corruption Layer

### 1.3 Shared Kernel (Minimal)

Shared across contexts as **published language**, not as shared mutable state:

- **TenantId**, **CampusId**, **AcademicSessionId**, **FinancialYearId**
- **Money** (amount + currency)
- **DocumentReference** (tenant-scoped unique reference)
- **PostingDimensions** (tenant, campus, session, FY)
- **IntegrationSourceReference** (module, external id, timestamp)
- **PolicyPackId**

Anything else MUST NOT become shared mutable state between contexts.

---

## 2. Ubiquitous Language — Core Terms

| Term | Domain Meaning |
|------|----------------|
| **Student Financial Account** | Session-scoped receivable container for one student |
| **Demand** | Assessed obligation (gross, concession, net, due date) |
| **Collection** | Money received and allocated |
| **Advance** | Credit balance after overpayment |
| **Recovery Bucket** | Prior-session outstanding isolated for detained/exited students |
| **Pass-through Obligation** | Amount collected on behalf of third party; not school revenue |
| **Clearance** | Boolean/eligibility result: may consume gated service |
| **Financial Document** | Immutable posted business record affecting or evidencing balances |
| **Charge Request** | Upstream module request to assess a fee; not cash |
| **Commitment** | CRM/Admissions locked pricing promise before enrollment |
| **Period Lock** | Session, campus, FY, or GST slice closed to backdated posting |
| **Suspense** | Received money not yet allocated to student or written off |
| **In-Transit** | Inter-campus balance pending destination acceptance |

---

## 3. School Organization Context

**Purpose:** Organizational and temporal scaffolding. No monetary balances.

### 3.1 Entities

**Tenant**  
- **Responsibility:** Root organization boundary; policy pack, currency, timezone, operating model (aided/unaided/franchise).  
- **Lifecycle:** Provisioned → Active → Suspended → Offboarded (read-only history).  
- **Ownership:** Platform + Tenant Admin.

**Campus**  
- **Responsibility:** Branch unit; statutory identity (GSTIN, UDISE, receipt branding); bank/gateway identity association; franchise attribution rules.  
- **Lifecycle:** Active → Closing → Closed.  
- **Ownership:** Tenant.

**AcademicSession**  
- **Responsibility:** Teaching period; current operational flag; close state.  
- **Lifecycle:** Planned → Current → Closed → Archived.  
- **Ownership:** Tenant.

**FinancialYear**  
- **Responsibility:** Statutory accounting period; may span multiple sessions.  
- **Lifecycle:** Open → Closed.  
- **Ownership:** Tenant.

**GSTReturnPeriod**  
- **Responsibility:** Tax filing window slice within FY.  
- **Lifecycle:** Open → Closed.  
- **Ownership:** Tenant.

**PolicyPack**  
- **Responsibility:** Versioned rule bundle (CBSE private, aided, RTE, franchise, etc.).  
- **Lifecycle:** Draft → Active → Superseded.  
- **Ownership:** Tenant (from platform templates).

### 3.2 Value Objects

- **CampusStatutoryProfile** (legal name, registrations, addresses, receipt template id)  
- **FranchiseRevenueShareRule** (attribution percentages, reporting labels)  
- **OperatingMode** (aided | unaided | franchise | hybrid)

### 3.3 Domain Events

- `TenantFinanceSetupCompleted`  
- `CampusClosed`  
- `AcademicSessionOpened` | `AcademicSessionClosed`  
- `FinancialYearClosed` | `GSTReturnPeriodClosed`  
- `PolicyPackActivated`

---

## 4. Fee Catalog & Pricing Context

**Purpose:** Define **what** may be charged and **how** price is computed. Does not post cash.

### 4.1 Aggregate: FeeHead (Aggregate Root)

**FeeHead**  
- **Responsibility:** Canonical charge type with income classification, tax behavior, gate participation flags, allocation priority, campus applicability.  
- **Invariants:** Exactly one income classification; pass-through heads cannot masquerade as operating revenue; deposit heads are liability-class until forfeiture policy applies.  
- **Lifecycle:** Draft → Active → Inactive (historical reads preserved).

**Entities inside aggregate:**  
- **FeeHeadApplicabilityRule** (class, stream, category, campus scope)  
- **FeeHeadGateParticipation** (TC checklist, Fee Paid cert, report card hold)

### 4.2 Aggregate: FeeStructure (Aggregate Root)

**FeeStructure**  
- **Responsibility:** Versioned pricing for campus + session + cohort dimensions; installment schedule template; bundled package expansion to underlying heads.  
- **Invariants:** Cannot generate demands unless Published; fee fixation approval attached when policy requires; regulated caps enforced before publish.  
- **Lifecycle:** Draft → InReview → Approved → Published → Superseded | RolledBack (controlled).

**Entities inside aggregate:**  
- **StructureLine** (fee head, amount, frequency, pro-rata rule ref)  
- **InstallmentTemplate** (due date rules, grace days)  
- **StructureApprovalRecord** (board/fee fixation attachment)  
- **ConcessionTemplateAttachment** (sibling, staff ward, early pay templates)

### 4.3 Value Objects

- **IncomeClassification** (operating | deferred | liability | fine | pass-through | restricted | store-sale)  
- **ProRataRule** (basis, rounding target head)  
- **FeeCapRule** (max amount by class/category for regulated packs)  
- **StructureVersion** (immutable identifier once published)

### 4.4 Domain Services

- **StructurePublishValidator** — Validates approvals, caps, statutory disclosure readiness.  
- **ProRataCalculator** — Computes assessment amounts for mid-period events (pure function over dates and policy).

### 4.5 Domain Events

- `FeeStructurePublished`  
- `FeeStructureSuperseded`  
- `FeeHeadActivated` | `FeeHeadDeactivated`

---

## 5. Student Receivables Context (Core)

**Purpose:** **System of record** for all student-side monetary obligations, receipts, adjustments, and session balances.

This is the **largest and most critical** bounded context.

### 5.1 Aggregate: StudentFinancialAccount (Aggregate Root)

One aggregate instance per **(Student, AcademicSession, Campus enrollment context)**.

**StudentFinancialAccount**  
- **Responsibility:** Owns all demands, allocations, advances, recovery bucket reference, account status, payer profiles, and computed outstanding summaries for one session scope.  
- **Invariants:**  
  - Net outstanding = f(demands, collections, waivers, write-offs, recoveries, credit/debit notes) per business rules.  
  - Posted documents immutable; corrections via reversal chain only.  
  - Donation balances never mixed (donation is separate context if introduced; hard block at application layer).  
  - Legal Hold blocks mutating operations.  
- **Lifecycle statuses:** Provisional → Active → Suspended → Defaulter → Exiting → Alumni → WrittenOff → InactiveMerged | LegalHold (orthogonal overlay).

**Entities inside aggregate:**

| Entity | Responsibility |
|--------|----------------|
| **DemandLine** | Assessed obligation: gross, concession, net, due date, fee head, source, open/closed state |
| **DemandBatch** | Optional grouping for batch generation audit (class run, structure version) |
| **CollectionPosting** | Posted payment with mode, payer, gateway ref, allocation lines |
| **AllocationLine** | Links collection to demand line or advance bucket |
| **AdvanceBalance** | Session-scoped credit from overpayment |
| **RecoveryBucket** | Prior-session carried outstanding (linked sub-ledger view) |
| **AdjustmentPosting** | Waiver, write-off, recovery, credit note, debit note as typed postings |
| **ConcessionGrant** | Approved reduction grant with validity and attachments |
| **FineAssessment** | Late fine, library fine, penalty assessments |
| **DepositBalance** | Security/caution deposit liability sub-balance |
| **PayerProfile** | Parent, sponsor, split custody payer definitions |
| **CommitmentLock** | CRM/Admissions locked promise consumed at confirmation |
| **DisputeCase** | Flags disputed demand portions; pauses enforcement scope |
| **PaymentPlanSchedule** | Approved hardship reschedule (due dates without waiver) |

**Value Objects inside aggregate:**

- **Money**, **DueDate**, **AllocationPriority**, **DemandSource** (structure | manual | import | integration)  
- **OutstandingSnapshot** (by head, by installment, aging buckets) — derived, not authoritative alone  
- **AccountStatusTransition** (from, to, reason, approver)

### 5.2 Aggregate: FinancialDocument (Aggregate Root — Cross-cutting document shell)

Each posted financial artifact is a **FinancialDocument** with typed payload reference.

**FinancialDocument**  
- **Responsibility:** Universal document envelope: reference, type, state, dimensions, audit trail ids, reversal link.  
- **Document types:** Demand, Collection, Receipt, CreditNote, DebitNote, Refund, Waiver, WriteOff, Recovery, FineAssessment, SuspenseEntry, OpeningBalanceImportLine.  
- **Lifecycle:** Draft → PendingApproval → Posted → Reversed | Voided (receipt same-day only).  
- **Invariants:** Only Posted affects balances; unique reference per tenant/campus/series/family; statutory validation before issue.

**Relationship:** FinancialDocument **references** lines inside StudentFinancialAccount but document envelope is its own aggregate for numbering, approval workflow, and immutability guarantees.

### 5.3 Aggregate: Receipt (Aggregate Root — optional split)

Some implementations embed Receipt in FinancialDocument; domain-wise **Receipt** is a specialized aggregate when separation aids numbering series and reprint audit.

**Receipt**  
- **Responsibility:** Official acknowledgment document; verification code; reprint log; void rules.  
- **Invariants:** Must trace to CollectionPosting; DUPLICATE marking on reprint; gap-detectable series.

### 5.4 Aggregate: RefundCase (Aggregate Root)

**RefundCase**  
- **Responsibility:** End-to-end refund workflow: request, verify, approve, pay, confirm.  
- **Lifecycle:** Requested → Verified → Approved → Paid → Confirmed | Rejected.  
- **Invariants:** Cannot exceed eligible balance; MFA approval above threshold; third-party/different bank rules enforced.

### 5.5 Domain Services (Student Receivables)

| Service | Responsibility |
|---------|----------------|
| **DemandGenerationService** | Idempotent demand run from published structure + student cohort |
| **DemandRegenerationPolicy** | Controls regen after structure version change |
| **AllocationEngine** | Applies partial payment priority rules across open demands |
| **AdvanceApplicationService** | Auto-applies advance to future demands per policy |
| **ProRataAssessmentService** | Mid-admission, withdrawal, class change deltas |
| **ConcessionStackingEngine** | Precedence + net floor enforcement |
| **RTEValidationService** | Blocks prohibited heads/caps at demand time |
| **ExitSettlementComposer** | Produces exit statement across heads, deposits, recovery |
| **BalanceReconciliationService** | Validates trial equation per account/campus/session |
| **StudentAccountMergeService** | Consolidates duplicate student financial history with audit |
| **OpeningBalanceImportValidator** | Dual-control batch totals |

### 5.6 Domain Events (Student Receivables)

**Balance-affecting:**

- `DemandPosted` | `DemandCredited`  
- `CollectionPosted` | `CollectionAllocated` | `CollectionReversed`  
- `ReceiptIssued` | `ReceiptVoided` | `ReceiptReprinted`  
- `CreditNotePosted` | `DebitNotePosted`  
- `WaiverPosted` | `WriteOffPosted` | `RecoveryPosted`  
- `RefundConfirmed`  
- `AdvanceCreated` | `AdvanceApplied` | `AdvanceTransferredCrossSession`  
- `ConcessionGranted` | `ConcessionRevoked`  
- `FineAssessed` | `FineWaived`  
- `DepositForfeited` | `DepositRefunded`  
- `AccountStatusChanged` | `LegalHoldApplied` | `LegalHoldReleased`  
- `DisputeOpened` | `DisputeResolved`  
- `CommitmentVarianceDetected`

**Lifecycle:**

- `StudentFinancialAccountOpened` | `StudentFinancialAccountClosed`  
- `ExitSettlementCompleted`  
- `SessionRolloverAppliedToAccount`

---

## 6. Cash & Bank Operations Context

**Purpose:** Physical cash, gateway, bank deposit, and suspense—not student allocation logic (that stays in Receivables).

### 6.1 Aggregate: CashierShift (Aggregate Root)

**CashierShift**  
- **Responsibility:** Open/close counter session; float; mode-wise totals; variance; individual cashier attribution.  
- **Lifecycle:** Open → Active → Closed → Reconciled.  
- **Invariants:** Every collection line in shift attributes to authenticated cashier; variance escalation above threshold.

### 6.2 Aggregate: BankDepositBatch (Aggregate Root)

**BankDepositBatch**  
- **Responsibility:** Groups collections for bank credit; cash-in-transit tracking.  
- **Lifecycle:** Prepared → Deposited → ConfirmedOnBankStatement.

### 6.3 Aggregate: GatewaySettlement (Aggregate Root)

**GatewaySettlement**  
- **Responsibility:** Matches gateway payouts to merchant identity and individual gateway references.  
- **Invariants:** Idempotent settlement application; ties to configured MerchantIdentity.

### 6.4 Aggregate: SuspenseItem (Aggregate Root)

**SuspenseItem**  
- **Responsibility:** Unallocated gateway success, unidentified UPI, allocation failures.  
- **Lifecycle:** Open → MatchedToStudent | Refunded | WrittenOffToPolicy | CarriedForwardAtClose.  
- **Invariants:** SLA escalation; cannot silently disappear at period close without carry audit.

### 6.5 Value Objects

- **PaymentMode** (cash, cheque, UPI, NEFT, card, gateway, advance-adjustment, …)  
- **PaymentInstrumentDetails** (cheque no, UTR, gateway txn id)  
- **MerchantIdentity** (legal collector, MID, campus binding)  
- **ShiftVariance**

### 6.6 Domain Services

- **BankReconciliationService**  
- **GatewayIdempotencyGuard**  
- **UnidentifiedCreditMatchingService**

### 6.7 Domain Events

- `CashierShiftOpened` | `CashierShiftClosed` | `ShiftVarianceEscalated`  
- `BankDepositConfirmed`  
- `GatewaySettlementMatched` | `GatewaySettlementUnmatched`  
- `SuspenseItemCreated` | `SuspenseItemResolved`  
- `ChequeBounced`

---

## 7. Clearance & Service Gates Context

**Purpose:** Determine **eligibility** to consume academic/operational services based on receivables state. **Does not mutate balances.**

### 7.1 Aggregate: ClearanceProfile (Aggregate Root — tenant/campus config)

**ClearanceProfile**  
- **Responsibility:** Defines gate types, mandatory heads, thresholds, independence rules (exam vs tuition).  
- **Ownership:** Tenant Fee Administrator / Principal policy.

### 7.2 Aggregate: StudentClearanceEvaluation (Aggregate Root)

**StudentClearanceEvaluation**  
- **Responsibility:** Point-in-time or subscription evaluation for one student + gate type + session scope.  
- **Outputs:** Cleared | Blocked | PartiallyBlocked (with reasons and amounts).  
- **Invariants:** Consumes read-only snapshots/events from Student Receivables; never posts adjustments.

**Entity:** **GateOverrideAuthorization**  
- Temporary clearance with expiry, attachment, approver.  
- **Lifecycle:** Active → Expired | Revoked | ConvertedToClearance.  
- **Invariants:** Auto-reinstate gate on expiry.

### 7.3 Domain Services

- **DefaulterClassificationService**  
- **GateEvaluationService** (pure over demands snapshot + overrides + disputes)  
- **OverrideExpiryScheduler**

### 7.4 Domain Events

- `StudentGateBlocked` | `StudentGateCleared`  
- `GateOverrideGranted` | `GateOverrideExpired` | `GateOverrideRevoked`  
- `DefaulterStatusAssigned` | `DefaulterEscalationStageChanged`

**Consumers (Conformist):** Certificates, Report Cards, Exams, Learning, Transport Pass, Hostel Mess Card, Events.

---

## 8. Period Close & Compliance Context

**Purpose:** Temporal locks and statutory evidence bundles.

### 8.1 Aggregates

**SessionCloseCheckpoint (AR)** — campus/session close checklist state.  
**FinancialYearCloseCheckpoint (AR)** — FY close across sessions.  
**GSTPeriodCloseCheckpoint (AR)** — tax period close.  
**PeriodReopenAuthorization (AR)** — audited reopen with restatement flag.  
**StatutoryRegisterSnapshot (AR)** — point-in-time register (daily collection, RTE, pass-through remittance, concession).

### 8.2 Domain Services

- **CloseReadinessEvaluator** — Validates suspense, in-transit, undeposited cash, uncleared cheques, gateway in-flight, unallocated collections.  
- **TrialBalanceValidator** — Demand − Collection − Waiver − WriteOff + Recovery = Outstanding.  
- **StatutoryRegisterCompiler**

### 8.3 Domain Events

- `SessionCloseInitiated` | `SessionCloseCompleted` | `SessionCloseBlocked`  
- `FinancialYearCloseCompleted`  
- `GSTPeriodCloseCompleted`  
- `PeriodReopened`  
- `StatutoryRegisterPublished`

---

## 9. Inter-Campus Settlement Context

**Purpose:** Move financial accountability between campuses without losing audit trail.

### 9.1 Aggregate: InterCampusTransfer (Aggregate Root)

**InterCampusTransfer**  
- **Responsibility:** Source settlement, in-transit amount, destination accept/reject/partial accept, due-to/due-from entries.  
- **Lifecycle:** Initiated → InTransit → Accepted | PartiallyAccepted | Rejected | TimedOutEscalated → Completed.  
- **Invariants:** Cannot vanish from both campuses; timeout escalates to trust finance; GSTIN/receipt context switches on completion.

### 9.2 Value Objects

- **InTransitBalance**  
- **DueToDueFromEntry** (source campus, destination campus, amount, session)

### 9.3 Domain Events

- `InterCampusTransferInitiated`  
- `InterCampusTransferAccepted` | `Rejected` | `TimedOut`

---

## 10. Admissions & CRM Commitments Context

**Purpose:** Commercial promises before and during enrollment. Receivables enforces; CRM does not own balances.

### 10.1 Aggregates

**EnquiryFinancialProfile (AR)** — registration fee only stage.  
**AdmissionFinancialCommitment (AR)** — locked concession, bundled price, sponsor amount, corporate batch terms.  
**EnrollmentConfirmationTrigger (AR)** — event linking confirmation to demand generation eligibility.

### 10.2 Domain Events

- `CommitmentRecorded` | `CommitmentVarianceRequiresApproval`  
- `ProvisionalAdmissionFinanciallyBlocked` | `Unblocked`  
- `EnrollmentConfirmed` → consumed by Receivables to open account / generate demands

**Integration pattern:** ACL translates CRM offers into CommitmentLock value placed in StudentFinancialAccount.

---

## 11. Transport Operations Context (Upstream)

**Purpose:** Route/zone operational truth. Financial impact via **ChargeRequest** only.

### 11.1 Entities (Operational — outside Receivables)

**TransportRoute**, **StudentTransportAssignment**, **TransportPass** (operational entitlement).

### 11.2 Aggregate: TransportChargeRequest (Aggregate Root — financial contract)

**TransportChargeRequest**  
- **Responsibility:** Signed request to assess/adjust transport fee from effective date; includes route, zone, pro-rata reason.  
- **Lifecycle:** Submitted → AcceptedByFinance → PostedAsDemand | Rejected.  
- **Invariants:** Authenticated source; no silent posting; route change auto-triggers new request.

### 11.3 Value Objects

- **TransportZone**, **RouteEffectivePeriod**, **OperatorPayableReference** (pass-through linkage)

### 11.4 Domain Events

- `TransportAssignmentChanged`  
- `TransportChargeRequestSubmitted` → Receivables listens  
- `TransportPassIssuanceRequested` → Clearance evaluates

---

## 12. Hostel Operations Context (Upstream)

### 12.1 Operational Entities

**HostelAllocation**, **MessPlan**, **HostelClearanceChecklist**.

### 12.2 Aggregate: HostelChargeRequest (Aggregate Root)

**HostelChargeRequest**  
- **Responsibility:** Hostel/mess assess/credit from allocation or opt-out approval.  
- **Invariants:** Warden-approved mess opt-out before credit; damage charges reference incident id (no duplicate with inventory write-off).

### 12.3 Domain Events

- `HostelAllocationChanged`  
- `HostelChargeRequestSubmitted`  
- `HostelDamageChargeRequested`  
- `HostelClearanceCompleted`

---

## 13. Inventory & Store Context (Upstream)

### 13.1 Operational Entities

**StockItem**, **StockMovement**, **StoreIssue**, **StoreReturn**.

### 13.2 Aggregates (Financial Contract Side)

**StoreSaleChargeRequest (AR)** — assess receivable or immediate cash sale per item policy.  
**StoreFulfillmentObligation (AR)** — tracks paid-but-not-issued backlog (EC-39).  
**InventoryReturnCreditRequest (AR)** — credit note trigger linked to return status.

### 13.3 Invariants

- Inventory owns quantity; Receivables owns revenue timing.  
- Free issue requires ConcessionGrant linkage.  
- Stock-out after payment creates FulfillmentObligation or RefundCase—not silent revenue.

### 13.4 Domain Events

- `StoreSaleRequested` | `StoreIssueCompleted` | `StoreReturnAccepted`  
- `FulfillmentBacklogOpened` | `FulfillmentBacklogClosed`

---

## 14. Payroll & HR Context (Upstream)

### 14.1 Operational Entities (HR owns)

**Employee**, **EmploymentPeriod**, **StaffWardRelationship**.

### 14.2 Financial Contract Aggregates

**StaffWardConcessionDirective (AR)** — links employee to concession template; revocation on separation effective date.  
**PayrollDeductionNettingDirective (AR)** — salary deduction amount to net against fees (not gross collection).  
**NBFCDisbursementNotice (AR)** — sponsor payment to school with student liability reconciliation.

### 14.3 Domain Events

- `StaffWardEligibilityGranted` | `Revoked`  
- `PayrollFeeDeductionNettingPosted` (Receivables records netting adjustment)  
- `EmployeeSeparated`

---

## 15. Procurement & Vendor Management Context (AP — Separate Ledger)

**Purpose:** Accounts payable and vendor invoices. **Not student receivables.**

### 15.1 Aggregates

**Vendor (AR)**  
**PurchaseOrder (AR)**  
**GoodsReceipt (AR)**  
**VendorInvoice (AR)** — AP posting candidate  
**VendorPayment (AR)**

### 15.2 Relationship to Student Receivables

- **No direct balance linkage** except explicit sponsor/refund workflows.  
- Shared dimensions: TenantId, CampusId, FinancialYearId.  
- Procurement stock receipt does **not** recognize student revenue until StoreSaleChargeRequest / issue event.  
- Transport operator payables tracked here; student transport fee pass-through obligation tracked in Receivables + GL mapping.

### 15.3 Domain Events

- `VendorInvoiceApproved` → External Accounting  
- `VendorPaymentCompleted`  
- `ProcurementStockReceived` → Inventory context

---

## 16. External Accounting Context (Downstream — ACL)

**Purpose:** Map domain events to GL journals in Tally/SAP B1/other ERP. **Anti-Corruption Layer** protects domain from external COA changes.

### 16.1 Aggregates

**ChartOfAccountsMapping (AR)** — fee head → GL account role (revenue, liability, pass-through, deferred).  
**GLExportBatch (AR)** — period-scoped export with document numbers, balanced entries, idempotent re-export rules.  
**AccountingPolicyPack (AR)** — cash vs accrual recognition rules for deposits, advances, pass-through, forfeitures.  
**DevelopmentFeeCapitalizationPolicy (AR)** — master ownership: Fixed Assets vs deferred revenue (prevents duplicate recognition).

### 16.2 Value Objects

- **JournalEntryLine** (account role, debit/credit Money, dimensions)  
- **PassThroughRemittanceObligation** (agency head balance owed externally)  
- **DueToDueFromConsolidationEntry**

### 16.3 Domain Services

- **GLExportComposer** — Builds balanced entries from Receivables events.  
- **PeriodLockSyncService** — Coordinates with Period Close context.  
- **ReversalSyncService** — Ensures external system reflects reversals in later period.

### 16.4 Domain Events

- `GLExportBatchPosted` | `GLExportBatchReversed`  
- `COAMappingChanged` (effective forward only)

---

## 17. Audit & Compliance Evidence Context

**Purpose:** Tamper-evident record of **who did what, when, before/after**. Fail-closed with posting.

### 17.1 Aggregates

**AuditRecord (AR)** — immutable evidence entry.  
**PlatformAuditRecord (AR)** — separate stream for break-glass.  
**WhistleblowerReport (AR)** — protected reporter identity per policy.  
**ComplianceAnomalyFlag (AR)** — zero-net admission, capitation sensitivity, waiver patterns.

### 17.2 Value Objects

- **AuditActor** (user, role, campus scope)  
- **BeforeAfterSnapshot**  
- **ReasonCode**, **ApprovalChainReference**  
- **IntegritySeal** (conceptual tamper-evidence marker)

### 17.3 Domain Events

- `AuditRecordAppended` (must precede effective posting — synchronous domain rule)  
- `ComplianceAnomalyDetected`  
- `WhistleblowerReportSubmitted`

---

## 18. Certificates & Academic Outputs Context (Consumer)

**Purpose:** Issue documents that **assert** financial or clearance state. Does not own balances.

### 18.1 Aggregates

**CertificateIssuanceRequest (AR)** — TC, Fee Paid, Migration, Bonafide.  
**CertificateAttestation (AR)** — issued artifact with verification code; links to underlying transaction ids.  
**CertificateRevocation (AR)** — invalidates verification when balances reversed or override expires.

### 18.2 Invariants

- Fee Paid amount MUST be derived from Receivables ledger in Production Mode.  
- TC blocked unless Clearance + TC charges satisfied (unless active override).  
- Revocation on fee reversal mandatory.

### 18.3 Domain Events

- `CertificateIssuanceBlocked` | `CertificateIssued` | `CertificateRevoked`  
- Consumes: `StudentGateCleared`, `ExitSettlementCompleted`, `CollectionPosted` summaries

---

## 19. Platform Tenancy & SaaS Billing Context (Strict Isolation)

**Purpose:** AcademyOS platform subscription revenue. **Hard boundary** from school finance.

### 19.1 Aggregates

**TenantSubscription (AR)**, **SubscriptionPayment (AR)** — platform ledger only.

### 19.2 Invariant

**No aggregate in this context may reference StudentFinancialAccount balances.** EC-40: SaaS suspension does not alter student fees.

---

## 20. Aggregate Boundary Summary

| Aggregate Root | Context | Consistency Boundary |
|--------------|---------|----------------------|
| StudentFinancialAccount | Student Receivables | All demands, collections, adjustments for one student-session |
| FinancialDocument | Student Receivables | Single document lifecycle + approval |
| Receipt | Student Receivables / Cash | Numbering + reprint + void |
| RefundCase | Student Receivables | Refund workflow |
| FeeHead | Fee Catalog | Head definition + applicability |
| FeeStructure | Fee Catalog | Structure version + publish |
| CashierShift | Cash & Bank | Shift totals + attribution |
| SuspenseItem | Cash & Bank | Unallocated money resolution |
| StudentClearanceEvaluation | Clearance | Gate result + overrides |
| InterCampusTransfer | Inter-Campus | In-transit + acceptance |
| SessionCloseCheckpoint | Period Close | Close state per session/campus |
| AdmissionFinancialCommitment | Admissions/CRM | Locked promises |
| TransportChargeRequest | Transport | Upstream charge intent |
| HostelChargeRequest | Hostel | Upstream charge intent |
| StoreSaleChargeRequest | Inventory | Sale/receivable intent |
| StaffWardConcessionDirective | Payroll/HR | Concession eligibility |
| VendorInvoice | Procurement/AP | Payables |
| GLExportBatch | External Accounting | Export idempotency |
| AuditRecord | Audit | Immutable evidence |
| CertificateAttestation | Certificates | Issued assertion |

**Rule:** Cross-aggregate consistency uses **domain events** and **eventual consistency** except where explicitly required synchronous (audit-before-post, allocation-with-collection).

---

## 21. Entity Relationship Model (Business View)

### 21.1 Core Relationships

```
Tenant ──1:N── Campus ──1:N── CashierShift
Tenant ──1:N── AcademicSession
Tenant ──1:N── FinancialYear
Campus ──1:N── MerchantIdentity

Student ──1:N── StudentFinancialAccount (per AcademicSession)
StudentFinancialAccount ──1:N── DemandLine
StudentFinancialAccount ──1:N── CollectionPosting
StudentFinancialAccount ──1:N── AdjustmentPosting
StudentFinancialAccount ──0:1── RecoveryBucket
StudentFinancialAccount ──0:1── AdvanceBalance
StudentFinancialAccount ──0:1── DepositBalance
StudentFinancialAccount ──0:N── ConcessionGrant
StudentFinancialAccount ──0:N── PayerProfile
StudentFinancialAccount ──0:1── CommitmentLock

CollectionPosting ──1:N── AllocationLine ──N:1── DemandLine
FinancialDocument ──1:1── typed payload (Demand | Collection | …)
Receipt ──1:1── CollectionPosting (posted)

FeeStructure ──N:1── AcademicSession, Campus
FeeStructure ──1:N── StructureLine ──N:1── FeeHead

StudentClearanceEvaluation ──N:1── Student, AcademicSession
GateOverrideAuthorization ──N:1── StudentClearanceEvaluation

InterCampusTransfer ──N:1── StudentFinancialAccount (source), Campus (source/dest)

TransportChargeRequest ──N:1── Student → triggers DemandLine
HostelChargeRequest ──N:1── Student → triggers DemandLine / CreditNote
StoreSaleChargeRequest ──N:1── Student → triggers DemandLine / CollectionPosting

StaffWardConcessionDirective ──N:1── Employee, Student → ConcessionGrant
VendorInvoice ── independent of StudentFinancialAccount (AP)
GLExportBatch ──N:1── FinancialYear, Campus (aggregated entries from events)
```

### 21.2 Ownership Matrix

| Data Concept | Authoritative Context | Consumers (read/event) |
|--------------|----------------------|---------------------------|
| Student identity, class, promotion | Academic/Students (existing AcademyOS) | Receivables, Clearance |
| Fee head & structure | Fee Catalog | Receivables |
| Outstanding balance | Student Receivables | Clearance, Certificates, Portal |
| Cash in bank | Cash & Bank | Period Close, GL |
| Gate cleared? | Clearance | Certificates, Report Cards, Exams, Transport, Hostel |
| Route assignment | Transport | Transport ChargeRequest |
| Bed/mess assignment | Hostel | Hostel ChargeRequest |
| Stock quantity | Inventory | Store charge/fulfillment |
| Employee active? | HR/Payroll | Staff ward concession |
| Vendor owed amount | Procurement/AP | GL |
| Journal entries | External Accounting | Statutory filings |
| Audit evidence | Audit | All |

---

## 22. Lifecycle Catalog

### 22.1 Student Financial Journey (Cross-Context)

```
Enquiry → CommitmentRecorded (CRM)
       → ProvisionalAccountOpened (Receivables)
       → RegistrationDemandPosted
       → EnrollmentConfirmed
       → DemandsPosted (structure)
       → CollectionsAllocated → ReceiptsIssued
       → [DefaulterEvaluation] → GatesBlocked/_cleared
       → [Overrides with expiry]
       → PromotionOrExit
       → SessionRollover | ExitSettlement
       → AlumniAccount (limited charges)
```

### 22.2 Document Universal Lifecycle

```
Draft → PendingApproval → Posted → [Reversed | Voided(receipt only)]
```

Expired applies to **GateOverrideAuthorization** and time-bound **PeriodReopenAuthorization** only—not monetary documents.

### 22.3 Period Close Cascade

```
Campus Session Close → Tenant Session Consolidation
                    → Financial Year Close (when sessions in FY ready)
                    → GST Period Close
                    → GL Export Batch (locked period)
```

Reopen flows reverse order with higher approval.

---

## 23. Domain Services Catalog (Cross-Context)

| Service | Context | Type |
|---------|---------|------|
| DemandGenerationService | Receivables | Domain |
| AllocationEngine | Receivables | Domain |
| ExitSettlementComposer | Receivables | Domain |
| GateEvaluationService | Clearance | Domain |
| CloseReadinessEvaluator | Period Close | Domain |
| BankReconciliationService | Cash & Bank | Domain |
| GLExportComposer | External Accounting | ACL Domain |
| StructurePublishValidator | Fee Catalog | Domain |
| RTEValidationService | Receivables | Domain |
| MakerCheckerPolicyEvaluator | Cross-cutting policy | Domain Policy Service |
| PeriodLockGuard | Period Close | Domain |
| SimulationModeGuard | Platform/Receivables | Domain Policy Service |

**Domain Policy Services** evaluate rules from PolicyPack without owning state.

---

## 24. Domain Events — Integration Catalog

Events are the **primary integration mechanism** between bounded contexts. Payloads carry IntegrationSourceReference + PostingDimensions + Money where applicable.

### 24.1 Upstream → Student Receivables (Charge Path)

| Event | Source | Receivables Action |
|-------|--------|-------------------|
| `TransportChargeRequestSubmitted` | Transport | Validate → DemandLine or CreditNote |
| `HostelChargeRequestSubmitted` | Hostel | Validate → DemandLine or CreditNote |
| `StoreSaleRequested` | Inventory | Demand or Collection per policy |
| `StoreReturnAccepted` | Inventory | CreditNote request |
| `ExamFeeAssessmentRequested` | Exams | DemandLine |
| `LibraryFineRequested` | Library | FineAssessment → DemandLine |
| `StaffWardEligibilityGranted` | HR/Payroll | ConcessionGrant |
| `StaffWardEligibilityRevoked` | HR/Payroll | Revoke/modify forward concessions |
| `PayrollFeeDeductionNettingPosted` | Payroll | Netting adjustment (not gross collection) |
| `EnrollmentConfirmed` | Admissions | Open account, generate demands |
| `CommitmentRecorded` | CRM | CommitmentLock |

### 24.2 Student Receivables → Downstream

| Event | Consumers |
|-------|-----------|
| `DemandPosted` / `CollectionPosted` | Clearance (reevaluate), GL (accrual/cash), Portal |
| `StudentGateBlocked` / `Cleared` | Certificates, Report Cards, Exams, Learning, Transport Pass, Hostel Mess |
| `ExitSettlementCompleted` | Certificates, Alumni status, Deposits |
| `SessionCloseCompleted` | Period Close, GL lock |
| `RefundConfirmed` | Cash & Bank, GL, Portal |
| `InterCampusTransferCompleted` | Inter-Campus due-to/due-from, GL |

### 24.3 Audit (Synchronous Requirement)

Every balance-affecting event MUST emit `AuditRecordAppended` **before** event is considered committed (fail-closed).

---

## 25. Value Objects — Global Catalog

| Value Object | Description |
|--------------|-------------|
| **Money** | Decimal amount + ISO currency; paise precision INR |
| **PostingDimensions** | TenantId, CampusId, AcademicSessionId, FinancialYearId |
| **DocumentReference** | Unique business identifier per series |
| **DocumentState** | Draft, PendingApproval, Posted, Reversed, Voided, Expired |
| **IncomeClassification** | Revenue/liability/pass-through/etc. |
| **FeeHeadCode** | Stable catalog code |
| **StructureVersion** | Immutable published version id |
| **DueDate** | Calendar due date with grace policy ref |
| **AllocationPriority** | Ordered fee head list |
| **PaymentMode** | Tender type |
| **PaymentInstrumentDetails** | Cheque, UTR, gateway txn |
| **PayerIdentity** | Name, relation, bank mask |
| **ConcessionTerms** | %, fixed, heads, validity window |
| **ReasonCode** | Standard adjustment/dispute codes |
| **ApprovalChainReference** | Maker-checker chain ids |
| **VerificationCode** | Receipt/certificate public validation |
| **MerchantIdentity** | Legal collector + MID |
| **IntegrationSourceReference** | Module, external id, actor |
| **OutstandingSnapshot** | Derived balances by head/aging |
| **ClearanceResult** | Gate, status, blocked amount, override ref |
| **ProRataFraction** | Computed ratio + rounding adjustment |
| **PassThroughRemittanceBalance** | Agency obligation not revenue |
| **DueToDueFromPair** | Inter-campus consolidation pair |
| **PeriodLockToken** | Session/FY/GST close marker |
| **ComplianceAnomalyType** | Zero-net admission, waiver pattern, etc. |
| **RTEReimbursementVariance** | Govt grant vs parent co-pay delta |

Value objects are **immutable** and **compared by value**.

---

## 26. Simulation vs Production (Cross-Cutting Model)

**OperationalMode** value object: `Production | Simulation`

- Simulation aggregates (projected demands, rollover impact) MUST be labeled **SimulationProjection** — separate from StudentFinancialAccount posted state.  
- **SimulationModeGuard** domain policy prevents Production document types in simulation context.

---

## 27. Consistency Model

| Interaction | Consistency |
|-------------|-------------|
| Collection + Allocation + Receipt + Audit | **Strong** (single business transaction) |
| Audit append before post | **Strong** (fail-closed) |
| ChargeRequest → DemandPosted | **Eventual** (seconds); idempotent by source ref |
| Receivables → Gate reevaluation | **Eventual** (near real-time) |
| Receivables → GL export | **Eventual** (batch) |
| Inter-campus accept | **Strong** within transfer aggregate |
| Clearance read | **Snapshot** or latest event stream |

---

## 28. Extensibility Principles (10-Year Survival)

1. **New fee heads** — Add in Fee Catalog; map in COA; no change to StudentFinancialAccount structure.  
2. **New modules (e.g., Canteen Wallet)** — Publish ChargeRequest aggregate + Clearance gate consumer; do not embed in Receivables core.  
3. **New payment modes** — Extend PaymentMode VO + Cash & Bank handlers; AllocationEngine unchanged.  
4. **New statutory regime** — New PolicyPack + StatutoryRegisterSnapshot types; core Money/Document unchanged.  
5. **Multi-currency (future)** — Extend Money VO; AccountingPolicyPack adds FX rules; INR remains default kernel.  
6. **External ERP change** — ACL in External Accounting only; domain events stable.  
7. **Pass-through agencies** — New FeeHead classification + PassThroughRemittanceObligation; never alter operating revenue aggregates.

---

## 29. Anti-Patterns Forbidden by Domain Model

- Transport/Hostel/Inventory posting directly to student balance **without ChargeRequest aggregate**.  
- Certificates storing manual fee amounts as source of truth.  
- Clearance context mutating DemandLine.  
- SaaS SubscriptionPayment applied to student dues.  
- VendorInvoice netting student receivable without RefundCase/Sponsor workflow.  
- Deleting Posted FinancialDocument.  
- Single shared mutable “StudentBalance” table/entity outside StudentFinancialAccount aggregate.  
- Cross-tenant reference on any aggregate root.

---

## 30. Document Control

**Version:** 1.0  
**Date:** 2026-06-27  
**Status:** Production-Ready  
**Derived From:** BRD-FIN-ACADEMYOS-002 | BRULES-FIN-ACADEMYOS-001  
**Next Artifacts (out of scope here):** Application services map, integration contract specs, physical data model

**Approval Signatures (Pending):** Chief Domain Architect | Trust CFO | Product Owner | Engineering Lead

---

*End of Domain Model Document*
