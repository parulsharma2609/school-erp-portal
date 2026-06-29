# AcademyOS Financial ERP — Business Rules Document

**Document ID:** BRULES-FIN-ACADEMYOS-001  
**Version:** 1.0  
**Status:** Production-Ready  
**Derived From:** BRD-FIN-ACADEMYOS-002 (v2.0, Approved)  
**Product:** AcademyOS — Financial ERP Module  
**Audience:** Product, Finance, Compliance, QA, Engineering (rule traceability only)

---

## 0. Document Purpose and Conventions

### 0.1 Purpose

This document defines **immutable business rules** governing AcademyOS Financial ERP. Every rule is derived from the approved BRD v2.0 and expresses **what must always be true** in production financial operations.

Rules are **implementation-independent**. They do not prescribe databases, APIs, user interfaces, or code.

### 0.2 Rule Notation

Each rule has:

- **Rule ID** — Unique identifier (prefix indicates domain).
- **Rule Statement** — Mandatory business truth using **MUST**, **MUST NOT**, **SHALL**, or **MAY ONLY**.
- **Trace** — BRD reference(s) where applicable.

**Severity:**

- **INVIOLABLE** — Cannot be overridden by configuration or role except where rule explicitly permits break-glass.
- **CONFIGURABLE** — Tenant/campus may configure parameters; rule structure cannot be disabled.
- **POLICY-GATED** — Behavior depends on tenant policy pack; default defined in rule.

### 0.3 Rule Precedence

When rules conflict, apply in this order (highest first):

1. **Legal Hold** and statutory compliance blocks  
2. **INVIOLABLE** immutability and audit fail-closed rules  
3. **Period Close** locks (session, FY, GST)  
4. **Segregation of Duties** and maker-checker rules  
5. **CONFIGURABLE** tenant policy  
6. **Operational convenience** (lowest)

### 0.4 Production Mode vs Simulation Mode

**BR-MODE-001 (INVIOLABLE):** Production Mode and Simulation Mode are mutually exclusive operational states for a tenant/campus financial context.

**BR-MODE-002 (INVIOLABLE):** Simulation Mode MUST NOT create production receipts, production credit/debit notes, production refunds, or production certificates.

**BR-MODE-003 (INVIOLABLE):** Exiting Simulation Mode MUST require dual confirmation and an audit entry before Production Mode resumes.

**BR-MODE-004 (INVIOLABLE):** SaaS platform subscription billing MUST NOT read from or write to school student financial records.

---

## 1. Global Immutable Principles

**BR-GLOBAL-001 (INVIOLABLE):** Every posted financial document MUST be immutable. Correction MUST occur only by posting a reversing document or a linked adjustment document. Hard deletion of posted financial documents is forbidden.

**BR-GLOBAL-002 (INVIOLABLE):** Every financial state change MUST produce an audit record before the change is considered effective. If audit recording fails, the change MUST NOT take effect.

**BR-GLOBAL-003 (INVIOLABLE):** Every financial transaction MUST carry tenant identity. Cross-tenant financial reads or writes are forbidden except platform break-glass audited separately.

**BR-GLOBAL-004 (INVIOLABLE):** Every applicable financial transaction MUST carry campus identity. Campus-less financial posting in Production Mode is forbidden.

**BR-GLOBAL-005 (INVIOLABLE):** Every financial transaction MUST carry academic session identity and financial year identity.

**BR-GLOBAL-006 (INVIOLABLE):** Monetary amounts MUST be recorded to paise precision in INR unless a future policy pack explicitly enables another currency.

**BR-GLOBAL-007 (INVIOLABLE):** Donation balances and fee receivable balances MUST NOT be cross-applied under any circumstance.

**BR-GLOBAL-008 (INVIOLABLE):** Pass-through and agency collections MUST NOT be reported as unrestricted operating revenue.

**BR-GLOBAL-009 (CONFIGURABLE):** Tenant policy packs MAY define aided/unaided, franchise, RTE, and board-specific parameters but MUST NOT disable INVIOLABLE rules.

**BR-GLOBAL-010 (INVIOLABLE):** Students with posted financial activity MUST NOT be hard-deleted.

---

## 2. Financial Document Lifecycle

### 2.1 Document Types

Valid production financial document families:

- Demand (Assessment)  
- Collection (Payment)  
- Receipt  
- Credit Note  
- Debit Note  
- Refund  
- Waiver  
- Write-off  
- Recovery  
- Fine Assessment  
- Suspense Entry  
- Inter-Campus Transfer Entry  
- Gate Override Authorization  
- Opening Balance Import Batch  
- Shift Close Record  
- Reconciliation Sign-off Record  

### 2.2 Lifecycle States

**BR-DOC-001 (INVIOLABLE):** A financial document MUST progress through defined states only. Allowed primary states: **Draft**, **Pending Approval**, **Posted**, **Reversed**, **Voided** (same-day receipt only), **Expired** (authorization/override only).

**BR-DOC-002 (INVIOLABLE):** Only **Posted** documents affect balances, clearance, gates, certificates, and statutory registers.

**BR-DOC-003 (INVIOLABLE):** **Draft** documents MUST NOT affect balances, gates, or clearance.

**BR-DOC-004 (INVIOLABLE):** **Pending Approval** documents MUST NOT affect balances until approved and posted.

**BR-DOC-005 (INVIOLABLE):** **Reversed** documents MUST retain original reference and MUST NOT be deleted.

**BR-DOC-006 (INVIOLABLE):** **Voided** receipts MAY exist only for same-calendar-day production receipts and MUST create a full reversal entry, not deletion.

**BR-DOC-007 (INVIOLABLE):** Posted documents MUST NOT return to Draft.

**BR-DOC-008 (INVIOLABLE):** Every document MUST have a unique document reference within its tenant, campus, series, and document family context.

**BR-DOC-009 (INVIOLABLE):** Every posted document MUST record: creator, poster (if different), posting timestamp, campus, session, financial year, and source (manual, structure, import, integration).

**BR-DOC-010 (CONFIGURABLE):** Closed session, closed campus period, closed financial year, or closed GST period MUST block new posting to that period except via approved period reopen or current-period adjustment policy.

**BR-DOC-011 (INVIOLABLE):** Statutory documents (receipt, tax invoice, credit note where applicable) MUST NOT be issued in Production Mode unless campus statutory template validation passes.

**BR-DOC-012 (INVIOLABLE):** Certificate-linked financial attestations MUST trace to one or more posted underlying transaction references.

---

## 3. Charges (Fee Heads and Charge Definitions)

**BR-CHG-001 (INVIOLABLE):** A charge MUST map to exactly one active fee head at time of assessment or collection.

