# Delhites on Render

This standalone Node 24 edition uses PostgreSQL. The five profiles, illustrated avatars, equal splits, payments, password login and optional passkeys are included. It starts with an empty database. No private credentials, user accounts or expense history from the previous deployment are bundled.

## Deploy with the included Blueprint

1. Extract the ZIP and put its contents at the root of a private GitHub repository. Keep package.json, render.yaml, public, server, worker and drizzle at that level. Do not commit .env, work or node_modules.
2. In Render, choose New → Blueprint and connect the repository. Review the free web service and free Postgres instance in Singapore before deploying. Change the resource names if already taken. Keep the database reference in sync with any rename.
3. Enter SOURCE_PASSWORD for the protected source viewer and GROUP_CODE for first-time registration. Use different private values. Share the setup code only with the five members. After registration each person signs in with their own password or a passkey.
4. The Blueprint supplies DATABASE_URL from the internal connection string. The app runs SQL migrations at startup inside a transaction. Check /healthz for an ok response, then open the service URL.

Free Render Postgres expires after 30 days. For lasting data choose a persistent provider or upgrade and arrange backups before expiry. Free web services may take time to wake up.

## Manual deployment or external PostgreSQL

Create one Node web service with build command `npm install && npm run build`, start command `npm start`, health check `/healthz`, and Node 24. Set NODE_ENV to production. Set DATABASE_URL to the internal Render URL for a database in the same region, or your provider's PostgreSQL URL with its required TLS settings. Use a dedicated database with schema creation permissions. Set SOURCE_PASSWORD and GROUP_CODE yourself. If SOURCE_PASSWORD is empty, source access is disabled. Without GROUP_CODE anyone who can visit the site can claim an unregistered name.

The server binds 0.0.0.0 on PORT (default 3000). Render provides RENDER_EXTERNAL_URL. Set APP_ORIGIN to the exact HTTPS origin for a custom domain. Use that one canonical domain for login, passkeys and writes. Register fresh passkeys on the new domain. The worker directory contains the HTTP router imported by server/index.js. No background worker, paid process, build-time database, or filesystem volume is needed.

## Privacy and migration

The sign-in screen shows names and portraits before app login. A standard Render web service has a public URL even when the GitHub repo is private. Use an access gateway if you need to restrict visibility. The source viewer requires a signed-in member plus SOURCE_PASSWORD. Keep all real secrets outside source files.

Existing Cloudflare D1 data does not transfer automatically. If preserving history, keep the old service available, back up the original database and arrange a separate private data migration before accepting writes. Do not reuse session tokens or passkeys. Keep the original profile slot numbers unchanged.

## Local run

Install Node 24 and a local PostgreSQL server. Create an empty database, copy .env.example to .env and fill in your local values. Run `npm ci && npm run build` then `node --env-file=.env server/index.js`. Open http://localhost:3000. Use `npm start` instead if the variables are already exported. Rebuild after editing source. Run `npm test` after building. For the integration suite set TEST_DATABASE_URL to a dedicated disposable PostgreSQL database that permits schema creation.
