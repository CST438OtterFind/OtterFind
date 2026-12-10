# Runbook

## Run the API locally

1. `cp .env.example .env`
2. Set `APP_JWT_SECRET_BASE64` in `.env`. Generate a value with `openssl rand -base64 32`.
3. `docker compose up --build`

Check it with `curl http://localhost:8080/actuator/health`. Compose always points the API at its own
Postgres container, even if `.env` holds other database values.

To add the test account and test data, use `docker compose -f compose.yaml -f compose.e2e.yml up --build`. Never
set `SPRING_PROFILES_ACTIVE=e2e` on Render. The API refuses to start with that profile and a non-local database.

## GitHub OAuth on Android

Use a separate GitHub **OAuth App** with callback `otterfind://auth`. Keep the web OAuth App's
credentials and callbacks. Configure these in the root `.env` locally:

| Variable | Value |
|---|---|
| `EXPO_PUBLIC_GITHUB_ANDROID_CLIENT_ID` | Android OAuth App client ID, read by Expo |
| `GITHUB_ANDROID_CLIENT_ID` | The same Android client ID, read by the API |
| `GITHUB_ANDROID_CLIENT_SECRET` | Android OAuth App secret; API only |
| `GITHUB_REDIRECT_URIS` | Exact callbacks, comma-separated; include `otterfind://auth` and preserve web callbacks |

Rebuild the API after changing its configuration. If this database has E2E seed history, use:

```bash
docker compose -f compose.yaml -f compose.e2e.yml up -d --build api
```

For a fresh unseeded database, `docker compose up -d --build api` is sufficient. Confirm
`curl http://localhost:8080/actuator/health` returns `UP` before attempting sign-in.
Start an Android emulator and run `npm run android`. Restart Metro after changing public environment
variables. `npx uri-scheme open "otterfind://auth" --android` checks that the installed app handles the
callback; it does not complete a sign-in by itself. Use a development build, not Expo Go.

The emulator's default API URL is `http://10.0.2.2:8080`; `EXPO_PUBLIC_API_URL` overrides it. A physical
phone needs a reachable address, such as the deployed HTTPS API. Verify GitHub sign-in returns to the
feed, repeat sign-in reuses the account, a restart retains the session, and sign-out and cancellation work.
Web and Android GitHub logins identify the same account by GitHub user ID. An email already registered
through Google returns 409 directing the user to Google; providers are not linked.

### API exits after running E2E tests

If the API exits with `Detected applied migration not resolved locally: e2e seed`, the database has
already run the E2E migration, but the current profile does not load it. Start the API using the E2E
Compose command above so Flyway sees the same migration locations. No database reset or Flyway repair
is needed for this recovery. Keep this profile local; do not enable it on Render or against Supabase.

### Android stays on the callback screen

Check API health first. The API must remain running while the app exchanges the code. The shared
`GitHubLoginProvider` preserves the pending PKCE request across navigation; `/auth` displays progress
or an error and returns to the feed after the app JWT is saved in SecureStore. Reload the app after
code changes and start a fresh GitHub sign-in if the previous attempt failed or the app restarted.
See [the auth sequence](auth-sequence.md) for the complete flow.

## Run the tests

The same checks CI runs, so a clean checkout reaches a test run with no extra setup.

```bash
# API: compiles, lints and tests. Needs Docker, because the API tests start Postgres with Testcontainers
cd api && ./gradlew check

# App: from the repo root
npm install            # first time only
npm run typecheck
npm test               # unit tests

npx playwright install chromium                      # first time only
docker compose -f compose.yaml -f compose.e2e.yml up --build   # the stack the e2e tests need
npm run e2e            # in another terminal, against the stack above
```

## First-time setup

Do these in order. Each step needs the one before it.

### 1. Supabase

Supabase hosts the database only. Nothing calls it except the API, over JDBC.

1. Open **Connect**, choose **Session pooler**, and copy the host. It can't be worked out from the region.
2. Note the values for step 3:
   - `DATABASE_URL`: `jdbc:postgresql://<pooler-host>:5432/postgres?sslmode=require`
   - `DATABASE_USER`: `postgres.<project-ref>`
   - `DATABASE_PASSWORD`: the database password
3. Under **Integrations > Data API**, turn off **Enable Data API**. Nothing uses it, and it's a route into
   the tables that skips the API's checks.

