# AcademyOS Financial ERP — Business Requirements Document (BRD)

**Document ID:** BRD-FIN-ACADEMYOS-002  
**Version:** 2.0  
**Status:** Production-Ready for Sign-Off  
**Product:** AcademyOS — Financial ERP Module  
**Supersedes:** BRD-FIN-ACADEMYOS-001 (v1.0)  
**Audience:** Product, Finance, Operations, Compliance, Engineering (traceability only — no technical design in this document)

---

## Document Revision Summary (v1.0 → v2.0)

Version 2.0 incorporates architecture review findings without removing any v1.0 requirement. Changes include:

- Added **Critical** and **High Priority** gaps: regulated-school operations, pass-through fees, dual close, in-transit credits, simulation safeguards, tamper-evident audit, payment identity, CRM/GL integration controls, and related compliance/security controls.
- Merged duplicate requirements (e.g., certificate clearance, override audit, and segregation-of-duties controls consolidated under single requirement IDs with cross-references).
- Added **§46 Future Enhancements** for Medium and Low priority items deferred beyond Phase 1–4.
- Elevated production readiness: MFA, receipt verification, mandatory statutory fields, and explicit production-mode safeguards.

This document contains **business requirements only**. It excludes database design, APIs, UI wireframes, code, and UML.

---

## 1. Executive Summary

AcademyOS Financial ERP is the central financial system of record for schools operating on the AcademyOS platform. It governs how money is **assessed, collected, adjusted, refunded, reported, and audited** across the full lifecycle of a student, employee, vendor, and institution.

This BRD defines business requirements for a **greenfield Financial ERP** designed to:

- Operate reliably for **10+ years** across changing regulations, school sizes, and module expansion.
- Support **multi-tenant SaaS** delivery (many independent schools on one platform).
- Support **multi-campus** institutions under one tenant (trust/group/society/franchise model).
- Support **multi-academic session** operations with immutable historical records.
- Eliminate **revenue leakage** through enforced workflows, segregation of duties, and system-derived balances.
- Maintain **immutable financial history** with tamper-evident **audit trail** for internal, statutory, and board inspections.
- Support **aided, unaided, private, international, franchise, and group-trust** operating models through configurable policy packs.

---

## 2. Purpose and Objectives

### 2.1 Purpose

Define complete, testable business requirements for AcademyOS Financial ERP so that product, finance, and engineering teams can build, validate, and operate a school-grade financial system comparable in rigor to enterprise ERP financial modules (SAP FI-CA / Oracle Receivables / Dynamics Finance patterns adapted for K–12 and higher-secondary education in India and similar markets).

### 2.2 Business Objectives

**OBJ-01** — Single source of truth for all student receivables and institutional collections.

**OBJ-02** — Zero tolerance for unaudited fee waivers, unallocated collections, or manual certificate amounts in production mode.

**OBJ-03** — Session-wise, campus-wise, and financial-year-wise closure with carry-forward rules and dual-close coordination.

**OBJ-04** — Seamless future integration with Payroll, HR, Procurement, Inventory, Transport, Hostel, Library, CRM, and Accounting modules without rewriting core financial history.

**OBJ-05** — Parent/staff-facing transparency with controlled self-service and payment integrity controls.

**OBJ-06** — Regulatory-ready outputs (GST, TDS where applicable, RTE, fee fixation, donation/80G separation, society/trust filing packs, board inspection packs).

**OBJ-07** — Platform-level isolation: one tenant’s finances must never affect another’s; platform operators must not commingle or invisibly alter tenant ledgers.

**OBJ-08** — Pass-through and liability-class fees (board, insurer, operator, government) must never be misclassified as unrestricted school income.

### 2.3 Success Criteria

- 100% of collections tied to an assessed demand or approved ad-hoc charge; zero unallocated production receipts.
- 100% of refunds, waivers, voids, period reopens, and gate overrides above threshold require dual approval and MFA step-up.
- 100% of Fee Paid / TC / Migration certificates derive balances from system ledger in production mode; manual amount entry disabled.
- Session, campus, and financial-year close produce reconciled trial: Demand − Collection − Waiver − Write-off ± Recovery = Outstanding (by head, class, campus).
- Audit log completeness and tamper-evidence for every financial state change; audit write failure blocks posting.
- No hard deletion of posted financial transactions; corrections via reversal only.
- SaaS platform billing and school student billing never cross-contaminate in UI, reports, or exports.
- Inter-campus in-transit balances, gateway suspense, and unidentified UPI credits are zero at period close or explicitly carried forward with audit.

---

## 3. Scope

### 3.1 In Scope (Financial ERP Core)

- Fee head master and fee structure management with versioning and board/fee-fixation approval gates
- Student financial account lifecycle
- Demand/assessment generation
- Collection (cash, cheque, DD, NEFT/RTGS, UPI, card, online gateway, wallet/advance, bank guarantee where applicable)
- Adjustments (discount, concession, scholarship, waiver, write-off, credit note, debit note, bad debt recovery)
- Refunds, security deposit, and unclaimed credit handling
- Fines (late fee, library fine, disciplinary/misc)
- Pass-through and agency fee handling (board, insurance, transport operator, etc.)
- Receipts, credit notes, tax documents, and official fee statements with verification features
- Multi-campus and multi-academic session accounting with inter-campus due-to/due-from
- Defaulter management, clearance gates, and auto-reinstatement of overrides
- Bank/cash/gateway reconciliation including suspense and unidentified payment queues
- Dual close: academic session, financial year, and GST return period coordination
- Financial reporting, consolidation, and audit packs
- Role-based access, MFA, and segregation of duties
- Integration hooks with AcademyOS and future modules (Admissions, CRM, Students, Attendance, Certificates, Report Cards, Exams, Transport, Hostel, Library, Inventory, Payroll, HR, Accounting/GL)
- Regulated-school policy packs (aided, unaided, RTE, fee fixation, grant-in-aid)
- Data privacy controls for child and parent financial PII (DPDP-aligned)

### 3.2 Out of Scope (Separate Module BRDs — Financial Touchpoints Defined Here)

Detailed functional design of Payroll calculation, HR lifecycle, vendor onboarding, procurement workflows, inventory stock operations, transport route operations, and hostel room operations. This BRD defines **financial ownership, posting rules, controls, and integration contracts** for those modules.

### 3.3 Assumptions

- Each tenant represents a legal entity or trust operating one or more campuses; franchise/revenue-share arrangements may exist under one tenant.
- Academic session is tenant-configurable and may differ from statutory financial year (typically Apr–Mar in India).
- Schools may operate CBSE, ICSE, State Board, IB, or hybrid models; fee heads are configurable, not hard-coded.
- Currency is primarily INR with paise precision; multi-currency is a future enhancement.
- Online payments use third-party gateways; settlement is T+0 to T+2.
- AcademyOS platform subscription billing (SaaS) is a **separate financial domain** from school student billing.
- Payment gateway merchant identity may be tenant-owned, campus-owned, or platform-facilitated — configuration is mandatory at onboarding.

### 3.4 Constraints

- Financial posted records are **immutable**; corrections via reversal/reissue only.
- Platform super-admin operators must not modify school student ledgers except via audited, time-bound, dual-approved break-glass with mandatory tenant notification.
- Audit records must be tamper-evident and retained per policy.
- Simulation/dry-run modes must be technically blocked from issuing production receipts or certificates.
- Compliance rule packs are configurable; the system does not provide legal advice.
- Donations (80G) and fee income must be system-segregated with hard blocking of cross-adjustment.

---

## 4. Stakeholders and Personas

**Trust/Corporate Finance Head** — Consolidated reporting, policy, dual close sign-off, franchise/revenue-share statements.

**Campus Accountant** — Daily operations, reconciliation, defaulter lists, campus close.

**Cashier** — Counter collections, individual-attributed shift close, limited permissions, MFA for void.

**Fee Administrator** — Structures, demands, concessions; cannot alone reconcile or waive above limit.

**Principal / Admin** — Policy enforcement, override approvals within authority.

**Admissions / CRM Officer** — Registration/admission fee at intake; binding fee commitments from pipeline.

**Transport / Hostel / Library / Store Incharge** — Charge requests and clearance integration.

