# HELPER requirements checklist

Source: Requirements Analysis, sections 2.1–2.10 of the supplied engineering report, cross-checked against the expanded project brief. Source paragraph numbers below allow each row to be traced back to the report. Status applies to HELPER. Local testing uses development adapters and disposable data.

## Update, 30 November 2026

Tested on Linux with Node.js 22 and disposable data. Windows has not been tested for this update. Rows not listed below keep their earlier status and were not individually re-audited. Earlier rows referred to a PROJECT_STATUS.md that was not in the package. See TEST_REPORT.md.

### Items added or fixed

| Item | Status | Evidence |
|---|---|---|
| Automatic database snapshot before pending migrations | IMPLEMENTED AND TESTED | Migration test and rehearsal with a database created by the previous code. |
| Backup, verify and restore of database, keys and evidence | IMPLEMENTED AND TESTED | Round trip and tamper rejection. |
| Local background maintenance and delivery retries | IMPLEMENTED AND TESTED | Local server test. |
| False-alarm, closed-case and responder-rating permissions | IMPLEMENTED AND TESTED | Server tests. |
| Review queues for human review requests, ratings and scam reports | IMPLEMENTED AND TESTED | Server and browser tests. |
| Older notifications and mark all read | IMPLEMENTED AND TESTED | Server test; mark all in browser. |

### Open items found in this review

| Item | Status | Detail |
|---|---|---|
| SOS and the three-report limit | NEEDS OWNER DECISION | SOS counts toward the limit, so a fourth submission within ten minutes is refused even if it is an SOS. The message directs the user to 999. |
| Instant live updates on localhost | NOT IMPLEMENTED | The local server polls every few seconds. |
| Choosing a manual location on the map | NOT IMPLEMENTED | Manual entry is by area and landmark text. |
| Full Bangla interface | NOT IMPLEMENTED | Partial. New screens are English. |
| Conversational reporting assistant | IMPLEMENTED BUT NOT FULLY TESTED | A short guided form with category suggestion; no GPS or SOS step. |
| Team availability during dispatch | IMPLEMENTED BUT NOT FULLY TESTED | Availability is set by hand. |

### External access still required

| Dependency | Needed | Outstanding behaviour |
|---|---|---|
| Email | RESEND_API_KEY, EMAIL_FROM | Real codes and alerts; delivery receipts. |
| SMS | TWILIO_SID, TWILIO_TOKEN, TWILIO_FROM | Real codes and alerts; delivery receipts. |
| Push | FCM_PROJECT, FCM_ACCESS_TOKEN (short-lived; needs refresh service) | Device enrollment and delivery. |
| CAPTCHA | TURNSTILE_SITE_KEY, TURNSTILE_SECRET | Real bot protection. |
| Identity | IDENTITY_API_URL, IDENTITY_API_TOKEN plus government authorization | NID, passport, birth certificate and face matching. |
| Emergency dispatch and agency rosters | Agreement and interface from the agencies | No report reaches a real emergency service. |
| Biometrics | Physical devices | Passkey flows on real hardware. |

The local launcher (tools/dev.mjs) always uses the development adapters and does not read these variables.

## Requirements

### 2.1 User Registration

