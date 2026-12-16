# Changelog — Blyns Airlines Admin

## v0.2 — 16 December 2026

### Scope
- Rebuilt the two admin portals for Phase 2: Airline Admin and Airport Admin only.
- Kept the seven-phase project roadmap unchanged.

### Decisions applied
- Removed Firebase Authentication and all Firebase Auth SDK usage.
- Replaced the previous v0.1 email/password sign-in flow with a server-validated shared admin access code.
- Moved privileged Firestore access to a Cloudflare Pages Function using a server-side service account secret.
- Set browser Firestore rules to deny direct access.
- Kept the Master Blueprint Firestore collection names; no separate `routes` collection was added.

### Airline Admin
- Added aircraft CRUD.
- Added seat map configuration and seat-definition generation.
- Synchronized aircraft ↔ seat-map references when either side is assigned or changed; prevents deleting an aircraft that is still used by a flight.
- Added flight and schedule CRUD.
- Added fare/package CRUD.
- Creating a flight provisions departure and arrival `flightOperations` documents automatically.

### Airport Admin
- Added airport registry, terminal, gate, counter and baggage belt management.
- Added airport-scoped local flight operations management.
- Airport operations UI only edits local assignments, estimated times and local status.
- Added airport staff create, edit and delete management with server-side PBKDF2-SHA256 PIN verification data.
- Bound terminal, gate, counter and baggage-belt forms to the selected Active Airport to prevent cross-airport terminal references.
- Added initial generated internal airport network: BIA, BCA and BRA.

### Continuity
- `Blyns_Airlines_Admin_Foundation_v0.1.zip` is superseded for admin access because it used Firebase Authentication.
- This version is not marked deployed or live-tested. Cloudflare secrets, service account IAM and Firestore rules still require setup in the owner's account.

### Validation record
- `node --check` passed for frontend and Pages Function JavaScript.
- HTML parser checks passed for both admin entry pages.
- Mock API tests passed for access-code validation, portal collection boundaries, service-account OAuth flow, automatic departure/arrival operation creation, seat-map/aircraft reference synchronization, and staff PIN verifier handling.
- Live Firebase/Cloudflare deployment and browser visual verification remain pending.