**Exam Cell** — Exam and board fee assessment triggers.

**Parent/Guardian** — Dues view, verified online pay, receipts.

**Student** — Limited own-dues view where enabled.

**Internal / External Auditor / Board Inspector** — Scoped read-only access, masked exports, audit packs.

**Franchise / Trust Oversight** — Cross-campus consolidation, revenue-share reports.

**Platform Super Admin** — Tenant lifecycle only; break-glass under dual control and platform audit log.

**Whistleblower / Compliance Officer** — Anomaly and irregularity reporting channel.

---

## 5. Glossary

**Tenant** — Independent school organization on AcademyOS.

**Campus** — Physical/legal branch unit within a tenant; may operate under franchise or revenue-share rules.

**Academic Session** — Defined teaching period (e.g., 2026–27).

**Financial Year (FY)** — Statutory accounting period (often Apr–Mar).

**GST Return Period** — Statutory GST filing window aligned to FY or monthly as configured.

**Fee Head** — Category of charge (Tuition, Transport, etc.) with income/liability/pass-through classification.

**Fee Structure** — Versioned rules mapping fee heads to class/stream/campus/session.

**Demand** — Assessed amount owed by a student for a period/head.

**Collection** — Payment received and allocated to demands.

**Advance / Credit Balance** — Overpayment or prepaid amount on student account.

**Concession** — Approved reduction (scholarship, RTE, staff ward, etc.).

**Waiver** — Authorized forgiveness of assessed amount post-demand.

**Write-off** — Bad debt removal after exhaustion of recovery.

**Bad Debt Recovery** — Collection in a later period against previously written-off balance.

**Receipt** — Official acknowledgment of collection with verification features.

**Credit Note / Debit Note** — Immutable adjustment documents reducing or increasing assessed/collected amounts.

**Security Deposit / Caution Money** — Refundable liability, distinct from fee income until forfeited per policy.

**Building Fund / Corpus Fund / Development Fee** — Distinct regulatory and accounting classifications per society/trust policy.

**Pass-through / Agency Fee** — Amount collected on behalf of third party (board, insurer, operator); not unrestricted school revenue.

**In-Transit Balance** — Amount in inter-campus transfer pending destination acceptance.

**Suspense / Unidentified Credit** — Payment received but not yet allocated to student or campus.

**Period Close** — Lock on backdated changes for session, campus, FY, or GST period slice.

**Clearance** — Zero net outstanding for defined scope (session, head group, certificate type).

**Maker-Checker** — Creator ≠ approver; enforced with MFA above thresholds.

**Due-to / Due-from** — Inter-campus balance owed between campus sub-ledgers for consolidation.

**Recovery Bucket** — Prior-session outstanding tracked separately for detained/exited students.

**Production Mode** — Live financial operation; distinct from simulation/dry-run.

---

## 6. Organizational and Dimensional Model

### 6.1 Multi-Tenant Requirements

**FIN-TEN-001** — Each tenant’s financial data shall be logically isolated; no cross-tenant reporting except at platform billing layer with explicit authorization.

**FIN-TEN-002** — Tenant configuration shall include default currency, timezone, FY start month, GST registration profile, receipt/legal naming, operating model (aided/unaided/franchise), and policy packs.

**FIN-TEN-003** — Tenant onboarding shall require minimum finance setup: at least one campus, one active session, one approved fee head catalog, at least one bank/cash counter, payment gateway identity configuration, and statutory document templates before demands are allowed.

**FIN-TEN-004** — Tenant offboarding/suspension shall freeze new collections but preserve read-only financial history per retention policy; SaaS suspension must not alter student fee balances (**EC-40**).

**FIN-TEN-005** — Platform SaaS subscription state shall not alter student fee balances and vice versa.

**FIN-TEN-006** — Payment gateway merchant identity (tenant MID, campus MID, platform-facilitated MID) shall be explicitly configured per tenant/campus; receipts and settlement reports shall identify the legal collecting entity.

**FIN-TEN-007** — Tenant acquisition, merger, or franchise onboarding shall support legal-entity continuity: opening balances, legacy receipt references, student merge, receipt series mapping, and successor liability documentation (**EC-17** enhanced).

**FIN-TEN-008** — Platform break-glass access to tenant financial data shall require dual platform approvers, time-bound grant, mandatory tenant notification (configurable), and logging in a **platform audit log** separate from tenant audit log.

**FIN-TEN-009** — Sandbox/demo tenants shall be incapable of production receipt series, live gateway keys, or export to production accounting systems.

### 6.2 Multi-Campus Requirements

**FIN-CMP-001** — A tenant may operate one or many campuses; each campus has independent or shared bank accounts (configurable).

**FIN-CMP-002** — Every financial transaction shall carry a mandatory campus dimension where applicable; central finance users must select campus context — no campus-less posting in production.

**FIN-CMP-003** — Campus-level receipt series, stamp/logo, GSTIN (if applicable), UDISE/school codes, and contact details shall appear on documents.

**FIN-CMP-004** — Consolidated tenant reports and campus drill-down reports shall both be available; consolidated reports shall support asynchronous snapshot generation for large groups.

**FIN-CMP-005** — Inter-campus student transfer shall trigger fee settlement workflow per **§18** including in-transit tracking and destination acceptance.

**FIN-CMP-006** — User permissions may be scoped to one campus, multiple campuses, or all campuses.

**FIN-CMP-007** — Campus-wise daily collection register and bank deposit slip shall be producible.

**FIN-CMP-008** — Single GSTIN with multiple campuses shall capture place-of-supply and campus address on taxable documents per GST rules.

**FIN-CMP-009** — Campus permanent closure shall trigger: student mass migration workflow, receipt series retirement, open deposit liability transfer, and final campus close checklist.

**FIN-CMP-010** — Campus-level period close may precede tenant consolidated close; tenant close shall not complete until all campuses reach defined close state or documented exception.

**FIN-CMP-011** — Cross-campus sibling discount validation shall confirm sibling enrollment campus-wide before applying concession.

**FIN-CMP-012** — Collection at Campus A for student enrolled at Campus B shall require cross-campus permission and audit flag with enrollment campus credited.

**FIN-CMP-013** — Franchise/revenue-share campuses shall support revenue attribution rules for franchisee vs franchisor reporting without commingling cash controls.

### 6.3 Multi-Academic Session Requirements

**FIN-SES-001** — Each student shall have a distinct financial account context per academic session.

**FIN-SES-002** — One session marked “current operational session” per campus or tenant (configurable); historical sessions read-only after close.

**FIN-SES-003** — Session rollover shall support outstanding carry-forward, advance carry-forward, security deposit continuity, concession re-validation, and recovery bucket rules.

**FIN-SES-004** — Demands, collections, and adjustments for a closed session blocked except via controlled period reopen (**§32.4**) or adjustment in designated current session per policy.

**FIN-SES-005** — Every transaction records both academic session and financial year.

**FIN-SES-006** — Alumni session allows only exit settlement, certificate/transcript charges — no regular tuition demands.

**FIN-SES-007** — Recovery bucket from prior session (detained/exited) shall not block new session enrollment operations unless configured; gate rules shall define whether recovery or current session dues take priority (**EC-34**, detained student).

**FIN-SES-008** — Concurrent sessions (e.g., summer school) shall maintain isolated session accounts; online payment allocation shall require session selection or deterministic default rule.

**FIN-SES-009** — Session close shall be blocked while active gate overrides exist unless override is revoked or formally converted to approved clearance.

**FIN-SES-010** — Session close shall be blocked or held for: undeposited cash, uncleared cheques beyond policy days, in-flight gateway settlements, unresolved suspense/unidentified credits, and unaccepted inter-campus in-transit balances — configurable hold vs override with audit.

---

## 7. Fee Head Catalog and Master Data

### 7.1 Standard Fee Heads (Configurable Catalog)

**Admission & Enrollment:** Admission Fee, Registration Fee.

**Academic:** Tuition Fee, Smart Class, Computer Fee, Lab Fee, Annual Charges, Development Fee.

**Boarding:** Hostel Fee, Mess Fee.

**Transport:** Transport Fee.

**Materials:** Books, Uniform, Shoes, ID Card, Diary, Stationery (when sold to student).