Use the session pooler. Render has no outbound IPv6, and Supabase's direct connection is IPv6-only on the free plan.

### 2. Publish the first image

1. Once `.github/workflows/release.yml` is on `main`, the sprint's captain (see `docs/captains.md`) pushes the
   first version tag: `git tag v0.1.0 && git push origin v0.1.0`. The workflow builds the image from
   `api/Dockerfile` and pushes it to GHCR. Its Render step is skipped for now because the hook doesn't exist yet.
2. In the org's **Packages**, open `otterfind-api`, then **Package settings > Change visibility > Public**.
   New packages start private even from a public repo, and Render pulls without credentials. This can't be
   undone, which is fine because the image only holds code that's already public. If GitHub won't allow it,
   check the org's package creation settings.

To publish by hand instead, such as to try Render before the first release, sign in with a personal access
token that has `write:packages`:

```bash
echo "$GHCR_TOKEN" | docker login ghcr.io -u <github-username> --password-stdin
docker build --platform linux/amd64 -t ghcr.io/cst438otterfind/otterfind-api:latest ./api
docker push ghcr.io/cst438otterfind/otterfind-api:latest
```

### 3. Render

In the dashboard, choose **New > Blueprint** and select this repo. Render reads `render.yaml` from the repo root.

The service runs a prebuilt image, so it has no root directory, Dockerfile path or build command. Leave
**Docker Command** blank so the image's own `ENTRYPOINT` starts the API. It needs no pre-deploy command either:
Flyway applies migrations when the API starts.

Render asks for these values once, when the Blueprint is created. Add any variable introduced later in the
service's **Environment** page, because later Blueprint syncs ignore `sync: false` variables.

| Variable | Value |
|---|---|
| `DATABASE_URL`, `DATABASE_USER`, `DATABASE_PASSWORD` | From step 1 |
| `APP_JWT_SECRET_BASE64` | A new `openssl rand -base64 32`, not your local one |
| `APP_JWT_ISSUER` | The service's URL, such as `https://otterfind.onrender.com` |
| `APP_CORS_ORIGINS` | The web client's URL. Until that exists, browsers are refused, but the API still runs |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | The web GitHub OAuth App |
| `GITHUB_ANDROID_CLIENT_ID`, `GITHUB_ANDROID_CLIENT_SECRET` | The separate Android GitHub OAuth App |
| `GITHUB_REDIRECT_URIS` | Registered web callbacks plus `otterfind://auth`, comma-separated |
| `GOOGLE_REDIRECT_URIS` | Registered Google web callbacks, comma-separated |
| `GOOGLE_WEB_CLIENT_ID`, `GOOGLE_WEB_CLIENT_SECRET` | The Google OAuth client |
| `R2_ENDPOINT`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | The R2 bucket |

The web build needs `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_GITHUB_CLIENT_ID`, and
`EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`. Android builds need `EXPO_PUBLIC_GITHUB_ANDROID_CLIENT_ID`;
set `EXPO_PUBLIC_API_URL` to the deployed HTTPS API when testing against Render. Each public client ID
must match its API-side client ID. Rebuild the frontend after public configuration changes and redeploy
the API after changing its credentials or callback allowlists. Client secrets stay on the API.

### 4. Deploy hook

Copy the **Deploy Hook** URL from the service's **Settings** page and save it as a GitHub Actions repository
secret named `RENDER_DEPLOY_HOOK_URL`. Treat it like a password: anyone who has it can trigger a deploy.

## Release

Push a version tag. `release.yml` publishes the image as both that tag and `latest`, then asks Render to deploy
that tag. Render never redeploys on its own when an image changes.

The deploy step only runs if the `RENDER_DEPLOY_HOOK_URL` secret is set. As of 2026-12-09 it isn't, so a release
publishes the image and **production has to be deployed by hand** (next section). Check the release run: a notice
saying "published but not deployed" means nothing changed on Render.

| What | Where |
|---|---|
| API | https://otterfind.onrender.com |
| Web client | https://otterfind-web.onrender.com (its build settings are only in the Render dashboard) |

## Deploy by hand

In the Render dashboard, open the API service and look at **Settings**.

- **It shows an image URL:** change the image tag to the release, such as
  `ghcr.io/cst438otterfind/otterfind-api:v1.0.0`, and choose **Manual Deploy**.
