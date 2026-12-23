# Delhites

A shared bill tracker for five friends, built with plain HTML, CSS, JavaScript, Node 24 and PostgreSQL. The web service serves the site and handles all database access. It uses its own password and passkey accounts, independent of Supabase Auth.

## Update an existing Render deployment

1. Back up the current database and check the number of profiles and expenses. If you moved providers, keep the original database until both counts and balances agree. Changing DATABASE_URL connects a database but does not copy records.
2. Keep the same service URL, DATABASE_URL, SOURCE_PASSWORD and GROUP_CODE. Do not provision a second service or database. The included Blueprint is for new services using an external database. If you manage an older Blueprint, check its proposed resource changes before syncing and keep any needed database backups.
3. Deploy the updated commit to the existing web service. Use Node 24, build command `npm ci && npm run build`, start command `npm start` and health check path `/healthz`. The app runs pending SQL migrations in order inside one transaction. Use the owner of the Delhites tables for this connection.
4. Confirm the migration completed in the logs. The server reports only the endpoint type and port. A successful health check reads the ledger and returns `ok` even if the ledger has no rows. Sign in on the existing domain to check history.
5. Each existing member should open **Security → Create recovery code** while they know their password. New members see their code once during registration.

The second migration adds a nullable recovery digest, enables row-level security and removes direct public, anonymous and authenticated Data API access to the seven Delhites tables. The application accesses them via the server database owner. No existing bills or passwords are rewritten. Use a dedicated database, as these tables have generic names. Another client that uses the Supabase Data API for these tables would lose that access.

## Password recovery

Store the personal code privately in a password manager. It is shown only once. Creating a replacement requires the current password and invalidates the old code. Select your profile, then **Forgot password?** to enter the code and a new password. A successful reset consumes the code, closes all sessions for that profile and removes its passkeys. Sign back in to generate a replacement code and enrol trusted devices again. No email provider is needed. If a member loses both password and code, this flow cannot reset the password. The shared group setup code cannot reset a member account.

## Monthly reports

New bills default to today in India. Change the date when adding or editing a bill. Select **Monthly report** to see the current month, months containing expenses, or **Undated expenses**. Bills saved before dates were introduced stay in the all-time balances. Add dates through History to include them in a month. The CSV includes totals, individual balances, suggested transfers and itemised shares in INR. Monthly transfers only describe that selection. Use the main dashboard for all-time payments. The report reflects saved bills, so deleting or clearing them also removes them from reports.

## Install on a phone

Open the HTTPS service and choose **Install app**. In Android Chrome, use the install prompt or the browser menu. In iPhone Safari, use Share → Add to Home Screen. The service worker caches only a fixed set of public assets. It does not cache API responses, private reports or the source archive. Sign-in and expense changes require an internet connection. Close all open Delhites tabs and reopen after updates. Motion respects the device's reduced motion setting.

## New deployment

Use a dedicated external PostgreSQL database. For Supabase use the connection details from Connect in the dashboard. A session pooler URL works for a persistent Node service on IPv4. Use TLS with certificate verification and URL-encode special characters in the password. Set DATABASE_URL as a server secret. No Supabase API keys are needed. Do not put production credentials in files, the browser, or the repository.

With Render Blueprint, select the repository and provide DATABASE_URL, SOURCE_PASSWORD and GROUP_CODE privately. For a manual web service also set NODE_ENV to production. Use a strong, unique SOURCE_PASSWORD for the in-app source viewer. Without this variable the viewer is disabled. Public repositories are still accessible to anyone. Set GROUP_CODE before sharing the link to restrict initial registration. Public visitors can see the five names and illustrations.

Render supplies PORT and RENDER_EXTERNAL_URL. For a custom domain set APP_ORIGIN to its exact HTTPS origin. Passkeys are bound to a domain. The server imports worker/index.js directly. There is no separate worker, filesystem volume or build-time database.

## Local run and tests

Install Node 24 and PostgreSQL. Copy .env.example to .env and set local values. Run `npm ci && npm run build` followed by `node --env-file=.env server/index.js`. Visit http://localhost:3000. Rebuild after source changes. If variables are exported, `npm run dev` builds and starts the service.

Run `npm test` after building. Set TEST_DATABASE_URL to a disposable local database with schema creation permission to include the production HTTP and migration tests. Do not use the live database for tests.

## Group activity

Tap the online count beside Monthly report to see each profile's status and latest successful login in India Standard Time. Registration, password sign-in and passkey sign-in set the last login time. Reopening the app with a valid session leaves it unchanged. Existing accounts show “Last login unavailable” until their next successful login.

While visible, the app checks in every 15 seconds. A server-sent event prompts other devices to refresh on sign-in, sign-out and activity. The browser checks local expiry every 10 milliseconds. Browser scheduling and network latency affect delivery. The 15-second check also provides fallback across separate server instances. Any unexpired session active within 60 seconds counts as online. A hidden or closed app ages out one minute after its last check-in. Login times are shown in IST including seconds. Signing out removes that device's session immediately. A different active device can keep the same member online.

Only signed-in members can read activity in the app. The public profile picker discloses the feature. No historical login list, IP addresses or device identifiers are added. Migration 003 adds two nullable timestamps to the protected profiles and sessions tables.

## Split by ratio

Choose the payer, select the number of participants and tick the people sharing the bill. Choose **By ratio** and use the minus and plus buttons, or tap a number to pick 1–100 parts. For example, dividing ₹600 in a 1:2:3 ratio gives ₹100, ₹200 and ₹300. The payer can be excluded from the split. Use **Equal** at any time to go back to equal shares.

The preview and server use integer paise. Leftover paise go to the largest fractional remainders, with ties decided in group order. The server checks each share before accepting the bill. History, reports and CSV files include the parts. Edit a saved bill to change the participants, weights or total. Weights are stored with the bill in the existing ledger. This feature requires no additional database migration.

## Categories, scanner and repayments

Select a category when adding or editing an expense. Use the category filter in Expenses to browse bills without changing group totals. Existing uncategorised bills display as Other.

Scan receipt accepts JPG, PNG and WebP images up to 12 MB. A browser worker loads the English Tesseract model from the app on demand. The image stays on the device. Review the amount and editable item text before saving. The group can see saved text in the expense editor and CSV. Remove private details first. Clear, straight photos with printed English labels and prices at the end of each line work best. If recognition misses a total, enter it manually. Item text is limited to 3,000 characters and does not determine the split.

Under Who pays whom, choose Mark as settled and confirm the amount already transferred. Reduce the prefilled amount for a partial repayment. This records a payment and never sends money. Any signed-in group member can record repayments and undo the latest one in Repayment history. Payments remain in history if a bill changes, so the suggested transfers may reverse. Clear all explicitly removes both bills and repayments. Monthly net movement includes repayments dated in that month. The dashboard shows the all-time balance.

Deploy with the updated package and lockfile. The build serves the new app module and the Node server serves pinned OCR resources. No external OCR key or new database migration is required.

## Exact amounts

Choose Exact amounts and type a rupee value for each selected person, including zero where applicable. Leave the total blank to calculate it automatically, or enter a bill total to check the amounts against it. Each share supports two decimal places. The payer can be outside the selection. History and reports retain the exact shares.

## PDF reports

Open Monthly report, choose a month or Undated expenses, and select Download PDF. The browser loads pdfmake and its bundled fonts from the app on demand. The A4 file includes spending, your share, all member balances, repayments, categories and per-person expense shares. It omits receipt text and images. Repayments affect net balances only. The file contains private group data, so share it carefully.
