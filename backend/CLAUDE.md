# Backend — Environment Variables

### Required

```bash
DATABASE_URL=postgresql://user:password@localhost:5432/travel_life?schema=public
JWT_SECRET=<strong-secret>
JWT_REFRESH_SECRET=<strong-secret>
NOMINATIM_URL=http://localhost:8080
```

Since 6.0.0 both JWT secrets are validated at startup: **at least 32 characters** and not a
well-known placeholder (`changeme`, `secret`, …). The backend exits with `JWT_SECRET is too
weak` rather than starting. Generate them with `openssl rand -base64 48`. Enforced in
development and production; skipped only under `NODE_ENV=test` so fixture secrets keep
working. Changing either secret invalidates all sessions and refresh tokens.

### Recommended

- `OPENROUTESERVICE_API_KEY` - **For accurate road distance calculations (car/bike/walking)**. Without this, distances fall back to straight-line (Haversine) calculations. It is the fallback for trips whose owner has not saved their own key in Settings > Integrations. See [ROUTING_SETUP.md](../docs/guides/ROUTING_SETUP.md)

### Optional

- `OPENWEATHERMAP_API_KEY` - For weather forecasts (today and ahead). Days already over come from Open-Meteo's archive, which needs no key; the server sends it only coordinates and a date
- `OVERPASS_URL` - Overpass API server(s) for the mobile app's nearby food search, comma-separated and tried in order (the one that last worked first). Defaults to the public `overpass-api.de` and `overpass.openstreetmap.fr`. The public servers are shared and are sometimes at capacity or slow (a search can then take 10+ seconds), so point this at a self-hosted Overpass instance for heavy use. Results are cached for 10 minutes per ~110 m cell
- `PLACE_SEARCH_URL` - Nominatim-compatible server used to find a place by name for the mobile food search's "where" (defaults to the public `https://nominatim.openstreetmap.org`, which covers the world; the bundled `NOMINATIM_URL` only holds the regions it was imported with). The public instance asks for an identifying User-Agent and light use: answers are cached for an hour and the per-user limit applies
- `CITY_BACKFILL_ENABLED` - Set to `false` to turn off the background job that fills in the city of places that have none (defaults to on). It parses the saved address first, then reverse geocodes the coordinates one place at a time, at most one request a second, with a generic `TravelLife` User-Agent. Each place is asked once (`locations.city_looked_up_at`); a run does at most 600 lookups and runs 1 minute after start and every 30 minutes, so a big backlog drains over several runs without blocking startup
- `CITY_BACKFILL_URL` - Nominatim-compatible server the city job asks (defaults to `PLACE_SEARCH_URL`, then the public `https://nominatim.openstreetmap.org`, which covers the world; the bundled `NOMINATIM_URL` only holds the regions it was imported with). Point it at your own server to keep coordinates off the public one
- `NEARBY_FOOD_RATE_LIMIT_MAX` - Nearby food searches per user per minute (defaults to `30`)
- `TRAVEL_TIMES_RATE_LIMIT_MAX` - Day travel-time requests per user per minute (defaults to `240`; the trip view asks once per day near the screen)
- `AVIATIONSTACK_API_KEY` - For flight tracking
- `AI_ENABLED` - Enables AI features such as PDF import and AI suggestions (set to `false` to disable; defaults to enabled)
- `LLM_API_KEY` - API key for the LLM provider (powers PDF import and AI suggestions)
- `LLM_BASE_URL` - LLM API base URL (defaults to `https://api.openai.com/v1`)
- `LLM_MODEL` - LLM model name (defaults to `gpt-4o-mini`)
- `LLM_MAX_TOKENS` - Maximum tokens per LLM request (defaults to `2048`)
- `LLM_TIMEOUT_MS` - Per-request LLM timeout in milliseconds (defaults to `300000`, 5 minutes, so self-hosted models like Ollama have time to finish). Stuck PDF imports are only reset after twice this, and at least 10 minutes
- `AI_RATE_LIMIT_MAX` - Maximum AI requests per window (defaults to `20`)
- `AI_RATE_LIMIT_WINDOW_MS` - AI rate limit window in milliseconds (defaults to `3600000`)
- `OIDC_ISSUER_URL`, `OIDC_CLIENT_ID` - Enable OAuth/OIDC single sign-on (works with Google, Authentik, Keycloak, or any OIDC provider). Register `<BASE_URL>/api/auth/oidc/callback` as the redirect URI with the provider. PKCE (S256) is always used
- `OIDC_CLIENT_SECRET` - Client secret for confidential clients; omit for public clients (PKCE-only)
- `OIDC_REDIRECT_URL` - Override the OIDC callback URL (defaults to `<BASE_URL>/api/auth/oidc/callback`)
- `OIDC_SCOPES` - OIDC scopes to request (defaults to `openid profile email`)
- `OIDC_BUTTON_TEXT` - Label for the SSO button on the login page (defaults to `Sign in with SSO`)
- `OIDC_AUTO_PROVISION` - Create accounts automatically on first SSO sign-in (defaults to enabled; set to `false` to require an existing account). `FRONTEND_URL` must point at the app for post-login redirects
- `OIDC_TRUST_EMAIL` - Set to `true` to allow linking to an existing account by email when the IdP omits the `email_verified` claim entirely (e.g. some self-hosted providers). An explicit `email_verified: false` is always rejected. Only enable when you fully control the IdP
- `EXCHANGE_RATE_API_URL` - Base URL for currency conversion rates (defaults to `https://api.frankfurter.dev/v1`). Frankfurter is free and needs no API key, so multi-currency budgets work out of the box; override only to point at a self-hosted instance. Rates are cached per (date, currency pair) in the `exchange_rates` table and never re-fetched, and a lookup that fails leaves the amount unconverted rather than erroring
- `DISABLE_PASSWORD_LOGIN` - Set to `true` for SSO-only mode: password login and registration are refused and hidden from the login page. Ignored unless OIDC is enabled (lockout guard)
- `TRUST_PROXY` - Number of reverse proxies in front of the backend (defaults to `1`, the bundled nginx). Rate limiting reads the client address that many hops back in `X-Forwarded-For`. Use `2` when a TLS proxy or tunnel sits in front of nginx, otherwise every visitor shares one rate-limit bucket; never set it higher than the real number of proxies, or clients can forge their address
- `DISABLE_REGISTRATION` - Set to `true` to close self-service sign-up (`POST /api/auth/register` answers 403 and the login page hides the link). Existing users can still sign in and send invitations, and accepting an invitation still creates an account; SSO provisioning is governed by `OIDC_AUTO_PROVISION`. Recommended for any server reachable from the internet

