# Demo script

Runs against production, from fresh accounts created live, on web and Android. Never from localhost or a recording.

| What | Where |
|---|---|
| Web | https://otterfind-web.onrender.com |
| API | https://otterfind.onrender.com (Swagger UI at `/swagger-ui/index.html`) |

## Before class

- [ ] Open `https://otterfind.onrender.com/actuator/health` 15 minutes early. A sleeping service can take minutes
      to answer.
- [ ] The latest release is deployed ([runbook](runbook.md#deploy-by-hand)).
- [ ] Android development build installed, built with `EXPO_PUBLIC_API_URL=https://otterfind.onrender.com`.
- [ ] Two accounts that have never signed in to OtterFind, with **different** emails: one GitHub (web), one
      Google (Android).
- [ ] Rehearse once with other accounts, including both sign-ins on Android.

## Walkthrough

| Step | Who | Do | Shows |
|---|---|---|---|
| 1 | Web | **Continue with GitHub** | PRD-1: new account, listings feed |
| 2 | Web | **Whole map**, tap near the Library, enter "Grey tabby cat", Lost, Pet, floor 2, **Save pin** | PRD-4 |
| 3 | Web | Back to the feed: the post is at the top. Open it, then **Show on map** | PRD-2, PRD-5 |
| 4 | Android | **Continue with Google**, open "Grey tabby cat" | PRD-1, PRD-2 |
| 5 | Android | **Message**: "I think I saw your cat by the library" | PRD-6 |
| 6 | Web | **Messages**: open the conversation and reply. Android sees the reply | PRD-6 |
| 7 | Web | **East Campus**, drop a pin on a park, save a found item | PRD-3, PRD-8 |
| 8 | Android | Open the cat: there is no **Delete** button | Ownership |
| 9 | Web | Open **Signed in as ... · Account**, change the display name, go back: the new name shows | PRD-1 |
| 10 | Android | **Account > Delete account > Yes**: back to the sign-in page | PRD-1, account deletion |
| 11 | Web | Delete both demo listings, **Sign out** | Cleanup |

PRD-7 (sightings) isn't built, so the walkthrough hands over to messaging after step 3.

## Closing slide

Use the [planned versus shipped table](prd.md#7-planned-versus-shipped), one line per acceptance criterion, with
its issue links.
