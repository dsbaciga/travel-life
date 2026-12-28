<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="branding/logo/png/travel-life-logo-horizontal-on-dark.png">
    <img src="branding/logo/png/travel-life-logo-horizontal.png" alt="Travel Life" width="420">
  </picture>
</p>

<p align="center">
  Plan your trips, use the plan while you're away, and keep the story afterwards. Self-hosted, with an Android companion app.
</p>

<p align="center">
  <a href="https://github.com/dsbaciga/travel-life/releases/latest"><img src="https://img.shields.io/github/v/release/dsbaciga/travel-life?label=latest%20release" alt="Latest release"></a>
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#set-up-integrations">Integrations</a> ·
  <a href="#check-your-version">Check your version</a> ·
  <a href="#android-companion-app">Android app</a> ·
  <a href="docs/user-guide/README.md">User guide</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

## What it does

Travel Life keeps everything about a trip in one place on a server you run. The data and photos stay with you.

- **Plan.** Build the trip day by day with activities, flights and other transport, stays, places, checklists and a budget. Drag plans between days, or import a booking from a PDF.
- **Go.** See today's plan, get directions, track flights and log expenses. The web app installs to your home screen, and the Android app works without a signal.
- **Relive.** Add photos and albums, keep a journal, replay the route on a map, and look back with Memories and Year in Review.
- **Share.** Invite people to a trip, publish a read-only page, print the itinerary, or subscribe to your trips from your calendar app.

The [User Guide](docs/user-guide/README.md) covers every feature.

## Install

You need:

