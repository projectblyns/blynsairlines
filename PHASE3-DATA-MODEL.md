# Phase 3 data usage — v0.1.0

The build uses the Firestore collection names already defined by Master Blueprint v1.5. No new collection is introduced.

| Collection | Passenger Website usage | Key fields written/read |
|---|---|---|
| `bookings` | Create booking, PNR lookup, booking status and simulated payment | `bookingId`, `PNR`, `flightId`, `bookingStatus`, fictional contact fields, `passengerCount`, `farePackageId`, `totals`, `paymentSimulation`, `paymentStatus`, `createdAt` |
| `passengers` | One record per traveller | `passengerId`, `bookingId`, `flightId`, `ticketNumber`, fictional name/surname/type, `seat`, `farePackageId`, `fareClass`, `mealChoice`, `baggageAllowance`, `checkInStatus`, `journeyStatus`, `createdAt` |
| `seatHolds` | Temporary seat reservation and permanent booked-seat marker | `holdId`, `flightId`, `seatCode`, `sessionId`, `state`, `expiresAt`, `bookingId`, `PNR`, `passengerId`, timestamps |
| `ticketsDocuments` | Active/superseded ticket metadata and document version | `documentId`, `bookingId`, `passengerId`, `type`, `version`, `status`, `generatedAt`, `ticketNumber`, `referenceMetadata.flightSnapshot` |
| `cancellationsRefunds` | Passenger's simulated cancellation/refund request | `caseId`, `bookingId`, `PNR`, `requestedBy`, `reason`, `status`, `simulatedRefundAmount`, `createdAt`, `processedAt` |

## Phase 2 sources consumed read-only by this portal

`airports`, `terminals`, `gates`, `counters`, `aircraft`, `seatMaps`, `flights`, `flightOperations`, and `faresPackages`.

Flight ownership remains unchanged: `flights.status` is Airline-owned; `flightOperations.status` is Airport-local. The passenger UI derives a display status without writing either source. Passenger booking does not create or edit flights, aircraft, fare packages or airport operations.

## Notes

- `seatHolds` document IDs are deterministically composed from Flight ID + Seat Code, so concurrent users target the same document for a seat.
- Temporary holds expire after eight minutes. Expired/released documents can be overwritten by a later hold.
- Booked seat-hold records remain `state: booked` and block subsequent selection.
- `bookings/{PNR}` uses the PNR as its canonical Firestore document ID; `bookingId` remains a separate unique field (`BK` + PNR). This makes PNR collision checks transactionally enforceable against the booking document itself.
- Each passenger ID (`PAX_{PNR}_{sequence}`) and Ticket Number (`BY{PNR}{sequence}`) is derived from the unique PNR plus that passenger's sequence, so these identifiers are distinct within and across bookings. Ticket document IDs use `DOC_{TicketNumber}`.
- PNR is checked before checkout and checked again inside the booking transaction. With the project constraints (no Auth/backend), this is a simulation workflow, not an identity or access-security boundary.
- PDFs and QR images are generated in the browser; no files are uploaded to Cloud Storage.


## Query footprint

- Startup reads reference/configuration records from `airports`, `gates`, `counters`, `aircraft`, `seatMaps` and `faresPackages`.
- When the passenger searches, `flights` is filtered by `originAirportId`; `flightOperations` is filtered by `airportId`. Destination/date/type are filtered in the browser.
- Booking/PNR operations are scoped by single fields such as `PNR`, `bookingId` and `flightId`.
- No global realtime listener and no composite index are used by this passenger module.
