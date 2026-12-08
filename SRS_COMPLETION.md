# HELPER SRS verification · 2 December 2026

## Registration challenge update · 5 December 2026

The registration page and API no longer use CAPTCHA. The existing rate limits, email codes, duplicate checks and authority identity review remain. Local registration uses the development mailbox. Hosted staging uses Brevo Free for email OTP; one controlled citizen signup was received and verified on 5 December 2026. Phone numbers entered at registration are not verified by this step, and SMS remains unconfigured. The baseline table below records the earlier assessment and is superseded on these points. [Test evidence](TEST_REPORT.md#brevo-free-staging-email-otp--5-december-2026) · [A6 classification](audit/RESQ_HELPER_GAP_AUDIT.md#req-a6)


## G10 geographic route visualization · 4 December 2026

The case map shows labelled straight-line estimates to the incident pin for authorized staff and assigned responders with valid, recent shared location data. Separate markers identify the recorded points. Tests covered scope and department isolation, multiple responders, unavailable locations and requests, and mobile and desktop layouts. All 48 Node tests and five browser suites passed. [Test evidence](TEST_REPORT.md) · [Audit classification](audit/RESQ_HELPER_GAP_AUDIT.md#req-g10)
Compared the shipping Windows source with the published RESQ report (main at 964b189, README and report only). SRS_FEATURE_CHECKLIST.md contains the paragraph-level mapping. TEST_REPORT.md and CHATBOT_IMPLEMENTATION_REPORT.md supply test evidence.

| SRS module | Implemented and tested | Other classification and remaining work at baseline |
|---|---|---|
| Registration | Citizen enrollment, duplicate checks, local verification, manual approval | Blocked by external dependency: real email/SMS, government identity and production CAPTCHA. |
| Authority registration | Department enrollment, approval, import, role grants | Blocked by external dependency: official agency verification. |
| Authentication | Password, OTP, TOTP, lockout, session and recovery | Implemented but not fully verified: hardware passkeys. Not implemented: million-session capacity validation. |
| Dashboard | Reports, SOS, receipts, messages, contacts | Partially implemented: localized navigation, SOS history filtering and operational summaries. |
| Incident reporting | Categories, evidence, severity, GPS, landmarks, manual map selection for incidents and SOS, anonymity, visibility, replay protection and history | Partially implemented: duplicate detection. SOS shares the documented submission limit. |
| Notifications | Local queues, delivery retries, critical alerts, read state, preferences and history | Blocked by external dependency: actual email/SMS/push and provider delivery confirmations. |
| Live maps | Scoped neighbourhood projections, responder markers, station map, distance and manual report/SOS pin selection | Partially implemented: heatmaps and polling. Not applicable: public disclosure of private responder tracks. |
| Authority dashboard | Verification, teams, dispatch, case progression, scoped statistics and audit | Partially implemented: availability, decisions, handover, completion, workload and resolution timing. |
| AI engine | Local categorization, repeated-description flags, aggregate trends, bilingual rule-based guidance | Partially implemented: risk and suspicious-report rules. Not applicable: unsupported medical predictions. |
| Settings | Account security, sessions, trusted contacts, privacy, settings and erasure | Partially implemented: complete Bangla coverage, verified district/upazila selections, evidence retention. |

Use the local Node/SQLite adapter, existing public pages and /api/v2 workspace API. The established status transaction and rollback regression remain in place. No live agency dispatch is connected.

## Manual map selection verification · 2 December 2026

Incident and SOS forms support clicking a map point or panning with arrow keys and activating **Use map centre**. The form requests GPS when the user activates **Use my location**. A manual selection takes precedence over an outstanding GPS request.

Edge browser tests exercised incident reporting at 390 and 1440 pixels and SOS at 1440 pixels. They verified a delayed GPS callback, pin removal, a landmark-only submission after clearing, and keyboard-only selection of a map centre. Both forms received HTTP 201 from POST /api/v2/cases. SQLite contained the selected coordinates and correct SOS flag for each pinned submission, and null coordinates for the cleared submission.

All 23 Node tests passed across the platform, operations and bilingual guidance suites, including the atomic case-status rollback and retry regression. The workspace, operations and bilingual guidance browser suites passed. The existing schema supports the picker.

## Incident verification and Dhaka report dates · 2 December 2026

| RESQ requirement | Original defect and correction | Final local evidence |
|---|---|---|
| H2 · Incident verification | A valid decision added review history, which closed the human-review request, but the SQL preserved the old held stage. A valid decision now sets verification and returns a held case to Pending for response in the same batch as history, audit and the owner notice. An existing operational stage such as In Progress is preserved. The case detail shows Verified, and the active flag list excludes verified cases while retaining the underlying analysis. | A reviewer reconsidered a held case from the staff UI. The case left the queue and showed Verified and Pending. The earlier decision, later decision, reviewer and timestamps were present. Guest, owner and out-of-department access checks passed. Public withholding and authority application rejection passed separately. |
| C9 · Citizen report filters, G7 · Map time ranges | Calendar fields were parsed at UTC midnight while report times were displayed in Asia/Dhaka. Both views now query creation time from Dhaka midnight inclusive through the following midnight exclusive. The existing numeric inclusive upper bound remains available to API callers. Lists label creation and update times separately. | Each of the five specified December fixtures appeared on its own Dhaka day exactly once. The map also passed a last-millisecond boundary check. Reading and filtering preserved the stored timestamps. |

**Final evidence:** 25 Node tests, three browser suites and the optional CSV-import invocation passed, with zero failed or skipped. The audit now classifies C9, G7 and H2 as implemented and verified. No migration or backfill was required. An authorized valid decision also corrects an already inconsistent fixture row. Only disposable databases were used.

The implementation changes are in [case handling](platform/cases.mjs), [active staff flags](platform/staff.mjs), [case detail](public/case.mjs), [report filters](public/citizen.mjs) and [date display and bounds](public/ui.mjs). The regressions are in [operations tests](tests/operations.test.mjs) and [operations browser tests](tests/browser-operations.mjs). [Full results](TEST_REPORT.md) · [Updated audit](audit/RESQ_HELPER_GAP_AUDIT.md)

## Integrated responder operations and intelligence · 3 December 2026

| Capability | Working behavior | Local evidence |
|---|---|---|
| Individual duty and availability | **Responder duty** records self-declared available, busy, unavailable or off-duty state with actor and time. The dispatcher sees current availability before offering work. One accepted open assignment makes a responder busy. Completion, transfer or case closure releases this workload constraint. A responder who has never reported duty is labelled **Unreported** and can receive a manual offer. | Scoped directory, blocked offers, competing acceptances and visible duty changes at two viewport widths. |
| Assignment decisions | Each offer has its own ID and pending, accepted or rejected decision. Only the named responder can decide. A rejection records a reason and time. If the last offer is rejected while the case is at Responders Dispatched, the case returns to Pending. Other responders retain their assignments. | API fixtures exercise competing decisions, role restrictions, repeat submissions and multi-team work. Browser fixtures exercise rejection, a new offer and acceptance. |
| Handover | An assigned responder selects a named recipient in the department, an optional receiving team and a reason. The sender remains responsible until acceptance. The receiver can reject and the sender can cancel. Acceptance creates the receiving assignment and ends the outgoing assignment in one database batch with history, audit and notices. | Competing handover requests and decisions, injected rollback, retry, private access before and after transfer and an in-flight message at the moment of transfer. |
| Completion and staff reports | A responsible responder can record assistance provided, referral, inability to complete or another outcome with notes. The report groups work by responder and assigned team and shows both timing sample sizes. Staff can filter on responder, team and assignment dates in Dhaka. Department scope applies to both results and filter choices. | A known fixture produced one 120-second first-update interval and one 360-second completion interval. A completion recorded after a case hold preserved the position shared for a subsequent assignment. |
| Classification confidence | The existing local Naive Bayes classifier supplies a normalized score over the categories represented in its training sample when the narrative has a matching term. Intake stores the suggested category, model label, algorithm version, score basis and any score. A score below 0.70 adds a human-review request. The reporter confirms the category and reviewers control case decisions. | An equal-score example produced 0.5 and entered the review queue. A distinguishing term produced 11/12. Keyword fallback and a trained model without matching terms produced a null score. Browser checks covered both scored and unscored displays. |

**Migration and compatibility.** Migration 0003 adds four tables plus indexes, views and transaction triggers. Each prior assignment receives one legacy work record using its existing dispatcher, responder, team and offer timestamp. Decision, completion and confidence fields stay unknown where evidence is absent. A fresh database passed integrity checks. A populated previous-schema fixture retained its original rows through upgrade and a second start. [Migration](migrations/0003_responder_operations.sql)

**Reporting definitions.** Dates select the offer cohort, from inclusive Dhaka midnight through exclusive midnight after the final day. Total counts assignment attempts including accepted handover successors. Accepted and rejected count explicit decisions. Pending is the current number of unanswered offers. Completed counts recorded outcomes. Requested, pending, accepted, rejected and cancelled handovers belong to the sending assignment. The two means use observed pairs from acceptance to the responder’s first case update or status and to their recorded completion. Missing intervals have zero samples and display as unavailable. Accepted and completed counts can overlap. A dispatcher can change an existing assignment’s team while its responder retains responsibility. Team grouping uses the latest recorded team on the assignment, and the case history and audit retain the change. An individual assignment has no team.

**Where to find it.** Responders use **Responder duty** for decisions and completion and **Open case → Request handover** to initiate a transfer. Dispatchers use **Authority desk → Open case** for offers and assignment history. Staff with analytics permission use **Agency controls → Responder and team performance**. HELPER measures account activity. Actual arrival, field completion time, staff attendance and model calibration require separate evidence. [Implementation](platform/responder-operations.mjs) · [Verification report](TEST_REPORT.md) · [Current audit](audit/RESQ_HELPER_GAP_AUDIT.md)

## Verified application workflows · 4 December 2026

D9 passed the browser-to-dialer handoff check on six links using an isolated recording handler. G11 passed known-count, centroid, department-scope and map-rendering checks. J3 passed image upload, owner isolation, replacement and reload checks on the local application, with binary compatibility also verified in the D1 emulator. All three requirements are now verified for these workflows. The full regression run passed 46 Node tests and five browser suites. [Detailed results and limitations](TEST_REPORT.md) · [Updated classifications](audit/RESQ_HELPER_GAP_AUDIT.md)
