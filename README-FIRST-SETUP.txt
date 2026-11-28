NATIONAL CHURCH ADMINISTRATION SYSTEM — FOUNDER APPOINTMENT FOUNDATION

This update preserves the existing Firebase project and original Founder account. It adds fixed-slot Founder appointment records for the remaining three oversight seats and the separate five-position national organisation.

STRUCTURE
The existing /administrators/{existingFounderUid} remains the source of the Founder identity and is not modified by the app.

Four oversight seats total:
- Seat 1: the existing Founder occupies Permanent Overseer 1. This person is not written again under leadership/.
- Seat 2: Permanent Overseer 2.
- Seat 3: Permanent Overseer 3.
- Seat 4: Overseer Area Viewer (read-only).

The separate national organisation has five fixed positions:
- President.
- Vice President.
- National Viewer 1.
- National Viewer 2.
- National Viewer 3 (read-only).

PROPOSED DATA STRUCTURE
- /leadership/oversight/appointments/permanent_overseer_2
- /leadership/oversight/appointments/permanent_overseer_3
- /leadership/oversight/appointments/overseer_viewer
- /leadership/national/appointments/president
- /leadership/national/appointments/vice_president
- /leadership/national/appointments/national_viewer_1
- /leadership/national/appointments/national_viewer_2
- /leadership/national/appointments/national_viewer_3

Each appointment record contains its fixed appointmentId, technical role, display position, fullName, phone, email, appointmentDate, active boolean, accountSetupStatus, appointedByUid and createdAt. Database keys are fixed unique slot IDs. The Founder and approved role values are checked by the proposed Realtime Database rules. Each slot can be created once and cannot be overwritten or deleted by client operations. The two Permanent Overseers share the same technical role.

REGISTRATION AND AUTHENTICATION
Founder registration forms write appointment records using a Firebase Realtime Database transaction. The transaction and proposed rules reject a slot if already occupied, preventing duplicate fixed appointments. After success, the app reloads the records from Firebase. If Firebase rejects the write, the app reports the error and does not report success.

Firebase Authentication accounts cannot be created securely from this client-only app. Successful appointments are registration requests saved with accountSetupStatus = pending_manual_setup; this does not mean a login exists. The client does not generate, display, log, or store a temporary password. The optional photograph selector is not uploaded or saved because Firebase Storage access and rules are not configured.

SAFE MANUAL ACCOUNT SETUP (OWNER ACTION REQUIRED)
1. Review and test database.rules.json in a non-production Firebase Realtime Database Emulator.
2. Back up the current database data and deployed rules.
3. After the rules are approved, publish the reviewed rules in Firebase Console > Realtime Database > Rules.
4. Verify the appointment request and the person's identity/email. In Firebase Console > Authentication, manually create the Email/Password account. The website cannot create or provision this account.
5. In Firebase Console > Realtime Database > Data, create /administrators/{newAuthUid} with the matching role, position, fullName, email, active set to false, appointmentId and required scope fields. Use the actual Firebase Authentication UID as the key. Never reuse or alter the existing Founder UID/record. Keeping the record inactive prevents dashboard access until the owner completes setup.
6. In Firebase Console > Authentication, send the account's password-reset email. Do not send the initial password to the administrator. The recipient must use the Firebase reset link to choose a password before attempting first sign-in.
7. After the recipient confirms setup, review the account and manually set active = true in the administrator record. The current client cannot securely detect or record that the password was changed, so do not enable access based only on a client-reported status.
8. Test the account against the reviewed rules before sharing access. Never store passwords in Realtime Database, registration records, or application logs.

FIRST-LOGIN PASSWORD CHANGE LIMITATION
Firebase Authentication account creation is an owner/Admin SDK operation; Realtime Database rules cannot create Auth accounts or temporary passwords. A client-side eight-digit password generator would not provision an Auth account and must not be presented as if it did. Likewise, a client can call updatePassword, but without a trusted backend it can also directly set any client-writable "password changed" flag. The current administrators path is client read-only, so making that flag writable to the user would weaken the dashboard gate. Firebase ID tokens do not provide a rules-checkable proof that the password was changed after provisioning. Therefore this client-only Spark workflow does not claim automatic temporary-password generation or a technically enforced first-login password-change flag. The safe alternative is manual Auth provisioning, a Firebase password-reset email before initial access, and owner-controlled activation of the administrator record. No change-password page or insecure client-writable flag is added.

PROPOSED SECURITY RULES — REVIEW REQUIRED, NOT PUBLISHED
database.rules.json contains the complete proposed rules. They retain the existing paths and add rules only for the eight fixed appointment keys. The existing active Founder is recognized dynamically by checking auth.uid against /administrators/{auth.uid} with role === founder and active === true. The app does not hardcode a Founder UID.

The proposed rules grant reads of oversight appointment records only to active Founder, Permanent Overseer/legacy overseer, and Overseer Area Viewer records. National appointment records are readable by active Founder, President, Vice President, and National Viewers. Only the active existing Founder can create a fixed appointment record. Slot values are bound to their exact technical role and position. Updates, deletions, unknown slot names, unknown fields, self-assignment, and writes from other roles are denied.

