# ADR-0002: Deploy the API as a prebuilt image on version tags

[Back to the Project 03 guide](../README.md#design-and-documentation)

**Status:** Accepted
**Date:** 2026-11-02 (the decision). Recorded 2026-11-28.
**Deciders:** Brandon Calvario (@bcalvario-csumb)
**Supersedes:** none
**Related PR(s):** the PR that added `render.yaml` and `.github/workflows/release.yml` (commit `9939761`)

---

**Implementation status (2026-12-09):** not yet in effect. The `RENDER_DEPLOY_HOOK_URL` secret isn't set, so no
release has deployed: each one published its image to GHCR, and production has been deployed by hand
([runbook](../runbook.md#deploy-by-hand)).

## Context

The API has to run on Render's free plan, backed by a Supabase Postgres. Render can either build the
service from the repo itself or run a prebuilt container image. Two open issues forced a decision:
**#10** ("Render deployment to main") asked how main's code should reach Render, and **#14** asked
whether Render should autodeploy on every PR to main. Constraints at the time: free-tier Render builds
are slow and the service sleeps after 15 minutes idle; we wanted deploys to be deliberate and
reproducible, and a broken `main` must never reach production on its own.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| Render builds from the repo and autodeploys on push to `main` | Simplest; no image registry | Every merge to `main` triggers a slow free-tier build and deploy; a broken `main` is published automatically; little control over what is live |
| Prebuilt image in GHCR, deployed on version tags via a deploy hook (**chosen**) | Deploys are deliberate — one per release tag; the image is built from the tagged commit; Render only pulls, with no source on it | Releasing needs a tag push; the GHCR package must be made public once |
| Manual deploy from the Render dashboard | Full control | Easy to forget; not reproducible; leaves no record |

## Decision

Render runs a prebuilt image from GHCR (`ghcr.io/cst438otterfind/otterfind-api:latest`), configured as
a Blueprint by `render.yaml`. **Render never builds or autodeploys.** `.github/workflows/release.yml`
fires on `v*` tags: it builds and pushes the image (as both the tag and `latest`), then calls the Render
deploy hook. So main's code reaches Render only when the sprint's captain pushes a version tag
(see the release-tag column in `docs/captains.md`).

## Consequences

- Releasing is a deliberate `git tag vX.Y.Z && git push origin vX.Y.Z` by the captain, not a side effect
  of merging. Branch pushes and PR merges to `main` never deploy, so `main` can move ahead of production.
- The GHCR package must be made public once so Render pulls without credentials (documented in
  `docs/runbook.md`).
- `SecurityConfig.kt` keeps `/actuator/health` public so Render's health check passes without a token.
- Free-plan Render sleeps after ~15 minutes idle (wake ~3 minutes), so open the service before a demo.
- This settles #10 (deployment reaches `main`'s code through tagged releases) and #14 (no per-PR
  autodeploy by design).