**BR-CHG-002 (INVIOLABLE):** Every fee head MUST have exactly one income classification: operating revenue, deferred revenue, liability/deposit, fine/penalty, pass-through/agency, restricted fund, or store sale.

**BR-CHG-003 (INVIOLABLE):** Security Deposit and Caution Money fee heads MUST be classified as liability/deposit until forfeiture or application per policy.

**BR-CHG-004 (INVIOLABLE):** Pass-through/agency fee heads MUST be classified separately from operating revenue fee heads.

**BR-CHG-005 (INVIOLABLE):** Building Fund and Corpus Fund fee heads MUST NOT be reported interchangeably with Development Fee even if bundled in a structure.

**BR-CHG-006 (CONFIGURABLE):** A fee head MAY be inactive for new assessments but MUST remain readable for historical posted documents.

**BR-CHG-007 (CONFIGURABLE):** Fee head applicability MUST be evaluable by campus, class, stream, session, and student category before demand generation.

**BR-CHG-008 (INVIOLABLE):** Misc Charges MUST require a catalog sub-type and reason narrative at assessment or collection.

**BR-CHG-009 (CONFIGURABLE):** Each fee head MUST define whether it participates in: allocation priority, Fee Paid certificate, TC clearance checklist, and report card hold evaluation.

**BR-CHG-010 (INVIOLABLE):** Library membership charges and Library Fee head MUST remain distinct from Library Fine head.

**BR-CHG-011 (CONFIGURABLE):** Mandatory-for-enrollment fee heads MUST block enrollment confirmation until satisfied per tenant policy.

**BR-CHG-012 (INVIOLABLE):** Inactive or unapproved fee structures MUST NOT generate new demands.

---

## 4. Demand Generation

**BR-DEM-001 (INVIOLABLE):** A demand MUST NOT be posted unless sourced from: published fee structure, approved manual/ad-hoc request, approved opening balance import, or authenticated integration charge request.

**BR-DEM-002 (INVIOLABLE):** Every demand line MUST contain gross amount, concession amount, net amount, due date, fee head, student, campus, and session.

**BR-DEM-003 (INVIOLABLE):** Net demand amount MUST equal gross minus concession for each line.

**BR-DEM-004 (INVIOLABLE):** Demand generation for a given structure version and student cohort MUST be idempotent unless an approved regeneration action is recorded.

**BR-DEM-005 (INVIOLABLE):** Canceling an uncollected demand MUST occur via credit note, not deletion.

**BR-DEM-006 (CONFIGURABLE):** Mid-session admission MUST generate demands using tenant pro-rata policy per fee head.

**BR-DEM-007 (CONFIGURABLE):** Mid-session withdrawal MUST stop future demand generation and MAY generate credit per policy.

**BR-DEM-008 (INVIOLABLE):** RTE/EWS demand generation MUST validate prohibited heads and fee caps before posting. Violations MUST be blocked or escalated; silent override is forbidden.

**BR-DEM-009 (INVIOLABLE):** Integration-originated demands (Transport, Hostel, Library, Inventory, Exam) MUST include authenticated source identity and external reference. Silent integration posting is forbidden.

**BR-DEM-010 (CONFIGURABLE):** Manual/ad-hoc demands above configured threshold MUST require approval before posting.

**BR-DEM-011 (INVIOLABLE):** Opening balance import MUST NOT become effective without dual-control sign-off and batch total validation.

**BR-DEM-012 (CONFIGURABLE):** Installment schedules MUST generate due dates from published structure templates unless an approved reschedule exists.

**BR-DEM-013 (CONFIGURABLE):** Grace period MUST delay late fine assessment until grace expiry.

**BR-DEM-014 (INVIOLABLE):** A disputed demand line MUST NOT be deleted; dispute status MUST pause enforcement on disputed amount only.

**BR-DEM-015 (CONFIGURABLE):** Regulated-school policy packs MUST enforce published fee caps by class/category where configured.

**BR-DEM-016 (INVIOLABLE):** Waitlisted students MUST NOT receive tuition demands until admission confirmation is posted in Admissions workflow.

**BR-DEM-017 (CONFIGURABLE):** Alumni financial accounts MUST NOT receive regular tuition demands; only exit-related or certificate/transcript charges are permitted.

---

## 5. Payment Collection

**BR-COL-001 (INVIOLABLE):** A production collection MUST NOT be posted without full allocation to one or more open demand lines or approved advance bucket within the same student session account, except entries posted explicitly to suspense under unidentified-payment rules.

**BR-COL-002 (INVIOLABLE):** Collection amount MUST equal sum of allocation lines plus any explicitly declared advance amount within the same posting transaction.

**BR-COL-003 (CONFIGURABLE):** Supported payment modes MUST include at minimum: cash, cheque, DD, NEFT/RTGS/IMPS, UPI, card, online gateway, and advance adjustment. Additional modes MAY be enabled by policy.

**BR-COL-004 (INVIOLABLE):** Cheque and DD collections MUST remain in pending-clearance state until cleared or bounced.

**BR-COL-005 (INVIOLABLE):** Cheque bounce MUST reverse prior allocation, reinstate demand, and MAY assess bounce charge per policy in the same workflow.

**BR-COL-006 (INVIOLABLE):** Online gateway success without successful allocation MUST post to suspense, not to student receipt, until resolved.

**BR-COL-007 (INVIOLABLE):** Duplicate gateway settlement for the same gateway reference MUST NOT create duplicate student allocation.

**BR-COL-008 (CONFIGURABLE):** Split tender on one receipt MUST declare each mode and amount; total MUST equal receipt amount.

**BR-COL-009 (INVIOLABLE):** Every collection line MUST attribute to an individual authenticated cashier user. Shared anonymous cashier attribution is forbidden.

**BR-COL-010 (CONFIGURABLE):** Counter discount at collection MUST NOT exceed per-transaction or aggregate user limits without supervisor approval or valid concession record.

**BR-COL-011 (INVIOLABLE):** Offline queued collections MUST reconcile without duplicate receipt numbers or duplicate allocations.

**BR-COL-012 (INVIOLABLE):** Unidentified UPI/static QR credits MUST enter matching queue and MUST NOT auto-allocate without claim verification.

**BR-COL-013 (CONFIGURABLE):** Unclaimed unidentified credits MUST escalate and MAY be refunded per SLA policy.

**BR-COL-014 (INVIOLABLE):** Parent portal payment MUST bind student, session, campus, and amount before initiation; confirmation MUST NOT display success until allocation posts.

**BR-COL-015 (CONFIGURABLE):** Collection at a campus different from enrollment campus MUST require cross-campus permission and audit flag.

**BR-COL-016 (INVIOLABLE):** Legal Hold MUST block new collections except court-ordered postings with attachment.

**BR-COL-017 (CONFIGURABLE):** Payer identity on receipt MUST reflect actual payer when different from student (e.g., parent cheque, corporate sponsor).