**Co-curricular:** Activity Fee, Sports Fee, Music Fee, Dance Fee.

**Assessment:** Exam Fee, Board Exam Fee.

**Deposits & Liability:** Security Deposit, Caution Money (where distinct).

**Restricted / Society Funds:** Building Fund, Corpus Fund (where applicable).

**Penalties:** Late Fine, Library Fine.

**Administrative:** Certificate Charges, TC Charges, Misc Charges.

**Pass-through (Agency):** Board Exam Remittance, Insurance Premium, Transport Operator Remittance (configurable agency heads).

**Insurance / Medical:** Student Insurance, Infirmary/Medical Charges (optional heads).

### 7.2 Fee Head Master Requirements

**FIN-FH-001** — Each fee head: name, code, category, refundable flag, taxable flag, **income classification** (operating revenue, deferred revenue, liability/deposit, fine/penalty, pass-through/agency, restricted fund, store sale), active/inactive status.

**FIN-FH-002** — Fee heads support campus-specific applicability.

**FIN-FH-003** — Fee heads support class/stream/grade-band applicability matrices.

**FIN-FH-004** — Fee heads define default allocation priority for partial payments (configurable order).

**FIN-FH-005** — Fee heads define Fee Paid certificate inclusion, TC clearance checklist inclusion, and report card hold rules.

**FIN-FH-006** — Fee heads support “mandatory for enrollment confirmation” flags.

**FIN-FH-007** — Misc Charges require mandatory sub-type from catalog plus free-text reason at assessment or collection.

**FIN-FH-008** — Security Deposit and Caution Money never recognized as income until forfeited or applied per policy; refundable balance tracked separately; dormancy/escheatment rules per **FIN-REF-007**.

**FIN-FH-009** — Development Fee, Building Fund, and Annual Charges support one-time vs recurring and **deferred vs recognized** policy per tenant accounting pack.

**FIN-FH-010** — Board Exam Fee and agency heads support pass-through treatment: collected amount netted against remittance obligation in reports.

**FIN-FH-011** — Building Fund and Corpus Fund shall not be merged with Development Fee in reporting although may coexist in structure bundles.

**FIN-FH-012** — Library Fee vs library membership fine heads shall be distinct to avoid duplicate classification with Library module.

**FIN-FH-013** — Statutory receipt and tax invoice mandatory fields (school registration, society/trust registration, GSTIN, campus address, receipt series) enforced per campus template before production mode.

---

## 8. Fee Structure and Pricing

### 8.1 Structure Definition

**FIN-FS-001** — Fee structures versioned by campus, session, class, stream, category (General/SC/ST/OBC/EWS/RTE), day scholar vs hostel, transport zone, and gender where legally permitted.

**FIN-FS-002** — Structures support lump-sum, term-wise, monthly, and custom installment schedules.

**FIN-FS-003** — Structures support effective dates; mid-session changes apply only to unaffected installments unless pro-rata triggered.

**FIN-FS-004** — Structure workflow: Draft → Review → **Fee Fixation / Board Approval (where required)** → Approved → Published; unpublished structures cannot generate demands. Approval attachments retained for audit.

**FIN-FS-005** — Structure changes after partial collection do not retroactively alter posted demands; future installments, credit/debit notes only.

**FIN-FS-006** — Package bundles expand to underlying fee heads for allocation and reporting.

**FIN-FS-007** — Sibling discount, staff ward, early payment discount, and merit scholarship templates attachable to structures.

**FIN-FS-008** — Published structure rollback/error correction via controlled unpublish (no demands collected) or credit-note-only path if collections exist — fully audited.

**FIN-FS-009** — Regulated-school policy packs enforce maximum fee caps by class/category where configured; exceed attempts blocked or flagged for compliance review.

**FIN-FS-010** — Mandatory approved fee structure disclosure export for website/regulatory display where statute requires.

### 8.2 Pro-Rata and Mid-Period Rules

**FIN-PR-001** — Pro-rata basis configurable: calendar days, working days, full month, full term, or none.

**FIN-PR-002** — Mid-session admission auto-assesses pro-rata per policy per head.

**FIN-PR-003** — Mid-session withdrawal stops future demands; credits unused portions per policy.

**FIN-PR-004** — Mid-session class/stream change triggers delta assessment workflow.

**FIN-PR-005** — Transport route change adjusts transport fee from effective date; Transport module change shall auto-trigger finance review.

**FIN-PR-006** — Hostel room/category change adjusts hostel/mess from effective date.

**FIN-PR-007** — Day scholar ↔ hostel switch reconciles boarding vs transport interplay per campus policy.

**FIN-PR-008** — School closure days (strikes, floods, pandemic, force majeure) support batch pro-rata or late-fine abatement via approved calendar exception event.

**FIN-PR-009** — Pro-rata rounding differences route to configured round-off head with periodic accumulation control report for finance sign-off.

---

## 9. Student Financial Account Lifecycle

### 9.1 Account Creation

**FIN-SFA-001** — Account opens on enquiry conversion, provisional admission, confirmed admission, or manual finance enrollment — configurable.

**FIN-SFA-002** — Account creation captures campus, session, class, category, transport zone, hostel status, sibling links, staff ward link, RTE/EWS flags, payer profiles (including split custody and corporate sponsor).

**FIN-SFA-003** — Duplicate student merge consolidates balances with audit; no silent merge.

**FIN-SFA-004** — CRM/Admissions **binding fee commitment** (promised concession, bundled registration, sponsored amount) shall transfer to financial account as locked commitment record before confirmation; variance requires approval.

### 9.2 Status Model

Statuses: Provisional, Active, Suspended, Defaulter, Exiting, Alumni, Written Off, Inactive/Merged, Legal Hold.

**FIN-SFA-010** — Status transitions rule-driven and auditable; manual overrides require elevated approval.

**FIN-SFA-011** — Student deactivation in academic module does not delete financial history.

**FIN-SFA-012** — Hard delete prohibited for students with posted financial activity.

**FIN-SFA-013** — Legal Hold (court order, litigation, consumer dispute) freezes collections, refunds, waivers, and certificate issuance except court-ordered actions — **EC-07**, **EC-08**.

---

## 10. Demand Management

**FIN-DEM-001** — Demand generation: individual, class, campus, fee head, or full session batch.

**FIN-DEM-002** — Demand generation idempotent unless structure/version change with explicit regen approval.

**FIN-DEM-003** — Each demand line: student, session, campus, fee head, due date, gross, concession, net, source (structure/manual/import/module).

**FIN-DEM-004** — Manual/ad-hoc demands require reason; approver above threshold.

**FIN-DEM-005** — Future module charge requests (Transport, Hostel, Library, Inventory, Exam) arrive as authenticated, authorized requests — not silent postings; source system, user, and reference mandatory.

**FIN-DEM-006** — Demand cancellation before collection uses credit note pattern, not deletion.

**FIN-DEM-007** — Bulk opening balance import (legacy migration) with validation totals, legacy receipt reference, and **dual-control sign-off** before production use.

**FIN-DEM-008** — RTE/EWS students: demand generation validates prohibited heads and cap limits; violations blocked or escalated (**EC-22** preventive).

**FIN-DEM-009** — Formal **demand dispute** workflow: parent/staff dispute flags specific lines, pauses enforcement on disputed amount pending resolution.

**FIN-DEM-010** — Installment schedules auto-generate due dates from templates.

**FIN-DEM-011** — Grace period delays late fine assessment.

**FIN-DEM-012** — Campus holiday calendars may shift due dates.

**FIN-DEM-013** — **Installment reschedule** (due date change without waiver) requires approval and audit distinct from concession.

---

## 11. Concessions, Scholarships, and Policy Discounts

**FIN-CON-001** — Types: Merit, Means, Sibling, Staff Ward, RTE/EWS, Management Quota, Sports Quota, Special Needs, Corporate Sponsor, Custom.

**FIN-CON-002** — Concession: percentage, fixed, or full waiver of specific heads.

**FIN-CON-003** — Approval workflow with attachment support (order letter, RTE certificate, income proof).

**FIN-CON-004** — Validity: session-only, multi-session, effective date range; session rollover re-validation rules.