| Source | Requirement | Status | Evidence or limitation |
|---|---|---|---|
| 215 | Full Name | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 216 | Phone Number | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 217 | Email | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 218 | Password | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 219 | NID / Passport / Birth Certificate | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 220 | Optional: Face ID, Fingerprint for enhanced security | IMPLEMENTED BUT NOT FULLY TESTED | Passkey ceremony uses WebAuthn. Real device biometrics remain untested. |
| 222 | OTP will be sent to the user’s email/phone number. | BLOCKED BY EXTERNAL DEPENDENCY | External provider, authorization, audit or device validation required. |
| 223 | NID / Birth Certificate / Passport will be verified using a face scan and governmental databases. | BLOCKED BY EXTERNAL DEPENDENCY | Government API adapter exists. Enrollment face-to-document matching requires an identity provider and implementation. |
| 224 | The system should check for duplicate registrations using phone number or email. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 225 | A CAPTCHA mechanism should be used to prevent bot sign-ups. | BLOCKED BY EXTERNAL DEPENDENCY | External provider, authorization, audit or device validation required. |
| 226 | Email verification links should expire after some time (e.g., 15 minutes). | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 228 | We have to ensure secure data storage for user credentials using encryption. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 229 | There must be fast response times for authentication for a smooth user experience. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 230 | The system should handle a high volume of concurrent user registrations without crashes. | IMPLEMENTED BUT NOT FULLY TESTED | Concurrent production traffic at the stated scale has not been tested. |
| 232 | We have to comply with any local data protection laws if it exists | BLOCKED BY EXTERNAL DEPENDENCY | External provider, authorization, audit or device validation required. |
| 233 | We have to get permission from the governmental agencies to use their databases for user authentication with the NIDS/ Birth certificates or Passports. | BLOCKED BY EXTERNAL DEPENDENCY | External provider, authorization, audit or device validation required. |

### 2.2 Authority / Admin Registration

| Source | Requirement | Status | Evidence or limitation |
|---|---|---|---|
| 237 | The system will allow only verified government authorities (e.g., police, fire department, medical teams, disaster response units) and platform admins to register. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 238 | Admins will be registered through the office, their verified employee ID and phone number will be used for the registration process. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 240 | System Admins: Manage the platform, users, and emergency operations. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 241 | Emergency Responders: Receive and respond to reported incidents. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 242 | Supervisors: Oversee emergency response efficiency and manage teams. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 244 | Full name | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 245 | Official designation | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 246 | Government-issued ID (Employee ID or Work ID) | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 247 | Department Name (e.g., Fire Department, Police, Medical Services) | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 248 | Official Email Address | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 249 | Phone Number | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 250 | Secure Password | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 251 | The registration request must go through manual verification by a super admin or a government agency before approval. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 252 | The relevant department (police station, army etc) can bulk register all their personel with the information. | IMPLEMENTED AND TESTED | `tests/platform.test.mjs` authority bulk import. CSV browser check at both widths. |
| 253 | Authorities will receive an email or SMS confirmation once their registration is approved. | BLOCKED BY EXTERNAL DEPENDENCY | Approval now queues both email and SMS (`tests/operations.test.mjs` "approval confirmation"). Development adapter only. Real delivery needs Resend and Twilio credentials. |
| 254 | Admins can assign roles and permissions to other authority members. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 255 | Admins should have an option to deactivate or suspend accounts of inactive or fraudulent users. | IMPLEMENTED AND TESTED | Existing suspension test. New account search and status filter respect agency scope (`tests/operations.test.mjs` "station positions, people search"). |
| 256 | Authorities should be able to link their accounts with government databases | BLOCKED BY EXTERNAL DEPENDENCY | External provider, authorization, audit or device validation required. |
| 258 | Admin and authority data should be stored with end-to-end encryption. | NOT IMPLEMENTED | Passwords are hashed and documents are application-encrypted. Privileged account records and conversations are readable by the authorized server. |
| 259 | The system should allow manual verification while ensuring minimal delay in approval. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 260 | The system should support thousands of authorities and admins without performance issues. | IMPLEMENTED BUT NOT FULLY TESTED | Concurrent production traffic at the stated scale has not been tested. |
| 261 | All authority and admin activities (e.g., user approvals, incident resolutions) should be logged for accountability. | IMPLEMENTED BUT NOT FULLY TESTED | Moderation decisions are audited; audit API now pages through older entries (screen shows latest 100). Not every privileged read is logged. |
| 262 | Registration should be smooth and easy, even for non-technical personnel. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 264 | Compliance with government cybersecurity policies and data protection laws. | BLOCKED BY EXTERNAL DEPENDENCY | External provider, authorization, audit or device validation required. |
| 265 | Must support integration with official government and emergency service databases. | BLOCKED BY EXTERNAL DEPENDENCY | External provider, authorization, audit or device validation required. |
| 266 | Requires multi-factor authentication (MFA) for all admin and authority logins. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 267 | The verification process may require human approval, leading to potential delays in activation. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 268 | Only verified officials should be allowed to access incident reports and manage user-generated data. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |

### 2.3 User Login & Authentication

| Source | Requirement | Status | Evidence or limitation |
|---|---|---|---|
| 272 | Users can log in using their email/phone number and password. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 273 | Two-factor authentication (2FA) can be used via SMS, email, or authenticator apps (Google Authenticator, etc.) | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 274 | Users can reset their password via email/SMS if they forget it. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 275 | A "Remember Me" feature will allow users to stay logged in. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 276 | Users will receive login attempt notifications if their account is accessed from a new device. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 277 | The system will block accounts temporarily after multiple failed login attempts to prevent brute-force attacks or account hacks. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 278 | The system should support authentication using fingerprint, Face ID for mobile users if they want to | BLOCKED BY EXTERNAL DEPENDENCY | External provider, authorization, audit or device validation required. |
| 280 | The login process should complete fast within 2-5 seconds to ensure a smooth experience | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 281 | Use JWT (JSON Web Tokens) or OAuth 2.0 for secure session management. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 282 | The authentication process should be optimized for low power and bandwidth usage, especially for mobile users. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 284 | The login system should be designed to handle millions of concurrent user logins without significant performance loss | NOT IMPLEMENTED | A million-concurrent-login design and capacity validation remain outstanding. |
| 285 | Support integration with Google authenticator, Microsoft authenticator apps, etc. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |

### 2.4 User Dashboard

| Source | Requirement | Status | Evidence or limitation |
|---|---|---|---|
| 289 | When users log in, they should see a dashboard that gives them access to important information. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 290 | The dashboard will show real-time emergency alerts happening nearby. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 291 | The option to report any on-going emergency must be present in this dashboard. This option will take the user to an incident reporting module. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 293 | Status updates (Pending, In Progress, Resolved) | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 294 | Incident location | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 295 | Date and time of the report | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 297 | Name | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 298 | Phone number | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 299 | Email | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 300 | Profile picture | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 301 | There will be an option to add, edit, or remove emergency contacts for quick access in case of an emergency. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 303 | Updates on their reported emergencies | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 304 | Safety tips and alerts | IMPLEMENTED AND TESTED | Existing announcement test. Staff announcement history is department scoped (`tests/operations.test.mjs` "external queue"). |
| 305 | Messages from local authorities | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 306 | Any emergencies near them. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 307 | Users can customize their notifications to receive alerts based on their preferences. | IMPLEMENTED BUT NOT FULLY TESTED | Preferences and silent mode now also filter queued email/SMS/push for nearby and announcement alerts; SOS overrides silence (`tests/operations.test.mjs` "external queue"). "Nearby only" affects browser pop-ups only. |
| 308 | A search with a filtering option will allow users to browse past reports based on date, location, or type of emergency. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 309 | A map will display recent emergency incidents happening nearby. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 310 | A SOS button or option will let users request immediate emergency help. This will alert authorities and nearby people to the user’s location through GPS. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 311 | Users will have the ability to rate and provide feedback on emergency responses to help improve the service and report scammers as well. | IMPLEMENTED BUT NOT FULLY TESTED | Only the reporter can rate responders. New scoped review of ratings and scam reports (`tests/operations.test.mjs` "human review requests", `tests/browser-operations.mjs` at 390px and 1440px). Upheld/dismissed records a decision; it applies no automatic penalty. |
| 312 | Users will be able to see a list of nearby authorities (police, army, medical professionals) as well as view them in the map. | IMPLEMENTED BUT NOT FULLY TESTED | New Nearby services screen: published contacts, optional station position, map and distance computed in the browser (`tests/browser-operations.mjs` at 390px and 1440px, map tiles blocked in test). Real station data and live personnel positions need authorized agency sources. |
| 314 | The dashboard should have a clean and simple design, making it easy for anyone to use. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 315 | Emergency reports and notifications should update in real-time without needing manual refreshes. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 316 | The dashboard should load quickly to ensure a smooth experience. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 318 | The dashboard should be able to handle a large number of users without slowing down. | IMPLEMENTED BUT NOT FULLY TESTED | Concurrent production traffic at the stated scale has not been tested. |
| 319 | Real-time alerts and notifications will be needing a backend that supports fast data streaming. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 320 | The system should support integrations with services like Google Maps for location tracking and Firebase for push notifications. | BLOCKED BY EXTERNAL DEPENDENCY | External provider, authorization, audit or device validation required. |
| 321 | Since many users will be on mobile, the app should be optimized to minimize battery usage. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |

### 2.5 Incident Reporting

| Source | Requirement | Status | Evidence or limitation |
|---|---|---|---|
| 325 | Users can report an emergency in real time (crime, fire, medical emergency, or any other critical situation). | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 326 | The system should automatically get the user’s location using GPS when they report an incident. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 327 | If the user prefers, they can manually enter the location instead of using GPS. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 328 | Users must select the type of emergency from a list (crime, fire, medical, accident, natural disaster, etc.). | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 330 | Description | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 331 | Optional images or videos as proof | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 332 | The number of people affected (if known) | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 333 | Users can call 999 directly from the app. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 334 | The system will provide an option to chat with emergency responders via a built-in messaging system. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 336 | Emergency responders (police, fire department, ambulance services) | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 337 | Nearby users for their awareness | IMPLEMENTED BUT NOT FULLY TESTED | Nearby users are alerted after staff verification. Queued external alerts follow their preferences (`tests/operations.test.mjs` "external queue"). |
| 338 | Users should be able to track the response status (e.g., "Responders Dispatched," "Help on the Way," "Resolved"). | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 339 | The live location of any authority or emergency responder should be shown as well to the nearby people as well as to the person who reported the incident. | NOT IMPLEMENTED | Live individual positions are limited to assigned cases and their participants. Nearby citizens receive reviewed incident locations. |
| 340 | The system should support anonymous reporting for users so only the relevant authority can see the details of who reported. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 341 | Users can provide additional updates to their report (e.g., "situation worsened," "someone injured," or "false alarm"). | IMPLEMENTED AND TESTED | A reporter false alarm now moves the case to False / Needs Review and withdraws community visibility (`tests/operations.test.mjs` "case integrity"). |
| 342 | Once help arrives, users can mark the report as resolved or leave feedback on the emergency response. | IMPLEMENTED AND TESTED | A reporter can no longer mark a closed or false case resolved (`tests/operations.test.mjs` "case integrity"). |
| 343 | The system should prevent spam or false reports by limiting the number of reports a single user can submit within a short time. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 344 | Other users who feel they were saved due to the report can rate or give a feedback on the original user who has reported. | IMPLEMENTED AND TESTED | Existing reporter feedback test; moderation queue added. |
| 346 | Strong security and encryption should be implemented to protect user data and prevent tampering with reports. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 347 | The app should allow for voice-to-text input, so users can report incidents without typing if needed. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 349 | Data security is a priority and so incident details should be stored securely and only accessible to relevant authorities. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 351 | Google Maps API for real-time location tracking | BLOCKED BY EXTERNAL DEPENDENCY | OpenStreetMap and device GPS are used. Google Maps is optional and has no configured API. |
| 352 | The call and chat features should be stable and able to handle multiple users at once without lag. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |

### 2.6 Notifications & Alerts

