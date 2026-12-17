# Blyns Airlines — Phase Tracker

Last updated: 17 December 2026

| Phase | Scope | Build status | Verification status |
|---|---|---|---|
| 1 | Foundation | Base structure and Firebase setup available | Live verification still requires owner confirmation |
| 2 | Airline & Airport Management | Admin v0.4.3.3 and Pre-Phase FIDS integration v0.4.3.4 available | Firebase live CRUD/end-to-end not confirmed |
| 3 | Passenger Website | v0.1.0 package built; booking, seat, simulated payment, PNR, ticket/PDF and manage booking implemented | Static checks only; Firestore Rules v0.5.0 must be published and live/user tests remain |
| 4 | Full Airport LCD / FIDS | Not started; Pre-Phase FIDS is a limited earlier exception | Not tested as Phase 4 |
| 5 | Staff Portal | Not started | Not tested |
| 6 | Self-Service Kiosk | Not started; print/tag workflow still deferred | Not tested |
| 7 | Integration & Testing | Not started | Not tested |

## Phase 3 v0.1.0 included work

- `index.html`, `assets/css/passenger.css`, `assets/js/passenger-app.js`.
- Combined Firestore Rules v0.5.0 preserving Phase 2 permissions while enabling Phase 3 booking collections.
- Booking flow and passenger-facing documents as defined in Master Blueprint v1.5.
- Documentation and local launcher.

## Outstanding owner-side checks

1. Confirm Phase 2 records and relationships in the live `blynsairsystem` project.
2. Publish Rules v0.5.0 manually in Firebase Console.
3. Test booking, group passengers, seat contention between two browsers, PNR lookup, cancellation request and flight-change document versioning.
4. Push the package to the connected GitHub branch and confirm Cloudflare Pages deployment success.
5. Record actual user test results before marking Phase 3 complete.
