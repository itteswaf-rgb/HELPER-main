# HELPER vs RESQ feature gap audit

**2 December 2026 · Local Windows project · 137 functional requirements**

The incident workflow works end to end on the local prototype, from citizen submission through authorized review, assignment, messaging, status changes and receipt tracking. The largest gap is the responder’s work after assignment. HELPER records assignments and case progress, but has no responder acceptance, rejection, handover, individual busy state or team performance report.

| Classification | Requirements |
|---|---:|
| IMPLEMENTED AND VERIFIED | 75 |
| IMPLEMENTED, NOT VERIFIED | 22 |
| PARTIALLY IMPLEMENTED | 31 |
| MISSING | 6 |
| NOT APPLICABLE / DEFERRED | 3 |

## Scope and evidence

The matrix follows every A–J bullet in the supplied request. The original source was the local [RESQ Group 09 project report](<C:/Users/user/Downloads/resq-software-engineering-main/resq-software-engineering-main/Mid_Final_Report_Section-G_Group-09.docx>). The supplied attachment ends mid-sentence after the classification rules. Existing [SRS completion notes](SRS_COMPLETION.md), [paragraph mapping](SRS_FEATURE_CHECKLIST.md), [test report](TEST_REPORT.md) and [chatbot report](CHATBOT_IMPLEMENTATION_REPORT.md) supplied context. Current code and test assertions determine the findings. Verified means a local working path has evidence. Real delivery, physical devices and hosted performance require separate evidence.

The public board and reviewer desk use [worker.mjs](worker.mjs), [app.js](public/app.js) and the [base schema](schema.sql). The authenticated workspace uses [workspace.mjs](public/workspace.mjs) and the [v2 API router](platform/api.mjs). [Platform tables](migrations/0001_platform.sql) separate accounts, cases, assignments, messages, notifications and audit history. [Operations tables](migrations/0002_operations.sql) support later workflows. [The local adapter](tools/local-db.mjs) runs the SQLite-backed tests. Private account records and live evidence files were unnecessary for this audit.

## Fresh verification

| Run | Result and scope |
|---|---|
| Node test runner over all three test files | **23 passed, 0 failed, 0 skipped.** Platform, operations and bilingual guidance. |
| Workspace browser suite | **Passed** at 390 and 1440 px. Registration, login, reports, SOS, picker, receipts, messaging and staff pages. |
| Operations browser suite | **Passed** at 390 and 1440 px. Station publishing, staff search, scam feedback moderation, human review, alerts and personal export. |
| Public guidance browser suite | **Passed** on both public pages at 320 and 1440 px. |
| Additional in-memory reviewer check | **Passed.** Submitted a community report, confirmed pending status, withheld it with reviewer credentials, tracked its withdrawn status by receipt and verified its exclusion from the public board. The existing suite separately exercises publication and unauthorized reviewer access. |

## Existing workflows with regression evidence

- **Public and private reporting.** Community submissions enter review. Authorized reviewers publish or withhold them. Private citizen cases use scoped access and stay out of the legacy board and review queue. Tests check unauthorized reads, anonymized nearby data, evidence restrictions, receipts and both sides of private messaging.
- **Dispatch and accountability.** Staff verify cases and assign responders within the department. Responders update status and share positions. The operations test injects a failure into the status transaction, verifies rollback of status, history, audit and owner notice, then retries and checks exactly one of each dependent record. The simulated API error in the test output is expected.
- **Incident and SOS location.** The workspace browser exercises a clicked report pin, keyboard-panned SOS map centre and a cleared landmark-only submission. It checks zero form GPS requests before explicit activation, delivers a delayed GPS callback after manual selection and checks the submitted values against SQLite. Both forms receive HTTP 201 from `POST /api/v2/cases`. Foreground alert sharing under the separately selected “always” preference is distinct.
- **Guidance and authentication.** Anonymous visitors can use reviewed English and Bangla guidance on the board and directory. Deterministic matching and the private reporting assistant are present alongside a separate statistical classifier. Login tests cover pending activation, OTP, remember-me, lockout, TOTP, recovery and revocation.

## Differences from the original report

The original specifies automatic incident GPS and nearby access to responder locations. HELPER intentionally requests incident GPS on explicit action and restricts precise responder positions to authorized viewers. Direct 999 links, local staff coordination and development notifications are implemented at different levels from live emergency dispatch. No live agency dispatch or real emergency call was exercised.