---

## 6. Allocation

**BR-ALLOC-001 (INVIOLABLE):** Allocation MUST target open demand lines only within the same student session account unless policy explicitly permits cross-session advance rules.

**BR-ALLOC-002 (CONFIGURABLE):** Partial payment allocation MUST follow tenant-defined fee head priority order when not fully paying all open demands.

**BR-ALLOC-003 (INVIOLABLE):** Total allocations from a collection MUST NOT exceed collection amount.

**BR-ALLOC-004 (INVIOLABLE):** Allocation to pass-through heads MUST NOT change pass-through liability classification to operating revenue.

**BR-ALLOC-005 (CONFIGURABLE):** Overpayment after full allocation MUST create advance credit on the session account automatically.

**BR-ALLOC-006 (CONFIGURABLE):** Advance credit MUST auto-apply to future demands only according to tenant policy.

**BR-ALLOC-007 (INVIOLABLE):** Transfer of payment from one student account to another MUST use formal transfer workflow with audit; silent reallocation is forbidden.

**BR-ALLOC-008 (CONFIGURABLE):** Concurrent session accounts MUST require explicit session selection or deterministic default before online allocation.

**BR-ALLOC-009 (INVIOLABLE):** Allocation against disputed demand amount MUST NOT occur while dispute is open on that amount.

**BR-ALLOC-010 (CONFIGURABLE):** Recovery bucket balances MUST be allocatable separately from current session demands per gate and policy priority.

---

## 7. Receipts

**BR-RCP-001 (INVIOLABLE):** A production receipt MUST be issued for every posted collection except internal advance-only transfers explicitly configured as non-receipt events.

**BR-RCP-002 (INVIOLABLE):** Receipt numbers MUST be unique within campus, series, and session context.

**BR-RCP-003 (INVIOLABLE):** Receipt number gaps MUST be detectable and reportable.

**BR-RCP-004 (INVIOLABLE):** Receipt MUST display statutory fields, collecting legal entity, student identity, session, campus, head-wise breakup, concessions applied, amount received, and remaining outstanding.

**BR-RCP-005 (INVIOLABLE):** Receipt MUST include verification code, QR, or digital signing feature for third-party validation.

**BR-RCP-006 (INVIOLABLE):** Receipt reprint MUST log user, timestamp, and reason and MUST mark output as DUPLICATE.

**BR-RCP-007 (CONFIGURABLE):** Excessive receipt reprints MUST trigger alert per threshold.

**BR-RCP-008 (INVIOLABLE):** Same-day void MUST create reversal and MUST NOT delete original receipt record.

**BR-RCP-009 (INVIOLABLE):** Void receipt MUST require supervisor approval and MFA step-up.

**BR-RCP-010 (INVIOLABLE):** Fee receipts MUST NOT imply 80G donation eligibility.

---

## 8. Refunds

**BR-REF-001 (INVIOLABLE):** Refund MUST NOT exceed eligible credit balance plus refundable deposit minus outstanding dues unless approved write-off is posted in same workflow.

**BR-REF-002 (INVIOLABLE):** Refund workflow MUST follow: Request → Verify → Approve → Pay → Confirm with bank reference.

**BR-REF-003 (INVIOLABLE):** Refund approval above threshold MUST use maker-checker and MFA.

**BR-REF-004 (INVIOLABLE):** Refund to third party MUST require authorization attachment.

**BR-REF-005 (INVIOLABLE):** Refund to bank account different from original payer MUST require additional approval and bank proof.

**BR-REF-006 (INVIOLABLE):** Posted refund MUST reference original collection or advance source where identifiable.

**BR-REF-007 (CONFIGURABLE):** Exit settlement refund MUST settle all session heads, deposits, and recovery bucket per policy before alumni transition.

**BR-REF-008 (INVIOLABLE):** Legal Hold MUST block refunds except court-ordered refunds with attachment.

**BR-REF-009 (CONFIGURABLE):** Event cancellation bulk refund MAY be credit-only or refund-to-original-mode per tenant policy.

**BR-REF-010 (INVIOLABLE):** Gateway duplicate refund MUST reference duplicate gateway transaction identity.

---

## 9. Credit Notes

**BR-CN-001 (INVIOLABLE):** Credit note MUST reduce previously posted demand or correct overcharge. It MUST NOT act as undeclared waiver substitute without waiver classification when policy requires.

**BR-CN-002 (INVIOLABLE):** Credit note MUST be immutable once posted; correction MUST use reversing credit note or offsetting debit note.

**BR-CN-003 (INVIOLABLE):** Credit note MUST reference the demand line or receipt line it adjusts where applicable.

**BR-CN-004 (CONFIGURABLE):** GST credit notes MUST respect statutory time limits and tax period rules configured in policy pack.

**BR-CN-005 (INVIOLABLE):** Demand cancellation before any collection MUST use credit note, not deletion.

**BR-CN-006 (CONFIGURABLE):** Pro-rata withdrawal credits MUST post as credit notes with effective date and reason code.

**BR-CN-007 (INVIOLABLE):** Bulk event cancellation MUST post traceable batch credit notes or batch refund workflow; silent balance adjustment is forbidden.

---

## 10. Debit Notes

**BR-DN-001 (INVIOLABLE):** Debit note MUST increase assessed amount after original demand posted.

**BR-DN-002 (INVIOLABLE):** Debit note MUST be immutable once posted; correction MUST use reversal.

**BR-DN-003 (CONFIGURABLE):** Manual/ad-hoc debit note above threshold MUST require approval before posting.

**BR-DN-004 (INVIOLABLE):** Library lost book, hostel damage, misc charges, and integration penalties MUST enter via debit note or approved fine assessment workflow, not silent balance increase.

**BR-DN-005 (INVIOLABLE):** Debit note MUST NOT duplicate charge for same incident already posted via another document (e.g., inventory write-off and hostel damage).

**BR-DN-006 (CONFIGURABLE):** Late board registration penalty MUST use fine or debit note head per policy.

---

## 11. Discounts

**BR-DISC-001 (CONFIGURABLE):** Discounts at structure stage MUST be recorded as concession on demand, not undocumented receipt discount.

**BR-DISC-002 (INVIOLABLE):** Counter discount MUST NOT exceed configured limits without supervisor approval or valid concession.

**BR-DISC-003 (CONFIGURABLE):** Early payment discount MUST apply only within declared window and MUST respect net floor with stacked concessions.

**BR-DISC-004 (INVIOLABLE):** Total discount across stacked concessions and discounts MUST NOT reduce net demand below zero for any line.

**BR-DISC-005 (INVIOLABLE):** Total stacked concessions MUST NOT exceed 100% of applicable gross demand before fines.