### Sessions, CORS and cookies

- `JWT_EXPIRES_IN` / `JWT_REFRESH_EXPIRES_IN` - Access and refresh token lifetimes (default `15m` / `7d`)
- `CORS_ORIGIN` - Comma-separated allowed origins (the dev ports 3000 and 5173 are allowed by default; set this for any other front-end origin)
- `COOKIE_SAME_SITE` - `strict` (default), `lax` or `none` for the auth cookies
- `COOKIE_DOMAIN` - Cookie domain, e.g. `.example.com` to share across subdomains (default: host only)
- `INTERNAL_BIND_ADDRESS` - **Compose-level, not read by the backend.** The production/TrueNAS compose files publish the API, database and Nominatim ports on `127.0.0.1` only; set `INTERNAL_BIND_ADDRESS=0.0.0.0` to expose them on the LAN

### Security escape hatches (leave off unless you know why)

- `ALLOW_PRIVATE_INTEGRATION_URLS` - Set to `true` to let Immich/LLM/SMTP URLs point at private-network addresses (always allowed when `NODE_ENV=development`). Off by default so those settings cannot be used to probe the server's own network (SSRF guard in `security/urlValidation.ts` at save time, `security/integrationRequestGuard.ts` on every Immich/LLM request). Only loopback/RFC1918 IP literals, `localhost` and `.local` names qualify (a `.local` name may resolve to a LAN address but never to link-local/cloud metadata); any other DNS name, even one that resolves to a LAN address or starts with `10.`/`192.168.`, is still refused
- `ALLOW_UNSIGNED_BACKUP_RESTORE` - Set to `true` to restore old backup files that carry no HMAC `integrity` signature. Restore once, re-export, then unset