The original also describes high-concurrency registration and million-session login, hardware biometrics, map latency, mobile battery use, cross-platform delivery, strong encryption and government security standards. Local tests cover some timing and a 1,000-recipient database fanout. They do not establish those deployment targets, end-to-end encryption, compliance, physical biometric sign-in or production availability.

## A. Registration and authentication

Evidence includes [platform/auth.mjs](platform/auth.mjs), [platform/core.mjs](platform/core.mjs), [platform/passkeys.mjs](platform/passkeys.mjs), [platform/delivery.mjs](platform/delivery.mjs), [public/signin.mjs](public/signin.mjs), [tests/platform.test.mjs](tests/platform.test.mjs).

| Requirement | Status | Evidence and boundary |
|---|---|---|
| Citizen registration | IMPLEMENTED AND VERIFIED | Registration creates a pending citizen and the browser completes activation and sign-in. |
| Full name, phone, email and password | IMPLEMENTED AND VERIFIED | Registration validates and persists all four fields. Login accepts the verified identifier. |
| Duplicate account prevention | IMPLEMENTED AND VERIFIED | Platform tests separately repeat email and phone and expect rejection. |
| Email/phone verification | IMPLEMENTED AND VERIFIED | Local email and SMS challenges gate activation. The browser consumes both development codes. |
| OTP verification | IMPLEMENTED AND VERIFIED | Challenge verification, expiry and login are exercised. |
| CAPTCHA or equivalent bot protection | PARTIALLY IMPLEMENTED | The registration gate rejects invalid tokens and supports Turnstile. The shipping local adapter accepts a fixed development token, so effective bot protection requires a configured deployment. |
| Password reset | IMPLEMENTED AND VERIFIED | Recovery challenge, reset and session invalidation are exercised. |
| Failed-login protection | IMPLEMENTED AND VERIFIED | Five wrong passwords trigger a 15-minute lock. Tests check the timestamp and blocked login. |
| Session management | IMPLEMENTED AND VERIFIED | Session listing, expiry fields and revocation are implemented. Revoked sessions lose API access. |
| Remember-me functionality | IMPLEMENTED AND VERIFIED | The login test checks the extended expiry on the issued session. |
| New-device/login notifications | IMPLEMENTED, NOT VERIFIED | Login compares User-Agent with prior sessions and queues an in-app notice and email for a new device signature. No dedicated assertion of first versus repeat login. |
| Two-factor authentication | IMPLEMENTED AND VERIFIED | Password plus OTP and enrolled TOTP login are exercised. Physical passkey sign-in is unverified. |
| Secure account management | IMPLEMENTED AND VERIFIED | Sensitive actions check the current password. Tests exercise export, session revocation and erasure boundaries. |

## B. Authority and administrator registration

Evidence includes [platform/auth.mjs](platform/auth.mjs), [platform/staff.mjs](platform/staff.mjs), [platform/core.mjs](platform/core.mjs), [public/staff.mjs](public/staff.mjs), [tests/platform.test.mjs](tests/platform.test.mjs), [tests/operations.test.mjs](tests/operations.test.mjs).

| Requirement | Status | Evidence and boundary |
|---|---|---|
| Verified authority registration | PARTIALLY IMPLEMENTED | Local authority intake, employee ID and manual approval exist. Official identity matching needs an authorized registry. |
| Department and designation information | IMPLEMENTED AND VERIFIED | Authority import validates department, designation and office and creates a pending record. |
| Employee/official ID information | IMPLEMENTED AND VERIFIED | Authority creation requires an employee document and encrypts its value. Import exercises this path. |
| Authority verification and approval | IMPLEMENTED AND VERIFIED | Staff approval records the decision. Activation also requires verified contacts. Operations tests check approval notification. |
| Authority rejection | IMPLEMENTED, NOT VERIFIED | Reject stores rejected status, records a reason, revokes sessions and queues notices. No targeted rejection assertion found. |
| Multi-level administrator and authority roles | IMPLEMENTED AND VERIFIED | Role-specific access is exercised for central staff, department supervisors, responders and citizens. |
| Supervisor permissions | IMPLEMENTED AND VERIFIED | Review, dispatch and cross-department restrictions are tested with supervisor credentials. |
| Role and permission management | IMPLEMENTED, NOT VERIFIED | Staff APIs change verified personnel roles and permission rules with grant checks. Grant/revoke lifecycle coverage is incomplete. |
| Bulk authority/personnel registration | IMPLEMENTED AND VERIFIED | Bulk import checks permissions, creates pending staff and reports duplicate rows. |
| Authority account suspension/deactivation | IMPLEMENTED AND VERIFIED | Staff can suspend or deactivate accounts and revoke sessions. Suspension is exercised directly. |
| Authority activity audit logs | IMPLEMENTED AND VERIFIED | Actions append audit records. The operations suite checks scoped access and pagination. |
| Multi-factor authentication for privileged accounts | IMPLEMENTED, NOT VERIFIED | Password login uses a second-factor challenge across roles. Browser staff fixtures use seeded sessions. No complete privileged MFA sign-in test found. |