- **It shows a repository and branch:** choose **Manual Deploy > Deploy a specific commit** and give the
  release's commit.

Then wait for `/actuator/health` to answer `UP`.

## Roll back

1. In the Render service, open **Events**, find the last good deploy and choose **Rollback**.
2. Check `curl https://otterfind.onrender.com/actuator/health`.
3. To go forward again, deploy the newer release as in **Deploy by hand**.

A rollback changes the code, not the database. Flyway migrations only go forward. By default Flyway lets an older
build start against a newer schema, but the old code still has to work with it, so read the migrations added since
that release (`api/src/main/resources/db/migration/`) before rolling back past one. To undo a schema change, write
a new migration.

## Rotate a secret

Change the value at its source, put the new one in the service's **Environment** page in Render, redeploy, check
health, then revoke the old one. Never commit a secret, even to remove it later.

| Secret | Make a new one | Effect |
|---|---|---|
| `APP_JWT_SECRET_BASE64` | `openssl rand -base64 32` | Everyone is signed out and signs in again |
| `DATABASE_PASSWORD` | Supabase: reset the database password | The API can't connect until Render has the new value |
| `GITHUB_CLIENT_SECRET`, `GITHUB_ANDROID_CLIENT_SECRET` | The GitHub OAuth App: generate a new client secret | Sign-in fails until Render has it; delete the old one after |
| `GOOGLE_WEB_CLIENT_SECRET` | Google Cloud: the Web client's credentials page | Same as GitHub |
| `R2_SECRET_ACCESS_KEY` | Cloudflare R2: a new API token | None yet; the API doesn't read R2 |
| `RENDER_DEPLOY_HOOK_URL` | Render: regenerate the deploy hook | Update the GitHub Actions secret |

If a secret was committed, rotate it first. Removing it from Git history doesn't make it safe again.

## Logs and health

- **Production:** the Render service's **Logs** page.
- **Local:** `docker compose logs -f api`.
- **Healthy:** `GET /actuator/health` answers 200 with `{"groups":["liveness","readiness"],"status":"UP"}`.

The logs show startup, Flyway migrations, errors with stack traces, and one line per request:

```
requestId=6159cae3-5901-4e9c-882a-75bb9d70d8be method=GET path=/api/items status=200 ms=17
```

The same ID comes back in the `X-Request-Id` response header, so to find your own request, run
`curl -i https://otterfind.onrender.com/actuator/health`, copy the header and search the logs for it.

## Grant or revoke admin

An admin can delete anyone's listing. In Supabase's **SQL Editor**:

```sql
UPDATE users SET role = 'ADMIN' WHERE email = 'person@example.com';  -- grant
UPDATE users SET role = 'USER'  WHERE email = 'person@example.com';  -- revoke
```

It takes effect on the next request; nobody has to sign in again. To show the 403, revoke the role, then delete
someone else's listing (in the web app, copy `app_jwt` from the browser's local storage):

```sh
curl -i -X DELETE -H "Authorization: Bearer $TOKEN" https://otterfind.onrender.com/api/items/<id>
```

## Database unreachable

**What users see** (from reading the code, not rehearsed): pages that load data show a server error with
**Try again**. If the database is down when the API starts, Flyway fails and the API doesn't start at all.

1. `curl -i https://otterfind.onrender.com/actuator/health`. A 503 with `"status":"DOWN"` means the API is up but
   can't reach something it needs.
2. In Supabase, check whether the project is paused (free projects pause after a week idle) and restore it.
3. In Render **Logs**, look for `HikariPool`, `org.postgresql` or `Flyway` errors.
4. Check `DATABASE_URL`, `DATABASE_USER` and `DATABASE_PASSWORD` in Render. The URL must be the **session
   pooler** (see First-time setup). A rotated password is a common cause.
5. "Too many connections": the API keeps at most 5, and the pooler allows 15 per role, so look for another
   client using the same role.
6. Restart or redeploy the service, then repeat step 1.

## Free plan limits

- **Render:** the service sleeps after 15 minutes without traffic. Waking it took about 3 minutes in a local test
  capped at the same 0.1 CPU and 512 MB, so open it well before a demo or a timed check.
- **Supabase:** projects pause after a week of inactivity. Restore a paused project from the dashboard. If the
  API suddenly can't reach the database, check this first.
