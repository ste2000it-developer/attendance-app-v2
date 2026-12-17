# Company job calendar (step 3)

The Engineer/Dev workspace reads and writes `companyJobs` in the existing default Firestore database. This feature is independent of `companyHolidays`, attendance, leave, employee assignments, and notifications. No Google Calendar API or new Cloud service is needed.

Schedule fields: title, optional client/project, location and details, start and end instants (Bangkok local date/time in the editor), status, immutable creation metadata and server-managed update metadata. A job must end strictly after it starts, supports midnight and multi-day periods, and is limited to 366 days. A cancelled job is retained as read-only history. Active statuses may be corrected by an Engineer/Dev. Assignment status and per-day staff allocation are intentionally deferred to the next step. The employee-facing schedule is not yet connected.

Access: active, Google-verified Engineer/Dev accounts with an employee code only; Admin/employee accounts do not gain access to job records in this step. Existing rules for all unrelated collections are unchanged. Use the existing Firebase project to deploy only Firestore rules: `firebase deploy --only firestore:rules --project attendance-app-v2-b0133`. No Functions deployment is needed.

## Verification

- `npm test` and `npm run build`
- In a local test checkout, `npm install --no-save --package-lock=false @firebase/rules-unit-testing`, then with Java 21 and Firebase CLI 14: `npx firebase-tools@14.27.0 emulators:exec --only firestore --project demo-ste-calendar 'node tests/jobCalendar.rules.mjs'`. Tests exercise role isolation, query permissions, create and update validation, timestamps/identity, cancellation and denied leave/user reads. Run against the emulator only.