## C. Citizen dashboard

Evidence includes [public/citizen.mjs](public/citizen.mjs), [public/case.mjs](public/case.mjs), [public/services.mjs](public/services.mjs), [platform/cases.mjs](platform/cases.mjs), [platform/accounts.mjs](platform/accounts.mjs), [tests/browser-operations.mjs](tests/browser-operations.mjs).

| Requirement | Status | Evidence and boundary |
|---|---|---|
| Nearby emergency alerts | IMPLEMENTED AND VERIFIED | Verified nearby reports notify the matching area. The integration fixture checks nearby and distant users. |
| Reported incident history | IMPLEMENTED AND VERIFIED | The owner can list submitted cases. Browser and export workflows retrieve real records. |
| Incident status and tracking | IMPLEMENTED AND VERIFIED | Case detail and receipt lookup return current status and change time. |
| Incident location and timestamps | IMPLEMENTED AND VERIFIED | Case records carry area, landmark, coordinates and timestamps. Case detail renders location and creation time. |
| Emergency contacts management | IMPLEMENTED AND VERIFIED | Owner-scoped contacts support add, edit and remove. Trusted-contact sharing is exercised. |
| Notification centre | IMPLEMENTED AND VERIFIED | Account-scoped notices support read state, mark-all and pagination, including browser coverage. |
| Safety announcements | IMPLEMENTED AND VERIFIED | Staff broadcasts reach matching residents and appear in notification history. |
| Nearby authorities and emergency services | IMPLEMENTED AND VERIFIED | The directory and service map display a station created through the staff workflow. |
| Search and filtering of previous reports | IMPLEMENTED, NOT VERIFIED | My reports supports text, area, stage, type and dates. Dedicated combined owner-search and date boundary assertions were not found. |
| Emergency response feedback and ratings | IMPLEMENTED AND VERIFIED | Resolved-case ratings enforce reporter and case ownership rules. |
| Suspicious-user/scammer reporting | PARTIALLY IMPLEMENTED | Case-linked scam feedback reaches moderators. A standalone report against an arbitrary account was not found. |
| SOS access | IMPLEMENTED AND VERIFIED | The SOS form requires confirmation and submits a persisted SOS case. |

## D. Incident reporting

Evidence includes [public/citizen.mjs](public/citizen.mjs), [public/case.mjs](public/case.mjs), [platform/cases.mjs](platform/cases.mjs), [tests/browser.mjs](tests/browser.mjs), [tests/platform.test.mjs](tests/platform.test.mjs), [tests/operations.test.mjs](tests/operations.test.mjs).

