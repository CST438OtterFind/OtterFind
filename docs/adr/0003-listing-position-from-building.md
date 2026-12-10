# ADR-0003: A listing takes its map position from its building

[Back to the Project 03 guide](../README.md#design-and-documentation)

**Status:** Superseded by [ADR-0004](0004-listing-own-pin.md)
**Date:** 2026-11-12 (the decision). Recorded 2026-12-09 from the PR history.
**Deciders:** Daniel Martinez (@dmtz3471), author of #39
**Supersedes:** none
**Related PR(s):** [#39](https://github.com/CST438OtterFind/OtterFind/pull/39)

---

## Context

Listings needed a place so they could be described and shown on the campus map. The `buildings` table already
held a latitude and longitude for each campus building.

## Options considered

No options were written down at the time. This comparison was made while recording the decision.

| Option | Pros | Cons |
|---|---|---|
| Copy the building's coordinates to the listing | Nothing for the user to place; every listing is on campus by definition | Every item in one building sits on the same point; outdoor spots can't be marked |
| Let the user place a pin on each listing | Exact spot | The API has to validate coordinates; the app needs a map in the form |

## Decision

A listing request names a building, and the API copies that building's coordinates onto the listing.

## Consequences

- **Good:** a small API and form.
- **Bad:** "where I last saw it" can only be as precise as a building, which falls short of PRD-4 and PRD-5.