| Source | Requirement | Status | Evidence or limitation |
|---|---|---|---|
| 357 | Emergency responders (police, fire department, medical teams) when a new incident is reported. | IMPLEMENTED BUT NOT FULLY TESTED | Queued case jobs and retries now run on the local server (`tests/operations.test.mjs` "local server runs maintenance"). No emergency service is connected. |
| 358 | Nearby users when a critical emergency happens in their area. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 360 | Type of emergency (crime, fire, medical, natural disaster, etc.) | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 361 | Location of the incident | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 363 | Push notifications on mobile devices | BLOCKED BY EXTERNAL DEPENDENCY | 30 Nov 2026 (Linux): community alerts queue push for accounts with a stored token. Needs Firebase project, token refresh service and mobile/web enrollment, none of which exist yet. |
| 364 | SMS alerts | BLOCKED BY EXTERNAL DEPENDENCY | 30 Nov 2026 (Linux): community alerts and approvals are queued and delivered to the development mailbox only. Needs Twilio account, sender and delivery callbacks. |
| 365 | Email alerts | BLOCKED BY EXTERNAL DEPENDENCY | 30 Nov 2026 (Linux): community alerts and approvals are queued and delivered to the development mailbox only. Needs Resend (or other) account, verified sender and delivery callbacks. |
| 366 | Authorities should have the ability to send public safety announcements to all users in a specific area (e.g., curfews, evacuation orders). | IMPLEMENTED AND TESTED | Existing area test; history added. |
| 368 | Notifications should be sent within seconds of an emergency being reported. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 369 | It should handle thousands of notifications simultaneously during extreme emergencies | IMPLEMENTED BUT NOT FULLY TESTED | 1,000 in-app recipients under 5 s (re-run). Queue drains 30 messages per 3 s locally, so thousands of external messages would take minutes. Bulk external delivery is unmeasured. |
| 371 | SMS alerts may require third-party services like Twilio or Firebase for delivery. | BLOCKED BY EXTERNAL DEPENDENCY | External provider, authorization, audit or device validation required. |
| 372 | Notifications must work across iOS, Android, and web platforms. | BLOCKED BY EXTERNAL DEPENDENCY | External provider, authorization, audit or device validation required. |

### 2.7 Live-Maps

| Source | Requirement | Status | Evidence or limitation |
|---|---|---|---|
| 376 | Users can view ongoing emergencies on an interactive map. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 378 | Emergency type (with color-coded icons) | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 379 | Time of report | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 380 | Status (Active, Resolved, In Progress) | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 381 | Users can filter incidents by type and time range. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 382 | The app will use real-time GPS tracking to update locations dynamically. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 384 | The map should load and update within 2 seconds. | IMPLEMENTED BUT NOT FULLY TESTED | Local API movement checks passed. Browser, tile network and deployed updates still need timed measurement. |
| 385 | Minimal battery and data usage. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 386 | High accuracy to find exact locations. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 388 | Uses Google Maps API or OpenStreetMap for mapping services. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 389 | Requires permission to access the device’s GPS. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |

### 2.8 Admin & Authority Dashboard

| Source | Requirement | Status | Evidence or limitation |
|---|---|---|---|
| 394 | View reported incidents in real time with location and severity details. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 395 | Assign emergency response teams based on priority and availability. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 396 | Update case statuses (e.g., "Responders Dispatched," "Resolved"). | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 397 | Communicate with users if more details are needed via in-app messaging. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 398 | Generate reports on emergency incidents and response times. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 399 | View statistical analytics for better resource planning. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 400 | Manage system-wide settings like alert frequency and data retention policies. | IMPLEMENTED BUT NOT FULLY TESTED | Retention and inactivity policies now actually run on the local server every 60 s. Retention covers read notifications only, not cases, messages or evidence. |
| 401 | Verify the authenticity of reported incidents before dispatching resources. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 402 | Cross-check user details with national databases for enhanced security. | BLOCKED BY EXTERNAL DEPENDENCY | External provider, authorization, audit or device validation required. |
| 403 | Issue direct responses and real-time updates to complainants. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 404 | Generate criminal activity heatmaps based on historical reports. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 406 | Manage user accounts, including suspending or banning suspicious users. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 407 | Monitor and review flagged or suspicious reports for accuracy. | IMPLEMENTED AND TESTED | Human review requests now have their own scoped queue (`tests/operations.test.mjs` "human review requests"). |
| 408 | Assign and manage permissions for different authority roles. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 409 | Oversee system health and ensure uptime through performance monitoring tools. | IMPLEMENTED BUT NOT FULLY TESTED | New administrator status panel: query time, uptime, memory, last maintenance, queue states, adapter labels (`tests/operations.test.mjs` "station positions", browser check). No external uptime monitoring or history. |
| 411 | High uptime (99.9%) to ensure accessibility during emergencies. | BLOCKED BY EXTERNAL DEPENDENCY | 99.9% requires measured production uptime. |
| 412 | System should support multi-language options for broader accessibility. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 413 | Data visualization should be optimized for mobile and web devices. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 415 | Requires a cloud-based backend for real-time data synchronization. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 416 | Must comply with local and international security standards for government agencies. | BLOCKED BY EXTERNAL DEPENDENCY | External provider, authorization, audit or device validation required. |
| 417 | Integration with government and police databases must follow data protection policies. | BLOCKED BY EXTERNAL DEPENDENCY | External provider, authorization, audit or device validation required. |