Rules are additive: the existing root .write=false does not cancel a narrower grant. This proposal deliberately adds narrowly scoped child .write rules and does not grant writes at /, /leadership, /appointments, /administrators, or the pre-existing locations/members/attendance paths. The current legacy rules still grant active hq_admin users reads on several existing paths; review this existing behavior before adding such accounts or sensitive data.

Do not publish the proposed rules until the project owner has tested them in the Realtime Database Emulator, including:
- Active existing Founder creates each fixed appointment.
- Second creation of any occupied slot is denied; updates and deletes are denied.
- Inactive Founder, non-Founder, unauthenticated user, and self-assignment attempts are denied.
- Oversight Viewer and National Viewers can read only the intended appointment group and cannot write.
- Exact role, position, required fields, account setup status, and unknown-field validation.

TESTING STATUS AND LIMITATIONS
- Existing Founder authentication and role resolution were tested in the already-authenticated local browser session. The existing Founder record was read only.
- App role mapping and denial behavior were tested separately; the original Founder record was not modified.
- Browser UI save/read-after-refresh against the production Firebase database was not performed. The current deployed rules do not yet include these new paths, and no appointment write was attempted against production.
- The new rules are a proposal and have not been tested with the Firebase Realtime Database Emulator. Do not treat them as ready to publish until that validation is completed.
- Authentication account provisioning, photo uploads, Governor Areas, Governors, congregations, local leaders, youth members, attendance, visitors and reports are not part of this update.
- No Cloud Functions or paid Firebase features were added.

RUNNING THE WEBSITE
Serve the project through VS Code Live Server or Firebase Hosting; Firebase module imports may not work when opening HTML directly as a file. Login begins at index.html and dashboard access is resolved from the authenticated UID's /administrators/{uid} record.

The app requires both Firebase Authentication email verification and an active recognized administrator record. A missing, inactive, unrecognized, or unverified account is denied. Role destinations are founder.html, president.html, governor.html, and chairman.html; Vice Presidents share the President page, Vice Governors share the Governor page, Vice Chairmen share the Chairman page, and National Viewers share the read-only President page.

The Founder-only dashboard switch is controlled by FOUNDER_MONITORING_ENABLED in monitoring-config.js. It rechecks the signed-in UID and Founder record on every page, retains the Founder identity, and hides Founder controls during preview. Set the value to false to disable monitoring. Dashboard shells reuse the existing index.html markup, app.js, and style.css.

TEMPORARY DEVELOPMENT MODE
When the configured developer account cannot pass administrator-record verification, the access-denied screen offers a UI-only Founder dashboard preview. The button may be shown before email verification, but clicking it refreshes Firebase Authentication and refuses entry unless the email is verified. DEVELOPMENT_MODE_ENABLED in monitoring-config.js controls this feature; set it to false before production. Development Mode does not verify or grant a Founder role, does not read organisational or Founder testing records, and blocks all database writes and resets. It supports layout, navigation, and form validation only. Firebase-backed testing remains available only through the normal verified Founder account and its separate testing rules.

While DEVELOPMENT_MODE_AUTO_LAUNCH is true, opening any project page routes directly to the Founder Development Mode preview without showing the login screen. This applies to every visitor, including on the public deployment. It never grants a role or database access. Set DEVELOPMENT_MODE_AUTO_LAUNCH to false to restore normal login and role-based routing.

This update does not add Governor Area, congregation, member, or attendance data services. Those dashboard sections remain empty placeholders because their data paths and role-specific read rules are not configured. The proposed database.rules.json now requires Firebase's email_verified token claim for each existing authenticated read/write grant; the rules have not been deployed or emulator-tested. Client-side checks protect dashboard navigation but do not replace server-side Firebase rules; the project owner must review and publish the proposed rules before relying on server-side email verification enforcement.

FOUNDER TESTING MODE
From the verified Founder Dashboard, choose a target dashboard and select Start Founder Testing. This writes a mode session to /founderTesting/{founderUid}/session; the Founder UID, role, and Auth session are unchanged. Test appointment records are stored only under /founderTesting/{founderUid}/data/leadership/{group}/appointments/{position}. Reset removes only /founderTesting/{founderUid}/data and leaves the testing session active. The app does not create Authentication accounts during tests.

The separate database.rules.testing-fragment.json contains the required unmerged rules branch. Review and test it in a non-production Realtime Database Emulator, then merge it under the existing root rules only after approval. It has not been published; without that rule grant, starting, reading, or resetting test mode will be denied by Firebase and the normal Founder dashboard remains available. Only the matching authenticated, email-verified, active Founder can access this UID-keyed test path. Other administrators cannot read or modify it.

Only the existing leadership appointment request form currently performs a database write, and it is redirected to the isolated test path during testing. The other registration, member, attendance, and report modules are placeholders and have no connected forms or live data; no simulated versions of those unimplemented modules are claimed.