| Requirement | Status | Evidence and boundary |
|---|---|---|
| Emergency category selection | IMPLEMENTED AND VERIFIED | The form and server enforce the emergency category list. Tests submit and filter Fire cases. |
| Incident severity and priority | IMPLEMENTED AND VERIFIED | Reports accept priority. SOS enforces critical severity on the server. |
| GPS location | IMPLEMENTED AND VERIFIED | Explicit GPS invokes the browser location API. Tests control the callback. Physical sensor accuracy remains unmeasured. |
| Manual location selection | IMPLEMENTED AND VERIFIED | Mouse selection and keyboard panning plus Use map centre are exercised against the real cases endpoint. |
| Incident description | IMPLEMENTED AND VERIFIED | Validated descriptions persist and appear in case detail. |
| Photo and video evidence | IMPLEMENTED AND VERIFIED | Image and video fixture uploads, private retrieval and invalid media rejection are exercised. |
| Number of people affected | IMPLEMENTED, NOT VERIFIED | Client and server validate the optional affected count and display it. No focused round-trip assertion found. |
| Anonymous reporting | IMPLEMENTED AND VERIFIED | Nearby projections omit identifying and private fields. Staff access remains scoped. |
| Direct 999 calling | IMPLEMENTED, NOT VERIFIED | The directory exposes a tel:999 link and the browser checks it. Actual device dialer handoff is unverified. |
| Citizen/responder communication | IMPLEMENTED AND VERIFIED | Both reporter and responder can send private messages. A nearby observer is denied. |
| Incident visibility on relevant maps | IMPLEMENTED AND VERIFIED | Verification, nearby visibility and area determine inclusion. Tests assert scope and category filtering. |
| Response status tracking | IMPLEMENTED AND VERIFIED | Dispatch and stage transitions appear in case detail, history and receipt lookup. |
| Responder location visibility | PARTIALLY IMPLEMENTED | The reporter and authorized staff see assigned responder positions. Nearby public projections omit private responder tracks. |
| Additional incident updates | IMPLEMENTED AND VERIFIED | Additional updates append to the timeline and notify participants. |
| False-alarm reporting | IMPLEMENTED AND VERIFIED | Owner false-alarm handling withdraws visibility. Closed-case restrictions are tested. |
| Resolution confirmation | IMPLEMENTED AND VERIFIED | The help-arrived workflow records resolution. Tests check the resulting stage. |
| Feedback on response | IMPLEMENTED AND VERIFIED | Owner-only responder feedback and post-resolution rules have regression coverage. |
| Spam and report-rate limiting | IMPLEMENTED AND VERIFIED | Four concurrent submissions yield three creations and one rejection within the rolling window. |

## E. Responder and dispatch operations

Evidence includes [platform/cases.mjs](platform/cases.mjs), [platform/staff.mjs](platform/staff.mjs), [public/case.mjs](public/case.mjs), [migrations/0001_platform.sql](migrations/0001_platform.sql), [tests/platform.test.mjs](tests/platform.test.mjs).

| Requirement | Status | Evidence and boundary |
|---|---|---|
| Responder profiles | PARTIALLY IMPLEMENTED | Staff accounts store identity, designation and department. Operational responder profiles with skills and workload are incomplete. |
| Responder verification | PARTIALLY IMPLEMENTED | Local approval and contact checks gate activation. Official responder credential verification is external. |
| Department/team association | IMPLEMENTED AND VERIFIED | Assignment enforces responder department and validates the selected team. Department-scoped dispatch is exercised. |
| Availability management | PARTIALLY IMPLEMENTED | A team can be marked available and unavailable teams are rejected. Individual shift availability is absent. |
| Online/offline and busy states | MISSING | No operational responder presence or busy-state transitions found. Active account status controls authentication. |
| Assignment based on incident priority and availability | PARTIALLY IMPLEMENTED | A dispatcher selects staff from the department and may choose an available team. No priority-and-workload assignment policy found. |
| Assignment acceptance and rejection | MISSING | No accept/decline action or assignment decision record found. |
| Responder status updates | IMPLEMENTED AND VERIFIED | Assigned responders can update case stage and their position. |
| Incident handover | MISSING | No transfer of responsibility with outgoing and incoming responders and a handover record found. |
| Multiple responders or teams assigned to one incident, where appropriate | IMPLEMENTED, NOT VERIFIED | Separate assignments are keyed by case and responder and may carry a team. Multi-responder coexistence lacks a dedicated assertion. |
| Completion records | PARTIALLY IMPLEMENTED | Resolution stage and timestamped case history exist. Per-assignment completion sign-off is absent. |
| Resolution details and evidence | PARTIALLY IMPLEMENTED | Updates and private attachments can document an outcome. Closure does not collect a structured resolution or link closing evidence. |
| Response-time tracking | PARTIALLY IMPLEMENTED | Analytics measure creation to first assignment. Arrival, completion and full resolution intervals are incomplete. |
| Responder activity history | PARTIALLY IMPLEMENTED | Case history and audit rows record actions. A consolidated per-responder operational history is absent. |
| Responder/team performance reporting | MISSING | No per-responder or per-team performance report found. Existing response averages are aggregated by staff scope. |