**FIN-CON-005** — Stacked concessions follow precedence rules; **net floor** prevents total discount exceeding 100% of applicable heads.

**FIN-CON-006** — Concession after partial payment adjusts remaining installments, not collected amounts, unless refund workflow triggered.

**FIN-CON-007** — RTE/EWS caps recoverable heads per government policy fields; **RTE seat register** and reimbursement tracking per **§38.3**.

**FIN-CON-008** — Staff ward links to employee record (HR); auto-revoke on separation with configurable effective date (immediate vs month-end).

**FIN-CON-009** — Scholarship revoked mid-session (misconduct, grade loss) adjusts forward installments per policy; does not auto-alter posted receipts.

**FIN-CON-010** — Sibling concessions validate siblings across campuses under tenant.

**FIN-CON-011** — Means-based concessions above threshold require mandatory attachment (not optional).

**FIN-CON-012** — Management quota / capitation-sensitive admissions: zero-fee or above-threshold discount admissions generate compliance anomaly flag for review.

---

## 12. Collection and Receipting

### 12.1 Payment Modes and Core Rules

Modes: Cash, Cheque, DD, NEFT, RTGS, IMPS, UPI, Card, Online Gateway, Advance Adjustment, Bank Transfer (UTR), Bank Guarantee (deposit).

**FIN-COL-001** — Every collection allocates to demand lines; unallocated production receipts prohibited.

**FIN-COL-002** — Partial payments follow configurable allocation priority.

**FIN-COL-003** — Split tender on single receipt supported.

**FIN-COL-004** — Receipt number unique per campus/series/session; gap detection report required.

**FIN-COL-005** — Receipt displays student identity, admission no, class, session, campus, head-wise breakup, concessions, balance outstanding, collecting entity, statutory fields.

**FIN-COL-006** — Receipt reprint logs user, timestamp, reason; DUPLICATE watermark; **reprint count alerts** above threshold.

**FIN-COL-007** — Same-day void requires supervisor approval and MFA; creates reversal, not deletion.

**FIN-COL-008** — Counter shift open/close: opening float, collections by mode, **individual cashier attribution** per line, closing tally, variance escalation to campus head above threshold.

**FIN-COL-009** — Online payments reconcile via gateway reference; **gateway success with allocation failure** routes to suspense until resolved; idempotent callback handling mandatory.

**FIN-COL-010** — Cheque pending until cleared; bounce workflow applies.

**FIN-COL-011** — Receipts and fee statements include **verification code / QR / digital signing** for third-party validation.

**FIN-COL-012** — Parent portal payment: beneficiary verification, tamper-proof amount binding, session/campus/student binding, no optimistic confirmation before allocation.

**FIN-COL-013** — Counter discount capped per transaction and **aggregate daily/monthly limit per user**; excess requires concession or supervisor approval.

**FIN-COL-014** — Offline collection (connectivity loss) queues transactions with supervisor-conflict merge limits and duplicate prevention (**EC-19**).

**FIN-COL-015** — Unidentified UPI/static QR credits enter matching queue with SLA, claim workflow, and **time-bound auto-refund or escalation** if unclaimed.

### 12.2 Cheque/DD Bounce

**FIN-COL-020** — Bounce reverses allocation, reinstates demand, assesses bounce charge, notifies parent.

**FIN-COL-021** — Repeated bounce may trigger cash-only rule.

### 12.3 Advance and Credit Balance

**FIN-COL-030** — Overpayment creates advance credit on session account.

**FIN-COL-031** — Advance auto-applies to future demands per configuration.

**FIN-COL-032** — Advance refund on exit follows exit settlement.

**FIN-COL-033** — Cross-session advance transfer requires approval; **FY/session revenue impact** documented in adjustment record.

**FIN-COL-034** — Parent pays wrong student (similar name): formal transfer-between-accounts workflow with audit.

---

## 13. Adjustments, Waivers, Write-Off, and Recovery

**FIN-ADJ-001** — Waiver reduces assessed amount; distinct from structure concession.

**FIN-ADJ-002** — Write-off only after recovery exhaustion with approval chain.

**FIN-ADJ-003** — Credit note reduces; debit note increases after demand posted.

**FIN-ADJ-004** — All adjustments immutable; correction via reversing entry only.

**FIN-ADJ-005** — Maker-checker and MFA above configurable amount per head and **aggregate daily limit per user**; batch waiver/refund requires four-eyes.

**FIN-ADJ-006** — Mandatory reason codes from standard catalog; narrative mandatory above higher threshold.

**FIN-ADJ-007** — Waiver and gate override never bypass certificate rules without dual approval, attachment, override code, and expiry; issued certificates under override flagged invalidatable on public verification when override expires or is revoked.

**FIN-ADJ-008** — **Bad debt recovery** in later session posts against recovery bucket/write-off reference; prevents duplicate income recognition.

**FIN-ADJ-009** — Early payment discount stacking with concession subject to net floor (**FIN-CON-005**).

---

## 14. Refunds, Deposits, and Unclaimed Credits

**FIN-REF-001** — Refund types: overpayment, exit settlement, deposit return, cancelled service, event cancellation, gateway duplicate.

**FIN-REF-002** — Workflow: Request → Verify → Approve (MFA) → Pay → Confirm with bank reference.

**FIN-REF-003** — Refund cannot exceed eligible credit plus deposit minus outstanding unless write-off approved.

**FIN-REF-004** — Security deposit refund on exit deducts damages/fines per checklist; forfeiture recognized per policy.

**FIN-REF-005** — Forfeited deposit recognized as income separately from tuition.

**FIN-REF-006** — Refund to third party requires authorization attachment.

**FIN-REF-007** — Unclaimed deposit and dormant credit after statutory/configured dormancy period: escalation, publication attempt, transfer to designated unclaimed fund account with audit — escheatment per policy.

**FIN-REF-008** — Refund to bank account different from payer requires additional approval and bank proof.

**FIN-REF-009** — Event cancellation bulk credit/refund policy: credit-only vs refund-to-original-mode configurable.

---

## 15. Fines and Penalties

**FIN-FIN-001** — Late fine rules: per day, flat, percentage, tiered, max cap; recognition policy (accrual vs cash) configurable per tenant.

**FIN-FIN-002** — Late fine auto-batch or on-demand; waiver requires approval.

**FIN-FIN-003** — Late fine does not compound unless configured.

**FIN-FIN-004** — Fine exempt categories (RTE, staff ward) configurable.

**FIN-FIN-005** — Repeated fine waiver by same user triggers pattern anomaly report.

**FIN-LIB-001** — Library module posts fine requests with book reference; membership fee distinct from Library Fee head.

**FIN-LIB-002** — Lost book charges: replacement cost plus processing fee as debit note; **total capped** at policy maximum to prevent duplicate recovery with inventory write-off.

---

## 16. Defaulter Management and Service Gates

**FIN-DEF-001** — Defaulter rules: days overdue, amount threshold, percentage of annual due, mandatory heads unpaid.

**FIN-DEF-002** — Escalation: reminder → call list → notice → access restriction → collection agency handoff flag → legal handoff flag.

**FIN-DEF-003** — Service gates (configurable): Report Card, Exam admit card, Online exam, Learning module, Transport pass, Hostel mess card, Certificates, TC, Bonafide, Event registration.

**FIN-DEF-004** — Gate override: temporary clearance with **mandatory expiry**, approver, attachment; **auto-reinstatement** of gate on expiry with notification to approver and campus head.

**FIN-DEF-005** — Partial vs full defaulter views.

**FIN-DEF-006** — Exam fee gate may operate independent of tuition defaulter rules — explicit tenant policy flag required.

**FIN-DEF-007** — Dispute-open demands pause enforcement on disputed portion without waiving undisputed dues.

---

## 17. Session Rollover and Promotion

**FIN-ROL-001** — Pre-rollover checklist: campuses at close state, bank recon complete, receipt series closed, no unallocated collections, suspense zero or carried, in-transit zero or carried, gateway settlements reconciled.

**FIN-ROL-002** — Promotion closes prior session accounts; carries outstanding/advance/concession/deposit; opens new session with new demands.

**FIN-ROL-003** — Alumni promotion triggers exit settlement before alumni status.

