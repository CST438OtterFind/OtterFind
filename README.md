# OtterFind

Lost and found for the CSUMB campus: post what you lost or found, pin where, and message the person who posted it.

**Live:** [web app](https://otterfind-web.onrender.com) · [API docs](https://otterfind.onrender.com/swagger-ui/index.html)
(the free hosting sleeps, so the first load can take a few minutes).

**Docs:** [PRD](docs/prd.md) · [architecture](docs/architecture.md) · [security](docs/security.md) ·
[runbook](docs/runbook.md) · [demo script](docs/demo.md)

**Running it locally?** Start at [Before you start](#before-you-start).

## GitHub sign-in on web

Register a GitHub **OAuth App** with homepage `http://localhost:8081` and callback
`http://localhost:8081/auth`, following `docs/appendix_i_auth.md`.

In your root `.env`, set `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, and
`EXPO_PUBLIC_GITHUB_CLIENT_ID` (the same public client ID). The secret must only be in
`GITHUB_CLIENT_SECRET`. The API allows the local callback by default; set `GITHUB_REDIRECT_URIS`
to a comma-separated list of exact callbacks when adding a deployed environment.

Start the local API with `docker compose up --build` after filling in the JWT settings in `.env`.
This uses local PostgreSQL. In another terminal at the repository root, run `npm run web` and
open `http://localhost:8081` (use this hostname consistently, rather than `127.0.0.1` or a LAN IP).
Restart Expo after changing public environment variables.

Click **Continue with GitHub** and approve access. The popup returns to `/auth` and closes;
the original window exchanges the code with the API, saves the app JWT, and shows the listings.
Signing out and signing in again should reuse the same account. Cancelled sign-in should leave
you signed out. Both GitHub and Google web sign-in use this session flow.

For a deployed web client, register its HTTPS `/auth` callback on GitHub and add it to
`GITHUB_REDIRECT_URIS` on the API. Also set the API's `APP_CORS_ORIGINS` to allow that web origin,
and supply `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_GITHUB_CLIENT_ID` when building the web app.

## GitHub sign-in on Android

Use a separate GitHub **OAuth App** with callback `otterfind://auth`. Leave the web OAuth App's
callback and credentials in place. Set `EXPO_PUBLIC_GITHUB_ANDROID_CLIENT_ID` and
`GITHUB_ANDROID_CLIENT_ID` to the Android client ID, and set `GITHUB_ANDROID_CLIENT_SECRET`
on the API only. Add `otterfind://auth` to `GITHUB_REDIRECT_URIS`, preserving any web callbacks.
The API selects credentials by the exact allowlisted callback; Android never sends a client secret.

Rebuild the local API with `docker compose up -d --build api`. If this database has already been used
for E2E tests, use `docker compose -f compose.yaml -f compose.e2e.yml up -d --build api` instead
(see [Flyway troubleshooting](docs/runbook.md#api-exits-after-running-e2e-tests)). Start an Android emulator, then
run `npm run android` from the repo root (a development build, not Expo Go). Test the installed
scheme with `npx uri-scheme open "otterfind://auth" --android`. After changing public environment
variables, restart Metro. The Android emulator uses `http://10.0.2.2:8080` for the local API by
default; if `EXPO_PUBLIC_API_URL` is set, it overrides that default. A physical phone needs a
reachable API address, such as the deployed HTTPS API.

Tap **Continue with GitHub**, approve access, and confirm the browser returns to OtterFind and
opens the feed. Check cancellation, sign-out, app restart, and repeat sign-in using the same
GitHub account as web (the user ID should stay the same). The app stores its JWT in SecureStore.
A direct callback with no pending sign-in must not create a session. The app must remain alive
during browser sign-in; if Android closes it, start sign-in again.

For the deployed API, add the Android credentials and callback in Render's environment settings
and redeploy. If GitHub rejects the custom callback, follow the fixed HTTPS bounce-endpoint
fallback in Appendix I §4.4 before changing the authorization and exchange redirect URIs.

## Google sign-in on web

Create a Google Auth platform **Web application** OAuth client. Register JavaScript origin
`http://localhost:8081` and redirect URI `http://localhost:8081/auth`.
Set `GOOGLE_WEB_CLIENT_ID`, `GOOGLE_WEB_CLIENT_SECRET`, and `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`
in the root `.env`; both client-ID values must match. The secret is API-only.
`GOOGLE_REDIRECT_URIS` defaults to the local callback. Restart the API and Expo after configuration changes.

Start the API and web app as above, then click **Continue with Google**. The client requests only
`openid email profile`; the API exchanges the code with PKCE, verifies Google's ID token,
and issues an OtterFind JWT. Returning Google users reuse their account. If the email already
belongs to a GitHub identity, sign-in returns 409 naming GitHub; provider accounts are never linked.
Use a different email to test successful Google account creation.

For deployment, register the HTTPS web `/auth` callback in Google Cloud, add it to the API's
`GOOGLE_REDIRECT_URIS`, and configure `APP_CORS_ORIGINS`. Provide `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`
and `EXPO_PUBLIC_API_URL` at web build time.

## Google sign-in on Android

Register a Google **Android** OAuth client in the same Google Cloud project as the Web client,
using package `edu.csumb.otterfind` and the SHA-1 of the certificate signing the installed build.
After the first `npm run android`, `cd android && ./gradlew signingReport` prints it (the `debug` variant of `app`).
The native library uses the existing `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` as its backend audience;
it must match `GOOGLE_WEB_CLIENT_ID` on the API. The Android client ID and a client secret are not
passed to the native library.

The Google button opens native sign-in after checking Play Services. It sends only the Google ID
token to `POST /auth/google`; the API verifies it, reuses the account rules, and issues the app JWT
stored in SecureStore. Cancellation creates no session; a GitHub email conflict still returns 409.
Rebuild the API and Android development build before manual testing. Use a Google Play-enabled
emulator with a Google account or a suitable physical device. Automated checks cover the native
flow; real-account Android verification is still required after this implementation.

The Expo app lives at the repository root. The Spring Boot API remains in `api/`. The map, the listings and
the app's routes are in `app/`, which shares one install with the root through npm workspaces.

## Before you start

Install these first:

| What | Version | Needed for | Check with |
|---|---|---|---|
| Node.js | 22, the version CI uses | Everything | `node --version` |
| Docker Desktop, running | Docker Compose 2.24 or newer | The API, its database and the API tests | `docker compose version` |
| JDK | 25 exactly | The API tests (`./gradlew check`) | See below |
| Android Studio and JDK 17 | | Only the Android app. See [Android](#android) | |

**JDK 25:** install [Temurin 25](https://adoptium.net/temurin/releases/?version=25). The API is built for Java 25
and won't use another version. Gradle finds an installed JDK 25 by itself, even when `JAVA_HOME` points at
the JDK 17 that the Android build uses, so you can keep both. On macOS, `/usr/libexec/java_home -V` lists every
JDK you have.

**On Windows,** use `copy` where these steps say `cp`, `.\gradlew.bat` where they say `./gradlew`, and run
`openssl` in Git Bash.

## Quick start: the API and the web app

1. Clone the repo:

   ```sh
   git clone https://github.com/CST438OtterFind/OtterFind.git
   cd OtterFind
   ```

2. Make your `.env`, then generate a secret and paste it into `.env` as the value of
   `APP_JWT_SECRET_BASE64`. The API won't start without it.

   ```sh
   cp .env.example .env
   openssl rand -base64 32
   ```

3. Start the API and its own Postgres. The first build takes a few minutes.

   ```sh
   docker compose up --build
   ```

4. In a second terminal, check that the API is up:

   ```sh
   curl http://localhost:8080/actuator/health   # shows "status":"UP"
   curl http://localhost:8080/api/buildings     # a list of campus buildings
   ```

5. Install the app's dependencies and start the web app, then open http://localhost:8081.
   **View campus map** shows the buildings from the API.

   ```sh
   npm install
   npm run web
   ```

To stop the API, press Ctrl+C in its terminal, or run `docker compose down`. Add `-v` to delete the local
database too.

## Try it with the test account

Listings need a signed-in user. Without OAuth apps of your own, a local stack can use a seeded test account:

```sh
cp .env.example .env     # first time only, then set APP_JWT_SECRET_BASE64 as the file says
docker compose -f compose.yaml -f compose.e2e.yml up --build
```

In another terminal:

```sh
EXPO_PUBLIC_TEST_ACCOUNT=true npm run web
```

Choose **Use test account**. You'll see seven seeded listings, and any pin you save goes to your local
Postgres. The test-token endpoint is only enabled under `compose.e2e.yml`, so it cannot be used on the
deployed API. On a fresh database, plain `docker compose up` starts without the test seed. After E2E
seeding, keep using the E2E Compose configuration with that database; switching back can fail Flyway
validation because the seed migration is no longer loaded. See the [runbook](docs/runbook.md#api-exits-after-running-e2e-tests).

## Run the tests

From the repo root:

```sh
cd api && ./gradlew check && cd ..   # API tests, detekt and the coverage floor. Needs Docker and JDK 25
npm run typecheck
npm run test:coverage                # Client logic

npx playwright install chromium      # first time only
npm run e2e                          # Needs the compose.e2e.yml stack above running
```

## Run the app

### Web

```sh
npm start
```

Press `w` to open the app in your browser, or run `npm run web` instead. The map loads its buildings from the
API, so start the API first (quick start, step 3).

Google and GitHub sign-in are connected on web; GitHub also works in the Android development build.
Google Android sign-in uses the native Google library. **View campus map** opens the map,
and once you're signed in, **Messages** in the header opens your conversations. To start one, open a listing
someone else posted and choose **Message**. With the test account, the inbox already has one conversation.
Replies show up on their own: an open conversation checks every 4 seconds, the inbox every 5, and the home page's badge every 10.
A number beside **Messages** counts conversations with unread messages, and unread conversations are bold
in the inbox. With the test account, the seeded conversation starts with one unread message.

### Android

On Android the app runs as a **development build**: your own build of OtterFind with its native
setup included. Expo Go won't work, because sign-in needs the app's own `otterfind://` link scheme
and native Google Sign-In, which Expo Go can't provide (see `docs/appendix_i_auth.md`, section 5).

**One-time setup** (macOS shown; Windows steps are in Expo's
[environment guide](https://docs.expo.dev/get-started/set-up-your-environment/?platform=android&device=simulated&mode=development-build&buildEnv=local)):

1. Install JDK 17 with `brew install --cask zulu@17`, then add this line to your shell profile:
   `~/.zshrc` if your terminal uses zsh (the macOS default), or `~/.bash_profile` if it uses bash
   (run `echo $SHELL` to check). This is separate from the JDK 25 the API tests need, so keep both.

   ```sh
   export JAVA_HOME=/Library/Java/JavaVirtualMachines/zulu-17.jdk/Contents/Home
   ```

2. Install Android Studio. Under Settings → Languages & Frameworks → Android SDK, check
   **Android SDK Platform 36** on the SDK Platforms tab, and **Android SDK Build-Tools** and
   **Android Emulator** on the SDK Tools tab.
3. Add these lines to the same profile file, open a new terminal, and check that `adb --version`
   and `emulator -list-avds` both work:

   ```sh
   export ANDROID_HOME=$HOME/Library/Android/sdk
   export PATH=$PATH:$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools
   ```

4. In Android Studio, open More Actions → Virtual Device Manager, create a device from a recent
   Pixel, and start it.

**Build and run** with the emulator running:

```sh
npm run android
```

The first build takes 5 to 15 minutes. After that, `npm start` and pressing `a` opens the build
that's already installed, and JavaScript changes reload instantly.

If the build fails with `SDK location not found`, or says `spawn emulator ENOENT`, that terminal
can't see `ANDROID_HOME`. Redo step 3 and open a new terminal. Run `npm run android` again only
after changing `app.json` or adding a package with native code.

The build creates an `android/` folder. Git ignores it, so don't commit it; it's regenerated from
`app.json`.

**On a physical phone,** turn on USB debugging, plug the phone in, and run
`npx expo run:android --device`. On the emulator the app reaches the API on your computer by itself. On a
physical phone, set `EXPO_PUBLIC_API_URL` in `.env` to your computer's LAN address, as `.env.example` explains.

## Editors, Linux and Windows

**Editor.** None is required for the API or the web app. Android Studio is needed only to build the Android app (it
provides the SDK and emulator). IntelliJ IDEA works for the API: open `api/` as a Gradle project and set the
Gradle JVM to 25. No extra plugins are needed.

**Linux.** There's no interpreter to pick in an IDE; the project needs Node.js 22, JDK 25 and Docker Engine with the
Compose plugin. Check them with:

```sh
node --version                         # v22
docker compose version                 # 2.24 or newer, without sudo
cd api && ./gradlew -q javaToolchains  # the list includes a JDK 25
```

For Android, also install JDK 17 and Android Studio, enable KVM for the emulator, and set
`ANDROID_HOME=$HOME/Android/Sdk`. On Debian or Ubuntu, `npx playwright install --with-deps chromium` also installs
the browser's system libraries.

**Windows.** CI runs on Linux only, so Windows is best effort. Run Docker Desktop, use `copy` for `cp` and
`.\gradlew.bat` for `./gradlew`, and run `openssl` in Git Bash. Where these steps set a variable in front of a
command, PowerShell needs it on its own first:

```powershell
$env:EXPO_PUBLIC_TEST_ACCOUNT = "true"; npm run web
```

For Android, `ANDROID_HOME` is usually `%LOCALAPPDATA%\Android\Sdk`.