**BR-DISC-006 (CONFIGURABLE):** Sibling discount MUST validate sibling relationship within tenant, including cross-campus siblings where policy enabled.

**BR-DISC-007 (CONFIGURABLE):** Staff ward discount MUST auto-revoke on employee separation effective date per policy (immediate or month-end).

---

## 12. Scholarships and Concessions

**BR-SCH-001 (INVIOLABLE):** Every concession MUST have type, approver, validity period, and affected fee heads before affecting demands.

**BR-SCH-002 (INVIOLABLE):** Means-based and RTE concessions above threshold MUST have mandatory attachment on file before posting.

**BR-SCH-003 (CONFIGURABLE):** Concession MAY be percentage, fixed amount, or full head waiver.

**BR-SCH-004 (INVIOLABLE):** Concession applied after partial payment MUST adjust remaining installments only; collected amounts MUST NOT be silently altered.

**BR-SCH-005 (CONFIGURABLE):** Scholarship revocation mid-session MUST adjust forward installments per policy and MUST NOT auto-alter posted receipts without refund/credit workflow.

**BR-SCH-006 (INVIOLABLE):** CRM/Admissions binding fee commitment MUST convert to locked concession/commitment record before enrollment confirmation. Variance MUST require approval.

**BR-SCH-007 (CONFIGURABLE):** RTE seat register and reimbursement records MUST reconcile parent co-pay, waiver, and government reimbursement variances.

**BR-SCH-008 (INVIOLABLE):** External trust scholarship grant MUST allocate to student heads without creating duplicate concession stacking beyond net floor.

**BR-SCH-009 (CONFIGURABLE):** Management quota or zero-net admission MUST generate compliance anomaly flag for review.

**BR-SCH-010 (CONFIGURABLE):** Session rollover MUST re-validate multi-session concessions or expire them per policy.

---

## 13. Waivers

**BR-WVE-001 (INVIOLABLE):** Waiver MUST reduce assessed outstanding and MUST be classified separately from structure concession and counter discount.

**BR-WVE-002 (INVIOLABLE):** Waiver above threshold MUST use maker-checker approval and MFA.

**BR-WVE-003 (CONFIGURABLE):** Waiver MUST use mandatory reason code; narrative MUST be required above higher threshold.

**BR-WVE-004 (CONFIGURABLE):** Aggregate daily waiver limit per user MUST be enforced.

**BR-WVE-005 (INVIOLABLE):** Waiver MUST NOT bypass certificate clearance rules unless temporary gate override is posted with expiry and attachment.

**BR-WVE-006 (INVIOLABLE):** Batch waiver MUST use four-eyes approval.

**BR-WVE-007 (INVIOLABLE):** Legal Hold MUST block waivers except court-ordered waiver with attachment.

**BR-WVE-008 (CONFIGURABLE):** Repeated fine waiver by same user MUST trigger anomaly report.

---

## 14. Fines

**BR-FIN-001 (CONFIGURABLE):** Late fine MUST assess only after grace period expiry unless manual assessment explicitly approved.

**BR-FIN-002 (CONFIGURABLE):** Late fine calculation MUST follow tenant rule: per day, flat, percentage, tiered, with maximum cap.

**BR-FIN-003 (CONFIGURABLE):** Late fine MUST NOT compound on itself unless explicitly enabled.

**BR-FIN-004 (CONFIGURABLE):** Late fine recognition MAY follow accrual or cash basis per tenant accounting policy.

**BR-FIN-005 (INVIOLABLE):** Late fine waiver MUST require approval above threshold.

**BR-FIN-006 (INVIOLABLE):** Library fine MUST originate from Library module charge request with bibliographic reference.

**BR-FIN-007 (INVIOLABLE):** Lost book total charge MUST NOT exceed configured maximum and MUST NOT duplicate inventory write-off recovery.

**BR-FIN-008 (CONFIGURABLE):** RTE, staff ward, or other categories MAY be exempt from specific fine heads per policy.

**BR-FIN-009 (CONFIGURABLE):** Calendar exception events MAY abate late fines or trigger pro-rata credits per approved batch action.

---

## 15. Write-offs

**BR-WO-001 (INVIOLABLE):** Write-off MUST be used only after documented recovery exhaustion per approval chain.

**BR-WO-002 (INVIOLABLE):** Write-off MUST NOT delete demand history; it MUST post as immutable adjustment classification.

**BR-WO-003 (INVIOLABLE):** Write-off approval MUST use maker-checker and MFA above threshold.

**BR-WO-004 (CONFIGURABLE):** Written-off student account MUST transition to Written Off status and remain readable indefinitely.

**BR-WO-005 (INVIOLABLE):** Write-off MUST NOT be used to bypass refund due to parent except when approved bad debt policy explicitly applies.

---

## 16. Recoveries

**BR-REC-001 (INVIOLABLE):** Recovery against previously written-off balance MUST post as recovery classification linked to original write-off reference.

**BR-REC-002 (INVIOLABLE):** Recovery MUST NOT recognize duplicate income beyond original written-off amount cumulative total unless policy defines interest/penalty separately.

**BR-REC-003 (CONFIGURABLE):** Recovery bucket from prior sessions MUST remain identifiable separately from current session outstanding.

**BR-REC-004 (CONFIGURABLE):** Recovery collection MAY occur in later session or financial year; posting MUST preserve original write-off linkage.

**BR-REC-005 (CONFIGURABLE):** Gate evaluation MUST declare whether recovery bucket or current session dues take priority when both exist.

---

## 17. Session Rollover and Student Promotion

**BR-ROLL-001 (INVIOLABLE):** Session rollover MUST NOT commit unless pre-rollover checklist passes or documented audited override exists.

**BR-ROLL-002 (INVIOLABLE):** Pre-rollover checklist MUST include: campus close readiness, bank reconciliation status, no unallocated production collections, suspense cleared or carried, in-transit cleared or carried, gateway settlements reconciled.

**BR-ROLL-003 (INVIOLABLE):** Promotion MUST close prior session financial account for operational posting and open new session account.

**BR-ROLL-004 (CONFIGURABLE):** Carry-forward MUST support outstanding, advance, deposit, concession re-validation, and recovery bucket per policy.

**BR-ROLL-005 (INVIOLABLE):** Alumni transition MUST complete exit settlement before alumni financial status.

**BR-ROLL-006 (CONFIGURABLE):** Detained/repeat-year student MUST receive new session demands; prior dues MUST route to recovery bucket unless fully settled.

**BR-ROLL-007 (CONFIGURABLE):** Mid-session promotion MUST split demands pro-rata between old and new class structures.

**BR-ROLL-008 (CONFIGURABLE):** Simulation dry-run MUST be available before rollover commit and MUST NOT affect production balances.

**BR-ROLL-009 (INVIOLABLE):** Closed session MUST be read-only except via approved period reopen or current-session adjustment policy.

