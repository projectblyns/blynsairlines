# Blyns Airlines — Airline & Airport Ecosystem

**Status:** Deployable first release foundation. The passenger booking, flight administration, airport operations, kiosk, staff counter, boarding and public flight-display flows are implemented and share one Firestore database.

This project is a **simulation**. It does not operate real flights, process real payments, issue valid travel documents, or connect to real airline systems.

## What's included

- Passenger website: flight search, simulated purchase, booking reference, ticket ID, seat allocation, my bookings and online check-in.
- Airline Administration: flight schedule, routes, fleet/aircraft, booking overview and initial sample data.
- Airport Administration: BIA airport profile, gates, counters, flight resource assignment, baggage records and staff directory.
- Airport front desk: public self-service kiosk, authenticated check-in counter, baggage desk and boarding validation.
- Public displays: live departure board, arrival board and gate display for TV/browser screens.
- Firestore security rules, required composite indexes and a Cloudflare Worker endpoint for kiosk lookup/check-in.

## 1. Set up Firebase

1. Open [Firebase Console](https://console.firebase.google.com/) and create a project.
2. Add a **Web App** and copy its Firebase configuration.
3. In `config.js`, replace all `YOUR_...` values in `firebaseConfig` with the values from Firebase Project Settings.
4. In Firebase Authentication, enable **Email/Password** sign-in.
5. Create a Firestore database in **Native mode**.
6. Add your Cloudflare Pages domain under Authentication → Settings → Authorized domains.
7. Deploy the security rules and indexes in `firestore.rules` and `firestore.indexes.json` (see below).

The Firebase web API key is a public client identifier. Security is enforced by Authentication and Firestore Rules, not by hiding that key. Never place a service-account private key in `config.js` or any frontend file.

### Deploy Firestore rules and indexes

Option A — Firebase Console:
- Open Firestore Database → Rules, paste `firestore.rules`, and Publish.
- Create the composite indexes defined in `firestore.indexes.json` under Firestore → Indexes. Firebase may also show a direct create-index link after the first query.

Option B — Firebase CLI (from the project folder):

```bash
npm install -g firebase-tools
firebase login
firebase use --add
firebase deploy --only firestore:rules,firestore:indexes
```

`firebase.json` is included for this deployment.

## 2. Create the first Super Admin

Public registration intentionally creates a `passenger` role only. To establish the first administrator safely:

1. Deploy the site and open it.
2. Register your own account using the passenger registration form.
3. In Firebase Console → Firestore → `users`, open the document whose ID is your Firebase Authentication UID.
4. Change `role` from `passenger` to `super_admin`. Keep `active` as boolean `true`; set `airportId` to `BIA`.
5. Sign out and sign in again so the app reloads the role.

Use the Super Admin account to create separate Airline Admin and Airport Admin accounts. Those users must first register normally; then change their `role` in the same `users/{uid}` collection to `airline_admin` or `airport_admin`. Staff roles are `checkin_staff`, `boarding_staff` and `baggage_staff`; each staff frontend and Firestore permission is limited to its work area.

Role changes are deliberately not available through public forms. Do not grant admin roles to untrusted accounts.

## 3. Initialize the first airport and airline

After signing in as Super Admin:

1. Open **Airport overview** and select **Initialize BIA data**. This creates Blyns International Airport (BIA), starter gates A01/A02/A04, counters C01/C02/C03 and platform settings.
2. Open **Airline overview** and select **Initialize airline data**. This creates sample aircraft 9M-BYA, route BIA–KUL and a sample flight BL101.
3. Open Airport → Flight Operations and assign a gate and baggage carousel to BL101 if needed.
4. Open Passenger Website in a separate browser tab and test the flight booking flow.

The default airport profile is `Blyns International Airport`, simulated internal code `BIA` (not an official IATA code), city `Kota Kinabalu`, Malaysia. You can change its editable details in `config.js` before deployment.

## 4. Deploy to Cloudflare Pages

This is a static frontend using browser ES modules, so no bundler is required.

1. Create a GitHub repository, for example `blyns-airlines`.
2. Upload the project files and folders to the repository root. Keep `index.html`, `config.js`, `styles.css`, `js/`, `assets/` and `worker/` in their current relative positions.
3. In Cloudflare → Workers & Pages → Create → Pages → Connect to Git.
4. Select the repository. Use **no build command** and set the output directory to `.` (repository root).
5. Deploy, then update Firebase Authentication → Authorized domains with the deployed `*.pages.dev` domain.

You can also test locally with a static server (for example, VS Code Live Server). Do not open `index.html` directly as a `file://` URL; ES modules and Firebase require an HTTP origin.

## 5. Deploy the airport kiosk Worker

The public kiosk must not query all bookings directly from the browser. It calls a small Cloudflare Worker that checks the exact booking-reference + ticket-ID pair and returns only fields needed for check-in.

1. In Google Cloud Console, select the same Firebase project and create a service account dedicated to the kiosk Worker.
2. Grant it the minimum Firestore access needed to read and update bookings/flights and create baggage records (for a simple first setup, the **Cloud Datastore User** role is commonly used; review and reduce permissions before any public production use).
3. Create a JSON key for that service account. Keep it private; never commit it to GitHub.
4. Install Wrangler and deploy the Worker from the `worker` folder:

```bash
npm install -g wrangler
wrangler login
cd worker
wrangler secret put SERVICE_ACCOUNT_JSON
# Paste the complete service-account JSON when prompted.
wrangler deploy
```

5. In `worker/wrangler.toml`, set `ALLOWED_ORIGIN` to your exact Cloudflare Pages origin, for example `https://blyns-airlines.pages.dev`, then deploy again.
6. Copy the deployed Worker URL into `workerEndpoint` in the root `config.js`, for example `https://blyns-airlines-kiosk.<account>.workers.dev`.
7. Commit and redeploy the Pages frontend.

Worker endpoints:
- `POST /api/kiosk/lookup` — verifies booking reference + ticket ID and returns minimal booking data.
- `POST /api/kiosk/checkin` — marks the passenger checked in and creates baggage-tag records.

Before opening a kiosk to the public, enable Cloudflare rate limiting/WAF rules for `/api/kiosk/*`. Booking reference and ticket ID are private ticket credentials; do not print or share them publicly.

## 6. Useful screen URLs

Replace the host with your deployed Pages domain:

```text
Passenger website:  /
Airline Admin:      /#/airline
Airport Admin:      /#/airport-admin
Kiosk:              /#/airport/kiosk
Check-in counter:   /#/airport/counter
Boarding station:   /#/airport/boarding
Departures TV:      /?airport=BIA#/airport/departures
Arrivals TV:        /?airport=BIA#/airport/arrivals
Gate A04 TV:        /?gate=A04#/airport/gate
```

For boarding, counter and staff baggage screens, sign in using an account with the appropriate airport staff role. Public flight boards and the kiosk are intended to run without a passenger login.

## 7. Printing and scanning notes

- Boarding-pass and baggage-tag printing use the browser's print dialog. A normal printer is sufficient for initial testing.
- Baggage labels are simulation labels, not IATA-compliant or airline-usable tags.
- QR codes are generated in the browser. Boarding camera scanning uses the browser's `BarcodeDetector` API where supported; manual booking/ticket lookup remains available as a fallback.
- The kiosk Worker is required for public kiosk lookup. Without it, the kiosk interface appears but lookup is intentionally unavailable.

## 8. Current scope and next enhancements

This release has the core connected workflow and management surfaces. It is not yet a certified airport or airline platform. Suggested next iterations include visual seat maps, multi-passenger bookings, fare rules, cancellations/refunds, richer aircraft cabin layouts, crew rosters, baggage scales, kiosk device registration, staff audit logs, downloadable PDF tickets, real-time flight-tracker animation and deeper reports.

## Project structure

```text
blyns-airlines/
├── index.html
├── config.js
├── styles.css
├── firebase.json
├── firestore.rules
├── firestore.indexes.json
├── _headers
├── _redirects
├── assets/
├── js/
│   ├── app.js
│   └── firebase.js
└── worker/
    ├── index.js
    └── wrangler.toml
```
