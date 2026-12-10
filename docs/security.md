# OtterFind security: threats and mitigations

Five threats, labeled with their STRIDE category. Each mitigation links to the test, config or workflow that
implements it. "Left open" is what we know isn't covered.

## 1. Cross-user access (information disclosure, elevation of privilege)

One signed-in user reads or changes another user's data by guessing an ID.

| Mitigation | Proof |
|---|---|
| Every route needs a token except health, API docs, the building list and the two sign-in routes | [`SecurityConfig.kt`](../api/src/main/kotlin/edu/csumb/otterfind/api/config/SecurityConfig.kt), [test](../api/src/test/kotlin/edu/csumb/otterfind/api/config/SecurityConfigTest.kt#L84) |
| The owner and sender come from the token, never from the request body | [listing test](../api/src/test/kotlin/edu/csumb/otterfind/api/controller/ListingApiTest.kt#L124), [message test](../api/src/test/kotlin/edu/csumb/otterfind/api/controller/MessagingApiTest.kt#L178) |
| Only the poster can change a listing, and only the poster or an admin can delete it (403) | [delete test](../api/src/test/kotlin/edu/csumb/otterfind/api/controller/ListingApiTest.kt#L211), [replace test](../api/src/test/kotlin/edu/csumb/otterfind/api/controller/ListingApiTest.kt) (`you can't replace someone else's listing`) |
| Account routes take the account from the token, so there is no ID to tamper with | [`UserApiTest.kt`](../api/src/test/kotlin/edu/csumb/otterfind/api/controller/UserApiTest.kt) |
| A stranger gets 404 on someone else's conversation and can't send to it | [IDOR test](../api/src/test/kotlin/edu/csumb/otterfind/api/controller/MessagingApiTest.kt#L232) |

Listings are meant to be readable by every signed-in user, so reading them isn't restricted.

## 2. Token theft or replay (spoofing)

Someone forges a token, or reuses a stolen token or authorization code.

| Mitigation | Proof |
|---|---|
| The API signs its own HS256 tokens and rejects a wrong key, wrong issuer or expired token | [tests](../api/src/test/kotlin/edu/csumb/otterfind/api/config/SecurityConfigTest.kt#L95) |
| The API won't start with a missing or short signing secret | [`JwtDecoderTest.kt`](../api/src/test/kotlin/edu/csumb/otterfind/api/config/JwtDecoderTest.kt) |
| Tokens last one hour | [`application.yaml`](../api/src/main/resources/application.yaml) (`app.jwt.ttl`) |
| Browser sign-in uses Authorization Code with PKCE, so a stolen code is useless alone | [GitHub hook test](../app/src/features/auth/useGitHubLogin.test.ts), [Google hook test](../app/src/features/auth/useGoogleLogin.test.ts) |
| Only allowlisted callback URLs are accepted | [`AuthController.kt`](../api/src/main/kotlin/edu/csumb/otterfind/api/controller/AuthController.kt), [test](../api/src/test/kotlin/edu/csumb/otterfind/api/controller/GitHubAuthApiTest.kt#L176) |
| Android keeps the token in SecureStore | [`tokenStore.ts`](../app/src/lib/tokenStore.ts), [test](../app/src/lib/tokenStore.test.ts) |

**Left open:** the web client keeps the token in `localStorage`, so a script injected into the page could read
it. Tokens can't be revoked before they expire.

## 3. Secret leakage (information disclosure)

A client secret, database password or signing key ends up in the repo, the image or the app bundle.

| Mitigation | Proof |
|---|---|
| gitleaks scans the whole history on every pull request | [`ci.yml`, `secrets` job](../.github/workflows/ci.yml#L123) |
| `.env` is ignored by Git | [`.gitignore`](../.gitignore) |
| The image build context is an allowlist, so local files can't be copied into the image | [`api/.dockerignore`](../api/.dockerignore) |
| Client secrets are read only by the API; anything named `EXPO_PUBLIC_*` is public | [`application.yaml`](../api/src/main/resources/application.yaml), [`.env.example`](../.env.example) |
| Test sign-in can't run in production or against a hosted database | [`E2eSupportTest.kt`](../api/src/test/kotlin/edu/csumb/otterfind/api/config/E2eSupportTest.kt), [route absent test](../api/src/test/kotlin/edu/csumb/otterfind/api/config/SecurityConfigTest.kt#L115) |

If a secret does leak, follow [Rotate a secret](runbook.md#rotate-a-secret).

## 4. Vulnerable dependencies (tampering)

A library with a known flaw, or a hijacked release, ships in the API or the app.

| Mitigation | Proof |
|---|---|
| Dependabot opens weekly update PRs for Gradle, npm and GitHub Actions | [`dependabot.yml`](../.github/dependabot.yml) |
| A new release waits seven days before Dependabot proposes it | [`dependabot.yml`](../.github/dependabot.yml) (`cooldown`) |
| Every update PR runs the full CI | [`ci.yml`](../.github/workflows/ci.yml) |
| Updates are reviewed and merged | PRs [#30](https://github.com/CST438OtterFind/OtterFind/pull/30), [#43](https://github.com/CST438OtterFind/OtterFind/pull/43), [#56](https://github.com/CST438OtterFind/OtterFind/pull/56) |

**Left open:** major versions are ignored on purpose and upgraded by hand.

## 5. Destructive admin action (elevation of privilege, repudiation)

Someone gains the admin role, or an admin removes data that can't be recovered.

| Mitigation | Proof |
|---|---|
| Sign-in always creates a `USER`; a `role` sent by the client is ignored | [GitHub test](../api/src/test/kotlin/edu/csumb/otterfind/api/controller/GitHubAuthApiTest.kt#L99), [Google test](../api/src/test/kotlin/edu/csumb/otterfind/api/controller/GoogleAuthApiTest.kt#L87) |
| The database accepts only `USER` or `ADMIN` | [`V3__users.sql`](../api/src/main/resources/db/migration/V3__users.sql) |
| The only admin power is deleting a listing. The role is read from the database on each call, so revoking it takes effect at once | [grant then revoke test](../api/src/test/kotlin/edu/csumb/otterfind/api/controller/ListingApiTest.kt) (`an admin can delete anyone's listing until the role is revoked`) |
| An admin can't rewrite someone else's post | [`ListingApiTest.kt`](../api/src/test/kotlin/edu/csumb/otterfind/api/controller/ListingApiTest.kt) (`even as an admin`) |
| Each admin delete is logged with the admin, the listing and its owner | [`ListingService.kt`](../api/src/main/kotlin/edu/csumb/otterfind/api/service/ListingService.kt) |

**Left open:** deletion is permanent, and nothing but the log records what an admin removed. No route grants the
admin role; it is set in the database ([runbook](runbook.md#grant-or-revoke-admin)).