**BR-ROLL-010 (CONFIGURABLE):** Concurrent sessions (e.g., summer school) MUST maintain isolated session accounts.

---

## 18. Financial Year Close and Dual Close

**BR-FYC-001 (INVIOLABLE):** Academic Session Close, Financial Year Close, and GST Return Period Close MUST be distinct controlled events with separate sign-offs.

**BR-FYC-002 (INVIOLABLE):** Session close MUST be blocked while active gate overrides exist unless override revoked or converted to approved clearance.

**BR-FYC-003 (INVIOLABLE):** Session close MUST be blocked or held while undeposited cash, overdue uncleared cheques, unresolved gateway settlements, unresolved suspense/unidentified credits, or unaccepted inter-campus in-transit balances remain, except audited override.

**BR-FYC-004 (CONFIGURABLE):** Financial Year Close MUST NOT complete until all in-scope sessions for that FY reach required close state or documented exception.

**BR-FYC-005 (INVIOLABLE):** GST Return Period Close MUST be blocked if taxable document mismatches or unresolved statutory credit note issues remain.

**BR-FYC-006 (INVIOLABLE):** Period reopen MUST require trust CFO or campus head approval, MFA, reason code, restatement flag on exported reports, and audit entry.

**BR-FYC-007 (CONFIGURABLE):** Business date for online payments near FY/session boundary MUST follow tenant cutoff timestamp rule.

**BR-FYC-008 (INVIOLABLE):** GL export batch for a closed period MUST NOT be altered; corrections MUST export in later period unless period reopen approved.

**BR-FYC-009 (CONFIGURABLE):** Campus-level close MUST precede tenant consolidated close unless documented group exception.

---

## 19. Multi-Campus Rules

**BR-CMP-001 (INVIOLABLE):** Every production financial posting MUST identify exactly one posting campus.

**BR-CMP-002 (CONFIGURABLE):** User financial permissions MUST be enforceable per campus scope.

**BR-CMP-003 (INVIOLABLE):** Inter-campus student transfer MUST freeze new demands at source, compute net balance, and create in-transit entry until destination action.

**BR-CMP-004 (INVIOLABLE):** Destination campus MUST accept, reject, or partially accept in-transit transfer. Rejected amounts MUST return to source with audit.

**BR-CMP-005 (INVIOLABLE):** In-transit balance MUST NOT remain unassigned beyond configured timeout; escalation MUST occur.

**BR-CMP-006 (INVIOLABLE):** Inter-campus transfer MUST appear in due-to/due-from consolidation reporting.

**BR-CMP-007 (CONFIGURABLE):** Single GSTIN multi-campus operations MUST capture place-of-supply and campus address on taxable documents.

**BR-CMP-008 (INVIOLABLE):** Campus permanent closure MUST trigger student migration, deposit liability transfer, receipt series retirement, and final campus close workflow.

**BR-CMP-009 (CONFIGURABLE):** Franchise/revenue-share campuses MUST support revenue attribution reporting without mixing cash controls.

**BR-CMP-010 (INVIOLABLE):** Consolidated tenant reports MUST be derivable from campus sub-ledgers without manual external adjustment.

---

## 20. Multi-Tenant Rules

**BR-TEN-001 (INVIOLABLE):** Tenant financial data MUST be isolated. Cross-tenant balance impact is forbidden.

**BR-TEN-002 (INVIOLABLE):** Demand generation MUST NOT begin until tenant minimum finance setup is complete: campus, active session, approved fee catalog, bank/cash counter, gateway identity, statutory templates.

**BR-TEN-003 (INVIOLABLE):** Payment gateway merchant identity and legal collecting entity MUST be explicit per tenant/campus configuration on every receipt and settlement report.

**BR-TEN-004 (INVIOLABLE):** Tenant SaaS suspension MUST NOT modify student fee balances or posted history.

**BR-TEN-005 (INVIOLABLE):** Sandbox/demo tenants MUST NOT use production receipt series, live gateway credentials, or production GL export targets.

**BR-TEN-006 (INVIOLABLE):** Platform break-glass access to tenant finance MUST be time-bound, dual-approved, tenant-notified per policy, and logged in separate platform audit log.

**BR-TEN-007 (INVIOLABLE):** Tenant acquisition or merger MUST preserve legacy receipt references and opening balance traceability.

**BR-TEN-008 (INVIOLABLE):** Cross-tenant reporting for school finance MUST NOT occur at platform layer except explicitly authorized aggregate analytics without PII leakage.

---

## 21. Payroll and HR Interaction

**BR-PAY-001 (INVIOLABLE):** Staff ward concession MUST link to active employee record from HR.

**BR-PAY-002 (INVIOLABLE):** Staff ward concession MUST auto-revoke on employee separation effective date per policy.

**BR-PAY-003 (INVIOLABLE):** Salary deduction for staff child fees MUST post as netting adjustment and MUST NOT double-count as gross cash collection in trust reports.

**BR-PAY-004 (INVIOLABLE):** Payroll termination settlement that deducts child fees MUST coordinate with refund and outstanding rules to prevent double recovery.

**BR-PAY-005 (CONFIGURABLE):** NBFC/EMI disbursement to school MUST post as sponsor/payer collection with student liability reconciliation.

**BR-PAY-006 (INVIOLABLE):** HR module MUST NOT silently post student fee demands; it MAY only trigger approved charge requests or concession changes.

---

## 22. Vendor and Procurement Interaction

**BR-VEN-001 (INVIOLABLE):** Accounts payable vendor invoices MUST remain separate sub-ledger from student receivables while sharing campus and FY dimensions.

**BR-VEN-002 (INVIOLABLE):** Procurement receipt of stock MUST NOT recognize student revenue until stock is sold or issued to student per policy.

**BR-VEN-003 (CONFIGURABLE):** Bulk uniform or book procurement MUST coordinate COGS timing with student demand and inventory issue events.

**BR-VEN-004 (INVIOLABLE):** Vendor payments MUST NOT settle student fee balances except via explicit approved sponsor/refund workflow.

**BR-VEN-005 (CONFIGURABLE):** Transport operator payables MUST remain distinguishable from student transport fee receivables in pass-through reporting.

---

## 23. Inventory Interaction

**BR-INV-001 (INVIOLABLE):** Inventory module owns stock quantity; Financial ERP owns receivable, receipt, and revenue recognition timing.

**BR-INV-002 (INVIOLABLE):** Store sale to student MUST post receivable or cash per item policy before or simultaneously with issue event per accrual policy.

**BR-INV-003 (INVIOLABLE):** Free issue of inventory to student MUST require linked concession or scholarship authorization.

**BR-INV-004 (CONFIGURABLE):** Returns and size exchanges MUST adjust financial records via credit note linked to inventory return status.