**FIN-ROL-004** — Detained/repeat-year students: new session demands; prior dues in recovery bucket; gate rules configurable.

**FIN-ROL-005** — Mid-session promotion splits demands pro-rata between structures.

**FIN-ROL-006** — Session rollover supports simulation/dry-run impact report before commit (**FIN-CFG-003**).

---

## 18. Inter-Campus Transfer

**FIN-ICT-001** — Transfer initiates source settlement: freeze new demands, compute net balance.

**FIN-ICT-002** — Credit/debit moves to destination with inter-campus reference; **in-transit status** until destination accepts.

**FIN-ICT-003** — Destination may accept, reject, or partially accept with reason; rejected amounts return to source with audit.

**FIN-ICT-004** — Timeout on in-transit items escalates to trust finance; cannot remain invisible in both campuses.

**FIN-ICT-005** — Receipt series and GSTIN context switch to destination for future collections.

**FIN-ICT-006** — Concessions re-validated at destination.

**FIN-ICT-007** — Consolidated student statement shows cross-campus history.

**FIN-ICT-008** — Inter-campus movements reflected in **due-to / due-from** consolidation reports for trust CFO.

---

## 19. Admissions, CRM, and Enrollment Financial Workflow

**FIN-ADM-001** — Enquiry may assess registration fee only.

**FIN-ADM-002** — Provisional admission blocked until registration/admission fee policy satisfied — configurable.

**FIN-ADM-003** — Confirmation generates full or pro-rata demands per join date.

**FIN-ADM-004** — Waitlisted admission generates no tuition until confirmed.

**FIN-ADM-005** — Admission cancellation: before join forfeiture rules; after join exit settlement.

**FIN-ADM-006** — Bulk admission day batch receipting performance per **FIN-NFR-002**.

**FIN-ADM-007** — CRM promised concessions and bundled pricing enforced via **FIN-SFA-004** commitment record.

**FIN-ADM-008** — Corporate batch admission and sponsor billing supported with sponsor reconciliation statement.

**FIN-ADM-009** — Anti off-ledger control: any confirmed admission with zero or below-threshold net demand generates compliance review flag.

---

## 20. Withdrawal, TC, and Exit Settlement

**FIN-EXIT-001** — Withdrawal triggers exit checklist: library, inventory, transport, hostel, exam reconciliation.

**FIN-EXIT-002** — TC blocked until TC Charges satisfied and clearance rules met (strict mode configurable).

**FIN-EXIT-003** — Migration certificate clearance may differ from TC.

**FIN-EXIT-004** — Fee Paid certificate amount system-derived from ledger for stated session/FY; **manual amount entry disabled in production mode**.

**FIN-EXIT-005** — Exit settlement statement: all heads, deposits, refunds, net payable/receivable.

**FIN-EXIT-006** — Mid-month exit: transport/hostel/mess pro-rata credit before settlement.

**FIN-EXIT-007** — TC issued in error: cancellation workflow; reinstatement if student returns (**EC-33**).

**FIN-EXIT-008** — Split custody: TC release rules when one payer clears only court-ordered share (**EC-02**).

**FIN-EXIT-009** — Certificate revocation or invalidation when fee reversal after issue — integrated with Certificates module.

---

## 21. Materials Sales (Books, Uniform, Shoes, ID Card, Diary, Stationery)

**FIN-MAT-001** — Sales post to student account or counter cash — configurable per item.

**FIN-MAT-002** — Inventory owns stock; Financial ERP owns receivable and revenue recognition timing.

**FIN-MAT-003** — Kit bundles itemized in sub-reports.

**FIN-MAT-004** — Returns/exchange adjust via credit note linked to inventory return.

**FIN-MAT-005** — ID Card reissue ad-hoc with reason.

**FIN-MAT-006** — Stock-out after fee collected: fulfillment backlog or refund workflow mandatory; revenue recognition follows tenant accrual policy (**EC-39**).

**FIN-MAT-007** — Free inventory issue to scholarship students requires concession linkage; quantity caps and periodic audit sample.

---

## 22. Co-Curricular, Activity, and Event Fees

**FIN-ACT-001** — Optional electives demand only enrolled participants.

**FIN-ACT-002** — Event fees via participant list import.

**FIN-ACT-003** — Event cancellation bulk credit/refund per **FIN-REF-009**.

**FIN-ACT-004** — Mid-term activity drop credit rules configurable.

---

## 23. Exam and Board Exam Fees

**FIN-EXM-001** — Internal exam fee linked to exam calendar; optional subject-wise fees.

**FIN-EXM-002** — Board exam fee linked to board registration; practical/theory split supported.

**FIN-EXM-003** — Late board registration penalty as fine head.

**FIN-EXM-004** — Exam fee gate independent of tuition configurable (**FIN-DEF-006**).

**FIN-EXM-005** — Board fee pass-through remittance obligation tracked separately from school revenue (**FIN-FH-010**).

**FIN-EXM-006** — Board fee paid but registration withheld: credit note or next-session transfer (**EC-14**).

---

## 24. Transport Financial Integration (Future Module Touchpoints)

**FIN-TRN-001** — Transport assigns route/zone; Financial ERP assesses fee from structure.

**FIN-TRN-002** — Route start/stop mid-session triggers pro-rata.

**FIN-TRN-003** — Transport pass gated on transport head clearance — configurable.

**FIN-TRN-004** — Operator payable vs student transport fee tracked for margin/pass-through reporting.

**FIN-TRN-005** — Route capacity or assignment change in Transport module auto-triggers finance adjustment review.

---

## 25. Hostel and Mess Financial Integration

**FIN-HST-001** — Hostel allocation triggers hostel/mess demands.

**FIN-HST-002** — Mess opt-out credits require warden approval.

**FIN-HST-003** — Hostel damage charges before deposit refund; **must not duplicate** inventory asset write-off for same incident.

**FIN-HST-004** — Hostel security deposit may differ from academic deposit.

**FIN-HST-005** — Mess fee vs mess consumable expense margin/subsidy reporting for trust CFO.

---

## 26. Library Financial Integration

**FIN-LIB-003** — Library clearance required before TC/exit.

**FIN-LIB-004** — Library fine auto-escalation to demand or service block — configurable.

---

## 27. Future Enterprise Module Financial Touchpoints

### 27.1 Payroll and HR

**FIN-PAY-001** — Staff ward concessions link to active employee; auto-revoke on separation (**FIN-CON-008**).

**FIN-PAY-002** — Salary deduction for staff children fees posts as **netting adjustment**, not duplicate gross collection, in trust reports.

**FIN-PAY-003** — Employee termination settlement deducting child fees coordinated with refund rules — no double recovery.

**FIN-PAY-004** — NBFC/EMI disbursement direct to school tracked as sponsor/payer receipt with student liability reconciliation.

### 27.2 Vendor Management and Procurement

**FIN-VEN-001** — Vendor invoices (AP) separate from student receivable; shared campus/FY dimensions.

**FIN-VEN-002** — Procurement stock does not recognize student revenue until sold/issued.

**FIN-VEN-003** — Bulk uniform procurement COGS timing coordinated with student demand generation.

### 27.3 Inventory and Store

**FIN-INV-001** — Store sales increase receivable or cash per policy.

**FIN-INV-002** — Free issue requires concession linkage (**FIN-MAT-007**).

**FIN-INV-003** — Uniform exchange size swap: credit/debit rules linked to stock return status.

### 27.4 Fixed Assets and Expense Management

**FIN-EXP-001** — Fixed asset capitalization separate from student billing; shared dimensions for consolidated reporting.

**FIN-EXP-002** — Petty cash/imprest from collections requires **segregated policy**, daily sweep rules, and reconciliation distinct from student cash register — conflicts prevented with **FIN-REC-001**.

### 27.5 CRM

**FIN-CRM-001** — CRM referral discounts and campaign coupons redeemed only via approved financial commitment or concession record — no orphan promises.

### 27.6 Accounting / External GL

**FIN-GL-EXPORT-001** — GL export: document numbering, reversal sync, idempotent re-export, and period lock coordination with external ERP (Tally/SAP B1/etc.).

**FIN-GL-EXPORT-002** — Development fee capitalizable in Fixed Assets vs deferred revenue — **master ownership rule** defined per tenant accounting pack to prevent duplicate recognition.

