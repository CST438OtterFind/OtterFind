# OAuth sign-in flow

Implemented: GitHub and Google on web and Android. The native Google implementation has automated
coverage; real-account Android verification is still required. Setup and troubleshooting are in the [runbook](runbook.md#github-oauth-on-android);
provider guidance is in [Appendix I](appendix_i_auth.md).

## GitHub on web and Android

```mermaid
sequenceDiagram
    actor User
    participant App as OtterFind client
    participant Browser
    participant GitHub
    participant API as OtterFind API
    participant DB as Database
    User->>App: Continue with GitHub
    App->>App: Prepare random state and PKCE verifier/challenge
    App->>Browser: Open authorization URL with client ID, state and challenge
    Browser->>GitHub: Sign in and approve read:user / user:email
    alt Web
        GitHub-->>Browser: Redirect to registered HTTPS /auth (localhost for local dev)
        Browser-->>App: AuthSession returns code and state; popup closes
    else Android development build
        GitHub-->>Browser: Redirect to otterfind://auth with code and state
        Browser-->>App: Android opens installed app; AuthSession receives callback
    end
    App->>App: Validate returned state against pending request
    App->>API: POST /auth/github with code, original codeVerifier and redirectUri
    API->>API: Check exact callback allowlist and select matching client credentials
    API->>GitHub: Exchange code with verifier, same callback and server-side secret
    GitHub-->>API: Provider access token
    API->>GitHub: GET /user and /user/emails
    GitHub-->>API: Stable user ID and verified primary email
    API->>DB: Find by provider + provider user ID, or create USER account
    DB-->>API: OtterFind account
    API-->>App: OtterFind JWT and public account profile; Cache-Control: no-store
    App->>App: Save JWT and open feed
    App->>API: Protected requests with Authorization: Bearer app-JWT
```

Android uses a separate GitHub OAuth App. The exact allowlisted `otterfind://auth` callback selects
`GITHUB_ANDROID_CLIENT_ID` and `GITHUB_ANDROID_CLIENT_SECRET`; web callbacks use `GITHUB_CLIENT_ID`
and `GITHUB_CLIENT_SECRET`. Secrets and GitHub access tokens never go to the client. Logging in
through either GitHub client reuses the same OtterFind account by GitHub user ID.

`GitHubLoginProvider` is mounted above the routes so the pending PKCE request and error state survive
navigation to `/auth`. The native callback shows progress or an error and returns home after the JWT
is saved. A callback alone does not authenticate a user. If the app restarts during authorization,
start a fresh attempt. Cancellation or invalid state creates no session.

## Google on web

The web popup, PKCE/state checks and session flow are the same, using Google discovery and
`POST /auth/google`. The API exchanges the code and verifies the Google ID token's signature, issuer,
audience, expiry, subject and verified email before looking up or creating the account. The scopes
are limited to `openid email profile`.

## Google on Android

The button loads `googleNative.ts` only on Android. It configures Google sign-in with the existing
Web client ID, checks Play Services and obtains the ID token from a successful native sign-in.
Cancellation stops the flow. The client sends `{ idToken }` to `POST /auth/google`, without a browser
callback, PKCE verifier, Google access token, or existing app JWT. The API requires exactly one flow
(ID token or the complete web code exchange), and passes the native token to `GoogleIdentityVerifier`.
Signature, issuer, Web audience, expiry, subject and verified-email checks precede account lookup.
The returned OtterFind JWT is saved through the existing session provider and SecureStore adapter,
then the app displays the feed. The Android package and signing SHA-1 are registered in the same
Google Cloud project as the Web client.

## Accounts and sessions

An email already belonging to another provider returns 409 and names the original provider;
accounts are not linked. Both providers issue an OtterFind JWT identifying the saved account and
its role. The client stores it in localStorage on web and SecureStore on Android, then attaches it
to protected requests. The API validates the JWT signature, issuer and expiry, and checks permissions
for the requested operation. Sign-out clears local storage; it does not revoke an already-issued JWT.