**BR-INV-005 (INVIOLABLE):** Stock-out after fee collected MUST trigger fulfillment backlog or refund/credit workflow; silent undelivered revenue is forbidden in accrual mode.

**BR-INV-006 (CONFIGURABLE):** Free issue quantity caps and audit sampling MUST be enforceable per policy.

**BR-INV-007 (INVIOLABLE):** Inventory write-off MUST NOT duplicate financial charge for same item incident already billed via debit note or fine.

---

## 24. Audit Rules

**BR-AUD-001 (INVIOLABLE):** Every financial state change MUST write an audit record containing: timestamp, user, role, campus, session, FY, action, entity reference, before/after values, reason code, approval chain IDs, and source IP/device where available.

**BR-AUD-002 (INVIOLABLE):** Audit records MUST be tamper-evident and MUST NOT be editable or deletable.

**BR-AUD-003 (INVIOLABLE):** Audit write failure MUST abort the financial state change.

**BR-AUD-004 (INVIOLABLE):** Audit retention MUST be at least ten years unless legal hold extends longer.

**BR-AUD-005 (INVIOLABLE):** Bulk operations MUST log batch identifier and per-entity outcome.

**BR-AUD-006 (INVIOLABLE):** Partial bulk failure MUST produce reconciliation report before period close sign-off.

**BR-AUD-007 (INVIOLABLE):** Integration events MUST log source system, user, and external reference.

**BR-AUD-008 (INVIOLABLE):** Platform audit log and tenant audit log MUST remain separate domains.

**BR-AUD-009 (CONFIGURABLE):** External auditor access MUST be read-only, time-bound, masked, watermarked on export, and download-logged.

**BR-AUD-010 (CONFIGURABLE):** Whistleblower submissions MUST be accepted without exposing reporter identity beyond policy-permitted compliance officers.

---

## 25. Security Rules

**BR-SEC-001 (INVIOLABLE):** Shared cashier credentials are forbidden.

**BR-SEC-002 (INVIOLABLE):** MFA step-up MUST be required for: waiver, refund, void, period reopen, gate override, opening balance import approval, and break-glass.

**BR-SEC-003 (INVIOLABLE):** Permission grant or revoke MUST record granter identity and timestamp.

**BR-SEC-004 (INVIOLABLE):** Break-glass elevation MUST be time-bound and MUST require post-incident review within configured days.

**BR-SEC-005 (INVIOLABLE):** Bulk export of financial PII MUST require elevated permission and MUST log download.

**BR-SEC-006 (INVIOLABLE):** Integration charge requests MUST be authenticated and protected against replay.

**BR-SEC-007 (CONFIGURABLE):** Parent portal payment pages MUST display verified tenant/campus branding elements defined by policy.

**BR-SEC-008 (INVIOLABLE):** School System Admin role MUST NOT post financial transactions.

**BR-SEC-009 (INVIOLABLE):** Platform Super Admin MUST NOT perform routine tenant financial posting.

**BR-SEC-010 (CONFIGURABLE):** DPDP-aligned consent and purpose limitation MUST govern storage and use of parent/student financial PII.

---

## 26. Approval Workflow Rules

**BR-APW-001 (INVIOLABLE):** Any action above configured amount or risk threshold MUST enter Pending Approval before posting.

**BR-APW-002 (INVIOLABLE):** Approver MUST NOT be the same identity as maker for the same transaction or batch above threshold.

**BR-APW-003 (INVIOLABLE):** Approval MUST record approver identity, timestamp, decision, and optional comment.

**BR-APW-004 (INVIOLABLE):** Rejected approval MUST leave balances unchanged.

**BR-APW-005 (CONFIGURABLE):** Fee structure publish MUST require fee fixation/board approval step where policy pack mandates.

**BR-APW-006 (CONFIGURABLE):** Installment reschedule MUST require approval distinct from concession approval.

**BR-APW-007 (CONFIGURABLE):** Gate override MUST require attachment and expiry datetime.

**BR-APW-008 (INVIOLABLE):** Period reopen MUST require higher approval tier than ordinary waiver.

**BR-APW-009 (CONFIGURABLE):** Hardship payment plan MAY be approved without waiver if reschedule record is posted.

---

## 27. Maker-Checker Rules

**BR-MC-001 (INVIOLABLE):** Maker-checker MUST apply to concession, waiver, refund, write-off, void, debit note above threshold, opening balance import, period reopen, and gate override above threshold.

**BR-MC-002 (INVIOLABLE):** Batch financial actions MUST require four-eyes approval above batch threshold.

**BR-MC-003 (INVIOLABLE):** Maker-checker violation MUST block posting in real time when toxic combination detected (assess + collect + waive by same user same day above threshold).

**BR-MC-004 (INVIOLABLE):** Same user MUST NOT collect and alone sign bank reconciliation.

**BR-MC-005 (INVIOLABLE):** Self-approval of own maker entry is forbidden above threshold even if user holds dual roles; alternate checker MUST be different identity.

**BR-MC-006 (CONFIGURABLE):** Thresholds MAY vary by campus, fee head, and role but MUST NOT be zero for INVIOLABLE action types in Production Mode.

---

## 28. Reconciliation Rules

**BR-RECON-001 (INVIOLABLE):** Daily campus collection register MUST reconcile to posted collections by mode and cashier shift.

**BR-RECON-002 (INVIOLABLE):** Bank deposit MUST reconcile to cleared collections plus documented cash-in-transit.

**BR-RECON-003 (INVIOLABLE):** Gateway settlement MUST reconcile to gateway reference and merchant identity configuration.

**BR-RECON-004 (INVIOLABLE):** Unmatched bank or gateway items MUST appear on aging report with assignee until resolved.

**BR-RECON-005 (INVIOLABLE):** Suspense balance MUST clear within configured SLA or be explicitly carried forward with audit at period close.

**BR-RECON-006 (INVIOLABLE):** Month-end reconciliation MUST have accountant and campus head sign-off before campus close completion.

**BR-RECON-007 (CONFIGURABLE):** Cheque cutoff time MUST define which collections belong to which deposit day.

**BR-RECON-008 (INVIOLABLE):** Petty cash/imprest fed from collections MUST reconcile separately from student counter register if policy enables imprest.

**BR-RECON-009 (INVIOLABLE):** Session financial trial MUST reconcile: Demand − Collection − Waiver − Write-off + Recovery = Outstanding (by head, class, campus) within rounding policy.

---

## 29. Revenue Leakage Prevention Rules

**BR-RLP-001 (INVIOLABLE):** Unallocated production collection is forbidden.

**BR-RLP-002 (INVIOLABLE):** Manual certificate amount entry in Production Mode is forbidden.

