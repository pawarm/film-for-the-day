# Code quality and performance

[All follow-ups](../review-follow-ups.md)

## Audit Playwright coverage and runtime

Map existing tests to the main user flows and identify coverage gaps, duplicate checks, slow setup, and unnecessary waits. Record per-spec timings, retry counts, and total CI runtime, then compare them after optimizing the test code and setup. [Playwright configuration](../../playwright.config.ts) · [CI workflow](../../.github/workflows/ci.yml)

## Measure the remaining first-load cost on a phone

Measure the time from a cold visit to an available clue on a slower physical phone, and compare with a cached visit. The first-load change removed the redundant titles download. The full collection dates are the largest remaining startup download. Use the measurements to set a startup budget and assess whether a smaller ticket payload or loading Settings on demand would help. Check that the ticket, fallback picks, shared links, and offline use still work if loading changes. [Collection loader](../../src/engine/storage.ts) · [Build configuration](../../vite.config.ts) · [Offline smoke tests](../../e2e/pwa.smoke.ts)

## Simplify app and import state as related features change

Build on the existing recommendation, view history, active-list, and watched-film hooks when changing the code that connects them. Useful targets are date and URL synchronization, focus and scroll on navigation, and the handoff from a successful import to a refreshed Library or ticket. When changing import or rebuild behavior, make the build and save flow easier to test, including cancellation, zero matches, and a newer list being saved in another tab. [Application state](../../src/App.tsx) · [Import flow](../../src/components/ListsPanel.tsx) · [Storage transaction](../../src/engine/storage.ts)
