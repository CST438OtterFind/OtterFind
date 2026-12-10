# OtterFind - Requirements

[Back to the Project 03 guide](README.md)

**Team:** `p3_s1_group_07 (Group 7)` · **Repo:** `https://github.com/CST438OtterFind/OtterFind` · **Last updated:** `12/2/26`

---

## 1. Users

- **Primary user:** `a CSUMB student or staff member who has lost something on campus (a pet, a laptop, a notebook, keys)
  and wants people who walk past it to be able to tell them exactly where they saw it.`

- **Secondary user:** `A CSUMB student or staff member that finds a lost item can create a report for it
  with any additional details.`

- **Tertiary user:** `An admin that removes any abusive or fake posts/messages.`

## 2. Problem

`With the bustle of school life, it's not unheard of to leave
something behind in a classroom by accident. 
Currently, there are very limited options for a "lost and found" system,
since not everything valuable on your person is able to be tracked.`

## 3. Success measures

Three measurable signals that would show the product works. Each one needs a number and a way to
check it.

| # | Measure                                                                                          | Target                  | How we check it                                                                                                        |
|---|--------------------------------------------------------------------------------------------------|-------------------------|------------------------------------------------------------------------------------------------------------------------|
| S1 | `A new user signs in and posts a lost item with its building and a map pin`                      | `Under 1 minute 30 sec` | `Timed with a visiting student during the onboarding check-in`                                                         |
| S2 | `A user is able to click on a lost item and see its details as well as its location on the map.` | `Under 10 seconds`      | `When clicking on an item, the screen transitions/adds item details to the view without crashing the app.`             |
| S3 | `A user is able to communicate and send a message to someone who has found an item`              | `Under 1 minute`        | `When selecting a report for a lost item, a message function shows up and allows a user to communicate successfully. ` |

## 4. Scope: MVP, vertical slice, and not building

**MVP** is the smallest set of stories that makes *this* product useful. It always includes the
account baseline (sign in with GitHub and Google, update profile, delete account) **plus** the
stories specific to your product.

- **MVP stories:** `PRD-1, PRD-2, PRD-3, PRD-4, PRD-5, PRD-6, PRD-7` (listed in section 5), plus the account baseline: sign in with GitHub and Google, update profile, delete account.
- **Stretch story:** `PRD-8`
- **Vertical slice:** PRD-4: Post a lost item with where it was last seen, then a second user
   finds it and adds a sighting (PRD-7) the owner can see, on web and Android. This is what the Playwright test
   walks and what the demo opens with.
- **Not building (this term):**
  - Anything beyond the CSUMB main campus and East Campus housing.
  - An iOS app (we ship web and Android only).
  - Rewards or payments for returning an item.
  - Ownership verification or claim checks for found items.

## 5. User stories and acceptance criteria

One row per MVP or stretch story. Each GitHub issue links to its story ID (`PRD-3`) and each story has at
least one acceptance criterion in **Given / When / Then** form that someone outside the team could
test.