**BR-RLP-003 (INVIOLABLE):** Confirmed admission with zero or below-threshold net demand MUST generate compliance review flag.

**BR-RLP-004 (INVIOLABLE):** CRM promised discount MUST NOT apply without locked commitment or approved concession.

**BR-RLP-005 (INVIOLABLE):** Simulation Mode MUST NOT issue production financial documents.

**BR-RLP-006 (INVIOLABLE):** Gate override MUST expire automatically and reinstate gate unless converted to clearance.

**BR-RLP-007 (INVIOLABLE):** In-transit inter-campus funds MUST NOT disappear from both campuses.

**BR-RLP-008 (INVIOLABLE):** Unidentified UPI credits MUST NOT remain unallocated indefinitely without escalation.

**BR-RLP-009 (INVIOLABLE):** Receipt series gaps MUST be investigable.

**BR-RLP-010 (INVIOLABLE):** Donation-to-fee adjustment is forbidden.

**BR-RLP-011 (CONFIGURABLE):** Counter and waiver anomaly patterns MUST be reportable.

**BR-RLP-012 (INVIOLABLE):** Free inventory issue without concession linkage is forbidden.

---

## 30. Certificates Integration Rules

**BR-CERT-001 (INVIOLABLE):** Fee Paid certificate amount MUST be system-derived from posted collections minus refunds for declared session/FY scope in Production Mode.

**BR-CERT-002 (INVIOLABLE):** TC issuance MUST be blocked when TC clearance rules fail unless approved temporary override with expiry is active.

**BR-CERT-003 (CONFIGURABLE):** Migration certificate clearance rules MAY differ from TC clearance rules per tenant policy.

**BR-CERT-004 (INVIOLABLE):** Certificate issuance under expired or revoked override MUST invalidate public verification status when fee balance no longer supports prior attestation.

**BR-CERT-005 (INVIOLABLE):** Fee reversal after certificate issuance MUST trigger certificate revocation or invalidation workflow.

**BR-CERT-006 (INVIOLABLE):** Certificate financial attestation MUST trace to underlying transaction IDs.

**BR-CERT-007 (INVIOLABLE):** Legal Hold MUST block certificate issuance except court-ordered issuance with attachment.

---

## 31. Report Card Integration Rules

**BR-RC-001 (CONFIGURABLE):** Report card release MUST evaluate configured defaulter gates before release.

**BR-RC-002 (CONFIGURABLE):** Report card hold MAY evaluate all dues or mandatory heads only per tenant policy.

**BR-RC-003 (INVIOLABLE):** Gate override for report card MUST follow gate override rules with expiry and auto-reinstatement.

**BR-RC-004 (CONFIGURABLE):** Disputed amounts MUST NOT block report card if dispute policy excludes report card gate pause.

**BR-RC-005 (INVIOLABLE):** Report card module MUST NOT alter financial balances; it MAY only consume clearance evaluation result.

---

## 32. Student Promotion Rules

**BR-PROM-001 (INVIOLABLE):** Academic promotion event MUST trigger financial session rollover workflow for affected students.

**BR-PROM-002 (INVIOLABLE):** Final-class promotion to alumni MUST require exit settlement completion.

**BR-PROM-003 (CONFIGURABLE):** Detained student promotion MUST open new session account and MUST place uncleared prior session dues into recovery bucket unless fully settled.

**BR-PROM-004 (CONFIGURABLE):** Mid-session promotion MUST adjust demands pro-rata between structures.

**BR-PROM-005 (INVIOLABLE):** Promotion MUST NOT delete prior session financial history.

**BR-PROM-006 (CONFIGURABLE):** Gate priority between recovery bucket and current session MAY be defined per tenant for promoted detained students.

---

## 33. Transport Integration Rules

**BR-TRN-001 (INVIOLABLE):** Transport route or zone assignment change MUST trigger finance adjustment review.

**BR-TRN-002 (CONFIGURABLE):** Transport fee demands MUST derive from published structure for assigned zone/route.

**BR-TRN-003 (CONFIGURABLE):** Transport fee start/stop mid-session MUST apply pro-rata per policy.

**BR-TRN-004 (CONFIGURABLE):** Transport pass issuance gate MAY require transport head clearance.

**BR-TRN-005 (INVIOLABLE):** Student transport fee receivable and operator payable MUST remain distinguishable in pass-through/margin reporting.

**BR-TRN-006 (INVIOLABLE):** Transport module MUST NOT silently post collections; it MAY only submit charge requests.

---

## 34. Hostel Integration Rules

**BR-HST-001 (INVIOLABLE):** Hostel allocation change MUST trigger hostel/mess demand adjustment review.

**BR-HST-002 (CONFIGURABLE):** Hostel and mess demands MUST begin only after allocation event per policy.

**BR-HST-003 (INVIOLABLE):** Mess opt-out credit MUST require warden approval before posting.

**BR-HST-004 (INVIOLABLE):** Hostel damage charge MUST NOT duplicate inventory asset write-off for same incident.

**BR-HST-005 (CONFIGURABLE):** Hostel security deposit MAY differ from academic deposit and MUST reconcile separately on exit.

**BR-HST-006 (CONFIGURABLE):** Hostel clearance MUST be part of exit checklist before TC where policy enabled.

**BR-HST-007 (INVIOLABLE):** Hostel module MUST NOT silently post collections; it MAY only submit charge requests and clearance statuses.

---

## 35. Library, CRM, Exams, Admissions, and Future ERP Integration Rules

### 35.1 Library

**BR-LIB-001 (INVIOLABLE):** Library fines MUST enter via authenticated charge request with item reference.

**BR-LIB-002 (CONFIGURABLE):** Library clearance MUST block TC/exit when uncleared library obligations exist per policy.

**BR-LIB-003 (CONFIGURABLE):** Library fine MAY auto-escalate to demand or service block per policy.

### 35.2 CRM and Admissions

**BR-CRM-001 (INVIOLABLE):** CRM referral discounts and campaign benefits MUST redeem only through approved commitment or concession record.

**BR-ADM-001 (CONFIGURABLE):** Provisional admission MUST be blockable until registration/admission fee rules satisfied.

**BR-ADM-002 (INVIOLABLE):** Enrollment confirmation MUST enforce CRM/admissions binding commitment or approved variance.

**BR-ADM-003 (CONFIGURABLE):** Corporate sponsor billing MUST produce reconcilable sponsor statement.

### 35.3 Exams

**BR-EXM-001 (CONFIGURABLE):** Exam fee demands MUST link to exam calendar or board registration data.

**BR-EXM-002 (CONFIGURABLE):** Exam admit card gate MAY be independent of tuition defaulter gate only if explicitly enabled.

**BR-EXM-003 (INVIOLABLE):** Board exam fee pass-through MUST track remittance obligation separately from school revenue.