### 2.9 AI-Engine Features

| Source | Requirement | Status | Evidence or limitation |
|---|---|---|---|
| 421 | AI should detect and filter false reports or spam submissions. | IMPLEMENTED BUT NOT FULLY TESTED | Duplicate and prior human-review signals flag cases. No validated fraud classifier or automatic rejection. |
| 422 | AI should analyze incident trends to predict high-risk areas. | IMPLEMENTED BUT NOT FULLY TESTED | Four-week count baseline with minimum sample size. Forecast accuracy has not been established. |
| 423 | AI should suggest emergency response recommendations based on past cases. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 424 | AI should automatically categorize reports for faster processing. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 425 | AI should provide a chatbot assistant for users to report incidents quickly. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 427 | AI models should be trained and optimized for accuracy. | IMPLEMENTED BUT NOT FULLY TESTED | Categorization has a holdout evaluation path. Representative, labeled historical data is required. |
| 428 | AI should process reports in real-time without delays. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 429 | Privacy safeguards must be implemented in AI data processing. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 431 | Requires machine learning models trained on historical data. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 432 | AI features should integrate with cloud-based processing for scalability. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |

### 2.10 Settings

| Source | Requirement | Status | Evidence or limitation |
|---|---|---|---|
| 437 | Users can edit profile details (name, phone number, email, profile picture). | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 438 | Users can change their password securely. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 439 | Users can enable or disable biometric login (Face ID, fingerprint). | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 440 | Users can view and manage linked devices (log out from unwanted sessions). | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 441 | Option to delete account permanently, with a confirmation step to prevent accidental deletion. | IMPLEMENTED BUT NOT FULLY TESTED | Erasure also removes live location shares and responder positions, and refuses to remove the last active super administrator (`tests/operations.test.mjs` "account erasure"). Case records, messages and evidence are retained; a legal retention decision is needed. |
| 443 | Users can turn on/off anonymous reporting mode for privacy. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 444 | Manage who can see their reported incidents (only authorities or also nearby users). | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 446 | Always on (real-time tracking). | IMPLEMENTED BUT NOT FULLY TESTED | Foreground, consent-based coarse position for area alerts. Mobile browsers may suspend background work. |
| 447 | Only when reporting an incident. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 448 | Never (manual location input required). | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 449 | Users can set up two-factor authentication (2FA) via email, SMS, or authenticator apps. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 452 | All emergencies | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 453 | Only life-threatening incidents (crimes, fire, medical) | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 454 | Nearby incidents only | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 455 | None (silent mode, except SOS alerts) | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 456 | Customizable alert tones & vibration settings for different emergencies. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 457 | Emergency siren mode for extreme threats (e.g., active shooter, terrorist attack). | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 459 | Add, edit, or remove emergency contacts. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 460 | Choose auto-notify emergency contacts when reporting an incident. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 461 | Set trusted contacts who can track your location in emergencies. | IMPLEMENTED AND TESTED | See local workflow tests in TEST_REPORT.md. |
| 463 | Dark mode / Light mode toggle. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 464 | Language selection (multi-language support). | IMPLEMENTED BUT NOT FULLY TESTED | English and partial Bangla. Full interface localization remains open. |
| 466 | Clear cache and temporary files. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 467 | Manage saved reports, chat history, and emergency logs. | IMPLEMENTED BUT NOT FULLY TESTED | New password-protected JSON download of own records (`tests/operations.test.mjs` "notification pages", browser check). Excludes evidence files. Deleting individual chat or report history is not available. |
| 468 | View storage usage breakdown. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 470 | The settings menu should be easy to navigate, with clear sections and toggles. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 471 | Changes should apply instantly without needing to restart the app. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 472 | Security settings should have additional authentication (e.g enter password again) before making critical changes. | IMPLEMENTED BUT NOT FULLY TESTED | Password re-entry now rate limited (20 per 10 minutes) and required for data download. Contacts and privacy preferences do not ask for it. |
| 473 | Settings should be optimized for both mobile and web versions. | IMPLEMENTED BUT NOT FULLY TESTED | Not individually re-audited. Full acceptance has not been established. |
| 475 | It may require encryption for stored security preferences | NOT IMPLEMENTED | TOTP secrets are encrypted. Preference JSON is not end-to-end encrypted. |
| 476 | Third-party services may be needed for SMS-based 2FA and push notifications. | BLOCKED BY EXTERNAL DEPENDENCY | External provider, authorization, audit or device validation required. |