| ID    | Story                                                                                                                                      | Acceptance criteria                                                                                                                                                                                                                                                                                                                                           |
|-------|--------------------------------------------------------------------------------------------------------------------------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| PRD-1 | As a user, I want to sign in with GitHub or Google, update my profile, and delete my account so that I control my identity on OtterFind.                       | **Given** I am signed out, **when** I choose "Sign in with Google" or "Sign in with GitHub" and approve, **then** I land on the feed with my name shown. **Given** I am signed in, **when** I change my display name and save, **then** the new name shows on my profile and my posts. **Given** I am signed in, **when** I delete my account and confirm, **then** I am signed out and my profile and posts are removed. |
| PRD-2 | As a staff member who found multiple lost items, I want to see a list of reported lost items so I can try and pinpoint who they belong to. | **Given** `I have an account and am signed in`, **when** `I pull up the map or list of lost items`, **then** `I can then find more details on the lost items.`                                                                                                                                                                                          |
| PRD-3 | As someone who found an item with an unknown owner, I want to be able to report a missing item to try and find the owner.                  | **Given** `I have an account and found a missing item`, **when** `I fill out a Report with details`, **then** `the lost item is posted for other users to see.`                                                                                                                                                                                               |
| PRD-4 | As someone who lost something, I want to post it with where I last saw it so that people know what and where to look.                      | **Given** I am signed in, **when** I post "Grey tabby cat" as Lost, category Pet, building "Library", floor 2, a pin on the map and a last-seen time, **then** it appears at the top of the feed with its building and pin. **Given** a title under 4 characters or no building, **when** I submit, **then** I see which field is wrong and nothing is posted. |
| PRD-5 | As someone who wants to help the person who lost the item, I want to be able to find where the item was last seen and go to that place on the map.             | **Given** I am signed in and a lost item "Grey tabby cat" was posted with building "Library" and a map pin, **when** I open the item and tap "Show on map", **then** the map opens centered on that pin with the building and last-seen time shown. **Given** an item has no map pin, **when** I open it, **then** I see its building only and no "Show on map" button. |
| PRD-6 | As someone who lost or found an item, I want to message the other person in the app so that we can arrange to return it without sharing personal contact info. | **Given** I am signed in and viewing someone else's post, **when** I tap "Message" and send "I think I saw your cat by the library", **then** the conversation appears in both users' inboxes with the post linked. **Given** I am the post owner, **when** I reply, **then** the other user sees my reply in the same conversation. **Given** I am viewing my own post, **then** no "Message" button is shown. |
| PRD-7 | As someone who spotted a lost item, I want to add a sighting with where and when I saw it so that the owner knows where it is now.                             | **Given** I am signed in and viewing "Grey tabby cat", **when** I add a sighting with building "Student Center", a map pin and the time, **then** the sighting appears on the item, newest first, and the owner sees it on their post. **Given** I leave the building empty, **when** I submit, **then** I see which field is wrong and nothing is added. |
| PRD-8 | As a CSUMB student or staff member in East Campus housing, I want to drop and view map pins for items lost in East Campus, so that OtterFind covers where I actually live, not just the main campus. | **Given** I am on the campus map, **when** I choose "East Campus", **then** the map moves there and the list shows its streets, parks and other shared places instead of the main campus buildings. **Given** I am signed in and viewing East Campus, **when** I choose "Abrams Drive Park", enter "Red bike helmet" and save the pin, **then** it appears on the home page with that place. **Given** I tap a spot in East Campus with no marker, **when** the pin drops, **then** it is named after the nearest East Campus place. **Given** I am on the map, **when** I tap outside the main campus and East Campus, **then** I see "That spot is off campus" and no pin is dropped. |

## 6. Technical Plan

# Lost and Found ERD

```mermaid
erDiagram
    USER ||--o{ ITEM_LISTING : posts
    ITEM_LISTING ||--o{ CONVERSATION : discusses
    CONVERSATION ||--o{ CONVERSATION_PARTICIPANT : includes
    USER ||--o{ CONVERSATION_PARTICIPANT : joins
    CONVERSATION ||--o{ MESSAGE : contains
    USER ||--o{ MESSAGE : sends

    USER {
        long id PK
        string email
        string display_name
        string role
        datetime created_at
    }

    ITEM_LISTING {
        long id PK
        long owner_id FK
        string category
        string listing_type
        string item_name
        string description
        string image_url
        decimal longitude
        decimal latitude
        string location_label
        string status
        datetime created_at
    }

    CONVERSATION {
        long id PK
        long item_listing_id FK
        datetime created_at
    }

    CONVERSATION_PARTICIPANT {
        long conversation_id PK, FK
        long user_id PK, FK
    }

    MESSAGE {
        long id PK
        long conversation_id FK
        long sender_id FK
        string text
        string image_url
        datetime sent_at
    }
```