### 35.4 External Accounting / GL

**BR-GL-001 (INVIOLABLE):** Every fee head MUST map to exactly one GL category for export: revenue, liability, pass-through, or deferred.

**BR-GL-002 (INVIOLABLE):** Exported journal entries MUST balance debits and credits for each posted financial event.

**BR-GL-003 (INVIOLABLE):** GL export for closed period MUST NOT be silently changed; reversal MUST sync in later period export.

**BR-GL-004 (INVIOLABLE):** Development fee capitalization vs deferred revenue ownership MUST follow tenant accounting pack master rule to prevent duplicate recognition.

### 35.5 Expense and Fixed Assets

**BR-EXP-001 (INVIOLABLE):** Fixed asset capitalization MUST NOT auto-post from student fee collection events.

**BR-EXP-002 (INVIOLABLE):** Petty cash sourced from collections MUST NOT bypass student register reconciliation rules.

### 35.6 Learning Module and Attendance

**BR-LRN-001 (CONFIGURABLE):** Learning module access gate MAY consume defaulter clearance result per policy.

**BR-ATT-001 (CONFIGURABLE):** Attendance-based fines MUST NOT post without legally vetted tenant policy enabling them.

---

## 36. Student Financial Account Status Rules

**BR-SFA-001 (INVIOLABLE):** Account status transitions MUST be auditable and MUST follow allowed transition matrix.

**BR-SFA-002 (INVIOLABLE):** Legal Hold status MUST block collections, refunds, waivers, and certificate issuance except court-ordered actions.

**BR-SFA-003 (CONFIGURABLE):** Defaulter status MUST auto-apply when tenant defaulter rules satisfied.

**BR-SFA-004 (CONFIGURABLE):** Collection agency handoff MUST freeze internal collection actions except recording external payments.

**BR-SFA-005 (INVIOLABLE):** Student merge MUST consolidate balances with full audit trail and MUST NOT drop historical references.

**BR-SFA-006 (CONFIGURABLE):** Provisional account MAY restrict gates and services until confirmation criteria met.

---

## 37. Defaulter and Service Gate Rules

**BR-GATE-001 (CONFIGURABLE):** Service gates MUST evaluate clearance using tenant-defined head groups and thresholds.

**BR-GATE-002 (INVIOLABLE):** Gate evaluation result MUST be consumable by Report Cards, Exams, Learning, Transport, Hostel, Certificates, and Events modules without those modules modifying balances.

**BR-GATE-003 (INVIOLABLE):** Temporary gate override MUST include expiry datetime and approver attachment.

**BR-GATE-004 (INVIOLABLE):** Expired override MUST auto-reinstate gate and MUST notify approver and campus head.

**BR-GATE-005 (CONFIGURABLE):** Partial defaulter evaluation MUST distinguish mandatory-head defaults from total outstanding defaults.

**BR-GATE-006 (INVIOLABLE):** Dispute-open amount MUST be excluded from enforcement actions targeting that amount only.

---

## 38. Edge Case Rules (Mandatory)

**BR-EC-001:** Twin siblings with single payer MAY share consolidated receipt but MUST maintain separate session accounts.

**BR-EC-002:** Split custody MUST support payer-specific clearance rules for TC where court order exists.

**BR-EC-003:** Student death MUST freeze account and route deposit refund via legal heir workflow.

**BR-EC-004:** Mid-session fee hike MUST apply only to future installments with documented consent tracking.

**BR-EC-005:** Duplicate online payment MUST route to suspense/refund workflow without double allocation.

**BR-EC-006:** Scholarship trust grant MUST use grant workflow distinct from donation workflow.

**BR-EC-007:** Hostel-to-day-scholar switch MUST credit boarding/mess and assess transport per policy.

**BR-EC-008:** Board fee paid but registration withheld MUST resolve via credit note or next-session transfer.

**BR-EC-009:** GST rate change MUST apply forward only.

**BR-EC-010:** Wrong-student payment MUST use formal transfer workflow.

**BR-EC-011:** TC issued in error MUST use TC cancellation workflow before financial reinstatement.

**BR-EC-012:** Bad debt recovered after years MUST use recovery rules linked to write-off.

**BR-EC-013:** Security deposit sibling transfer MUST require approval.

**BR-EC-014:** Management quota sensitive categories MUST NOT display on public parent portal.

**BR-EC-015:** Platform SaaS suspension MUST NOT stop student fee operations.

---

## 39. Shift Close and Cash Control Rules

**BR-SFT-001 (INVIOLABLE):** Cashier shift MUST open and close with documented float and mode-wise totals.

**BR-SFT-002 (INVIOLABLE):** Shift variance above threshold MUST escalate to campus head.

**BR-SFT-003 (INVIOLABLE):** Shift close MUST include individual cashier attribution for every collection line in the shift.

**BR-SFT-004 (CONFIGURABLE):** Undeposited cash after shift close MUST appear in cash-in-transit until bank deposit posts.

---

## 40. Tax and Regulatory Business Rules

**BR-TAX-001 (INVIOLABLE):** Taxable fee heads MUST generate tax components on statutory documents per policy pack.

**BR-TAX-002 (INVIOLABLE):** Exempt fee heads MUST NOT generate tax components.

**BR-TAX-003 (CONFIGURABLE):** GST advance collected MUST adjust upon service delivery or demand recognition per policy.

**BR-TAX-004 (INVIOLABLE):** FCRA-triggering foreign sponsorship MUST flag compliance workflow before acceptance.

**BR-TAX-005 (INVIOLABLE):** NRI/foreign remittance MUST capture FEMA documentation flags before posting.

**BR-TAX-006 (CONFIGURABLE):** RTE reimbursement variance MUST be reportable separately from general concession register.

**BR-TAX-007 (INVIOLABLE):** Published fee structure disclosure export MUST be available when statute requires.

---

## 41. Rule Change Governance

**BR-GOV-001 (INVIOLABLE):** INVIOLABLE rules in this document MUST NOT be disabled by tenant configuration.

**BR-GOV-002 (INVIOLABLE):** Rule changes MUST require BRD amendment and Business Rules Document version increment.

**BR-GOV-003 (CONFIGURABLE):** Policy pack updates mid-session MUST apply forward unless statute mandates retroactive correction via credit/debit workflow.

**BR-GOV-004 (INVIOLABLE):** All rule exceptions MUST be posted as audited override entries with reason, approver, and expiry where applicable.

---

## 42. Document Control

**Version:** 1.0  
**Date:** 2026-06-27  
**Derived From:** BRD-FIN-ACADEMYOS-002 v2.0 (Approved)  
**Status:** Production-Ready  

**Approval Signatures (Pending):** Trust CFO | Product Owner | Compliance Officer | Engineering Lead

---

*End of Business Rules Document*
