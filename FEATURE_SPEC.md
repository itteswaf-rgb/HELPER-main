# Feature specification for HELPER

Act as a senior full-stack software architect, senior backend developer, frontend developer, database architect, AI/ML engineer, security engineer, and UI/UX designer.
Apply the complete emergency reporting and community alert specification below to the existing HELPER project. Keep the HELPER name and run the application locally on Windows with Node.js and SQLite.
This is not a request to create a separate project or a basic prototype. You must work directly inside my existing project, preserve its existing functionality, and transform it into a complete, integrated emergency management platform.
CRITICAL INSTRUCTIONS:
1. First, thoroughly inspect the entire existing codebase, including frontend, backend, database, APIs, authentication, components, routes, configurations, and existing features.
2. Understand the current architecture, technology stack, database structure, and application workflow before making changes.
3. Do not delete, replace, or unnecessarily rewrite existing working functionality.
4. Reuse existing components, services, database tables, APIs, and design wherever appropriate.
5. If a feature already exists, improve it rather than creating a duplicate.
6. Do not create fake buttons, non-functional pages, placeholder dashboards, or decorative features that do not work.
7. Every feature must be connected to its appropriate frontend, backend, database, permissions, and business logic.
8. Implement real-time functionality wherever specified.
9. Use secure and scalable architecture.
10. If an external integration requires API keys, credentials, government approval, or paid services, implement the integration architecture and clearly document what credentials are required. Never pretend an unavailable external service is working.
11. Do not silently skip any feature.
12. Do not stop after creating the UI. Complete the underlying functionality.
13. Maintain a consistent, professional, responsive design across desktop, tablet, and mobile.
14. Do not compromise existing project data or database records.
15. Make appropriate database migrations and backups before modifying existing schemas.
Implement a complete user registration system.
Required registration fields:
- Full name
- Phone number
- Email address
- Password
- NID / Passport / Birth Certificate
- Optional Face ID authentication
- Optional fingerprint authentication
Registration functionality:
- Email OTP verification.
- Phone OTP verification.
- Identity document verification.
- Face-scan verification where supported.
- Government identity database verification integration.
- Duplicate email detection.
- Duplicate phone-number detection.
- CAPTCHA protection.
- Expiring email verification links (example: 15 minutes).
- Account activation only after the required verification.
- Pending Verification account status.
- Secure password hashing and credential storage.
- Resend OTP functionality.
- OTP expiration and attempt limits.
- Proper validation and error handling.
Support high-volume concurrent registrations.
Create a separate, secure registration and approval workflow for authorities and administrators.
Only verified government authorities and authorized platform administrators should receive privileged access.
Authority registration fields:
- Full name
- Official designation
- Government-issued Employee ID / Work ID
- Department name
- Official email
- Phone number
- Secure password
Supported departments include:
- Police
- Fire Department
- Medical Services
- Ambulance Services
- Army
- Disaster Response Units
- Other authorized emergency agencies
Required features:
- Office-based admin registration.
- Employee ID and phone-number verification.
- Manual approval by Super Admin or government agency.
- Authority approval/rejection workflow.
- Bulk personnel registration through CSV or equivalent import.
- Approval confirmation through email or SMS.
- Government database account linking.
- Authority account activation and deactivation.
- Inactive account suspension.
- Fraudulent account suspension.
- Role and permission assignment.
- Activity and approval logs.
Implement the following roles:
1. Super Admin
2. System Admin
3. Emergency Responder
4. Supervisor
5. Department/Agency Administrator
6. Citizen/User
Implement granular Role-Based Access Control (RBAC).
Only verified and authorized officials should be able to access protected incident information.
Implement:
- Email and password login.
- Phone number and password login.
- Two-factor authentication.
- SMS-based 2FA.
- Email-based 2FA.
- Authenticator application integration, including Google Authenticator and Microsoft Authenticator.
- Fingerprint authentication.
- Face ID authentication.
- Forgot password.
- Password reset through email or SMS.
- Remember Me.
- Persistent login sessions.
- New-device login notifications.
- Temporary account lockout after repeated failed attempts.
- Brute-force protection.
- JWT or OAuth 2.0-based secure session management.
- Session expiration and revocation.
- Device/session management.
- Logout from individual devices.
Target login time: 2–5 seconds.
Security testing should include five failed login attempts triggering a 15-minute lockout, as specified in the test plan.
Create a complete citizen dashboard.
Dashboard must include:
A. Emergency overview:
- Real-time nearby emergency alerts.
- Critical emergency notifications.
- Nearby incidents.
- Incident reporting shortcut.
- Emergency SOS button.
- Nearby authority information.
B. Personal incident reports:
- Previously submitted reports.
- Report ID.
- Incident type.
- Incident location.
- Reporting date and time.
- Current status.
- Pending status.
- In Progress status.
- Resolved status.
- Report tracking.
- Open report details.
- Update existing reports.
C. Profile:
- Edit full name.
- Edit phone number.
- Edit email.
- Change profile picture.
D. Emergency contacts:
- Add contacts.
- Edit contacts.
- Remove contacts.
- View contact information.
E. Notification center:
- Emergency updates.
- Nearby emergency alerts.
- Safety tips.
- Safety announcements.
- Authority messages.
- Previous notifications.
- Notification timestamps.
- Custom notification preferences.
F. Incident discovery:
- Search previous reports.
- Filter by date.
- Filter by location.
- Filter by emergency category.
- Nearby incident map.
G. Emergency services:
- Direct Call 999 functionality.
- SOS emergency request.
- GPS-based location sharing.
- Nearby police information.
- Nearby army personnel information.
- Nearby medical professionals.
- Display nearby authorities on the map.
H. Feedback:
- Rate emergency response.
- Submit feedback about responders.
- Report scammers.
- Allow other users who benefited from an incident report to rate or provide feedback on the original reporter.
This is a core feature. Implement it completely.
Supported emergency categories:
- Crime
- Fire
- Medical Emergency
- Accident
- Natural Disaster
- Other Critical Emergencies
Incident submission form must contain:
- Emergency category.
- Incident description.
- GPS-based location.
- Manual location entry.
- Image attachments.
- Video attachments.
- Number of people affected, if known.
- Anonymous reporting option.
- Submission timestamp.
Required functionality:
1. Automatically obtain the user's GPS location when reporting.
2. Allow manual location selection and entry.
3. Support voice-to-text reporting.
4. Upload images and videos as evidence.
5. Store media securely.
6. Generate a unique incident/report ID.
7. Save incident coordinates.
8. Record incident timestamps.
9. Submit reports in real time.
10. Display submitted incidents on the live map.
11. Notify relevant emergency authorities.
12. Notify nearby users when an emergency is critical.
13. Allow users to call 999 directly.
14. Provide built-in messaging with emergency responders.
15. Allow users to submit additional information to existing reports.
16. Allow users to report worsening situations.
17. Allow users to report injuries.
18. Allow users to identify a false alarm.
19. Allow users to mark incidents resolved after help arrives.
20. Allow feedback on emergency responses.
Incident statuses must include:
- Pending
- In Progress
- Responders Dispatched
- Help on the Way
- Resolved
- False / Needs Review
Anonymous reporting:
- Hide the reporter's identity from public users.
- Keep reporter identity accessible to authorized authorities where legally permitted.
- Apply the user's incident visibility preferences.
- Protect private reporter information.
Spam and false-report prevention:
- Limit reports within a short time window.
- Detect suspicious reporting patterns.
- Flag suspicious users.
- Use AI-based false-report detection.
- Allow human moderation.
- Allow administrative review.
- Prevent unauthorized report modification.
- Maintain report activity logs.
Implement a testable rate-limit rule: three reports within ten minutes are permitted in the specified test scenario; the fourth is blocked.
Implement a dedicated emergency SOS feature.
Required functionality:
- Prominent SOS button on the citizen dashboard.
- GPS-based current-location capture.
- Emergency confirmation mechanism.
- Create an SOS incident record.
- Send alerts to relevant authorities.
- Notify nearby users.
- Display SOS incidents on the live map.
- Share the user's location.
- Notify configured emergency contacts.
- Track the SOS incident.
- Display responder status.
- Allow authorized responders to update the SOS case.
SOS alerts must remain enabled even when the user has enabled silent notification mode.
Implement real-time messaging between:
- Citizens and emergency responders.
- Citizens and authorized authorities.
- Authorities and relevant users.
Features:
- Send and receive messages.
- Message timestamps.
- Sender and receiver information.
- Incident-linked conversations.
- Additional evidence or information communication.
- Authority requests for additional details.
- User responses.
- Message history.
- Secure storage.
- Access restrictions.
- Real-time message delivery.
- Notifications for new messages.
Implement a complete notification system.
Automatically notify:
- Police.
- Fire Department.
- Ambulance services.
- Medical teams.
- Relevant emergency responders.
- Nearby citizens.
Notification content:
- Emergency type.
- Incident location.
- Incident severity/priority where available.
- Incident timestamp.
- Relevant report information.
- Status updates.
Delivery channels:
- Mobile push notifications.
- SMS.
- Email.
- Web notifications.
Use appropriate notification integrations, such as Firebase Cloud Messaging and Twilio, where configured.
Authority announcement functionality:
- Create public safety announcements.
- Send announcements to selected geographical areas.
- Send curfew announcements.
- Send evacuation orders.
- Send emergency warnings.
- Notify all users within a specified geographical boundary.
Other requirements:
- Notification history.
- Notification timestamps.
- Read/unread status.
- Delivery tracking.
- Custom notification preferences.
- High-priority emergency delivery.
- Support thousands of simultaneous notifications.
- Support web, Android, and iOS notification delivery where applicable.
Target notification delivery: within seconds; use five seconds as the specified test target.
Create a fully interactive live emergency map.
Use Google Maps API or OpenStreetMap depending on the existing project architecture and available credentials.
Map functionality:
- Display ongoing emergencies.
- Display incident locations.
- Display color-coded emergency icons.
- Display emergency categories.
- Display report timestamps.
- Display incident status.
- Display incident severity where available.
- Display nearby authorities.
- Display assigned responders.
- Display live responder locations.
- Dynamically update GPS locations.
Map status categories:
- Active.
- In Progress.
- Resolved.
Map filters:
- Emergency type.
- Time range.
- Last 24 hours.
- Other supported time ranges.
Additional functionality:
- Clickable incident markers.
- Detailed incident information.
- Responder location markers.
- GPS accuracy.
- Location permission management.
- Manual location fallback.
- Stale-location indicators.
- Dynamic map updates when responders move.
Both the reporter and nearby authorized users should be able to see relevant responder locations according to access permissions.
Performance target: map loading and updating within two seconds under supported operating conditions.
Optimize battery and data usage.
Create a separate dashboard for emergency authorities.
It must be available through the supported web and mobile interfaces.
Dashboard modules:
A. Live Incidents:
- View newly submitted reports.
- View incident locations.
- View incident categories.
- View severity.
- View descriptions.
- View multimedia evidence.
- View reporter information when authorized.
- Filter and search reports.
B. Incident Verification:
- Verify incident authenticity.
- Review suspicious reports.
- Review AI-flagged reports.
- Mark reports as valid.
- Mark reports as false.
- Mark reports as needing review.
- Request human verification.
- Request additional information.
C. Emergency Dispatch:
- Assign emergency response teams.
- Assign based on incident priority.
- Assign based on team availability.
- Assign responders to incidents.
- Track dispatched teams.
- Update dispatch status.
- Monitor responder location.
D. Case Progress:
- Pending.
- In Progress.
- Responders Dispatched.
- Help on the Way.
- Resolved.
- False / Needs Review.
E. User Communication:
- Chat with reporters.
- Request additional details.
- Send direct responses.
- Send real-time status updates.
- Maintain incident-linked conversation history.
F. Reports and Analytics:
- Total incidents.
- Incident categories.
- Emergency frequency.
- Emergency locations.
- Response-time reports.
- Incident trends.
- Statistical analytics.
- Resource-planning information.
- Historical incident data.
- Criminal activity heatmaps.
G. System-wide management:
- Alert frequency settings.
- Data-retention policies.
- Authority settings.
- Relevant department configurations.
H. Identity verification:
- Cross-check user information with national databases where authorized.
- Verify authority identities.
- Access verification results.
- Record verification actions.
Create a comprehensive administrative dashboard.
Admin capabilities:
1. Manage citizen accounts.
2. Manage authority accounts.
3. Review user registrations.
4. Review authority registrations.
5. Approve or reject registrations.
6. Verify identities.
7. Review flagged reports.
8. Review suspicious reports.
9. Suspend suspicious users.
10. Ban fraudulent users.
11. Deactivate inactive accounts.
12. Reactivate accounts when authorized.
13. Assign authority roles.
14. Manage role permissions.
15. Manage departments.
16. Review administrative activity logs.
17. Monitor overall system health.
18. Monitor server performance.
19. Monitor system uptime.
20. Manage system-wide configurations.
21. Configure notification frequency.
22. Configure data-retention policies.
23. Review incident statistics.
24. Access incident analytics.
25. Access historical incident data.
26. Monitor AI performance and flagged cases.
27. Review verification requests.
28. Manage public safety announcements.
Create separate permissions for Super Admin, System Admin, and other authorized roles.
All privileged actions must be recorded in audit logs.
Implement an AI-assisted emergency management engine.
A. False Report Detection:
- Analyze incident submissions.
- Identify suspicious reports.
- Detect potentially false reports.
- Flag suspicious accounts.
- Send flagged reports to administrators.
- Support human review.
- Allow users to request human review of rejected cases.
- Never automatically reject a potentially genuine life-threatening emergency solely on an uncertain AI prediction.
B. Spam Detection:
- Identify repeated spam submissions.
- Detect suspicious reporting patterns.
- Assist in preventing fraudulent activity.
C. Incident Categorization:
- Automatically categorize reports.
- Suggest emergency categories.
- Help authorities process reports faster.
D. Incident Trend Analysis:
- Analyze historical incident reports.
- Identify repeated emergency patterns.
- Analyze geographical trends.
- Predict high-risk areas.
E. High-Risk Area Prediction:
- Generate risk predictions using historical incident data.
- Highlight high-risk zones on the map.
- Display relevant analytical information.
- Clearly distinguish predicted risk from confirmed incidents.
F. Emergency Response Recommendations:
- Analyze previous emergency cases.
- Suggest possible response actions.
- Assist authorities with resource allocation and response prioritization.
G. AI Chatbot Assistant:
- Provide a conversational emergency-reporting assistant.
- Guide users through incident reporting.
- Collect emergency type.
- Collect incident description.
- Collect location.
- Collect relevant information.
- Assist users in creating incident reports.
- Send the completed report through the normal reporting workflow.
AI requirements:
- Real-time processing where practical.
- Machine-learning models trained on historical data.
- Accuracy evaluation.
- Privacy protection.
- Cloud processing architecture where necessary.
- AI performance monitoring.
- Human oversight for critical decisions.
AI must assist emergency response, not replace emergency authorities.
Create a comprehensive settings area with the following sections.
A. Account Management:
- Edit name.
- Edit phone number.
- Edit email.
- Change profile picture.
- Change password.
- Enable/disable Face ID.
- Enable/disable fingerprint login.
- View linked devices.
- Manage device sessions.
- Log out from unwanted devices.
- Permanently delete account.
- Confirmation before account deletion.
B. Privacy and Security:
- Enable/disable anonymous reporting.
- Configure incident visibility.
- Authorities-only visibility.
- Nearby-user visibility.
- Always-on location tracking.
- Location tracking only during incident reporting.
- Disable location tracking.
- Manual location entry when tracking is disabled.
- Configure email 2FA.
- Configure SMS 2FA.
- Configure authenticator-app 2FA.
C. Notification Preferences:
- All emergency alerts.
- Only life-threatening emergencies.
- Nearby incidents only.
- Silent mode.
- Keep SOS alerts enabled during silent mode.
- Custom notification tones.
- Custom vibration settings.
- Different tones and vibrations for different emergency categories.
- Emergency siren mode.
- Active-shooter alerts.
- Terrorist-attack alerts.
D. Emergency Contacts:
- Add contacts.
- Edit contacts.
- Remove contacts.
- Automatically notify contacts during incident reporting.
- Designate trusted contacts.
- Allow trusted contacts to track the user's location during emergencies.
E. Application Preferences:
- Dark mode.
- Light mode.
- Language selection.
- Multilingual interface.
- Bangla language support.
- English language support.
F. Data and Storage:
- Clear cache.
- Clear temporary files.
- Manage saved reports.
- Manage chat history.
- Manage emergency logs.
- View storage usage breakdown.
All settings should:
- Be easy to navigate.
- Apply changes immediately where practical.
- Be optimized for web and mobile.
- Require additional authentication for sensitive changes.
- Store security preferences securely.
Review the existing database before making changes.
Ensure the architecture can represent and manage the following entities:
- User
- Admin
- Authority
- Government Agency
- Incident Report
- Live Map / Incident Location
- Chat / Message
- Contact
- Device Session
- Notification
- Settings
- Emergency Department
- Response Team
- Responder Assignment
- Incident Evidence
- Incident Status History
- Verification Record
- Audit Log
- AI Analysis / Prediction
Implement appropriate:
- Primary keys.
- Foreign keys.
- Relationships.
- Database indexes.
- Validation.
- Data constraints.
- Secure media storage.
- Pagination.
- Search.
- Filtering.
- Transaction handling.
- Database migrations.
Preserve existing database records and relationships.
Use the database technology already present in the project unless a compelling technical reason requires a change.
Implement:
- Secure password hashing.
- Encryption of sensitive information.
- Secure authentication.
- JWT/OAuth session management where appropriate.
- Role-based access control.
- Multi-factor authentication.
- CAPTCHA.
- Rate limiting.
- Brute-force prevention.
- Session revocation.
- Secure file uploads.
- File-type and size validation.
- Protection against unauthorized report access.
- Protection against incident data tampering.
- Secure API endpoints.
- Input validation.
- Protection against common web vulnerabilities.
- Audit logs.
- Admin activity tracking.
- Data backups.
- Media integrity validation.
- Privacy controls.
- Account deletion procedures.
- Data-retention policies.
- Compliance with applicable local and international data protection requirements.
Ensure anonymous reporting and restricted incident visibility are enforced on the backend, not merely hidden in the frontend.
The system must be:
- Responsive.
- Scalable.
- Secure.
- Reliable.
- Maintainable.
- Accessible.
- Mobile-friendly.
- Optimized for low bandwidth.
- Optimized for battery usage.
- Capable of real-time data synchronization.
Specified performance targets:
- Login: 2–5 seconds.
- Map loading/updating: within 2 seconds.
- Emergency notification: within seconds, with a five-second test target.
- System availability: 99.9%.
- Support large numbers of concurrent users.
- Support thousands of simultaneous emergency notifications.
- Maintain responsive dashboards and real-time updates.
Use efficient database queries, appropriate caching, asynchronous processing, background jobs, and real-time communication mechanisms suitable for the existing stack.
Implement graceful degradation when non-essential services become unavailable.
Implement appropriate safeguards for the following risks:
1. Duplicate or fraudulent registrations.
2. Bot-generated registrations.
3. Delayed OTP/email verification.
4. System crashes during peak traffic.
5. Brute-force login attempts.
6. Dashboard real-time alert failures.
7. Outdated or missing map locations.
8. Notification overload.
9. Fake emergency reports.
10. AI incorrectly rejecting genuine emergencies.
11. Critical notification delays.
12. GPS failures.
13. Unauthorized admin access.
14. System downtime.
15. Abusive ratings and feedback.
16. Lost or corrupted incident media.
17. Data privacy and legal violations.
18. Authorities not trained to use the dashboard.
Provide:
- Monitoring.
- Logging.
- Fallback mechanisms.
- Recovery procedures.
- Human review.
- Backup and restore capabilities.
- Error handling.
- Administrative intervention.
Do not consider a feature complete merely because its UI exists.
Create or update tests for:
- User registration.
- Duplicate email registration.
- Authority bulk registration.
- OTP verification.
- Login.
- Remember Me.
- Password reset.
- Failed-login lockout.
- Role-based permissions.
- Incident reporting with image evidence.
- Incident reporting with video evidence.
- Anonymous reporting.
- GPS and manual location.
- Incident updates.
- Incident status transitions.
- SOS alerts.
- Notification delivery.
- Notification history.
- Public announcements.
- Live map filters.
- GPS accuracy.
- Responder live location.
- Authority incident verification.
- Responder assignment.
- User-authority messaging.
- Admin user suspension.
- Permanent account deletion.
- Language switching.
- Trusted-contact location tracking.
- AI false-report detection.
- AI chatbot reporting.
- High-risk area prediction.
- AI incident categorization.
- Privacy and security.
- File upload validation.
- Database integrity.
- API access control.
Include:
- Unit tests.
- Integration tests.
- End-to-end tests.
- Functional tests.
- Security tests.
- Performance/load tests.
- Error-handling tests.
The SRS includes a specific test where the fourth incident report within ten minutes is blocked after three previous reports, five failed login attempts result in a 15-minute lockout, notifications are tested against a five-second target, and the map is tested for live responder location updates. Preserve these scenarios.
Prepare the architecture for:
- Google Maps API.
- OpenStreetMap.
- Device GPS.
- Firebase Cloud Messaging.
- Twilio or equivalent SMS provider.
- Email delivery service.
- Google Authenticator-compatible TOTP.
- Microsoft Authenticator-compatible TOTP.
- Government identity databases.
- Government/emergency-service databases.
- AI/ML services.
- Cloud infrastructure.
Important:
- Do not fabricate government verification results.
- Do not simulate successful SMS/email delivery without a real configured provider.
- Provide clearly labelled development/test adapters where external access is unavailable.
- Keep API keys and secrets in environment variables.
- Document setup requirements for every external service.
Work in the following order:
PHASE 1: Existing project inspection.
- Identify all existing features.
- Identify incomplete features.
- Identify missing features.
- Identify architectural problems.
- Identify database changes required.
- Prepare an implementation plan.
PHASE 2: Backend and database.
- Implement missing models.
- Implement migrations.
- Implement services.
- Implement APIs.
- Implement authentication.
- Implement permissions.
- Implement business logic.
PHASE 3: Frontend.
- Improve existing UI.
- Implement missing screens.
- Connect all forms and buttons.
- Implement dashboards for each role.
- Ensure responsive design.
PHASE 4: Real-time functionality.
- Implement incident updates.
- Implement notifications.
- Implement chat.
- Implement GPS tracking.
- Implement live map updates.
PHASE 5: AI functionality.
- Implement AI integration.
- Implement categorization.
- Implement suspicious-report analysis.
- Implement prediction.
- Implement chatbot assistance.
PHASE 6: Security and quality.
- Implement security protections.
- Test all roles.
- Test all workflows.
- Fix errors.
- Verify database integrity.
- Test responsive layouts.
PHASE 7: Final verification.
- Review every requirement in this prompt.
- Verify every feature against the actual implementation.
- Identify any incomplete integrations.
- Identify missing environment variables.
- Document setup instructions.
Do not omit a single feature from this specification.
Create a comprehensive feature implementation checklist containing every individual requirement.
For every feature, maintain one of these statuses:
- Already Implemented.
- Implemented and Improved.
- Partially Implemented.
- Not Implemented.
- Requires External API / Government Authorization.
Do not mark a feature as implemented until its actual functionality has been tested.
If you discover that a feature already works, preserve it and verify it.
If a feature is partially implemented, complete it.
If a feature is missing, implement it.
If an external dependency prevents full activation, implement the integration architecture and clearly explain the remaining requirement.
At the end, provide:
1. Complete list of implemented features.
2. Complete list of modified files.
3. Database changes and migrations.
4. New API endpoints.
5. New frontend pages and components.
6. Authentication and authorization changes.
7. External integrations and required credentials.
8. Test results.
9. Remaining incomplete features and reasons.
10. Instructions for running the updated application.
The objective is to turn my existing RESQ project into a fully integrated, functional, secure, and production-oriented emergency reporting and community alert platform that covers every feature specified in this prompt, without destroying or unnecessarily replacing my existing work.
