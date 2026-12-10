# Sprint 4 retro (2026-11-27 to 2026-12-09)

Written 2026-12-09, the last day of the sprint, from GitHub issues, pull requests and releases.
**Captain:** Brandon. **Deputy:** Daniel. **Releases:** `v4.0.0`, `v4.0.1` (the rotation named `v1.0.0`).

## Planned versus done

3 issues in the milestone, all done. Sizes weren't recorded.

| Done | Also done, outside the milestone |
|---|---|
| #61 East Campus map, #62 listing tests, #67 saved conversations | #63 Google sign-in on web |

7 pull requests merged by 12-09 (#43, #56, #58, #64, #65, #66, #70).

Added on the last evening, in a follow-up pull request: profile update and account deletion (PRD-1), admin
delete, listing edit and pagination in the API, and a log line per request.

## Not done

- PRD-7 sightings, which is half of the vertical slice. It never had an issue.
- Still open: #8, #12, #16, #26, #28, #34, #46, #48, #49, #50, #55 and #60.

## What the history shows

- Every merge went through the captain.
- Releases published an image but never deployed it, because the deploy hook secret was never set. Production
  was updated by hand.
- Stories were closed out against the milestone while the PRD's own list was never checked against it.

## One change for the next sprint

Proposed: open one issue per PRD story at the start, so a missing story is visible on the board.