# Architecture Sketch
```mermaid
flowchart TB
    subgraph CLIENTS["Clients"]
        direction LR
        WEB["Web client<br/>React Native + Expo"]
        ANDROID["Android client<br/>React Native + Expo"]
    end

    API["Spring Boot REST API"]
    DB[("PostgreSQL database")]

    subgraph PROVIDERS["OAuth providers"]
        direction LR
        GOOGLE["Google OAuth"]
        GITHUB["GitHub OAuth"]
    end

    WEB -->|"HTTPS API requests"| API
    ANDROID -->|"HTTPS API requests"| API
    API -->|"API responses and app session"| WEB
    API -->|"API responses and app session"| ANDROID
    API <-->|"Exchange or validate sign-in"| GOOGLE
    API <-->|"Exchange or validate sign-in"| GITHUB
    WEB <-->|"Sign-in and redirect"| GOOGLE
    WEB <-->|"Sign-in and redirect"| GITHUB
    ANDROID <-->|"Sign-in and redirect"| GOOGLE
    ANDROID <-->|"Sign-in and redirect"| GITHUB
    API <-->|"Read and write app data"| DB
```

### API Routes for the vertical slice
| Method | Route | Purpose |
|---|---|---|
| `POST` | `/api/auth/{provider}/exchange` | Complete sign-in with Google or GitHub and return the app session |
| `GET` | `/api/users/me` | Return the signed-in user |
| `POST` | `/api/uploads` | Upload an item or message photo and return its URL |
| `GET` | `/api/items?listingType=&lat=&lng=&radius=` | Browse listings, optionally filtered by type and location |
| `POST` | `/api/items` | Create a lost or found listing |
| `GET` | `/api/items/{itemId}` | View a listing’s details |
| `POST` | `/api/items/{itemId}/conversations` | Start a conversation about the listing |
| `GET` | `/api/conversations` | List the signed-in user’s conversations |
| `GET` | `/api/conversations/{conversationId}/messages` | Load messages in a conversation |
| `POST` | `/api/conversations/{conversationId}/messages` | Send a message, optionally with an uploaded image URL |
---
### Where is everything hosted?
| Website: Hosted on Render |

| Our API: Springboot Docker Container running on render |

| Android App: Expo application using React Native |

| Database: Supabase |

## 7. Planned versus shipped

As of 2026-12-09, one line per acceptance criterion in section 5. "Met" means the code is on `main` and, where a
test is linked, that test passed in CI.

