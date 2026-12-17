# Blyns Airlines — FIDS-only Revision v0.4.3.3

**Date:** 17 December 2026  
**Scope:** FIDS presentation files only. Airline Admin, Airport Admin, Firestore Rules, Firebase configuration, collections and other modules are unchanged.

## Display redesign

1. Replaced the tall brand/navigation header with one compact airport heading showing the airport name and IATA-style code.
2. Reduced the airport selector to a small control; kept a discreet LIVE indicator and digital clock.
3. Removed the long page title, location subtitle, `UPDATED` timestamp, top navigation, large refresh control and footer from the passenger-facing display.
4. Moved the scrolling flight-information ticker below the board so it no longer takes space above the schedule.
5. Made the complete FIDS fit inside the current screen viewport. The page and table do not scroll vertically or horizontally.
6. Kept the Main display in two side-by-side boards on wider screens. On narrow screens, the Main display automatically alternates between Departures and Arrivals so both boards remain readable without scrolling.
7. Flight rows become slightly denser as traffic grows. When records still exceed the number that fits, each board automatically advances through pages and displays a compact page counter.
8. Removed the long `IMPORTANT UPDATE` text from status cells. Affected flight rows now receive a yellow outline; detailed update messages remain in the bottom ticker.
9. Tightened cell overflow, wrapping and responsive typography to prevent text overlap across desktop, tablet, mobile and short landscape screens.

## Data and architecture

- Retained the existing Firestore read-only data sources: `airports`, `flights`, `flightOperations`, `terminals`, `gates`, `counters`, `baggageBelts`.
- Kept the direct Firebase Web SDK connection and existing 12-hour browser-side highlight window.
- No new collections, fields, indexes, rules, Firebase Auth, backend, Worker or external service was added.
- The `assets/js/firebase.js` module remains an existing project dependency and was not recreated or modified in this FIDS-only patch.

## URLs

- Main: `/fids.html`
- Departures: `/fids-departures.html`
- Arrivals: `/fids-arrivals.html`
- Pin one airport: append `?airport=BCA` (replace with the desired airport code).

## Verification

- JavaScript module syntax check: passed.
- HTML parsing for all three FIDS pages: passed.
- CSS parser check: passed.
- Browser viewport/layout checks with sample flight rows: passed at 1920×1080, 1366×768, 768×1024, 390×844, 844×390 and 320×568. The document remains fixed to the viewport; narrow screens switch between the two Main boards, and row overflow is handled by page sizing.
- Yellow outline treatment checked visually on highlighted sample rows.
- Firebase live connection and deployed TV rendering: not tested in this offline source package; verify after deployment.