## F. Notifications and alerts

Evidence includes [platform/delivery.mjs](platform/delivery.mjs), [platform/live.mjs](platform/live.mjs), [platform/staff.mjs](platform/staff.mjs), [public/workspace.mjs](public/workspace.mjs), [platform/accounts.mjs](platform/accounts.mjs), [tests/operations.test.mjs](tests/operations.test.mjs).

| Requirement | Status | Evidence and boundary |
|---|---|---|
| Authority incident notifications | IMPLEMENTED AND VERIFIED | Case creation schedules department-scoped staff notices. Local dispatch tests exercise assignment and notification flows. |
| Nearby citizen notifications | IMPLEMENTED AND VERIFIED | Verified area-matched alerts and SOS overrides have regression coverage. |
| Real-time updates | PARTIALLY IMPLEMENTED | Foreground polling refreshes the workspace, with optional event-stream support. Hosted end-to-end and background latency are unverified. |
| In-app notifications | IMPLEMENTED AND VERIFIED | Persisted account-specific notices are exercised through the API and browser. |
| Push notifications | NOT APPLICABLE / DEFERRED | FCM delivery requires credentials and a registered device token. Foreground browser notifications are separate. |
| SMS notifications | NOT APPLICABLE / DEFERRED | SMS adapter and retry queue exist. Tests use a development recipient adapter. Carrier delivery is unverified. |
| Email notifications | NOT APPLICABLE / DEFERRED | Email adapter and queue are exercised locally. Delivery to an external mailbox requires a configured provider. |
| Notification history | IMPLEMENTED AND VERIFIED | Notification history is paginated and scoped. Read state and bulk marking are tested. |
| Delivery status tracking | PARTIALLY IMPLEMENTED | The queue records attempts, failures and provider submission. Recipient delivery confirmations are absent. |
| Notification preferences | IMPLEMENTED AND VERIFIED | Silent mode, channel preferences and SOS overrides are exercised. |
| Area-specific public safety announcements | IMPLEMENTED AND VERIFIED | Area broadcasts include matching citizens and exclude other areas. Optional bounds use recent shared locations. |
| Evacuation and emergency warnings | IMPLEMENTED AND VERIFIED | Evacuation and emergency warning broadcasts are exercised, including a 1,000-recipient local fixture. |
| Notification targeting by location, category and severity | PARTIALLY IMPLEMENTED | Area, geographical bounds, department and critical-mode rules exist. Per-category sound choices do not implement arbitrary category-based audience targeting. |

## G. Live maps

Evidence includes [public/citizen.mjs](public/citizen.mjs), [public/case.mjs](public/case.mjs), [public/staff.mjs](public/staff.mjs), [platform/cases.mjs](platform/cases.mjs), [platform/extras.mjs](platform/extras.mjs), [tests/platform.test.mjs](tests/platform.test.mjs).

| Requirement | Status | Evidence and boundary |
|---|---|---|
| Interactive incident map | IMPLEMENTED AND VERIFIED | Leaflet draws scoped incident markers with case links. Verified incident data and interactive map controls are exercised. |
| Incident category markers | PARTIALLY IMPLEMENTED | Several incident types have distinct marker colours. Crime and other emergencies share a fallback, and resolved markers use the status colour. |
| Severity indicators | PARTIALLY IMPLEMENTED | Case details display severity. Marker and popup rendering lack a dedicated severity indicator. |
| Incident timestamps | IMPLEMENTED, NOT VERIFIED | Marker popups render the changed timestamp when supplied. No dedicated timestamp display assertion found. |
| Incident status indicators | IMPLEMENTED, NOT VERIFIED | Marker popups render stage and resolved styling. All stage presentations have not been exercised. |
| Incident-type filters | IMPLEMENTED AND VERIFIED | Nearby queries filter by category. Integration tests compare Fire and Crime results. |
| Time-range filters | IMPLEMENTED, NOT VERIFIED | Time ranges and custom dates produce server-side filters. Dedicated boundary tests were not found. |
| Dynamic responder location updates | IMPLEMENTED AND VERIFIED | Consecutive responder position updates reach the authorized owner. The detail view refreshes markers. |
| Nearby incident awareness | IMPLEMENTED AND VERIFIED | Nearby visibility is limited to verified, opted-in cases in the relevant area. Locations are approximated. |
| Responder route visualization | MISSING | No responder path, route geometry or directions rendering found. |
| Geographic incident analysis | IMPLEMENTED, NOT VERIFIED | Staff analytics group verified incidents by area with minimum counts and aggregate coordinates. Geographic accuracy is unverified. |
| Heatmaps | PARTIALLY IMPLEMENTED | Staff risk maps draw area circles scaled by historical crime counts. A continuous density heat layer was not found. |

