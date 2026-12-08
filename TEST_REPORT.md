# HELPER verification report

The latest hosted signup verification is documented under [Brevo Free staging email OTP](#brevo-free-staging-email-otp--5-december-2026). Earlier sections retain their historical test evidence.

## CAPTCHA removal · 5 December 2026

The registration screen, API call, hosted configuration check, capability response and content security policy no longer use CAPTCHA or Turnstile. Registration still uses the existing per-IP rate limit, duplicate-account checks, expiring email and phone codes, and identity review. Hosted staging registration remains unavailable while email and SMS delivery are unconfigured. No real contact messages were sent. A6 remains Partial because broad public-traffic bot resistance has not been established. The earlier deployment checklist below describes the previous configuration and is superseded for CAPTCHA.

`npm test` passed 93, failed 0, skipped 0. `node --experimental-sqlite tests/browser.mjs` passed its desktop and mobile workflow. The Wrangler staging dry run and three local Worker checks passed. The initial focused Node run passed 28 and failed 1 because a test fixture used local mode to check a hosted delivery requirement. The fixture was corrected before the full suite. The deployed `itteswaf` Worker then passed five hosted checks covering the registration script, capabilities, remaining delivery requirement, content policy and disabled public incident intake. The change requires no migration.

## Final security verification · 5 December 2026

**Controlled staging pilot.** The current build is ready to enter an access-restricted Cloudflare staging pilot with disposable accounts and an isolated database. Public launch still requires the hosted checks, delivery verification and recovery rehearsal below. This run used local SQLite, local workerd D1 and R2 emulation, a virtual authenticator and mocked delivery. No hosted Worker, production dataset, production key or real email or SMS was used.

### Security findings resolved

- **High — stale sign-in proof across privilege changes.** On checkpoint `54a5b99`, a login code issued before promotion returned a session with the new administrator role. Role and personnel-state changes now revoke sessions and invalidate sign-in, reset, and authenticator enrollment challenges in the same database batch. Pending contact verification codes keep their existing workflow. Tests confirm that prior sessions, codes and enrollment challenges fail and fresh authentication succeeds.
- **High — in-flight passkey revocation bypass.** The previous checkpoint issued a fresh session after the credential had been removed immediately before session creation. Session issuance now requires the verified credential to remain registered. Enrollment consumes a still-valid challenge and writes the credential and audit record in the same transaction, with an active session and unchanged account credentials. A virtual authenticator verified enrollment and sign-in, challenge replay rejection, removal during sign-in and session revocation during enrollment.
- **Secret exposure guard.** Git now ignores key and certificate file extensions in addition to the existing credential and private-data paths. The tracked-path and common credential-pattern checks found no matches. Workerd refused private-file canaries from a disposable copy of `public/`, including a key, SQLite file, mailbox, environment file and bootstrap SQL. These checks cover known patterns and ordinary Git staging. A forced add or a secret in an otherwise public file still needs review.

### Test results

| Run | Passed | Failed | Skipped |
|---|---:|---:|---:|
| Original role-change regression against unpatched code | 0 | 1 | 0 |
| Virtual passkey regression against archived checkpoint `54a5b99` | 0 | 1 | 0 |
| Affected Node suites, first patched run | 75 | 1 | 0 |
| Security suite after correcting the regression fixture database reference | 15 | 0 | 0 |
| `node --experimental-sqlite --test tests/passkey-browser.mjs` | 1 | 0 | 0 |
| Wrangler 4.171.0 dry run using `wrangler.example.jsonc` | 1 | 0 | 0 |
| `node --experimental-sqlite --test tests/cloudflare-smoke.mjs` against the dry-run bundle | 1 | 0 | 0 |

The 61 other affected Node checks passed and were kept as evidence without rerun. The first patched run had already rejected the stale login code when its test reached the fixture error. The corrected security suite also checked the stale recovery code. Affected suites were security, hosted, platform, operations, moderation and responder operations. They covered origin and body limits, per-recipient abuse limits, separate SOS and report quotas, unauthorized writes, department and assignment scope, evidence integrity, deletion, location cleanup and restoring with the original key. The bundled Worker check verified asset routing, private R2 evidence access through the app, D1 case writes and passkey challenge generation. Scheduled maintenance was verified through the hosted handler with disposable bindings. `npm audit --json` queried the registry and returned zero advisories for the lockfile. [Security tests](tests/security.test.mjs) · [Passkey regression](tests/passkey-browser.mjs) · [Cloudflare smoke test](tests/cloudflare-smoke.mjs)

### Staging and public launch checklist

1. **Isolate staging.** Restrict the pilot to authorized testers. Copy the Wrangler example to the ignored staging config and set the real staging Worker name, custom hostname, exact HTTPS `APP_ORIGIN` and staging D1 binding. Keep preview and `workers.dev` routes disabled. Initialize a fresh D1 with `schema.sql` and migrations 0001–0005. For an existing database, verify the target ID and migration history first. [Wrangler template](wrangler.example.jsonc)
2. **Set secrets and operator access.** Use Cloudflare secrets for `APP_SECRET` and provider credentials. Preserve the original application key when restoring existing data. Configure the Turnstile widget for the staging hostname. Keep `REVIEW_KEY` unset and use named reviewers. For a fresh database, follow the offline first-operator bootstrap and protect the generated SQL. Before public launch, rehearse restoring D1, the corresponding evidence objects and the original key together. [Cloudflare deployment instructions](#manual-staging-and-deployment-checklist)
3. **Configure Resend and test receipt.** Verify a sending domain or subdomain you control in Resend. Publish the dashboard's required DNS records, including SPF and DKIM. Create a sending-only API key scoped to that domain, store it as `RESEND_API_KEY`, and set `EMAIL_FROM` to an address on the verified domain. Keep tracking disabled for transactional email containing verification links. In staging, check that an authorized tester actually receives sign-in, verification and recovery messages before expiry. Provider acceptance and a message ID alone do not confirm mailbox receipt. Public self-registration also needs an approved SMS sender and verified delivery on the intended Bangladesh networks. [Resend domain verification](https://resend.com/docs/dashboard/domains/introduction) · [Resend sending access](https://resend.com/changelog/new-api-key-permissions)
4. **Verify hosted security and capacity before public intake.** Keep evidence buckets private, with public domains and `r2.dev` disabled. Confirm that direct bucket reads, cross-account API reads and revoked credentials are denied. Check HTTPS headers, physical passkeys, Cron, queue expiry and backlog, and Workers/D1 CPU and quota behavior under expected traffic. Establish evidence retention, malware handling and incident response procedures before accepting real reports. [R2 private buckets](https://developers.cloudflare.com/r2/buckets/create-buckets/) · [Worker limits](https://developers.cloudflare.com/workers/platform/limits/)

Actual hosted routing, IP headers, bucket policy, Cron delivery, quotas, physical authenticator behavior and provider delivery remain unverified. Evidence validation checks structure and integrity. Malware scanning and metadata removal remain outside the implemented workflow. No migration or dependency update was needed for this final pass.

## Cloudflare deployment readiness · 5 December 2026

The hosted entry requires a canonical HTTPS `APP_ORIGIN`, a valid `APP_SECRET`, D1 and the asset binding before it handles dynamic routes. It rejects development adapters and dummy Turnstile keys. Its session cookie is host-bound, HttpOnly, Secure and SameSite Strict. Prior hosted cookies require a fresh sign-in. The Node loopback adapter keeps its existing cookie and development inbox. Hosted public health returns only a coarse status. Source files, local utilities and Cron's local test route are unavailable to the public site. Hosted account operations that need verification fail before changing accounts if their required delivery channel lacks valid configuration. The hosted default is 30-second polling, with the existing staff override. Cron prioritizes short-lived messages, attempts up to five deliveries and retries up to one pending incident per invocation. [Worker entry](hosted.mjs) · [Wrangler template](wrangler.example.jsonc)

| Verification | Passed | Failed | Skipped |
|---|---:|---:|---:|
| Affected Node suites covering hosted setup, security, platform, operations, moderation, email and SMS | 73 | 0 | 0 |
| `node --experimental-sqlite --test tests/cloudflare-smoke.mjs` against the Wrangler bundle | 1 | 0 | 0 |
| Wrangler dry run with the example config | 1 | 0 | 0 |
| Disposable Wrangler D1 initialization and migration apply | Base schema and 5 migrations | 0 | 0 |

The registry audit initially flagged three high-severity entries along the same Wrangler → Miniflare → `ws` dependency chain. Wrangler moved from 4.169.1 to 4.171.0 and the lockfile now resolves `ws` 8.23.1. The subsequent registry audit reported zero advisories. The browser libraries remain vendored in `public/` and the server bundle includes the existing WebAuthn library. The registry result is a point-in-time check of the lockfile. [Advisory GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr)

### Cloudflare Free and optional services

| Capability | Boundary |
|---|---|
| Worker, static assets and Cron | Free can serve static assets, Worker routes and scheduled invocations within quotas. The template routes HTML and APIs through the Worker and serves public scripts, styles and images asset-first. Workers Free currently limits requests to 100,000 per day, CPU to 10 ms and subrequests to 50 per invocation. Cron on Free also has a 10 ms CPU budget. Large fan-out, bulk imports, uploads and busy queues need staging measurements before using Free for public intake. [Static assets limits](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) · [Worker quotas](https://developers.cloudflare.com/workers/platform/limits/) |
| D1 | Free includes 5 million rows read and 100,000 rows written per day, 500 MB per database and up to 50 queries per Worker invocation. SQLite compatibility passed locally. Busy cohorts and maintenance can exhaust quotas. [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) · [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) |
| Private evidence | Requires a separate R2 subscription with a private Standard bucket, or an equivalently private compatible object store. R2 Standard includes 10 GB-month of free storage and operation allowances, with overage billing. Omit `EVIDENCE` when storage is unavailable. D1's 2 MB per value or row limit is below HELPER's 8 MiB attachment cap. [R2 setup](https://developers.cloudflare.com/r2/get-started/) · [R2 pricing](https://developers.cloudflare.com/r2/pricing/) · [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) |
| Turnstile, delivery and live updates | Turnstile has a Free plan and needs a widget for the exact hostname. Email and SMS require their configured external providers and approved senders. Provider or carrier delivery, pricing and eligibility remain separate. Omit `LIVE` initially and use polling. Free Durable Objects require SQLite backing. Long-lived SSE can consume compute duration. [Turnstile plans](https://developers.cloudflare.com/turnstile/plans/) · [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) |

### Manual staging and deployment checklist

1. Install the locked dependencies with `npm ci` and use Node 22 with SQLite support. Copy `wrangler.example.jsonc` to the ignored `wrangler.staging.jsonc`. Replace the Worker name, custom-domain route, exact HTTPS `APP_ORIGIN` and D1 database name/ID. Use an isolated Worker and database. Keep `workers_dev` and `preview_urls` disabled for the release, and publish assets only from `public/`.
2. On a new, empty staging D1, execute `npx --no-install wrangler d1 execute DB --remote --file schema.sql --config wrangler.staging.jsonc`, then `npx --no-install wrangler d1 migrations apply DB --remote --config wrangler.staging.jsonc`. On an existing D1, confirm its database ID and migration history, record a recovery bookmark and verify backups before applying only pending migrations. [D1 CLI and migration commands](https://developers.cloudflare.com/workers/wrangler/commands/d1/)
3. Set `APP_SECRET` through the Worker secret store. Put the public `TURNSTILE_SITE_KEY` in vars and the corresponding `TURNSTILE_SECRET` in the secret store. For email set protected `RESEND_API_KEY` and the authorized `EMAIL_FROM`. For SMS set protected `TWILIO_SID` and `TWILIO_TOKEN` and configure `TWILIO_FROM`. Registration requires both channels. Keep `REVIEW_KEY`, FCM and identity-provider bindings unset unless you intentionally enable and verify those integrations. Never include local mailboxes, provider credentials or an application key in Wrangler vars or uploaded assets. [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/)
4. To initialize the first operator on a fresh database, inject the target environment's `APP_SECRET` and `HELPER_ADMIN_EMAIL`, `HELPER_ADMIN_PHONE` and `HELPER_ADMIN_PASSWORD` into a private shell. Run `npm run admin:hosted -- bootstrap-admin.sql`. Protect the output as it contains contact information and a salted password hash. After verifying the target, execute `npx --no-install wrangler d1 execute DB --remote --file bootstrap-admin.sql --config wrangler.staging.jsonc`. The SQL adds an operator only when no super administrator already exists. Clear the temporary bootstrap material according to your secret-handling policy. Verify the initial email sign-in in staging. [Offline bootstrap tool](tools/hosted-admin.mjs)
5. For evidence, add an `r2_buckets` entry with `binding: "EVIDENCE"` and the intended private `bucket_name`. Leave `r2.dev` and public custom domains disabled. Check unauthenticated and cross-account reads, attachment headers, queue expiry, Cron backlog, Worker and D1 usage, and real passkeys and provider delivery with authorized fixture destinations before opening public intake. [Private bucket defaults](https://developers.cloudflare.com/r2/buckets/create-buckets/)
6. Create protected off-platform D1 exports and separate R2 copies keyed by evidence ID. Store the original `APP_SECRET` separately with restricted access. D1 Time Travel does not restore R2 or Worker secrets. Rehearse restore and decryption in isolation. An `APP_SECRET` change affects encrypted data, password verification, sessions, outstanding codes and deterministic retry receipts. Plan a controlled re-encryption and credential recovery procedure while the old key is available. For independent provider keys, add the replacement, verify the new Worker version in staging and revoke the old key after cutover. [D1 Time Travel and backups](https://developers.cloudflare.com/d1/reference/time-travel/)

The reproducible local commands are `npx --no-install wrangler deploy --dry-run --config wrangler.example.jsonc --outdir .wrangler/hosted-check-bundle --install-skills=false` followed by the smoke test above. The local migration check used `d1 execute DB --local --persist-to .wrangler/hosted-check-d1 --file schema.sql` and `d1 migrations apply DB --local --persist-to .wrangler/hosted-check-d1`, both with the example config. No remote binding, account, production key or delivery provider was used. Hosted quotas, DNS/TLS, provider delivery, bucket policy and recovery operations remain unverified outside local fixtures.

## Private data and evidence hardening

- **Access and privacy.** Case writes recheck the session, current department and applicable role or assignment inside the write transaction. Evidence downloads recheck private case access after retrieving and verifying the bytes. A team upsert can update only a row in the authorized department, including when two agencies submit the same ID concurrently. The signed-in classifier uses only the reporter's own verified reports, with keyword fallback when the eligible corpus is too small. Staff evaluation uses the department scope, with global access retained for central staff. Existing confidence snapshots keep their historical values and version.
- **Uploads and storage.** New JPEG, PNG, MP4 and WebM uploads require bounded, recognizable container structure. Images have a 40-megapixel limit. Evidence keeps the existing 8 MiB limit and avatars keep the 128 KiB limit. Downloads use the stored byte count and digest and remain attachments. Local assets reject traversal, hidden paths and linked files outside the asset tree. Evidence writes are exclusive and use bounded local reads. Existing evidence bytes are preserved.
- **Data lifecycle and keys.** The last-active-super-administrator guard runs inside the deletion transaction. Profile, preferences, contact and avatar writes recheck account and session state before writing. Cleanup removes expired trusted shares and old alert fixes and clears expired responder coordinates while preserving assignment history. Invalid retention settings cause the affected retention step to be skipped. Backups and restores accept the expected database, keys and flat evidence files, reject path escapes and links, and retain the previous active data directory on restore. Local startup stops if existing key-dependent data lacks its application key. The encryption format and key derivation remain unchanged.

| Verification | Passed | Failed | Skipped |
|---|---:|---:|---:|
| `node --experimental-sqlite --test tests/platform.test.mjs tests/responder-operations.test.mjs tests/operations.test.mjs tests/security.test.mjs tests/moderation.test.mjs` | 70 | 0 | 0 |
| `node --experimental-sqlite --test --test-name-pattern='^(private evidence\|browser enforces\|Privacy controls\|G10 case map)' tests/audit-browser.mjs` | 4 | 0 | 0 |

The first runs exposed a Windows sandbox path-resolution compatibility issue, unset retention rows in a fixture, a shared browser reporting quota and an incomplete WebM recording fixture. The final runs used native path resolution and isolated fixtures. Edge produced genuine JPEG and WebM uploads and verified exact download bytes and cross-department denial. MP4 was checked with structural fixtures. All services and data used in these runs were disposable or mocked. This change adds no migration or dependency.

**Security and deployment checklist**

1. Keep evidence storage private. In isolated staging, verify that the application serves evidence only to the case owner or authorized staff. Test anonymous access, different-department access, revoked access and corrupt or oversized stored objects.
2. Keep the original application key with protected, access-controlled backups. Restore and decrypt sample fixture data in an isolated environment before relying on a snapshot. The snapshot manifest checks file integrity. Obtain snapshots from a trusted source.
3. Verify scheduled cleanup in staging. Trusted shares expire after 15 minutes, alert targeting fixes after 24 hours and responder coordinate pairs after two minutes. Confirm read-notification retention settings and preserve operational records according to an approved retention policy.
4. Establish an evidence retention and deletion policy, a scanning or quarantine policy for untrusted files, and a review policy for sensitive free text. Container checks and file hashes do not decode every frame, scan for malware or remove embedded metadata. Account deletion retains case and audit history, evidence and the existing encrypted delivery queue under their existing rules. Secure those records and backups separately.

## Deployment security hardening

- **Authentication and authorization.** Session creation rechecks the account lock, credential state and role. A password or contact change invalidates prior sign-in, recovery and pending passkey enrollment challenges. MFA changes invalidate outstanding sign-in and enrollment challenges. Passkey completion consumes only a challenge for the matching operation and, for enrollment, the matching signed-in account. A departmentless agency administrator cannot access a citizen's identity through the staff account API. Existing case, department, assignment and moderation checks remain in place.
- **Abuse and validation.** Recovery sends are limited by IP and normalized destination. Login challenges have an account limit after password verification, and OTP endpoints have separate attempt limits. Expired rate buckets are cleaned by maintenance. Separate rolling quotas allow three regular reports and three SOS reports per account in ten minutes, with idempotent retries. Board receipt lookup, evidence upload and announcements have bounded request rates. Malformed JSON, invalid UTF-8, oversized bodies, cross-origin browser POSTs and invalid role or directory fields are rejected.
- **Browser and privacy.** Public assets, APIs and error responses receive CSP, frame denial and MIME-sniffing protection. APIs are noncacheable and same-origin resources. Device geolocation, camera and microphone permissions remain available to the same origin. The local server accepts only loopback hostnames and discards client-supplied Cloudflare IP headers. Device push tokens stay server-side and generic error logs omit raw paths, inputs and exception payloads.

| Verification | Passed | Failed | Skipped |
|---|---:|---:|---:|
| `npm.cmd test`, complete Node suite after correcting the preference fixture | 82 | 0 | 0 |
| `npm.cmd run test:browser`, first four browser scripts | 4 suites | 0 | 0 |
| Audit browser suite in that first browser command | 8 | 1 | 0 |
| `node --experimental-sqlite --test tests/audit-browser.mjs`, after correcting clock and refresh setup | 9 | 0 | 0 |

The initial Node run passed 81 tests and failed one because the new CSRF fixture assumed the language preference was explicitly set. The fixture now checks that rejected requests leave the original preferences intact. The focused CSP/G10 browser run passed CSP and found that G10 could check the stale map before the refresh handler was ready. In the full audit suite, the notification test's fixed clock carried across the shared browser context and made newer responder fixes appear to be in the future. The notification test now restores the clock, and the route test waits for the existing refresh handler. Its route assertions are unchanged. The browser security check confirms CSP blocks an inline script and the local server rejects unexpected HTTP hosts. Tests used disposable data and development or mocked delivery.

**Production setup**

1. Use an HTTPS host dedicated to HELPER. Set `APP_ORIGIN` to its exact origin, with no trailing slash. Bind `DB`, apply the existing schema and numbered migrations to the correct database, bind private `EVIDENCE` storage if evidence is enabled, and schedule maintenance for delivery and expiry. Serve assets only from `public/` and route API requests to the Worker. Keep the development adapter and mailbox on loopback.
2. Set a strong, stable `APP_SECRET` in the hosting secret store. Preserve the original value for an existing database. The secret is used for both session signing and encryption, so rotation requires a controlled data migration. Limit access to the application database, object storage, backups, provider credentials and audit logs.
3. For hosted signup, configure matching `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET` for the deployed hostname. Use approved and verified email/SMS bindings for the channels the deployment supports. Keep `REVIEW_KEY` unset if signed-in central reviewers can cover the board. Set up normal authority accounts and permissions before opening public intake.
4. Verify in isolated HTTPS staging that edge IP headers are trustworthy and that caches honor the API policy. Check CSP, sign-in and recovery including real passkeys, challenge delivery, scoped case and evidence access, and provider behavior with authorized test destinations. Configure edge abuse monitoring and review false positives before raising or lowering production limits.

**Limits.** Hosted configuration, distributed abuse resistance, live provider delivery, full attachment decoding and malware scanning remain unverified. Public board text and incident landmarks are still publication-sensitive. Nearby case pins are rounded, and external map tiles still use the existing third-party map endpoint. Shared board-key decisions remain unattributed when that optional credential is enabled. This work introduces no schema migration. [Security tests](tests/security.test.mjs) · [Headers and origin checks](platform/security.mjs)

## Moderation Accountability

**B11 — Authority activity audit logs.** HELPER already recorded staff case decisions, personnel changes and configuration actions in its central audit log. The community-board desk used a shared reviewer password and wrote its decisions only to the current report state. Migration `0005_moderation_accountability.sql` adds append-only guards to the existing log. Signed-in central reviewers with verification permission can use the board desk. Successful decisions record the session actor, report, prior state, outcome and time in the same transaction as the state change. Stale decisions on an existing board report are recorded as rejected. Legacy key decisions remain supported and carry the credential type with a null actor. The audit also records staff case update types and selected rejected personnel and feedback actions. New audit entries for personnel and feedback decisions use structured outcomes. Detailed notes remain in the existing moderation records where supported. Historical audit records remain intact, including any text recorded before this change.

**C11 — Suspicious-user/scammer reporting.** Existing case-linked scam feedback remains available. The new workflow accepts private account allegations from Settings → Report an account or from an identified participant's message. Standalone submission requires the exact HELPER account reference. There is no account search in the complaint workflow. Complaint text is available to authorized reviewers, who can dismiss the complaint or record a concern with a private explanation. Departmental moderators can review eligible complaints against citizen and responder accounts within their department. A department change sends the historical complaint to central review. Central reviewers also handle complaints without an eligible local scope. The reporter and subject are excluded from reviewing their own complaint. Reporters see their status and timestamps. The subject receives no complaint notice, and the queue omits reporter identity fields. Report text can still identify someone if the submitter includes personal information. Repeated open allegations from the same reporter about the same account are blocked. A rolling limit allows five submissions per hour per reporter, and attempt throttling limits repeated requests. A complaint or outcome leaves the reported account's status unchanged.

| Run | Passed | Failed | Skipped |
|---|---:|---:|---:|
| `node --experimental-sqlite --test tests/moderation.test.mjs` (initial run) | 3 | 2 | 0 |
| `npm.cmd test` (after fixture corrections, includes all five new tests) | 73 | 0 | 0 |
| `npm.cmd run test:browser` (first four script suites) | 4 suites | 0 | 0 |
| Audit browser suite inside that first browser command | 6 tests | 2 tests | 0 |
| `node --experimental-sqlite --test tests/audit-browser.mjs` (after selector correction) | 7 tests | 1 test | 0 |
| `node --experimental-sqlite --test --test-name-pattern='^(B11\|C11\|G10 case map)' tests/audit-browser.mjs` | 3 tests | 0 | 0 |

The first Node run found two fixture errors, an omitted case landmark and a mistaken backup filename pattern. The initial browser run found an overly strict Bangla selector. After correcting the fixtures, Node verified actor integrity, audit immutability, transaction rollback, authorization, complaint validation, duplicate and review races, scoped access, absence of notifications and fresh and populated database compatibility. Browser checks verified signed-in board attribution and the central audit panel, Bangla submission, scoped English moderation, the reporter's outcome and the subject's empty inbox for account reports. The existing G10 SVG route assertion timed out in both full audit-suite runs. A disposable archive of baseline `6a02920` reproduced that timeout with 5 passed, 1 failed and 0 skipped. Its filtered G10 run passed with 1 passed, 0 failed and 0 skipped. G10 also passed in the current filtered run. The existing G10 assertions were preserved.

Migration 0005 creates the complaint table, indexes, rate-limit trigger and audit guards. The populated upgrade test verified one pre-migration backup, unchanged historical audit rows, clean foreign-key and integrity checks, and an idempotent second startup. Tests used disposable data. B11 remains **Partial** because legacy shared-key decisions lack an individual actor. C11 is **Implemented and Verified** for the local authenticated workflow. Hosted deployment and database-operator access controls were outside this run. [Node tests](tests/moderation.test.mjs) · [Browser tests](tests/audit-browser.mjs) · [Migration](migrations/0005_moderation_accountability.sql) · [Audit](audit/RESQ_HELPER_GAP_AUDIT.md)

## Executed locally
The Worker API integration suite runs directly against the Worker fetch handler, using real SQLite transactions, Web Crypto, production route handlers and disposable records. Email, SMS, CAPTCHA and object storage use explicit test adapters.


## F6 SMS provider readiness · 4 December 2026

The local development adapter still uses its private fixture mailbox. All Twilio requests in the focused tests were intercepted. The application continues to store queued recipients and message bodies encrypted. The live adapter sends fixed account-code or notification templates and never logs provider credentials, SMS bodies, destination numbers or provider errors. The local fixture mailbox intentionally contains readable test messages and requires private access.

| Queue behavior | Meaning |
|---|---|
| `unconfigured` | The account SID, Auth Token or sender is missing or malformed. The queue checks again while the message is valid. |
| `sms_sending` | A Worker holds the production SMS claim. A simultaneous drain cannot submit the same row. |
| `accepted` | Twilio acknowledged the create request. Carrier and handset delivery require separate evidence. |
| `retry` | Twilio explicitly returned HTTP 429. The worker applies exponential backoff, honors `Retry-After`, and stops at expiry or five attempts. |
| `unconfirmed` | The send outcome is ambiguous after a network error, timeout, HTTP 408, HTTP 5xx or an abandoned production claim. The worker never automatically resubmits such a row. Operators should reconcile it before authorizing a fresh send. |
| `failed` | A definite rejection, invalid recipient, expired job, old saved-contact alert or exhausted retry budget prevented further attempts. |

Twilio documents 429 as a request rejected before processing. Local compare-and-set claims prevent concurrent queue consumers from submitting the same row, with ambiguous outcomes ending in `unconfirmed`. The adapter does not rely on provider-side idempotency for message creation. Requests have a ten-second timeout and reject redirects. The outgoing `ValidityPeriod` uses the remaining queue lifetime, capped at 36,000 seconds. Carrier handling can continue beyond Twilio's queue window. [Twilio 429 guidance](https://www.twilio.com/docs/api/errors/20429) · [Messages resource](https://www.twilio.com/docs/messaging/api/message-resource)

Reporting and SOS now require the reporter’s **contact notification preference** and an explicitly **trusted contact** to queue a check-in. Each number is used once per submitted case. Saved-only contacts and another account’s contacts are excluded. The check-in expires after 15 minutes and omits the sender’s name, incident type, narrative, address and location. Older queued contact alerts containing case details are discarded when drained. Opted-in staff and community SMS alerts prompt recipients to open HELPER, where case access controls apply. Email, web and in-app alerts continue to use their existing paths. Trust is assigned by the reporter. HELPER has no recipient-side confirmation of consent, and eligibility is checked when a check-in is queued.

### Future Twilio staging setup

1. Use an authorized Twilio account and isolated staging Worker and D1 database with the queue scheduler enabled. Set the Account SID `TWILIO_SID` and Auth Token `TWILIO_TOKEN` using protected bindings. Set `TWILIO_FROM` to the approved sender. Keep the staging destination list restricted to consented test handsets. The capabilities endpoint validates configuration syntax only.
2. Verify the intended sender and use case with Twilio for Bangladesh. Confirm registration and actual delivery separately with **Grameenphone, Robi/Axiata, Teletalk and every other intended network**. Confirm the displayed sender and test a withdrawal method appropriate for a one-way sender. The checkout supplies no evidence of sender approval or carrier availability. [Bangladesh SMS guidelines](https://www.twilio.com/en-us/guidelines/bd/sms)
3. Budget per segment, including repeated sends and fan-out. Bangla usually uses Unicode encoding. Typical UCS-2 limits are 70 code units for a single segment and 67 per segment for concatenated SMS. Measure the final templates and check the plan’s current Bangladesh rates and charges for delivery failures or resends. [SMS segmentation](https://www.twilio.com/docs/glossary/what-sms-character-limit) · [Bangladesh SMS pricing](https://www.twilio.com/en-us/sms/pricing/bd)
4. Start with one account code. Check expiry, single use, visible sender, message content and handset receipt. Confirm the recipient’s consent before staging contact alerts. Compare Twilio acceptance to handset observations and reconcile ambiguous outcomes through the provider before retrying manually. For automated receipt tracking, a future authenticated Twilio callback and provider ID correlation are prerequisites.

Commands are `node --experimental-sqlite --test tests/sms-delivery.test.mjs`, `npm.cmd test` and `npm.cmd run test:browser`. All six focused F6 tests passed. The full Node run passed 60 tests and all five browser suites passed, with zero failures or skips. Browser assertions checked the contact-notification wording in Settings and on the SOS form. The initial Node run exposed a fixture that read the HTTP response twice. Reading it once allowed the end-to-end consent assertions to run and pass. F6 remains deferred for real carrier delivery. No schema change or deployment was required. [Focused tests](tests/sms-delivery.test.mjs)

## F7 email provider readiness · 4 December 2026

The Resend adapter was exercised with mocked HTTP responses and disposable databases. The Windows development runner still writes messages to its local development mailbox, which the existing browser signup and sign-in tests use. Password reset currently uses a short-lived code. Email address verification also sends a verification link with the challenge and code in the URL fragment. Message bodies and recipients are encrypted in the queue. The adapter logs neither provider request nor response body. The development mailbox intentionally stores readable test messages, including these codes, and requires private local access.

| State | Meaning |
|---|---|
| `development` | The local adapter recorded a fixture message. |
| `unconfigured` | Email bindings are missing or malformed. The queue can reconsider the row while it remains valid. |
| `retry` | A network or timeout error, HTTP 408, HTTP 429, a 5xx response or a concurrent idempotency request can be retried. The queue uses bounded exponential backoff and honors `Retry-After`. Retries stop at expiry or after eight attempts. |
| `accepted` | Resend returned a successful HTTP response. A documented UUID returned in the response is stored with acceptance in the same transaction. Older rows and acknowledgements without a usable ID have no correlation record. |
| `delivered` | Future verified event indicating that the recipient mail server accepted the message. Inbox placement and user reads remain separate. |
| `bounced` | Future verified provider event indicating rejection by the recipient mail server. |
| `failed` | The local queue stopped attempting after a permanent rejection, expiry or exhausted retries. A transport failure can leave the actual provider outcome unknown. A future provider failure event would require independent authentication. |

Migration `0004_email_acceptance.sql` adds a table for provider IDs and acceptance timestamps. Existing migrations and queue rows are preserved. Metadata follows queue retention through the foreign key. The new adapter uses the queue row ID as the Resend idempotency key, blocks redirects and bounds the HTTP request with a ten-second timeout. Because Resend deduplicates matching requests for 24 hours, keep the sender and provider account stable while queued mail is in flight. [Resend idempotency](https://resend.com/docs/dashboard/emails/idempotency-keys)

### Future Resend staging setup

1. Provision a staging Worker, isolated D1 database, normal application bindings and a scheduled maintenance trigger. Apply repository migrations and keep the development adapter confined to local runs.
2. Verify an owned sending domain or subdomain in Resend. Publish the SPF and DKIM DNS records supplied by Resend and wait for verification. Choose a sender address under that verified domain. [Domain verification](https://resend.com/docs/dashboard/domains/introduction)
3. Set `RESEND_API_KEY` as a protected Worker secret with sending-only access where available. Set `EMAIL_FROM` as the matching sender binding, for example `HELPER <notify@mail.example.test>`, with the example domain replaced by the verified one. Keep keys and application secrets out of Git and logs. The capabilities response reports syntactic configuration only.
4. With approved testing, restrict recipients to controlled staging mailboxes. Confirm verification and reset workflows, expiry, single-use codes, real mailbox receipt and provider failures. Keep tracking and request or body logging disabled for account codes and links.
5. For confirmed delivery status, add an authenticated webhook that verifies the raw request body and signature using a separately protected Resend webhook signing secret. Validate replay timing, deduplicate events, correlate the provider ID, handle out-of-order events and retain only necessary metadata. The current Worker has no authenticated Resend webhook route. `delivered` and `bounced` are therefore definitions for future events. [Webhook verification](https://resend.com/docs/webhooks/verify-webhooks-requests) · [Resend delivery event](https://resend.com/docs/webhooks/event-types/email-delivered)

The six F7 tests cover invalid configuration, local mailbox precedence and encrypted challenge content, provider acknowledgement, transient and permanent failures, redaction, retry and expiry limits, retention, and migration over a populated queue. Full commands are `npm.cmd test` and `npm.cmd run test:browser`. The Node suite passed 54 tests with zero failures or skips, including all six focused F7 tests. All five browser suites passed with zero failures or skips. F7 remains deferred for real mailbox delivery. No live provider, credential, domain or external recipient was used. [Focused tests](tests/email-delivery.test.mjs)

## G10 geographic route visualization · 4 December 2026

Starting checkpoint `18b8df4`. The case detail map now renders a dashed straight-line estimate from each distinct valid, recent shared responder position to the current incident pin. Point markers represent the recorded endpoints. Route geometry is computed in the browser from the existing case response. G11 area centroids are aggregate statistics and serve a separate map.

| Run | Passed | Failed | Skipped |
|---|---:|---:|---:|
| Node platform, operations, guidance and responder regressions | 46 | 0 | 0 |
| New route geometry tests | 2 | 0 | 0 |
| All browser suites | 5 suites | 0 | 0 |
| Optional CSV import | 1 invocation at two widths | 0 | 0 |

The browser audit suite ran four checks. G10 checked two responder estimates, exact endpoints, separate markers, 390px and 1440px layouts, an incident with no assignments, duplicate and coincident locations, invalid and missing positions, stale fixes, closure, department denial, and restricted nearby and owner views. A failed case response hid the route and a successful refresh restored it. With tiles blocked, the map displayed the pins, lines and a tile status message. The suite recorded no uncaught browser errors. Node also covered withheld and malformed inputs, and the existing responder regression exercised post-transfer location access.

Commands were `npm.cmd test` and `npm.cmd run test:browser`. The optional CSV invocation ran `node --experimental-sqlite tests/browser.mjs` with `HELPER_TEST_IMPORT_ONLY=1` and `HELPER_TEST_PORT=18994`. All tests used disposable data. The route calculation requires no schema migration or routing service. Road directions, travel-time estimates and movement history are outside G10's verified scope. [Route tests](tests/case-routes.test.mjs) · [Browser verification](tests/audit-browser.mjs)
| Workflow | Result and scope |
|---|---|
| Existing database upgrade | SQLite snapshot produced, legacy row preserved, repeated migrations successful and foreign-key checks clean. |
| Registration and account activation | CAPTCHA rejection, duplicate phone/email, both contact codes, consumed/expired codes, pending identity, staff approval and active login exercised. |
| Authentication | Five bad passwords lock the account for 15 minutes. Remember Me, signed sessions, email OTP, authenticator enrollment, password reset and revocation exercised. Physical Face ID/fingerprint hardware untested. |
| Incident admission | Four simultaneous submissions attempt one account's rolling ten-minute window. Three records commit and the fourth receives 429. Submission succeeds after the window rolls. |
| Private and moderated reports | Owner and agency access, legacy queue isolation, anonymous nearby projection, critical SOS in silent mode, false-input rejection, case history, staff verification, dispatch and resolution exercised. |
| Evidence and messages | Image/video container fixtures, disallowed type, authorized download, unauthorized denial and two-party case conversation exercised. Real R2, malware scanning and full media decoding unverified. |
| Location | Manual landmark fallback, GPS coordinate bounds, moving assigned-responder position and accuracy fields, geographic area isolation, trusted-contact sharing and revocation exercised. Real GPS error and battery usage unmeasured. |
| Administration | Personnel import, duplicate rows, role restriction, suspended session, area announcement, trusted-contact and account-erasure flows exercised. |
| AI assistance | Deterministic keyword and trained category selection, repeated-description flags and human decision path exercised. No industry accuracy benchmark claimed. |
| Legacy board and directory | Public report, receipt, approval, private tip, review access and published directory contact tested. Private case receipt yields only case ID, status and last change. |
| Local fan-out | 1,000 in-app notification records created in one geographic announcement inside the five-second test limit. This measures SQLite inbox creation, not external carrier delivery. |
| Browser flows | Microsoft Edge at 390×900 and 1440×900. Tested public board/dialog, directory lookup, signup, both contact verifications, account approval, password and email-OTP login, dashboard, report to receipt, private messaging, notifications, settings and two staff screens. Viewport overflow and JavaScript page errors are test failures. |
| Production bundle | Wrangler deploy --dry-run compiled the Worker and enumerated static assets and Durable Object binding. D1 and R2 must be bound in the destination account. |

## Reproduce
Run npm test and npm run test:browser. Browser fixtures use loopback and temporary data. Set HELPER_BROWSER to a Chromium-family executable when the default Windows Edge path differs. Set HELPER_SCREENSHOTS to a private output folder to capture views. No test contacts emergency services.

## Outstanding verification
A deployed Cloudflare Worker with production bindings, DO stream disconnect/reconnect and movement under load, real provider delivery callbacks, GPS hardware, passkey hardware, Bangla screen-reader review, native push enrollment, load across multiple regions, SLO monitoring and a disaster-recovery rehearsal remain outstanding. Local timings are not an estimate of remote response time. The requirements checklist identifies the remaining product differences.

## Power outage recovery — 30 November 2026
Resumed the existing Cloudflare project. Git metadata is absent in this extracted folder. The previously saved admin mobile sizing rules were intact. Two frontend modules, public/workspace.mjs and public/language.mjs, contained only zero bytes. Recovered the workspace entry point using the saved application modules and previously established routing, session, notification and location behavior. The language module now exposes supported locale identifiers. Full Bangla translation remains incomplete as documented in the SRS checklist.

Essential verification completed after recovery.
- Existing Worker integration suite passed all 9 tests, including registration, authentication, private access, messaging, dispatch, migration and legacy board workflows.
- Existing local preview SQLite database passed PRAGMA integrity_check and foreign_key_check with zero violations. No remote D1 binding was available to inspect.
- Focused browser CSV import submitted personnel and verified pending-account persistence at 390px and 1440px. Both layouts stayed within the viewport.
- The original browser suite passed after entry-point recovery, including signup, OTP login, report submission, receipt display, private messaging and staff pages. Screenshots were disabled.
- Wrangler deploy --dry-run succeeded. A temporary drive mapping avoided Windows ancestor-directory permission issues and was removed after the build.
- The first focused browser attempt failed because of the zero-filled modules. Those startup failures were corrected. No outstanding failures occurred in the final executed checks.

Deployment still requires DB and private EVIDENCE bindings, APP_SECRET, CAPTCHA, email/SMS credentials and authorized production administrator provisioning. Government matching and actual emergency-service dispatch require external authorization and integration. Production security, physical-device behavior and remote database integrity require deployment-specific validation. The checks above establish local workflow correctness.

Files modified during recovery were public/workspace.mjs, public/language.mjs and tests/browser.mjs, together with these recovery notes. No packages were installed.

## Update, 30 November 2026: operations and moderation
Environment: Linux, Node.js 22, disposable data. Not run on Windows or Microsoft Edge.

The project ZIP had no node_modules and package installation was unavailable. A temporary stand-in replaced @simplewebauthn/server so the suite could load, and an installed Playwright and Chromium replaced playwright-core and Edge. Neither stand-in is part of the project.

| Run | Result |
|---|---|
| Before changes, platform suite | 8 of 9 passed. The passkey assertion could not run (stand-in). |
| After changes, platform and operations suites | 18 of 19 passed. Same single passkey assertion not run. |
| Browser suite and new-screen suite | Passed three consecutive runs at 390px and 1440px. Map tiles were blocked in the new-screen suite. |
| Focused CSV import browser check | Passed. |
| Upgrade rehearsal | Database created by the previous code: one report, tip and account preserved, snapshot written, integrity and foreign keys clean. |

A first browser run found a Leaflet error when leaving a map during animation. Map fitting animation was disabled and later runs passed.

Run npm.cmd test on Windows to include the passkey assertion.

## Final verification of reconsideration and Dhaka date filters · 2 December 2026

Windows, Node 22.13.1, Edge and Playwright Core. The Worker tests used in-memory SQLite or temporary directories. Each browser server used its own temporary data directory. The live account database, mailbox, evidence and keys were outside the verification run.

| Run | Passed | Failed | Skipped |
|---|---:|---:|---:|
| Platform Node tests | 9 | 0 | 0 |
| Operations Node tests, including both new regressions | 13 | 0 | 0 |
| Guidance Node tests | 3 | 0 | 0 |
| **All Node tests** | **25** | **0** | **0** |
| Workspace, operations and guidance browser suites | **3 suites** | **0** | **0** |
| Optional workspace CSV-import invocation at 390 and 1440 px | **1 invocation** | **0** | **0** |
| Independent reviewer, public withholding, personnel rejection and calendar/storage workflows | **4 workflows** | **0** | **0** |

The complete Node command was `node --experimental-sqlite --test tests/platform.test.mjs tests/operations.test.mjs tests/guidance.test.mjs`. Each browser script ran separately with `node --experimental-sqlite`: `tests/browser.mjs`, `tests/browser-operations.mjs` and `tests/guidance-browser.mjs`. The CSV invocation reran `tests/browser.mjs` with `HELPER_TEST_IMPORT_ONLY=1` in a separate process. All final invocations exited successfully. The status transaction regression deliberately produces one 503 to verify rollback.

### Reviewer reconsideration

Before the fix, the regression expected Pending after a valid decision and read False / Needs Review. The reviewer form posts to the case verification handler. The human-review queue closes when a later review history event exists. The old SQL set the verified flag but preserved the held stage. The corrected batch returns a held case to Pending, records the decision and leaves a case already In Progress at that stage. Staff can see the verification outcome separately from response progress. Active review flags clear while the original analysis remains stored.

The Node regression exercised both false and needs-review decisions, applicant/department restrictions, receipt state, decision order, attributed timestamps, active flags and reapproval of a simulated old inconsistent row. The operations browser suite completed the reviewer form and checked the case stage, verification label, status control and review queue. A second disposable browser/API fixture confirmed guest and citizen denials, both decision records and their reviewer identity. Separate fixtures confirmed that a withheld public submission stayed off the board while its receipt returned withdrawn, and that rejecting a pending authority application persisted both the rejection and the decision record.

### Bangladesh calendar boundaries

Before the fix, selecting 1 December also returned the 2 December midnight and 01:00 fixtures. The filter had parsed a date-only string as UTC midnight while the list formatted timestamps in Asia/Dhaka. The corrected range queries integer creation time using an inclusive lower bound and an exclusive upper bound. For 2 December 2026 the UTC interval is 1 December 18:00 inclusive through 2 December 18:00 exclusive. The previous numeric `until` API remains inclusive for existing callers.

| Fixture time in Asia/Dhaka | UTC instant | Returned only on |
|---|---|---|
| 1 Dec 23:59 | 1 Dec 17:59 | 1 December |
| 2 Dec 00:00 | 1 Dec 18:00 | 2 December |
| 2 Dec 01:00 | 1 Dec 19:00 | 2 December |
| 2 Dec 23:59 | 2 Dec 17:59 | 2 December |
| 3 Dec 00:00 | 2 Dec 18:00 | 3 December |

An independent owner-view check with a London browser timezone returned one, three and one records across the three dates. Five distinct IDs appeared exactly once. One case also had a later update date. Creation time still determined its calendar day. SQLite values for creation, change, occurrence and update timestamps matched before and after filtering. Case creation remained an integer epoch millisecond value. The permanent browser regression used a Los Angeles timezone, checked both My reports and Nearby map, and included 2 December at 23:59:59.999. The Node regression also checked a year rollover and exact inclusive numeric bounds.

### Change scope and limitations

The complete seven-file change matched the captured pre-fix sources at 185 added and 10 removed lines. The five implementation files are [platform/cases.mjs](platform/cases.mjs), [platform/staff.mjs](platform/staff.mjs), [public/case.mjs](public/case.mjs), [public/citizen.mjs](public/citizen.mjs) and [public/ui.mjs](public/ui.mjs). The two test files are [tests/operations.test.mjs](tests/operations.test.mjs) and [tests/browser-operations.mjs](tests/browser-operations.mjs). Existing tests were retained. The verification documentation consists of this report, [SRS completion](SRS_COMPLETION.md) and the [gap audit](audit/RESQ_HELPER_GAP_AUDIT.md).

There is no migration, retrospective repair or change to the authorization rules. Applying a valid decision corrects the state of an already inconsistent case. The run did not inspect the live database for such cases. The verified scope is the local prototype.

## Integrated responder operations verification · 3 December 2026

The final local run used Windows, Node 22.13.1, SQLite and Microsoft Edge through Playwright. Worker fixtures used memory or temporary database files. Each browser server used a separate disposable data directory. The real HELPER account database, keys, mailbox and evidence were outside this run.

| Final run | Passed | Failed | Skipped |
|---|---:|---:|---:|
| Existing Node platform, operations and guidance tests | 25 (9 + 13 + 3) | 0 | 0 |
| New responder operations Node tests | 14 | 0 | 0 |
| **All Node tests** | **39** | **0** | **0** |
| Existing workspace, operations and bilingual guidance browser suites | 3 suites | 0 | 0 |
| Integrated responder browser workflow | 1 suite | 0 | 0 |
| **All browser suites** | **4 suites** | **0** | **0** |
| Additional CSV-import invocation, both widths | 1 invocation | 0 | 0 |

The final commands were `npm.cmd test` and `npm.cmd run test:browser`. The optional CSV check ran `node --experimental-sqlite tests/browser.mjs` in its own process with `HELPER_TEST_IMPORT_ONLY=1` and `HELPER_TEST_PORT=18994`. All exited zero. The three existing suites retained their original assertions, including bilingual guidance, SOS/manual map selection, reconsideration, Dhaka date boundaries and private messaging. [Node regressions](tests/responder-operations.test.mjs) · [Integrated browser suite](tests/responder-browser.mjs) · [Package commands](package.json)

| Check | Observed result |
|---|---|
| Fresh and populated migrations | Fresh 0001–0003 startup produced empty operational tables, an OK integrity result and zero foreign-key violations. A previous-schema fixture included accounts, team, private case, assignment, existing shared position and classifier analysis. All six original tables compared equal before and after upgrade and after reopening. One backup and one legacy assignment existed across two starts. No acceptance, rejection, first update, completion or historical score was generated. |
| Concurrent actions | Concurrent accept/reject on one offer produced one success and one conflict. Competing accepts for two incidents could claim the responder once. Two handover initiations produced one request. Concurrent accept, reject and sender cancellation produced one decision and one responsible responder. Retrying acceptance created one successor. An injected notice failure rolled back the entire transfer. The existing status transaction rollback test also passed. |
| Responsibility and private access | Before handover acceptance, the original responder could message and see evidence. The recipient could see the request. After acceptance the outgoing responder lost private detail, messages, evidence, status/update writes, position writes and desk membership. Other assigned responders kept access. A qualified nearby viewer received only the community projection. A previously authorized message held until after transfer could write neither message nor notice. |
| Authorization and validation | Guest, citizen, wrong recipient, other department, and roles with disabled dispatch, analytics or assigned-case permission were tested. Duty changes were attributed to the signed-in responder. Invalid decisions, malformed team values, missing rejection reasons and wrong HTTP methods received validation or permission errors. Aggregate results and filter choices were department-scoped and omitted case IDs and completion notes. |
| Completion and metrics | Known inputs verified pending, accepted, rejected, completed, handover and cancellation counts, date bounds, responder/team filters, both timing means, sample counts and missing intervals. Closure released assignments without recording a completion. Explicit completion required an accepted assignment, outcome, notes and actor. |
| Confidence and human review | Keyword fallback and unmatched vocabulary returned null. A balanced trained fixture returned 0.5 and a distinguishing term returned 11/12. Intake preserved the original score after the training data changed. A low score created a scoped human-review entry while the case remained Pending. A reviewer subsequently verified it. The nearby response omitted classification metadata. |
| Browser controls and error states | At 390 and 1440 pixels Edge exercised duty changes, dispatch, acceptance, transfer, completion and filters. It checked no horizontal overflow or uncaught page errors, visible progress during a pending save, recovery from a failed duty fetch, trained-model score text, and absence of a percentage on fallback. At 390 pixels it also checked an actionable stale-offer error, rejection followed by a fresh offer, and report-load retry. The optional CSV operation passed at both widths. |

**Issues found during verification.** The first additional API and late-completion regression run passed 11 of 13 tests. An object-valued team ID reached SQLite and produced 503. A late completion cleared the shared position of a newer assignment after a case reopened. Team input validation now returns 400, and clearing a position requires that no active assignment exists for that case and person. Both tests passed on rerun. The first team-edit fixture placed its setup outside the test and failed at module load. After moving setup into the fixture, the compatibility regression reproduced a 409 when a dispatcher edited an active responder’s team. The restored team-edit action preserved the same assignment ID, earlier acceptance and shared position. A stale assignment ID returned 409. The browser exercised the edit while the responder remained responsible. The first integrated browser run timed out on an exact label locator for a select. Targeting the named control fixed the test selector. The final browser run exercised the entire filter and verified the resulting counts. The 503 responses intentionally injected by rollback and browser recovery fixtures are expected assertions.

**Changed files (19).** Persistence and server changes are `migrations/0003_responder_operations.sql`, `platform/api.mjs`, `platform/cases.mjs`, `platform/intelligence.mjs`, `platform/live.mjs`, `platform/responder-operations.mjs` and `platform/staff.mjs`. The browser changes are `public/case.mjs`, `public/citizen.mjs`, `public/performance.mjs`, `public/responder-operations.mjs`, `public/staff.mjs` and `public/workspace.mjs`. The test changes are `package.json`, `tests/responder-operations.test.mjs` and `tests/responder-browser.mjs`. The documentation changes are this report, [SRS completion](SRS_COMPLETION.md) and the [feature audit](audit/RESQ_HELPER_GAP_AUDIT.md).

**Limits of this evidence.** The races and migrations ran against the project’s local SQLite adapter. Hosted D1, real dispatch, physical arrival, continuous presence and field performance were outside the test environment. The score is an uncalibrated model-relative value. The stored version identifies the classifier implementation. A representative labelled dataset would be needed to establish calibration.

## D9, G11 and J3 verification · 4 December 2026

The starting checkpoint was `570db1e`. D9 previously had a link assertion, G11 had adjacent analytics tests, and J3 had Settings navigation coverage. This run exercised the following user workflows through the existing application.

| Requirement | Evidence and corrections |
|---|---|
| D9 · Direct 999 calling | A disposable Edge profile first passed an empty-number probe to a recording protocol handler. Six actual link activations then delivered exactly `tel:999` from the public board, directory entry, Bangla guidance, directory fallback during an API outage, signed-out workspace and signed-in services page. Keyboard activation was included. The handler recorded navigation only. The directory API test covered its public seeded number, unauthorized edits and invalid input. No D9 product code change was needed. |
| G11 · Geographic incident analysis | At the checkpoint, differently capitalized area names fell below the historical threshold when counted separately. Independent latitude and longitude averages also plotted a centroid of (24.11, 90.15) for records with incomplete pins. Both queries now group consistently and average only complete in-range pairs. The historical fixture produced six Badda cases at (23.84, 90.59). The 28-day fixture produced five at (23.76, 90.38). Landmark-only cases counted toward area totals. Tests checked the five-case threshold, exact date boundaries, unverified cases, public-board exclusion, department isolation, central aggregation, read-only methods and revoked analytics permission. Edge checked actual Leaflet positions and popup counts in two staff sessions. |
| J3 · Profile pictures | Settings uploaded, decoded, replaced and reloaded real PNG and JPEG files. A separate account saw its own image. The API retained the saved picture after invalid uploads and enforced the 128 KiB limit, including its exact boundary. Session and origin checks passed. An interrupted PNG had been accepted before its final chunk arrived. The upload now checks PNG chunk boundaries before replacing the row. The local D1 emulator returned BLOBs as number arrays, which the response constructor serialized to text. Explicit conversion to bytes restored exact image content. File-backed SQLite retained the picture and profile pointer after reopening. |

**Regression results**

| Suite or invocation | Passed | Failed | Skipped |
|---|---:|---:|---:|
| Node platform | 9 | 0 | 0 |
| Node operations, including seven new tests | 20 | 0 | 0 |
| Node guidance | 3 | 0 | 0 |
| Node responder operations | 14 | 0 | 0 |
| Browser workspace | 1 suite | 0 | 0 |
| Browser operations | 1 suite | 0 | 0 |
| Browser bilingual guidance | 1 suite | 0 | 0 |
| Browser responder operations | 1 suite | 0 | 0 |
| Browser audit | 1 suite, 3 checks | 0 | 0 |
| Additional browser CSV import | 1 invocation, 2 widths | 0 | 0 |
| Database compatibility rerun, also included in the Node total | 7 tests | 0 | 0 |

The focused API run against the checkpoint had three passes and four failures, covering the two geographic defects, interrupted upload and D1 byte serialization. The first browser run confirmed D9, reproduced the missing historical area and exposed an ambiguous test selector for the picture submit button. Selecting the named **Update picture** button corrected the fixture. The final full runs passed 46 Node tests and five browser suites. The database rerun covered fresh migration 0003, populated and legacy upgrades, repeated startup, backup/restore, picture persistence and D1 binary compatibility. All used disposable data. The schema and migration files required no changes.

**Commands executed in PowerShell**

```powershell
node --experimental-sqlite --test --test-name-pattern='^(D9|G11|J3)' tests/operations.test.mjs
node --experimental-sqlite --test tests/audit-browser.mjs
npm.cmd test
npm.cmd run test:browser
node --experimental-sqlite --test --test-name-pattern='^(upgrade backs|migration:|backup and restore:|populated pre-milestone|fresh schema|J3 avatar bytes|J3 local D1)' tests/platform.test.mjs tests/operations.test.mjs tests/responder-operations.test.mjs
# Separate process for the optional CSV invocation
$env:HELPER_TEST_IMPORT_ONLY='1'
$env:HELPER_TEST_PORT='18994'
node --experimental-sqlite tests/browser.mjs
```

The D9 evidence ends at protocol handling. G11 validates the aggregation and display on known inputs. J3 validates the tested image containers and browser decoding. Physical emergency calling, predictive accuracy and hosted D1 deployment were outside this run. [API and database tests](tests/operations.test.mjs) · [Browser tests](tests/audit-browser.mjs) · [Geographic fixtures](tests/geography-fixture.mjs)

## Notification audience and frequency

Ordinary case alerts use category and severity subscriptions together with existing mode and channel preferences. Department and case permissions determine the audience first. Staff with case access retain a duty inbox record. An eligible unassigned responder can receive a generic department notice without case details or a case link. Owners and case participants retain transactional receipts and workflow records. Review-approved community alerts retain their existing critical or SOS and saved-area gates. Staff announcements use saved area or the existing location bounds. Routine announcements respect mute and severity selections. Critical case alerts, SOS, curfews, evacuation orders, emergency warnings and account security bypass ordinary filters for authorized recipients. External channels still require their existing opt-ins for incident and announcement alerts. Historical case previews and account exports redact case details when access is no longer available.

Foreground clients read new notices in ascending pages. Essential items take precedence and ordinary items are grouped when the administrator’s foreground cooldown allows them. The default is 20 seconds and the allowed range is 0–300 seconds. Polling still uses its own setting. System notifications display generic text. Preference edits affect new audience decisions and foreground batching. Previously queued external messages follow the existing outbox lifecycle. No migration or real provider was required.

| Verification | Passed | Failed | Skipped |
|---|---:|---:|---:|
| Operations Node suite, including four new notification tests | 24 | 0 | 0 |
| Platform and responder Node suites | 23 | 0 | 0 |
| Focused notification browser test | 1 | 0 | 0 |
| Operations browser suite | 1 suite | 0 | 0 |

The fixtures checked case permissions, cross-department denial for private cases, community access after verification, later withdrawal from inbox and export, saved areas, location bounds, preference persistence, channel opt-ins and essential alerts under mute. The stream test read 105 notices across pages without gaps. The focused browser checked Bangla labels, a preference update, an earlier emergency warning in a mixed batch and ordinary alerts released after the cooldown. First runs exposed a missing request-context argument in case verification and fixture mistakes involving response status, default theme, public SOS eligibility and assertion placement. The corrected runs are recorded above.

F10, F13 and H14 are verified for the local workflow. J10 remains partial pending physical sound, vibration and background notification evidence. [Node tests](tests/operations.test.mjs) · [Browser test](tests/audit-browser.mjs) · [Audit](audit/RESQ_HELPER_GAP_AUDIT.md)

## Location and identity privacy

Device location defaults to off until enabled. Explicit-use permission covers requested device fixes, trusted-contact shares and a single responder fix. Foreground permission additionally enables the existing watchers. Turning location off atomically clears trusted shares, responder fixes and targeting positions. Trusted shares require an open case, active owner consent, a verified recipient phone and a current trusted-contact relationship. Holding or closing a case revokes the share. Submitted pins stay attached to existing cases. Legacy coordinate requests without an explicit source or accuracy retain manual-pin compatibility. Application labels do not attest hardware provenance.

Responder fixes require an active assignment and consent. Existing owner and staff permissions govern reads. Expired, invalid or revoked fixes omit coordinates, accuracy and fix times. Account exports exclude responder and trusted-contact fixes. Anonymous cases mask account identity in case, desk, message, feedback and audit views. Original ownership and recorded audit actors remain stored. Authorized case staff can see contact details for a nonanonymous report. Community views omit account identity in both modes. Free text, attachments and location context can still identify people. Existing map tiles disclose tile areas to the tile host, and the link for a trusted share explicitly opens OpenStreetMap.

The platform, operations and responder Node suites passed 51 tests. The four privacy API tests also passed a focused rerun after the projection refinements. The focused Edge run passed all three privacy, route and notification checks. The workspace and operations browser suites passed. Final runs had zero failures or skips and used disposable data. Earlier fixture failures involved setup placement, an incorrect case category for the staff viewer and an unset location default. Coverage verifies authorization, malformed and expired points, manual pins, revocation, reporter masking, stored audit actors and export exclusions. No migration was required.

J8 is verified for the local application. D13 and J6 remain partial for wider responder visibility and public attribution. [API tests](tests/operations.test.mjs) · [Browser fixtures](tests/audit-browser.mjs)
# Public signup and email OTP update (local verification, 5 December 2026)

CAPTCHA was already absent from the current application and staging Worker; no CAPTCHA bypass was added. The unauthenticated staging homepage and registration page returned HTTP 200. Registration now queues one email OTP and no SMS OTP. A citizen account activates after the email code is verified; an authority account remains pending until an authorized staff reviewer approves it. An unverified phone is not treated as verified and does not receive staff review SMS. The existing Resend adapter supplies email delivery when `RESEND_API_KEY` and a valid `EMAIL_FROM` are configured. No real email was sent for this change.

Disposable tests: `node --experimental-sqlite --test tests/platform.test.mjs tests/hosted.test.mjs` passed 15/15 after a test assertion correction; `node --experimental-sqlite tests/browser.mjs` passed desktop and mobile workflows; `npm test` passed 94/94; after the unverified-phone notification guard, `node --experimental-sqlite --test tests/hosted.test.mjs tests/operations.test.mjs` passed 34/34. Failed 0 and skipped 0 in the final runs. The first focused run had one test-only object-prototype assertion failure, which was corrected. No database migration was needed.

Hosted staging still reports `mail: unconfigured` because `EMAIL_FROM` is deliberately absent. Public visitors can view the site but cannot yet complete registration on the deployed Worker. The existing Resend test sender is not a suitable sender for arbitrary public users. Before enabling public signup, verify a sending domain under the operator's control in Resend, set its required SPF/DKIM DNS records, configure a sender on that domain, and test actual OTP receipt on consented addresses. Keep the API key secret server-side. The code was deployed to the existing staging Worker without enabling a sender. Unauthenticated hosted GET checks returned 200 for `/`, `/workspace.html` and `/signin.mjs`; the deployed signup script contained no CAPTCHA reference and did contain the email OTP copy; `/api/v2/capabilities` reported `mail: unconfigured`. No hosted OTP delivery or mailbox receipt is claimed. Older checklist text elsewhere requiring SMS and CAPTCHA for signup is superseded by this section.

## Brevo Free staging email OTP · 5 December 2026

The operator selected the Brevo Free plan and verified a Gmail sender. HELPER now supports explicit `EMAIL_PROVIDER=brevo`, a protected `BREVO_API_KEY` Worker secret and `BREVO_FROM_EMAIL` in the ignored staging configuration. The existing local mailbox remains the local adapter, and Resend remains an optional provider. The Brevo adapter validates configuration, uses the queue row ID as `IdempotencyKey`, limits request time, retries explicit 429 responses, and stops ambiguous network or server outcomes as `unconfirmed` to avoid duplicate codes. Successful API acceptance stores the provider message ID but does not itself mean delivered. A first API key accidentally appeared in a tool result; it was deactivated before use. The operator generated a replacement and uploaded it through a local format-checking script that neither prints nor saves the value. No key is stored in tracked project files.

The first hosted signup attempts reached the verification screen but four delivery rows became `unconfirmed` and Brevo showed zero logs. Root cause: the staging Worker's `2026-07-01` compatibility date predates Cloudflare's support for `fetch` with `redirect: 'error'`; the request rejected before contacting Brevo. The Brevo and Resend email adapters now use `redirect: 'manual'` and treat a 3xx as failure without following it. [Cloudflare fetch compatibility](https://developers.cloudflare.com/workers/runtime-apis/fetch/) · [Brevo idempotency](https://developers.brevo.com/changelog/2021/11/10)

After redeployment, the operator requested one controlled replacement OTP. Staging D1 recorded one `accepted` email row and one provider-ID acceptance record. Brevo's transactional log showed **Sent** and **Delivered** for that message. The operator confirmed mailbox receipt and successful code verification; a read-only aggregate D1 check found one active, email-verified citizen account. Earlier `unconfirmed` rows were not retried. The hosted `/api/v2/capabilities` response reported `mail: configured`. Public incident intake remains disabled by the staging wrapper. No real SMS was sent, no production data was used and no migration was required.

| Verification | Passed | Failed | Skipped |
|---|---:|---:|---:|
| `node --experimental-sqlite --test tests/email-delivery.test.mjs tests/brevo-delivery.test.mjs tests/hosted.test.mjs` | 15 | 0 | 0 |
| `npm test` after the Worker compatibility fix | 97 | 0 | 0 |
| Hosted Brevo OTP, provider log and operator mailbox/code check | 1 controlled flow | 0 | 0 |

Brevo Free is limited to 300 emails per day. Brevo temporarily rewrites unauthenticated free-mail sender addresses to its shared sending domain; this is a stopgap and may affect recognition or inbox placement. [Brevo Free limits](https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan) · [Free-mail sender behavior](https://help.brevo.com/hc/en-us/articles/14925263522578-Comply-with-Gmail-Yahoo-and-Microsoft-s-requirements-for-email-senders). A single delivered OTP does not establish sustained public deliverability, bounce handling, webhook authentication or capacity under abuse. Brevo's delivery log is outside HELPER; HELPER still has no authenticated delivery webhook. Authority registration still needs authorized identity review, and staging has no active authority account. The F7 audit status is **Partial** for this controlled hosted email path. Public launch remains blocked on a durable sender identity, provider and quota monitoring, abuse controls, recovery tests and other staging security checks. The older Resend-only launch checklist above remains historical, not a requirement to use Resend for this staging test.