| Story | Criterion | Result | Evidence or gap | Issues |
|---|---|---|---|---|
| PRD-1 | Sign in with Google or GitHub and land on the feed with my name shown | Met | Sign-in works on web in [Playwright](../app/e2e/github-auth.spec.ts) with the provider stubbed; the feed shows your name ([test](../app/e2e/account.spec.ts)). Android sign-in hasn't been checked with real accounts | [#8](https://github.com/CST438OtterFind/OtterFind/issues/8), [#33](https://github.com/CST438OtterFind/OtterFind/issues/33), [#63](https://github.com/CST438OtterFind/OtterFind/issues/63) |
| PRD-1 | Change my display name | Met | The new name shows on the feed and on your posts. [Playwright](../app/e2e/account.spec.ts), [API test](../api/src/test/kotlin/edu/csumb/otterfind/api/controller/UserApiTest.kt) | [#8](https://github.com/CST438OtterFind/OtterFind/issues/8) |
| PRD-1 | Delete my account and my posts | Met | Removes listings, conversations and messages. [API test](../api/src/test/kotlin/edu/csumb/otterfind/api/controller/UserApiTest.kt) | [#8](https://github.com/CST438OtterFind/OtterFind/issues/8) |
| PRD-2 | See reported lost items and open their details | Met | [Playwright](../app/e2e/listings.spec.ts) | [#51](https://github.com/CST438OtterFind/OtterFind/issues/51), [#62](https://github.com/CST438OtterFind/OtterFind/issues/62) |
| PRD-3 | Report a found item and have others see it | Met | The post form has no description field | [#38](https://github.com/CST438OtterFind/OtterFind/issues/38), [#18](https://github.com/CST438OtterFind/OtterFind/issues/18) |
| PRD-4 | Post a lost item with building, floor, pin and last-seen time | **Partly met** | The form has no last-seen time; the API records the time of posting | [#18](https://github.com/CST438OtterFind/OtterFind/issues/18), [#38](https://github.com/CST438OtterFind/OtterFind/issues/38) |
| PRD-4 | A short title or no building shows which field is wrong | Met | [Playwright](../app/e2e/listings.spec.ts) | [#18](https://github.com/CST438OtterFind/OtterFind/issues/18) |
| PRD-5 | "Show on map" centers on the pin with building and last-seen time | Met | [Playwright](../app/e2e/listings.spec.ts) | [#18](https://github.com/CST438OtterFind/OtterFind/issues/18) |
| PRD-5 | An item with no pin shows its building only | Met | [Playwright](../app/e2e/listings.spec.ts) | [#18](https://github.com/CST438OtterFind/OtterFind/issues/18) |
| PRD-6 | A message appears in both inboxes with the post linked | Met | [API test](../api/src/test/kotlin/edu/csumb/otterfind/api/controller/MessagingApiTest.kt) | [#40](https://github.com/CST438OtterFind/OtterFind/issues/40), [#67](https://github.com/CST438OtterFind/OtterFind/issues/67) |
| PRD-6 | The owner's reply is seen in the same conversation | Met | [API test](../api/src/test/kotlin/edu/csumb/otterfind/api/controller/MessagingApiTest.kt) | [#67](https://github.com/CST438OtterFind/OtterFind/issues/67) |
| PRD-6 | No "Message" button on my own post | Met | [`ListingScreen.tsx`](../app/src/features/listings/ListingScreen.tsx) | [#34](https://github.com/CST438OtterFind/OtterFind/issues/34) |
| PRD-7 | Add a sighting that the owner sees on the post | **Not met** | Not built | no issue |
| PRD-7 | A sighting with no building shows which field is wrong | **Not met** | Not built | no issue |
| PRD-8 | "East Campus" moves the map and lists its places | Met | [Playwright](../app/e2e/map.spec.ts) | [#61](https://github.com/CST438OtterFind/OtterFind/issues/61) |
| PRD-8 | Save a pin in East Campus and see it on the home page | Met | [Playwright](../app/e2e/listings.spec.ts) | [#61](https://github.com/CST438OtterFind/OtterFind/issues/61) |
| PRD-8 | A tap with no marker is named after the nearest place | Met | [Playwright](../app/e2e/map.spec.ts) | [#61](https://github.com/CST438OtterFind/OtterFind/issues/61) |
| PRD-8 | A tap off campus is refused | Met | [Playwright](../app/e2e/map.spec.ts) | [#61](https://github.com/CST438OtterFind/OtterFind/issues/61) |

**The vertical slice is not complete:** posting works, but the second half (PRD-7, a sighting from a second user)
isn't built. Messaging (PRD-6) is how a second user reaches the owner today.

### Change log

| Date    | PR  | What changed and why                 |
|---------|-----|--------------------------------------|
| `10/29` | `1` | Brandon - added PRD, success target, |
| `11/1`  | `2` | Daniel - updated PRD                 |
| `11/2`  | `4` | Daniel - updated PRD                 |
| `11/2`  | `5` | Tony - updated PRD                   |
| `11/2`  | `6` | Rian - updated PRD, added ERD, Mermaid Chart|
| `12/2`  | `58` | Brandon - added PRD-8 (East Campus) as a stretch story |
| `12/9`  | `57` | Brandon - added the planned versus shipped table |