### Rate limits (all optional)

- `TRIP_INVITATION_RATE_LIMIT_MAX` / `TRIP_INVITATION_RATE_LIMIT_WINDOW_MS` - Trip invitations sent or re-sent per user per window (defaults to `20` per hour). Each of these emails the invitee, so the cap keeps the server's mail from being used as a relay
- `TRIP_INVITATION_EMAIL_COOLDOWN_MS` - Minimum time between two invitation emails from the same inviter to the same address, across all their trips (defaults to 10 minutes). Inside it the invitation is still saved but no email goes out; the API answers `emailSent: false` with `emailSkippedReason: "cooldown"`
- `BACKUP_RATE_LIMIT_MAX` / `BACKUP_RATE_LIMIT_WINDOW_MS` - Backup export/restore requests per window (default `5` per hour)
- `EXTERNAL_API_RATE_LIMIT_MAX` / `EXTERNAL_API_RATE_LIMIT_WINDOW_MS` - Calls that fan out to third-party APIs (default `30` per hour)
- `IMPORT_BATCH_RATE_LIMIT_MAX` / `IMPORT_BATCH_RATE_LIMIT_WINDOW_MS` - Import batches per user (default `300` per hour): the Google Maps places import sends 25 places per request and the Google Photos import 10 items, so a large file is dozens of requests. Separate from the external API limit so imports do not use up weather and flight refreshes
- `AI_LINK_SUGGESTION_MAX_ITEMS` - Cap on items sent to the LLM per link-suggestion request (default `25`)

### Web push (VAPID)

`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` enable browser push notifications; they are disabled gracefully when unset. Generate keys with `npx web-push generate-vapid-keys`.

### Scheduled backups

Off unless `BACKUP_SCHEDULE_ENABLED=true`. Writes one JSON backup per user to
`BACKUP_DIR/user-<id>/travel-life-backup-YYYY-MM-DD.json` and prunes old files.

- `BACKUP_DIR` - Target directory (defaults to `./backups`). Mount a volume or NAS path here. Files hold the user's data (passwords and API keys are left out), so protect it like the database
- `BACKUP_CRON` - Schedule (defaults to `0 3 * * *`, nightly at 3am)
- `BACKUP_KEEP_DAILY` - Newest N daily files to keep (defaults to `7`)
- `BACKUP_KEEP_WEEKLY` - Additional one-per-week files kept beyond the daily window (defaults to `4`)

Google Drive backups are separate: each user connects and schedules their own in Settings, with no env vars
beyond `BASE_URL` (the OAuth redirect URI is `<BASE_URL>/api/google-auth/callback`).

### Saved-link email ingest (IMAP)

Forward a link to the ingest mailbox and it lands in your saved-links inbox. The
feature is entirely inert unless `IMAP_USER` and `IMAP_PASSWORD` are both set.

```bash
IMAP_USER=travellifecc@gmail.com
IMAP_PASSWORD=<16-char Gmail App Password, no spaces>
```

- `IMAP_HOST` - IMAP server (defaults to `imap.gmail.com`)
- `IMAP_PORT` - IMAP port (defaults to `993`, TLS)
- `IMAP_USER` - The ingest mailbox address. **Enables the feature together with `IMAP_PASSWORD`**
- `IMAP_PASSWORD` - For Gmail this must be an **App Password**, not the account password. Requires 2-Step Verification on the account, generated at <https://myaccount.google.com/apppasswords>. Also confirm IMAP is enabled under Gmail → Settings → Forwarding and POP/IMAP
- `IMAP_ARCHIVE_FOLDER` - Where processed mail is moved (defaults to `[Gmail]/All Mail`, i.e. Gmail's archive). Processed mail is **moved, not deleted**
- `IMAP_POLL_CRON` - Poll schedule (defaults to `*/5 * * * *`)
- `IMAP_MAX_LINKS` - Max links captured per message (defaults to `20`)

**Sender verification:** a message is only accepted when its `From` matches a
user's account email or one of their trusted addresses (Settings → Link Ingest).
Everything else is recorded as `REJECTED_SENDER` and archived. A `From` header is
forgeable, so treat the mailbox address itself as the secret.
