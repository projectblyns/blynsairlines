# Blyns Airlines — Revision Log

## Passenger Website v0.1.0

- **Date:** 17 December 2026
- **Original issue:** Roadmap Phase 3 had not started; passenger booking website did not exist in the Phase 2 package.
- **Changes:** Added root Passenger Website, modern responsive UI, flight search, fare selection, seat map, automatic/self seating, temporary holds, meals and package extras, fictional passenger details, simulated payment, PNR-backed canonical booking document ID, unique booking/passenger/ticket identifiers, individual QR codes, PDF receipt/e-tickets, Manage Booking, cancellation/refund request, and flight-change document versioning.
- **Files added:** `index.html`, `assets/css/passenger.css`, `assets/js/passenger-app.js`, `MASTER-BLUEPRINT-v1.5.pdf`, `PHASE3-DATA-MODEL.md`, `PHASE3-TEST-PLAN.md`, `START-LOCAL.bat`.
- **Files updated:** `firestore.rules` (combined Rules v0.5.0), `README.md`, `DEPLOY-FIRESTORE-RULES.txt`, `PHASE-TRACKER.md`, `CHANGELOG.md`.
- **Historical files retained:** Previous Phase 2 guide copied to `PHASE2-ADMIN-FIDS-README.md`; existing Admin and FIDS files remain byte-identical to the source packages.
- **Module impact:** Adds Passenger UI and five Phase 3 collection flows; keeps the same Firebase project/configuration, SDK approach, one repository and deployment. No Auth, Worker, Function, API proxy, server, payment gateway or new collection.
- **Verification:** JavaScript syntax and HTML/CSS structure checked; source-preservation and ZIP integrity checked. Firebase live CRUD, Rules publication, Cloudflare deployment and full browser transaction are not yet verified.
- **Status:** Build package ready for owner-side setup and live testing; Phase 3 is not marked complete yet.