---

## 28. Chart of Accounts and Accounting Policy (Business Level)

**FIN-GL-001** — Every fee head maps to GL revenue, liability, pass-through, or deferred account for export.

**FIN-GL-002** — Cash basis and accrual basis reporting toggles at tenant level with **explicit rules** for deposits, advances, GST on advance, forfeitures, and pass-through heads.

**FIN-GL-003** — Double-entry integrity for exported journals: every collection, refund, waiver, write-off, recovery, and inter-campus transfer balanced.

**FIN-GL-004** — Period close locks GL export batches; adjustments in new period only unless period reopen approved.

**FIN-GL-005** — GST applicable heads generate tax components; exempt heads flagged.

**FIN-GL-006** — Donations (80G) hard-separated from fee income; **system blocks** donation balance applied to fee dues (**EC-38**).

**FIN-GL-007** — Pass-through heads net to liability/remittance payable, not unrestricted revenue.

**FIN-GL-008** — Inter-campus due-to/due-from supported in consolidation exports.

**FIN-GL-009** — Round-off head accumulation monitored; material variance requires adjustment entry approval.

---

## 29. Tax, Statutory, and Regulatory Compliance

**FIN-TAX-001** — GST: SAC/HSN, taxable value, CGST/SGST/IGST, interstate hostel/transport rules, **advance adjustment**, credit note time limits, **e-invoice threshold** for taxable B2B/store sales.

**FIN-TAX-002** — TDS on vendor payments (future AP) shares FY alignment.

**FIN-TAX-003** — Fee receipts vs tax invoices maintained for B2C operations.

**FIN-TAX-004** — Statutory registers: daily collection, GST summary, concession/RTE register, pass-through remittance register.

**FIN-TAX-005** — **Fee fixation / regulatory approval** records linked to published structures (**FIN-FS-004**, **FIN-FS-010**).

**FIN-TAX-006** — **RTE reimbursement**: seat register, parent co-pay, government reimbursement receipt, and variance reconciliation.

**FIN-TAX-007** — **Grant-in-Aid / aided school** reporting packs distinct from unaided.

**FIN-TAX-008** — **FCRA** compliance path when foreign sponsor or foreign remittance involved.

**FIN-TAX-009** — **NRI/foreign remittance** business rules: FEMA documentation flags, TT charge allocation, payer identity.

**FIN-TAX-010** — **Income Tax**: fee receipts must not imply 80G eligibility; donation receipts separate numbering series.

**FIN-TAX-011** — **DPDP Act**: consent, purpose limitation, retention, access, and breach notification for child/parent financial PII (PAN, bank details, income proofs).

**FIN-TAX-012** — **Society / Trust Act** annual filing schedule exports mapped to fee, donation, corpus, and pass-through heads.

**FIN-TAX-013** — **Insurance pass-through**: premium remittance obligation and commission (if any) separately reported.

---

## 30. Bank, Cash, and Gateway Reconciliation

**FIN-REC-001** — Daily bank deposit slip by mode and campus.

**FIN-REC-002** — UTR/reference matching for NEFT/UPI/gateway.

**FIN-REC-003** — Unmatched items aging report with assignee.

**FIN-REC-004** — Cash-in-transit and undeposited funds between counter close and bank credit.

**FIN-REC-005** — Month-end reconciliation sign-off by accountant and campus head.

**FIN-REC-006** — Gateway settlement report tied to configured merchant identity (**FIN-TEN-006**).

**FIN-REC-007** — Suspense account clearance SLA for allocation failures and unidentified credits.

**FIN-REC-008** — Cheque collection cutoff time for daily deposit compliance.

---

## 31. Dual Close and Period Management

**FIN-CLOSE-001** — **Academic Session Close**, **Financial Year Close**, and **GST Return Period Close** are distinct checkpoints with defined order and sign-off roles.

**FIN-CLOSE-002** — Session close blocked on open holds per **FIN-SES-010**.

**FIN-CLOSE-003** — FY close blocked if session close incomplete for sessions falling in FY (configurable for overlapping sessions).

**FIN-CLOSE-004** — GST period close blocked if taxable document mismatches or unresolved credit note window issues.

**FIN-CLOSE-005** — **Period reopen** requires trust CFO/campus head approval, reason, MFA, restatement flag on exported reports, and audit entry.

**FIN-CLOSE-006** — Business date rule for online payments near FY/session boundary (configurable cutoff timestamp) — **EC-35**.

---

## 32. Parent and Student Portal

**FIN-POR-001** — Parent views: session-wise dues, paid history, receipt download, installments, concession letters.

**FIN-POR-002** — Online pay: exact allocatable amount; partial pay per policy.

**FIN-POR-003** — Confirmation only after gateway success **and** allocation.

**FIN-POR-004** — Dispute workflow with ticket reference; pauses enforcement on disputed portion only (**FIN-DEF-007**).

**FIN-POR-005** — Multi-child consolidated pay with explicit per-child allocation confirmation.

**FIN-POR-006** — Notifications: due reminders, success, bounce, concession approval.

**FIN-POR-007** — Payment pages display verified tenant/campus branding to reduce phishing confusion.

---

## 33. Reporting and Analytics

### 33.1 Operational Reports

Daily Collection Register; Head-wise Collection; Class-wise Outstanding; Installment Due vs Collected; Concession Register; Late Fine Register; Refund Register; Security Deposit Register; Cheque Bounce Register; Gateway Settlement Report; Certificate Clearance Exceptions; Inter-Campus Transfer and In-Transit Register; Suspense/Unidentified Credit Register; Pass-through Remittance Register; RTE Reimbursement Register; Bad Debt Recovery Register; Whistleblower/Anomaly Register; Due-to/Due-from Consolidation; Franchise Revenue Share Register; Simulation vs Actual Rollover Report.

### 33.2 Management Dashboards

**FIN-RPT-001** — Real-time outstanding by campus, class, head, aging bucket.

**FIN-RPT-002** — Collection efficiency trends across sessions.

**FIN-RPT-003** — Budget vs actual when budget module exists — dimension compatible.

### 33.3 Audit Packs

**FIN-RPT-010** — One-click session audit pack: demands, collections, adjustments, outstanding, concessions, deposits, overrides, voids, reprints, suspense, in-transit.

**FIN-RPT-011** — Student-wise complete financial history export for legal disputes.

**FIN-RPT-012** — SoD violation report and **real-time toxic combination block** (assess + collect + waive same user/day above threshold).

**FIN-RPT-013** — External auditor scoped access: read-only, **field masking**, watermarked exports, download audit, **time-bound access expiry**.

**FIN-RPT-014** — Consolidated group reports support asynchronous snapshot for large campus counts.

---

## 34. Security, Roles, and Segregation of Duties

### 34.1 Minimum Roles

Cashier; Senior Cashier; Fee Administrator; Finance Manager; Campus Head; Trust CFO; Auditor (read-only); School System Admin (no posting); Platform Super Admin (break-glass only).

### 34.2 Segregation and Authentication

**FIN-SEC-001** — Same user cannot create and approve concession/waiver/refund/void/reopen above threshold.

**FIN-SEC-002** — Same user cannot collect and alone sign bank reconciliation.

**FIN-SEC-003** — Permissions scoped by tenant, campus, module, amount limit, head subset, time window.

**FIN-SEC-004** — Break-glass: time-bound, dual approver, mandatory post-incident review within configured days.

**FIN-SEC-005** — All permission grants/revokes audited with granter identity.

**FIN-SEC-006** — **MFA step-up** for waiver, refund, void, period reopen, gate override, opening balance import approval, and break-glass.

**FIN-SEC-007** — Integration charge requests authenticated with source authorization and replay protection.

**FIN-SEC-008** — Bulk export of financial PII requires elevated permission and download audit.

**FIN-SEC-009** — Shared cashier credentials prohibited; each action attributed to individual user.

---

## 35. Audit Trail and Immutability

**FIN-AUD-001** — Every financial event logs: timestamp, user, role, campus, session, FY, device/IP, action, before/after snapshot, reason code, approval chain IDs.

**FIN-AUD-002** — Posted transactions cannot be edited or deleted; reversal only.

