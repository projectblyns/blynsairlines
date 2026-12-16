# Blyns Airlines — Airline & Airport Admin v0.2

**Scope:** Phase 2 — Airline & Airport Management only.

This package contains two separate admin pages that share one Firestore database and one backend:

- `airline-admin.html` — Airline Admin.
- `airport-admin.html` — Airport Admin.

The project is a **simulation**. It is not a real airline system and does not process real payments or issue valid travel documents.

## Decisions followed

- No Firebase Authentication is used.
- The admin access code is checked by a Cloudflare Pages Function. It is not embedded in frontend code.
- Firestore is accessed server-side using a service account held as a Cloudflare secret.
- Browser access to Firestore is denied by `firestore.rules`.
- The Firestore collection structure follows the Master Blueprint. No separate `routes` collection is introduced: origin and destination live on `flights`.
- Airline Admin owns aircraft, seat maps, flights/schedules and fare packages.
- Airport Admin owns airport registry, terminals, gates, counters, baggage belts, local flight operations and staff records.
- Creating a flight automatically creates its departure operation at the origin and arrival operation at the destination. Airport Admin can then assign local resources and update local status/times. The selected Active Airport is the context for all airport-owned resources, so terminals, gates, counters, baggage belts and staff records are attached to that airport.
- Printing, FIDS, passenger booking, Staff Portal and Kiosk are not included in this Phase 2 package.

## Files

```text
Blyns_Airlines_Admin_Phase2_v0.2/
├── airline-admin.html
├── airport-admin.html
├── firestore.rules
├── README.md
├── CHANGELOG.md
├── PHASE-TRACKER.md
├── assets/
│   ├── css/admin.css
│   └── js/
│       ├── admin-app.js
│       └── firebase-config.js
└── functions/
    └── api/admin.js
```

## Local preview (no Firebase required)

1. Open a terminal in this folder.
2. Run a local static server:

   ```bash
   python -m http.server 8000
   ```

3. Open either page:
   - `http://localhost:8000/airline-admin.html`
   - `http://localhost:8000/airport-admin.html`
4. Select **Explore local demo**.

The demo seeds sample airports, an aircraft, a seat map, a fare package and a sample flight. Demo changes are stored in this browser's local storage only. They are not written to Firebase.

## Cloudflare Pages deployment

Deploy this folder as the root of one Cloudflare Pages project. No build command is required; the output directory is `.`. Keep the `functions/` directory at the project root so Cloudflare Pages deploys `/api/admin`.

### 1. Prepare the Firebase service account

1. Open Google Cloud Console for project `blynsairsystem`.
2. Create a dedicated service account for the Blyns Airlines admin API.
3. Grant it the **Cloud Datastore User** role (`roles/datastore.user`).
4. Create a JSON key for that service account and download it securely.
5. Do not upload the JSON key into this repository, Cloudflare Pages assets, GitHub, or any browser file.

The service account is used only by the Pages Function to call the Firestore REST API. It does not create Firebase Auth users or use Firebase Authentication.

### 2. Add Cloudflare Pages variables and secrets

In Cloudflare Pages → your project → Settings → Variables and Secrets, add the following for the Production environment (and Preview too only when you intend to test previews):

| Name | Type | Value |
|---|---|---|
| `FIREBASE_PROJECT_ID` | Variable | `blynsairsystem` |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Secret | Entire contents of the service-account JSON file |
| `ADMIN_SHARED_PIN` | Secret | Shared admin access code already agreed for Blyns Airlines |
| `ADMIN_SESSION_SECRET` | Secret | A long random secret (at least 32 random bytes) |

Example way to generate a session secret:

```bash
openssl rand -hex 32
```

If OpenSSL is not installed, Node.js can generate the same kind of secret:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Set the previously agreed Blyns Airlines admin access code as this Cloudflare Secret. Keep it out of `admin-app.js`, HTML, CSS, GitHub and all public files. The browser receives only a short-lived signed session token after the server validates the code. The token expires after eight hours.

### 3. Publish Firestore Rules

Open Firebase Console → Firestore Database → Rules, paste the complete contents of `firestore.rules`, then Publish.

The rules deliberately deny all direct browser read/write access. The Cloudflare Pages Function uses the service account and Google IAM to access Firestore server-side. Never replace these rules with public `allow read, write: if true` rules.

### 4. Deploy and test

After deployment:

1. Open `/airport-admin.html` and enter the admin access code.
2. Open Airports and select **Generate starter airports**. This creates the internally generated simulation network:
   - BIA — Blyns International Airport, Kota Kinabalu, Sabah.
   - BCA — Blyns City Airport, Kuala Lumpur.
   - BRA — Blyns Regional Airport, Kuching, Sarawak.
3. Open `/airline-admin.html`.
4. Create a seat map, aircraft, fare package and flight.
5. Open Airport Admin, select the origin or destination airport, then open Flight Operations.
6. Confirm the flight has an origin `departure` operation and destination `arrival` operation. Assign gates/counters/baggage belts and adjust local estimated time/status.

The airport codes above are internal simulation identifiers, not official IATA airport codes.

## Phase 2 modules included

### Airline Admin

- Overview.
- Fleet & Aircraft: create, edit and delete aircraft records.
- Seat Configuration: generate a seat-definition layout and link it to an aircraft.
- Flights & Schedules: create, edit and delete flights, choose aircraft, origin, destination, schedule, status and fare-package references.
- Fares & Packages: configure fare class, price, baggage allowance model/limits, meals, insurance and included services.

### Airport Admin

- Overview and active-airport selector.
- Airports: create/edit registry records and generate the initial network.
- Terminals.
- Gates.
- Check-in Counters.
- Baggage Belts.
- Flight Operations: read airline-owned flight details; edit only local gate/counter/belt assignments, estimated times and local status.
- Airport Staff Records: create, edit and delete Staff ID records. Staff PIN is processed server-side with a per-record salt and PBKDF2-SHA256; the plain PIN is not stored or returned to the browser.

## Data model used

This implementation uses these existing Master Blueprint collections only:

`airports`, `terminals`, `gates`, `counters`, `baggageBelts`, `aircraft`, `seatMaps`, `flights`, `flightOperations`, `faresPackages`, `staff`.

Other collections in the blueprint remain reserved for their intended later workflow. No collections for bookings, passengers, baggage processing, documents, FIDS or kiosk printing are created by this package.

## Known setup boundary

The local demo is fully browser-local. Live Firestore operations require the Cloudflare secrets above and the published deny-by-default Firestore rules. This development environment cannot access your Firebase Console or deploy your Cloudflare Pages project, so live credentials and deployment must be completed in your account.