## Named SRS acceptance scenarios

| Case | Scenario | Status |
|---|---|---|
| UR_001 | Verify user registration with valid data | IMPLEMENTED AND TESTED |
| UR_002 | Check duplicate email registration | IMPLEMENTED AND TESTED |
| UR_002 | Check duplicate email registration | IMPLEMENTED AND TESTED |
| AR_001 | Verify authority bulk registration | IMPLEMENTED AND TESTED |
| IR_001 | Report an incident with image evidence | IMPLEMENTED AND TESTED |
| NT_001 | Test real-time notification delivery | IMPLEMENTED BUT NOT FULLY TESTED |
| GEN_008 | verify login with valid username and password | IMPLEMENTED AND TESTED |
| GEN_007 | Block login after multiple failed attempts | IMPLEMENTED AND TESTED |
| GEN_010 | Check real-time alert display | IMPLEMENTED BUT NOT FULLY TESTED |
| GEN_011 | Update user profile | IMPLEMENTED BUT NOT FULLY TESTED |
| GEN_018 | Filter incidents by time | IMPLEMENTED BUT NOT FULLY TESTED |
| GEN_019 | Filter incidents by type | IMPLEMENTED AND TESTED |
| GEN_020 | Suspend suspicious user | IMPLEMENTED AND TESTED |
| GEN_025 | Permanent account deletion | IMPLEMENTED BUT NOT FULLY TESTED |
| GEN_026 | Change app language | IMPLEMENTED BUT NOT FULLY TESTED |
| GEN_029 | Detect false report | IMPLEMENTED BUT NOT FULLY TESTED |
| GEN_031 | Chatbot assists report | IMPLEMENTED BUT NOT FULLY TESTED |
| SEC_004 | Log security events on unauthorized access attempt | IMPLEMENTED BUT NOT FULLY TESTED |
| SET_005 | Enable and verify trusted contacts location tracking | IMPLEMENTED BUT NOT FULLY TESTED |
| UI_001 | Update an existing report with new information | IMPLEMENTED AND TESTED |
| AI_005 | Predict high-risk areas based on incident trends | IMPLEMENTED BUT NOT FULLY TESTED |
| DAS_002 | View and update incident status | IMPLEMENTED AND TESTED |
| NT_004 | Broadcast emergency announcement to all users in an area | IMPLEMENTED AND TESTED |
| IR_007 | Call 999 directly from the app | IMPLEMENTED BUT NOT FULLY TESTED |
| IR_008 | Limit number of reports per user in a short time | IMPLEMENTED AND TESTED |
| MAP_003 | Verify map accuracy using GPS | IMPLEMENTED BUT NOT FULLY TESTED |
| NT_005 | View notification history | IMPLEMENTED AND TESTED |
| LOGIN_003 | Remember Me functionality | IMPLEMENTED AND TESTED |
| SOS_001 | Send SOS alert | IMPLEMENTED BUT NOT FULLY TESTED |
| MAP_004 | View responder’s live location | IMPLEMENTED BUT NOT FULLY TESTED |