**FIN-AUD-003** — Audit log write failure **blocks** financial posting (fail-closed).

**FIN-AUD-004** — Audit retention minimum 10 years; **archival tier**, **legal hold**, and retrieval SLA defined at platform policy level.

**FIN-AUD-005** — Certificate amounts trace to underlying transaction IDs.

**FIN-AUD-006** — Bulk operations log batch ID and per-student outcomes; partial batch failure requires reconciliation report before close.

**FIN-AUD-007** — Integration events log source system and external reference.

**FIN-AUD-008** — Audit storage **tamper-evident** (WORM or equivalent integrity controls); periodic integrity verification.

**FIN-AUD-009** — Platform audit log immutable and separate from tenant audit log (**FIN-TEN-008**).

**FIN-AUD-010** — Whistleblower/anomaly channel for fee irregularities with protected reporter identity per policy.

---

## 36. Revenue Leakage Controls (Zero Leakage Framework)

All controls cross-reference: FIN-COL-001, FIN-EXIT-004, FIN-COL-013, FIN-COL-004, FIN-DEF-003, FIN-DEF-004, FIN-COL-008, gateway idempotency, FIN-ADJ-005, FIN-FS-004, FIN-MAT-007, FIN-ADM-009, FIN-CON-012, FIN-COL-015, FIN-ICT-004, simulation safeguards (**FIN-CFG-005**), FIN-GL-006, FIN-SFA-004, FIN-POR-003, FIN-SEC-006, FIN-AUD-003, FIN-SEC-012 toxic SoD block.

---

## 37. Edge Cases and Uncommon Scenarios (Mandatory Coverage)

**EC-01** — Twin siblings, single payer, split concessions: linked accounts; optional consolidated receipt.

**EC-02** — Divorced parents / split custody: split payer profiles; TC rules per court order (**FIN-EXIT-008**).

**EC-03** — Student death: freeze; compassionate waiver; deposit refund to legal heir with documentation.

**EC-04** — Corporate sponsor payer: third-party record; sponsor reconciliation statement (**FIN-ADM-008**).

**EC-05** — Foreign national fee: FEMA documentation flags (**FIN-TAX-009**); multi-currency deferred to Future Enhancements.

**EC-06** — Mid-session fee hike: future installments only; notification/consent tracking.

**EC-07** — Court order fee stay: Legal Hold (**FIN-SFA-013**).

**EC-08** — Fee dispute in litigation: frozen subset; export for legal.

**EC-09** — Duplicate online payment: idempotent detection; suspense/refund (**FIN-COL-009**).

**EC-10** — External trust pays school for scholarship: grant receipt allocated without double concession.

**EC-11** — Staff lab assistant fee offset via Payroll netting (**FIN-PAY-002**).

**EC-12** — Hostel to day scholar mid-session: credit boarding; assess transport.

**EC-13** — Transport opt-out medical: waiver with certificate.

**EC-14** — Board fee paid but registration withheld: credit or transfer (**FIN-EXM-006**).

**EC-15** — Detained new session: recovery bucket (**FIN-ROL-004**).

**EC-16** — Partial TC / mid-term board exit: custom exit assessment.

**EC-17** — Merged schools / tenant acquisition: opening balance import (**FIN-DEM-007**, **FIN-TEN-007**).

**EC-18** — GST rate change mid-year: new rate forward only.

**EC-19** — Offline collection sync conflict: supervisor merge limits (**FIN-COL-014**).

**EC-20** — Refund to different bank account: extra approval (**FIN-REF-008**).

**EC-21** — Security deposit transfer between siblings: approved transfer.

**EC-22** — RTE incorrect charge: blocked at demand (**FIN-DEM-008**).

**EC-23** — Annual charges exit month 2: pro-rata credit.

**EC-24** — Smart class fee without device issued: dispute link to inventory fulfillment.

**EC-25** — Exam cancelled by school: bulk refund/credit (**FIN-REF-009**).

**EC-26** — Multiple campuses, single bank: campus dimension on deposit.

**EC-27** — Multiple bank accounts by head: online pay routing rules.

**EC-28** — Unidentified UPI: claim queue and SLA (**FIN-COL-015**).

**EC-29** — Cheque in parent name: payer name on receipt.

**EC-30** — Backdated admission: retro demands with late fine waiver approval.

**EC-31** — Retroactive concession: recalculate forward installments only.

**EC-32** — Counter impersonation fraud: ID verification flag at collection.

**EC-33** — TC issued in error: cancellation workflow (**FIN-EXIT-007**).

**EC-34** — Summer overlapping session: isolated accounts; payment allocation (**FIN-SES-008**).

**EC-35** — FY boundary batch cutoff (**FIN-CLOSE-006**).

**EC-36** — Pro-rata rounding: round-off head with accumulation control (**FIN-PR-009**, **FIN-GL-009**).

**EC-37** — Management quota sensitivity: anomaly flag (**FIN-CON-012**); no public portal display of sensitive categories.

**EC-38** — Donation vs fee: hard block (**FIN-GL-006**).

**EC-39** — Stock-out after fee collected: fulfillment/refund (**FIN-MAT-006**).

**EC-40** — Platform tenant SaaS suspended: student fee ops continue (**FIN-TEN-004**).

**EC-41** — Gateway success, allocation failure: suspense until cleared (**FIN-COL-009**).

**EC-42** — Inter-campus in-transit timeout: escalation (**FIN-ICT-004**).

**EC-43** — Gate override expiry: auto-reinstate gate (**FIN-DEF-004**).

**EC-44** — Simulation mode: cannot issue production receipts (**FIN-CFG-005**).

**EC-45** — Bad debt recovered years later: recovery posting (**FIN-ADJ-008**).

**EC-46** — Scholarship trust grant vs donation classification: distinct workflows.

**EC-47** — Payment plan / hardship restructuring: approved reschedule without waiver.

**EC-48** — Collection agency handoff: defaulter account status and internal collection freeze.

**EC-49** — Student name/guardian/PAN change mid-session: document reissue rules for tax receipts.

**EC-50** — Parent pays wrong student: account transfer workflow (**FIN-COL-034**).

---

## 38. Integration with Existing AcademyOS Modules

**Students** — Identity, class, category, campus, status sync; no delete with ledger.

**Academic Session / Promotion** — Session rollover (**FIN-ROL-***).

**Admissions / CRM** — **FIN-ADM-***, **FIN-SFA-004**, **FIN-CRM-001**.

**Attendance** — Optional chronic absenteeism fine linkage — configurable, legally vetted.

**Certificates** — Clearance gates; Fee Paid auto-populate; TC/Migration block; revocation on reversal (**FIN-EXIT-009**).

**Report Cards** — Release gate on defaulter rules.

**Exams** — Exam fee and admit card gate.

**Learning Module** — Access gate configurable.

**ERP Access Control** — Financial roles mapped with SoD.

**Notifications** — Reminders and payment events.

**Super Admin / SaaS Billing** — Strict separation (**FIN-TEN-005**).

---

## 39. Non-Functional Requirements

**FIN-NFR-001** — Batch demand for 10,000 students within agreed SLA.

**FIN-NFR-002** — Counter receipting ≤ 3 seconds P95 under normal load; **peak admission day concurrent receipting** defined per campus load test.

**FIN-NFR-003** — 99.9% availability during fee windows.

**FIN-NFR-004** — Horizontal tenant growth to 10,000+ tenants without business rule change.

**FIN-NFR-005** — ACID guarantees for collection + allocation + receipt + audit atomicity.

**FIN-NFR-006** — Backup and point-in-time recovery per platform policy.

**FIN-NFR-007** — English primary; regional language documents optional future.

**FIN-NFR-008** — Parent portal payment flow accessibility targets.

**FIN-NFR-009** — Business rules versioned; 10+ year archive readability.

**FIN-NFR-010** — PCI scope minimized; no card storage; tokenization only.

**FIN-NFR-011** — Noisy-neighbor isolation for batch jobs during admission peaks.

**FIN-NFR-012** — Historical session query performance targets for auditor access.

---

## 40. Configuration and Policy Management

**FIN-CFG-001** — Policy packs: CBSE private, ICSE, State aided/unaided, International, Franchise group — preloaded, tenant customizable.

