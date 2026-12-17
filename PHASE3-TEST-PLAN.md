# Phase 3 — Manual Test Plan

Run these checks only after the owner has confirmed the Phase 2 records and published the combined `firestore.rules` v0.5.0.

## A. Reference data

1. Create at least two active airports.
2. Create an active aircraft and a seat map linked through `aircraft.seatMapId` / `seatMaps.aircraftId`.
3. Add one or more fare packages and confirm the selected flight has their IDs in `farePackageIds`.
4. Create a future scheduled flight from Airport A to Airport B and confirm its departure operation is linked to Airport A.

Expected: Passenger homepage loads airport selectors. Search by Airport A → Airport B and the flight date displays the flight, fare, scheduled/estimated time and available local departure details.

## B. Booking flow

1. Search for a future flight for one passenger.
2. Select a fare package.
3. Confirm automatic seating assigns an available complimentary seat without requiring the user to click the automatic option first.
4. Repeat with self seating and choose a seat with a fee; confirm the fee changes the total.
5. Choose a meal if the selected package has configured meals.
6. Enter fictional contact details and fictional passenger name/surname.
7. Review the fare, seat fee and total; confirm the simulation disclosure; complete the simulated payment.

Expected: One `bookings/{PNR}` record is created; `bookingId` is a distinct field; one passenger record and one ticket-document record per passenger; seat-hold records become `booked`; each passenger gets a unique Passenger ID, Ticket Number and QR. No real payment data is requested or transmitted.

## C. Group booking

1. Book two or more passengers on one flight.
2. Assign distinct seats and different fictional passenger names.
3. Complete simulated payment.

Expected: One PNR and one booking, with separate passenger ID, Ticket Number, seat and QR per passenger.

## D. Seat contention

1. Open the same flight in two separate browser profiles/windows.
2. Select the same seat in both sessions.
3. Confirm seats in the first session; then attempt to confirm the same seat in the second session.

Expected: Firestore transaction allows only one active hold for the seat. The second session receives a “seat was just taken” message and must choose another seat. When an expired seat is re-held by a different session, cancelling the old checkout must not release the newer session's hold.

## E. Documents and Manage Booking

1. Download the generated PDF after a successful booking.
2. Confirm it includes receipt totals, PNR, flight route/time, each passenger's ticket number, seat, baggage allowance and personal QR.
3. Open Manage Booking and enter the PNR with the lead passenger's surname.
4. Try an incorrect surname.

Expected: Matching details retrieve the booking; an incorrect surname is rejected by the UI. The PDF and QR are simulation documents only.

## F. Flight changes and cancellation request

1. Change the booked flight's schedule, flight number, route or aircraft in Airline Admin.
2. Open Manage Booking again using the same PNR/surname.
3. Inspect `ticketsDocuments` versions in Firestore.
4. Submit a simulated cancellation/refund request.

Expected: Earlier active document metadata is marked `superseded`, a new active version is written and the PDF is generated from current flight data. Cancellation creates a `cancellationsRefunds` case and changes booking status to `cancellation-requested`; no real refund is issued. Admin-side case processing is not part of this Passenger Website build.

## G. Flight status separation

1. Set Airline `flights.status` to `delayed` or `cancelled`.
2. Separately change Airport `flightOperations.status` or estimated departure/gate.

Expected: Passenger display derives the status but does not write to either source. Airline status and Airport local operation remain separate records.

## Verification record

Do not record the above as passed until run against the live `blynsairsystem` Firestore project and the deployed Cloudflare Pages website. Syntax checks and mock tests are not substitutes for this test plan.
