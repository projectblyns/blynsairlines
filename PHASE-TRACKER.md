# PHASE TRACKER — Blyns Airlines

## Roadmap rasmi
1. Foundation
2. Airline & Airport Management
3. Passenger Website
4. Airport LCD / FIDS
5. Staff Portal
6. Self-Service Kiosk
7. Integration & Testing

## Fokus semasa: Phase 2 sahaja

### Airline Admin
- [x] Portal berasingan
- [x] Overview
- [x] Fleet & Aircraft CRUD
- [x] Seat Configuration CRUD
- [x] Flights & Schedules CRUD
- [x] Fares & Packages CRUD
- [x] Automatic flightOperations on flight create/update
- [x] Delete flight + related flightOperations

### Airport Admin
- [x] Portal berasingan
- [x] Overview / Active Airport selector
- [x] Airport Registry CRUD
- [x] Terminals CRUD
- [x] Gates CRUD
- [x] Counters CRUD
- [x] Baggage Belts CRUD
- [x] Local Flight Operations edit/delete
- [x] Staff Records CRUD

### Shared Access
- [x] One PIN for both Admin portals
- [x] PIN fetched from Firestore `adminAccess/shared`
- [x] localStorage session persistence
- [x] Logout on each portal
- [x] Cross-tab logout synchronization

### Firebase
- [x] Official `blynsairsystem` config
- [x] Direct Firebase Web SDK
- [x] No Firebase Authentication
- [x] No Worker / Pages Function / Cloud Function / API proxy
- [x] Read-only client access to `adminAccess/shared`
- [x] Rules file includes read-only `get` access to `adminAccess/shared`
- [ ] Publish Rules in Firebase Console
- [ ] Create `adminAccess/shared` PIN document
- [ ] Test all CRUD using actual Firestore
- [ ] Verify PIN and persistent session on both deployed portals

### Testing / approval
- [x] Mock browser UI test: both PIN pages, wrong/correct PIN, navigation and logout
- [ ] Visual review on actual local static hosting/origin
- [ ] Firestore Rules Emulator test
- [ ] Firebase live test
- [ ] Cloudflare Pages deployment
- [ ] Owner review and approval

**Phase 2 status:** Implementation package v0.4 prepared. Mock UI checks passed; CRUD, Firestore Rules, Firebase live and deployment are not yet tested. Not approved as complete. Do not start Phase 3.