## H. Administrator and authority dashboards

Evidence includes [platform/staff.mjs](platform/staff.mjs), [platform/accounts.mjs](platform/accounts.mjs), [public/staff.mjs](public/staff.mjs), [public/moderation.mjs](public/moderation.mjs), [tests/operations.test.mjs](tests/operations.test.mjs), [tests/browser-operations.mjs](tests/browser-operations.mjs).

| Requirement | Status | Evidence and boundary |
|---|---|---|
| Central incident monitoring | IMPLEMENTED AND VERIFIED | Central staff can open the authority queue. Department and assigned-responder restrictions are enforced. |
| Incident verification | IMPLEMENTED AND VERIFIED | Authorized staff validate or flag an incident. Verification gates visibility and dispatch. |
| Incident priority/triage | PARTIALLY IMPLEMENTED | Severity is recorded and SOS is critical. No dedicated staff reprioritization workflow found. |
| Assignment management | IMPLEMENTED AND VERIFIED | Staff assign a verified case to an active department responder. The responder can then access the case. |
| Authority management | IMPLEMENTED AND VERIFIED | Personnel import, approval, department scope and account controls are implemented and exercised. |
| User management | IMPLEMENTED AND VERIFIED | Staff user search and account actions enforce permissions and department scope. |
| Suspicious report review | IMPLEMENTED AND VERIFIED | Duplicate flags and human-review requests appear in staff views. Review closes outstanding requests. |
| User suspension | IMPLEMENTED AND VERIFIED | Suspension revokes access and a suspended user's session is rejected. |
| Incident reports and exports | PARTIALLY IMPLEMENTED | Staff can inspect the queue and summaries. The tested JSON download is personal. No staff incident-dataset export found. |
| Response-time analytics | PARTIALLY IMPLEMENTED | Mean time to first assignment is calculated. Full response and resolution-time breakdowns are absent. |
| Incident trend analytics | IMPLEMENTED, NOT VERIFIED | Staff analytics aggregate categories, days and areas. Trend numerical accuracy lacks a dedicated fixture. |
| Geographic heatmaps | PARTIALLY IMPLEMENTED | Historical crime circles use area aggregates. A density heatmap is incomplete. |
| System health monitoring | IMPLEMENTED AND VERIFIED | Authorized system status exposes database timing, maintenance, runtime and delivery state. External uptime monitoring is outside this check. |
| Alert configuration | IMPLEMENTED, NOT VERIFIED | Authorized staff can persist alert interval settings. No targeted assertion of a changed interval taking effect found. |
| Data-retention settings | PARTIALLY IMPLEMENTED | Retention settings and periodic maintenance exist. Complete case-evidence retention and purge coverage is absent. |
| Role and permission administration | IMPLEMENTED, NOT VERIFIED | Staff role grants and permission rules have server enforcement. Full administrative grant/revoke scenarios lack direct coverage. |

## I. AI engine

Evidence includes [platform/intelligence.mjs](platform/intelligence.mjs), [platform/extras.mjs](platform/extras.mjs), [public/workspace.mjs](public/workspace.mjs), [public/guidance-match.mjs](public/guidance-match.mjs), [tests/guidance.test.mjs](tests/guidance.test.mjs), [tests/guidance-browser.mjs](tests/guidance-browser.mjs).

