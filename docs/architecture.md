# OtterFind architecture

C4 levels 1 and 2. Decisions behind it are in [`adr/`](adr/).

## Level 1: system context

```mermaid
flowchart TB
    USER["CSUMB student<br/>or staff member<br/>(lost or found<br/>something)"]
    SYSTEM["OtterFind<br/>campus lost<br/>and found"]
    GITHUB["GitHub OAuth"]
    GOOGLE["Google OAuth"]
    TILES["OpenFreeMap<br/>map tiles"]

    USER -->|"posts, browses, messages<br/>(web and Android)"| SYSTEM
    SYSTEM -->|"verifies sign-in"| GITHUB
    SYSTEM -->|"verifies sign-in"| GOOGLE
    SYSTEM -->|"loads the campus map"| TILES
```

## Level 2: containers

```mermaid
flowchart TB
    subgraph CLIENTS["Clients: one Expo (React Native) codebase"]
        WEB["Web client<br/>static site on<br/>Render"]
        ANDROID["Android app<br/>development<br/>build"]
    end
    API["REST API<br/>Spring Boot,<br/>Kotlin<br/>Docker image<br/>on Render"]
    DB[("PostgreSQL<br/>hosted by<br/>Supabase")]
    GITHUB["GitHub OAuth"]
    GOOGLE["Google OAuth"]
    TILES["OpenFreeMap<br/>tiles"]

    WEB -->|"HTTPS JSON, bearer token"| API
    ANDROID -->|"HTTPS JSON, bearer token"| API
    WEB -->|"sign-in redirect (code + PKCE)"| GITHUB
    WEB -->|"sign-in redirect (code + PKCE)"| GOOGLE
    ANDROID -->|"sign-in redirect (code + PKCE)"| GITHUB
    ANDROID -->|"native sign-in (ID token)"| GOOGLE
    API -->|"exchanges the code"| GITHUB
    API -->|"exchanges the code or verifies the ID token"| GOOGLE
    API -->|"JDBC; Flyway migrations at startup"| DB
    WEB --> TILES
    ANDROID --> TILES
```

| Container | Code | Notes |
|---|---|---|
| Web client | `App.tsx`, `app/` | https://otterfind-web.onrender.com |
| Android app | the same code, `app.json` | Not Expo Go: sign-in needs the app's own link scheme and native Google Sign-In |
| API | `api/` | https://otterfind.onrender.com; image published to GHCR by [`release.yml`](../.github/workflows/release.yml) |
| Database | `api/src/main/resources/db/migration/` | Only the API connects to it. Supabase's Data API is off |

## How sign-in works

The API is an OAuth2 resource server for **its own** tokens. Clients send the provider's authorization code (or,
for Google on Android, an ID token) to the API. The API checks it with the provider, applies the account rules,
and returns a one-hour HS256 token. Client secrets never leave the API. Details: [`auth-sequence.md`](auth-sequence.md).

## API routes

The contract is [`openapi.yaml`](openapi.yaml); Swagger UI is at `/swagger-ui/index.html` on the API.

| Routes | Who |
|---|---|
| `POST /auth/github`, `POST /auth/google` | anyone |
| `GET /api/buildings` | anyone |
| `GET` (paginated), `POST /api/items`; `GET /api/items/{itemId}` | signed in |
| `PUT /api/items/{itemId}` | the poster |
| `DELETE /api/items/{itemId}` | the poster or an admin |
| `GET`, `PATCH`, `DELETE /api/users/me` | the signed-in user, for their own account |
| `POST /api/items/{itemId}/conversations` | signed in, not the poster |
| `GET /api/conversations`, `GET /api/conversations/{id}`, `GET`, `POST /api/conversations/{id}/messages` | the two participants |

`POST /test/token` exists only under the `e2e` profile, which refuses to start in production
([ADR 0001](adr/0001-e2e-test-sign-in.md)).
