# Blyns Airlines — FIDS-only Revision v0.4.3.2

**Date:** 17 December 2026  
**Scope:** FIDS files only. Airline Admin, Airport Admin, Firestore Rules, Firebase configuration and all other modules are unchanged.

## Changes

1. `fids.html` is now the Main FIDS for exactly one selected airport. Departure and Arrival boards are split side-by-side.
2. Added an airport selector in the header (`CHANGE AIRPORT`). The selected airport is remembered in browser localStorage and reflected in the `?airport=` URL parameter, so a TV can be pinned to a specific airport using a direct URL.
3. Added a modest header Refresh button. Firestore `onSnapshot` listeners continue to provide live updates; Refresh reloads the page and reconnects the display.
4. Added `fids-departures.html` for a full-screen Departure-only board.
5. Added `fids-arrivals.html` for a full-screen Arrival-only board.
6. Enlarged flight number, destination/origin, time, gate, check-in counter, baggage belt and status text for TV viewing.
7. Removed low-priority Flight ID and Airline/Local status hint lines from the passenger-facing board. Important changes remain highlighted with an update label and ticker message.
8. Kept the dark navy background, automatic flight update ticker, cancellation/delay/boarding/gate-change status logic and 12-hour browser-side highlight window.

## Data and architecture

- Reads the existing collections only: `airports`, `flights`, `flightOperations`, `terminals`, `gates`, `counters`, `baggageBelts`.
- No new Firestore collection, field, index, rule, Firebase Auth, backend, Worker, proxy or other service was added.
- Direct Firebase Web SDK connection is unchanged.
- The Airport Admin remains the owner of local gate, counter, belt and local-operation data. Airline flight status remains read from `flights.status`.

## URLs after deployment

- Main: `/fids` or `/fids.html`
- Departure only: `/fids-departures` or `/fids-departures.html`
- Arrival only: `/fids-arrivals` or `/fids-arrivals.html`
- Pin a screen to one airport: add `?airport=BIA` (replace BIA with the airport code).

## Verification

- JavaScript module syntax check: passed.
- HTML parsing for all three pages: passed.
- CSS parser check: passed.
- Mock-data runtime checks: passed for combined two-board layout, airport switching and airport filtering, departure-only view and arrival-only view.
- Firebase live connection and deployed TV rendering: not tested in this environment; verify after pushing the patch to the connected GitHub branch and allowing Cloudflare Pages deployment to complete.
