# PHASE TRACKER — Blyns Airlines

**Build:** Admin v0.4.3.3 · 17 Disember 2026

## Phase 1 — Foundation

- [x] Single Firebase project `blynsairsystem` and direct Web SDK configuration.
- [x] Admin shared PIN UI gate (no Firebase Authentication).
- [x] Shared Firestore schema and collection names retained.

## Phase 2 — Airline & Airport Management

- [x] Airline Admin portal.
- [x] Airport Admin portal.
- [x] Multiple record creation flow (`Create & add another`).
- [x] No artificial 250-record list cap.
- [x] Multi-airport / multi-terminal / multi-gate / multi-counter / multi-belt support.
- [x] Gate/Counter/Belt IDs scoped by Airport + Terminal + resource code.
- [x] Airport Admin reads Airline-owned `flights.status` live via `flightId`.
- [x] Correct document primary keys for seatMaps and flights; retain fallback/repair for legacy records.
- [x] Aircraft ↔ Seat Map reciprocal link save/migration.
- [x] Airport local `cancelled` status and per-operation FIDS show/hide control.
- [x] Airport local status remains in `flightOperations.status`.
- [ ] Live Firebase CRUD verification by user.
- [ ] End-to-end verification of aircraft, seat map, flights and linked airport operations.

## Pre-Phase FIDS — limited approved utility

- [x] Standalone `fids.html` read-only page.
- [x] Combined Arrival and Departure boards for all airports.
- [x] Optional one-airport filter via URL query string.
- [x] Direct Firebase live snapshots; existing collections only.
- [x] Dark readable design and automatically sliding ticker.
- [x] Highlight changes to flight status/schedule/route/aircraft and airport gate/status/time/counter/belt via browser baseline.
- [ ] Live Firebase/browser verification by user.

## Phase 3 — Passenger Website

- [ ] Not started.

## Phase 4 — Full Airport LCD / FIDS

- [ ] Not started. Pre-Phase FIDS does not replace this phase.

## Phase 5 — Staff Portal

- [ ] Not started.

## Phase 6 — Self-Service Kiosk

- [ ] Not started.

## Phase 7 — Integration & Testing

- [ ] Not started.

## Current delivery status

Code package v0.4.3.3 created and checked with syntax, static checks and a Firestore mock-flow. Live Firebase and deployment tests remain pending. Scope in this revision is limited to the requested Aircraft/Seat Map/Flight linkage and Airport/FIDS status visibility fixes.