- A computer or server with [Docker](https://docs.docker.com/get-docker/), Docker Compose and Git
- A domain name with HTTPS, unless you only use it on the same computer

> **Why HTTPS?** The production build keeps you signed in with secure cookies, and browsers only accept those over HTTPS or on `localhost`. Over plain `http://` from another computer, your sign-in won't stick. The Android app can use plain `http://`, but only to a server on your own network.

On TrueNAS, or if you'd rather run the prebuilt images, follow [TrueNAS Deployment](DEPLOYMENT.md#truenas-deployment) instead.

### 1. Get the code

This downloads the app and switches to the latest release:

```bash
git clone https://github.com/dsbaciga/travel-life.git
cd travel-life
git checkout $(git describe --tags --abbrev=0)
```

### 2. Create your settings file

```bash
cp .env.production.example .env.production
```

Open `.env.production` and set these:

| Variable | What to enter |
| -------- | ------------- |
| `DB_PASSWORD` | A password for the database. Use letters and numbers only, for example from `openssl rand -hex 24` |
| `JWT_SECRET` | The output of `openssl rand -base64 48` |
| `JWT_REFRESH_SECRET` | The same command run again. It must differ from `JWT_SECRET` |
| `BASE_URL` | The address you'll open the app at, such as `https://travel.example.com` |
| `FRONTEND_URL` | The same address |
| `TRUST_PROXY` | `2` if an HTTPS proxy or tunnel sits in front of the app, which is the usual setup |

Trying it on your own computer? Use `http://localhost` for both addresses and leave `TRUST_PROXY` alone.

### 3. Start it

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build db backend frontend
```

The first build takes a few minutes. The database is set up automatically when the backend starts.

This leaves out the optional Nominatim container. It only fills in opening hours when you save a place, and its first start imports a large US map file that can take 1 to 2 hours. To include it, run the same command without `db backend frontend` at the end. You can [pick another region](DEPLOYMENT.md#geocoding-nominatim) first.

### 4. Put HTTPS in front

The app listens on port 80, or whatever you set as `FRONTEND_PORT`. Point your reverse proxy or tunnel at that one port. With Caddy on the same server, set `FRONTEND_PORT=8081` so Caddy can use port 80, then:

```caddyfile
travel.example.com {
    reverse_proxy localhost:8081
}
```

See the [HTTPS guide](docs/guides/HTTPS_SETUP.md) for nginx and other options.

### 5. Create your account

1. Open your address and register.
2. If other people can reach the server, set `DISABLE_REGISTRATION=true` in `.env.production` and run the command from step 3 again. You can still invite people.

### Update to a new version

Back up first. See [Backup and Recovery](DEPLOYMENT.md#backup-and-recovery), and read the upgrade notes in the [changelog](CHANGELOG.md) for each version you're passing.

```bash
git fetch --tags
git checkout vX.Y.Z
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build db backend frontend
```

Replace `vX.Y.Z` with a version from the [releases page](https://github.com/dsbaciga/travel-life/releases). Database changes are applied when the backend starts.

If something doesn't start, check `docker logs travel-life-backend` and the [troubleshooting section](DEPLOYMENT.md#troubleshooting).

## Set up integrations

Every integration is optional. The app works without them, and you can add them later. There are two places to set them up:

- **In the app**, under **Settings > Integrations**. These apply to your account only.
- **On the server**, in `.env.production`. These apply to everyone. Run the command from [step 3](#3-start-it) again after a change.

When you can use both, your own setting wins over the server's.

| Integration | What it adds | In the app | On the server |
| ----------- | ------------ | ---------- | ------------- |
| [Immich](https://immich.app/) | Add photos from your Immich library without uploading them again | **Immich** | Not available |
| [OpenWeatherMap](https://openweathermap.org/api) | Forecasts. Past weather works without a key | **Weather** | `OPENWEATHERMAP_API_KEY` |
| [Aviationstack](https://aviationstack.com/) | Flight status, gate, terminal and baggage claim | **Aviationstack** | `AVIATIONSTACK_API_KEY` |
| [OpenRouteService](https://openrouteservice.org/dev/#/signup) | Road distances for driving, cycling and walking. Without it you get straight-line distances | **OpenRouteService** | `OPENROUTESERVICE_API_KEY` |
| AI | PDF booking import, suggestions and journal summaries | **AI (LLM)** | `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL` |
| Email (SMTP) | Sends trip invitations. Without it you share the link yourself | **Email (SMTP)** | `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD` |
| Calendar feed | Your trips in Google Calendar, Apple Calendar or Outlook | **Calendar feed** | Nothing to set |
| Link ingest | Forward an email with a link and it lands in your Inbox | **Link ingest**, for trusted senders | `IMAP_USER`, `IMAP_PASSWORD` |
| Push notifications | Trip reminders and flight changes in your browser | **Push notifications**, on each device | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` |
| Single sign-on | Sign in with Google, Authentik, Keycloak, Pocket ID or another OIDC provider | Not available | `OIDC_ISSUER_URL`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` |
| [CARTO](https://carto.com/basemaps/apikey) | Light and dark map styles instead of the standard OpenStreetMap one | Not available | `VITE_CARTO_API_KEY` |

### Notes for setup

- **Immich.** Create an API key in Immich under Account Settings > API Keys. Enter the address with `/api` on the end, like `https://immich.example.com/api`.
- **Immich, AI or email servers on your home network.** Private addresses are blocked by default. Set `ALLOW_PRIVATE_INTEGRATION_URLS=true` on the server, then use an IP address or a `.local` name. Other names that point to a private address are still refused.
- **AI.** Any OpenAI-compatible service works, including OpenAI, OpenRouter and Ollama. The address must end in `/v1`. If you set up Ollama on the server, give `LLM_API_KEY` any value, because an empty key counts as not set up. Set `AI_ENABLED=false` to turn AI off for everyone.
- **Link ingest.** Gmail needs an [App Password](https://myaccount.google.com/apppasswords), not your normal password.
- **Push notifications.** Create the keys with `npx web-push generate-vapid-keys`. `VAPID_SUBJECT` is a contact address like `mailto:you@example.com`.
- **Single sign-on.** Register `<BASE_URL>/api/auth/oidc/callback` as the redirect address with your provider. Leave out the secret for a public client.
- **TrueNAS.** The TrueNAS compose files don't pass on the AI, SMTP, push, single sign-on or `ALLOW_PRIVATE_INTEGRATION_URLS` variables. Add the ones you need to the backend's `environment:` block.

[Environment Configuration](DEPLOYMENT.md#environment-configuration) lists every server setting with its default.

## Check your version

**Website and server.** Open **Settings** and scroll to the bottom of any tab. You'll see a line like:

```text
Frontend 9.1.2 · Backend 9.1.2
```

The two numbers should match. If they don't, reload the page, since your browser may still have the old version. If they still differ, one of the containers wasn't updated.

You can also ask the server without signing in, at `https://travel.example.com/api/version`.

**Android app.** On your phone, open Android's **Settings > Apps > Travel Life**. The version is usually at the bottom of that page.

**Is it the latest?** Compare it with the [latest release](https://github.com/dsbaciga/travel-life/releases/latest). The [changelog](CHANGELOG.md) says what changed in each one.

If you build from `main` instead of a release, the app shows the last release number even though it has newer code. Run `git describe --tags` in the project folder to see exactly where you are.

## Android companion app

The companion app keeps your trips on your phone, so you can check and edit the plan with no signal. Changes sync when you're back online. It also has a Next Up widget, receipt scanning, route recording, nearby food search and a parking reminder.

It connects to your own Travel Life server, so set that up first. There is no iPhone app, but you can add the website to your home screen from Safari.

### Install the app

You need Android 7 or newer, and a server your phone can reach.

1. On your phone, open the [latest release](https://github.com/dsbaciga/travel-life/releases/latest).
2. Under **Assets**, download `travel-life-X.Y.Z.apk`.
3. Open the file. If Android asks, allow your browser to install apps.

To update, install the newer APK over the old one. You stay signed in. Keep the app and the server on the same version where you can.

### Link it to your server

The quickest way is to scan a code:

1. On your computer, sign in to Travel Life and go to **Settings > Integrations > Mobile app**.
2. Click **Pair mobile app** to show a QR code.
3. On your phone, open Travel Life, tap **Scan QR code** and allow the camera.
4. Point it at the code. This sets the server address and signs you in.

The code works once and expires after 5 minutes. Treat it like a password, because anyone who scans it is signed in as you.

To connect without scanning, enter your server address in the app (like `travel.example.com`) and tap **Connect**. Then sign in with your email and password, or with single sign-on if your server uses it.

### If it won't connect

- **Check the address under the QR code.** It comes from `BASE_URL`, so your phone has to be able to open it. `localhost` won't work from a phone.
- **Open that address in your phone's browser.** If it doesn't load there, the app can't reach it either. Check your Wi-Fi, VPN and certificate.
- **No HTTPS?** The app accepts `http://` only for a server on your own network, like `http://192.168.1.5:5000`. Type the `http://`, or the app assumes `https://`. This needs an app version after 9.1.2.
- **Code expired?** Click **Generate new code** and scan again.

To switch servers, sign out in the app's settings and link it again. Sync first, because signing out removes any changes that haven't uploaded.

To build the app yourself, see [mobile/README.md](mobile/README.md).

## Browser extension

A Chrome extension saves pages and links to your Inbox or to a trip as you find them. Load it
from the `extension` folder; see [its README](extension/README.md).

## Development

Travel Life uses React, Vite and Tailwind on the front, Express, Prisma and PostgreSQL with PostGIS on the back, and Expo for the Android app. You need Docker and Node.js 26.

Put a `JWT_SECRET` and a `JWT_REFRESH_SECRET` in a `.env` file in the project folder (32 characters or more, and different from each other), then run:

```bash
docker compose up -d db backend frontend
docker exec -it travel-life-backend npx prisma migrate dev
```

The website is at <http://localhost:3000> and the API is at <http://localhost:5000>.

| Topic | Document |
| ----- | -------- |
| All documentation | [docs/README.md](docs/README.md) |
| Everyday tasks | [Development Workflows](docs/guides/DEVELOPMENT_WORKFLOWS.md) |
| Code style and patterns | [Code Conventions](docs/architecture/CODE_CONVENTIONS.md) |
| Tests | [Testing Guide](docs/guides/TESTING_GUIDE.md) |
| API | [API Reference](docs/api/README.md) |
| Publishing a release | [Build and Push](docs/guides/BUILD_AND_PUSH.md) |

To contribute, create a branch, make and test your change, and open a pull request.

## Help

Found a bug or want a feature? Open an [issue](https://github.com/dsbaciga/travel-life/issues) and include your version number.

## License

[MIT](LICENSE)
