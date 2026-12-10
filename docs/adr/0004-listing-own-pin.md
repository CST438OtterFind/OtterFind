# ADR-0004: A listing carries its own pin

[Back to the Project 03 guide](../README.md#design-and-documentation)

**Status:** Accepted
**Date:** 2026-11-17 (the decision). Recorded 2026-12-09 from the PR history.
**Deciders:** Brandon Calvario (@bcalvario-csumb), author of #44
**Supersedes:** [ADR-0003](0003-listing-position-from-building.md)
**Related PR(s):** [#44](https://github.com/CST438OtterFind/OtterFind/pull/44)

---

## Context

PRD-4 asks for a pin where the item was last seen, and PRD-5 asks the map to open on that pin. Coordinates
copied from a building (ADR-0003) put every item in a building on the same point and can't mark an outdoor spot.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| Keep copying the building's coordinates | No change | Doesn't meet PRD-4 or PRD-5 |
| Optional latitude and longitude on the listing, plus a required building | Exact spot, and still a readable place name | The API must reject bad and off-campus coordinates |
| A separate pins table | Several positions per item | More joins for one position; sightings can carry their own later |

## Decision

A listing has a required building and an optional latitude and longitude of its own. The API accepts a pin only
if both are present and inside the campus bounds.

## Consequences

- **Good:** the app can drop a pin anywhere on campus, and "Show on map" centers on it.
- **Good:** a direct API call can't save an off-campus pin
  ([`ListingApiTest`](../../api/src/test/kotlin/edu/csumb/otterfind/api/controller/ListingApiTest.kt#L166)).
- **Bad:** the campus bounds live in two places, `app/src/features/map/campus.ts` and `CampusBounds.kt`, and
  have to be changed together.