**FIN-CFG-002** — Gates, thresholds, approval chains configurable without code change.

**FIN-CFG-003** — Simulation mode: dry-run demand and rollover impact before commit.

**FIN-CFG-004** — Feature flags per tenant for gradual module rollout.

**FIN-CFG-005** — Simulation mode **hard-disabled** for production receipt/certificate issuance; exiting simulation requires dual confirmation and audit entry.

**FIN-CFG-006** — Policy pack versioning when regulations change mid-session; forward application default unless statute mandates otherwise.

---

## 41. Data Migration and Legacy Cutover

**FIN-MIG-001** — Opening balance import: student-wise outstanding, advance, deposit as of cutover with validation totals.

**FIN-MIG-002** — Legacy receipt reference preserved.

**FIN-MIG-003** — Optional parallel run compare legacy vs AcademyOS before cutover.

**FIN-MIG-004** — Reconciliation sign-off before legacy decommission.

**FIN-MIG-005** — Tenant acquisition mapping: campus, series, student merge per **FIN-TEN-007**.

---

## 42. Phase 1 Acceptance Criteria

Phase 1 acceptable when:

1. All fee heads in §7.1 configurable and operational in structures, demands, collections, reports.
2. Multi-tenant, multi-campus, multi-session demonstrated with isolation.
3. Full lifecycle: admission → active → defaulter → exit → alumni with recovery bucket.
4. Maker-checker and MFA on waiver, refund, void, override, reopen above thresholds.
5. Immutable ledger with reversal-only corrections and tamper-evident audit verified.
6. Fee Paid and TC certificates system-derived; manual amounts disabled in production.
7. Session rollover without spreadsheet dependency; simulation dry-run available.
8. Daily collection register and outstanding match manual trial within rounding policy.
9. Parent portal pay and receipt download with allocation integrity.
10. SaaS billing and student billing strictly separated.
11. Dual close checklist operational for session and FY.
12. Suspense, unidentified UPI, and in-transit registers reconcilable to zero at close.
13. RTE validation, pass-through heads, and gate override auto-reinstatement demonstrated.
14. CRM/Admissions binding commitment enforced on confirmation.

---

## 43. Phasing Recommendation (Business Roadmap)

**Phase 1** — Core receivables, dual close basics, controls in §36, CRM commitment, RTE validation, pass-through heads, tamper-evident audit, MFA, receipt verification.

**Phase 2** — Online pay scale, automated recon, defaulter automation, parent app, collection agency handoff, external auditor portal.

**Phase 3** — Transport, Hostel, Library, Inventory integrations; due-to/due-from consolidation; franchise revenue share.

**Phase 4** — GL export, GST e-invoice packs, AP/Payroll/Expense consolidation, NBFC/EMI, full aided-school packs.

**Phase 5** — Advanced analytics, budgeting, multi-currency, AI-assisted recon (see Future Enhancements).

Phasing is guidance; requirements remain valid unless explicitly deferred with sign-off.

---

## 44. Open Questions for Stakeholder Sign-Off

**OQ-01** — Accrual at demand vs collection for trust reporting default?

**OQ-02** — FY Apr–Mar mandatory for all tenants or configurable?

**OQ-03** — Strict vs soft gate default for report cards and exams?

**OQ-04** — Maximum auto late fine cap under local law?

**OQ-05** — Corporate sponsor and third-party payer volume expectations?

**OQ-06** — Inter-campus transfer frequency for group schools?

**OQ-07** — Offline collection mandatory for rural campuses?

**OQ-08** — Donation module same program or separate BRD?

**OQ-09** — RTE portal integration with government systems required?

**OQ-10** — Retention beyond 10 years default for legal holds?

**OQ-11** — Franchise revenue-share formula ownership (Finance vs Contract module)?

**OQ-12** — Accrual recognition timing for pass-through board fees?

---

## 45. Document Control

**Version 2.0** — 2026-06-27 — Production-ready release incorporating architecture review v1.0 findings.

**Supersedes:** BRD-FIN-ACADEMYOS-001 (v1.0)

**Approval Signatures (Pending):** Trust CFO / Finance Head | Product Owner | Compliance | Engineering Lead

---

## 46. Future Enhancements (Medium and Low Priority — Post Phase 4)

The following items were identified in architecture review and are **out of Phase 1–4 scope** but recorded for roadmap planning. They do not relax any requirement above.

### 46.1 Business Scenarios (Deferred)

- PTA / alumni association / building society charges distinct from tuition.
- Photocopy, lab breakage, sports equipment rental micro-charges.
- Re-admission fee after long absence.
- Audit/verification certificate charges beyond generic Certificate Charges.
- Bank guarantee instead of security deposit for select students.
- Education loan disbursement direct to school (bank as payer) — extended NBFC workflows.
- Force majeure fee freeze templates beyond calendar exception events.
- Canteen/parking/wallet-based cafeteria cashless models.
- Competitive exam coaching add-on fees.
- Old transcript authentication charges for alumni after N years.
- Staff mess/housing employee receivables.
- Multi-currency and FX-locked fee structures for international campuses.
- POSH-unrelated but extended child data analytics on fee affordability.

### 46.2 Financial Workflows (Deferred)

- Cash denomination breakdown on shift close for vault management.
- Scheduled trustee report email on collection day.
- Fee comparison certificate for visa applications.
- Annual parent signed fee acknowledgment for fee hikes.
- Letter of demand generation templates from defaulter ladder.
- Partial refund when only one head disputed — extended dispute automation.
- Budget overrun approval gate before bulk ad-hoc event demands.
- Endowment fund allocation to scholarships.
- Imprest replenishment workflow detail beyond petty cash policy statement.
- Fee financing/EMI parent-facing self-service portal beyond FIN-PAY-004 tracking.

### 46.3 Edge Cases (Deferred)

- Student promoted twice in one session (data error correction playbook).
- Wrong class bulk demand reversal UX optimization.
- Leap-year February pro-rata explicit examples in help content.
- Timezone display for abroad parents on portal statements.
- Partial TC edge variants beyond EC-16 baseline.
- 100% concession RTE student zero-receipt reporting register formatting.
- Very long student names on printed receipts — template truncation rules.
- Receipt SMS character limits for balance due.

### 46.4 Revenue Leakage and Audit (Deferred Enhancements)

- Volunteer/intern cashier role certification workflow before grant.
- Device ID logging supplement to IP for mobile cashier audit.
- Rate limiting on parent login brute force.
- Cashier terminal session timeout standardization.
- Continuous ML-based anomaly detection on waiver patterns.

### 46.5 Multi-Tenant / Campus / Session (Deferred)

- Cross-tenant benchmarking for franchise owners (if legally permitted).
- Data residency per tenant region selection beyond platform default.
- Tenant clone/template wizard for rapid greenfield school setup.
- Session naming convention governance (2026-27 vs 2026-2027) UI standardization.
- Cross-campus holiday calendar effect on due dates for cross-enrolled edge cases.

### 46.6 Accounting and Regulatory (Deferred)

- Full budget module integration with FIN-RPT-003.
- TCS on foreign remittance automation detail.
- e-way bill for taxable goods movement if store ships to home.
- Regional language mandatory receipt fields for specific states.
- Consumer forum case management integration beyond Legal Hold status.
- Automated society registrar/charity commissioner form population for all states.

### 46.7 Security (Deferred)

- Hardware security module integration for high-value refund approval.
- Parent portal rate limiting and bot detection extended policies.

### 46.8 Scalability (Deferred)

- Historical "as-of date" snapshot reporting for CFO trend analysis.
- Policy pack combinatorial testing automation at 10,000 tenant scale.

### 46.9 Future Module Conflicts (Monitor During Module BRDs)

- CRM marketing coupon types beyond FIN-CRM-001 baseline.
- Library reading room deposit as separate head — governance review when Library BRD published.
- Fixed Assets smart class utilization linkage for capex justification analytics.
- Tally vs SAP dual-export mapping for rare tenants needing both — FIN-GL-EXPORT-001 extension.
- Hostel infirmary charges split from FIN-TAX infirmary head if Hostel module defines own billing.

---

*End of Business Requirements Document v2.0*