| Requirement | Status | Evidence and boundary |
|---|---|---|
| Spam and false-report detection | PARTIALLY IMPLEMENTED | Repeated descriptions and histories of reports marked false can flag a case. No general validated false-report detector. |
| Incident classification | IMPLEMENTED AND VERIFIED | Tests exercise keyword fallback and a local Naive Bayes classifier trained on labelled examples. |
| AI-assisted report categorization | IMPLEMENTED AND VERIFIED | The reporting assistant uses the classifier and lets the citizen confirm the category. |
| Confidence scores | MISSING | Per-incident confidence is neither returned by the classifier nor shown. Aggregate model accuracy has a different meaning. |
| Human review of uncertain results | PARTIALLY IMPLEMENTED | Citizens can request human review and staff can resolve it. No classifier uncertainty threshold routes cases automatically. |
| Historical incident trend analysis | IMPLEMENTED, NOT VERIFIED | Historical counts, area trends and a held-out classification metric are computed. Trend outputs lack a numerical regression. |
| High-risk area prediction | PARTIALLY IMPLEMENTED | The risk view projects volume from four weeks of verified history. Predictive validity and geographic risk calibration are unverified. |
| Response recommendations | PARTIALLY IMPLEMENTED | Dispatch reference shows responder counts for similar resolved cases. Actionable case-specific recommendations are limited. |
| Emergency reporting chatbot | IMPLEMENTED AND VERIFIED | Public English/Bangla deterministic guidance and the authenticated reporting assistant both exist. Matching, safe fallback, language switching and the public widget are tested. |
| Privacy safeguards for AI processing | IMPLEMENTED AND VERIFIED | Public guidance processes text locally with bounded in-memory history. Classifier training uses verified local cases. Private case access is covered separately. |

## J. Settings and preferences

Evidence includes [public/settings.mjs](public/settings.mjs), [platform/accounts.mjs](platform/accounts.mjs), [platform/extras.mjs](platform/extras.mjs), [public/quick-guidance.mjs](public/quick-guidance.mjs), [tests/browser-operations.mjs](tests/browser-operations.mjs), [tests/platform.test.mjs](tests/platform.test.mjs).

| Requirement | Status | Evidence and boundary |
|---|---|---|
| Profile editing | IMPLEMENTED, NOT VERIFIED | Profile updates validate fields, challenge changed contacts and revoke sessions. Full profile-edit round trip lacks a focused test. |
| Password changes | IMPLEMENTED, NOT VERIFIED | A current password is required for a profile password change and sessions are revoked. Recovery is tested separately. |
| Profile pictures | IMPLEMENTED, NOT VERIFIED | JPEG/PNG upload is validated, persisted and privately served. No full avatar upload/readback assertion found. |
| Session/device management | IMPLEMENTED AND VERIFIED | Devices and sessions can be listed and revoked. Revoked credentials fail subsequent requests. |
| Account deletion | IMPLEMENTED AND VERIFIED | Authenticated erasure removes identifiers, active sharing and access. Case/audit history has separate retention semantics. |
| Anonymous reporting preferences | IMPLEMENTED, NOT VERIFIED | Preferences supply the reporting form's anonymous default. Anonymous submission is tested separately. |
| Incident visibility preferences | IMPLEMENTED, NOT VERIFIED | Stored visibility sets the form default. Nearby versus authority-only access is tested at case level. |
| Location permission/preferences | IMPLEMENTED AND VERIFIED | Location preferences control GPS access. The report and SOS tests verify explicit acquisition and late callback protection. Always-on foreground alert sharing is a separate preference. |
| Two-factor authentication settings | IMPLEMENTED AND VERIFIED | TOTP enrollment requires confirmation and a valid code. The subsequent login is exercised. |
| Notification preferences | IMPLEMENTED AND VERIFIED | Channel and silent/critical preferences influence outbound notifications in integration tests. |
| Emergency contacts | IMPLEMENTED AND VERIFIED | Trusted contact creation and scoped sharing are tested. Contact editing and removal are owner-scoped. |
| Dark/light theme | IMPLEMENTED, NOT VERIFIED | Stored theme is applied to the workspace. A targeted dark/light rendering assertion was not found. |
| Language preferences | PARTIALLY IMPLEMENTED | English/Bangla preference persistence and bilingual guidance are verified. Workspace translations remain incomplete. |
| Saved report management | PARTIALLY IMPLEMENTED | Owners can list, update and export their reports. Individual archive or deletion controls were not found. |
| Chat history management | PARTIALLY IMPLEMENTED | Public guidance history can be cleared and case messages can be exported. Individual case-chat history management is limited. |
| Emergency log management | PARTIALLY IMPLEMENTED | Case timelines and personal exports preserve emergency events. Independent emergency-log management is absent. |
